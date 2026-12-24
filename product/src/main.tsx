import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import type { Session } from "@supabase/supabase-js";
import { client, rpc, loadDemo, mutateDemo, downloadCsv } from "./api";
import {
  money,
  days,
  type Snapshot,
  type Retreat,
  type Attendee,
  type PendingScan,
} from "./types";
import { Camera } from "./Camera";
import { Ticket } from "./Ticket";
import "./style.css";
type Modal = "event" | "branch" | "group" | "payment" | "staff" | null;
const formatDate = (value: string) =>
  new Date(value + "T12:00:00").toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
function App() {
  const [demo, setDemo] = useState(false),
    [session, setSession] = useState<Session | null>(null),
    [orgs, setOrgs] = useState<{ id: string; name: string }[]>([]),
    [org, setOrg] = useState(""),
    [data, setData] = useState<Snapshot | null>(null),
    [eventId, setEventId] = useState(""),
    [tab, setTab] = useState("Overview"),
    [search, setSearch] = useState(""),
    [filter, setFilter] = useState("all"),
    [modal, setModal] = useState<Modal>(null),
    [ticket, setTicket] = useState<Attendee | null>(null),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState(""),
    [online, setOnline] = useState(navigator.onLine),
    [day, setDay] = useState(""),
    [camera, setCamera] = useState(false),
    [selected, setSelected] = useState<Attendee | null>(null),
    [queue, setQueue] = useState<PendingScan[]>([]),
    [cachedAt, setCachedAt] = useState(""),
    [authReady, setAuthReady] = useState(!client);
  const user = demo ? "demo" : session?.user.id;
  const scope = user && org ? `retreat-v1:${user}:${org}` : "";
  const event = data?.events.find((e) => e.id === eventId) || data?.events[0];
  const people = data?.attendees.filter((a) => a.event_id === event?.id) || [];
  const orders = data?.orders.filter((o) => o.event_id === event?.id) || [];
  const finance = data && data.role !== "gate",
    admin = data && ["owner", "admin"].includes(data.role),
    gate = data && ["owner", "admin", "gate"].includes(data.role),
    review = data && ["owner", "finance"].includes(data.role);
  function notify(message: string) {
    setNotice(message);
  }
  useEffect(() => {
    const on = () => setOnline(true),
      off = () => setOnline(false);
    addEventListener("online", on);
    addEventListener("offline", off);
    return () => {
      removeEventListener("online", on);
      removeEventListener("offline", off);
    };
  }, []);
  useEffect(() => {
    if (!client) return;
    client.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setAuthReady(true);
    });
    const {
      data: { subscription },
    } = client.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => subscription.unsubscribe();
  }, []);
  useEffect(() => {
    if (demo) {
      setData(loadDemo());
      setCachedAt(new Date().toISOString());
      setOrg("demo");
      setOrgs([{ id: "demo", name: "Retreat Collective" }]);
      return;
    }
    if (!session) {
      setData(null);
      setOrg("");
      setOrgs([]);
      return;
    }
    const key = `retreat-organisations:${session.user.id}`;
    if (online)
      rpc("organisations")
        .then((items) => {
          setOrgs(items);
          localStorage.setItem(key, JSON.stringify(items));
        })
        .catch((e) => notify(e.message));
    else {
      try {
        setOrgs(JSON.parse(localStorage.getItem(key) || "[]"));
      } catch {
        setOrgs([]);
      }
    }
  }, [demo, session?.user.id, online]);
  useEffect(() => {
    if (!org && orgs.length) setOrg(orgs[0].id);
  }, [orgs, org]);
  async function refresh() {
    if (demo) return;
    if (!scope || !org) return;
    const fresh: Snapshot = await rpc("snapshot", { organisation_id: org });
    setData(fresh);
    const at = new Date().toISOString();
    setCachedAt(at);
    // Only the minimum gate dataset is cached, never payments or finance contacts.
    const minimal: Snapshot = {
      ...fresh,
      orders: [],
      payments: [],
      audit: [],
      attendees: fresh.attendees.map((a) => ({ ...a, order_id: "" })),
    };
    localStorage.setItem(
      scope + ":gate",
      JSON.stringify({ at, data: minimal }),
    );
  }
  useEffect(() => {
    setSelected(null);
    setQueue([]);
    setData(demo ? loadDemo() : null);
    if (!scope) return;
    try {
      setQueue(JSON.parse(localStorage.getItem(scope + ":queue") || "[]"));
      if (!demo) {
        const cached = JSON.parse(
          localStorage.getItem(scope + ":gate") || "null",
        );
        if (cached && Date.now() - Date.parse(cached.at) < 12 * 3600000) {
          setData(cached.data);
          setCachedAt(cached.at);
        }
      }
    } catch {}
    if (!demo && online)
      refresh().catch((e) => {
        setData(null);
        notify(e.message);
      });
  }, [scope, demo]);
  useEffect(() => {
    if (!demo && online && scope) refresh().catch((e) => notify(e.message));
  }, [online]);
  useEffect(() => {
    if (event) {
      setEventId(event.id);
      setDay(days(event)[0]);
      setSelected(null);
    }
  }, [event?.id]);
  useEffect(() => {
    setSearch("");
    setSelected(null);
    setFilter("all");
    setCamera(false);
  }, [tab, event?.id]);
  function saveQueue(items: PendingScan[]) {
    setQueue(items);
    if (scope) localStorage.setItem(scope + ":queue", JSON.stringify(items));
  }
  async function mutate(op: string, p: Record<string, unknown>) {
    if (!data) throw Error("Workspace unavailable.");
    if (demo) {
      const next = mutateDemo(data, op, p);
      setData(next.snapshot);
      return next.result;
    }
    if (!online) throw Error("Reconnect to make this change.");
    const r = await rpc(op, { ...p, organisation_id: org });
    await refresh();
    return r;
  }
  async function submit(op: string, p: Record<string, unknown>) {
    setBusy(true);
    try {
      await mutate(op, p);
      setModal(null);
      notify("Saved successfully.");
    } catch (e) {
      notify((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function checkIn(a: Attendee) {
    if (!event || busy) return;
    if (!a.eligible) {
      notify("This group’s payment must be fully approved before admission.");
      return;
    }
    if (
      queue.some((q) => q.attendee_id === a.id && q.day === day) ||
      data?.checkins.some((c) => c.attendee_id === a.id && c.day === day)
    ) {
      notify("This attendee is already recorded for this day.");
      return;
    }
    const scan = {
      id: crypto.randomUUID(),
      attendee_id: a.id,
      event_id: event.id,
      day,
      created_at: new Date().toISOString(),
    };
    if (!online) {
      if (!cachedAt || Date.now() - Date.parse(cachedAt) > 12 * 3600000) {
        notify("Offline list expired. Reconnect before admitting attendees.");
        return;
      }
      saveQueue([...queue, scan]);
      notify("Saved on this device. Admission is provisional until synced.");
      setSelected(null);
      return;
    }
    setBusy(true);
    try {
      const r = await mutate("checkin", { ...scan, request_id: scan.id });
      notify(
        r.status === "duplicate"
          ? "Already checked in on another device."
          : "Check-in confirmed.",
      );
      setSelected(null);
    } catch (e) {
      notify((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function sync() {
    if (!online || busy) return;
    setBusy(true);
    try {
      if (!demo) {
        const verified = await client!.auth.getUser();
        if (verified.error) throw verified.error;
        await refresh();
      }
      const remaining: PendingScan[] = [];
      let accepted = 0;
      for (const scan of queue) {
        try {
          const r = demo
            ? mutateDemo(loadDemo(), "checkin", {
                ...scan,
                request_id: scan.id,
              }).result
            : await rpc("checkin", {
                ...scan,
                request_id: scan.id,
                organisation_id: org,
              });
          if (r.status === "duplicate")
            remaining.push({
              ...scan,
              error:
                "Another device already admitted this ticket. Review the physical admission.",
            });
          else accepted++;
        } catch (e) {
          remaining.push({ ...scan, error: (e as Error).message });
        }
      }
      saveQueue(remaining);
      if (demo) setData(loadDemo());
      else await refresh();
      notify(`${accepted} scan(s) synced. ${remaining.length} need review.`);
    } catch (e) {
      notify((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function findCode(raw: string) {
    setCamera(false);
    const code = raw.trim().replace(/^retreat:/, "");
    const a = people.find((a) => a.code === code);
    if (a) setSelected(a);
    else notify("Ticket not found in this event.");
  }
  async function logout() {
    if (
      queue.length &&
      !confirm(
        "There are unsynced scans on this device. Sign out and leave them here for your next session?",
      )
    )
      return;
    if (scope) localStorage.removeItem(scope + ":gate");
    if (demo) {
      setDemo(false);
      setData(null);
      setOrg("");
      setOrgs([]);
    } else await client?.auth.signOut();
    setTab("Overview");
    setQueue([]);
    setSelected(null);
    setTicket(null);
  }
  function exportPeople() {
    downloadCsv(
      [
        [
          "Name",
          "Branch",
          "Category",
          "Ticket code",
          "Payment eligible",
          ...(event ? days(event) : []),
        ],
        ...people.map((a) => [
          a.name,
          data?.branches.find((b) => b.id === a.branch_id)?.name,
          a.category,
          a.code,
          a.eligible ? "Yes" : "No",
          ...(event
            ? days(event).map((d) =>
                data?.checkins.some(
                  (c) => c.attendee_id === a.id && c.day === d,
                )
                  ? "Checked in"
                  : "",
              )
            : []),
        ]),
      ],
      "retreat-attendees.csv",
    );
  }
  if (!authReady) return <div className="loading">Opening your workspace…</div>;
  if (!demo && !session)
    return (
      <Welcome onDemo={() => setDemo(true)} onNotice={notify} notice={notice} />
    );
  if (!data)
    return (
      <div className="onboarding">
        <Logo />
        <h1>Your next gathering starts here.</h1>
        {orgs.length ? (
          <>
            <p>Select your organisation.</p>
            {orgs.map((o) => (
              <button key={o.id} onClick={() => setOrg(o.id)}>
                {o.name}
              </button>
            ))}
          </>
        ) : (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              try {
                const f = new FormData(e.currentTarget);
                const r = await rpc("create_organisation", {
                  name: f.get("name"),
                });
                setOrgs(await rpc("organisations"));
                setOrg(r.id);
              } catch (e) {
                notify((e as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            <label>
              Organisation name
              <input
                name="name"
                required
                minLength={2}
                maxLength={120}
                placeholder="Your church, network or team"
              />
            </label>
            <button disabled={busy || !online} className="primary">
              Create workspace
            </button>
          </form>
        )}
        <p role="status">{notice}</p>
        <button className="text-button" onClick={logout}>
          Sign out
        </button>
      </div>
    );
  const checked = people.filter((a) =>
    data.checkins.some((c) => c.attendee_id === a.id && c.day === day),
  ).length;
  const paid = data.payments
      .filter(
        (p) =>
          p.status === "approved" && orders.some((o) => o.id === p.order_id),
      )
      .reduce((n, p) => n + p.amount_kobo, 0),
    due = orders.reduce(
      (n, o) =>
        n +
        Math.max(
          0,
          o.total_kobo -
            data.payments
              .filter((p) => p.order_id === o.id && p.status === "approved")
              .reduce((n, p) => n + p.amount_kobo, 0),
        ),
      0,
    );
  const pending = data.payments.filter(
    (p) => p.status === "pending" && orders.some((o) => o.id === p.order_id),
  );
  const visible = people
    .filter((a) =>
      (
        a.name +
        " " +
        a.code +
        " " +
        data.branches.find((b) => b.id === a.branch_id)?.name
      )
        .toLowerCase()
        .includes(search.toLowerCase()),
    )
    .filter(
      (a) =>
        filter === "all" || (filter === "eligible" ? a.eligible : !a.eligible),
    );
  const navigation = [
    "Overview",
    "Registrations",
    "Branches",
    ...(finance ? ["Payments"] : []),
    ...(gate ? ["Check-in"] : []),
    "Activity",
  ];
  return (
    <div className="app">
      <aside>
        <Logo />
        <div className="workspace-label">WORKSPACE</div>
        <select
          aria-label="Organisation"
          value={org}
          onChange={(e) => {
            setData(null);
            setOrg(e.target.value);
          }}
        >
          {orgs.map((o) => (
            <option value={o.id} key={o.id}>
              {o.name}
            </option>
          ))}
        </select>
        <nav>
          {navigation.map((item, i) => (
            <button
              key={item}
              className={tab === item ? "active" : ""}
              onClick={() => setTab(item)}
            >
              <span className="nav-icon">
                {["◫", "☷", "⌘", "◉", "⌁", "◷"][i]}
              </span>
              {item}
              {item === "Payments" && pending.length > 0 && (
                <b>{pending.length}</b>
              )}
            </button>
          ))}
        </nav>
        <div className="sidebar-footer">
          <div className="avatar">{data.organisation.name.slice(0, 1)}</div>
          <div>
            <strong>
              {demo ? "Demo organiser" : session?.user.email?.split("@")[0]}
            </strong>
            <small>{data.role} access</small>
          </div>
          <button aria-label="Sign out" title="Sign out" onClick={logout}>
            ↗
          </button>
        </div>
      </aside>
      <div className="workspace">
        <header>
          <span>
            Retreat workspace <span className="crumb">/ {tab}</span>
          </span>
          <div className="header-actions">
            <span className={"connection " + (online ? "" : "offline")}>
              <i />
              {online ? "Online" : "Offline"}
            </span>
            {queue.length > 0 && (
              <button onClick={sync} disabled={!online || busy}>
                {queue.length} pending · Sync
              </button>
            )}
            {data.role === "owner" && (
              <button onClick={() => setModal("staff")}>Add staff</button>
            )}
            <span className="avatar small">{data.organisation.name[0]}</span>
          </div>
        </header>
        {demo && (
          <div className="demo-banner">
            <span>DEMO WORKSPACE</span> Fictional records, saved only in this
            browser. No payments are collected.
            <button
              onClick={() => {
                if (confirm("Reset all demo changes?")) {
                  localStorage.removeItem("retreat-demo-v1");
                  setData(loadDemo());
                  saveQueue([]);
                  notify("Demo reset.");
                }
              }}
            >
              Reset demo
            </button>
          </div>
        )}
        {!online && (
          <div className="offline-banner">
            Offline gate list · Last downloaded{" "}
            {cachedAt ? new Date(cachedAt).toLocaleString() : "not available"}.
            New registrations and changed payments may be missing. Offline
            admissions are provisional.
          </div>
        )}
        <main>
          <div className="page-top">
            <div>
              <div className="eyebrow">
                A LITTLE LESS ADMIN. A LOT MORE CONNECTION.
              </div>
              <h1>{tab === "Overview" ? "Bring everyone together." : tab}</h1>
              <p className="subtitle">
                {
                  (
                    {
                      Overview:
                        "A clear view of your retreat, from the first registration to the final check-in.",
                      Registrations:
                        "Every person, every branch, one organised guest list.",
                      Branches:
                        "Keep your delegations connected and their numbers in view.",
                      Payments:
                        "Match transfers to groups. Keep every approval accountable.",
                      "Check-in": "A warm welcome, without the queue.",
                      Activity: "A record of the changes behind your event.",
                    } as Record<string, string>
                  )[tab]
                }
              </p>
            </div>
            {admin && (
              <button
                className="primary"
                disabled={!online}
                onClick={() => setModal("event")}
              >
                ＋ Create event
              </button>
            )}
          </div>
          <section className="event-strip">
            <div className="event-mark">↟</div>
            <div>
              <span className="eyebrow">CURRENT RETREAT</span>
              <h3>{event?.name || "Create your first retreat"}</h3>
              <p>
                {event
                  ? `${formatDate(event.starts_on)} — ${formatDate(event.ends_on)} · ${event.venue}`
                  : "Your events will appear here."}
              </p>
            </div>
            {data.events.length > 0 && (
              <select
                aria-label="Current retreat"
                value={event?.id}
                onChange={(e) => setEventId(e.target.value)}
              >
                {data.events.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.name}
                  </option>
                ))}
              </select>
            )}
          </section>
          {notice && (
            <div className="notice" role="status">
              {notice}
              <button
                aria-label="Dismiss notification"
                onClick={() => setNotice("")}
              >
                ×
              </button>
            </div>
          )}
          {!event ? (
            <div className="empty">
              <h2>Make room for your next gathering.</h2>
              <p>
                Create an event, add your branches, then register your first
                group.
              </p>
              {admin && (
                <button className="primary" onClick={() => setModal("event")}>
                  Create your first event
                </button>
              )}
            </div>
          ) : (
            <>
              {tab === "Overview" && (
                <>
                  <div className="stats">
                    <Stat
                      label="REGISTERED PEOPLE"
                      value={String(people.length)}
                      detail={`of ${event.capacity} available places`}
                      icon="☷"
                    />
                    <Stat
                      label="BRANCHES REPRESENTED"
                      value={String(
                        new Set(people.map((a) => a.branch_id)).size,
                      )}
                      detail="Connected through one workspace"
                      icon="⌘"
                    />
                    {finance ? (
                      <>
                        <Stat
                          label="APPROVED PAYMENTS"
                          value={money(paid)}
                          detail="Reviewed manual payment records"
                          icon="↗"
                        />
                        <Stat
                          label="OUTSTANDING BALANCE"
                          value={money(due)}
                          detail={`${pending.length} payment(s) awaiting review`}
                          icon="◷"
                        />
                      </>
                    ) : (
                      <Stat
                        label="CHECKED IN"
                        value={String(checked)}
                        detail="For the selected event day"
                        icon="✓"
                      />
                    )}
                  </div>
                  <div className="overview-grid">
                    <section className="panel">
                      <PanelHead
                        title="Your branches, in view"
                        subtitle="Registration and arrival progress"
                        action={admin ? () => setModal("branch") : undefined}
                        actionLabel="Add branch"
                      />
                      <BranchRows data={data} people={people} day={day} />
                    </section>
                    <section className="arrival-card">
                      <div className="eyebrow">READY FOR A WARM WELCOME</div>
                      <h2>
                        Good gatherings
                        <br />
                        start at the gate.
                      </h2>
                      <p>
                        One ticket for every retreat day. Find your guests,
                        confirm their place, and welcome them in.
                      </p>
                      <div className="arrival-count">
                        {checked}
                        <span> / {people.length} arrived</span>
                      </div>
                      {gate && (
                        <button onClick={() => setTab("Check-in")}>
                          Open check-in <span>↗</span>
                        </button>
                      )}
                    </section>
                  </div>
                  <section className="panel">
                    <PanelHead
                      title="Recent registrations"
                      subtitle="The people making this gathering possible"
                      action={() => setTab("Registrations")}
                      actionLabel="View all"
                    />
                    <PeopleTable
                      people={people.slice(-5).reverse()}
                      data={data}
                      day={day}
                      onTicket={setTicket}
                    />
                  </section>
                </>
              )}
              {tab === "Registrations" && (
                <section className="panel">
                  <PanelHead
                    title={`${people.length} people registered`}
                    subtitle="Register a group or a single walk-in. Each person receives their own ticket."
                    action={admin ? () => setModal("group") : undefined}
                    actionLabel="＋ Register group"
                  />
                  <div className="toolbar">
                    <input
                      aria-label="Search registrations"
                      placeholder="Search by name, branch or ticket…"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                    />
                    <select
                      aria-label="Filter eligibility"
                      value={filter}
                      onChange={(e) => setFilter(e.target.value)}
                    >
                      <option value="all">All registrations</option>
                      <option value="eligible">Payment approved</option>
                      <option value="pending">Payment outstanding</option>
                    </select>
                    <button className="secondary" onClick={exportPeople}>
                      Export CSV ↓
                    </button>
                  </div>
                  <PeopleTable
                    people={visible}
                    data={data}
                    day={day}
                    onTicket={setTicket}
                  />
                </section>
              )}
              {tab === "Branches" && (
                <section className="panel">
                  <PanelHead
                    title="Branch directory"
                    subtitle="Organisation-wide branches, with counts for the current retreat."
                    action={admin ? () => setModal("branch") : undefined}
                    actionLabel="＋ Add branch"
                  />
                  <BranchRows data={data} people={people} day={day} />
                </section>
              )}
              {tab === "Payments" && finance && (
                <>
                  <div className="stats three">
                    <Stat
                      label="APPROVED"
                      value={money(paid)}
                      detail="Manually reviewed payments"
                      icon="✓"
                    />
                    <Stat
                      label="OUTSTANDING"
                      value={money(due)}
                      detail="Against registered group totals"
                      icon="◷"
                    />
                    <Stat
                      label="AWAITING REVIEW"
                      value={String(pending.length)}
                      detail="No funds are collected by this workspace"
                      icon="≋"
                    />
                  </div>
                  <section className="panel">
                    <PanelHead
                      title="Payment reconciliation"
                      subtitle="A recorded transfer is not approved until an authorised reviewer confirms it."
                      action={() => setModal("payment")}
                      actionLabel="＋ Record payment"
                    />
                    {data.payments.filter((p) =>
                      orders.some((o) => o.id === p.order_id),
                    ).length === 0 ? (
                      <Empty text="No payments recorded for this retreat." />
                    ) : (
                      <div className="table-scroll">
                        <table>
                          <thead>
                            <tr>
                              <th>Reference / group</th>
                              <th>Amount</th>
                              <th>Status</th>
                              <th>Review</th>
                            </tr>
                          </thead>
                          <tbody>
                            {data.payments
                              .filter((p) =>
                                orders.some((o) => o.id === p.order_id),
                              )
                              .map((p) => (
                                <tr key={p.id}>
                                  <td>
                                    <strong>{p.reference}</strong>
                                    <small>
                                      {
                                        orders.find((o) => o.id === p.order_id)
                                          ?.contact_name
                                      }
                                    </small>
                                    <small>{p.note}</small>
                                  </td>
                                  <td>{money(p.amount_kobo)}</td>
                                  <td>
                                    <Badge value={p.status} />
                                  </td>
                                  <td>
                                    {review && p.status === "pending" ? (
                                      <div className="inline-actions">
                                        {(
                                          ["approved", "rejected"] as const
                                        ).map((status) => (
                                          <button
                                            disabled={busy || !online}
                                            className={
                                              status === "approved"
                                                ? "approve"
                                                : "text-button"
                                            }
                                            key={status}
                                            onClick={() => {
                                              const reason = prompt(
                                                status === "approved"
                                                  ? "Record what you verified (bank statement, reference, amount):"
                                                  : "Why is this payment being rejected?",
                                              );
                                              if (
                                                reason &&
                                                reason.trim().length >= 3
                                              )
                                                submit("review_payment", {
                                                  payment_id: p.id,
                                                  status,
                                                  reason,
                                                });
                                              else if (reason !== null)
                                                notify(
                                                  "A review note of at least three characters is required.",
                                                );
                                            }}
                                          >
                                            {status === "approved"
                                              ? "Approve"
                                              : "Reject"}
                                          </button>
                                        ))}
                                      </div>
                                    ) : (
                                      <span className="muted">
                                        {p.status === "pending"
                                          ? "Finance review required"
                                          : "Reviewed"}
                                      </span>
                                    )}
                                  </td>
                                </tr>
                              ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </section>
                  <p className="footnote">
                    This release records and reviews manual payments. Gateway
                    collection, refunds and partial attendee allocation are not
                    enabled. A group becomes eligible when its approved payments
                    cover its full total.
                  </p>
                </>
              )}
              {tab === "Check-in" && gate && (
                <>
                  <div className="checkin-layout">
                    <section className="panel">
                      <PanelHead
                        title="Welcome your guests"
                        subtitle="Select the event day before scanning."
                      />
                      <div className="scanner-body">
                        <label>
                          Check-in day
                          <select
                            value={day}
                            onChange={(e) => {
                              setDay(e.target.value);
                              setSelected(null);
                            }}
                          >
                            {days(event).map((d, i) => (
                              <option key={d} value={d}>
                                Day {i + 1} · {formatDate(d)}
                              </option>
                            ))}
                          </select>
                        </label>
                        {camera ? (
                          <Camera
                            onScan={findCode}
                            onClose={() => setCamera(false)}
                          />
                        ) : (
                          <button
                            className="scan-launch"
                            onClick={() => setCamera(true)}
                          >
                            <span className="qr-symbol">⌗</span>
                            <strong>Scan a ticket</strong>
                            <span>Open camera</span>
                          </button>
                        )}
                        <form
                          className="manual-lookup"
                          onSubmit={(e) => {
                            e.preventDefault();
                            findCode(
                              String(new FormData(e.currentTarget).get("code")),
                            );
                          }}
                        >
                          <input
                            name="code"
                            aria-label="Ticket code"
                            placeholder="Or paste a ticket code"
                            required
                          />
                          <button className="secondary">Find</button>
                        </form>
                        {selected && (
                          <div className="attendee-result">
                            <Badge
                              value={
                                selected.eligible ? "eligible" : "outstanding"
                              }
                            />
                            <h2>{selected.name}</h2>
                            <p>
                              {
                                data.branches.find(
                                  (b) => b.id === selected.branch_id,
                                )?.name
                              }
                            </p>
                            <button
                              className="primary"
                              disabled={busy || !selected.eligible}
                              onClick={() => checkIn(selected)}
                            >
                              Confirm{" "}
                              {online ? "check-in" : "provisional admission"}
                            </button>
                          </div>
                        )}
                      </div>
                    </section>
                    <section className="panel">
                      <PanelHead
                        title={`${checked} checked in`}
                        subtitle={`${queue.filter((q) => q.event_id === event.id && q.day === day).length} offline scan(s) pending sync`}
                      />
                      <div className="toolbar">
                        <input
                          aria-label="Find attendee"
                          placeholder="Find attendee by name…"
                          value={search}
                          onChange={(e) => setSearch(e.target.value)}
                        />
                      </div>
                      <div className="gate-list">
                        {visible.slice(0, 100).map((a) => (
                          <button key={a.id} onClick={() => setSelected(a)}>
                            <div className="person-avatar">
                              {a.name
                                .split(" ")
                                .map((s) => s[0])
                                .slice(0, 2)
                                .join("")}
                            </div>
                            <div>
                              <strong>{a.name}</strong>
                              <small>
                                {
                                  data.branches.find(
                                    (b) => b.id === a.branch_id,
                                  )?.name
                                }
                              </small>
                            </div>
                            <span>
                              {data.checkins.some(
                                (c) => c.attendee_id === a.id && c.day === day,
                              )
                                ? "✓ Arrived"
                                : queue.some(
                                      (q) =>
                                        q.attendee_id === a.id && q.day === day,
                                    )
                                  ? "Pending sync"
                                  : "→"}
                            </span>
                          </button>
                        ))}
                        {!visible.length && (
                          <Empty text="No matching attendees." />
                        )}
                      </div>
                    </section>
                  </div>
                  {queue.length > 0 && (
                    <section className="panel">
                      <PanelHead
                        title="Offline scan queue"
                        subtitle="Unresolved scans stay on this device until reviewed."
                        action={sync}
                        actionLabel="Sync now"
                      />
                      {queue.map((q) => (
                        <div className="queue-row" key={q.id}>
                          <strong>
                            {data.attendees.find((a) => a.id === q.attendee_id)
                              ?.name || q.attendee_id}
                          </strong>
                          <span>
                            {q.day} · {q.error || "Waiting to sync"}
                          </span>
                          {q.error && (
                            <button
                              onClick={() => {
                                if (
                                  confirm(
                                    "Acknowledge this admission conflict and remove it from this device queue? The server record will not change.",
                                  )
                                )
                                  saveQueue(queue.filter((x) => x.id !== q.id));
                              }}
                            >
                              Acknowledge conflict
                            </button>
                          )}
                        </div>
                      ))}
                    </section>
                  )}
                </>
              )}
              {tab === "Activity" && (
                <section className="panel">
                  <PanelHead
                    title="Workspace activity"
                    subtitle="Server-recorded operations; most recent first."
                  />
                  {data.audit.length ? (
                    data.audit.map((a) => (
                      <div className="activity-row" key={a.id}>
                        <span className="activity-dot" />
                        <strong>{a.action.replaceAll("_", " ")}</strong>
                        <time>{new Date(a.created_at).toLocaleString()}</time>
                      </div>
                    ))
                  ) : (
                    <Empty text="No activity available for this role." />
                  )}
                </section>
              )}
            </>
          )}
          <footer>
            Thoughtfully organised. Warmly welcomed.
            <span>Anapsyxis · Retreat operations</span>
          </footer>
        </main>
      </div>
      {modal && (
        <FormModal
          kind={modal}
          data={data}
          event={event}
          orders={orders}
          busy={busy}
          message={notice}
          onClose={() => setModal(null)}
          onSubmit={submit}
        />
      )}
      {ticket && event && (
        <div className="modal-backdrop ticket-modal">
          <div className="modal">
            <button
              className="close no-print"
              aria-label="Close ticket"
              onClick={() => setTicket(null)}
            >
              ×
            </button>
            <Ticket
              attendee={ticket}
              event={event}
              branch={
                data.branches.find((b) => b.id === ticket.branch_id)?.name || ""
              }
            />
          </div>
        </div>
      )}
    </div>
  );
}
function Logo() {
  return (
    <div className="logo">
      <span>↟</span>
      <div>
        anapsyxis<small>GATHER WELL.</small>
      </div>
    </div>
  );
}
function Stat({
  label,
  value,
  detail,
  icon,
}: {
  label: string;
  value: string;
  detail: string;
  icon: string;
}) {
  return (
    <article className="stat">
      <div className="stat-top">
        {label}
        <span>{icon}</span>
      </div>
      <strong>{value}</strong>
      <p>{detail}</p>
    </article>
  );
}
function PanelHead({
  title,
  subtitle,
  action,
  actionLabel,
}: {
  title: string;
  subtitle: string;
  action?: () => void;
  actionLabel?: string;
}) {
  return (
    <div className="panel-head">
      <div>
        <h3>{title}</h3>
        <p>{subtitle}</p>
      </div>
      {action && (
        <button className="text-button" onClick={action}>
          {actionLabel} ↗
        </button>
      )}
    </div>
  );
}
function Empty({ text }: { text: string }) {
  return (
    <div className="empty">
      <p>{text}</p>
    </div>
  );
}
function Badge({ value }: { value: string }) {
  return (
    <span className={"badge " + value}>
      {value === "eligible"
        ? "Payment approved"
        : value === "outstanding"
          ? "Payment outstanding"
          : value}
    </span>
  );
}
function PeopleTable({
  people,
  data,
  day,
  onTicket,
}: {
  people: Attendee[];
  data: Snapshot;
  day: string;
  onTicket: (a: Attendee) => void;
}) {
  return people.length ? (
    <div className="table-scroll">
      <table>
        <thead>
          <tr>
            <th>Attendee</th>
            <th>Branch</th>
            <th>Registration</th>
            <th>Arrival</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {people.map((a) => (
            <tr key={a.id}>
              <td>
                <div className="person-cell">
                  <span className="person-avatar">
                    {a.name
                      .split(" ")
                      .map((s) => s[0])
                      .slice(0, 2)
                      .join("")}
                  </span>
                  <div>
                    <strong>{a.name}</strong>
                    <small>{a.category}</small>
                  </div>
                </div>
              </td>
              <td>{data.branches.find((b) => b.id === a.branch_id)?.name}</td>
              <td>
                <Badge value={a.eligible ? "eligible" : "outstanding"} />
              </td>
              <td>
                <span className="arrival-status">
                  {data.checkins.some(
                    (c) => c.attendee_id === a.id && c.day === day,
                  )
                    ? "● Checked in"
                    : "Not arrived"}
                </span>
              </td>
              <td>
                <button className="text-button" onClick={() => onTicket(a)}>
                  Ticket ↗
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  ) : (
    <Empty text="No registrations to show yet." />
  );
}
function BranchRows({
  data,
  people,
  day,
}: {
  data: Snapshot;
  people: Attendee[];
  day: string;
}) {
  return data.branches.length ? (
    <div className="branch-rows">
      {data.branches.map((b, i) => {
        const members = people.filter((a) => a.branch_id === b.id);
        const arrived = members.filter((a) =>
          data.checkins.some((c) => c.attendee_id === a.id && c.day === day),
        ).length;
        return (
          <div className="branch-row" key={b.id}>
            <span className={"branch-icon color-" + (i % 3)}>{b.name[0]}</span>
            <div>
              <strong>{b.name}</strong>
              <small>
                {members.length} registered · {arrived} arrived
              </small>
            </div>
            <div className="progress">
              <span
                style={{
                  width:
                    (members.length ? (arrived / members.length) * 100 : 0) +
                    "%",
                }}
              />
            </div>
            <b>{members.length}</b>
          </div>
        );
      })}
    </div>
  ) : (
    <Empty text="Add a branch to begin organising your delegations." />
  );
}
function Welcome({
  onDemo,
  onNotice,
  notice,
}: {
  onDemo: () => void;
  onNotice: (s: string) => void;
  notice: string;
}) {
  const [signUp, setSignUp] = useState(false),
    [busy, setBusy] = useState(false);
  return (
    <div className="welcome">
      <section className="welcome-story">
        <Logo />
        <div className="eyebrow">FOR THE PEOPLE BEHIND THE GATHERING</div>
        <h1>
          Less paperwork.
          <br />
          More presence.
        </h1>
        <p>
          Bring your branches, registrations and retreat days together. Make
          space for what matters.
        </p>
        <div className="welcome-art">
          <div className="arch a1" />
          <div className="arch a2" />
          <div className="arch a3" />
          <span>
            Gather well.
            <br />
            Welcome everyone.
          </span>
        </div>
        <small>Built around the way your retreat actually works.</small>
      </section>
      <section className="welcome-form">
        <div className="eyebrow">YOUR RETREAT, THOUGHTFULLY ORGANISED</div>
        <h2>{signUp ? "Create your account." : "Welcome back."}</h2>
        <p>
          {client
            ? "Sign in to your organisation’s workspace."
            : "Explore the workspace with fictional sample records."}
        </p>
        {client && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              setBusy(true);
              try {
                const credentials = {
                  email: String(f.get("email")),
                  password: String(f.get("password")),
                };
                const r = signUp
                  ? await client!.auth.signUp(credentials)
                  : await client!.auth.signInWithPassword(credentials);
                if (r.error) throw r.error;
                if (signUp)
                  onNotice(
                    "Account created. Check your email to confirm it before signing in.",
                  );
              } catch (e) {
                onNotice((e as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            <label>
              Email
              <input name="email" type="email" autoComplete="email" required />
            </label>
            <label>
              Password
              <input
                name="password"
                type="password"
                autoComplete={signUp ? "new-password" : "current-password"}
                required
                minLength={8}
              />
            </label>
            <button className="primary" disabled={busy}>
              {busy ? "Please wait…" : signUp ? "Create account" : "Sign in"}
            </button>
            <button
              type="button"
              className="text-button"
              onClick={() => setSignUp(!signUp)}
            >
              {signUp
                ? "Already have an account? Sign in"
                : "New here? Create an account"}
            </button>
          </form>
        )}
        <button className="secondary" onClick={onDemo}>
          Explore the demo workspace ↗
        </button>
        <p className="footnote">
          No sign-up needed for the demo. Sample changes stay in this browser.
        </p>
        {notice && (
          <p className="notice" role="status">
            {notice}
          </p>
        )}
      </section>
    </div>
  );
}
function FormModal({
  kind,
  data,
  event,
  orders,
  busy,
  message,
  onClose,
  onSubmit,
}: {
  kind: Exclude<Modal, null>;
  data: Snapshot;
  event: Retreat | undefined;
  orders: Snapshot["orders"];
  busy: boolean;
  message: string;
  onClose: () => void;
  onSubmit: (op: string, p: Record<string, unknown>) => void;
}) {
  const [error, setError] = useState("");
  const [requestId] = useState(() => crypto.randomUUID());
  const titles = {
    event: "Create a retreat",
    branch: "Add a branch",
    group: "Register a group",
    payment: "Record a payment",
    staff: "Add a team member",
  };
  function handle(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const p = Object.fromEntries(f.entries()) as Record<string, any>;
    let op = "";
    if (kind === "event") {
      p.capacity = Number(p.capacity);
      p.price_kobo = Math.round(Number(p.price) * 100);
      delete p.price;
      if (p.ends_on < p.starts_on) {
        setError("End date must follow start date.");
        return;
      }
      op = "create_event";
    }
    if (kind === "branch") op = "create_branch";
    if (kind === "group") {
      p.event_id = event?.id;
      p.attendees = String(p.names)
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean)
        .map((name) => ({ name, category: p.category }));
      if (!p.attendees.length || p.attendees.length > 100) {
        setError("Enter between one and 100 names.");
        return;
      }
      delete p.names;
      op = "register_group";
    }
    if (kind === "payment") {
      p.amount_kobo = Math.round(Number(p.amount) * 100);
      delete p.amount;
      op = "record_payment";
    }
    if (kind === "staff") op = "add_member";
    p.request_id = requestId;
    onSubmit(op, p);
  }
  return (
    <div className="modal-backdrop">
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-title"
      >
        <button
          className="close"
          aria-label="Close dialog"
          onClick={onClose}
          disabled={busy}
        >
          ×
        </button>
        <div className="eyebrow">RETREAT WORKSPACE</div>
        <h2 id="modal-title">{titles[kind]}</h2>
        <form onSubmit={handle}>
          {kind === "event" && (
            <>
              <label>
                Retreat name
                <input
                  name="name"
                  required
                  minLength={2}
                  maxLength={160}
                  autoFocus
                />
              </label>
              <label>
                Venue
                <input name="venue" required maxLength={200} />
              </label>
              <div className="form-grid">
                <label>
                  First day
                  <input type="date" name="starts_on" required />
                </label>
                <label>
                  Last day
                  <input type="date" name="ends_on" required />
                </label>
                <label>
                  Capacity
                  <input
                    name="capacity"
                    type="number"
                    min="1"
                    max="10000"
                    defaultValue="500"
                    required
                  />
                </label>
                <label>
                  Price per person (₦)
                  <input
                    name="price"
                    type="number"
                    min="0"
                    max="1000000"
                    step="0.01"
                    defaultValue="5000"
                    required
                  />
                </label>
              </div>
            </>
          )}
          {kind === "branch" && (
            <label>
              Branch name
              <input
                name="name"
                required
                minLength={2}
                maxLength={120}
                autoFocus
              />
            </label>
          )}
          {kind === "group" && (
            <>
              <p>
                Register one person for a walk-in, or add a delegation. Payment
                approval is a separate step.
              </p>
              <label>
                Branch
                <select name="branch_id" required>
                  <option value="">Select a branch</option>
                  {data.branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Group contact name
                <input
                  name="contact_name"
                  minLength={2}
                  maxLength={120}
                  required
                />
              </label>
              <label>
                Category
                <select name="category">
                  <option>Participant</option>
                  <option>Volunteer</option>
                  <option>Leader</option>
                </select>
              </label>
              <label>
                Attendee names, one per line
                <textarea
                  name="names"
                  rows={5}
                  required
                  placeholder={"Ada Okafor\nSamuel Bello"}
                />
              </label>
              <p className="footnote">
                Each person gets their own ticket. Price:{" "}
                {money(event?.price_kobo || 0)} per person.
              </p>
            </>
          )}
          {kind === "payment" && (
            <>
              <label>
                Registration group
                <select name="order_id" required>
                  <option value="">Select a group</option>
                  {orders.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.contact_name} · {money(o.total_kobo)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Amount received (₦)
                <input
                  name="amount"
                  type="number"
                  min="0.01"
                  step="0.01"
                  max="10000000"
                  required
                />
              </label>
              <label>
                Unique bank / payment reference
                <input
                  name="reference"
                  minLength={3}
                  maxLength={160}
                  required
                />
              </label>
              <label>
                Evidence / reconciliation note
                <textarea
                  name="note"
                  required
                  minLength={3}
                  maxLength={500}
                  rows={3}
                  placeholder="Describe the bank record to verify. Do not enter card details."
                />
              </label>
              <p className="footnote">
                This records a pending payment. It does not charge an account or
                approve admission.
              </p>
            </>
          )}
          {kind === "staff" && (
            <>
              <p>
                The person must first create and confirm an account. Their role
                applies to this organisation.
              </p>
              <label>
                Staff email
                <input type="email" name="email" required />
              </label>
              <label>
                Role
                <select name="role">
                  <option value="gate">Gate volunteer</option>
                  <option value="finance">Finance reviewer</option>
                  <option value="admin">Event administrator</option>
                </select>
              </label>
            </>
          )}
          {error && <p role="alert">{error}</p>}
          {message && <p role="status">{message}</p>}
          <button className="primary" disabled={busy}>
            {busy
              ? "Saving…"
              : "Save " + (kind === "group" ? "registration" : kind)}
          </button>
          <button
            type="button"
            className="secondary"
            onClick={onClose}
            disabled={busy}
          >
            Cancel
          </button>
        </form>
      </div>
    </div>
  );
}
createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
