import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import ts from "typescript";

const compile = source => ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const url = source => `data:text/javascript;base64,${Buffer.from(source).toString("base64")}`;
const trackUpload = url(compile(await readFile(new URL("../src/lib/track-upload.ts", import.meta.url), "utf8")));
const { metadataFromFilename, parseTrackText, splitDetune, notesWithDetune, parseDetuneInput, producersFromNotes, trackDownloadName, withDownloadName } = await import(trackUpload);
const planSource = (await readFile(new URL("../src/lib/bulk-upload-plan.ts", import.meta.url), "utf8")).replace('"@/lib/track-upload"', JSON.stringify(trackUpload));
const { planBulkUpload } = await import(url(compile(planSource)));
const workerSource = (await readFile(new URL("../src/lib/bulk-track-upload.ts", import.meta.url), "utf8"))
  .replace('"@/lib/track-upload"', JSON.stringify(trackUpload))
  .replace('import { uploadStorageFile } from "@/lib/storage-upload";', 'const uploadStorageFile = async (client,bucket,path,file,contentType) => { const {error} = await client.storage.from(bucket).upload(path,file,{contentType,upsert:false}); if(error) throw new Error(error.message); };')
  .replace('import { wavTo24Bit } from "@/lib/wav-24bit";', 'const wavTo24Bit = async file => /\\.wav$/i.test(file.name) ? { ...file, prepared: true } : file;')
  .replace('import { createBrowserSupabaseClient } from "@/lib/supabase/browser";', 'const createBrowserSupabaseClient = () => globalThis.bulkFixture.client;')
  .replace('import { saveTrack } from "@/app/admin/actions";', 'const saveTrack = (...args) => globalThis.bulkFixture.save(...args);')
  .replace('await import("@/lib/wav-to-mp3")', '({ wavToMp3: globalThis.bulkFixture.convert })');
const { bulkTrackError, uploadBulkTrack } = await import(url(compile(workerSource)));
const file = (name, path = name, size = 100) => ({ name, webkitRelativePath: path, size });

test("titles remove the producer handle and move detuning into notes while retaining filename BPM", () => {
  assert.deepEqual(metadataFromFilename("breathe_140bpm_@yearofziova_detuned_-50_cents.wav"), { title: "breathe", bpm: 140, notes: ["Detuned -50 cents"] });
  assert.deepEqual(parseTrackText("haze @YEAROFZIOVA detuned +20.5 cents"), { title: "haze", notes: ["Detuned +20.5 cents"] });
  assert.deepEqual(parseTrackText("haze detuned 20 cents detuned 20 cents"), { title: "haze", notes: ["Detuned 20 cents"] });
  const loop = planBulkUpload([file("haze_120bpm_detuned_30_cents.wav"), file("cover.jpg")], "loops")[0];
  assert.equal(loop.cover, null);
  assert.deepEqual(loop.notes, ["Detuned 30 cents"]);
});

test("detune is its own field: split from notes, typed with the same sign convention, and written back once", () => {
  assert.deepEqual(splitDetune(["+50 cents collab w @prodbyhenest", "dark"]), { detune: 50, notes: ["collab w @prodbyhenest", "dark"] });
  assert.deepEqual(splitDetune(["Detuned 50 cents"]), { detune: -50, notes: [] });
  assert.deepEqual(splitDetune(["costs 50 cents", "track 2"]), { detune: undefined, notes: ["costs 50 cents", "track 2"] });
  assert.equal(parseDetuneInput("50"), -50); assert.equal(parseDetuneInput("+50¢"), 50); assert.equal(parseDetuneInput("-20.5 cents"), -20.5);
  assert.equal(parseDetuneInput(""), undefined); assert.equal(parseDetuneInput("0"), undefined); assert.equal(parseDetuneInput("lots"), null);
  assert.deepEqual(notesWithDetune(["dark", "Detuned 50 cents"], ""), ["dark", "Detuned -50 cents"]);
  assert.deepEqual(notesWithDetune(["dark", "Detuned 50 cents"], "+25"), ["dark", "Detuned +25 cents"]);
  assert.equal(notesWithDetune(["dark"], "lots"), null);
});

