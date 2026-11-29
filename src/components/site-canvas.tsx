"use client";

import Link from "next/link";
import { startTransition, useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import { SocialLinks } from "@/components/social-links";
import { PlantFlower, SketchFilters } from "@/components/garden";
import { PageTransition } from "@/components/page-transition";
import { useSiteSession } from "@/components/site-session";
import { CartButton } from "@/components/shopping-cart";
import { SoundPlaylist } from "@/components/sound-playlist";
import { MusicToggle, usePlayback } from "@/components/audio-player";
import { Wordmark } from "@/components/wordmark";
import { EyeArt, EyeSun } from "@/components/eye-sun";
import { beats, loops, type Beat } from "@/data/beats";
import { useAdminMode } from "@/components/admin-mode";
import { watchIntroPhase, type IntroPhase } from "@/lib/intro-recovery";
import { PRODUCING_SINCE_TEXT, producingFor, producingSpan, untilTomorrow } from "@/lib/producing-since";

type BurstKind = "star" | "pink-star" | "sparkle";
type BurstPart = { angle: number; distance: number; spin: number; size: number; kind: BurstKind };

const starPath = "M0 -10.5 L2.82 -3.88 L9.99 -3.24 L4.57 1.48 L6.17 8.49 L0 4.8 L-6.17 8.49 L-4.57 1.48 L-9.99 -3.24 L-2.82 -3.88 Z";
const sparklePath = "M0 -10.5 C0.9 -4.9 3.1 -2.5 10.5 0 C3.1 2.5 0.9 4.9 0 10.5 C-0.9 4.9 -3.1 2.5 -10.5 0 C-3.1 -2.5 -0.9 -4.9 0 -10.5 Z";
const burstLooks: Record<BurstKind, { d: string; fill: string; shade: string }> = {
  "star": { d: starPath, fill: "#fff8f3", shade: "#ffc4d6" },
  "pink-star": { d: starPath, fill: "#ff9ebb", shade: "#f2668f" },
  "sparkle": { d: sparklePath, fill: "#fff8f3", shade: "#ffd3e0" },
};

// Moves the count on at each of the visitor's midnights.
function everyMidnight(change: () => void) {
  let timer = 0;
  const arm = () => { timer = window.setTimeout(() => { change(); arm(); }, untilTomorrow(new Date()) + 1000); };
  arm();
  return () => window.clearTimeout(timer);
}

// A quick squiggle of the pen, each wave a little different.
const PRODUCING_LINE = "M1 4.2 Q3.0 1.0 5.0 4.3 Q7.0 7.1 8.9 4.1 Q10.8 0.9 12.7 4.1 Q14.8 6.7 16.9 3.9 Q18.8 1.2 20.6 4.1 Q22.5 7.5 24.3 4.3 Q26.4 1.0 28.4 3.8 Q30.3 7.1 32.1 3.7 Q34.0 0.7 35.9 3.7 Q37.9 7.0 39.8 4.2 Q41.9 1.0 43.9 4.0 Q45.9 7.1 48.0 3.9 Q50.1 1.3 52.3 4.2 Q54.4 6.9 56.5 3.8 Q58.4 0.5 60.3 4.2 Q62.3 7.4 64.2 3.9 Q66.4 1.2 68.6 3.7 Q70.5 7.5 72.4 4.0 Q74.5 0.8 76.7 3.7";

/** "for 3 months", underlined by hand; hovering (or tapping) it opens the full count, ticking every second. */
function ProducingFor() {
  const headline = useSyncExternalStore(everyMidnight, () => producingFor(new Date()), () => null);
  const [open, setOpen] = useState(false);
  // Stays true while the paper fades away after closing.
  const [shown, setShown] = useState(false);
  if (open && !shown) setShown(true);
  const hovering = useRef(false);
  const root = useRef<HTMLSpanElement>(null);
  const tip = useId();
  useEffect(() => {
    if (!open) return;
    const away = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);
  if (!headline) return <>since {PRODUCING_SINCE_TEXT}</>;
  return <>for <span ref={root} className="producing">
    <button
      type="button"
      className="producing-for"
      aria-expanded={open}
      aria-describedby={open ? tip : undefined}
      onPointerEnter={event => { if (event.pointerType === "mouse") { hovering.current = true; setOpen(true); } }}
      onPointerLeave={event => { if (event.pointerType === "mouse") { hovering.current = false; setOpen(false); } }}
      onClick={() => setOpen(shown => hovering.current || !shown)}
      onFocus={event => { if (event.currentTarget.matches(":focus-visible")) setOpen(true); }}
      onBlur={() => { if (!hovering.current) setOpen(false); }}
      onKeyDown={event => { if (event.key === "Escape") setOpen(false); }}
    >
      {/* Lettered like the wordmark: cream inside a fine ink outline, hatched along the bottom,
          over a red shade; the word and its squiggle boil together. */}
      <span className="producing-word" data-text={headline}>{headline}</span>
      {/* A thin squiggle of red marker inside a fine ink outline. */}
      <svg className="producing-line" viewBox="0 0 80 8" preserveAspectRatio="none" aria-hidden="true">
        <g fill="none" strokeLinecap="round" strokeLinejoin="round">
          <path d={PRODUCING_LINE} stroke="#3c0a1b" strokeWidth={3} vectorEffect="non-scaling-stroke" />
          <path d={PRODUCING_LINE} stroke="#ff2d6f" strokeWidth={1.6} vectorEffect="non-scaling-stroke" />
        </g>
      </svg>
    </button>
    {shown && <><SketchFilters /><ProducingClock id={tip} leaving={!open} onGone={() => setShown(false)} /></>}
  </span></>;
}

const pad = (value: number) => String(value).padStart(2, "0");

function ProducingClock({ id, leaving, onGone }: { id: string; leaving: boolean; onGone: () => void }) {
  const [now, setNow] = useState(() => new Date());
  const bubble = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    let timer = 0;
    const tick = () => { setNow(new Date()); timer = window.setTimeout(tick, 1005 - Date.now() % 1000); };
    timer = window.setTimeout(tick, 1005 - Date.now() % 1000);
    return () => window.clearTimeout(timer);
  }, []);
  // Keeps the bubble on screen when the word sits near the edge of a phone.
  useLayoutEffect(() => {
    const element = bubble.current;
    if (!element) return;
    // Measured from the word and the bubble's layout width, which the pop-in scale doesn't change.
    const word = element.parentElement!.getBoundingClientRect();
    const left = word.left + word.width / 2 - element.offsetWidth / 2;
    const right = left + element.offsetWidth;
    const room = 12;
    const nudge = Math.max(room - left, 0) + Math.min(document.documentElement.clientWidth - room - right, 0);
    if (nudge) element.style.setProperty("--nudge", `${nudge}px`);
  }, []);
  const span = producingSpan(now);
  if (!span) return null;
  const cells = [
    { key: "years", value: String(span.years), unit: span.years === 1 ? "year" : "years" },
    { key: "months", value: String(span.months), unit: span.months === 1 ? "month" : "months" },
    { key: "days", value: String(span.days), unit: span.days === 1 ? "day" : "days" },
    { key: "hours", value: pad(span.hours), unit: "hrs" },
    { key: "minutes", value: pad(span.minutes), unit: "min" },
    { key: "seconds", value: pad(span.seconds), unit: "sec" },
  ].filter(cell => cell.key !== "years" || span.years > 0);
  return <span
    ref={bubble}
    id={id}
    role="tooltip"
    className="producing-clock paper"
    data-leaving={leaving ? "" : undefined}
    onAnimationEnd={event => { if (leaving && event.animationName === "producing-out") onGone(); }}
  >
    <span className="producing-cells">
      {cells.map(({ key, value, unit }) => <span key={key} className="producing-cell"><b>{value}</b><small>{unit}</small></span>)}
    </span>
    <span className="producing-since">since {PRODUCING_SINCE_TEXT}</span>
  </span>;
}

