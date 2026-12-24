import { useEffect, useState } from "react";
import QRCode from "qrcode";
import type { Attendee, Retreat } from "./types";
export function Ticket({
  attendee,
  event,
  branch,
}: {
  attendee: Attendee;
  event: Retreat;
  branch: string;
}) {
  const [qr, setQr] = useState("");
  useEffect(() => {
    let active = true;
    QRCode.toDataURL("retreat:" + attendee.code, {
      width: 320,
      margin: 2,
      errorCorrectionLevel: "M",
    }).then((v) => {
      if (active) setQr(v);
    });
    return () => {
      active = false;
    };
  }, [attendee.code]);
  return (
    <>
      <article className="ticket">
        <div className="eyebrow">YOUR RETREAT PASS</div>
        <h2>{event.name}</h2>
        <p>{event.venue}</p>
        <div className="ticket-name">{attendee.name}</div>
        <p>
          {branch} · {attendee.category}
        </p>
        {qr && (
          <img src={qr} width="190" height="190" alt="Attendee QR ticket" />
        )}
        <code>{attendee.code}</code>
        <div className="ticket-dates">
          {event.starts_on} — {event.ends_on}
        </div>
        <p className="muted">
          Bring this pass each day. Admission remains subject to approved
          payment and event rules.
        </p>
      </article>
      <button className="primary no-print" onClick={() => window.print()}>
        Print / save as PDF
      </button>
    </>
  );
}
