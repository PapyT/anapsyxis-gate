# Retreat workspace

A separate application alongside the original scanner. All demo records are fictional. The application never connects to the old Apps Script endpoint or copies production attendees.

## Run

Use Node 22.12+ or 24+.

```sh
cd product
npm ci
cp .env.example .env.local
npm run dev
```

Without environment variables, the demo workspace is available. For a live workspace, populate `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` with the dedicated project's URL and publishable key. Never use a secret/service-role key in a Vite variable.

The dedicated project created for this build is `anapsyxis-retreats` (`ijgzabeztmrrknqjfzby`, eu-west-1). Its initial schema has already been applied; do not apply `backend/schema.sql` there a second time. The file is a reproducible bootstrap for a new empty project, not a migration to run on an existing production database.

For future schema changes, generate versioned migrations using the Supabase CLI after local iteration. Keep the application schema `retreat` out of the Data API's exposed-schema list. Public clients call the authenticated `public.retreat_api` wrapper.

Configure Auth site/redirect URLs for the intended deployment and verify confirmation-email delivery before inviting pilots. Users create and confirm their own accounts. The first user creates an organisation; an owner can add another confirmed account as administrator, finance reviewer or gate volunteer. The app does not send staff invitations.

## Implemented workflow

1. Create an organisation and a retreat with dates, capacity and per-person naira price.
2. Add branches and register named groups (one-person groups cover walk-ins).
3. Record a manual payment with a unique reference and reconciliation note.
4. An owner or finance reviewer approves/rejects the pending payment with a review note.
5. Group members become eligible when approved payments cover the complete order total. Free orders are eligible immediately.
6. Open/print an attendee's locally generated QR ticket. The QR contains an opaque code, not a name.
7. Select a retreat day, scan or search, and explicitly confirm check-in.
8. Export attendee/attendance CSV and inspect the audit feed.

No payment is collected by this application. There is no automated refund or per-attendee partial allocation. A finance user may record and approve a transfer; strict two-person finance approval is not yet enforced.

## Access model

| Role | Registration/configuration | Payment recording | Payment review | Gate | Finance records |
|---|---|---|---|---|---|
| Owner | Yes | Yes | Yes | Yes | Yes |
| Admin | Yes | Yes | No | Yes | Yes |
| Finance | No | Yes | Yes | No | Yes |
| Gate | No | No | No | Yes | No |

Only the owner can add or change non-owner staff roles. Staff permissions are currently organisation-wide. Branch-scoped coordinator access and staff removal UI are pending; membership deletion in the database revokes subsequent server access.

Application tables have RLS enabled and no client table grants. The private `retreat.api` function is security definer, uses an empty search path and checks `auth.uid()` and a live database membership before every operation. Its public wrapper is security invoker. No role comes from editable user metadata. The security advisor's “RLS enabled, no policy” informational findings are intentional default-deny table protection; do not add permissive policies to silence them.

## Offline limitations

The production build precaches its static app shell. After an authenticated online visit, only the minimum gate dataset is cached per user/organisation for up to 12 hours. Finance records/contact names are not cached. Offline scans are local and provisional. Sync is explicit; duplicate admissions become conflicts for operator acknowledgement. Signing out removes the cached gate list but preserves that user's pending scans, with a warning.

Fully disconnected devices cannot prevent each other's admissions in real time. New registrations, payment changes and membership revocation cannot instantly reach an offline device. Close and reopen the installed app in offline rehearsals; a development server is not an offline deployment. Treat camera hardware, device-loss recovery and cross-browser offline behaviour as field acceptance items, not proven production guarantees.

## Verification

```sh
npm run build
node checks/database.mjs
```

The database check runs the actual SQL against isolated PostgreSQL via PGlite, with separate authenticated identities. It exercises tenant access, roles, table grants, capacity, payment eligibility, retry behaviour, duplicate admission, multiple days and membership revocation.

The browser script exercises the demo registration → payment → approval → check-in → ticket flow. Run a production preview at `127.0.0.1:4173`, install Playwright Chromium, then run `node checks/browser.mjs`. Browser availability is an environment prerequisite.

```sh
npx playwright install chromium
npm run preview -- --host 127.0.0.1 --port 4173
# In a second shell:
node checks/browser.mjs
```

## Hosting

Build root: `product`; build command: `npm ci && npm run build`; publish directory: `dist`. Configure both Vite environment variables before building. The compiled publishable key is intentionally public; all access is protected server-side. Keep `.env.local` out of Git.

No new frontend deployment has been published by this change. Do not change the old scanner's build settings implicitly. The custom product brand/domain, gateway account and transactional-email provider still need selection/configuration.
