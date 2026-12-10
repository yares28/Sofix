import { z } from "zod";

/**
 * A LaLiga club's coach sheet and Team page figures from the kept score timelines, published per club as
 * `team_dynamics:<CODE>` (backend/app/sorare/coach_sheet.py and team_page.py). Every number is a count from the kept
 * games; the page only lays them out.
 */

const Spread = z.object({ n: z.number(), median: z.number(), lo: z.number(), hi: z.number() }).nullable();

const CoachPlayer = z.object({
  slug: z.string(),
  pos: z.string().nullable(),
  role: z.string().nullable(),
  starts: z.number(),
  off: Spread,
  on: Spread,
  offs: z.array(z.number()),
  ons: z.array(z.number()),
  name: z.string(),
  pic: z.string().nullable().optional(),
});

const StateCounts = z.object({ changes: z.number().optional(), attack: z.number().optional(), same: z.number().optional(), defend: z.number().optional() });

export const CoachSchema = z.object({
  games: z.number(),
  changes: z.number(),
  beforeHour: z.number(),
  atBreak: z.number(),
  first: Spread,
  players: z.array(CoachPlayer),
  states: z.object({ ahead: StateCounts, level: StateCounts, behind: StateCounts }),
  booked: z.object({ booked: z.tuple([z.number(), z.number()]), others: z.tuple([z.number(), z.number()]) }),
  rotation: z.object({ europe: z.object({ games: z.number(), changed: z.number() }), rest: z.object({ games: z.number(), changed: z.number() }) }),
  rotationGames: z.array(z.object({ date: z.string(), changed: z.number(), europe: z.boolean() })),
  xi: z
    .object({
      formation: z.string(),
      games: z.number(),
      lines: z.array(z.array(z.object({ slug: z.string(), times: z.number(), role: z.string().nullable() }))),
    })
    .nullable(),
  depth: z
    .array(
      z.object({
        slug: z.string(),
        role: z.string().nullable(),
        starts: z.number(),
        out: z.number(),
        stood: z.array(z.tuple([z.string(), z.number()])),
        on: z.array(z.tuple([z.string(), z.number()])),
      }),
    )
    .optional(),
});

const SquadPlayer = z.object({
  slug: z.string(),
  pos: z.string(),
  mins: z.number(),
  share: z.number(),
  last5: z.number(),
  starts: z.number(),
  games: z.number(),
  avg: z.number().nullable(),
  lo: z.number().nullable(),
  hi: z.number().nullable(),
  goals: z.number(),
  assists: z.number(),
  tier: z.enum(["Star", "Key", "Important", "Rotation", "Fringe", "Reserves"]),
  move: z.number().nullable(),
});

const Kinds = z.object({ assisted: z.number(), solo: z.number(), error: z.number(), pen: z.number(), own: z.number() });
const SetCounts = z.object({ corners: z.number(), setPieces: z.number(), freeKickShots: z.number(), pens: z.number(), pensIn: z.number() });

const Starters = z.object({
  clubs: z.number(),
  avg: z.number(),
  lo: z.number(),
  hi: z.number(),
  aa: z.number(),
  duel: z.number(),
  rank: z.object({ avg: z.number(), lo: z.number(), hi: z.number(), aa: z.number(), duel: z.number() }),
  range: z.array(z.object({ slug: z.string(), name: z.string(), crest: z.string().nullable().optional(), avg: z.number(), lo: z.number(), hi: z.number() })),
  style: z.array(z.object({ label: z.string(), value: z.number(), avg: z.number(), rank: z.number(), good: z.boolean().nullable() })),
});

const Kept = z.object({
  clubs: z.number(),
  totals: z.object({
    first: z.number(),
    late_for: z.number(),
    late_against: z.number(),
    from_behind: z.number(),
    dropped: z.number(),
    yellow: z.number(),
    red: z.number(),
    conceded_first: z.number(),
    games: z.number(),
    timed: z.number(),
  }),
  rank: z.object({
    first: z.number(),
    late_for: z.number(),
    late_against: z.number(),
    from_behind: z.number(),
    dropped: z.number(),
    yellow: z.number(),
    red: z.number(),
  }),
});

