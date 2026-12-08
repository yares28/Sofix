import { database, published, readModelAt } from "./db";
import { blockVersions } from "./r2";
import { cache } from "./cache";
import { isToday, missionCandidates, missionDay, MISSIONS_TAG, plan, ruleOf, type MissionPick, type MissionRow, type MissionsModel, type Rule, type Suggestion, type SuggestionMode } from "./missions";
import { MISSION_RARITIES as RARITIES } from "./missions";
import type { PlayingPlayer, Sorare } from "./play";
import type { Sheet } from "./playerSheet";
import { mergeMissionRecord } from "./missionStore";
import { applyMissionEdits, type MissionEdits } from "./missionEdits";
import { loadPlayerSheets } from "./playerGames";
import { missionPlayers } from "./missionInventory";

/**
 * The missions log (plans/roadmap.md 10.7, part 2): what Sofix picked for each daily mission, written down before the games, so the Audit can say how often
 * its picks were the right ones. One read model per mission day/rarity; legacy monthly records remain readable.
 *
 * Every day logs the Decisive Picker, which Sorare runs every day, whether or not that day's missions were loaded; a loaded day logs its other missions
 * too. Each of your cards with a game that day is a candidate, with its chance for each mission: after the games the refresh marks who did what each
 * mission asks (backend/app/sorare/missions.py), and the Audit compares Sofix's picks with the best your cards could have done.
 */

export const LOG_PREFIX = "missions_log:";
export const DAY_PREFIX = "missions_day:";
export const DAILY_PICKER: MissionRow = {
  id: "daily-decisive-picker",
  title: "Decisive Picker",
  description: "Pick players who get a positive decisive action in today's matches.",
  mode: "DECISIVE",
  picks: 3,
  made: 0,
  period: "DAILY",
  state: null,
};

/** What happened to a candidate in his game, written by the refresh a day after it: `void` when the game was never played or scored. */
export type LogResult = { void?: true; played?: boolean; started?: boolean; did?: Record<string, boolean> };
export type LogCand = {
  s: string; // player slug
  n: string; // name
  pic: string;
  pos: string;
  g: string | null; // Sorare's game id
  k: string; // kick-off
  c: Record<string, number>; // his chance for each mission (by its key), when he has one
  r?: LogResult;
  card?: string;
  captured?: string;
  late?: boolean;
  evidence?: Record<string, Suggestion>;
  sheet?: Sheet;
  targets?: Record<string, number>;
  historyOnly?: string[];
  conditional?: string[];
  match?: PlayingPlayer["games"][number];
  eligible?: string[];
};
export type LogMission = {
  key: string; // source task instance ID, or a legacy title / assumed baseline ID
  aliases?: string[];
  title?: string;
  description: string;
  mode: MissionRow["mode"];
  rule: Rule;
  stats: string[];
  picks: number;
  sofix: string[];
  yours: MissionPick[];
  override?: { picks: MissionPick[]; note: string; at: string; revision: number; sourcePicks?: MissionPick[] };
  editRevision?: number;
  source?: MissionRow;
  sofixPicks?: MissionPick[];
  bestPicks?: MissionPick[];
};
export type LogRarity = { loaded: boolean; missions: LogMission[]; cands: LogCand[]; coverage?: "snapshot" | "missing"; captured?: string; lockedAt?: string; reconstructed?: boolean; replay?: LogRarity };
export type MonthLog = { days: Record<string, Record<string, LogRarity>> };

/** Owner-approved counterfactual comparison. Audit and all writes still use the original captured record. */
export function displayMissionLog(logs: MonthLog[]): MonthLog[] {
  return logs.map(log => ({ days: Object.fromEntries(Object.entries(log.days).map(([day, entries]) => [day,
    Object.fromEntries(Object.entries(entries).map(([rarity, entry]) => [rarity, replayedEntry(entry)])),
  ])) }));
}

/** Imports can reconcile legacy task keys between refreshes. Keep the reference attached to that same task. */
function replayedEntry(entry: LogRarity): LogRarity {
  if (!entry.replay) return entry;
  let cands = entry.replay.cands;
  const missions = entry.missions.map(original => {
    const reference = entry.replay!.missions.find(m => m.key === original.key || original.aliases?.includes(m.key));
    if (!reference) return original;
    if (reference.key !== original.key) cands = cands.map(c => aliasCandidate(c, reference.key, original.key));
    return { ...reference, key: original.key, aliases: original.aliases, yours: original.yours,
      override: original.override, editRevision: original.editRevision, source: reference.source ?? original.source };
  });
  return { ...entry.replay, missions, cands };
}

