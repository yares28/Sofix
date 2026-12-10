"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { GoalWeb } from "../../lib/teamDynamics";
import { Card, SorareCrest, nameOf, type People } from "./bits";

/**
 * Who the club's LaLiga goals come from (plans/score-timelines.md Feature D, part 2), as the canvas drew it: the three most often
 * part of a goal as their cards, then every goal of the season in a column (by game, oldest first) and every player in a row:
 * scored, set up or on the pitch. Many goals scroll sideways inside the board, newest in view; twelve players a page.
 */
const MIN_MINUTES = 300; // five full games, so one lucky cameo does not top the board

export default function TeamGoalWeb({ web, people, club, played }: { web: GoalWeb; people: People; club: string; played: number }) {
  const rows = Object.entries(web.players)
    .filter(([, [, mins]]) => mins >= MIN_MINUTES)
    .map(([slug, [games, mins, team, part]]) => ({ slug, games, mins, team, part }))
    .sort((a, b) => b.part - a.part || a.team - b.team || b.mins - a.mins);
  const goals = web.games.flatMap((g) => g.goals.map((goal, i) => ({ game: g, first: i === 0, minute: goal[0], scorer: goal[1], assist: goal[2], on: new Set(goal[3]) })));
  const [page, setPage] = useState(0);
  const pages = Math.max(1, Math.ceil(rows.length / 12));
  const shown = rows.slice(page * 12, page * 12 + 12);
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = scroller.current;
    if (node) node.scrollLeft = node.scrollWidth; // the newest goals in view
  }, []);
  if (!goals.length) return null;
  const cols = { "--goals": goals.length } as CSSProperties;
  return (
    <section className="tp-panel tg" aria-labelledby="tg-h">
      <div className="tg-head">
        <h2 id="tg-h">Who {club}&apos;s goals come from</h2>
        <span className="tp-label">{goals.length} goal{goals.length === 1 ? "" : "s"} · {web.games.length} of {played} games read minute by minute</span>
      </div>
      <ol className="tg-podium">
        {rows.slice(0, 3).map((r, i) => (
          <li key={r.slug} className={i === 0 ? "tg-first" : undefined}>
            <Card slug={r.slug} people={people} />
            <span>
              <b>{nameOf(people, r.slug)}</b>
              <strong>{r.part}<small> of {r.team}</small></strong>
              <small>goals while he was on · {((r.team / r.mins) * 90).toFixed(1)} a 90</small>
            </span>
          </li>
        ))}
      </ol>
      <p className="tg-legend tg-legend--out" aria-hidden><i className="tg-g" />scored<i className="tg-a" />set up<i className="tg-on" />on the pitch</p>
      <div className="tg-web" ref={scroller} role="table" aria-label={`${club}'s goals, who scored, set up or was on the pitch`} style={cols}>
        <div className="tg-row tg-row--head" role="row">
          <span className="tg-name tg-legend" role="columnheader">
            <i className="tg-g" aria-hidden />scored<i className="tg-a" aria-hidden />set up<i className="tg-on" aria-hidden />on
          </span>
          {goals.map((g, i) => (
            <span key={i} role="columnheader" className={g.first ? "tg-col tg-col--first" : "tg-col"} aria-label={`${g.game.vs ?? ""} ${g.game.for}–${g.game.against}, ${g.minute}'`}>
              {g.first ? <><SorareCrest src={g.game.crest} name={g.game.vs ?? ""} size={22} /><b>{g.game.for}–{g.game.against}</b></> : <span className="tg-sp" />}
              <small>{g.minute}&apos;</small>
            </span>
          ))}
          <span className="tg-tot" role="columnheader">part</span>
        </div>
        {shown.map((r) => (
          <div className="tg-row" role="row" key={r.slug}>
            <span className="tg-name" role="rowheader"><Card slug={r.slug} people={people} className="tp-card-mini" />{nameOf(people, r.slug)}</span>
            {goals.map((g, i) => (
              <span key={i} role="cell" className={g.first ? "tg-col tg-col--first" : "tg-col"}>
                {g.scorer === r.slug ? <i className="tg-g" role="img" aria-label="scored">G</i> : g.assist === r.slug ? <i className="tg-a" role="img" aria-label="set up">A</i> : g.on.has(r.slug) ? <i className="tg-on" role="img" aria-label="on the pitch" /> : null}
              </span>
            ))}
            <span className="tg-tot" role="cell"><b>{r.part}</b> of {r.team}</span>
          </div>
        ))}
      </div>
      {pages > 1 ? (
        <div className="tg-pager">
          <span>{page * 12 + 1}–{Math.min(rows.length, page * 12 + 12)} of {rows.length} players</span>
          <span>
            <button type="button" aria-label="Previous players" disabled={page === 0} onClick={() => setPage(page - 1)}>‹</button>
            <button type="button" aria-label="Next players" disabled={page >= pages - 1} onClick={() => setPage(page + 1)}>›</button>
          </span>
        </div>
      ) : null}
    </section>
  );
}