// A cartoon star or sparkle: inked outline, one side shaded with pencil hatching, boiling like the sky.
function BurstShape({ kind }: { kind: BurstKind }) {
  const { d, fill, shade } = burstLooks[kind];
  return <svg viewBox="-60 -60 120 120" aria-hidden="true">
    <g filter="url(#ziova-boil)">
      <g transform="scale(5)" strokeLinejoin="round">
        <path d={d} fill={fill} />
        <g clipPath="url(#burst-shade)">
          <path d={d} fill={shade} />
          <path d={d} fill="url(#burst-hatch)" />
        </g>
        <path d={d} fill="none" stroke="#3c0a1b" strokeWidth={1.7} />
      </g>
    </g>
  </svg>;
}

// A hand-drawn shut eyelid with lashes, shown while the eye sleeps on the entry screen.
function ClosedEye() {
  return <svg className="eye-closed" viewBox="-50 -16 100 40" aria-hidden="true">
    <g filter="url(#ziova-boil)" fill="none" stroke="#10163a" strokeWidth={3.4} strokeLinecap="round">
      <path d="M -38 -2 Q 0 21 38 -2" />
      <path d="M -24 4.6 L -28.5 11.5 M -8 8.5 L -9.5 16 M 8 8.5 L 9.5 16 M 24 4.6 L 28.5 11.5" />
    </g>
  </svg>;
}

