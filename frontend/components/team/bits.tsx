"use client";

import CardArt from "../cards/CardArt";
import Crest from "../Crest";
import SorareImage from "../play/SorareImage";
import type { TeamDynamics } from "../../lib/teamDynamics";
import type { Club } from "../../lib/teamPage";

export type Mode = "L" | "E" | "B";
export type People = TeamDynamics["page"]["people"];

export const ordinal = (n: number) => {
  const s = n % 100 >= 11 && n % 100 <= 13 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[n % 10] ?? "th";
  return `${n}${s}`;
};

/** A place among `of` clubs: green in the top quarter, orange in the bottom one (at least three each). */
export function Rank({ rank, of, small }: { rank: number; of: number; small?: boolean }) {
  const band = Math.max(3, Math.round(of / 4));
  const tone = rank <= band ? "tp-good" : rank > of - band ? "tp-bad" : "";
  const word = ordinal(rank);
  return (
    <span className={`tp-rank ${tone} ${small ? "tp-rank-sm" : ""}`} title={`${word} of ${of}`}>
      {word.slice(0, -2)}
      <sup>{word.slice(-2)}</sup>
    </span>
  );
}

export const OUTCOME_CLASS = { W: "tp-w", D: "tp-d", L: "tp-l" } as const;

export function Form({ form }: { form: ("W" | "D" | "L")[] }) {
  return (
    <span className="tp-form" role="img" aria-label={`Last ${form.length}: ${form.join(" ")}`}>
      {form.map((o, i) => (
        <span key={i} className={`tp-form-dot ${OUTCOME_CLASS[o]}`} aria-hidden="true">
          {o}
        </span>
      ))}
    </span>
  );
}

const CLUB_WORDS = new Set(["fc", "cf", "cd", "sd", "ud", "rc", "rcd", "ca", "sc", "ac", "afc", "fk", "sk", "club", "de", "del", "la", "deportivo", "balompié", "fútbol"]);
/** A club's everyday name: "Villarreal CF" → Villarreal, "Club Atlético de Madrid" → Atlético, "Real Betis Balompié" → Real Betis. */
export const clubName = (name: string) => {
  const words = name.split(/\s+/).filter((w) => w && !CLUB_WORDS.has(w.toLowerCase()) && !/^\d+$/.test(w));
  if (!words.length) return name;
  const two = words.join(" ");
  return words.length <= 2 && two.length <= 14 ? two : words[0]!;
};

export const shortName = (name: string) => {
  const words = name.split(/\s+/).filter(Boolean);
  return words.length > 1 ? words[words.length - 1]! : name;
};

export const nameOf = (people: People, slug: string) => people[slug]?.name ?? slug.split("-").map((w) => w[0]!.toUpperCase() + w.slice(1)).join(" ");

/** A player's Sorare card (his card art; his initials on a blank card when Sorare has none). */
export function Card({ slug, people, className = "" }: { slug: string; people: People; className?: string }) {
  const name = nameOf(people, slug);
  return (
    <span className={`tp-card ${className}`}>
      <CardArt src={people[slug]?.pic} name={name} />
    </span>
  );
}

export function ClubCrest({ club, size = 24 }: { club: Club; size?: number }) {
  return <Crest team={club} size={size} />;
}

/** A crest Sorare hosts (opponents outside the grids), the initials when it has none. */
export function SorareCrest({ src, name, size = 22 }: { src: string | null | undefined; name: string; size?: number }) {
  return (
    <span className="tp-screst" style={{ width: size, height: size }} title={name}>
      {src ? <SorareImage src={src} width={size} height={size} /> : <span aria-hidden="true">{name.slice(0, 2).toUpperCase()}</span>}
    </span>
  );
}

export function Segmented<T extends string | number>({
  options,
  value,
  onChange,
  label,
  dark,
}: {
  options: { value: T; label: string; n?: number }[];
  value: T;
  onChange: (v: T) => void;
  label: string;
  dark?: boolean;
}) {
  return (
    <div className={`tp-seg ${dark ? "tp-seg-dark" : ""}`} role="group" aria-label={label}>
      {options.map((o) => (
        <button key={String(o.value)} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)}>
          {o.label}
          {o.n !== undefined && <span className="tp-seg-n">{o.n}</span>}
        </button>
      ))}
    </div>
  );
}

export const fmt = (v: number, digits = 1) => v.toFixed(digits);
export const signed = (v: number, digits = 1) => {
  const s = Math.abs(v).toFixed(digits);
  return Number(s) === 0 ? s : `${v > 0 ? "+" : "−"}${s}`;
};
export const pct = (v: number) => `${Math.round(v * 100)}%`;
export const minuteLabel = (m: number) => (m === 45 || m === 46 ? "HT" : `${m}′`);
export const madrid = (iso: string) =>
  new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Madrid", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(iso)).replace(",", " ·");
export const day = (iso: string) => new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Madrid", day: "numeric", month: "short" }).format(new Date(iso));
