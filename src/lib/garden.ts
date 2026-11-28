import { RegExpMatcher, englishDataset, englishRecommendedTransformers } from "obscenity";

// Flowers visitors build and plant on the hills of the sky. A flower is a set of choices,
// slider values and colours for preset parts (no free drawing), so nothing rude can be planted.

export const FLOWER_GRID = 256;
/** Where the stem meets the ground, in grid units. */
export const FLOWER_ROOT = { x: 128, y: 244 } as const;
export const FLOWER_INK = "#3c0a1b";
/** Parts picked from a list, in the order they're offered. */
export const FLOWER_CHOICES = {
  shape: ["round", "pointy", "heart", "daisy", "tulip"],
  /** A second, smaller ring of petals inside the first. */
  inner: ["no", "yes"],
  center: ["dot", "ring", "seeds", "smile"],
} as const;
/** Parts coloured with the colour wheel, saved as "#rrggbb". */
export const FLOWER_COLORS = ["petalColor", "innerColor", "centerColor", "leafColor"] as const;
/** Parts set with a slider: whole numbers from min to max. */
export const FLOWER_SLIDERS = {
  petals: { min: 3, max: 14 },
  petalLength: { min: 0, max: 10 },
  petalWidth: { min: 0, max: 10 },
  centerSize: { min: 0, max: 10 },
  height: { min: 0, max: 10 },
  lean: { min: -10, max: 10 },
  curve: { min: -10, max: 10 },
  leaves: { min: 0, max: 4 },
  leafSize: { min: 0, max: 10 },
  wobble: { min: 0, max: 10 },
  ink: { min: 0, max: 10 },
} as const;
export const FLOWER_LIMITS = { name: 24, message: 120 } as const;
/** How many of the most recent flowers grow on the hill at once. */
export const GARDEN_SIZE = 200;
/**
 * Where on the hills a flower grows. x runs across the screen from 0 to 1, kept far enough in
 * from the sides on every screen that the whole flower shows. Depth runs from the
 * back hill's crest (-2) down its slope to the middle hill's crest (-1), down that to the front
 * hill's crest (0), and down the front hill to the bottom of the screen (1).
 */
export const GARDEN_DEPTH = { min: -2, max: 1 } as const;
/** How much room each flower keeps: enough that none share a spot, little enough to grow a field. */
export const GARDEN_SPACING = { x: 0.014, depth: 0.12 } as const;
export type GardenSpot = { x: number; depth: number };

/** Which hill a depth is on (0 back, 1 middle, 2 front) and how far down its slope, 0 to 1. */
export function gardenHill(depth: number) {
  const hill = depth < -1 ? 0 : depth < 0 ? 1 : 2;
  return { hill, slope: depth - (hill - 2) };
}

/** Flowers further back are drawn smaller. */
export function flowerScale(depth: number) {
  return depth >= 0 ? 0.85 + 0.3 * depth : 0.85 + 0.12 * depth;
}

/** How far apart two spots are, in flower spacings; under 1 is too close. */
function apart(a: GardenSpot, b: GardenSpot) {
  const x = (a.x - b.x) / (GARDEN_SPACING.x * flowerScale((a.depth + b.depth) / 2));
  const depth = (a.depth - b.depth) / GARDEN_SPACING.depth;
  return Math.hypot(x, depth);
}

/** Whether a spot is too close to a flower already growing. `room` below 1 forgives near misses. */
export function crowded(spot: GardenSpot, flowers: readonly GardenSpot[], room = 1) {
  return flowers.some(flower => apart(spot, flower) < room);
}

