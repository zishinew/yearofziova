"use client";

import { Fragment, useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type FormEvent, type PointerEvent as ReactPointerEvent } from "react";
import { createPortal } from "react-dom";
import { plantFlower, removeFlower } from "@/app/garden/actions";
import { useAdminMode } from "@/components/admin-mode";
import { FLOWER_CHOICES, FLOWER_LIMITS, FLOWER_SLIDERS, GARDEN_COLUMNS, GARDEN_SIZE, cleanGardenText, freeSpot, gardenTextProblem, hexToHsv, hsvToHex, paintFlower, randomFlower, validDesign, type FlowerChoice, type FlowerColor, type FlowerDesign, type FlowerSlider, type GardenFlower } from "@/lib/garden";
import { GARDEN_PAGE_TARGET, garden, type GardenDraft } from "@/lib/garden-store";
import { createBrowserSupabaseClient } from "@/lib/supabase/browser";

const serverState = () => null;
function useGarden<T>(pick: (state: ReturnType<typeof garden.get>) => T) {
  return useSyncExternalStore(garden.subscribe, () => pick(garden.get()), serverState as () => T);
}

/** Loads the garden once and shows who planted the flower under the pointer. */
export function Garden() {
  const hover = useGarden(state => state.hover);
  const isAdmin = useAdminMode();

  useEffect(() => {
    if (!process.env.NEXT_PUBLIC_SUPABASE_URL) return;
    let cancelled = false;
    createBrowserSupabaseClient().from("garden_flowers").select(GARDEN_COLUMNS).order("created_at", { ascending: false }).limit(GARDEN_SIZE)
      .then(({ data }) => {
        if (cancelled || !data) return;
        garden.setFlowers((data as GardenFlower[]).filter(flower => validDesign(flower.drawing)));
      });
    return () => { cancelled = true; };
  }, []);

  // A tapped card fades after a few seconds.
  useEffect(() => {
    if (!hover?.tapped) return;
    const timer = window.setTimeout(() => garden.setHover(null), 4000);
    return () => window.clearTimeout(timer);
  }, [hover]);

  // Admins tend the garden: clicking a flower offers to pull it up.
  useEffect(() => {
    if (!isAdmin) return;
    function tend(event: MouseEvent) {
      const flower = garden.get().hover?.flower;
      if (!flower || (event.target instanceof Element && event.target.closest(GARDEN_PAGE_TARGET))) return;
      if (!window.confirm(`Remove the flower planted by ${flower.name || "someone"}${flower.message ? ` (“${flower.message}”)` : ""}?`)) return;
      removeFlower(flower.id).then(result => {
        if (result.error) window.alert(result.error);
        else garden.remove(flower.id);
      });
    }
    window.addEventListener("click", tend);
    return () => window.removeEventListener("click", tend);
  }, [isAdmin]);

  if (!hover) return null;
  const { flower } = hover;
  const planted = new Date(flower.created_at).toLocaleDateString(undefined, { month: "short", day: "numeric" });
  const left = Math.min(Math.max(hover.left, 130), window.innerWidth - 130);
  return <div className="garden-card" style={{ left, top: hover.top }} role="status">
    {flower.message && <p className="garden-card-message">“{flower.message}”</p>}
    <p className="garden-card-by">{flower.name ? <>planted by <strong>{flower.name}</strong></> : "planted by someone"} · {planted}</p>
    {isAdmin && <p className="garden-card-admin">click to remove</p>}
  </div>;
}

function FlowerIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    <path d="M12 22v-8" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    <path d="M12 18c-2.5 0-4-1.5-4.5-3.5 2.2 0 3.8.9 4.5 3.5Zm0 0c2.5 0 4-1.5 4.5-3.5-2.2 0-3.8.9-4.5 3.5Z" fill="currentColor" />
    <g fill="currentColor">{[0, 72, 144, 216, 288].map(angle => <ellipse key={angle} cx="12" cy="4.6" rx="2.4" ry="3" transform={`rotate(${angle} 12 8)`} />)}</g>
    <circle cx="12" cy="8" r="1.9" fill="currentColor" stroke="#d4134c" strokeWidth="1.2" />
  </svg>;
}

