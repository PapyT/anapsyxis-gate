import type { Snapshot } from "./types";
export function demoSeed(): Snapshot {
  const event = {
    id: "demo-retreat",
    name: "A gathering to remember",
    venue: "Ile-Ife, Osun State",
    starts_on: "2027-04-15",
    ends_on: "2027-04-17",
    capacity: 500,
    price_kobo: 500000,
  };
  const names = [
    "Ada Okafor",
    "Tomi Adeyemi",
    "Samuel Bello",
    "Grace Eze",
    "Daniel Akinola",
    "Deborah James",
    "Emmanuel Obi",
    "Ruth Adewale",
    "David Ojo",
    "Esther Musa",
    "Joshua Peters",
    "Mary Akande",
  ];
  const branches = [
    { id: "branch-1", name: "Gateway Assembly" },
    { id: "branch-2", name: "Iredapo Assembly" },
    { id: "branch-3", name: "Campus Fellowship" },
  ];
  const orders = branches.map((b, i) => ({
    id: "order-" + i,
    event_id: event.id,
    branch_id: b.id,
    contact_name: ["Chidinma Okafor", "Ayodele Adeyemi", "Blessing James"][i],
    total_kobo: 2000000,
  }));
  const payments = orders.map((o, i) => ({
    id: "payment-" + i,
    order_id: o.id,
    amount_kobo: i === 2 ? 1000000 : 2000000,
    reference: "DEMO-TRANSFER-" + (i + 1),
    status: i === 2 ? ("pending" as const) : ("approved" as const),
    note: "Fictional bank-transfer record",
    created_at: "2027-04-12T12:00:00Z",
  }));
  const attendees = names.map((name, i) => ({
    id: "attendee-" + i,
    event_id: event.id,
    branch_id: branches[Math.floor(i / 4)].id,
    order_id: orders[Math.floor(i / 4)].id,
    name,
    category: i % 3 ? "Participant" : "Volunteer",
    code: "DEMO-" + String(i + 1).padStart(4, "0"),
    eligible: i < 8,
  }));
  return {
    organisation: { id: "demo", name: "Retreat Collective" },
    role: "owner",
    events: [event],
    branches,
    orders,
    payments,
    attendees,
    checkins: attendees
      .slice(0, 5)
      .map((a, i) => ({
        id: "check-" + i,
        attendee_id: a.id,
        event_id: event.id,
        day: event.starts_on,
        created_at: "2027-04-15T08:" + String(10 + i).padStart(2, "0") + ":00Z",
      })),
    audit: [
      {
        id: "audit-1",
        action: "Sample workspace created — all records are fictional",
        created_at: "2027-04-12T12:00:00Z",
      },
    ],
  };
}
