import { STRIPES } from "../lib/appIcon";
import type { QrCode } from "../lib/qr";

/** A QR code for the phone, with Sofix's stripes in its middle. White in both themes, with square corners: some readers find neither a dark code nor rounded corners. */
export function QrMark({ qr, label }: { qr: QrCode; label: string }) {
  const { size, modules, finders, logo } = qr;
  const stripe = logo.size / STRIPES.length;
  return (
    <svg viewBox={`-1 -1 ${size + 2} ${size + 2}`} role="img" aria-label={label}>
      <rect x={-1} y={-1} width={size + 2} height={size + 2} fill="#fff" />
      <path d={modules} fill="#1d1d1f" shapeRendering="crispEdges" />
      {finders.map(([fx, fy]) => (
        <g key={`${fx}-${fy}`}>
          <rect x={fx + 0.5} y={fy + 0.5} width={6} height={6} fill="none" stroke="#1d1d1f" strokeWidth={1} />
          <rect x={fx + 2} y={fy + 2} width={3} height={3} fill="#1d1d1f" />
        </g>
      ))}
      <clipPath id="cc-qr-logo">
        <rect x={logo.at} y={logo.at} width={logo.size} height={logo.size} rx={logo.size * 0.24} />
      </clipPath>
      <g clipPath="url(#cc-qr-logo)">
        {STRIPES.map((color, i) => (
          <rect key={color} x={logo.at + i * stripe} y={logo.at} width={stripe + 0.05} height={logo.size} fill={color} />
        ))}
      </g>
    </svg>
  );
}
