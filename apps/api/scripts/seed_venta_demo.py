"""Populate a fresh, loopback-only NEXUS test demo through its HTTP API."""

from __future__ import annotations

import argparse
import json
from datetime import datetime
from http.client import HTTPConnection
from pathlib import Path
from urllib.parse import urlsplit
from uuid import uuid4


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("env_file", type=Path)
    args = parser.parse_args()
    env = dict(
        line.split("=", 1)
        for line in args.env_file.read_text().splitlines()
        if line and not line.startswith("#")
    )
    url = urlsplit(env["NEXUS_DEMO_URL"])
    if (
        url.scheme != "http"
        or url.hostname != "127.0.0.1"
        or url.username is not None
        or url.port is None
    ):
        raise SystemExit("La demo debe apuntar explícitamente a http://127.0.0.1:<puerto>.")
    token = None

    def api(path, data=None, *, method=None):
        verb = method or ("GET" if data is None else "POST")
        headers = {"Content-Type": "application/json"}
        if token:
            headers["Authorization"] = f"Bearer {token}"
        connection = HTTPConnection("127.0.0.1", url.port, timeout=15)
        try:
            body = json.dumps(data).encode() if data is not None else None
            connection.request(verb, f"/api/v1{path}", body, headers)
            with connection.getresponse() as response:
                if not 200 <= response.status < 300:
                    raise SystemExit(f"{verb} {path}: HTTP {response.status}")
                return None if response.status == 204 else json.load(response)
        finally:
            connection.close()

    if api("/service-info")["environment"] != "test":
        raise SystemExit("El seed solo funciona con APP_ENVIRONMENT=test.")
    token = api(
        "/auth/login",
        {"email": env["APP_OWNER_EMAIL"], "password": env["APP_OWNER_PASSWORD"]},
    )["access_token"]
    if api("/companies") or api("/catalog/products?page_size=1")["data"]:
        raise SystemExit("Ya hay empresas o productos. Usa una base de demo recién creada.")

    role = api(
        "/roles",
        {
            "name": "operador_demo",
            "description": "Cuenta POS sin permisos de consola",
            "permission_ids": [],
        },
    )
    operator = api(
        "/users",
        {
            "email": env["APP_OPERATOR_EMAIL"],
            "password": env["APP_OPERATOR_PASSWORD"],
            "role_id": role["id"],
        },
    )
    owner = api("/owners", {"display_name": "Titular ficticio de inventario"})
    location = api("/locations", {"name": "Almacén compartido · Demo"})

    def variant(product_name, product_type, sku, name):
        product = api("/catalog/products", {"name": product_name, "product_type": product_type})
        item = api(f"/catalog/products/{product['id']}/variants", {"sku": sku, "name": name})
        return product["id"], item["id"]

    _, stock = variant("Pack de tarjetas · Demo", "sellable", "DEMO-TAR-001", "100 tarjetas")
    api(
        "/inventory/movements",
        {
            "owner_party_id": owner["id"],
            "location_id": location["id"],
            "variant_id": stock,
            "movement_type": "receipt",
            "quantity": "100",
            "reason": "Saldo inicial de demostración",
            "idempotency_key": str(uuid4()),
        },
    )
    for name, profile, price in (
        ("PerfectWork", "cajero", "12500.00"),
        ("Supercupos", "supervisor", "9000.00"),
    ):
        company = api("/companies", {"name": f"{name} · Demo"})
        site = api(
            "/pos/sites",
            {"company_id": company["id"], "name": f"{name} · Punto de venta demo"},
        )
        api(
            f"/pos/sites/{site['id']}/assignments",
            {"user_id": operator["id"], "profile": profile},
        )
        api(
            f"/pos/inventory/sites/{site['id']}/stock-scope",
            {"owner_party_id": owner["id"], "location_id": location["id"]},
            method="PUT",
        )
        channel = {"company_id": company["id"], "channel": "pos"}
        api(
            f"/catalog/variants/{stock}/prices",
            {
                **channel,
                "currency": "COP",
                "amount": price,
                "valid_from": datetime.now().astimezone().isoformat(),
            },
        )
        api(
            f"/catalog/variants/{stock}/publication",
            {**channel, "is_published": True},
            method="PUT",
        )

    _, material = variant("Lona base de muestra", "raw_material", "DEMO-LONA-MP", "Lona en metros")
    product_id, fabricable = variant(
        "Pendón fabricable · Demo", "sellable", "DEMO-PEN-001", "Pendón 1 m"
    )
    api(
        f"/bom/variants/{fabricable}/versions",
        {"components": [{"variant_id": material, "quantity": "1.1", "unit": "m"}]},
    )
    process_versions = []
    for name, first, second in (
        ("Diseño · Demo", "Verificar dimensiones", "Aprobar archivo"),
        ("Impresión · Demo", "Preparar material", "Imprimir gran formato"),
    ):
        process = api("/workflow-templates", {"name": name, "description": "Proceso ficticio"})
        version = api(
            f"/workflow-templates/{process['id']}/versions",
            {
                "steps": [{"key": "inicio", "name": first}, {"key": "fin", "name": second}],
                "transitions": [{"from_step": "inicio", "to_step": "fin"}],
            },
        )
        process_versions.append(version["id"])
    api(
        f"/catalog/products/{product_id}/production-pipeline",
        {"workflow_version_ids": process_versions},
    )
    print(f"http://127.0.0.1:{url.port}/app/catalogo/{product_id}?seccion=fabricacion")


if __name__ == "__main__":
    main()