/** Fill missed dates honestly, using only the owner's requested baseline, never backfilled predictions. */
export function fillMissionDays(logs: MonthLog[], rarities: string[], now: Date): MonthLog[] {
  const days: MonthLog["days"] = {};
  for (const log of logs) for (const [day, entries] of Object.entries(log.days)) days[day] = { ...days[day], ...entries };
  const today = missionDay(now);
  const earliest = Object.keys(days).sort()[0] ?? today;
  const cutoff = new Date(`${today}T12:00:00Z`); cutoff.setUTCDate(cutoff.getUTCDate() - 29);
  for (let d = new Date(`${earliest}T12:00:00Z`); d.toISOString().slice(0, 10) <= today; d.setUTCDate(d.getUTCDate() + 1)) {
    if (d < cutoff) continue;
    const day = d.toISOString().slice(0, 10);
    days[day] ??= {};
    for (const rarity of rarities) days[day][rarity] ??= { ...nextDay(undefined, null, [], {}, rarity, d), coverage: "missing" };
  }
  return [{ days }];
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

function aliasCandidate(c: LogCand, before: string, after: string): LogCand {
  const alias = <T,>(values: Record<string, T> | undefined) => values?.[before] !== undefined ? { ...values, [after]: values[before] } : values;
  const list = (keys: string[] | undefined) => keys?.includes(before) ? [...new Set([...keys, after])] : keys;
  return { ...c, c: alias(c.c)!, evidence: alias(c.evidence), targets: alias(c.targets), eligible: list(c.eligible), historyOnly: list(c.historyOnly), ...(c.r ? { r: { ...c.r, did: alias(c.r.did) } } : {}) };
}

/** Only an unloaded day assumes a baseline. Verified source lists, including SCORE and empty, stay exact. */
export function dayMissions(loaded: MissionRow[] | null): MissionRow[] {
  return loaded === null ? [DAILY_PICKER] : loaded.filter((m) => m.title.trim());
}

const asRow = (m: LogMission): MissionRow => ({ ...m.source, id: m.key, title: m.title ?? m.key, description: m.description, mode: m.mode, picks: m.picks, made: 0, period: m.source?.period ?? "DAILY", state: null, stats: m.stats, appearances: m.source?.appearances !== undefined || m.yours.length ? m.yours : undefined });

/**
 * Loaded task choices and their evidence stay fixed from the first load. Unloaded baseline forecasts still update until kickoff.
 * Later source reads update the owner's picks and verdicts; new source task IDs receive their own first choice.
 */
export function nextDay(
  prev: LogRarity | undefined,
  loadedList: MissionRow[] | null,
  players: PlayingPlayer[],
  sheets: Record<string, Sheet | undefined>,
  rarity: string,
  now: Date,
): LogRarity {
  const loaded = Boolean(loadedList) || Boolean(prev?.loaded);
  // A list loaded earlier today stays the day's list if a later run has none (the reset falls inside a Madrid day).
  const missions = loadedList ? dayMissions(loadedList) : prev?.loaded ? prev.missions.map(asRow) : dayMissions(null);
  const prior = (m: MissionRow) => prev?.missions.find((old) => old.key === m.id || ((!old.title || old.key === DAILY_PICKER.id) && same(old.title ?? old.key, m.title)));
  // A loaded choice is kept; a mission with slots still open is planned again for them, since a long shot beats an empty slot (owner, 20 Oct 2026).
  const locked = (m: MissionRow) => Boolean(prev?.loaded && prior(m) && prior(m)!.sofix.length >= m.picks);
  const frozen = (prev?.cands ?? []).filter((c) => prev?.loaded || new Date(c.k) <= now).map((oldCand) => {
    let c = { ...oldCand };
    for (const m of missions) { const old = prior(m); if (old && old.key !== m.id) c = aliasCandidate(c, old.key, m.id); }
    return c;
  });
  const matches = (c: LogCand, p: MissionPick) => c.s === p.player && (!p.card || c.card === p.card) && (!p.game || c.g === p.game);
  const frozenPicks = (m: MissionRow, mode: SuggestionMode): MissionPick[] => {
    const old = prior(m);
    const picks = mode === "best" ? old?.bestPicks ?? [] : old?.sofixPicks?.length ? old.sofixPicks : (old?.sofix ?? []).map((player) => ({ player, game: null, rarity, status: null }));
    return locked(m) ? picks : picks.filter((p) => frozen.some((c) => matches(c, p)));
  };
  const reserved = missions.flatMap((m) => frozenPicks(m, "plan"));
  const frozenByMission = (mode: SuggestionMode) => Object.fromEntries(missions.map((m) => [m.id, frozenPicks(m, mode).map((p) => p.player)]));
  const allocated = plan(missions.map((m) => ({ ...m, picks: locked(m) ? 0 : Math.max(0, m.picks - frozenPicks(m, "plan").length) })), rarity,
    players.filter((p) => !reserved.some((r) => r.card ? r.card === (p as { card?: string }).card : r.player === p.player)), sheets, now, "plan", frozenByMission("plan")).plans;
  const best = plan(missions.map((m) => ({ ...m, picks: locked(m) ? 0 : Math.max(0, m.picks - frozenPicks(m, "best").length) })), rarity, players, sheets, now, "best", frozenByMission("best")).plans;
  const plans = plan(missions, rarity, players, sheets, now).plans;
  const eligible = missions.map((m) => ({ key: m.id, cards: missionCandidates(m, rarity, players, now, []).filter((c) => c.editable) }));

  const fresh: LogCand[] = [];
  for (const p of players.filter((p) => p.rarity === rarity && p.player)) for (const game of p.games) {
    const card = (p as { card?: string }).card;
    const retained = frozen.find(c => c.s === p.player && c.card === card && c.g === (game.id ?? null));
    if (retained && missions.every(m => locked(m))) continue;
    if (Date.parse(game.kickoff) <= now.getTime() || (missionDay(new Date(game.kickoff)) !== missionDay(now) && !missions.some((m) => m.eligibleCards?.[game.id ?? ""])) || fresh.some((c) => c.s === p.player && c.card === card && c.g === (game.id ?? null))) continue;
    const c: Record<string, number> = {};
    const evidence: Record<string, Suggestion> = {};
    for (const one of plans) {
      const found = one.all.find((s) => s.slug === p.player && s.card === card && s.game === game.id);
      if (found) { c[one.mission.id] = found.chance; evidence[one.mission.id] = { ...found, form: retained ? found.form : undefined, captured: now.toISOString() }; }
    }
    if (retained) {
      // A newly imported task may use the same card/game; add only its evidence.
      for (const m of missions.filter(m => !locked(m))) {
        if (c[m.id] !== undefined) {
          retained.c = { ...retained.c, [m.id]: c[m.id]! };
          if (plans.some((one) => one.mission.id === m.id && one.rule.kind === "decisive")) retained.conditional = [...new Set([...retained.conditional ?? [], m.id])];
        }
        if (evidence[m.id]) retained.evidence = { ...retained.evidence, [m.id]: evidence[m.id]! };
      }
    } else fresh.push({ s: p.player!, n: p.name, pic: p.pic, pos: p.pos, card: (p as { card?: string }).card, g: game.id ?? null, k: game.kickoff, c, evidence, match: game, eligible: eligible.filter((m) => m.cards.some((c) => c.p.player === p.player && c.p.card === card && c.game.id === game.id)).map((m) => m.key), conditional: plans.filter((one) => one.rule.kind === "decisive" && c[one.mission.id] !== undefined).map((one) => one.mission.id), historyOnly: Object.entries(evidence).filter(([, p]) => p.historical).map(([key]) => key), targets: Object.fromEntries(missions.flatMap((m) => { const target = m.inventory?.find((x) => x.card === card && x.game.id === game.id)?.target; return target === undefined ? [] : [[m.id, target]]; })), sheet: sheets[p.player!], captured: now.toISOString() });
  }

  for (const p of players.filter((p) => p.rarity === rarity && p.player)) for (const game of p.games) {
    if (missionDay(new Date(game.kickoff)) !== missionDay(now) || new Date(game.kickoff) > now || frozen.some((c) => c.s === p.player && c.g === game.id) || fresh.some((c) => c.s === p.player && c.g === game.id)) continue;
    fresh.push({ s: p.player!, n: p.name, pic: p.pic, pos: p.pos, card: (p as { card?: string }).card, g: game.id ?? null, k: game.kickoff, c: {}, captured: now.toISOString(), late: true });
  }
  return {
    loaded,
    ...(prev?.replay ? {replay:prev.replay} : {}),
    coverage: "snapshot",
    captured: now.toISOString(),
    ...(loaded ? { lockedAt: prev?.loaded ? prev.lockedAt ?? prev.captured ?? now.toISOString() : now.toISOString() } : {}),
    missions: missions.map((m, i) => ({
      key: m.id,
      aliases: [...new Set([...(prior(m) && prior(m)!.key !== m.id ? [prior(m)!.key] : []), ...(prior(m)?.aliases ?? [])])],
      title: m.title,
      source: m,
      description: m.description,
      mode: m.mode,
      rule: ruleOf(m),
      stats: m.stats ?? [],
      picks: m.picks,
      sofix: [...frozenPicks(m, "plan").map((p) => p.player), ...allocated[i]!.picks.map((pick) => pick.slug)],
      sofixPicks: [...frozenPicks(m, "plan"), ...allocated[i]!.picks.map((p) => ({ player: p.slug, card: p.card, game: p.game ?? null, rarity, status: null }))],
      bestPicks: [...frozenPicks(m, "best"), ...best[i]!.picks.map((p) => ({ player: p.slug, card: p.card, game: p.game ?? null, rarity, status: null }))],
      yours: m.appearances ?? prior(m)?.yours ?? [],
      ...(prior(m)?.override ? { override: prior(m)!.override } : {}),
    })),
    cands: [...frozen, ...fresh],
  };
}

/** Display the saved choice even when its players have left the current game pool. No writes or backfilled forecasts. */
export function restoreMissionBenchmark(missions: MissionRow[], previous: LogRarity | undefined, players: PlayingPlayer[], sheets: Record<string, Sheet | undefined>, rarity: string, now: Date, mode: SuggestionMode = "plan") {
  previous = previous ? replayedEntry(previous) : previous;
  const recorded = nextDay(previous, missions, players, sheets, rarity, now);
  return plan(missions, rarity, players, sheets, now, mode).plans.map((one) => {
    const stored = recorded.missions.find((m) => m.key === one.mission.id);
    const selection: MissionPick[] = mode === "best" ? stored?.bestPicks ?? [] : stored?.sofixPicks?.length ? stored.sofixPicks : (stored?.sofix ?? []).map((player) => ({ player, game: null, rarity, status: null }));
    const picks = selection.flatMap((identity): Suggestion[] => {
      const slug = identity.player;
      const c = recorded.cands.find((c) => c.s === slug && (!identity?.card || identity.card === c.card) && (!identity?.game || identity.game === c.g) && one.mission.id in c.c);
      if (!c || c.late) return [];
      const evidence = c.evidence?.[one.mission.id];
      const currentGame = players.flatMap((p) => p.player === slug ? p.games : []).find((g) => g.id === c.g);
      const game = c.match ? { ...currentGame, ...c.match } : currentGame;
      const frozen = Date.parse(c.k) <= now.getTime();
      return [{ ...(evidence ?? { slug, card: c.card, game: c.g ?? undefined, name: c.n, pic: c.pic, pos: c.pos as PlayingPlayer["pos"], club: null, team: game?.team, opponent: game?.opponent ?? "Match details not saved", venue: game?.venue, kickoff: c.k, chance: c.c[one.mission.id]!, cards: 1, historical: c.historyOnly?.includes(one.mission.id), target: c.targets?.[one.mission.id] }), form: evidence?.form ?? c.sheet?.form, captured: evidence?.captured ?? c.captured, frozen }];
    });
    return { ...one, picks: picks.map(p => ({...p, reconstructed: previous?.reconstructed})) };
  });
}

/**
 * Writes today's picks into the daily ledger, for every rarity you hold cards of. Called where Neon is awake anyway: when the extension sends the
 * missions, at its check-in and after each refresh. Writes only when something changed. `missions` is the model just written, when the caller has it.
 */
export async function recordMissionPicks(data: Sorare | null, missions: MissionsModel | null, now: Date): Promise<boolean> {
  const sql = database();
  if (!sql || !data) return false;
  const { loadMissionPool } = await import("./missionsPool");
  const pool = await loadMissionPool();
  const sheets = pool?.sheets.players ?? (await loadPlayerSheets()).players;
  const players = pool?.players ?? data.weeks.flatMap((w) => w.playing.players);
  const day = missionDay(now);
  const legacyKey = `${LOG_PREFIX}${day.slice(0, 7)}`;
  const rows = (await sql`SELECT payload FROM read_models WHERE key = ${legacyKey}`) as { payload: MonthLog }[];
  for (const rarity of RARITIES) {
    if (!players.some((p) => p.rarity === rarity) && !data.collection?.some((p) => p.rarity === rarity)) continue;
    const entry = missions?.[rarity];
    const loaded = entry && isToday(entry.seen_at, now) && (entry.verified || entry.missions.length) ? entry.missions : null;
    await mergeMissionRecord<MonthLog>(`${DAY_PREFIX}${day}:${rarity}`, (before) => ({ days: { [day]: { [rarity]: { ...nextDay(before?.days[day]?.[rarity] ?? rows[0]?.payload.days[day]?.[rarity], loaded, missionPlayers(players, loaded ?? [], rarity), sheets, rarity, now), coverage: pool?.complete ? "snapshot" : "missing" } } } }));
  }
  return true;
}

/** A card in the history: `did` / `didnt` once known (Sorare's verdict on your picks, the refresh's check on Sofix's), `waiting` until then, `void` when
 * his game was never played or scored. */
export type HistoryCard = { slug: string; name: string; pic: string; state: "did" | "didnt" | "waiting" | "void" };
/** One mission on one day of the log, as soon as it is written: Sofix's picks, yours, and once every candidate's game is checked, the cards that did it
 * and were not picked (`missed`) and Sofix's score against the best possible (`best`: its picks or the achievers, the fewer; 0: nobody could). */
export type HistoryDay = {
  reconstructed?: boolean;
  provisional?: boolean;
  day: string;
  mission: string;
  loaded: boolean;
  sofix: HistoryCard[];
  yours: HistoryCard[];
  missed: HistoryCard[];
  score: { got: number; best: number } | null;
  key?: string;
  source?: LogMission;
  candidates?: LogCand[];
  reason?: string;
  corrected?: boolean;
  yourPicks?: "recorded" | "confirmed-empty" | "user-empty" | "unknown";
  evidence?: "not-recorded" | "pending" | "settled" | "unrated" | "confirmed-empty" | "incomplete";
};

/** The missions log of one rarity, newest day first, from the months given (`names`: who a pick of yours is when Sofix had no candidate on him). */
export function missionHistory(logs: MonthLog[], rarity: string, names: Map<string, { name: string; pic: string }>, limit = 30, mode: SuggestionMode = "plan"): HistoryDay[] {
  const out: HistoryDay[] = [];
  const combined: MonthLog = { days: {} };
  for (const log of logs) for (const [day, rarities] of Object.entries(log.days ?? {})) combined.days[day] = { ...combined.days[day], ...rarities };
  const entries = Object.entries(combined.days).sort(([a], [b]) => b.localeCompare(a)).slice(0, limit);
  // a pick of yours on a day Sofix had no candidate for him: his name from another day of the log, else this week's players, else his slug read out
  const everyone = new Map(names);
  for (const [, rarities] of entries) for (const entry of Object.values(rarities)) for (const c of entry.cands) everyone.set(c.s, { name: c.n, pic: c.pic });
  const readable = (slug: string) => slug.replace(/-/g, " ").replace(/\b\w/g, (ch) => ch.toUpperCase());
  for (const [day, rarities] of entries) {
    const entry = rarities[rarity];
    if (!entry) continue;
    // What the page's editor needs of each card, once per day: the full candidates (stat sheets, evidence) made /missions 10 MB.
    const candidates = entry.cands.map(({ s, n, pic, pos, g, k, c, card }) => ({ s, n, pic, pos, g, k, c, card }));
    if (!entry.missions.length && entry.loaded) out.push({ day, mission: "No missions — confirmed by Sorare", loaded: true, sofix: [], yours: [], missed: [], score: null, yourPicks: "confirmed-empty", evidence: "confirmed-empty", reason: "Verified empty mission list at the last import." });
    for (const m of entry.missions) {
      const identities = mode === "best" ? m.bestPicks ?? [] : m.sofixPicks ?? [];
      const selection = mode === "best" ? identities.map((p) => p.player) : m.sofix;
      const eligible = entry.cands.filter((c) => m.key in c.c || c.eligible?.includes(m.key));
      const cands = new Map(eligible.map((c) => [c.s, c]));
      for (const p of identities) {
        const chosen = eligible.find((c) => c.s === p.player && (!p.card || p.card === c.card) && (!p.game || p.game === c.g));
        if (chosen) cands.set(p.player, chosen); else cands.delete(p.player);
      }
      const known = (slug: string) => {
        const c = cands.get(slug);
        return { slug, name: c?.n ?? everyone.get(slug)?.name ?? readable(slug), pic: c?.pic ?? everyone.get(slug)?.pic ?? "" };
      };
      const checked = (slug: string): HistoryCard["state"] => {
        const r = cands.get(slug)?.r;
        return !r ? "waiting" : r.void ? "void" : r.did?.[m.key] === undefined ? "waiting" : r.did[m.key] ? "did" : "didnt";
      };
      const yours = (m.override?.picks ?? m.yours).map((y): HistoryCard => {
        const imported = m.override ? m.yours.find((p) => p.player === y.player && p.game === y.game && (p.card ?? null) === (y.card ?? null)) : y;
        const status = imported?.status;
        const actual = entry.cands.find((c) => c.s === y.player && c.g === y.game && (!y.card || c.card === y.card))?.r;
        return { ...known(y.player), state: status === "SUCCESS" ? "did" : status === "FAILURE" ? "didnt" : !y.game || !actual ? "waiting" : actual.void ? "void" : actual.did?.[m.key] === undefined ? "waiting" : actual.did[m.key] ? "did" : "didnt" };
      });
      const sofix = selection.map((s): HistoryCard => ({ ...known(s), state: checked(s) }));
      const settled = eligible.length > 0 && eligible.every((c) => c.r?.void || c.r?.did?.[m.key] !== undefined);
      const achievers = [...new Set(eligible.filter((c) => !c.r?.void && c.r?.did?.[m.key]).map((c) => c.s))];
      const caught = new Set(sofix.filter((c) => c.state === "did").map((c) => c.slug));
      const provisional = Boolean(entry.reconstructed && (entry.coverage === "missing" || m.source?.eligibilityComplete !== true));
      const complete = entry.coverage !== "missing" && m.source?.eligibilityComplete !== false;
      const forecastRecorded = sofix.length > 0 && selection.every((s) => cands.has(s)) && (complete || entry.reconstructed) && !entry.cands.some((c) => c.late);
      out.push({
        reconstructed: entry.reconstructed,
        provisional,
        day,
        mission: m.title ?? m.key,
        key: m.key,
        source: { ...m, source: undefined },
        candidates,
        corrected: Boolean(m.override),
        yourPicks: yours.length ? "recorded" : m.override ? "user-empty" : m.source?.appearances ? "confirmed-empty" : "unknown",
        evidence: sofix.length > 0 && m.source?.eligibilityComplete === false && !entry.reconstructed ? "incomplete" : !forecastRecorded ? "not-recorded" : !cands.size ? "unrated" : settled ? "settled" : "pending",
        reason: !entry.cands.length ? "No forecast captured before kickoff; eligible cards were not verified." : !sofix.length ? entry.cands.every((c) => c.late) ? "Cards were first seen after kickoff; no pre-kickoff forecast was captured." : m.rule.kind === "unsupported" || m.rule.kind === "score" ? "This target was not rated when the forecast was captured." : "No pre-kickoff picks were recorded from the available evidence." : undefined,
        loaded: entry.loaded,
        sofix,
        yours,
        missed: settled ? achievers.filter((s) => !caught.has(s)).map((s) => ({ ...known(s), state: "did" as const })) : [],
        score: settled && forecastRecorded ? { got: caught.size, best: Math.min(m.picks, achievers.length) } : null,
      });
    }
  }
  return out;
}

// Local development and the browser tests have no Neon: they ask the stand-in API instead.
const API_BASE = process.env.API_BASE_URL ?? "http://127.0.0.1:8000";

/** Which log rows exist and each one's version (R2 listings); five minutes, so a page view does not ask R2 each time. */
const logIndex = cache(
  async (): Promise<{ key: string; at: string }[]> => {
    const lists = await Promise.all([LOG_PREFIX, DAY_PREFIX, "missions_edit:"].map((prefix) => blockVersions(prefix)));
    const rows = lists.flatMap((list) => [...list].map(([key, at]) => ({ key, at })));
    return rows.sort((a, b) => b.key.localeCompare(a.key)).slice(0, 500);
  },
  ["missions-log-index-v2"],
  { tags: [MISSIONS_TAG, "sorare"], revalidate: 300 },
);

/**
 * The last two months of the log, newest first. Together the rows are over Next's 2 MB cache limit (2.5 MB on 12 Oct 2026),
 * which made every view download them all from Neon again; each row is now read once per change (readModelAt in lib/db.ts).
 */
async function cachedLog(keep: (key: string) => boolean = () => true): Promise<MonthLog[]> {
  if (published()) {
    const rows = (await Promise.all((await logIndex()).filter(({ key }) => keep(key)).map(async ({ key, at }) => ({ key, payload: (await readModelAt(key, at)) as MonthLog | MissionEdits | null })))).filter((r) => r.payload);
    const logs = rows.filter((r) => !r.key.startsWith("missions_edit:")).sort((a, b) => Number(a.key.startsWith(DAY_PREFIX)) - Number(b.key.startsWith(DAY_PREFIX))).map((r) => r.payload as MonthLog);
    return applyMissionEdits(logs, rows.filter((r) => r.key.startsWith("missions_edit:")).map((r) => r.payload as MissionEdits));
  }
  const response = await fetch(`${API_BASE}/api/missions/log`, { cache: "no-store", signal: AbortSignal.timeout(8000) });
  if (!response.ok) return [];
  const body = (await response.json()) as { data?: MonthLog[] };
  return body?.data ?? [];
}

/**
 * The log rows that can hold `day` (YYYY-MM-DD): its day rows, its month's older log and the edits. Home and Play only need
 * today's entry; reading the whole history for it (92 rows, 3 MB on 14 Oct 2026) held up every view of both pages.
 */
export function loadMissionLogDay(day: string): Promise<MonthLog[]> {
  return loadMissionLog((key) => key.startsWith(`${DAY_PREFIX}${day}:`) || key === `${LOG_PREFIX}${day.slice(0, 7)}` || key.startsWith("missions_edit:"));
}

export async function loadMissionLog(keep?: (key: string) => boolean): Promise<MonthLog[]> {
  try {
    return (await cachedLog(keep)).filter((log) => log && typeof log.days === "object");
  } catch (error) {
    console.error(`[missions-log] could not be read: ${error instanceof Error ? error.message : "unknown"}`);
    return [];
  }
}

/** Archived imports have source dates; never assign them the day they were fetched. */
export async function recordHistoricalMissions(outcomes: Record<string, { missions: MissionRow[] }>): Promise<number> {
  const sql = database(); if (!sql) throw new Error("No mission storage");
  const sourceDay = (at: Date) => {
    const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(at);
    return ["year", "month", "day"].map((key) => parts.find((p) => p.type === key)!.value).join("-");
  };
  const groups = new Map<string, { day: string; rarity: string; tasks: MissionRow[] }>();
  for (const [rarity, outcome] of Object.entries(outcomes)) for (const task of outcome.missions) {
    if (!task.startDate || !Number.isFinite(Date.parse(task.startDate))) continue;
    const day = sourceDay(new Date(task.startDate));
    if (Date.parse(`${day}T12:00:00Z`) < Date.now() - 61 * 86_400_000 || day > sourceDay(new Date())) continue;
    const key = `${DAY_PREFIX}${day}:${rarity}`;
    const group = groups.get(key) ?? { day, rarity, tasks: [] };
    group.tasks.push(task); groups.set(key, group);
  }
  const legacy = await sql`SELECT key, payload FROM read_models WHERE key LIKE ${`${LOG_PREFIX}%`} ORDER BY key DESC LIMIT 3` as { key: string; payload: MonthLog }[];
  const entries = [...groups.entries()];
  for (let i = 0; i < entries.length; i += 4) await Promise.all(entries.slice(i, i + 4).map(async ([key, { day, rarity, tasks }]) => {
    await mergeMissionRecord<MonthLog>(key, (stored) => {
      let old = stored?.days[day]?.[rarity] ?? legacy.find((l) => l.key === `${LOG_PREFIX}${day.slice(0, 7)}`)?.payload.days[day]?.[rarity] ?? { loaded: false, cands: [], missions: [] };
      for (const task of tasks) {
        const prior = old.missions.find((m) => m.key === task.id || (!m.title && same(m.key, task.title)) || m.key === DAILY_PICKER.id && same(task.title, DAILY_PICKER.title));
        const next: LogMission = { ...prior, key: task.id, aliases: [...new Set([...(prior && prior.key !== task.id ? [prior.key] : []), ...(prior?.aliases ?? [])])], source: task, title: task.title, description: task.description, mode: task.mode, rule: ruleOf(task), stats: task.stats ?? [], picks: task.picks, sofix: prior?.sofix ?? [], yours: task.appearances ?? prior?.yours ?? [] };
        const missions = [...old.missions.filter((m) => m !== prior), next];
        const cands = old.cands.map((c) => prior && prior.key !== next.key ? aliasCandidate(c, prior.key, next.key) : c);
        old = { ...old, loaded: true, missions, cands };
      }
      return { days: { [day]: { [rarity]: old } } };
    });
  }));
  return [...groups.values()].reduce((n, g) => n + g.tasks.length, 0);
}

// After a publish (plans/vercel-limits.md, owner's yes of 8 Dec 2026): planning every mission three ways per rarity cost 0.7 s of
// Vercel CPU a publish, the largest route. So it runs at most once an hour, except while a game of the day's candidates kicks off
// within the hour (the picks that count are the last ones before kick-off) and for a day not yet recorded. Check-ins and your own
// mission loads still record every time.
const RECORDED_KEY = "missions_recorded";
const LOG_EVERY_MS = 60 * 60_000;
export type LogGate = { ran: string | Date | null; soon: boolean; any: boolean };

export const logDue = (gate: LogGate, now: Date): boolean =>
  !gate.any || gate.soon || !gate.ran || now.getTime() - new Date(gate.ran).getTime() >= LOG_EVERY_MS;

/** The log after a publish, when due. True when it was written. Postgres answers the check, so it costs Vercel no parsing. */
export async function recordAfterPublish(now = new Date()): Promise<boolean> {
  const sql = database();
  if (!sql) return false;
  const day = missionDay(now);
  const like = `${DAY_PREFIX}${day}:%`;
  try {
    const [gate] = (await sql`SELECT
      (SELECT updated_at FROM read_models WHERE key = ${RECORDED_KEY}) AS ran,
      EXISTS (SELECT 1 FROM read_models WHERE key LIKE ${like}) AS any,
      EXISTS (SELECT 1 FROM read_models r, json_array_elements(r.payload -> 'days' -> ${day} -> split_part(r.key, ':', 3) -> 'cands') c
        WHERE r.key LIKE ${like} AND (c ->> 'k')::timestamptz > ${now.toISOString()}
          AND (c ->> 'k')::timestamptz <= ${new Date(now.getTime() + LOG_EVERY_MS).toISOString()}) AS soon`) as LogGate[];
    if (gate && !logDue(gate, now)) return false;
  } catch {
    // the check could not be read: record, as every publish did before
  }
  try {
    await recordQuietly(undefined, true);
  } catch (error) {
    console.error(`[missions-log] not written: ${error instanceof Error ? error.message : "unknown"}`);
    return false;
  }
  await sql`INSERT INTO read_models (key, payload, updated_at) VALUES (${RECORDED_KEY}, ${JSON.stringify({ at: now.toISOString() })}::json, ${now.toISOString()})
    ON CONFLICT (key) DO UPDATE SET payload = EXCLUDED.payload, updated_at = EXCLUDED.updated_at`.catch(() => undefined);
  return true;
}

/** `recordMissionPicks` with today's data, for a route to run after it answers: a failure here is logged and never reaches the caller. */
export async function recordQuietly(missions?: MissionsModel | null, strict = false): Promise<void> {
  try {
    const [{ loadSorare }, { loadMissions }] = await Promise.all([import("./playData"), import("./missionsData")]);
    const [data, model] = await Promise.all([loadSorare(), missions === undefined ? loadMissions() : missions]);
    const saved = await recordMissionPicks(data, model, new Date());
    if (strict && !saved) throw new Error("Mission history unavailable");
  } catch (error) {
    if (strict) throw error;
    console.error(`[missions-log] not written: ${error instanceof Error ? error.message : "unknown"}`);
  }
}
