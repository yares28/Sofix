import { day, oppCode, shortName, type Fixture } from "../../lib/squads";
import SorareImage from "../play/SorareImage";
import { versus } from "../../lib/venue";

/** The club's next league games in the fixture grid's colours (1 easiest), so a team is bought before an easy run. */
export default function FixtureRun({ run, who }: { run: Fixture[]; who?: string }) {
  if (!run.length) return null;
  return (
    <div className="sq-run">
      <span className="sq-run-h">{who ? `${shortName(who)}, next` : "Next games"}</span>
      <ol>
        {run.map((g) => (
          <li key={g.date} className={g.bucket ? `f${g.bucket}` : "sq-run-off"}
            aria-label={`${versus(g.home, g.opponent)}, ${day(g.date)}${g.label ? `: ${g.label}` : ""}`}>
            <SorareImage src={g.crest} width={18} height={18} />
            <b>{oppCode(g.opponent)}</b><small>{g.home ? "H" : "A"}</small>
          </li>
        ))}
      </ol>
    </div>
  );
}
