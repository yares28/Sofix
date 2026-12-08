"use client";

import { useRef, useState } from "react";
import Link from "../navigation/NavigationLink";
import SorareImage from "../play/SorareImage";
import Shield from "../lineups/Shield";
import { CAUSE_NAME, CAUSE_RULE, causeRows, weekShares, type Cause, type MissExample, type Misses } from "../../lib/misses";
import { ROLE_NAME } from "../../lib/playerDesk";
import type { XsVersion } from "../../lib/xs";

const count = (n: number) => n.toLocaleString("en-GB");
const pct = (n: number) => (n > 0 && n < 0.005 ? "<1%" : `${Math.round(n * 100)}%`);
const day = (iso: string | null | undefined) =>
  iso ? new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "Europe/Madrid" }).format(new Date(iso)) : "";
const sorareArt = (url: string | null | undefined) =>
  !!url && (url.startsWith("https://assets.sorare.com/") || url.startsWith("https://frontend-assets.sorare.com/"));

function Opponent({ name, crest }: { name: string; crest: string | null | undefined }) {
  return (
    <span className="wm-opp">
      {sorareArt(crest) ? <SorareImage src={crest!} width={18} height={20} /> : <Shield crest={crest ?? null} code={name.slice(0, 3).toUpperCase()} width={18} />}
      {name}
    </span>
  );
}

/** What the game itself says for one miss: minutes or role, never the cause's name again. */
function detail(cause: Cause, one: MissExample): string {
  if (cause === "role" && one.role) return `${ROLE_NAME[one.role] ?? one.role}${one.usual ? `, not ${ROLE_NAME[one.usual] ?? one.usual}` : ""}`;
  if ((cause === "subbed-off" || cause === "came-on") && one.mins) return `${one.mins} min`;
  return "";
}

function Example({ cause, one }: { cause: Cause; one: MissExample }) {
  const name = one.name ?? one.slug;
  const extra = detail(cause, one);
  return (
    <li className="wm-ex">
      <Link href={`/players/${one.slug}`} prefetch={false} className="wm-art" aria-label={`${name}: open his page`}>
        {sorareArt(one.pic) ? <SorareImage src={one.pic!} width={84} height={126} /> : <span aria-hidden="true">{name.split(" ").map((w) => w[0]).join("").slice(0, 2)}</span>}
      </Link>
      <div className="wm-ex-body">
        <Link href={`/players/${one.slug}`} prefetch={false} className="wm-ex-name">{name}</Link>
        <p className="wm-ex-game">
          {one.opponent ? <Opponent name={`v ${one.opponent}`} crest={one.opponentCrest} /> : null}
          <span>{day(one.kickoff)}</span>
        </p>
        <p className="wm-ex-num">
          <span>xS {one.xs.toFixed(0)}</span>
          <b className={one.xs > one.score ? "wm-high" : "wm-low"}>{one.score.toFixed(0)}</b>
        </p>
        {extra ? <p className="wm-ex-extra">{extra}</p> : null}
      </div>
    </li>
  );
}

/**
 * Audit · why xS missed (plans/score-timelines.md L): the version picked above, its misses of more than 10 points by cause, how
 * each cause moved week by week, and the latest misses it explains, each player as his card.
 */
export default function WhyMissed({ misses, version }: { misses: Misses | null; version: XsVersion }) {
  const data = misses?.versions[version];
  const rows = causeRows(data);
  const [picked, setPicked] = useState<Cause | null>(null);
  const detailRef = useRef<HTMLDivElement>(null);
  // On a phone the detail sits under the list: bring it into view when a tap changed it off screen.
  const pick = (next: Cause) => {
    setPicked(next);
    requestAnimationFrame(() => {
      const box = detailRef.current?.getBoundingClientRect();
      if (box && box.top > window.innerHeight * 0.6) {
        const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        detailRef.current?.scrollIntoView({ behavior: still ? "auto" : "smooth", block: "start" });
      }
    });
  };
  const cause = rows.find((r) => r.cause === picked) ?? rows[0];
  if (!misses || !data || !cause) {
    return (
      <section className="au-w wm" aria-labelledby="wm-title">
        <h2 id="wm-title" className="wm-title">Why Sofix {version} missed</h2>
        <p className="wm-empty" role="status">{misses ? `No game of Sofix ${version} has been checked against its kept timeline yet.` : "Shown after the next timelines run."}</p>
      </section>
    );
  }
  const weeks = weekShares(data.weeks, cause.cause);
  const examples = misses.examples[version]?.[cause.cause] ?? [];
  return (
    <section className="au-w wm" aria-labelledby="wm-title">
      <header className="wm-head">
        <h2 id="wm-title" className="wm-title">Why Sofix {version} missed</h2>
        <p className="ax-sub">{count(data.missed)} of {count(data.cases)} games off by more than {misses.limit}</p>
      </header>
      <div className="wm-grid">
        <ol className="wm-causes" aria-label="Causes, most misses first">
          {rows.map((row) => (
            <li key={row.cause}>
              <button type="button" className="wm-cause" aria-pressed={row.cause === cause.cause} onClick={() => pick(row.cause)}>
                <span className="wm-cause-name">{CAUSE_NAME[row.cause]}</span>
                <span className="wm-bar" aria-hidden="true"><i style={{ transform: `scaleX(${row.share})` }} /></span>
                <b className="wm-share">{pct(row.share)}</b>
              </button>
            </li>
          ))}
        </ol>
        <div className="wm-detail" key={`${version}-${cause.cause}`} ref={detailRef}>
          <p className="wm-rule">{CAUSE_RULE[cause.cause]}</p>
          <div className="wm-figures">
            <p><b>{count(cause.misses)}</b><span>misses</span></p>
            <p><b>{count(Math.round(cause.points))}</b><span>points off</span></p>
            <p><b>{pct(cause.high / cause.misses)}</b><span>xS too high</span></p>
          </div>
          <figure className="wm-weeks">
            <figcaption>Share of each gameweek’s misses</figcaption>
            <ol>
              {weeks.map(({ week, share, missed }) => (
                <li key={week.lock} title={share === null ? `GW ${week.week ?? ""}: no miss` : `GW ${week.week ?? ""}: ${pct(share)} of ${missed} misses`}>
                  <span className="wm-col" aria-hidden="true"><i style={{ transform: `scaleY(${share ?? 0})` }} /></span>
                  <small aria-hidden="true">{week.week ?? ""}</small>
                  <span className="visually-hidden">{share === null ? `GW ${week.week ?? ""}: no miss` : `GW ${week.week ?? ""}: ${pct(share)} of ${missed} misses`}</span>
                </li>
              ))}
            </ol>
          </figure>
          {examples.length ? (
            <ul className="wm-exs" aria-label={`Latest misses: ${CAUSE_NAME[cause.cause]}`}>
              {examples.map((one) => <Example key={`${one.slug}-${one.kickoff}`} cause={cause.cause} one={one} />)}
            </ul>
          ) : null}
        </div>
      </div>
    </section>
  );
}
