const test = require("node:test");
const assert = require("node:assert/strict");
const { createMonitor } = require("../src/monitor");
const { probe } = require("../src/probe");
const { onlinePng, offlinePng } = require("../src/icons");

function make(results, failsToDrop = 2) {
  const events = [];
  let i = 0;
  const m = createMonitor({ probe: async () => results[Math.min(i++, results.length - 1)], intervalMs: 1, failsToDrop, onChange: (o) => events.push(o) });
  return { m, events };
}

test("un solo fallo no declara sin internet", async () => {
  const { m, events } = make([false, true]);
  await m.tick(); await m.tick();
  assert.deepEqual(events, []);
  assert.equal(m.isOnline(), true);
});

test("dos fallos seguidos avisan una sola vez y el éxito avisa el regreso", async () => {
  const { m, events } = make([false, false, false, true, true]);
  for (let k = 0; k < 5; k++) await m.tick();
  assert.deepEqual(events, [false, true]);
});

test("probe: true si el servidor responde, false si falla o excede el tiempo", async () => {
  assert.equal(await probe("http://x", 50, async () => ({ status: 204 })), true);
  assert.equal(await probe("http://x", 50, async () => ({ status: 503 })), false);
  assert.equal(await probe("http://x", 50, async () => { throw new Error("red"); }), false);
  assert.equal(await probe("http://x", 20, (_u, { signal }) => new Promise((_r, rej) => signal.addEventListener("abort", () => rej(new Error("abort"))))), false);
});

test("los íconos son PNG válidos", () => {
  for (const b of [onlinePng(), offlinePng()]) assert.equal(b.subarray(1, 4).toString(), "PNG");
});
