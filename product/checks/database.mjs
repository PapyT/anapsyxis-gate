// Real PostgreSQL semantics in an isolated PGlite instance; no live customer data.
import { PGlite } from "@electric-sql/pglite";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { randomUUID as uuid } from "node:crypto";
const db = new PGlite();
await db.exec(`create role anon nologin; create role authenticated nologin; create schema auth;
 create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 grant usage on schema auth to authenticated,anon;`);
await db.exec(
  await readFile(new URL("../backend/schema.sql", import.meta.url), "utf8"),
);
const owner = uuid(),
  other = uuid(),
  finance = uuid(),
  gate = uuid();
for (const [id, email] of [
  [owner, "owner@example.test"],
  [other, "other@example.test"],
  [finance, "finance@example.test"],
  [gate, "gate@example.test"],
])
  await db.query("insert into auth.users values($1,$2,now())", [id, email]);
async function call(user, operation, payload = {}) {
  await db.exec("begin;set local role authenticated;");
  try {
    await db.query("select set_config('request.jwt.claim.sub',$1,true)", [
      user,
    ]);
    const r = await db.query(
      "select public.retreat_api($1,$2::jsonb) as result",
      [operation, JSON.stringify(payload)],
    );
    await db.exec("commit");
    return r.rows[0].result;
  } catch (e) {
    await db.exec("rollback");
    throw e;
  }
}
const org = (
  await call(owner, "create_organisation", { name: "Validation Retreat" })
).id;
const p = { organisation_id: org };
await assert.rejects(() => call(other, "snapshot", p), /access denied/);
const event = (
  await call(owner, "create_event", {
    ...p,
    name: "Validation Camp",
    venue: "Test venue",
    starts_on: "2027-04-15",
    ends_on: "2027-04-17",
    capacity: 2,
    price_kobo: 500000,
  })
).id;
const branch = (
  await call(owner, "create_branch", { ...p, name: "First Branch" })
).id;
const order = uuid();
const group = {
  ...p,
  event_id: event,
  branch_id: branch,
  contact_name: "Group lead",
  attendees: [{ name: "First Person" }, { name: "Second Person" }],
  request_id: order,
};
await call(owner, "register_group", group);
assert.equal((await call(owner, "register_group", group)).replayed, true);
await assert.rejects(
  () => call(owner, "register_group", { ...group, request_id: uuid() }),
  /capacity/,
);
let state = await call(owner, "snapshot", p);
assert.equal(state.attendees.length, 2);
assert.equal(state.attendees[0].eligible, false);
const attendee = state.attendees[0].id;
const scan = {
  ...p,
  event_id: event,
  attendee_id: attendee,
  day: "2027-04-15",
  request_id: uuid(),
};
await assert.rejects(() => call(owner, "checkin", scan), /fully approved/);
await call(owner, "add_member", {
  ...p,
  email: "finance@example.test",
  role: "finance",
});
await call(owner, "add_member", {
  ...p,
  email: "gate@example.test",
  role: "gate",
});
await assert.rejects(
  () => call(gate, "create_event", { ...p, name: "Forbidden" }),
  /Administrator/,
);
await assert.rejects(() => call(gate, "record_payment", { ...p }), /Finance/);
const payment = uuid();
await call(finance, "record_payment", {
  ...p,
  order_id: order,
  request_id: payment,
  amount_kobo: 1000000,
  reference: "TEST-APPROVAL-001",
  note: "Matched bank transfer evidence",
});
assert.equal(
  (
    await call(finance, "record_payment", {
      ...p,
      order_id: order,
      request_id: payment,
    })
  ).replayed,
  true,
);
await assert.rejects(
  () =>
    call(gate, "review_payment", {
      ...p,
      payment_id: payment,
      status: "approved",
      reason: "Evidence",
    }),
  /reviewer/,
);
await call(finance, "review_payment", {
  ...p,
  payment_id: payment,
  status: "approved",
  reason: "Amount and bank reference verified",
});
state = await call(gate, "snapshot", p);
assert.equal(state.orders.length, 0);
assert.equal(state.payments.length, 0);
assert.equal(state.attendees[0].eligible, true);
assert.equal((await call(gate, "checkin", scan)).status, "accepted");
assert.equal((await call(gate, "checkin", scan)).replayed, true);
assert.equal(
  (await call(gate, "checkin", { ...scan, request_id: uuid() })).status,
  "duplicate",
);
assert.equal(
  (
    await call(gate, "checkin", {
      ...scan,
      day: "2027-04-16",
      request_id: uuid(),
    })
  ).status,
  "accepted",
);
await assert.rejects(
  () =>
    call(gate, "checkin", { ...scan, day: "2027-04-20", request_id: uuid() }),
  /Invalid event day/,
);
await db.exec("begin;set local role anon;");
try {
  await assert.rejects(
    () => db.query("select public.retreat_api('organisations','{}')"),
    /permission denied/,
  );
} finally {
  await db.exec("rollback");
}
await db.exec("begin;set local role authenticated;");
try {
  await assert.rejects(
    () => db.query("select * from retreat.payments"),
    /permission denied/,
  );
} finally {
  await db.exec("rollback");
}
await db.query(
  "delete from retreat.memberships where organisation_id=$1 and user_id=$2",
  [org, gate],
);
await assert.rejects(() => call(gate, "snapshot", p), /access denied/);
console.log(
  "PASS: tenant isolation, role boundaries, private tables, payment eligibility, capacity, retries, duplicate and multi-day admission, membership revocation.",
);
await db.close();
