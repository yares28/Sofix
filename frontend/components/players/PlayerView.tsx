"use client";

import XsSwap from "../XsSwap";
import { decisiveOf, roleNumbers } from "../../lib/xs";
import { useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { scoreColour } from "../../lib/cards";
import type { MarketPlayer, PlayingPlayer } from "../../lib/play";
import type { Identity, NextGame } from "../../lib/playerPage";
import { gameFactors, sheetGroups, sheetTotal, shapeBars, type Sheet, type Window } from "../../lib/playerSheet";
import { cardOf, ordinal, POSITION_WORD, ROLE_NAME, ROLE_SPOT, type DeskEntry, type RankGroup } from "../../lib/playerDesk";
import { seasonSummary } from "../../lib/playerHistory";
import type { ScoutLine } from "../../lib/scouting";
import CardArt from "../cards/CardArt";
import Link from "../navigation/NavigationLink";
import SorareImage from "../play/SorareImage";
import Image from "next/image";
import { crestSource } from "../Crest";
import PlayerHistory from "./PlayerHistory";
import type { PlayerHistory as History } from "../../lib/playerGames";

const POSITION_NAME = { GK: "goalkeepers", DEF: "defenders", MID: "midfielders", FWD: "forwards" } as const;

const madrid = (iso: string, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Madrid", ...options }).format(new Date(iso)).replace(",", "");
const day = (iso: string): string => madrid(iso, { weekday: "short", day: "numeric", month: "short" });
const dayMonth = (iso: string): string => madrid(iso, { day: "numeric", month: "short" });
const clock = (iso: string): string => madrid(iso, { weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const signed = (n: number): string => `${n >= 0 ? "+" : "−"}${Math.abs(n).toFixed(1)}`;
const euro = (n: number): string => `€${n.toFixed(2)}`;
const asOfLabel = (iso: string): string => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${iso}T12:00:00Z`));
const band = (n: number): CSSProperties => ({ background: scoreColour(n).fill, color: scoreColour(n).ink });

/** A score on Sorare's hexagon, coloured by its band. */
function Hex({ value, size = "m", ring = false, label }: { value: number; size?: "s" | "m" | "l"; ring?: boolean; label?: string }) {
  const n = Math.round(value);
  return ring ? (
    <span className={`pd-hx pd-hx--${size} pd-hx--ring`} style={{ background: scoreColour(n).fill }} aria-label={label}>
      <span>{n}</span>
    </span>
  ) : (
    <span className={`pd-hx pd-hx--${size}`} style={band(n)} aria-label={label}>{n}</span>
  );
}

/** A crest (Sorare's, else a board's from football-data or UEFA), or a grey shield where neither has one. */
function Crest({ src, name, size = 22 }: { src: string | null | undefined; name: string; size?: number }) {
  const box = { width: size * 0.86, height: size };
  const board = crestSource(src);
  if (board) return <Image src={board} alt={name} width={size} height={size} unoptimized loading="lazy" referrerPolicy="no-referrer" />;
  if (src) return <SorareImage src={src} alt={name} width={size} height={size} />;
  return name ? <span className="pd-shield" role="img" aria-label={name} style={box} /> : <span className="pd-shield" aria-hidden style={box} />;
}

export type AheadGame = { kickoff: string; competition: string; venue: "H" | "A"; opponent: string; xs: number; crest: string | null; fdr?: { band: number; title: string } };
type Ranks = { laliga: { of: number; groups: RankGroup[] } | null; all: { of: number; groups: RankGroup[] } } | null;

export default function PlayerView({
  slug,
  identity,
  planned,
  sheet,
  asOf,
  next,
  league = null,
  history,
  now,
  desk = null,
  scout = null,
  role = null,
  ahead = [],
  ranks = null,
  verdict = null,
  seasonCard = null,
  ownCard = null,
}: {
  slug: string;
  /** Sofix's verdict, a band right under the hero's top (components/players/Verdict.tsx) */
  verdict?: ReactNode;
  identity: Identity;
  planned: PlayingPlayer | null;
  /** His selected-GW index row when he is not in your plans. */
  league?: MarketPlayer | null;
  sheet: Sheet | null;
  asOf: string;
  next: NextGame[];
  history: History | null;
  now: string;
  /** What the timelines job keeps on him (plans/score-timelines.md J, T): profile, last starts with crests, roles, card positions, best buy. */
  desk?: DeskEntry | null;
  /** One line from Stats' scouting views: back from a break, still out, or a cap gem. */
  scout?: ScoutLine | null;
  /** Where he plays in his next game ("RB"), else usually. */
  role?: string | null;
  /** His games ahead with Sofix's xS if he starts. */
  ahead?: AheadGame[];
  ranks?: Ranks;
  /** His Limited card of this season, whoever owns it (sorare_card_art), and yours (an in-season one first). */
  seasonCard?: string | null;
  ownCard?: string | null;
}) {
  const game = planned?.games[0] ?? null;
  const theirs = !planned && league && typeof league.x === "number" ? league : null;
  const fixture = theirs?.fixture;
  const shown = game ?? (fixture?.opponent && fixture.kickoff ? { ...fixture, opponent: fixture.opponent, kickoff: fixture.kickoff } : null);
  const pStart = planned ? planned.pStart : theirs?.pStart;
  const factors = useMemo(() => gameFactors(game?.odds), [game]);
  const [window, setWindow] = useState<Window>(factors ? "next" : "l10");
  const [laliga, setLaliga] = useState(!!ranks?.laliga);
  const groups = useMemo(() => (sheet ? sheetGroups(sheet, window, factors) : []), [sheet, window, factors]);
  const total = sheet ? sheetTotal(sheet, window, factors) : 0;
  const shape = planned?.shape ?? null;
  const score = planned
    ? Math.round(typeof planned.start === "number" ? planned.start : planned.x)
    : theirs && typeof (theirs.start ?? theirs.mu) === "number"
      ? Math.round((theirs.start ?? theirs.mu) as number)
      : null;
  const starts = typeof (planned?.start ?? theirs?.start) === "number";
  const decisive = decisiveOf(shown ?? undefined, { pStart: 1, pOn: 0 });
  const decisive3 = decisiveOf(shown ?? undefined, { pStart: 1, pOn: 0 }, "v3");
  const last10 = sheet ? Math.round(sheet.last.reduce((a, r) => a + r[0], 0) / Math.max(1, sheet.last.length)) : null;
  const bars = useMemo(() => (shape && score !== null ? shapeBars(shape, score) : []), [shape, score]);
  const pickers: [Window, string][] = [...(factors ? ([["next", "Next game"]] as [Window, string][]) : []), ["l10", "Last 10"], ["all", "Saved starts"]];
  const by = planned?.by ?? theirs?.by;
  const sorareXs = planned?.sorare ?? theirs?.projection ?? null;
  const ffStart = (planned?.sources ?? theirs?.sources)?.futbolfantasy;
  const xd = planned?.xd ?? theirs?.xd;
  const profile = desk?.profile;
  // Always his card (owner's rule, 2 Oct 2026): yours, else his latest Limited card of this season, else any card of his; his photo only without one.
  const isCard = (url: string | null | undefined): url is string => !!url && /\/card(data)?\//.test(url);
  const latest = (inSeason?: boolean) => [...(desk?.cards ?? [])].reverse().find((c) => (inSeason === undefined || c[2] === inSeason) && isCard(c[3]))?.[3];
  const art = [ownCard, seasonCard, latest(true), identity.pic, league?.pic, latest()].find(isCard) ?? identity.pic;
  const summary = useMemo(() => seasonSummary(history?.games ?? [], new Date(now)), [history, now]);
  const [first, ...rest] = identity.name.split(" ");
  const lastStarts: { date: string | null; opponent: string; crest: string | null | undefined; score: number }[] = desk?.last.length
    ? desk.last.map(([date, opponent, crest, , s]) => ({ date, opponent, crest, score: s }))
    : (sheet?.last ?? []).map(([s, opponent]) => ({ date: null, opponent, crest: undefined, score: s }));
  const ranked = ranks ? (laliga && ranks.laliga ? ranks.laliga : ranks.all) : null;
  const ranges = new Map(next.map((g) => [g.kickoff.slice(0, 10), g]));
  // The game's crests where its source has none: his club's, and the opponent's as found for the same game ahead.
  const aheadCrest = shown ? ahead.find((a) => Math.abs(Date.parse(a.kickoff) - Date.parse(shown.kickoff)) < 3 * 3_600_000)?.crest : null;
  const crestOf = (name: string | null | undefined, crest: string | null | undefined) => crest ?? (name && name === shown?.team ? identity.crest : aheadCrest);

  // The season in one line: games, starts, average and what each start adds beside the decisive level, then cards and how the sources did.
  const season: [ReactNode, string, string?][] = [];
  if (summary.games) season.push([summary.games, "games"], [summary.starts, "starts"]);
  if (summary.average !== null) season.push([summary.average.toFixed(1), "average", `${summary.scored} scored games`]);
  if (sheet?.p90?.n) season.push([signed(sheet.p90.aa / sheet.p90.n), "all-around a start"]);
  if (sheet?.pos === "GK") season.push([`${sheet.cs}/${sheet.seasonStarts}`, "clean sheets"], [sheet.pens, "penalties saved"]);
  if (summary.hasLaLiga) season.push([`${summary.yellowComplete ? "" : "≥"}${summary.yellows}`, summary.yellowComplete && summary.yellows % 5 === 4 ? "LaLiga yellows, one away from a ban" : "LaLiga yellows", summary.yellowComplete ? undefined : "Some cards were not read"]);
  if (summary.ff) season.push([`${summary.ff.right}/${summary.ff.n}`, "FF start calls right", "FF is right when it gave him 50% or more and he started, or under 50% and he did not"]);
  if (summary.sofix || summary.sorare) season.push([<>{summary.sofix?.miss.toFixed(1) ?? "—"} <small>v {summary.sorare?.miss.toFixed(1) ?? "—"}</small></>, "mean miss, Sofix v Sorare", `Over his checked starts: Sofix ${summary.sofix?.n ?? 0}, Sorare ${summary.sorare?.n ?? 0}`]);

  const roles = desk?.roles ?? [];
  const top = Math.max(50, ...roles.map((r) => Math.ceil(Math.max(r[2], r[4] ?? 0) / 10) * 10));
  const positions = desk?.positions ? Object.entries(desk.positions.avg).sort((a, b) => b[1] - a[1]) : [];
  const buy = desk?.buy ?? [];

  return (
    <div className="pd-wrap" data-testid="player-page" data-slug={slug}>
      <section className="pd-card pd-hero" aria-label={identity.name}>
        <div className="pd-top">
          <span className="pd-pic" aria-hidden={!art}>
            <CardArt src={art} name={identity.name} />
          </span>
          <div className="pd-head">
            <h1>{first}{rest.length ? <><br />{rest.join(" ")}</> : null}</h1>
            <dl className="pd-specs">
              {identity.club ? <div className="pd-club"><dt>Club</dt><dd><Crest src={identity.crest} name="" size={20} />{identity.club}</dd></div> : null}
              {role ? <div><dt>Role</dt><dd><span className="pd-role" title={ROLE_NAME[role] ?? role}>{role}</span></dd></div> : null}
              {profile?.shirt ? <div><dt>Shirt</dt><dd>{profile.shirt}</dd></div> : null}
              {profile?.age ? <div><dt>Age</dt><dd>{profile.age}</dd></div> : null}
              {profile?.nation ? <div className="pd-nation"><dt>Nation</dt><dd>{profile.nation}</dd></div> : null}
            </dl>
            {profile && (profile.l5 || profile.l15 || profile.l40 || profile.eurIn || profile.eurClassic) ? (
              <div className="pd-form">
                <span className="pd-ls">
                  {([["L5", profile.l5], ["L15", profile.l15], ["L40", profile.l40]] as const).map(([name, v]) => (
                    <span key={name}>{typeof v === "number" ? <Hex value={v} label={`${name} average ${v}`} /> : <span className="pd-hx pd-hx--m pd-hx--none">–</span>}<small>{name}</small></span>
                  ))}
                </span>
                {profile.eurIn || profile.eurClassic ? <span className="pd-rule" aria-hidden /> : null}
                {profile.eurIn ? <span className="pd-eur"><b>{euro(profile.eurIn)}</b><small>{profile.eurInEst === false ? "lowest in-season" : "in-season, est."}</small></span> : null}
                {profile.eurClassic ? <span className="pd-eur pd-eur--grey"><b>{euro(profile.eurClassic)}</b><small>{profile.eurClassicEst === false ? "lowest classic" : "classic, est."}</small></span> : null}
              </div>
            ) : null}
            {scout ? (
              <Link className={`pd-scout pd-scout--${scout.view}`} href={`/stats?view=${scout.view}`} prefetch={false}>
                {scout.text}
              </Link>
            ) : null}
          </div>

          <div className="pd-now">
            {shown ? (
              <p className="pd-vs">
                {(shown.venue === "H"
                  ? [[shown.team, shown.teamCrest], [shown.opponent, shown.opponentCrest]]
                  : [[shown.opponent, shown.opponentCrest], [shown.team, shown.teamCrest]]
                ).map(([name, crest], i) => (
                  <span key={i}>{name ? <><Crest src={crestOf(name, crest)} name="" size={26} /><b>{name}</b></> : null}{i === 0 ? <small>v</small> : null}</span>
                ))}
              </p>
            ) : (
              <p className="pd-vs"><b>{[identity.pos, identity.club].filter(Boolean).join(" · ")}</b>{planned === null && theirs === null ? <small>no forecast saved for this GW</small> : null}</p>
            )}
            {score !== null ? (
              <div className="pd-call">
                <div className="pd-xs">
                  <XsSwap values={roleNumbers(score, shown ?? undefined, starts ? "start" : null)} render={(n, mark) => <span {...mark} className="pd-x pd-hx pd-hx--l" style={band(n ?? score)}>{Math.round(n ?? score)}</span>} />
                  <span className="pd-xs-say">
                    <small>{by === "form" ? "Form xS" : by === "sorare" ? "Sorare's xS" : "xS"}<br />{starts ? (role ? `as ${role}` : "if he starts") : "if he plays"}</small>
                    {starts && decisive ? <small data-xsv="v2" className="pd-dec">{decisive.pct}% chance of {decisive.score}</small> : null}
                    {starts && decisive3 ? <small data-xsv="v3" className="pd-dec">{decisive3.pct}% chance of {decisive3.score}</small> : null}
                  </span>
                </div>
                {typeof pStart === "number" ? <div className="pd-start"><span className="pd-s">{Math.round(pStart * 100)}%</span><small>to start</small></div> : null}
              </div>
            ) : last10 !== null ? (
              <div className="pd-call">
                <div className="pd-xs"><span className="pd-x pd-x--grey pd-hx pd-hx--l" style={band(last10)}>{last10}</span><small>average,<br />last 10 starts</small></div>
              </div>
            ) : null}
            {shape && bars.length ? (
              <div className="pd-dist" role="img" aria-label={`Lands between ${shape.low} and ${shape.high}, 8 times in 10`}>
                <div className="pd-bars">
                  {bars.map((b, i) => <i key={i} className={b.kind === "out" ? undefined : `pd-bar--${b.kind}`} style={{ height: `${b.h}%` }} />)}
                </div>
                <div className="pd-marks">
                  <span className="dec" style={{ left: `${Math.min(88, Math.max(12, shape.dec))}%` }}>{Math.round(shape.dec)} · {Math.round(shape.p * 100)}%</span>
                  <span style={{ left: `${Math.min(88, Math.max(12, shape.plain))}%` }}>{Math.round(shape.plain)} · {Math.round((1 - shape.p) * 100)}%</span>
                </div>
                <div className="pd-range"><span>0</span><span>Lands between {shape.low} and {shape.high}, 8 times in 10</span><span>100</span></div>
              </div>
            ) : null}
            {shown ? (
              <div className="pd-facts">
                {typeof sorareXs === "number" ? <span><b>{Math.round(sorareXs)}</b><small>Sorare&rsquo;s xS</small></span> : null}
                {typeof ffStart === "number" ? <span><b>{Math.round(ffStart * 100)}%</b><small>FF&rsquo;s start</small></span> : null}
                {typeof xd === "number" ? <span title="His expected decisive actions in this game: goals, assists and the other decisive actions"><b>{xd.toFixed(2)}</b><small>xD</small></span> : null}
                <span className="pd-when"><b>{clock(shown.kickoff)}</b><small>{dayMonth(shown.kickoff)}</small></span>
              </div>
            ) : null}
          </div>
        </div>

        {verdict}

        {lastStarts.length || ahead.length ? (
          <div className={`pd-line${ahead.length ? "" : " pd-line--past"}`}>
            {lastStarts.length ? (
              <div className="pd-past">
                <p className="pd-band-h"><b>Last {lastStarts.length} starts</b><small>{desk?.last.length ? `${dayMonth(`${desk.last[0]![0]}T12:00:00Z`)} to ${dayMonth(`${desk.last.at(-1)![0]}T12:00:00Z`)}` : "his score"}</small></p>
                <ol className="pd-tm-row" style={{ "--n": lastStarts.length } as CSSProperties}>
                  {lastStarts.map((s, i) => (
                    <li className="pd-tm" key={i}>
                      <Hex value={s.score} label={`${s.score} against ${s.opponent}`} />
                      {s.crest !== undefined ? <Crest src={s.crest} name={s.opponent} /> : <small className="pd-opp">{s.opponent}</small>}
                      {s.date ? <small>{dayMonth(`${s.date}T12:00:00Z`)}</small> : null}
                    </li>
                  ))}
                </ol>
              </div>
            ) : null}
            {ahead.length ? (
              <div className="pd-ahead">
                <p className="pd-band-h"><b>Next {ahead.length} games</b><small>xS if he starts{ahead.some((g) => g.fdr) ? ", FDR under" : ""}</small></p>
                <ol className="pd-tm-row" style={{ "--n": ahead.length } as CSSProperties}>
                  {ahead.map((g) => {
                    const range = ranges.get(g.kickoff.slice(0, 10));
                    const say = `${g.xs} if he starts ${g.venue === "H" ? "v" : "at"} ${g.opponent}, ${day(g.kickoff)}${range?.low != null && range.high != null ? `; lands between ${range.low} and ${range.high}, 8 times in 10` : ""}${g.fdr ? `; ${g.fdr.title}` : ""}`;
                    return (
                      <li className="pd-tm" key={g.kickoff} title={say}>
                        <Hex value={g.xs} ring label={say} />
                        <Crest src={g.crest} name={g.opponent} />
                        <small>{dayMonth(g.kickoff)}</small>
                        {g.fdr ? <i className="pd-fdr" style={{ background: `var(--fdr${g.fdr.band}-strong)` }} aria-hidden /> : null}
                      </li>
                    );
                  })}
                </ol>
              </div>
            ) : null}
          </div>
        ) : null}

        {ranked && ranked.groups.length && sheet ? (
          <div className="pd-ranks">
            <div className="pd-band-h">
              <h2>Where he ranks among {POSITION_NAME[sheet.pos]}</h2>
              {ranks?.laliga ? (
                <span className="pd-seg" role="group" aria-label="Ranked among">
                  <button type="button" aria-pressed={laliga} onClick={() => setLaliga(true)}>LaLiga <i>{ranks.laliga.of}</i></button>
                  <button type="button" aria-pressed={!laliga} onClick={() => setLaliga(false)}>All leagues <i>{ranks.all.of}</i></button>
                </span>
              ) : <small>among {ranks?.all.of} in every league</small>}
            </div>
            <div className="pd-rank-cols">
              {ranked.groups.map((group) => (
                <div key={group.name}>
                  <p className="pd-rank-h"><b>{group.name}</b><small>per start</small></p>
                  <ol>
                    {group.rows.map((row) => (
                      <li key={row.name} className="pd-rk">
                        <span>{row.name}</span>
                        <small>{row.value}</small>
                        <b className={`pd-rk--${row.tone}`} aria-label={`${row.rank}${ordinal(row.rank)} of ${row.of}`}>{row.rank}<sup>{ordinal(row.rank)}</sup></b>
                      </li>
                    ))}
                  </ol>
                </div>
              ))}
            </div>
          </div>
        ) : null}

        {season.length ? (
          <dl className="pd-season">
            {season.map(([value, label, title]) => <div key={label} title={title}><dd>{value}</dd><dt>{label}</dt></div>)}
          </dl>
        ) : null}
      </section>

      {roles.length || positions.length ? (
        <div className={`pd-duo${roles.length && positions.length ? "" : " pd-duo--one"}`}>
          {roles.length ? (
            <section className="pd-card pd-roles" aria-labelledby="pd-roles-h">
              <div className="pd-card-h"><h2 id="pd-roles-h">Roles</h2><small>all-around per 90</small></div>
              <div className="pd-roles-in">
                {/* The pitch across the card, attacking to the right: each role he started in where it plays, with his all-around points a 90 there. */}
                <div className="pd-field" role="img" aria-label={`Where he started: ${roles.map(([name, n, raw, , norm]) => `${ROLE_NAME[name] ?? name}, ${n} start${n === 1 ? "" : "s"}, ${raw.toFixed(1)} a 90${norm !== null ? ` against the role's ${norm.toFixed(1)}` : ""}`).join("; ")}`}>
                  <i className="pd-f-half" /><i className="pd-f-ring" /><i className="pd-f-box pd-f-box--l" /><i className="pd-f-box pd-f-box--r" />
                  {roles.map(([name, n, raw, , norm], i) => {
                    const [x, y] = ROLE_SPOT[name] ?? [66, 98];
                    const left = ((196 - y) / 196) * 100;
                    const top = (x / 132) * 100;
                    return (
                      <span key={name} className={`pd-f-role${i === 0 ? " pd-f-role--main" : ""}${top > 64 ? " pd-f-role--up" : ""}`} style={{ left: `${left}%`, top: `${top}%`, opacity: i === 0 ? 1 : Math.max(0.55, 1 - i * 0.15) }}>
                        <span className="pd-f-chip" title={ROLE_NAME[name] ?? name}>{name}</span>
                        <span className="pd-f-say">
                          <b style={i === 0 ? { color: scoreColour(35 + raw).fill } : undefined}>{raw.toFixed(1)}</b>
                          <small>{n} start{n === 1 ? "" : "s"}{norm !== null ? ` · role ${norm.toFixed(1)}` : ""}</small>
                        </span>
                      </span>
                    );
                  })}
                </div>
                <ol className="pd-rungs">
                  {roles.map(([name, n, raw, pulled, norm], i) => (
                    <li key={name} className={i === 0 ? "pd-rung pd-rung--main" : "pd-rung"} title={`${raw.toFixed(1)} all-around points a 90 minutes in ${n} start${n === 1 ? "" : "s"} as ${ROLE_NAME[name] ?? name}${norm !== null ? `; ${norm.toFixed(1)} for the usual ${name}` : ""}. Sofix counts ${pulled.toFixed(1)} until he has more starts there.`}>
                      <span className="pd-chip">{name}</span>
                      <span className="pd-rung-mid">
                        <span><b>{ROLE_NAME[name] ?? name}</b><small>{n} start{n === 1 ? "" : "s"}{norm !== null ? <span className="pd-norm-word"> · role {norm.toFixed(1)}</span> : null}</small></span>
                        <span className="pd-meter" aria-hidden>
                          <i style={{ width: `${Math.min(100, (raw / top) * 100)}%`, background: i === 0 ? scoreColour(35 + raw).fill : undefined }} />
                          {norm !== null ? <b style={{ left: `${Math.min(100, (norm / top) * 100)}%` }} /> : null}
                        </span>
                      </span>
                      <b className="pd-rung-n">{raw.toFixed(1)}</b>
                    </li>
                  ))}
                </ol>
              </div>
            </section>
          ) : null}

          {positions.length ? (
            <section className="pd-card pd-cardpos" aria-labelledby="pd-cardpos-h">
              <div className="pd-card-h"><h2 id="pd-cardpos-h">Card position</h2><small>last {desk?.positions?.games.length} games, scored by Sorare as each</small></div>
              <div className="pd-cardpos-in">
                <div className="pd-cards">
                  {positions.map(([pos, avg], i) => (
                    <figure key={pos} className={i === 0 ? "pd-cp-card pd-cp-card--best" : "pd-cp-card"}>
                      {i === 0 && positions[1] ? <span className="pd-gain" style={band(avg)}>+{(avg - positions[1][1]).toFixed(1)}</span> : null}
                      <span className="pd-cp-art" style={i === 0 ? ({ "--ring": scoreColour(avg).fill } as CSSProperties) : undefined}>
                        <CardArt src={cardOf(desk?.cards, pos) ?? identity.pic} name={`${identity.name}, ${POSITION_WORD[pos] ?? pos}`} />
                      </span>
                      <Hex value={avg} label={`${avg} a game as ${POSITION_WORD[pos] ?? pos}`} />
                      <figcaption>{POSITION_WORD[pos] ?? pos}</figcaption>
                    </figure>
                  ))}
                </div>
                <PositionDots games={desk?.positions?.games ?? []} order={positions.map(([p]) => p)} averages={Object.fromEntries(positions)} />
              </div>
            </section>
          ) : null}
        </div>
      ) : null}

      {buy.length ? (
        <section className="pd-card pd-buy" aria-labelledby="pd-buy-h">
          <div className="pd-buy-h"><h2 id="pd-buy-h">Best card to buy</h2><small>Limited · lowest price</small></div>
          {buy.map(([kind, pos, avg, eur, per], i) => (
            <div key={kind} className={i === 0 ? "pd-buy-row pd-buy-row--best" : "pd-buy-row"}>
              <span className="pd-buy-art"><CardArt src={cardOf(desk?.cards, pos, kind === "in-season") ?? (kind === "in-season" ? seasonCard : [identity.pic, league?.pic].find((u) => isCard(u) && u !== seasonCard)) ?? identity.pic} name={`${identity.name}, ${kind}`} /></span>
              <span className="pd-buy-say">
                <span><b>{POSITION_WORD[pos] ?? pos}</b>{i === 0 && buy.length > 1 ? <span className="pd-best">Best buy</span> : null}</span>
                <small>{kind}, {avg.toFixed(1)} a game, {euro(eur)}{(kind === "in-season" ? profile?.eurInEst : profile?.eurClassicEst) === false ? "" : " est."}</small>
              </span>
              <span className="pd-buy-n"><b>{per.toFixed(1)}</b><small>pts per €</small></span>
            </div>
          ))}
        </section>
      ) : null}

      {sheet ? (
        <section className="pd-card pd-sheet">
          <h2>
            Stat sheet
            <span className="pd-pick" role="group" aria-label="Which games">
              {pickers.map(([key, label]) => (
                <button key={key} type="button" aria-pressed={window === key} onClick={() => setWindow(key)}>
                  {label}
                </button>
              ))}
            </span>
          </h2>
          <div className="pd-table">
            {groups.map((group) => (
              <div key={group.name}>
                <p className="pd-gr">{group.name}</p>
                {group.rows.map((row) => (
                  <div className="pd-row" key={row.name}>
                    <span>{row.name}</span>
                    <span className="n">{row.count}</span>
                    <span className={`p ${row.points === null ? "" : row.points >= 0 ? "up" : "dn"}`}>{row.points === null ? "" : signed(row.points)}</span>
                  </div>
                ))}
              </div>
            ))}
            <div className="pd-row pd-tot">
              <span>All-around points</span>
              <span className="n" />
              <span className="p up">{signed(total)}</span>
            </div>
          </div>
          <p className="pd-foot">Per start, to {asOfLabel(asOf)}.</p>
        </section>
      ) : null}

      {!ahead.length && next.length ? (
        <section className="pd-card">
          <h2>
            Next games <span className="sub">xScore and where he lands 8 times in 10</span>
          </h2>
          <div className="pd-nx">
            {next.map((g) => (
              <div className="c" key={g.kickoff}>
                <span className="v">{g.score}</span>
                <div className="pl" role="img" aria-label={g.low !== null && g.high !== null ? `${g.score}, lands between ${g.low} and ${g.high}` : `${g.score}`}>
                  <div className="b" style={{ height: `${g.score * 1.5}px`, background: scoreColour(g.score).fill }} />
                  {g.low !== null && g.high !== null ? <div className="w" style={{ bottom: `${g.low * 1.5}px`, height: `${(g.high - g.low) * 1.5}px` }} /> : null}
                </div>
                <SorareImage src={g.crest} alt="" width={30} height={30} />
                <span className="o">
                  {g.venue === "H" ? "v" : "at"} {g.opponent}
                </span>
                <span className="wh">{day(g.kickoff)}</span>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {!sheet ? <p className="pd-none">Not enough saved starts with complete stats for a stat sheet yet. At least three are needed.</p> : null}
      <PlayerHistory history={history} now={now} />
    </div>
  );
}

/** His last games, each scored as every position his cards hold: the best position's dot filled, the others ringed, joined by a line. */
function PositionDots({ games, order, averages }: { games: [string, string, string | null, "H" | "A", Record<string, number>][]; order: string[]; averages: Record<string, number> }) {
  if (!games.length) return null;
  const all = games.flatMap((g) => order.map((p) => g[4][p]).filter((v): v is number => typeof v === "number"));
  const lo = Math.floor((Math.min(...all) - 4) / 10) * 10;
  const hi = Math.ceil((Math.max(...all) + 4) / 10) * 10;
  const y = (v: number) => 186 - ((v - lo) / Math.max(1, hi - lo)) * 172;
  const x = (i: number) => 22 + i * (256 / Math.max(1, games.length - 1));
  const mid = Math.round((lo + hi) / 20) * 10;
  return (
    <div className="pd-dots">
      <svg viewBox="0 0 300 200" role="img" aria-label={`Each of his last ${games.length} games scored as ${order.map((p) => POSITION_WORD[p] ?? p).join(" and as ")}`}>
        <line x1="0" y1={y(mid)} x2="300" y2={y(mid)} className="mid" />
        <text x="0" y={y(mid) - 6}>{mid}</text>
        {games.map((g, i) => {
          const ys = order.map((p) => g[4][p]).filter((v): v is number => typeof v === "number").map(y);
          return <line key={i} x1={x(i)} x2={x(i)} y1={Math.min(...ys)} y2={Math.max(...ys)} className="join" />;
        })}
        {order.map((pos, k) => games.map((g, i) => typeof g[4][pos] === "number"
          ? k === 0
            ? <circle key={`${pos}${i}`} cx={x(i)} cy={y(g[4][pos]!)} r="6" fill={scoreColour(averages[pos]!).fill} />
            : <circle key={`${pos}${i}`} cx={x(i)} cy={y(g[4][pos]!)} r="5" fill="var(--surface)" stroke={scoreColour(averages[pos]!).fill} strokeWidth="3" />
          : null))}
      </svg>
      <ol className="pd-dot-crests" style={{ "--n": games.length } as CSSProperties}>
        {games.map((g, i) => <li key={i} title={`${g[1]}, ${dayMonth(`${g[0]}T12:00:00Z`)}: ${order.map((p) => `${g[4][p]} as ${POSITION_WORD[p] ?? p}`).join(", ")}`}><Crest src={g[2]} name={g[1]} size={18} /></li>)}
      </ol>
    </div>
  );
}
