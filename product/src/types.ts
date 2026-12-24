export type Role = "owner" | "admin" | "finance" | "gate";
export type Retreat = {
  id: string;
  name: string;
  venue: string;
  starts_on: string;
  ends_on: string;
  capacity: number;
  price_kobo: number;
};
export type Branch = { id: string; name: string };
export type Attendee = {
  id: string;
  event_id: string;
  branch_id: string;
  order_id: string;
  name: string;
  category: string;
  code: string;
  eligible: boolean;
};
export type Order = {
  id: string;
  event_id: string;
  branch_id: string;
  contact_name: string;
  total_kobo: number;
};
export type Payment = {
  id: string;
  order_id: string;
  amount_kobo: number;
  reference: string;
  status: "pending" | "approved" | "rejected";
  note: string;
  created_at: string;
};
export type CheckIn = {
  id: string;
  attendee_id: string;
  event_id: string;
  day: string;
  created_at: string;
};
export type Audit = { id: string; action: string; created_at: string };
export type Snapshot = {
  organisation: { id: string; name: string };
  role: Role;
  events: Retreat[];
  branches: Branch[];
  attendees: Attendee[];
  orders: Order[];
  payments: Payment[];
  checkins: CheckIn[];
  audit: Audit[];
};
export type PendingScan = {
  id: string;
  attendee_id: string;
  event_id: string;
  day: string;
  created_at: string;
  error?: string;
};
export const money = (kobo: number) =>
  new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: "NGN",
    maximumFractionDigits: 0,
  }).format(kobo / 100);
export function days(event: Retreat) {
  const result: string[] = [];
  const d = new Date(event.starts_on + "T00:00:00Z");
  const end = new Date(event.ends_on + "T00:00:00Z");
  while (d <= end && result.length < 31) {
    result.push(d.toISOString().slice(0, 10));
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return result;
}
