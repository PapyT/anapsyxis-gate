# Initial backend validation

The initial schema was applied to the dedicated `anapsyxis-retreats` Supabase project. No records were copied from the Google Sheet, existing scanner or unrelated ClinOps project.

Verified against isolated PostgreSQL with separate fixture identities:

- Unrelated users cannot fetch an organisation snapshot.
- Anonymous clients cannot invoke the workspace API.
- Authenticated clients cannot select private payment tables directly.
- Gate users cannot record or review payments or create events.
- Gate snapshots exclude finance orders/payment records.
- Unapproved groups cannot check in; approved groups can.
- Event capacity is enforced within the registration transaction.
- Retried registration/payment/check-in identifiers do not repeat fulfilment.
- A second request for the same attendee/day reports a duplicate.
- The same ticket can check in on a different valid retreat day.
- Invalid days are rejected and revoked memberships fail subsequent calls.

A live authenticated transaction also exercised organisation creation, event/branch setup, group registration and admission. Synthetic auth and application fixtures were rolled back after the check.

Supabase's security advisor returned informational findings for RLS-enabled private tables with no policies. This is intentional default-deny table protection: the client has no table privileges, and the private RPC checks memberships/roles. See https://supabase.com/docs/guides/database/database-linter?lint=0008_rls_enabled_no_policy. No permissive policies were added.

This does not constitute a production security audit, load certification, payment-provider certification, camera-hardware test or disconnected multi-device field trial. Those remain pilot acceptance work.