function SleepZ() {
  return <svg viewBox="-10 -10 20 20" aria-hidden="true">
    <g filter="url(#ziova-boil)" fill="none" strokeLinecap="round" strokeLinejoin="round">
      <path d="M -5 -5 L 5 -5.5 L -5 5 L 5.5 5" stroke="#3c0a1b" strokeWidth={5.4} />
      <path d="M -5 -5 L 5 -5.5 L -5 5 L 5.5 5" stroke="#fff" strokeWidth={2.4} />
    </g>
  </svg>;
}

function AccountIcon() {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="8.4" r="3.9" /><path d="M4.6 20.2c1.2-3.6 4-5.4 7.4-5.4s6.2 1.8 7.4 5.4" /></svg>;
}

function EyeLogo({ phase, asleep, docked, onHome, onWake, onSettle, onEntered }: {
  phase: IntroPhase; asleep: boolean; docked: boolean; onHome: () => void; onWake: () => void; onSettle: () => void; onEntered: () => void;
}) {
  const loading = phase !== "settled";
  const button = useRef<HTMLButtonElement>(null);
  const lid = useRef<HTMLSpanElement>(null);
  const timers = useRef(new Set<number>());
  const [bursts, setBursts] = useState<{ id: number; parts: BurstPart[] }[]>([]);

  // The eye keeps watch over the pointer.
  useEffect(() => {
    const element = button.current;
    if (!element) return;
    let frame = 0;
    let x = 0;
    let y = 0;
    const look = () => {
      frame = 0;
      const rect = element.getBoundingClientRect();
      const dx = x - (rect.left + rect.width / 2);
      const dy = y - (rect.top + rect.height / 2);
      const length = Math.hypot(dx, dy) || 1;
      const reach = Math.min(1, length / 280);
      element.style.setProperty("--look-x", (dx / length * reach).toFixed(3));
      element.style.setProperty("--look-y", (dy / length * reach).toFixed(3));
    };
    const move = (event: PointerEvent) => {
      x = event.clientX;
      y = event.clientY;
      if (!frame) frame = requestAnimationFrame(look);
    };
    window.addEventListener("pointermove", move, { passive: true });
    return () => {
      window.removeEventListener("pointermove", move);
      cancelAnimationFrame(frame);
    };
  }, []);

  useEffect(() => {
    const pending = timers.current;
    return () => { pending.forEach(timer => window.clearTimeout(timer)); };
  }, []);

  function blink() {
    lid.current?.animate([
      { scale: "1 1" },
      { scale: "1.08 0.06", offset: 0.4 },
      { scale: "0.95 1.1", offset: 0.72 },
      { scale: "1 1" },
    ], { duration: 360, easing: "ease-out" });
    const id = Date.now();
    const count = 10;
    // Stars fly out past the tips of the sun's rays.
    const reach = button.current?.offsetWidth ?? 140;
    const parts = Array.from({ length: count }, (_, i): BurstPart => ({
      angle: (i / count) * 360 + Math.random() * 26,
      distance: reach * (0.95 + Math.random() * 0.55),
      spin: (Math.random() - 0.5) * 120,
      size: 24 + Math.random() * 16,
      kind: i % 3 === 0 ? "sparkle" : i % 3 === 1 ? "star" : "pink-star",
    }));
    setBursts(current => [...current.slice(-2), { id, parts }]);
    const timer = window.setTimeout(() => {
      timers.current.delete(timer);
      setBursts(current => current.filter(burst => burst.id !== id));
    }, 1100);
    timers.current.add(timer);
  }

  return <button
    ref={button}
    type="button"
    aria-label={asleep ? "Click to enter" : docked ? "Ziova home" : "Make the eye blink"}
    aria-disabled={loading && !asleep}
    data-sky-focus=""
    data-docked={docked ? "" : undefined}
    data-asleep={asleep ? "" : undefined}
    onClick={() => {
      // Clicking the sleeping sun wakes it, the same as clicking anywhere else.
      if (asleep) onWake();
      if (loading) return;
      if (docked) onHome();
      else blink();
    }}
    className={`ziova-logo ziova-logo-${phase}${asleep ? " eye-asleep" : ""}`}
    onAnimationEnd={event => {
      if (event.animationName === "eye-pop" && phase === "entering") onEntered();
    }}
    onTransitionEnd={event => {
      if (event.target === event.currentTarget && event.propertyName === "top" && phase === "docking") onSettle();
    }}
  >
    <span className="eye-body">
      <EyeSun />
      <span className="eye-disc">
        <span ref={lid} className="eye-lid"><EyeArt preload /></span>
        {loading && <ClosedEye />}
      </span>
    </span>
    {loading && <span className="eye-zzz" aria-hidden="true">
      {[0, 1, 2].map(i => <span key={i} style={{ "--i": i } as CSSProperties}><SleepZ /></span>)}
    </span>}
    {bursts.map(burst => <span key={burst.id} className="eye-burst" aria-hidden="true">
      {burst.parts.map((part, i) => <span key={i} className="eye-burst-part" style={{
        "--angle": `${part.angle}deg`, "--distance": `${part.distance}px`, "--spin": `${part.spin}deg`, "--size": `${part.size}px`,
      } as CSSProperties}><BurstShape kind={part.kind} /></span>)}
    </span>)}
  </button>;
}

