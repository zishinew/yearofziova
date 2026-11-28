import Image from "next/image";

// A cartoon sun drawn around the eye logo: an inked, cel-shaded disc and a ring
// of rays, all boiling at the same jittery rate as the clouds in the sky.
const longRay = "M -11 -58 C -12 -70 -5 -80 0 -90 C 5 -80 12 -70 11 -58 C 4 -61 -4 -61 -11 -58 Z";
const shortRay = "M -9 -58 C -9.5 -66 -4 -73 0 -79 C 4 -73 9.5 -66 9 -58 C 3 -60.5 -3 -60.5 -9 -58 Z";

// The eye itself, in two layers: the iris sits under the lids and slides around
// inside the eye opening, so only the pupil follows the pointer.
export function EyeArt({ preload = false }: { preload?: boolean }) {
  return <span className="eye-art">
    <span className="eye-iris-socket"><Image src="/eye-iris-3.png" alt="" width={246} height={246} preload={preload} unoptimized className="eye-iris" /></span>
    <Image src="/eye-lids-2.png" alt="" width={720} height={430} preload={preload} unoptimized className="eye-mark" />
  </span>;
}

export function EyeSun() {
  return <svg className="eye-sun" viewBox="-100 -100 200 200" aria-hidden="true" focusable="false">
    <defs>
      {/* Diagonal pencil hatching, the same as the shaded undersides of the clouds. */}
      <pattern id="sun-hatch" patternUnits="userSpaceOnUse" width={4.2} height={4.2} patternTransform="rotate(38.7)">
        <rect className="sun-hatch-bg" width={4.2} height={4.2} fill="#ffc4d6" />
        <line className="sun-hatch-line" x1={0} y1={2.1} x2={4.2} y2={2.1} stroke="#e7849f" strokeWidth={1.15} />
      </pattern>
      {/* One side of every ray is in shade. */}
      <clipPath id="sun-ray-shade" clipPathUnits="userSpaceOnUse"><rect x={0} y={-100} width={30} height={50} /></clipPath>
      {/* The disc is shaded in a crescent on the side away from the light. */}
      <mask id="sun-disc-shade" maskUnits="userSpaceOnUse" x={-60} y={-60} width={120} height={120}>
        <circle r={51} fill="#fff" />
        <circle cx={-8} cy={-8} r={49} fill="#000" />
      </mask>
    </defs>
    <g className="sun-ink" filter="url(#ziova-boil)" stroke="#3c0a1b" strokeWidth={2.8} strokeLinejoin="round">
      <g className="eye-sun-rays">
        {Array.from({ length: 12 }, (_, i) => {
          const ray = i % 2 ? shortRay : longRay;
          return <g key={i} transform={`rotate(${i * 30})`}>
            <path className={i % 2 ? "sun-mid" : "sun-light"} d={ray} fill={i % 2 ? "#ffe1ea" : "#fff5f8"} stroke="none" />
            <path d={ray} fill="url(#sun-hatch)" stroke="none" clipPath="url(#sun-ray-shade)" />
            <path d={ray} fill="none" />
          </g>;
        })}
      </g>
      <circle className="sun-light" r={51} fill="#fff8fa" stroke="none" />
      <circle r={51} fill="url(#sun-hatch)" stroke="none" mask="url(#sun-disc-shade)" />
      <circle r={51} fill="none" />
    </g>
  </svg>;
}
