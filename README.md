# AdminGranFormato — PerfectWork / Supercupos

Monorepo con la fundación técnica, algunos flujos parciales/experimentales y los prompts de planificación de seis semanas. No todos los flujos de negocio descritos por esos prompts están implementados.

## Fundación implementada en el código

- **Frontend predeterminado** (`apps/web/canvas`): prototipo UX con datos ficticios guardados en el navegador, sin conexión a la API. El [frontend React integrado](apps/web/README.md) sigue disponible como target Docker `integrated`.
- **Backend** (`apps/api`): FastAPI, SQLAlchemy 2, Alembic y PostgreSQL vía `asyncpg`; incluye identidad/RBAC parcial, catálogo, inventario, pedidos borrador, workflows/BOM experimentales y caja experimental. El alcance y las brechas actuales están en [docs/estado.md](docs/estado.md).
- **Compose raíz** (`compose.yaml`): PostgreSQL 16, API en `127.0.0.1:8000` y frontend en `127.0.0.1:5173`. La API espera a que la base esté saludable y su entrypoint aplica migraciones automáticamente al iniciar (salvo `RUN_MIGRATIONS=false`).

## Inicio con Docker Compose

Requiere Docker con Compose. En la raíz:

```bash
cp .env.example .env
docker compose config                 # valida la configuración y variables requeridas
docker compose up --build             # construye e inicia los tres servicios
docker compose ps
docker compose logs -f api             # salir del seguimiento con Ctrl+C
docker compose down                   # detiene y elimina contenedores/red
```

La configuración de ejemplo es solo para desarrollo; no usar sus credenciales con datos reales. `docker compose down` conserva el volumen de PostgreSQL; para eliminar también los datos locales se requiere `docker compose down -v`.

El Compose raíz requiere `APP_LOGIN_RATE_LIMIT_SECRET` en `.env`; el `.env.example` raíz trae un placeholder solo para desarrollo local. El arranque aplica migraciones, pero **no crea un owner**. El seed se ejecuta aparte con `APP_DATABASE_URL`, `APP_OWNER_EMAIL` y `APP_OWNER_PASSWORD` configurados: desde `apps/api`, ejecuta `python -m app.modules.identity.seed_owner`. No reutilices el placeholder ni credenciales de ejemplo con datos reales.

El Compose abre [Canvas](http://127.0.0.1:5173/app) por defecto. Para probar la consola conectada al backend, usa `WEB_TARGET=integrated docker compose up --build` y sigue la [guía de pruebas manuales en Docker](docs/pruebas-demo-docker.md).

## Desarrollo y verificaciones locales

Frontend integrado (React):

```bash
cd apps/web
npm ci
npm run dev                            # http://localhost:5173
npm run check                          # typecheck, lint y tests
npm run build
```

Backend (Python `>=3.11`; el contenedor usa Python 3.12):

```bash
cd apps/api
python -m venv .venv
source .venv/bin/activate
pip install -e '.[dev]'
uvicorn app.main:app --reload          # requiere configurar DATABASE_URL para acceso a DB
pytest
```

La API publica la documentación OpenAPI en `http://localhost:8000/docs`. Solo el frontend `integrated` reenvía `/api/v1` al backend.

## Prompts y planificación

El paquete contiene **16 prompts independientes**, listos para usar de forma ordenada. Cada prompt incluye contexto, alcance, entregables, criterios de aceptación, pruebas y exclusiones.

### Orden recomendado

| Orden | Archivo | Momento |
|---|---|---|
| 1 | [00_INSTRUCCIONES_MAESTRAS.md](00_INSTRUCCIONES_MAESTRAS.md) | Inicio |
| 2 | [01_SPRINT_1_FUNDACION.md](01_SPRINT_1_FUNDACION.md) | Semana SPRINT |
| 3 | [02_SPRINT_1_IDENTIDAD_RBAC.md](02_SPRINT_1_IDENTIDAD_RBAC.md) | Semana SPRINT |
| 4 | [03_SPRINT_2_CATALOGO.md](03_SPRINT_2_CATALOGO.md) | Semana SPRINT |
| 5 | [04_SPRINT_2_INVENTARIO.md](04_SPRINT_2_INVENTARIO.md) | Semana SPRINT |
| 6 | [05_SPRINT_3_POS_VENTAS.md](05_SPRINT_3_POS_VENTAS.md) | Semana SPRINT |
| 7 | [06_SPRINT_3_CAJA_PAGOS.md](06_SPRINT_3_CAJA_PAGOS.md) | Semana SPRINT |
| 8 | [07_SPRINT_4_PIPELINES.md](07_SPRINT_4_PIPELINES.md) | Semana SPRINT |
| 9 | [08_SPRINT_4_BOM_CONSUMO.md](08_SPRINT_4_BOM_CONSUMO.md) | Semana SPRINT |
| 10 | [09_SPRINT_5_NOMINA.md](09_SPRINT_5_NOMINA.md) | Semana SPRINT |
| 11 | [10_SPRINT_5_INTEGRACION_TIENDAS.md](10_SPRINT_5_INTEGRACION_TIENDAS.md) | Semana SPRINT |
| 12 | [11_SPRINT_6_QA_SEGURIDAD.md](11_SPRINT_6_QA_SEGURIDAD.md) | Semana SPRINT |
| 13 | [12_SPRINT_6_DEPLOY_HANDOFF.md](12_SPRINT_6_DEPLOY_HANDOFF.md) | Semana SPRINT |
| 14 | [13_ARQUITECTURA_DB_ESPECIFICACION.md](13_ARQUITECTURA_DB_ESPECIFICACION.md) | Transversal |
| 15 | [14_INFRAESTRUCTURA_CAPACIDAD.md](14_INFRAESTRUCTURA_CAPACIDAD.md) | Transversal |
| 16 | [15_REQUERIMIENTOS_TRAZABILIDAD.md](15_REQUERIMIENTOS_TRAZABILIDAD.md) | Transversal |

### Modo de uso

1. Ejecuta `00_INSTRUCCIONES_MAESTRAS.md` primero y valida alcance y equipo.
2. Usa los prompts `01` a `12` en secuencia; las tareas paralelas solo se separan después de acordar contratos API y migraciones.
3. Ejecuta `13`, `14` y `15` como tareas de arquitectura/documentación transversal, manteniéndolas actualizadas cada sprint.
4. En cada entrega exige evidencia de tests, migraciones y demo. No des por implementado lo que el asistente solo describió.
5. **Dependencias externas pendientes:** tabla de pipelines, reglas de precios personalizados, titularidad fiscal/documental de la persona natural, proveedor de pagos y reglas contables interpartes.

Las seis semanas priorizan **MVP administrativo y piloto**. No se garantiza la finalización de ambas tiendas completas, integración real de pagos, facturación DIAN ni nómina legal integral dentro del mismo plazo sin ampliar capacidad y aprobar alcance. Para el corte de implementación y decisiones, consulta [docs/estado.md](docs/estado.md) y [docs/decisiones.md](docs/decisiones.md).
