# Lowe's Material Price Book

JJ Holdings OS maintains an internal material price book sourced from public Lowe's category/best-seller pages for renovation underwriting and BBS estimating.

## Current backend

Supabase tables/views:
- `material_items`
- `material_price_observations`
- `material_price_sources`
- `current_material_prices`

Edge Function:
- `refresh-lowes-price-book`

Refresh cadence:
- Daily via `pg_cron`

## Design rules

- Keep this complexity out of the normal operator UI.
- Use the latest observed Lowe's price as the default material-cost reference in rehab estimates.
- Store the observation timestamp and source URL with every price.
- Do not treat a price as guaranteed: local-store pricing, promotions, availability and bulk pricing can differ.
- Prefer representative contractor-grade/value products for underwriting rather than luxury/high-end SKUs unless the scope requires them.
- Material estimates must remain separate from labor, subcontractor, permit, disposal, delivery, tax, contingency and holding costs.
- Allow future replacement of a default Lowe's price with an actual BBS purchase price or supplier quote; actual BBS costs should take precedence for learned estimating.

## Initial renovation categories

The live source registry covers framing lumber, lumber/sheathing, drywall, insulation, interior paint, vinyl plank, flooring, roof shingles, electrical, PVC/pipe fittings, kitchen cabinets, bathroom vanities, toilets, bathroom faucets, tile, laminate flooring, switches/dimmers, exterior doors, interior doors and concrete/masonry.

## Product behavior

Do not add a separate main navigation section just for material prices. Material costs should appear where they are useful: underwriting, rehab scope and BBS cost estimates. A technical price-book detail view may be added later only if needed for audit/debugging.
