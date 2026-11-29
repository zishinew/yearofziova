import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import ts from "typescript";

const code = ts.transpileModule(await readFile(new URL("../src/lib/producing-since.ts", import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const { producingFor, producingSpan, untilTomorrow } = await import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);
const on = (month, day, year = 2026, hour = 15, minute = 0, second = 0) => new Date(year, month - 1, day, hour, minute, second);

test("the about text shows whole years and months since august 12", () => {
  assert.equal(producingFor(on(11, 28)), "3 months");
  assert.equal(producingFor(on(9, 12, 2026, 0)), "1 month");
  assert.equal(producingFor(on(9, 11)), "30 days");
  assert.equal(producingFor(on(8, 12, 2027)), "1 year");
  assert.equal(producingFor(on(10, 20, 2028)), "2 years and 2 months");
  assert.equal(producingFor(on(8, 1)), "a little while");
});

test("hovering shows the full count down to the second", () => {
  assert.deepEqual(producingSpan(on(11, 28, 2026, 22, 47, 9)), { years: 0, months: 3, days: 16, hours: 22, minutes: 47, seconds: 9 });
  assert.deepEqual(producingSpan(on(3, 20, 2028, 0, 0, 1)), { years: 1, months: 7, days: 8, hours: 0, minutes: 0, seconds: 1 });
  assert.equal(producingSpan(on(8, 11, 2026, 23, 59, 59)), null);
});

test("the headline moves on at the visitor's midnight", () => {
  assert.equal(untilTomorrow(new Date(2026, 10, 28, 23, 59, 0)), 60_000);
});
