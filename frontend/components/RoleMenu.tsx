"use client";

import { useEffect, useRef } from "react";
import { POINTS_ROLES, isPoints } from "../lib/grid";
import type { Lens } from "../lib/types";

/**
 * The Points lens's role: whose points each opponent gives away. Shown only while Points is the lens; `reveal` (the user just
 * picked Points) brings it into view, as a phone's scrolling row of controls can leave it past the edge.
 */
export default function RoleMenu({ lens, lenses, onLens, reveal = false }: { lens: Lens; lenses: readonly Lens[]; onLens: (lens: Lens) => void; reveal?: boolean }) {
  const ref = useRef<HTMLLabelElement>(null);
  const shown = isPoints(lens);
  useEffect(() => {
    if (!shown || !reveal) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    ref.current?.scrollIntoView({ block: "nearest", inline: "nearest", behavior: still ? "auto" : "smooth" });
  }, [shown, reveal]);
  if (!isPoints(lens)) return null;
  const roles = lenses.filter(isPoints);
  return (
    <label ref={ref} className="price-menu role-menu">
      <span>Role</span>
      <select
        value={lens}
        onChange={(event) => onLens(roles.find((role) => role === event.target.value) ?? lens)}
        aria-label="Role the points are given away to"
      >
        {roles.map((role) => (
          <option key={role} value={role}>{POINTS_ROLES[role]}</option>
        ))}
      </select>
    </label>
  );
}
