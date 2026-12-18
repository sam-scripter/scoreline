/**
 * clubs.ts: colours and three-letter codes for the team badges.
 *
 * Club colours stand in for crests (crests are trademarks; colours are not).
 * Teams not listed get a colour worked out from their name, so every team has
 * a stable badge without anyone maintaining a full list.
 */
const KNOWN: Record<string, [code: string, bg: string, fg: string]> = {
  Arsenal: ["ARS", "#DB0007", "#FFFFFF"], Chelsea: ["CHE", "#034694", "#FFFFFF"],
  Liverpool: ["LIV", "#C8102E", "#FFFFFF"], "Man United": ["MUN", "#C70101", "#FFFFFF"],
  "Man City": ["MCI", "#6CABDD", "#0B2545"], Tottenham: ["TOT", "#132257", "#FFFFFF"],
  Newcastle: ["NEW", "#241F20", "#FFFFFF"], "Aston Villa": ["AVL", "#670E36", "#FFFFFF"],
  Everton: ["EVE", "#003399", "#FFFFFF"], "West Ham": ["WHU", "#7A263A", "#FFFFFF"],
  Barcelona: ["BAR", "#A50044", "#FFFFFF"], "Real Madrid": ["RMA", "#FFFFFF", "#00529F"],
  "Ath Madrid": ["ATM", "#CB3524", "#FFFFFF"], Inter: ["INT", "#0068A8", "#FFFFFF"],
  Milan: ["MIL", "#C8102E", "#FFFFFF"], Juventus: ["JUV", "#111111", "#FFFFFF"],
  Napoli: ["NAP", "#12A0D7", "#0B2545"], Roma: ["ROM", "#8E1F2F", "#FFFFFF"],
  Lazio: ["LAZ", "#87D8F7", "#0B2545"], "Bayern Munich": ["BAY", "#DC052D", "#FFFFFF"],
  Dortmund: ["BVB", "#FDE100", "#111111"], "Paris SG": ["PSG", "#004170", "#FFFFFF"],
  Marseille: ["OM", "#2FAEE0", "#0B2545"], Celtic: ["CEL", "#018749", "#FFFFFF"],
  Rangers: ["RAN", "#1B458F", "#FFFFFF"],
};

/** A stable dark colour from a name (white text is readable on it). */
function colourFor(name: string): string {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return `hsl(${h} 55% 32%)`;
}

export function club(name: string): { code: string; bg: string; fg: string } {
  const k = KNOWN[name];
  if (k) return { code: k[0], bg: k[1], fg: k[2] };
  const letters = name.replace(/[^A-Za-z ]/g, "").split(" ").filter(Boolean);
  const code = (letters.length > 1 ? letters.map((w) => w[0]).join("") : name.slice(0, 3)).slice(0, 3).toUpperCase();
  return { code, bg: colourFor(name), fg: "#FFFFFF" };
}
