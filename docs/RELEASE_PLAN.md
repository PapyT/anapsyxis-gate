# Retreat operations: pilot release plan

## Product boundary

Start with Nigerian multi-branch retreats/camps of roughly 200–2,000 people. Buyer: event director or finance/registration lead. Proposed value: less roster chasing, accountable group payments and calmer daily admission. These are hypotheses awaiting external paid validation.

Anapsyxis is a working name. Do not assume trademark or domain availability. The existing event's attendees must not become a commercial marketing list without a valid basis and permission.

## Batch 1 — initial workspace (this PR)

- Organisation accounts and owner/admin/finance/gate permissions.
- Configurable event dates, capacity and price.
- Branch directory, named group orders and one-person walk-ins.
- Manual payment records with explicit review and group-level eligibility.
- QR tickets generated inside the app and printable as PDF via the browser.
- Daily gate check-in, retry-safe writes, duplicate detection and offline queue.
- Attendee export, audit feed and a clearly separated fictional demo.

## Batch 2 — complete registration and delivery

- Public, accessible registration page with group/contact separation and data notice.
- CSV import with mapping, validation preview, duplicate review and confirmation.
- Durable email/ticket jobs, resend history and delivery failures visible to organisers.
- Ticket status/revocation, attendee correction and reversible audited gate corrections.
- Branch-scoped coordinator role, staff removal UI and password recovery.
- Pagination and measured load behaviour before larger events.

## Batch 3 — online payments

- Confirm payment-provider account and organiser settlement model.
- Initialise transactions server-side; authenticate webhooks and verify amount, currency, event and order.
- Idempotent fulfilment and durable reconciliation for retries/delayed events.
- Refund/cancellation policy, overpayments and defined partial-payment allocation.
- Payment fixtures and sandbox rehearsals before enabling live collection.

## Pilot acceptance

Run a rehearsal on intended low-cost Android phones and supported iPhones. Check camera permission denial, camera release, duplicate devices, connection flapping, reload while offline, queued-scan recovery, payment changed while offline, event capacity, staff revocation and printed fallbacks. Do not claim flawless offline fraud prevention.

Collect three paid pilots across at least two unrelated organisations. Record setup/support hours, registration/reconciliation effort, failure rates, field scan throughput and contribution after labour. Keep the original scanner available until a deliberate cutover. Do not import live attendees into demo data.

Proposed pricing experiment: ₦75,000 for a managed 500-person retreat pilot, three event days and five remote support hours. This is an experiment, not a confirmed market price. Payment processing, messaging, travel and on-site staffing are separate.

## Expansion only after evidence

Meal/session entitlements; sponsor/branch payment allocation; accommodation inventory; approved messaging automation; agency workspaces. Avoid a discovery marketplace, AI planner and full church-management suite during the first pilots.

## Go-to-market work

Interview independent budget owners about their last event and compare the same 500-person scenario against Nigerian ticketing platforms and pretix/Ticket Tailor. Measure how much work still needs a spreadsheet. Obtain actual paid commitments before broadening scope. Do not contact prospects or send proposals automatically.
