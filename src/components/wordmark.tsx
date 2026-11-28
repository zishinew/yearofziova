import type { CSSProperties } from "react";

// "ziova" lettered as marker strokes, drawn as outlined cartoon tubes.
const strokes = [
  "M18 50 Q40 44 62 48 Q40 72 20 94 Q42 90 66 95",
  "M88 54 Q86 75 89 95",
  "M89 27 L89.3 27.4",
  "M131 48 C112 46 104 62 105 74 C106 89 117 97 129 96 C143 95 150 82 149 69 C148 56 140 47 127 49",
  "M168 50 Q176 72 187 96 Q197 71 209 48",
  "M262 58 C255 47 238 45 228 54 C216 66 219 91 238 95 C252 98 262 86 263 73",
  "M265 49 Q263 76 270 96",
];
// Low enough that the letters and their shadows never touch it.
const underline = "M16 124 C46 118 72 128 102 123 S158 119 188 124 S246 128 278 120";

export function Wordmark() {
  return <svg className="wordmark" viewBox="0 6 292 128" role="img" aria-label="ziova">
    <defs>
      <linearGradient id="wordmark-fill" x1="0" y1="22" x2="0" y2="100" gradientUnits="userSpaceOnUse">
        <stop offset="0" stopColor="#fffaf3" />
        <stop offset="1" stopColor="#ffc9d8" />
      </linearGradient>
      {/* Diagonal pencil hatching, the same as the shaded undersides of the clouds. */}
      <pattern id="wordmark-hatch" patternUnits="userSpaceOnUse" width={4.4} height={4.4} patternTransform="rotate(38.7)">
        <rect width={4.4} height={4.4} fill="#ffbdd0" />
        <line x1={0} y1={2.2} x2={4.4} y2={2.2} stroke="#e47a9f" strokeWidth={1.1} />
      </pattern>
      {/* Each letter's shade is the lower-right edge of its tube, away from the light. */}
      {strokes.map((d, i) => <mask key={d} id={`wordmark-shade-${i}`} maskUnits="userSpaceOnUse" x={0} y={0} width={300} height={140}>
        <path d={d} fill="none" stroke="#fff" strokeWidth={10.5} strokeLinecap="round" strokeLinejoin="round" />
        <path d={d} fill="none" transform="translate(-2.6 -3.4)" stroke="#000" strokeWidth={10.5} strokeLinecap="round" strokeLinejoin="round" />
      </mask>)}
    </defs>
    <g filter="url(#ziova-boil)" fill="none" strokeLinecap="round" strokeLinejoin="round">
      <g className="wordmark-underline" style={{ "--i": strokes.length } as CSSProperties}>
        <path d={underline} pathLength={1} stroke="#3c0a1b" strokeWidth={10} />
        <path d={underline} pathLength={1} stroke="#ff2d6f" strokeWidth={5} />
      </g>
      {strokes.map((d, i) => <g key={d} className={i === 2 ? "wordmark-letter wordmark-dot" : "wordmark-letter"} style={{ "--i": i } as CSSProperties}>
        <path d={d} pathLength={1} transform="translate(4 5)" stroke="#d90f47" strokeWidth={19} />
        <path d={d} pathLength={1} stroke="#3c0a1b" strokeWidth={19} />
        {/* A second, slightly offset pass of the pen makes the outline uneven. */}
        <path d={d} pathLength={1} transform="translate(-1.1 0.9)" stroke="#3c0a1b" strokeWidth={17.5} />
        <path d={d} pathLength={1} stroke="url(#wordmark-fill)" strokeWidth={10.5} />
        <path d={d} pathLength={1} stroke="url(#wordmark-hatch)" strokeWidth={10.5} mask={`url(#wordmark-shade-${i})`} />
        {/* Highlights are two quick, thin pen flicks rather than a glossy sheen. */}
        {i !== 2 && <path className="wordmark-shine" d={d} pathLength={1} transform="translate(-1.8 -2.4)" stroke="#fff" strokeWidth={1.5} strokeDasharray="0.07 0.035 0.03 0.865" strokeDashoffset={-0.05} />}
      </g>)}
    </g>
  </svg>;
}
