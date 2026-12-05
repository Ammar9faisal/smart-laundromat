import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import ts from "typescript";
// Transpile the shared pure helper without adding a test framework or bundler.
const source = readFileSync(new URL("../lib/laundry-ai.ts", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 } });
const { reservationLink, recommendedStart } = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString("base64")}`);

test("recommendation opens the existing reservation workflow with the exact local slot", () => {
  for (const duration of [15, 30, 45, 60, 90, 120, 180]) {
    const start = new Date(2027, 0, 12, 14, 30);
    const link = reservationLink({ machine: { id: 7 }, start_time: start.toISOString(), end_time: new Date(start.getTime() + duration * 60000).toISOString() });
    const url = new URL(link, "http://localhost");
    assert.equal(url.pathname, "/machines/7");
    assert.equal(url.searchParams.get("date"), "2027-01-12");
    assert.equal(url.searchParams.get("start"), "14:30");
    assert.equal(url.searchParams.get("duration"), String(duration));
  }
});

test("booking handoff cannot include an autonomous confirmation or payment", () => {
  const url = new URL(reservationLink({ machine: { id: 1 }, start_time: "2027-01-12T14:30:00Z", end_time: "2027-01-12T15:30:00Z" }), "http://localhost");
  assert.deepEqual([...url.searchParams.keys()], ["date", "slot", "start", "duration"]);
});


test("booking preserves the second DST occurrence and respects edited fields", () => {
  const prior = process.env.TZ;
  try {
    process.env.TZ = "America/Toronto";
    const slot = "2027-11-07T06:30:00.000Z";
    assert.equal(recommendedStart("2027-11-07", "01:30", slot).toISOString(), slot);
    assert.equal(recommendedStart("2027-11-07", "02:30", slot).getHours(), 2);
    assert.equal(recommendedStart("2027-11-07", "02:30", "invalid").getHours(), 2);
  } finally {
    if (prior === undefined) delete process.env.TZ; else process.env.TZ = prior;
  }
});
