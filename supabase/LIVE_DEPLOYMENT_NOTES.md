# Live deployment notes

Updated: 2026-09-28

The JJ Holdings OS Supabase project has live Edge Function changes that are newer than the function-source folders currently committed on this branch.

## `extract-municipal-signals`

Live Supabase deployment version: 4 (`MunicipalSignalExtractor/2.2`).

Behavior now required:
- rotate monitored municipalities by `last_checked_at` (falling back to `last_success_at`) so failed parsers cannot starve the queue;
- default to 5 municipalities per run, maximum 12;
- accept official municipal tax-sale rows with verified block + lot even when no street address is printed;
- detect two-column parcel-list PDFs and parse each column separately when both sides contain parcel rows;
- keep owner names out of `public_signals`;
- store a null address for parcel-only rows and preserve block/lot as the primary parcel evidence;
- leave an official source unchanged when no safe property-level rows can be parsed.

## `match-public-signals`

Live Supabase deployment version: 6 (`JJHoldingsOS/1.7`).

Behavior now required:
- municipal tax-sale candidates may enter matching with either a street address OR block + lot;
- exact block/lot is queried against NJ GIS before any address fallback;
- parcel-only records can create/link a property only when the NJ GIS match reaches the existing automatic verification threshold and the parcel is residential tax class 2;
- after an exact match, populate the signal's official NJ GIS street address rather than leaving it blank;
- ambiguous, low-confidence, non-residential, or unmatched records remain out of the acquisition queue.

## Scheduling

`jj-municipal-signal-extractor` is a single five-minute rotating job with `limit=5`. The earlier temporary shard jobs were removed after the queue-rotation fix.

Before a future Edge Function deployment from Git, sync the live function source into the repository so these protections are not overwritten.
