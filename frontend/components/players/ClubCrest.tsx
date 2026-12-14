"use client";

import Image from "next/image";
import { crestSource } from "../Crest";
import SorareImage from "../play/SorareImage";

/** A crest (Sorare's, else a board's from football-data or UEFA), or a grey shield where neither has one. */
export default function ClubCrest({ src, name, size = 22 }: { src: string | null | undefined; name: string; size?: number }) {
  const box = { width: size * 0.86, height: size };
  const board = crestSource(src);
  if (board) return <Image src={board} alt={name} width={size} height={size} unoptimized loading="lazy" referrerPolicy="no-referrer" />;
  if (src) return <SorareImage src={src} alt={name} width={size} height={size} />;
  return name ? <span className="pd-shield" role="img" aria-label={name} style={box} /> : <span className="pd-shield" aria-hidden style={box} />;
}
