# Anapsyxis

Retreat operations for Nigerian organisations: branch registrations, payment reconciliation, attendee tickets and daily check-in.

## Two applications during the transition

- `index.html` is the existing Google Apps Script gate scanner. It is unchanged.
- `product/` is the new React/TypeScript workspace with a dedicated Supabase backend.

The product branch must not replace the live scanner deployment until the new workspace has completed pilot acceptance. The new app runs from `product/`; configure that directory as the hosting build root. See [product setup](product/README.md) and [release plan](docs/RELEASE_PLAN.md).

The product is an early pilot build, not a complete commercial release. Manual payment review is supported; gateway collection, automated delivery, public self-registration, spreadsheet import and refunds remain on the release plan.