/** The free spot nearest to the one asked for, nudged away from the flower in the way. */
export function freeSpot(spot: GardenSpot, flowers: readonly GardenSpot[]): GardenSpot {
  const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
  const start = { x: clamp(spot.x, 0, 1), depth: clamp(spot.depth, GARDEN_DEPTH.min, GARDEN_DEPTH.max) };
  let nearest: GardenSpot | null = null;
  for (const flower of flowers) if (apart(start, flower) < 1 && (!nearest || apart(start, flower) < apart(start, nearest))) nearest = flower;
  if (!nearest) return start;
  const scale = GARDEN_SPACING.x * flowerScale(start.depth);
  // Head straight away from the flower in the way first, then fan out to either side.
  const away = Math.atan2((start.depth - nearest.depth) / GARDEN_SPACING.depth, (start.x - nearest.x) / scale || 1e-6);
  // Rings a quarter spacing apart, out to 20 spacings (a few hundred flowers deep).
  for (let ring = 1; ring <= 80; ring++) {
    const reach = ring * 0.25;
    const steps = 8 + ring * 2;
    for (let i = 0; i < steps; i++) {
      const turn = Math.ceil(i / 2) * (i % 2 ? 1 : -1) * ((Math.PI * 2) / steps);
      const candidate = {
        x: clamp(start.x + Math.cos(away + turn) * reach * scale, 0, 1),
        depth: clamp(start.depth + Math.sin(away + turn) * reach * GARDEN_SPACING.depth, GARDEN_DEPTH.min, GARDEN_DEPTH.max),
      };
      if (!crowded(candidate, flowers)) return candidate;
    }
  }
  return start;
}

export type FlowerChoice = keyof typeof FLOWER_CHOICES;
export type FlowerSlider = keyof typeof FLOWER_SLIDERS;
export type FlowerColor = (typeof FLOWER_COLORS)[number];
export type FlowerDesign = { v: 2 } & Record<FlowerChoice | FlowerSlider, number> & Record<FlowerColor, string>;
export type GardenFlower = { id: string; created_at: string; x: number; depth: number; drawing: FlowerDesign; name: string | null; message: string | null };
export type FlowerInput = { x: number; depth: number; drawing: FlowerDesign; name: string | null; message: string | null };
export const GARDEN_COLUMNS = "id,created_at,x,depth,drawing,name,message";

const CHOICES = Object.keys(FLOWER_CHOICES) as FlowerChoice[];
const SLIDERS = Object.keys(FLOWER_SLIDERS) as FlowerSlider[];
export const DEFAULT_FLOWER: FlowerDesign = {
  v: 2, shape: 0, inner: 0, center: 0, petalColor: "#ff5c8d", innerColor: "#fff8f5", centerColor: "#ffd84d", leafColor: "#6cc47a",
  petals: 6, petalLength: 5, petalWidth: 5, centerSize: 5, height: 5, lean: 0, curve: 0, leaves: 2, leafSize: 5, wobble: 4, ink: 5,
};

/** Hue in degrees, saturation and value from 0 to 1, as "#rrggbb". */
export function hsvToHex(hue: number, saturation: number, value: number) {
  const channel = (n: number) => {
    const k = (n + hue / 60) % 6;
    return Math.round((value - value * saturation * Math.max(0, Math.min(k, 4 - k, 1))) * 255).toString(16).padStart(2, "0");
  };
  return `#${channel(5)}${channel(3)}${channel(1)}`;
}

export function hexToHsv(hex: string) {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b), spread = max - Math.min(r, g, b);
  const hue = !spread ? 0 : max === r ? ((g - b) / spread + 6) % 6 : max === g ? (b - r) / spread + 2 : (r - g) / spread + 4;
  return { hue: hue * 60, saturation: max ? spread / max : 0, value: max };
}

export function randomFlower(random = Math.random): FlowerDesign {
  const between = (min: number, max: number) => min + Math.floor(random() * (max - min + 1));
  const range = (min: number, max: number) => min + random() * (max - min);
  const design = { v: 2 } as FlowerDesign;
  const hue = range(0, 360);
  design.petalColor = hsvToHex(hue, range(0.3, 0.85), range(0.85, 1));
  design.innerColor = hsvToHex((hue + range(-60, 60) + 360) % 360, range(0.05, 0.6), 1);
  // Middles sit across the wheel from the petals so they stand out.
  design.centerColor = hsvToHex((hue + range(120, 240)) % 360, range(0.4, 0.85), range(0.85, 1));
  design.leafColor = hsvToHex(range(85, 150), range(0.4, 0.7), range(0.55, 0.85));
  for (const part of CHOICES) design[part] = between(0, FLOWER_CHOICES[part].length - 1);
  for (const part of SLIDERS) design[part] = between(FLOWER_SLIDERS[part].min, FLOWER_SLIDERS[part].max);
  // Most random flowers stand fairly upright, with one ring of petals and a tidy line.
  design.lean = between(-5, 5);
  design.curve = between(-6, 6);
  design.wobble = between(2, 7);
  design.ink = between(3, 7);
  if (random() < 0.6) design.inner = 0;
  return design;
}