/** The home page's way in: build a flower, then plant it on the hill. */
/**
 * Ink filters for the flower maker's paper: torn, wobbly edges and hand-drawn outlines that
 * boil like the sky, redrawn seven times a second.
 */
/** Whether the paper UI's lines should boil: phones redraw every filtered layer on the CPU each
 *  boil, which makes the maker lag, so there (and for reduced motion) the lines hold still. */
const LIVELY_LINES = "(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)";
const ANY_MOTION = "(prefers-reduced-motion: no-preference)";
function useMedia(query: string) {
  return useSyncExternalStore(
    change => { const list = window.matchMedia(query); list.addEventListener("change", change); return () => list.removeEventListener("change", change); },
    () => window.matchMedia(query).matches,
    () => false,
  );
}

export function SketchFilters() {
  const lively = useMedia(LIVELY_LINES);
  const moving = useMedia(ANY_MOTION);
  const boil = (seeds: string, on = lively) => on && <animate attributeName="seed" values={seeds} dur="0.571s" calcMode="discrete" repeatCount="indefinite" />;
  return <svg className="sketch-filters" width="0" height="0" aria-hidden="true" focusable="false">
    <filter id="sketch-paper" x="-4%" y="-4%" width="108%" height="108%">
      <feTurbulence type="fractalNoise" baseFrequency="0.028" numOctaves="3" seed="2">{boil("2;5;8;11")}</feTurbulence>
      <feDisplacementMap in="SourceGraphic" scale="9" xChannelSelector="R" yChannelSelector="G" />
    </filter>
    <filter id="sketch-line" x="-10%" y="-20%" width="120%" height="140%">
      <feTurbulence type="fractalNoise" baseFrequency="0.05" numOctaves="2" seed="4">{boil("4;7;10;13")}</feTurbulence>
      <feDisplacementMap in="SourceGraphic" scale="3.4" xChannelSelector="R" yChannelSelector="G" />
    </filter>
    {/* Handwriting boils gently, and on phones too: it only ever covers a few small words. */}
    <filter id="sketch-ink" x="-5%" y="-20%" width="110%" height="140%">
      <feTurbulence type="fractalNoise" baseFrequency="0.06" numOctaves="2" seed="6">{boil("6;9;12;15", moving)}</feTurbulence>
      <feDisplacementMap in="SourceGraphic" scale="2.2" xChannelSelector="R" yChannelSelector="G" />
    </filter>
  </svg>;
}

export function PlantFlower() {
  const [open, setOpen] = useState(false);
  const placing = useGarden(state => Boolean(state.placing));
  return <>
    <button type="button" className="plant-link" onClick={() => setOpen(true)}><FlowerIcon />plant a flower</button>
    {(open || placing) && <SketchFilters />}
    {open && <PlantDialog onClose={() => setOpen(false)} onPlant={draft => { setOpen(false); garden.startPlacing(draft); }} />}
    {placing && <PlantPlacer onBack={() => { garden.stopPlacing(); setOpen(true); }} />}
  </>;
}

type Row =
  | { kind: "choice"; part: FlowerChoice; label: string }
  | { kind: "slider"; part: FlowerSlider; label: string; show?: boolean }
  | { kind: "color"; part: FlowerColor; label: string };