test("download names list title, BPM, key, detune and producers, keeping @ and + intact", () => {
  assert.equal(producersFromNotes(["collab with @_sen0wya_", "email me@site.com"]), "@yearofziova + @_sen0wya_");
  assert.equal(producersFromNotes(["@YearOfZiova + @kid."]), "@yearofziova + @kid");
  assert.equal(trackDownloadName({ title: "never", bpm: 144, musical_key: "G minor", notes: ["+50 cents collab w @prodbyhenest"] }, "mp3"), "never 144bpm G minor detuned +50 cents @yearofziova + @prodbyhenest.mp3");
  assert.equal(trackDownloadName({ title: "a/b: c?", bpm: 140, musical_key: "", notes: [] }, "wav"), "a b c 140bpm @yearofziova.wav");
  const url = new URL(withDownloadName("https://x.test/sign/a.mp3?token=t", "x +50 cents @yearofziova + @kid.mp3"));
  assert.equal(url.searchParams.get("token"), "t");
  assert.equal(url.searchParams.get("download"), "x +50 cents @yearofziova + @kid.mp3");
});

test("folder planning imports WAV beats with parsed BPM, matching art and distinct nested paths", () => {
  const art = file("cover.jpg", "drop/a/cover.jpg");
  const exact = file("breathe_140bpm.png", "drop/b/breathe_140bpm.png");
  const entries = planBulkUpload([
    file("breathe_140bpm.wav", "drop/a/breathe_140bpm.wav"), art,
    file("breathe_140bpm.mp3", "drop/a/breathe_140bpm.mp3"),
    file("breathe_140bpm.wav", "drop/b/breathe_140bpm.wav"), exact,
    file("hidden.wav", "drop/.hidden/hidden.wav"), file("._bad.wav", "drop/._bad.wav"),
  ], "beats");
  assert.equal(entries.length, 2);
  assert.deepEqual(entries.map(entry => [entry.title, entry.bpm]), [["breathe", 140], ["breathe", 140]]);
  assert.equal(entries[0].cover, art);
  assert.equal(entries[1].cover, exact);
});

test("loop ZIPs consume their matching preview; missing previews and ambiguous covers stay unset", () => {
  const preview = file("kit_120bpm-preview.mp3");
  const entries = planBulkUpload([file("kit_120bpm.zip"), preview, file("other.zip"), file("loop_80bpm.wav"), file("a.png"), file("b.jpg")], "loops");
  assert.equal(entries.length, 3);
  assert.equal(entries.find(entry => entry.file.name.endsWith("120bpm.zip")).preview, preview);
  assert.equal(entries.find(entry => entry.file.name === "other.zip").preview, null);
  assert.ok(entries.every(entry => entry.cover === null));
});

test("bulk preflight rejects missing BPM, empty files and ZIPs without a preview", () => {
  const entry = { id: crypto.randomUUID(), file: file("beat.wav"), preview: null, cover: null, title: "beat", bpm: "140" };
  assert.equal(bulkTrackError(entry, "beats"), null);
  assert.match(bulkTrackError({ ...entry, bpm: "" }, "beats"), /BPM/);
  assert.equal(bulkTrackError({ ...entry, file: file("big.wav", "big.wav", 500 * 1024 * 1024), cover: file("big.png", "big.png", 10 * 1024 * 1024) }, "beats"), null);
  assert.match(bulkTrackError({ ...entry, file: file("empty.wav", "empty.wav", 0) }, "beats"), /non-empty/);
  assert.match(bulkTrackError({ ...entry, file: file("kit.zip") }, "loops"), /preview/);
});

