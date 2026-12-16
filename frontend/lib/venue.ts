/** A game seen from one side (owner's wording, 16 Dec 2026): "v Getafe" at home, "Getafe v" away; never "Home", "Away" or "at". */
export const versus = (home: boolean | null | undefined, opponent: string) =>
  home === true ? `v ${opponent}` : home === false ? `${opponent} v` : opponent;

/** Both sides, the home side first: "Real Madrid v Getafe". */
export const fixture = (team: string, opponent: string, home: boolean) => (home ? `${team} v ${opponent}` : `${opponent} v ${team}`);