type Step = { name: string; title: string; rows: Row[] };
// The flower grows from the ground up, each part coloured where it's shaped, then gets inked and signed.
const STEPS: Step[] = [
  { name: "stem", title: "grow a stem", rows: [
    { kind: "slider", part: "height", label: "height" },
    { kind: "slider", part: "lean", label: "lean" },
    { kind: "slider", part: "curve", label: "bend" },
    { kind: "color", part: "leafColor", label: "colour" },
  ] },
  { name: "leaves", title: "add some leaves", rows: [
    { kind: "slider", part: "leaves", label: "how many", show: true },
    { kind: "slider", part: "leafSize", label: "size" },
    { kind: "color", part: "leafColor", label: "colour" },
  ] },
  { name: "petals", title: "pick the petals", rows: [
    { kind: "choice", part: "shape", label: "shape" },
    { kind: "slider", part: "petals", label: "how many", show: true },
    { kind: "slider", part: "petalLength", label: "length" },
    { kind: "slider", part: "petalWidth", label: "width" },
    { kind: "color", part: "petalColor", label: "colour" },
    { kind: "choice", part: "inner", label: "2nd ring" },
    { kind: "color", part: "innerColor", label: "ring colour" },
  ] },
  { name: "middle", title: "give it a middle", rows: [
    { kind: "choice", part: "center", label: "style" },
    { kind: "slider", part: "centerSize", label: "size" },
    { kind: "color", part: "centerColor", label: "colour" },
  ] },
  { name: "style", title: "ink it in", rows: [
    { kind: "slider", part: "wobble", label: "wobble" },
    { kind: "slider", part: "ink", label: "ink" },
  ] },
  // The last step is only the name and message form.
  { name: "sign", title: "sign your flower", rows: [] },
];
/** Parts a tulip doesn't have. */
const NOT_ON_TULIPS = new Set<string>(["petals", "inner", "innerColor", "center", "centerSize", "centerColor"]);
/** What each colour paints, for screen readers. The stem and leaves share one green. */
const PAINTED: Record<FlowerColor, string> = { leafColor: "stem and leaf", petalColor: "petal", innerColor: "2nd ring", centerColor: "middle" };

// Colour strength grows quickly out from the middle, so most of the wheel is vivid.
const STRENGTH_CURVE = 0.6;