function fixture(t, failSave = false) {
  const uploads = []; const removals = []; const saves = []; const starts = [];
  globalThis.bulkFixture = {
    client: { storage: { from: bucket => ({ upload: async (path, file, options) => { uploads.push({ bucket, path, file, options }); return { error: null }; }, remove: async paths => { removals.push({ bucket, paths }); return { error: null }; } }) } },
    convert: async (_file, _progress, ...args) => { starts.push(args); const mp3 = file("beat.mp3"); return { mp3, preview: mp3, duration: 137 }; },
    save: async (...args) => { saves.push(args); return failSave ? { error: "Save failed" } : {}; },
  };
  t.after(() => { delete globalThis.bulkFixture; });
  return { uploads, removals, saves, starts };
}

test("bulk WAV upload uses a full-length public preview and saves private lease files", async t => {
  const f = fixture(t);
  const id = crypto.randomUUID();
  await uploadBulkTrack({ id, file: file("beat.wav"), cover: file("cover.png"), preview: null, title: " beat ", bpm: "140" }, "beats", true, ["rage"], ["Detuned 50 cents"], () => {});
  assert.deepEqual(f.starts, [[true, -50]]);
  assert.equal(f.uploads.length, 4);
  assert.ok(f.uploads.every(upload => upload.path.startsWith(`${id}/`) && upload.options.upsert === false));
  assert.equal(f.uploads.find(upload => upload.bucket === "track-previews").file.name, "beat.mp3");
  assert.equal(f.uploads.find(upload => upload.bucket === "track-previews").file, f.uploads.find(upload => upload.bucket === "purchased-beats" && upload.file.name === "beat.mp3").file);
  assert.deepEqual(f.uploads.filter(upload => upload.bucket === "purchased-beats").map(upload => upload.file.name).sort(), ["beat.mp3", "beat.wav"]);
  assert.equal(f.uploads.find(upload => upload.file.name === "beat.wav").file.prepared, true, "the WAV is prepared (32-bit → 24-bit) before upload");
  const [track, download, , leases] = f.saves[0];
  assert.equal(track.preview_start_seconds, 0);
  assert.equal(track.title, "beat"); assert.equal(track.duration_seconds, 137);
  assert.deepEqual(track.tags, ["rage"]); assert.deepEqual(track.notes, ["Detuned -50 cents"]);
  assert.equal(download, undefined);
  assert.deepEqual(leases.map(lease => lease.lease), ["mp3", "wav"]);
  assert.deepEqual(f.removals, []);
});

test("a failed save cleans up that track's uploaded files and propagates the error for retry", async t => {
  const f = fixture(t, true);
  await assert.rejects(uploadBulkTrack({ id: crypto.randomUUID(), file: file("beat.wav"), cover: null, preview: null, title: "beat", bpm: "140" }, "beats", false, [], [], () => {}), /Save failed/);
  assert.equal(f.removals.length, f.uploads.length);
  assert.deepEqual(f.removals.flatMap(item => item.paths).sort(), f.uploads.map(item => item.path).sort());
});

test("loop ZIP upload saves a private archive and its separate public preview without beat leases", async t => {
  const f = fixture(t);
  const previous = globalThis.OfflineAudioContext;
  globalThis.OfflineAudioContext = class { async decodeAudioData() { return { duration: 30 }; } };
  t.after(() => { if (previous === undefined) delete globalThis.OfflineAudioContext; else globalThis.OfflineAudioContext = previous; });
  const preview = { ...file("kit-preview.mp3"), arrayBuffer: async () => new ArrayBuffer(12) };
  await uploadBulkTrack({ id: crypto.randomUUID(), file: file("kit.zip"), cover: null, preview, title: "kit", bpm: "120" }, "loops", false, [], [], () => {});
  assert.equal(f.uploads.find(upload => upload.file.name === "kit.zip").bucket, "purchased-beats");
  assert.equal(f.uploads.find(upload => upload.file.name === "kit-preview.mp3").bucket, "track-previews");
  const [track, path, name, leases] = f.saves[0];
  assert.equal(track.published, false); assert.equal(track.kind, "loops");
  assert.equal(name, "kit.zip"); assert.ok(path.endsWith(".zip"));
  assert.deepEqual(leases, []);
});
