import { absenceText } from "../../lib/absence";
import type { PlayerKind } from "../../lib/lineups";
import type { Absence } from "../../lib/playerHistory";

const day = (iso: string) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/Madrid" }).format(new Date(iso));

/** The absence spells Sofix read; null when they could not be read. */
export default function PlayerAbsences({ absences, now }: { absences: Absence[] | null; now: string }) {
  const date = new Date(now);
  return (
    <section className="pd-card pd-absences" aria-labelledby="saved-absences-title">
      <h2 id="saved-absences-title">Injuries and suspensions</h2>
      {!absences ? <p className="pd-foot">Saved absences could not be read. Try again in a minute.</p> : !absences.length ? <p className="pd-foot">No absence spells saved yet. This does not mean he has never been injured.</p> : <>
        <ol>{absences.map(a => {
          const text = absenceText({ name: "", kind: a.kind as PlayerKind, cause: a.cause ?? undefined }, null, date);
          return <li key={a.id}><div><b>{a.kind === "out" ? "Out" : a.kind === "doubt" ? "Doubtful" : "Suspended"}</b><span>First seen {day(a.first_seen)} · last seen {day(a.last_seen)}</span></div>{text.cause ? <p>{text.causeFf ? "FF’s words: " : ""}{text.cause}</p> : null}<p>{a.back ? `Returned by ${day(a.back)}` : `Still reported at the last reading, ${day(a.last_seen)}`}</p>{a.url ? <a href={a.url} target="_blank" rel="noreferrer">Futbol Fantasy</a> : <span>Futbol Fantasy</span>}</li>;
        })}</ol>
        <p className="pd-foot">Dates are when Sofix read the report, rather than a medical diagnosis. A failed read leaves the spell open.</p>
      </>}
    </section>
  );
}