export function SiteCanvas({ skipLoader = false, initialView = "home", beatTracks = beats, loopTracks = loops, catalogError = false }: {
  initialView?: "home" | "beats" | "loops";
  skipLoader?: boolean; beatTracks?: Beat[]; loopTracks?: Beat[]; catalogError?: boolean;
}) {
  const isAdmin = useAdminMode();
  const { entered, canvasReady } = useSiteSession();
  const [view, setView] = useState<"home" | "beats" | "loops">(initialView);
  const [phase, setPhase] = useState<IntroPhase>(skipLoader || entered ? "settled" : "entering");
  const [awaitingEntry, setAwaitingEntry] = useState(!(skipLoader || entered));
  const { startMusic } = usePlayback();
  const loading = phase !== "settled";
  const navigate = (next: typeof view) => startTransition(() => setView(next));
  const wakeTimer = useRef(0);

  useEffect(() => () => window.clearTimeout(wakeTimer.current), []);

  useEffect(() => {
    // The intro holds on the sleeping eye until a click wakes it and starts the music.
    if (phase === "center") return;
    return watchIntroPhase(phase, canvasReady, next => {
      setPhase(current => current === phase ? next : current);
    });
  }, [awaitingEntry, canvasReady, phase]);

  function enter() {
    if (!awaitingEntry) return;
    setAwaitingEntry(false);
    startMusic();
    // A beat for the eye to open before it rises into place.
    wakeTimer.current = window.setTimeout(() => {
      setPhase(current => current === "entering" || current === "center" ? "docking" : current);
    }, 650);
  }

  return (
    <div id="top">
      <PageTransition view={view}>
        <main
          aria-busy={loading}
          inert={loading}
          data-intro={phase}
          className={view === "home" ? "vault-landing" : "vault-content"}
        >
          {view === "home" ? (
            <>
              <div className="home-top"><h1 className="home-wordmark"><Wordmark /></h1></div>
              <div className="about-text">
                <p>hey, i’m ziova! i’ve been producing <ProducingFor /> and i’m learning something new with every beat. inspired by waera, slayr, m8i, lucy bedroque, jackwya and more.</p>
                <p>always down to work with new people, so hmu on discord or instagram below!</p>
              </div>
              <div className="home-bottom"><div className="home-actions">
                <div className="vault-choices">
                  <button type="button" className="vault-link" onClick={() => navigate("beats")}>beat vault</button>
                  <button type="button" className="vault-link" onClick={() => navigate("loops")}>loop kit</button>
                </div>
                <SocialLinks />
                <PlantFlower />
                <p className="about-note">got music? dm me on instagram or discord! if i mess with it, i might hook you up with a free beat.</p>
              </div></div>
            </>
          ) : <SoundPlaylist key={view} kind={view} tracks={view === "beats" ? beatTracks : loopTracks} loadError={catalogError} />}
        </main>
      </PageTransition>
      {loading && (
        <div className={`loader-screen ${awaitingEntry ? "" : "loader-screen-leaving"}`}>
          <button type="button" className="entry-target" onClick={enter} disabled={!awaitingEntry}>
            <span className="entry-prompt">
              <span className="entry-text">click to enter</span>
              <span className="entry-hint">best with sound on</span>
            </span>
          </button>
          {!awaitingEntry && <span role="status" className="sr-only">Loading page</span>}
        </div>
      )}
      <header className={`vault-header ${loading ? "vault-header-loading" : ""}`} aria-label="Site header">
        {!loading && <div className="header-actions"><CartButton /><Link href={isAdmin ? "/admin" : "/login"} scroll={false}><AccountIcon /><span className="sr-only">{isAdmin ? "Admin dashboard" : "Account"}</span></Link></div>}
        {!loading && <div className="header-left">
          <MusicToggle />
          {view !== "home" && <button type="button" className="vault-back" onClick={() => navigate("home")}>
            <span aria-hidden="true">←</span> Back
          </button>}
        </div>}
        <EyeLogo
          phase={phase}
          asleep={awaitingEntry}
          docked={view !== "home"}
          onHome={() => navigate("home")}
          onWake={enter}
          onEntered={() => { if (phase === "entering") setPhase("center"); }}
          onSettle={() => { if (phase === "docking") setPhase("settled"); }}
        />
      </header>
    </div>
  );
}
