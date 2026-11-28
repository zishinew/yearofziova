import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import ts from "typescript";

const load = async (file, replace = {}) => {
  let code = ts.transpileModule(await readFile(new URL(`../src/lib/${file}`, import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
  for (const [from, to] of Object.entries(replace)) code = code.replaceAll(JSON.stringify(from), JSON.stringify(to));
  const url = `data:text/javascript;base64,${Buffer.from(code).toString("base64")}`;
  return { url, module: await import(url) };
};
const gardenLib = await load("garden.ts", { obscenity: import.meta.resolve("obscenity") });
const { validDesign, randomFlower, DEFAULT_FLOWER, FLOWER_CHOICES, FLOWER_SLIDERS, hsvToHex, hexToHsv, paintFlower, cleanGardenText, gardenTextProblem, prepareFlower, designBounds, crowded, freeSpot, gardenHill, GARDEN_DEPTH } = gardenLib.module;
const { plantCheckedFlower, PLANTING_PACE } = (await load("garden-plant.ts", { "@/lib/garden": gardenLib.url })).module;

const drawing = { ...DEFAULT_FLOWER };

test("only flowers built from the preset parts can be planted", () => {
  assert.ok(validDesign(drawing));
  let seed = 7;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  for (let i = 0; i < 300; i++) assert.ok(validDesign(randomFlower(random)));
  assert.ok(validDesign(randomFlower(() => 0.999999)) && validDesign(randomFlower(() => 0)));
  for (const bad of [
    null, "flower", [], { ...drawing, v: 1 }, { v: 1, strokes: [{ c: 1, w: 0, p: [10, 10] }] }, { ...drawing, extra: true },
    { ...drawing, petals: 2 }, { ...drawing, petals: 15 }, { ...drawing, petals: 6.5 }, { ...drawing, petals: "6" },
    { ...drawing, lean: -11 }, { ...drawing, curve: 11 }, { ...drawing, ink: null },
    { ...drawing, shape: FLOWER_CHOICES.shape.length }, { ...drawing, inner: 2 }, { ...drawing, center: 1.5 },
    { ...drawing, petalColor: "red" }, { ...drawing, leafColor: "#FFFFFF" }, { ...drawing, centerColor: "#fff" }, { ...drawing, innerColor: "url(#x)" }, { ...drawing, petalColor: 3 },
    Object.fromEntries(Object.entries(drawing).filter(([key]) => key !== "lean")),
  ]) assert.equal(validDesign(bad), false, JSON.stringify(bad));
});

test("the colour wheel round-trips colours", () => {
  for (const hex of ["#ff5c8d", "#000000", "#ffffff", "#6cc47a", "#12ab9c", "#8000ff"]) {
    const { hue, saturation, value } = hexToHsv(hex);
    assert.equal(hsvToHex(hue, saturation, value), hex);
  }
  assert.equal(hsvToHex(0, 1, 1), "#ff0000");
  assert.equal(hsvToHex(120, 1, 1), "#00ff00");
  assert.equal(hsvToHex(240, 0.5, 0.5), "#404080");
});

// A pretend canvas that records where ink and paint land, ignoring hatching clipped inside shapes.
function measuringCanvas() {
  const box = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
  let state = { x: 0, y: 0, scale: 1, clipped: false };
  const stack = [];
  let path = [];
  const mark = (pad) => {
    if (state.clipped) return;
    for (const [x, y] of path) {
      box.left = Math.min(box.left, x - pad); box.right = Math.max(box.right, x + pad);
      box.top = Math.min(box.top, y - pad); box.bottom = Math.max(box.bottom, y + pad);
    }
  };
  const context = {
    lineWidth: 1, globalAlpha: 1, strokeStyle: "", fillStyle: "", lineCap: "", lineJoin: "",
    save() { stack.push({ ...state, lineWidth: this.lineWidth }); },
    restore() { const saved = stack.pop(); this.lineWidth = saved.lineWidth; state = saved; },
    translate(x, y) { state = { ...state, x: state.x + x * state.scale, y: state.y + y * state.scale }; },
    scale(s) { state = { ...state, scale: state.scale * s }; },
    beginPath() { path = []; },
    moveTo(x, y) { path.push([state.x + x * state.scale, state.y + y * state.scale]); },
    lineTo(x, y) { path.push([state.x + x * state.scale, state.y + y * state.scale]); },
    closePath() {},
    fill() { mark(0); },
    stroke() { mark(this.lineWidth * state.scale / 2); },
    clip() { state = { ...state, clipped: true }; },
  };
  return { context, box };
}

test("every flower, even at the sliders' extremes, stays inside its tile and its hover box", () => {
  const extremes = Object.fromEntries(Object.entries(FLOWER_SLIDERS).map(([part, { min, max }]) => [part, [min, max]]));
  let checked = 0;
  for (let shape = 0; shape < FLOWER_CHOICES.shape.length; shape++) for (const inner of [0, 1]) for (const center of [0, 3]) for (let mask = 0; mask < 256; mask += 1) {
    const design = { ...drawing, shape, inner, center };
    ["petalLength", "petalWidth", "height", "lean", "curve", "leaves", "leafSize", "wobble"].forEach((part, bit) => { design[part] = extremes[part][(mask >> bit) & 1]; });
    design.ink = extremes.ink[mask & 1];
    design.petals = extremes.petals[(mask >> 3) & 1];
    for (const seed of [0.1, 0.77]) {
      const { context, box } = measuringCanvas();
      paintFlower(context, design, 256, 0, 0, { seed, boil: mask % 4 });
      const bounds = designBounds(design);
      const label = JSON.stringify({ design, box, bounds });
      assert.ok(box.left >= 0 && box.top >= 0 && box.right <= 256 && box.bottom <= 256 + 8, label);
      assert.ok(box.left >= bounds.left * 256 - 0.5 && box.right <= bounds.right * 256 + 0.5 && box.top >= bounds.top * 256 - 0.5, label);
      checked++;
    }
  }
  assert.ok(checked > 4000);
});

test("names and messages are cleaned of hidden characters but keep emoji", () => {
  assert.equal(cleanGardenText("  hi​‮  there\n\nfriend "), "hi there friend");
  assert.equal(cleanGardenText("ｚｉｏｖａ"), "ziova");
  assert.equal(cleanGardenText("👩‍🎤 rocks"), "👩‍🎤 rocks");
  assert.equal(cleanGardenText(42), "");
});

test("the content filter stops slurs, swears, links, emails and phone numbers but not innocent words", () => {
  for (const ok of ["ziova fan", "Scunthorpe", "peacock", "classic grass", "assassin", "hell yeah", "i love u", "from a b c"]) assert.equal(gardenTextProblem(ok, "message"), null, ok);
  for (const bad of ["fuck this", "f u c k this", "f.u.c.k", "sh1t", "b1tch", "fuuuck you"]) assert.match(gardenTextProblem(bad, "message"), /keep the garden kind/, bad);
  assert.match(gardenTextProblem("sh1t", "name"), /different name/);
  for (const link of ["visit ziova.com", "go to www.example", "https://x.y", "my site example (dot) net", "hi@there.co"]) assert.equal(gardenTextProblem(link, "message"), "Links and emails can't be planted.", link);
  for (const phone of ["call 555 123 4567", "+1 (555) 123-4567"]) assert.equal(gardenTextProblem(phone, "message"), "Phone numbers can't be planted.", phone);
  assert.equal(gardenTextProblem("x".repeat(24), "name"), null);
  assert.match(gardenTextProblem("x".repeat(25), "name"), /24 characters/);
  assert.match(gardenTextProblem("x".repeat(121), "message"), /120 characters/);
});

test("prepareFlower checks everything a visitor sends", () => {
  assert.deepEqual(prepareFlower({ x: 0.4, depth: 1, drawing, name: "  ", message: "​" }), { flower: { x: 0.4, depth: 1, drawing, name: null, message: null } });
  assert.deepEqual(prepareFlower({ x: 0, depth: 0, drawing, name: " ziova ", message: "hello  garden" }).flower, { x: 0, depth: 0, drawing, name: "ziova", message: "hello garden" });
  assert.deepEqual(prepareFlower(null), { error: "Build a flower first." });
  assert.deepEqual(prepareFlower({ x: 0.5, depth: 0.5, drawing: { v: 1, strokes: [{ c: 1, w: 0, p: [10, 10] }] } }), { error: "Build a flower first." });
  assert.deepEqual(prepareFlower({ x: 0.5, depth: 0.5, drawing: { ...drawing, href: "x" } }), { error: "Build a flower first." });
  assert.equal(prepareFlower({ x: 0.5, depth: -1.5, drawing }).flower.depth, -1.5, "the back hills take flowers too");
  for (const [x, depth] of [[1.1, 0.5], [0.5, -2.1], [0.5, 1.1], [NaN, 0.5], ["0.5", 0.5]]) assert.deepEqual(prepareFlower({ x, depth, drawing }), { error: "Pick a spot on the hill." });
  assert.match(prepareFlower({ x: 0.5, depth: 0.5, drawing, name: "ｆｕｃｋ" }).error, /different name/);
  assert.match(prepareFlower({ x: 0.5, depth: 0.5, drawing, message: "f​u​c​k" }).error, /different message/);
});

test("flowers keep a little room but can grow close enough to make a field", () => {
  assert.deepEqual([-2, -1.5, -1, -0.2, 0, 1].map(depth => gardenHill(depth).hill), [0, 0, 1, 1, 2, 2]);
  const field = [];
  // Drop 150 flowers into a small patch, all aimed at the same few spots.
  for (let i = 0; i < 150; i++) {
    const spot = freeSpot({ x: 0.5 + (i % 3) * 0.005, depth: 0.4 }, field);
    assert.equal(crowded(spot, field), false);
    assert.ok(spot.x >= 0.02 && spot.x <= 0.98 && spot.depth >= GARDEN_DEPTH.min && spot.depth <= GARDEN_DEPTH.max);
    field.push(spot);
  }
  // They pack in tightly around where they were aimed rather than scattering.
  const spread = Math.max(...field.map(spot => Math.abs(spot.x - 0.5)));
  assert.ok(spread < 0.15, `spread ${spread}`);
  assert.ok(crowded({ x: 0.5, depth: 0.4 }, [{ x: 0.5, depth: 0.4 }]));
  assert.ok(!crowded({ x: 0.53, depth: 0.4 }, [{ x: 0.5, depth: 0.4 }]));
  // A free spot is left where it is.
  assert.deepEqual(freeSpot({ x: 0.3, depth: -1.4 }, [{ x: 0.5, depth: 0.4 }]), { x: 0.3, depth: -1.4 });
});

// A stand-in for the Supabase query builder, covering only what planting uses.
function fakeGarden(rows, { broken = false } = {}) {
  const inserted = [];
  const client = {
    inserted,
    from(table) {
      assert.equal(table, "garden_flowers");
      const query = { filters: [], limit: Infinity };
      const builder = {
        select(columns, options = {}) { if (!query.insert) Object.assign(query, { columns, count: options.count }); else query.returning = columns; return builder; },
        eq(column, value) { query.filters.push(row => row[column] === value); return builder; },
        gte(column, value) { query.filters.push(row => row[column] >= value); return builder; },
        order() { return builder; },
        limit(n) { query.limit = n; return builder; },
        insert(row) { query.insert = row; return builder; },
        async single() {
          const row = { id: `flower-${inserted.length}`, created_at: new Date().toISOString(), ...query.insert };
          inserted.push(row);
          return { data: Object.fromEntries(query.returning.split(",").map(key => [key, row[key]])), error: null };
        },
        then(resolve) {
          if (broken) return resolve({ data: null, count: null, error: { code: "42P01" } });
          const found = rows.filter(row => query.filters.every(match => match(row))).sort((a, b) => b.created_at.localeCompare(a.created_at));
          resolve(query.count ? { data: null, count: found.length, error: null } : { data: found.slice(0, query.limit), error: null });
        },
      };
      return builder;
    },
  };
  return client;
}

test("planting is paced per planter and across the whole garden", async () => {
  const now = Date.parse("2026-11-28T12:00:00Z");
  const ago = (minutes, planter = "me") => ({ planter_hash: planter, created_at: new Date(now - minutes * 60_000).toISOString() });
  const flower = { x: 0.5, depth: 0.5, drawing, name: "ziova", message: null };

  const client = fakeGarden([ago(61), ago(90), ago(30, "someone else"), ago(60 * 25)]);
  const planted = await plantCheckedFlower(client, "me", flower, now);
  assert.equal(planted.error, undefined);
  assert.deepEqual(Object.keys(planted.flower).sort(), ["created_at", "depth", "drawing", "id", "message", "name", "x"]);
  assert.equal(client.inserted[0].planter_hash, "me");

  const hourly = fakeGarden(Array.from({ length: PLANTING_PACE.perHour }, (_, i) => ago(i * 10)));
  assert.match((await plantCheckedFlower(hourly, "me", flower, now)).error, /in an hour/);
  assert.equal(hourly.inserted.length, 0);

  const daily = fakeGarden(Array.from({ length: PLANTING_PACE.perDay }, (_, i) => ago(70 + i * 60)));
  assert.match((await plantCheckedFlower(daily, "me", flower, now)).error, /tomorrow/);

  const busy = fakeGarden(Array.from({ length: PLANTING_PACE.gardenPerMinute }, (_, i) => ago(0.5, `planter ${i}`)));
  assert.match((await plantCheckedFlower(busy, "me", flower, now)).error, /busy/);

  const taken = fakeGarden([{ ...ago(60 * 30, "someone else"), x: 0.501, depth: 0.5 }]);
  assert.match((await plantCheckedFlower(taken, "me", flower, now)).error, /little to the side/);
  assert.equal(taken.inserted.length, 0);

  assert.equal((await plantCheckedFlower(fakeGarden([], { broken: true }), "me", flower, now)).error, "The garden is resting. Please try again soon.");
});

test("visitors can see the garden but never who planted what, and only the server can plant", async () => {
  const db = await PGlite.create();
  try {
    await db.exec("create role anon; create role authenticated; create role service_role bypassrls;");
    for (const migration of ["20261128210000_garden_flowers.sql", "20261128230000_garden_back_hills.sql"]) await db.exec(await readFile(new URL(`../supabase/migrations/${migration}`, import.meta.url), "utf8"));
    const plant = "insert into public.garden_flowers (x, depth, drawing, name, message, planter_hash) values ($1, $2, $3, $4, $5, 'hash')";
    await db.exec("set role service_role");
    await db.query(plant, [0.5, 0.2, drawing, "ziova", "hi"]);
    await db.query(plant, [0.1, 0.9, drawing, null, null]);
    await db.query(plant, [0.7, -1.6, drawing, null, null]);
    for (const bad of [[1.5, 0.2, drawing, null, null], [0.5, -2.5, drawing, null, null], [0.5, 1.2, drawing, null, null], [0.5, 0.2, drawing, "x".repeat(25), null], [0.5, 0.2, drawing, "", null], [0.5, 0.2, [1, 2], null, null]]) {
      await assert.rejects(db.query(plant, bad));
    }
    for (const role of ["anon", "authenticated"]) {
      await db.exec(`reset role; set role ${role}`);
      const { rows } = await db.query("select x, depth, drawing, name, message from public.garden_flowers order by x");
      assert.deepEqual(rows.map(row => [row.name, row.message]), [[null, null], ["ziova", "hi"], [null, null]]);
      await assert.rejects(db.query("select planter_hash from public.garden_flowers"), /permission denied/);
      await assert.rejects(db.query("select * from public.garden_flowers"), /permission denied/);
      await assert.rejects(db.query(plant, [0.5, 0.5, drawing, null, null]), /permission denied/);
      await assert.rejects(db.query("update public.garden_flowers set name = 'x'"), /permission denied/);
      await assert.rejects(db.query("delete from public.garden_flowers"), /permission denied/);
    }
  } finally {
    await db.close();
  }
});
