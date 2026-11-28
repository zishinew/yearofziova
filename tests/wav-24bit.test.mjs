import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import ts from "typescript";
const source = await readFile(new URL("../src/lib/wav-24bit.ts", import.meta.url), "utf8");
const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const { wavBytesTo24Bit, wavTo24Bit } = await import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);

function wav({ format = 3, bits = 32, channels = 2, samples, extensible = false, extra = [] }) {
  const width = bits / 8;
  const data = Buffer.alloc(samples.length * width);
  samples.forEach((value, i) => {
    if (format === 3 && bits === 32) data.writeFloatLE(value, i * width);
    else if (format === 3) data.writeDoubleLE(value, i * width);
    else if (bits === 32) data.writeInt32LE(value, i * width);
    else if (bits === 24) data.writeIntLE(value, i * width, 3);
    else data.writeInt16LE(value, i * width);
  });
  const fmt = Buffer.alloc(extensible ? 40 : 16);
  fmt.writeUInt16LE(extensible ? 0xfffe : format, 0); fmt.writeUInt16LE(channels, 2); fmt.writeUInt32LE(48000, 4);
  fmt.writeUInt32LE(48000 * channels * width, 8); fmt.writeUInt16LE(channels * width, 12); fmt.writeUInt16LE(bits, 14);
  if (extensible) { fmt.writeUInt16LE(22, 16); fmt.writeUInt16LE(bits, 18); fmt.writeUInt32LE(3, 20); fmt.writeUInt16LE(format, 24); Buffer.from("000000001000800000aa00389b71", "hex").copy(fmt, 26); }
  const chunk = (id, body) => Buffer.concat([Buffer.from(id), Buffer.from(Uint32Array.of(body.length).buffer), body, Buffer.alloc(body.length & 1)]);
  const body = Buffer.concat([chunk("fmt ", fmt), chunk("fact", Buffer.from(Uint32Array.of(samples.length / channels).buffer)), ...extra.map(([id, b]) => chunk(id, b)), chunk("data", data)]);
  return new Uint8Array(Buffer.concat([Buffer.from("RIFF"), Buffer.from(Uint32Array.of(body.length + 4).buffer), Buffer.from("WAVE"), body]));
}
function chunks(bytes) {
  const buffer = Buffer.from(bytes), found = {};
  assert.equal(buffer.toString("latin1", 0, 4), "RIFF"); assert.equal(buffer.readUInt32LE(4), buffer.length - 8);
  for (let at = 12; at + 8 <= buffer.length;) { const size = buffer.readUInt32LE(at + 4); found[buffer.toString("latin1", at, at + 4)] = buffer.subarray(at + 8, at + 8 + size); at += 8 + size + (size & 1); }
  return found;
}
const noDither = () => 0.5;

test("32-bit float WAVs become 24-bit PCM: full scale maps exactly, overs clip, NaN is silence, tags survive", () => {
  const tags = Buffer.from("INFOISFT\x05\x00\x00\x00ziova\x00", "latin1");
  const out = chunks(wavBytesTo24Bit(wav({ samples: [0, 0.5, -1, 1, 1.5, -2, NaN, -0.25], extra: [["LIST", tags]] }), noDither));
  assert.deepEqual([out["fmt "].readUInt16LE(0), out["fmt "].readUInt16LE(2), out["fmt "].readUInt32LE(4), out["fmt "].readUInt32LE(8), out["fmt "].readUInt16LE(12), out["fmt "].readUInt16LE(14)], [1, 2, 48000, 288000, 6, 24]);
  assert.equal(out.fact, undefined);
  assert.deepEqual(out.LIST, tags);
  assert.deepEqual(Array.from({ length: 8 }, (_, i) => out.data.readIntLE(i * 3, 3)), [0, 4194304, -8388608, 8388607, 8388607, -8388608, 0, -2097152]);
});

test("dither stays within one step, 64-bit float and 32-bit integer convert, and odd-length data is padded", () => {
  let seed = 1; const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const values = Array.from({ length: 999 }, (_, i) => Math.sin(i / 7) * 0.8);
  const out = chunks(wavBytesTo24Bit(wav({ channels: 1, samples: values }), random));
  assert.equal(out.data.length, 999 * 3);
  values.forEach((value, i) => assert.ok(Math.abs(out.data.readIntLE(i * 3, 3) - value * 8388608) <= 1.5));
  assert.deepEqual(chunks(wavBytesTo24Bit(wav({ bits: 64, samples: [0.5, -0.5] }), noDither)).data.readIntLE(3, 3), -4194304);
  assert.deepEqual(chunks(wavBytesTo24Bit(wav({ format: 1, samples: [2 ** 30, -(2 ** 31)] }), noDither)).data.readIntLE(0, 3), 2 ** 22);
});

test("extensible float WAVs keep their speaker layout and become extensible PCM", () => {
  const fmt = chunks(wavBytesTo24Bit(wav({ extensible: true, samples: [0.1, 0.2] }), noDither))["fmt "];
  assert.deepEqual([fmt.readUInt16LE(0), fmt.readUInt16LE(14), fmt.readUInt16LE(18), fmt.readUInt32LE(20), fmt.readUInt16LE(24)], [0xfffe, 24, 24, 3, 1]);
  assert.equal(fmt.subarray(24).toString("hex"), "0100000000001000800000aa00389b71");
});

test("16- and 24-bit WAVs and other files are uploaded untouched", async () => {
  assert.equal(wavBytesTo24Bit(wav({ format: 1, bits: 16, samples: [1, 2] })), null);
  assert.equal(wavBytesTo24Bit(wav({ format: 1, bits: 24, samples: [1, 2] })), null);
  assert.equal(wavBytesTo24Bit(new TextEncoder().encode("not a wav")), null);
  const pcm = new File([wav({ format: 1, bits: 24, samples: [1, 2] })], "beat.wav");
  const mp3 = new File(["x"], "beat.mp3");
  assert.equal(await wavTo24Bit(pcm, () => {}), pcm);
  assert.equal(await wavTo24Bit(mp3, () => {}), mp3);
  const float = await wavTo24Bit(new File([wav({ samples: [0.5, 0.5] })], "glacier 153bpm d min +50c @yearofziova.wav"), () => {});
  assert.equal(float.name, "glacier 153bpm d min +50c @yearofziova.wav");
  assert.equal(float.type, "audio/wav");
  assert.equal(chunks(new Uint8Array(await float.arrayBuffer()))["fmt "].readUInt16LE(14), 24);
});
