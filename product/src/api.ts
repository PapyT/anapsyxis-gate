import { createClient } from "@supabase/supabase-js";
import { demoSeed } from "./demo";
import type { Snapshot } from "./types";
const url = import.meta.env.VITE_SUPABASE_URL,
  key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
export const client = url && key ? createClient(url, key) : null;
export async function rpc(
  operation: string,
  payload: Record<string, unknown> = {},
) {
  if (!client) throw Error("Live workspace is not configured.");
  const { data, error } = await client.rpc("retreat_api", {
    operation,
    payload,
  });
  if (error) throw Error(error.message);
  return data;
}
export function loadDemo(): Snapshot {
  try {
    const saved = JSON.parse(localStorage.getItem("retreat-demo-v1") || "null");
    return saved || demoSeed();
  } catch {
    return demoSeed();
  }
}
export function mutateDemo(
  source: Snapshot,
  op: string,
  p: Record<string, any>,
) {
  const s: Snapshot = structuredClone(source),
    id = () => crypto.randomUUID();
  let result: any = { status: "accepted" };
  const ev = s.events.find((e) => e.id === p.event_id);
  if (op === "create_event") {
    if (p.ends_on < p.starts_on)
      throw Error("End date must follow start date.");
    s.events.unshift({
      id: id(),
      name: p.name,
      venue: p.venue,
      starts_on: p.starts_on,
      ends_on: p.ends_on,
      capacity: p.capacity,
      price_kobo: p.price_kobo,
    });
  } else if (op === "create_branch") {
    if (s.branches.some((b) => b.name.toLowerCase() === p.name.toLowerCase()))
      throw Error("Branch already exists.");
    s.branches.push({ id: id(), name: p.name });
  } else if (op === "register_group") {
    if (!ev) throw Error("Event not found.");
    if (
      s.attendees.filter((a) => a.event_id === ev.id).length +
        p.attendees.length >
      ev.capacity
    )
      throw Error("Event capacity exceeded.");
    if (s.orders.some((o) => o.id === p.request_id))
      return { snapshot: s, result };
    const order = {
      id: p.request_id,
      event_id: ev.id,
      branch_id: p.branch_id,
      contact_name: p.contact_name,
      total_kobo: ev.price_kobo * p.attendees.length,
    };
    s.orders.push(order);
    p.attendees.forEach((a: any) =>
      s.attendees.push({
        ...a,
        id: id(),
        event_id: ev.id,
        branch_id: p.branch_id,
        order_id: order.id,
        code: "DEMO-" + id().slice(0, 8),
        eligible: !order.total_kobo,
      }),
    );
  } else if (op === "record_payment") {
    if (s.payments.some((x) => x.reference === p.reference))
      throw Error("Payment reference already recorded.");
    s.payments.unshift({
      id: p.request_id,
      order_id: p.order_id,
      amount_kobo: p.amount_kobo,
      reference: p.reference,
      note: p.note,
      status: "pending",
      created_at: new Date().toISOString(),
    });
  } else if (op === "review_payment") {
    const pay = s.payments.find((x) => x.id === p.payment_id);
    if (!pay || pay.status !== "pending")
      throw Error("Payment already reviewed.");
    pay.status = p.status;
    pay.note += " | Review: " + p.reason;
  } else if (op === "checkin") {
    const a = s.attendees.find((x) => x.id === p.attendee_id);
    if (!a || !a.eligible)
      throw Error("Group payment has not been fully approved.");
    if (!ev || p.day < ev.starts_on || p.day > ev.ends_on)
      throw Error("Invalid event day.");
    if (s.checkins.some((x) => x.attendee_id === a.id && x.day === p.day))
      result = { status: "duplicate" };
    else
      s.checkins.unshift({
        id: p.request_id,
        attendee_id: a.id,
        event_id: a.event_id,
        day: p.day,
        created_at: new Date().toISOString(),
      });
  } else if (op === "add_member")
    throw Error("Staff accounts are available in a connected workspace.");
  else throw Error("Unknown action.");
  s.attendees.forEach((a) => {
    const o = s.orders.find((x) => x.id === a.order_id);
    a.eligible =
      !!o &&
      s.payments
        .filter((x) => x.order_id === o.id && x.status === "approved")
        .reduce((n, x) => n + x.amount_kobo, 0) >= o.total_kobo;
  });
  s.audit.unshift({
    id: id(),
    action: op.replaceAll("_", " "),
    created_at: new Date().toISOString(),
  });
  localStorage.setItem("retreat-demo-v1", JSON.stringify(s));
  return { snapshot: s, result };
}
export function downloadCsv(rows: unknown[][], name: string) {
  const csv = rows
    .map((row) =>
      row
        .map((v) => {
          let s = String(v ?? "");
          if (/^[=+@\-\t\r]/.test(s)) s = "'" + s;
          return '"' + s.replaceAll('"', '""') + '"';
        })
        .join(","),
    )
    .join("\r\n");
  const url = URL.createObjectURL(
    new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}
