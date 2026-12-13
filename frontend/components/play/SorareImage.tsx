import Image from "next/image";

// Card art and club badges come from one host, national-team flags from another, both Sorare's. A club Sorare has no picture of
// (Napoli, Galatasaray) has its crest from the European boards, on UEFA's host, or football-data.org's. All hot-linked; the Content-Security-Policy in
// next.config.mjs allows them.
const ORIGINS = ["https://assets.sorare.com/", "https://frontend-assets.sorare.com/", "https://img.uefa.com/imgml/TP/teams/logos/", "https://crests.football-data.org/"];

/**
 * A picture Sorare hosts: card art, a player's face, a club badge, a national-team flag. Hot-linked, never
 * downloaded or proxied (`unoptimized`), and only from the hosts above — the same rule the club
 * crests follow.
 */
export default function SorareImage({
  src,
  alt = "",
  width,
  height,
  fill = false,
  className,
  onError,
  onLoad,
}: {
  src: string | null | undefined;
  alt?: string;
  width?: number;
  height?: number;
  fill?: boolean;
  className?: string;
  /** Called when the picture fails to load, so a caller can show a fallback (client components only). */
  onError?: () => void;
  /** Called once the picture is there, so a caller can take away what stood in for it. */
  onLoad?: () => void;
}) {
  if (!src || !ORIGINS.some((origin) => src.startsWith(origin))) return null;
  const common = { src, unoptimized: true, loading: "lazy" as const, referrerPolicy: "no-referrer" as const, className, onError, onLoad };
  return fill ? (
    <Image alt={alt} {...common} fill sizes="120px" style={{ objectFit: "cover" }} />
  ) : (
    <Image alt={alt} {...common} width={width ?? 48} height={height ?? 48} />
  );
}
