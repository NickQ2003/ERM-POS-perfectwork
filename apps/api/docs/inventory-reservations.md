# Inventory reservations (MVP)

## Contract and invariants

- `POST /api/v1/inventory/reservations` accepts owner, catalog variant, location, positive decimal quantity, explicit caller reference, reason, and idempotency key. It returns `201` on creation and `200` for an identical retry.
- `POST /api/v1/inventory/reservations/{id}/release` with an idempotency key releases the complete reservation. An identical key/actor/request replay returns the original response; another key or actor conflicts without disclosing the original operation.
- Both operations, availability, and physical movements require the global `owner` role until granular RBAC exists. Owner must be a `natural_person` party.
- Active reservations are summed against physical stock. The stock is keyed by owner/variant/location. Reserve, release and physical movement use the same PostgreSQL transaction advisory lock; outgoing movements cannot reduce physical stock below active reservations.
- `GET /api/v1/inventory/availability` now reports physical, reserved and available quantities as decimals.
- `GET /api/v1/inventory/reservations` lists reservations for an explicit owner, variant and location, with optional status and `limit`/`offset` pagination. The response excludes reference, reason and idempotency keys; it lets an owner recover active reservations after reloading the UI.
- Feature switch: `APP_INVENTORY_RESERVATIONS_ENABLED` (default `true`). Set `false` to reject reserve/release calls with 503; it does not hide existing active commitments or weaken outgoing movement checks.

## Assumptions and gaps

- References are caller-supplied strings, unique per inventory owner, not inferred to be order IDs and not foreign-keyed to an order. Multi-product/multi-route rules are intentionally not implied.
- Release is total only. No expiry, partial release, conversion to a physical issue, or automatic cleanup is implemented.
- Reserve/release operations write append-only events containing reservation UUID, action, actor UUID, and timestamp only; no business text is copied into the event log. UUIDs can still identify people indirectly. Events and idempotency receipts commit or roll back with the reservation change. Database administrators can still alter the table or its trigger.
- Existing RBAC offers only the global owner gate for this MVP.
- Migration `0020_inventory_reservations` refuses downgrade while any reservation exists, preserving commitments and their audit trail. Archive/remove them through an explicit data-retention procedure before downgrading.

## Example

```http
POST /api/v1/inventory/reservations
Content-Type: application/json
```

```json
{"owner_party_id":"<uuid>","variant_id":"<uuid>","location_id":"<uuid>","quantity":"1.250000","reference":"order-123","reason":"Allocation for order","idempotency_key":"reserve-order-123"}
```

Availability response quantities are JSON decimal strings, e.g. `{"physical":"8.000000","reserved":"1.250000","available":"6.750000"}`.
