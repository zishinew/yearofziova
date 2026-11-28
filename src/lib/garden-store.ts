import { GARDEN_DEPTH, GARDEN_SIZE, type FlowerDesign, type GardenFlower } from "@/lib/garden";

/** Pointer targets that belong to the page rather than to the hill behind it. */
export const GARDEN_PAGE_TARGET = "a, button, input, textarea, select, label, summary, dialog, p, h1, h2, h3, li, .playbar, .sky-glass, .garden-card, .garden-placer";

// Shared between the sky (which paints the flowers and knows where they are each frame)
// and the page (which plants them and shows who planted what).

export type GardenHover = { flower: GardenFlower; left: number; top: number; tapped: boolean };
export type GardenDraft = { drawing: FlowerDesign; name: string; message: string };
export type GardenPlacing = { draft: GardenDraft; pointer: { x: number; y: number } | null; spot: { x: number; depth: number } | null };
export type GardenState = {
  flowers: GardenFlower[];
  /** When each newly planted flower started growing, by id. */
  born: Record<string, number>;
  hover: GardenHover | null;
  placing: GardenPlacing | null;
  draft: GardenDraft | null;
};

let state: GardenState = { flowers: [], born: {}, hover: null, placing: null, draft: null };
const listeners = new Set<() => void>();
type Locator = (clientX: number, clientY: number) => { x: number; depth: number } | null;
let locator: Locator | null = null;

function update(next: Partial<GardenState>) {
  state = { ...state, ...next };
  for (const listener of listeners) listener();
}

export const garden = {
  get: () => state,
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  },
  setFlowers: (flowers: GardenFlower[]) => update({ flowers: flowers.slice(0, GARDEN_SIZE) }),
  plant: (flower: GardenFlower) => update({ flowers: [flower, ...state.flowers.filter(f => f.id !== flower.id)].slice(0, GARDEN_SIZE), born: { ...state.born, [flower.id]: performance.now() } }),
  remove: (id: string) => update({ flowers: state.flowers.filter(f => f.id !== id), hover: state.hover?.flower.id === id ? null : state.hover }),
  setHover(hover: GardenHover | null) {
    const current = state.hover;
    if (current === hover || (current && hover && current.flower.id === hover.flower.id && Math.abs(current.left - hover.left) < 1 && Math.abs(current.top - hover.top) < 1 && current.tapped === hover.tapped)) return;
    update({ hover });
  },
  setDraft: (draft: GardenDraft | null) => update({ draft }),
  startPlacing: (draft: GardenDraft) => update({ draft, placing: { draft, pointer: null, spot: { x: 0.5, depth: 0.3 } }, hover: null }),
  stopPlacing: () => update({ placing: null }),
  /** The sky reads the pointer and writes back the snapped spot every frame, without re-rendering. */
  point(x: number, y: number) { if (state.placing) state.placing.pointer = { x, y }; },
  /** The sky tells the page which spot on the hill is under a point in the window. */
  setLocator(next: Locator | null) { locator = next; },
  locate: (clientX: number, clientY: number) => locator?.(clientX, clientY) ?? null,
  /** Keyboard placement: nudges the spot and lets go of the pointer. */
  nudge(dx: number, dy: number) {
    const placing = state.placing;
    if (!placing) return;
    const spot = placing.spot ?? { x: 0.5, depth: 0.3 };
    placing.pointer = null;
    placing.spot = { x: Math.min(0.98, Math.max(0.02, spot.x + dx)), depth: Math.min(GARDEN_DEPTH.max, Math.max(GARDEN_DEPTH.min, spot.depth + dy)) };
  },
};
