"use client";

import { createContext, useCallback, useContext, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { DreamSky } from "@/components/ui/dream-sky";

const SiteSessionContext = createContext({ entered: false, canvasReady: false });

function subscribeMotion(callback: () => void) {
  const query = window.matchMedia("(prefers-reduced-motion: reduce)");
  query.addEventListener("change", callback);
  return () => query.removeEventListener("change", callback);
}

export function useReducedMotion() {
  return useSyncExternalStore(subscribeMotion, () => window.matchMedia("(prefers-reduced-motion: reduce)").matches, () => false);
}

// Hand-drawn lines "boil": the same wobble is redrawn about seven times a second,
// in step with the clouds in the sky shader.
function BoilFilter() {
  const still = useReducedMotion();
  return <svg className="svg-defs" width="0" height="0" aria-hidden="true" focusable="false">
    <defs>
      <filter id="ziova-boil" x="-10%" y="-15%" width="120%" height="130%">
        <feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="2" seed="1" result="wobble">
          {!still && <animate attributeName="seed" values="1;7;13;21" dur="0.57s" calcMode="discrete" repeatCount="indefinite" />}
        </feTurbulence>
        <feDisplacementMap in="SourceGraphic" in2="wobble" scale="3.4" xChannelSelector="R" yChannelSelector="G" />
      </filter>
      {/* Shared by the click-burst stars: pencil hatching on their shaded half. */}
      <pattern id="burst-hatch" patternUnits="userSpaceOnUse" width={3} height={3} patternTransform="rotate(38.7)">
        <line x1={0} y1={1.5} x2={3} y2={1.5} stroke="#c9406c" strokeOpacity={0.75} strokeWidth={0.85} />
      </pattern>
      <clipPath id="burst-shade" clipPathUnits="userSpaceOnUse"><rect x={0} y={-12} width={12} height={24} /></clipPath>
    </defs>
  </svg>;
}

export function SiteSession({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [entered, setEntered] = useState(pathname !== "/");
  const [canvasReady, setCanvasReady] = useState(false);
  const handleReady = useCallback(() => {
    setCanvasReady(true);
    setEntered(true);
  }, []);
  const value = useMemo(() => ({ entered, canvasReady }), [entered, canvasReady]);
  return <SiteSessionContext.Provider value={value}>
    <div className="site-sky" aria-hidden="true"><DreamSky onReady={handleReady} /></div>
    <BoilFilter />
    {children}
  </SiteSessionContext.Provider>;
}

export function useSiteSession() {
  return useContext(SiteSessionContext);
}