/** Hue around the wheel, strength out from the middle, and a brightness slider underneath. */
function ColorWheel({ value, label, onChange }: { value: string; label: string; onChange: (hex: string) => void }) {
  const wheel = useRef<HTMLCanvasElement>(null);
  const [color, setColor] = useState(() => hexToHsv(value));
  const [shown, setShown] = useState(value);
  // Shuffle and other outside changes move the marker too.
  if (value !== shown) {
    setShown(value);
    if (hsvToHex(color.hue, color.saturation, color.value) !== value) setColor(hexToHsv(value));
  }

  useEffect(() => {
    const canvas = wheel.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    const r = canvas.width / 2;
    context.clearRect(0, 0, canvas.width, canvas.height);
    const hues = context.createConicGradient(0, r, r);
    for (let i = 0; i <= 12; i++) hues.addColorStop(i / 12, `hsl(${i * 30} 100% 50%)`);
    context.beginPath();
    context.arc(r, r, r, 0, Math.PI * 2);
    context.fillStyle = hues;
    context.fill();
    const white = context.createRadialGradient(r, r, 0, r, r, r);
    for (let i = 0; i <= 8; i++) white.addColorStop(i / 8, `rgb(255 255 255 / ${1 - (i / 8) ** STRENGTH_CURVE})`);
    context.fillStyle = white;
    context.fill();
    context.fillStyle = `rgb(0 0 0 / ${1 - color.value})`;
    context.fill();
  }, [color.value]);

  function set(next: Partial<typeof color>) {
    const merged = { ...color, ...next };
    setColor(merged);
    const hex = hsvToHex(merged.hue, merged.saturation, merged.value);
    setShown(hex);
    onChange(hex);
  }

  function pick(event: ReactPointerEvent<HTMLCanvasElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    const dx = event.clientX - rect.left - rect.width / 2, dy = event.clientY - rect.top - rect.height / 2;
    set({ hue: ((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360, saturation: Math.min(1, Math.hypot(dx, dy) / (rect.width / 2)) ** STRENGTH_CURVE });
  }

  const angle = (color.hue * Math.PI) / 180;
  const reach = color.saturation ** (1 / STRENGTH_CURVE);
  const brightness = Math.round(color.value * 100);
  return <div className="color-wheel">
    <div className="color-wheel-disc">
      <canvas ref={wheel} width={300} height={300} tabIndex={0} role="slider" aria-label={`${label} colour`} aria-valuemin={0} aria-valuemax={360} aria-valuenow={Math.round(color.hue)}
        aria-valuetext={`hue ${Math.round(color.hue)} degrees, ${Math.round(color.saturation * 100)}% strength`}
        onPointerDown={event => { event.currentTarget.setPointerCapture(event.pointerId); pick(event); }}
        onPointerMove={event => { if (event.currentTarget.hasPointerCapture(event.pointerId)) pick(event); }}
        onKeyDown={event => {
          const keys: Record<string, Partial<typeof color>> = {
            ArrowLeft: { hue: (color.hue + 355) % 360 }, ArrowRight: { hue: (color.hue + 5) % 360 },
            ArrowUp: { saturation: Math.min(1, color.saturation + 0.05) }, ArrowDown: { saturation: Math.max(0, color.saturation - 0.05) },
          };
          if (!keys[event.key]) return;
          event.preventDefault();
          set(keys[event.key]);
        }} />
      <span className="color-wheel-marker" style={{ left: `${50 + Math.cos(angle) * reach * 50}%`, top: `${50 + Math.sin(angle) * reach * 50}%`, background: value }} />
    </div>
    <label className="plant-row">
      <span className="plant-row-label">brightness</span>
      <input className="plant-range color-wheel-light" type="range" min={15} max={100} value={brightness} onChange={event => set({ value: Number(event.target.value) / 100 })}
        style={{ background: `linear-gradient(90deg, #000, ${hsvToHex(color.hue, color.saturation, 1)})` }} />
    </label>
  </div>;
}

function DiceIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    <rect x="3.5" y="3.5" width="17" height="17" rx="4" fill="none" stroke="currentColor" strokeWidth="2" />
    {[[8.5, 8.5], [15.5, 8.5], [12, 12], [8.5, 15.5], [15.5, 15.5]].map(([cx, cy]) => <circle key={`${cx}${cy}`} cx={cx} cy={cy} r="1.5" fill="currentColor" />)}
  </svg>;
}

function PlantDialog({ onClose, onPlant }: { onClose: () => void; onPlant: (draft: GardenDraft) => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const pad = useRef<HTMLCanvasElement>(null);
  const saved = garden.get().draft;
  const [design, setDesign] = useState<FlowerDesign>(() => saved && validDesign(saved.drawing) ? saved.drawing : randomFlower());
  const [seed] = useState(() => Math.random());
  const [step, setStep] = useState(0);
  /** The colour whose wheel is open, if any. */
  const [mixing, setMixing] = useState<FlowerColor | null>(null);
  const [name, setName] = useState(saved?.name ?? "");
  const [message, setMessage] = useState(saved?.message ?? "");
  const [error, setError] = useState("");
  const tulip = FLOWER_CHOICES.shape[design.shape] === "tulip";
  const current = STEPS[step];
  const last = step === STEPS.length - 1;
  const latest = useRef(design);
  useEffect(() => { latest.current = design; }, [design]);

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  // The preview boils like the sky: its lines are redrawn a little differently seven times a second.
  // Each of the four boil frames is painted once per design and then just shown again.
  useEffect(() => {
    const canvas = pad.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    const pictures = Array.from({ length: 4 }, () => Object.assign(document.createElement("canvas"), { width: canvas.width, height: canvas.height }));
    const paintedFor: (FlowerDesign | null)[] = [null, null, null, null];
    let shownDesign: FlowerDesign | null = null, shownBoil = -1, frame = 0;
    const started = performance.now();
    const tick = (now: number) => {
      // The first frame's timestamp can come from just before the effect ran.
      const boil = Math.floor((Math.max(0, now - started) / 1000) * 7) % 4;
      const design = latest.current;
      if (design !== shownDesign || boil !== shownBoil) {
        const picture = pictures[boil];
        const pen = picture.getContext("2d");
        if (pen && paintedFor[boil] !== design) {
          pen.clearRect(0, 0, picture.width, picture.height);
          paintFlower(pen, design, picture.width, 0, 0, { seed, boil });
          paintedFor[boil] = design;
        }
        context.clearRect(0, 0, canvas.width, canvas.height);
        context.drawImage(picture, 0, 0);
        shownDesign = design;
        shownBoil = boil;
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [seed]);

  function go(next: number) {
    setStep(next);
    setMixing(null);
  }

  function choose(part: FlowerChoice | FlowerSlider | FlowerColor, value: number | string) {
    setDesign(design => ({ ...design, [part]: value }));
  }

  function close() {
    garden.setDraft({ drawing: design, name, message });
    onClose();
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const problem = gardenTextProblem(cleanGardenText(name), "name") || gardenTextProblem(cleanGardenText(message), "message");
    if (problem) return setError(problem);
    onPlant({ drawing: design, name, message });
  }

  function row(item: Row) {
    if (tulip && NOT_ON_TULIPS.has(item.part)) return null;
    if (item.kind === "color") {
      const part = item.part;
      if (part === "innerColor" && !design.inner) return null;
      const open = mixing === part;
      return <Fragment key={part}>
        <div className="plant-row">
          <span className="plant-row-label">{item.label}</span>
          <div className="plant-paints">
            <button type="button" className="sketch" aria-expanded={open} aria-controls={`plant-${part}-wheel`} aria-label={`${open ? "Done picking" : "Change"} the ${PAINTED[part]} colour`} onClick={() => setMixing(open ? null : part)}>
              <span style={{ background: design[part] }} />{open ? "done" : "change"}
            </button>
          </div>
        </div>
        {open && <div id={`plant-${part}-wheel`}><ColorWheel value={design[part]} label={PAINTED[part]} onChange={hex => choose(part, hex)} /></div>}
      </Fragment>;
    }
    if (item.kind === "slider") {
      const { min, max } = FLOWER_SLIDERS[item.part];
      const value = design[item.part];
      return <label key={item.part} className="plant-row">
        <span className="plant-row-label">{item.label}</span>
        <span className="plant-slider">
          <input className="plant-range" type="range" min={min} max={max} value={value} onChange={event => choose(item.part, Number(event.target.value))}
            style={{ "--fill": `${((value - min) / (max - min)) * 100}%` } as CSSProperties} />
          {item.show && <output>{value}</output>}
        </span>
      </label>;
    }
    const options = FLOWER_CHOICES[item.part];
    return <div key={item.part} className="plant-row">
      <span className="plant-row-label" id={`plant-${item.part}`}>{item.label}</span>
      <div className="plant-chips" role="radiogroup" aria-labelledby={`plant-${item.part}`}>
        {options.map((option, index) => <button key={option} type="button" role="radio" className="sketch" aria-checked={design[item.part] === index} onClick={() => choose(item.part, index)}>{option}</button>)}
      </div>
    </div>;
  }

  let body;
  if (current.name === "middle" && tulip) body = <p className="plant-note">Tulips keep their middle tucked inside, so there’s nothing to pick here.</p>;
  else body = current.rows.map(row);

  return <dialog ref={dialog} className="plant-dialog paper" aria-labelledby="plant-title" onCancel={event => { event.preventDefault(); close(); }}>
    <div className="plant-sheet">
    <button type="button" className="plant-close sketch" aria-label="Close" onClick={close}>×</button>
    <div className="plant-stage">
      <div className="plant-pad">
        <svg className="plant-ground" viewBox="0 0 256 256" preserveAspectRatio="none" aria-hidden="true">
          <path d="M-4 238 C40 232 80 242 128 238 S210 232 260 240 V260 H-4 Z" fill="#db2652" stroke="#3c0a1b" strokeWidth="3" />
        </svg>
        <canvas ref={pad} width={512} height={512} role="img" aria-label="Your flower" />
        <button type="button" className="plant-shuffle sketch" aria-label="Shuffle: make a random flower" title="shuffle" onClick={() => setDesign(randomFlower())}><DiceIcon /></button>
      </div>
    </div>
    <div className="plant-side">
      <p className="plant-kicker">plant a flower · {step + 1} of {STEPS.length}</p>
      <h2 id="plant-title">{current.title}</h2>
      <div className="plant-steps" role="tablist" aria-label="Steps">
        {STEPS.map((item, index) => <button key={item.name} type="button" role="tab" aria-selected={step === index} aria-controls="plant-panel" aria-label={item.name} className={index < step ? "done" : undefined} onClick={() => go(index)}>
          <span aria-hidden="true">{index + 1}</span>{item.name}
        </button>)}
      </div>
      <div className="plant-panel" id="plant-panel" role="tabpanel" aria-labelledby="plant-title">
        {body}
        {last && <form id="plant-form" className="plant-form" onSubmit={submit}>
          <label><span>your name <span className="plant-optional">optional</span></span>
            <span className="plant-field sketch"><input value={name} maxLength={FLOWER_LIMITS.name} autoComplete="nickname" onChange={event => { setName(event.target.value); setError(""); }} /></span>
          </label>
          <label><span>a message <span className="plant-optional">optional</span></span>
            <span className="plant-field sketch"><textarea value={message} maxLength={FLOWER_LIMITS.message} rows={2} onChange={event => { setMessage(event.target.value); setError(""); }} /></span>
          </label>
          {error && <p className="plant-error" role="alert">{error}</p>}
        </form>}
      </div>
      <div className="plant-nav">
        <button type="button" className="plant-back" disabled={!step} onClick={() => go(step - 1)}>back</button>
        {last
          // Separate keys keep these two buttons separate elements. Otherwise React turns the "next"
          // button into the submit button during its own click, and that click submits the form.
          ? <button key="plant" type="submit" form="plant-form" className="plant-next sketch">choose a spot</button>
          : <button key="next" type="button" className="plant-next sketch" onClick={() => go(step + 1)}>next: {STEPS[step + 1].name}</button>}
      </div>
    </div>
    </div>
  </dialog>;
}

function PlantPlacer({ onBack }: { onBack: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const busyRef = useRef(false);
  const [touch] = useState(() => window.matchMedia("(pointer: coarse)").matches);

  async function plant(at?: { x: number; depth: number } | null) {
    const placing = garden.get().placing;
    if (!placing || busyRef.current) return;
    // Steps aside from flowers already growing there, as the preview on the hill shows.
    const spot = freeSpot(at ?? placing.spot ?? { x: 0.5, depth: 0.3 }, garden.get().flowers);
    placing.spot = spot;
    busyRef.current = true;
    setBusy(true);
    setError("");
    try {
      const result = await plantFlower({ ...spot, drawing: placing.draft.drawing, name: placing.draft.name, message: placing.draft.message });
      if (result.flower) {
        garden.setDraft(null);
        garden.stopPlacing();
        garden.plant(result.flower);
        return;
      }
      setError(result.error || "Couldn't plant your flower. Please try again.");
    } catch {
      setError("Couldn't plant your flower. Please try again.");
    }
    busyRef.current = false;
    setBusy(false);
  }
  const plantRef = useRef(plant);
  useEffect(() => { plantRef.current = plant; });

  useEffect(() => {
    function key(event: KeyboardEvent) {
      if (event.key === "Escape") onBack();
      if (event.key === "Enter" && !(event.target instanceof HTMLButtonElement)) { event.preventDefault(); plantRef.current(); }
      const moves: Record<string, [number, number]> = { ArrowLeft: [-0.02, 0], ArrowRight: [0.02, 0], ArrowUp: [0, -0.1], ArrowDown: [0, 0.1] };
      if (moves[event.key]) { event.preventDefault(); garden.nudge(...moves[event.key]); }
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onBack]);

  // A click or tap on the hill plants the flower right there.
  return createPortal(<div className="garden-placer" data-busy={busy || undefined}
    onPointerMove={event => { if (!busyRef.current) garden.point(event.clientX, event.clientY); }}
    onPointerDown={event => { if (!busyRef.current) garden.point(event.clientX, event.clientY); }}
    onPointerUp={event => {
      if (event.target !== event.currentTarget || !event.isPrimary || event.button !== 0) return;
      plant(garden.locate(event.clientX, event.clientY));
    }}>
    <div className="garden-place-bar paper" role="dialog" aria-label="Plant your flower">
      <p role="status">{error || (busy ? "Planting…" : `${touch ? "Tap" : "Click"} any hill where your flower should grow.`)}</p>
      {!busy && !error && !touch && <p className="garden-place-hint">or use the arrow keys and press enter</p>}
      <button type="button" className="plant-back" disabled={busy} onClick={onBack}>back to my flower</button>
    </div>
  </div>, document.body);
}