const Figure = z.object({ n: z.number(), d: z.number(), base: z.number(), mins: z.number(), lo: z.number(), hi: z.number() });
const Effect = Figure.extend({ clear: z.boolean() }).nullable();
const AfterRow = z.object({ group: z.string(), scored: Effect, conceded: Effect });
const Replies = z.object({ of: z.number(), replied: z.number(), again: z.number() });
const LeagueLine = z.record(z.string(), Figure.nullable());
const AfterGoal = z.object({
  games: z.number(),
  goals: z.tuple([z.number(), z.number()]),
  team: z.array(AfterRow),
  players: z.array(AfterRow),
  league: z.object({ scored: LeagueLine, conceded: LeagueLine }),
  replies: Replies,
  leagueReplies: Replies,
  pulse: z.object({ scored: z.array(z.number().nullable()), conceded: z.array(z.number().nullable()) }),
  leaguePulse: z.object({ scored: z.array(z.number().nullable()), conceded: z.array(z.number().nullable()) }),
  pace: z.number().nullable(),
  leaguePace: z.number().nullable(),
});

const Comp = z.object({
  n: z.number(),
  squad: z.array(SquadPlayer),
  bins: z.array(z.tuple([z.number(), z.number()])),
  timed: z.number(),
  setPieces: z.object({ team: SetCounts, games: z.number(), takers: z.array(SetCounts.extend({ slug: z.string() })) }),
  withWithout: z.array(z.object({ slug: z.string(), on: z.number(), off: z.number(), diff: z.number(), onMins: z.number(), offMins: z.number() })),
  goalTypes: z.object({
    for: Kinds,
    against: Kinds,
    pairs: z.array(z.tuple([z.string(), z.string(), z.number()])),
    scorers: z.array(z.tuple([z.string(), z.number()])),
  }),
  picks: z.object({ rows: z.array(z.object({ slug: z.string(), eur: z.number(), ppe: z.number() })), priced: z.number(), of: z.number() }),
  starters: Starters.nullable().optional(),
  kept: Kept.nullable().optional(),
  afterGoal: AfterGoal.optional(),
});

const Game = z.object({
  date: z.string(),
  comp: z.string().nullable(),
  home: z.boolean(),
  vs: z.string().nullable(),
  crest: z.string().nullable().optional(),
  for: z.number(),
  against: z.number(),
  goals: z.array(z.tuple([z.number(), z.number()])).nullable(),
  changes: z.array(z.tuple([z.number(), z.string()])),
});

export const TeamDynamicsSchema = z.object({
  club: z.object({ slug: z.string(), name: z.string(), code: z.string() }),
  coach: CoachSchema,
  page: z.object({
    europe: z.string().nullable(),
    comps: z.object({ L: Comp, E: Comp.optional(), B: Comp }),
    games: z.array(Game),
    // who each LaLiga goal of the season came from (backend/app/sorare/goal_share.py `web`): [minute, scorer, assist, on the pitch]
    goalWeb: z
      .object({
        games: z.array(z.object({
          date: z.string(), vs: z.string().nullable(), crest: z.string().nullable().optional(), home: z.boolean(), for: z.number(), against: z.number(),
          goals: z.array(z.tuple([z.number(), z.string().nullable(), z.string().nullable(), z.array(z.string())])),
        })),
        players: z.record(z.string(), z.tuple([z.number(), z.number(), z.number(), z.number()])),
      })
      .optional(),
    people: z.record(
      z.string(),
      z.object({ name: z.string(), pic: z.string().optional(), pos: z.array(z.string()).optional(), l15: z.number().optional() }),
    ),
  }),
});

export type TeamDynamics = z.infer<typeof TeamDynamicsSchema>;
export type Coach = z.infer<typeof CoachSchema>;
export type CompFigures = z.infer<typeof Comp>;
export type SquadEntry = z.infer<typeof SquadPlayer>;
export type KeptGame = z.infer<typeof Game>;
export type GoalWeb = NonNullable<TeamDynamics["page"]["goalWeb"]>;
export type StartersFigures = z.infer<typeof Starters>;
export type KeptRanks = z.infer<typeof Kept>;
export type AfterGoalFigures = z.infer<typeof AfterGoal>;
export type AfterEffect = NonNullable<z.infer<typeof Effect>>;

/** The grid of the club's European cup, from the Sorare competition the kept games give. */
export const EUROPE_GRID: Record<string, "CL" | "EL" | "CONF"> = {
  "uefa-champions-league": "CL",
  "uefa-europa-league": "EL",
  "uefa-europa-conference-league": "CONF",
};
