import { scoreColour } from "../../lib/cards";

/** A score on Sorare's hexagon, coloured by its band; a ring for one still to come. */
export default function Hex({ value, size = "m", ring = false, label }: { value: number; size?: "s" | "m" | "l"; ring?: boolean; label?: string }) {
  const n = Math.round(value);
  const { fill, ink } = scoreColour(n);
  return <span className={`pd-hx pd-hx--${size}${ring ? " pd-hx--ring" : ""}`} style={ring ? { background: fill } : { background: fill, color: ink }} aria-label={label}>{ring ? <span>{n}</span> : n}</span>;
}
