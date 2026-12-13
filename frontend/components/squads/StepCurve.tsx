/** What more money buys, as steps: each point a team (or a card) that can be opened, at its price and what it scores. */
export default function StepCurve({ points, title, unit, label, budget = null }: {
  points: { key: string | number; x: number; y: number; on: boolean; label: string; pick: () => void }[];
  title: string; unit: string; label: string; budget?: number | null;
}) {
  const W = 400, H = 170, L = 34, B = 150;
  // the axis spans the teams; the budget's dashed line stays on it, at the left edge below the cheapest team and at the right
  // edge above the dearest (a €40 budget no longer squeezes €3-5 teams into a corner)
  const x0 = Math.floor(points[0]!.x) - 1, x1 = Math.ceil(points[points.length - 1]!.x) + 1;
  const budgetX = budget === null ? null : Math.min(Math.max(budget, x0), x1);
  const ys = points.map((p) => p.y);
  const y0 = Math.floor((Math.min(...ys) - 12) / 10) * 10, y1 = Math.ceil((Math.max(...ys) + 12) / 10) * 10;
  const X = (v: number) => L + ((v - x0) / (x1 - x0)) * (W - L - 8), Y = (v: number) => 8 + (1 - (v - y0) / (y1 - y0)) * (B - 8);
  let path = "";
  points.forEach((p, i) => {
    const next = i + 1 < points.length ? points[i + 1]!.x : x1;
    path += `${i ? " L" : "M"}${X(p.x).toFixed(1)} ${Y(p.y).toFixed(1)} L${X(next).toFixed(1)} ${Y(p.y).toFixed(1)}`;
  });
  const ticks: number[] = [];
  const stepX = [2, 5, 10, 20, 50, 100, 200, 500].find((st) => (x1 - x0) / st <= 6) ?? 1000; // at most six labels, never touching
  for (let v = Math.ceil(x0 / stepX) * stepX; v <= x1; v += stepX) if (X(v) > L + 12 && X(v) < W - 18) ticks.push(v); // labels never clipped
  const grid = [y0 + 10, Math.round((y0 + y1) / 20) * 10, y1 - 10];
  return (
    <figure className="sq-curve">
      <figcaption>{title} <span>{unit}</span></figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} role="group" aria-label={label}>
        {grid.map((g) => <g key={g}><line x1={L} x2={W - 4} y1={Y(g)} y2={Y(g)} className="grid" /><text x={0} y={Y(g) + 4}>{g}</text></g>)}
        {ticks.map((t) => <text key={t} x={X(t)} y={H - 3} textAnchor="middle">€{t}</text>)}
        {budgetX === null ? null : <line x1={X(budgetX)} x2={X(budgetX)} y1={8} y2={B} className="budget" />}
        <path d={`${path} L${X(x1).toFixed(1)} ${B} L${X(points[0]!.x).toFixed(1)} ${B} Z`} className="area" />
        <path d={path} className="line" />
        {points.map((p) => (
          <g key={p.key} className={p.on ? "pt on" : "pt"} role="button" tabIndex={0} aria-label={p.label} aria-pressed={p.on} onClick={p.pick}
            onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); p.pick(); } }}>
            <circle cx={X(p.x)} cy={Y(p.y)} r={12} className="hit" />
            <circle cx={X(p.x)} cy={Y(p.y)} r={p.on ? 6 : 4} className="dot" />
          </g>
        ))}
      </svg>
    </figure>
  );
}