/** True only for a flower built from the preset parts, with nothing extra attached. */
export function validDesign(value: unknown): value is FlowerDesign {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const design = value as Record<string, unknown>;
  if (Object.keys(design).length !== CHOICES.length + SLIDERS.length + FLOWER_COLORS.length + 1 || design.v !== 2) return false;
  const whole = (part: string, min: number, max: number) => Number.isInteger(design[part]) && (design[part] as number) >= min && (design[part] as number) <= max;
  return CHOICES.every(part => whole(part, 0, FLOWER_CHOICES[part].length - 1))
    && SLIDERS.every(part => whole(part, FLOWER_SLIDERS[part].min, FLOWER_SLIDERS[part].max))
    && FLOWER_COLORS.every(part => typeof design[part] === "string" && /^#[0-9a-f]{6}$/.test(design[part] as string));
}

/** The petal length that widths and the middle are measured against (the length slider's middle). */
const PETAL_SIZE = 30 + 5 * 3.5;

/** Where each part sits on the grid, and how the pen behaves. */
function layout(design: FlowerDesign) {
  const root = FLOWER_ROOT;
  const length = 30 + design.petalLength * 3.5;
  // Petal width and the middle are sized from a fixed petal length, so the length slider
  // only stretches petals outward and the width slider alone makes them fatter.
  const kind = FLOWER_CHOICES.shape[design.shape];
  const fatness = 0.55 + design.petalWidth * 0.09;
  const [spread, narrowest, widest] = { round: [1.25, 0.34, 0.9], pointy: [1.3, 0.3, 0.7], heart: [1.35, 0.36, 0.95], daisy: [0.6, 0.2, 0.32], tulip: [0, 0, 0] }[kind];
  const around = (2 * Math.PI * PETAL_SIZE * 0.55) / design.petals;
  const petalWidth = Math.min(Math.max(around * spread, PETAL_SIZE * narrowest), PETAL_SIZE * widest) * fatness;
  const tulipWidth = PETAL_SIZE * 0.62 * Math.min(fatness, 1.25);
  const centerRadius = PETAL_SIZE * (0.24 + design.centerSize * 0.03);
  const head = { x: root.x + design.lean * 3.2, y: root.y - (64 + design.height * 8.6) };
  const bend = { x: root.x + design.curve * 4.5, y: head.y + (root.y - head.y) * 0.5 };
  const along = (t: number) => ({
    x: (1 - t) ** 2 * root.x + 2 * (1 - t) * t * bend.x + t * t * head.x,
    y: (1 - t) ** 2 * root.y + 2 * (1 - t) * t * bend.y + t * t * head.y,
  });
  // The bloom nods the way the top of the stem points.
  const tilt = Math.max(-0.8, Math.min(0.8, Math.atan2(head.x - bend.x, bend.y - head.y) * 0.7));
  const leafLength = 24 + design.leafSize * 2.4;
  const leaves = Array.from({ length: design.leaves }, (_, i) => {
    const t = design.leaves === 1 ? 0.42 : 0.22 + (i / (design.leaves - 1)) * 0.46;
    const side = i % 2 ? 1 : -1;
    return { ...along(t), side, angle: side > 0 ? -0.6 : Math.PI + 0.6 };
  });
  return {
    root, head, bend, length, petalWidth, tulipWidth, centerRadius, leaves, along, tilt, leafLength,
    tulip: kind === "tulip",
    outline: 2.8 + design.ink * 0.4,
    wobble: 0.3 + design.wobble * 0.22,
  };
}

/** The flower's painted area as fractions of the grid, outline and hand wobble included. */
export function designBounds(design: FlowerDesign) {
  const { root, head, length, petalWidth, tulipWidth, leaves, along, leafLength, tulip, outline, wobble } = layout(design);
  const slack = outline + wobble * 2 + 3;
  const reach = (tulip ? Math.max(length * 0.98, Math.hypot(tulipWidth, length * 0.9)) : Math.max(length * 1.16, Math.hypot(length * 1.06, petalWidth * 0.6))) + slack;
  let left = head.x - reach, right = head.x + reach, top = head.y - reach;
  const bottom = Math.min(FLOWER_GRID, Math.max(root.y + 4 + outline + wobble * 2, head.y + reach));
  for (let i = 0; i <= 20; i++) {
    const p = along(i / 20);
    left = Math.min(left, p.x - 4 - slack); right = Math.max(right, p.x + 4 + slack);
  }
  for (const leaf of leaves) {
    const tipX = leaf.x + Math.cos(leaf.angle) * leafLength * 1.15, tipY = leaf.y + Math.sin(leaf.angle) * leafLength * 1.15;
    left = Math.min(left, tipX - leafLength * 0.5 - slack); right = Math.max(right, tipX + leafLength * 0.5 + slack);
    top = Math.min(top, tipY - leafLength * 0.5 - slack);
  }
  const clamp = (n: number) => Math.min(1, Math.max(0, n / FLOWER_GRID));
  return { left: clamp(left), top: clamp(top), right: clamp(right), bottom: clamp(bottom) };
}

// Hand-drawn painting: every line wobbles, loops overshoot where they close, colour sits a
// little off the ink, and shadows are pencil hatching, like the rest of the sky.

type Point = { x: number; y: number };
type Pen = CanvasRenderingContext2D;
/** `shape` places the parts (steady between boil frames); `line` wobbles the ink (changes every frame). */
type Hand = { shape: () => number; line: () => number; outline: number; wobble: number };

function seeded(seed: number) {
  let a = (Math.floor(Math.abs(seed) * 2654435761) ^ 0x9e3779b9) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A smooth wiggle over t in [0, 1] that loops back on itself. */
function wiggle(random: () => number, amount: number) {
  const waves = [2, 3, 5].map(k => ({ k, phase: random() * Math.PI * 2, size: amount * (0.5 + random() * 0.5) / Math.sqrt(k) }));
  return (t: number) => waves.reduce((sum, wave) => sum + Math.sin(t * Math.PI * 2 * wave.k + wave.phase) * wave.size, 0);
}

function wobbled(points: Point[], hand: Hand, scale = 1) {
  const wx = wiggle(hand.line, hand.wobble * scale), wy = wiggle(hand.line, hand.wobble * scale);
  return points.map((point, i) => ({ x: point.x + wx(i / points.length), y: point.y + wy(i / points.length) }));
}

function quad(points: Point[], a: Point, b: Point, c: Point, steps = 12) {
  for (let i = 0; i < steps; i++) {
    const t = i / steps;
    points.push({ x: (1 - t) ** 2 * a.x + 2 * (1 - t) * t * b.x + t * t * c.x, y: (1 - t) ** 2 * a.y + 2 * (1 - t) * t * b.y + t * t * c.y });
  }
}

function cubic(points: Point[], a: Point, b: Point, c: Point, d: Point, steps = 14) {
  for (let i = 0; i < steps; i++) {
    const t = i / steps, s = 1 - t;
    points.push({ x: s ** 3 * a.x + 3 * s * s * t * b.x + 3 * s * t * t * c.x + t ** 3 * d.x, y: s ** 3 * a.y + 3 * s * s * t * b.y + 3 * s * t * t * c.y + t ** 3 * d.y });
  }
}

function line(points: Point[], a: Point, b: Point, steps = 6) {
  for (let i = 0; i < steps; i++) points.push({ x: a.x + (b.x - a.x) * (i / steps), y: a.y + (b.y - a.y) * (i / steps) });
}

function oval(cx: number, cy: number, rx: number, ry: number, steps = 36) {
  return Array.from({ length: steps }, (_, i) => ({ x: cx + Math.sin((i / steps) * Math.PI * 2) * rx, y: cy - Math.cos((i / steps) * Math.PI * 2) * ry }));
}

function place(points: Point[], at: Point, angle: number) {
  const cos = Math.cos(angle), sin = Math.sin(angle);
  return points.map(p => ({ x: at.x + p.x * cos - p.y * sin, y: at.y + p.x * sin + p.y * cos }));
}

function trace(context: Pen, points: Point[], from = 0, to = points.length) {
  context.beginPath();
  context.moveTo(points[from].x, points[from].y);
  for (let i = from + 1; i < to; i++) context.lineTo(points[i].x, points[i].y);
}

/** A pen line that's thicker in the middle and lifts off at the ends. */
function stroke(context: Pen, points: Point[], width: number, color = FLOWER_INK) {
  context.strokeStyle = color;
  const n = points.length;
  for (const [from, to, scale] of [[0, 1, 0.62], [0.1, 0.9, 0.84], [0.24, 0.76, 1]] as const) {
    const a = Math.floor(from * (n - 1)), b = Math.ceil(to * (n - 1)) + 1;
    if (b - a < 2) continue;
    context.lineWidth = width * scale;
    trace(context, points, a, b);
    context.stroke();
  }
}

/** Colour, then an ink loop drawn in one go that starts anywhere and runs a little past its start. */
function shape(context: Pen, hand: Hand, outline: Point[], color: string, width = hand.outline, shade?: () => void) {
  const fill = wobbled(outline, hand, 0.8);
  const dx = (hand.shape() - 0.5) * hand.wobble * 1.6, dy = (hand.shape() - 0.5) * hand.wobble * 1.6;
  context.beginPath();
  fill.forEach((p, i) => (i ? context.lineTo(p.x + dx, p.y + dy) : context.moveTo(p.x + dx, p.y + dy)));
  context.closePath();
  context.fillStyle = color;
  context.fill();
  if (shade) {
    context.save();
    context.clip();
    shade();
    context.restore();
  }
  const ink = wobbled(outline, hand);
  const n = ink.length, start = Math.floor(hand.line() * n), over = Math.ceil(n * (0.06 + hand.line() * 0.08));
  const drift = { x: (hand.line() - 0.5) * hand.wobble * 2.2, y: (hand.line() - 0.5) * hand.wobble * 2.2 };
  const loop = Array.from({ length: n + over + 1 }, (_, i) => {
    const p = ink[(start + i) % n], past = Math.max(0, i - n) / over;
    return { x: p.x + drift.x * past, y: p.y + drift.y * past };
  });
  stroke(context, loop, width);
}

/** Pencil shading: short parallel strokes at an angle, kept inside whatever is clipped. */
function hatch(context: Pen, hand: Hand, from: Point, to: Point, angle: number, length: number, gap = 4.2) {
  const steps = Math.max(1, Math.round(Math.hypot(to.x - from.x, to.y - from.y) / gap));
  context.strokeStyle = FLOWER_INK;
  context.globalAlpha = 0.32;
  context.lineWidth = 1.3;
  context.beginPath();
  for (let i = 0; i <= steps; i++) {
    const t = i / steps, x = from.x + (to.x - from.x) * t + (hand.line() - 0.5), y = from.y + (to.y - from.y) * t + (hand.line() - 0.5);
    const reach = length * (0.7 + hand.shape() * 0.5);
    context.moveTo(x - Math.cos(angle) * reach / 2, y - Math.sin(angle) * reach / 2);
    context.lineTo(x + Math.cos(angle) * reach / 2, y + Math.sin(angle) * reach / 2);
  }
  context.stroke();
  context.globalAlpha = 1;
}

function petalOutline(kind: string, length: number, width: number) {
  const w = width / 2, l = length, points: Point[] = [];
  if (kind === "pointy") {
    cubic(points, { x: 0, y: 0 }, { x: w * 1.5, y: -l * 0.3 }, { x: w * 0.8, y: -l * 0.85 }, { x: 0, y: -l });
    cubic(points, { x: 0, y: -l }, { x: -w * 0.8, y: -l * 0.85 }, { x: -w * 1.5, y: -l * 0.3 }, { x: 0, y: 0 });
    return points;
  }
  if (kind === "heart") {
    cubic(points, { x: 0, y: 0 }, { x: w * 1.4, y: -l * 0.25 }, { x: w * 1.35, y: -l }, { x: w * 0.5, y: -l * 0.98 });
    quad(points, { x: w * 0.5, y: -l * 0.98 }, { x: w * 0.1, y: -l * 0.97 }, { x: 0, y: -l * 0.8 }, 6);
    quad(points, { x: 0, y: -l * 0.8 }, { x: -w * 0.1, y: -l * 0.97 }, { x: -w * 0.5, y: -l * 0.98 }, 6);
    cubic(points, { x: -w * 0.5, y: -l * 0.98 }, { x: -w * 1.35, y: -l }, { x: -w * 1.4, y: -l * 0.25 }, { x: 0, y: 0 });
    return points;
  }
  return oval(0, -l * 0.55, w, l * 0.46, 32);
}

function ring(context: Pen, hand: Hand, kind: string, head: Point, tilt: number, count: number, length: number, width: number, color: string, offset: number) {
  const petals = Array.from({ length: count }, (_, i) => ({
    angle: tilt + offset + (i / count) * Math.PI * 2 + (hand.shape() - 0.5) * 0.14,
    length: length * (0.9 + hand.shape() * 0.16),
    width: width * (0.88 + hand.shape() * 0.22),
  }));
  // Every other petal is drawn last, so they overlap like a real bloom.
  for (const petal of [...petals.filter((_, i) => i % 2), ...petals.filter((_, i) => !(i % 2))]) {
    shape(context, hand, place(petalOutline(kind, petal.length, petal.width), head, petal.angle), color, hand.outline, () => {
      const base = place([{ x: petal.width * 0.25, y: -petal.length * 0.12 }, { x: petal.width * 0.25, y: -petal.length * 0.62 }], head, petal.angle);
      hatch(context, hand, base[0], base[1], petal.angle + Math.PI * 0.5 - 0.7, petal.width * 0.55);
    });
    if (kind === "daisy") continue;
    const vein = place([{ x: 0, y: -petal.length * 0.3 }, { x: (hand.shape() - 0.5) * 2, y: -petal.length * (0.55 + hand.shape() * 0.1) }], head, petal.angle);
    const points: Point[] = [];
    line(points, vein[0], vein[1], 5);
    points.push(vein[1]);
    context.globalAlpha = 0.55;
    stroke(context, wobbled(points, hand, 0.4), hand.outline * 0.4);
    context.globalAlpha = 1;
  }
}

function bloom(context: Pen, hand: Hand, design: FlowerDesign, head: Point, tilt: number, { length, petalWidth: width, tulipWidth, centerRadius }: ReturnType<typeof layout>) {
  const kind = FLOWER_CHOICES.shape[design.shape];
  const color = design.petalColor;
  if (kind === "tulip") {
    const w = tulipWidth, l = length, cup: Point[] = [];
    const at = (x: number, y: number) => ({ x: x * w, y: y * l });
    quad(cup, at(-1, -0.1), at(-1, 0.62), at(0, 0.62));
    quad(cup, at(0, 0.62), at(1, 0.62), at(1, -0.1));
    line(cup, at(1, -0.1), at(0.95, -0.8));
    line(cup, at(0.95, -0.8), at(0.36, -0.42), 5);
    line(cup, at(0.36, -0.42), at(0, -0.88), 5);
    line(cup, at(0, -0.88), at(-0.36, -0.42), 5);
    line(cup, at(-0.36, -0.42), at(-0.95, -0.8), 5);
    line(cup, at(-0.95, -0.8), at(-1, -0.1));
    const angle = tilt + (hand.shape() - 0.5) * 0.12;
    shape(context, hand, place(cup, head, angle), color, hand.outline, () => {
      const edge = place([at(0.45, -0.5), at(0.9, 0.55)], head, angle);
      hatch(context, hand, edge[0], edge[1], angle - 0.9, w * 0.7);
    });
    for (const side of [-1, 1]) {
      const fold: Point[] = [];
      quad(fold, at(side * 0.36, -0.42), at(side * 0.3, 0.3), at(0, 0.58), 10);
      stroke(context, wobbled(place(fold, head, angle), hand, 0.6), hand.outline * 0.6);
    }
    return;
  }
  const count = design.petals;
  const turn = hand.shape() * Math.PI * 2;
  ring(context, hand, kind, head, tilt, count, length, width, color, turn);
  if (design.inner) ring(context, hand, kind, head, tilt, count, length * 0.62, width * 0.8, design.innerColor, turn + Math.PI / count);
  middle(context, hand, design, head, centerRadius);
}

function middle(context: Pen, hand: Hand, design: FlowerDesign, head: Point, radius: number) {
  const style = FLOWER_CHOICES.center[design.center];
  const color = design.centerColor;
  shape(context, hand, oval(head.x, head.y, radius, radius * (0.94 + hand.shape() * 0.1)), color, hand.outline, () =>
    hatch(context, hand, { x: head.x + radius * 0.2, y: head.y + radius * 0.9 }, { x: head.x + radius * 0.95, y: head.y + radius * 0.1 }, -2.3, radius * 0.5, 3.4));
  const blob = (x: number, y: number, r: number, fill: string) => {
    context.beginPath();
    wobbled(oval(head.x + x, head.y + y, r, r * (0.85 + hand.shape() * 0.3), 12), hand, 0.25).forEach((p, i) => (i ? context.lineTo(p.x, p.y) : context.moveTo(p.x, p.y)));
    context.fillStyle = fill;
    context.fill();
  };
  if (style === "ring") {
    shape(context, hand, oval(head.x, head.y, radius * 0.48, radius * 0.46), design.petalColor, hand.outline * 0.7);
  } else if (style === "seeds") {
    context.strokeStyle = FLOWER_INK;
    context.lineWidth = 1.8;
    context.beginPath();
    for (let i = 1; i <= 12; i++) {
      const angle = i * 2.39996 + hand.shape() * 0.4, r = radius * 0.7 * Math.sqrt(i / 12), tick = radius * (0.06 + hand.shape() * 0.05), dir = hand.shape() * Math.PI;
      const x = head.x + Math.cos(angle) * r, y = head.y + Math.sin(angle) * r;
      context.moveTo(x - Math.cos(dir) * tick, y - Math.sin(dir) * tick);
      context.lineTo(x + Math.cos(dir) * tick, y + Math.sin(dir) * tick);
    }
    context.stroke();
  } else if (style === "smile") {
    for (const side of [-1, 1]) {
      blob(side * radius * 0.58, radius * 0.22, radius * 0.16, "rgb(255 92 141 / 0.55)");
      blob(side * radius * 0.33 + (hand.shape() - 0.5), -radius * 0.14, radius * (0.11 + hand.shape() * 0.03), FLOWER_INK);
    }
    const grin: Point[] = [];
    for (let i = 0; i <= 10; i++) {
      const angle = Math.PI * (0.2 + 0.6 * (i / 10));
      grin.push({ x: head.x + Math.cos(angle) * radius * 0.4, y: head.y + radius * 0.02 + Math.sin(angle) * radius * 0.38 });
    }
    stroke(context, wobbled(grin, hand, 0.3), hand.outline * 0.6);
  } else {
    const shine: Point[] = [];
    for (let i = 0; i <= 6; i++) {
      const angle = Math.PI * (1.08 + 0.32 * (i / 6));
      shine.push({ x: head.x + Math.cos(angle) * radius * 0.56, y: head.y + Math.sin(angle) * radius * 0.56 });
    }
    stroke(context, shine, hand.outline * 0.55, "rgb(255 255 255 / 0.8)");
  }
}

/**
 * Paints a flower into a square of `size` pixels in the sky's hand-drawn style. `seed` gives each
 * flower its own wobble; changing `boil` redraws the lines slightly differently, like the sky.
 */
export function paintFlower(context: CanvasRenderingContext2D, design: FlowerDesign, size: number, x = 0, y = 0, { seed = 1, boil = 0 } = {}) {
  const parts = layout(design);
  const { root, head, leaves, along, tilt, leafLength, outline, wobble } = parts;
  const hand: Hand = { shape: seeded(seed), line: seeded(seed * 7.13 + boil * 0.618 + 3), outline, wobble };
  const leafColor = design.leafColor;
  context.save();
  context.translate(x, y);
  context.scale(size / FLOWER_GRID, size / FLOWER_GRID);
  context.lineCap = "round";
  context.lineJoin = "round";
  // The stem is a tube: a wide ink line with the green laid down its middle, a touch off.
  const stem = wobbled(Array.from({ length: 22 }, (_, i) => along(i / 21)), hand, 0.8);
  stem[0] = root;
  stem.push(head);
  stroke(context, stem, 7 + outline * 2);
  context.save();
  context.translate(wobble * 0.4, 0);
  context.lineWidth = 7;
  context.strokeStyle = leafColor;
  trace(context, stem, 0, stem.length - 1);
  context.stroke();
  context.restore();
  for (const leaf of leaves) {
    const points: Point[] = [];
    const reach = leafLength * (0.88 + hand.shape() * 0.24), width = leafLength * 0.4 * (0.85 + hand.shape() * 0.3);
    quad(points, { x: 0, y: 0 }, { x: reach * 0.5, y: -width }, { x: reach, y: 0 }, 14);
    quad(points, { x: reach, y: 0 }, { x: reach * 0.5, y: width }, { x: 0, y: 0 }, 14);
    const angle = leaf.angle + (hand.shape() - 0.5) * 0.3;
    shape(context, hand, place(points, leaf, angle), leafColor, outline, () => {
      const edge = place([{ x: reach * 0.2, y: width * 0.4 }, { x: reach * 0.8, y: width * 0.25 }], leaf, angle);
      hatch(context, hand, edge[0], edge[1], angle + 1.1, width * 0.7, 3.8);
    });
    const rib: Point[] = [];
    const [from, to] = place([{ x: 4, y: 0 }, { x: reach * 0.72, y: (hand.shape() - 0.5) * 3 }], leaf, angle);
    line(rib, from, to, 6);
    stroke(context, wobbled(rib, hand, 0.3), outline * 0.45);
  }
  bloom(context, hand, design, head, tilt, parts);
  context.restore();
}

// Hidden and direction-flipping characters are removed; zero-width joiners stay so emoji survive.
const INVISIBLE = /[\u0000-\u001f\u007f-\u009f­؜᠎​‌‎‏‪-‮⁠-⁤⁦-⁩﻿\u{e0000}-\u{e007f}]/gu;

export function cleanGardenText(value: unknown) {
  if (typeof value !== "string") return "";
  // Line breaks and tabs become spaces before the remaining control characters are dropped.
  return value.normalize("NFKC").replace(/\s+/g, " ").replace(INVISIBLE, "").replace(/(\p{M}{2})\p{M}+/gu, "$1").replace(/\s+/g, " ").trim();
}

const matcher = new RegExpMatcher({ ...englishDataset.build(), ...englishRecommendedTransformers });
const LINK = /\b(?:https?:\/\/|www\.)|\b[a-z0-9-]{2,}\s?(?:\.|\(dot\)|\[dot\])\s?(?:com|net|org|io|gg|co|me|xyz|ru|ly|link|app|dev|tv|info|biz|site|online|store|shop|club|top|live|fun|tk|cc|us|uk|ca)\b/i;
const EMAIL = /[^\s@]+@[^\s@]+\.[a-z]{2,}/i;
const PHONE = /(?:\d[\s().+-]*){7,}/;

/** Why a name or message can't be planted, or null when it's fine. */
export function gardenTextProblem(text: string, label: "name" | "message") {
  const max = FLOWER_LIMITS[label];
  if ([...text].length > max) return `Keep your ${label} to ${max} characters.`;
  // Letters spelled out one by one ("b a d") are joined up before checking.
  const joined = text.replace(/(?:\b\p{L}[\s._*~-]+){2,}\p{L}\b/gu, match => match.replace(/[\s._*~-]+/g, ""));
  if (matcher.hasMatch(text) || matcher.hasMatch(joined)) return `Let's keep the garden kind. Try a different ${label}.`;
  if (LINK.test(text) || EMAIL.test(text)) return "Links and emails can't be planted.";
  if (PHONE.test(text)) return "Phone numbers can't be planted.";
  return null;
}

/** Checks everything a visitor sends; the server runs this again before planting. */
export function prepareFlower(input: unknown): { flower: FlowerInput } | { error: string } {
  if (!input || typeof input !== "object") return { error: "Build a flower first." };
  const { x, depth, drawing, name, message } = input as Record<string, unknown>;
  if (!validDesign(drawing)) return { error: "Build a flower first." };
  if (typeof x !== "number" || !(x >= 0 && x <= 1) || typeof depth !== "number" || !(depth >= GARDEN_DEPTH.min && depth <= GARDEN_DEPTH.max)) return { error: "Pick a spot on the hill." };
  const cleanName = cleanGardenText(name);
  const cleanMessage = cleanGardenText(message);
  const problem = (cleanName && gardenTextProblem(cleanName, "name")) || (cleanMessage && gardenTextProblem(cleanMessage, "message"));
  if (problem) return { error: problem };
  const design = { v: 2 } as FlowerDesign;
  for (const part of [...CHOICES, ...SLIDERS]) design[part] = drawing[part];
  for (const part of FLOWER_COLORS) design[part] = drawing[part];
  return { flower: { x, depth, drawing: design, name: cleanName || null, message: cleanMessage || null } };
}
