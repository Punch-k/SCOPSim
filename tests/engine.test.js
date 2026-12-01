// Run: node tests/engine.test.js   (no dependencies)
const fs = require("fs"), path = require("path"), assert = require("assert");
const { loadEngine, playSeason } = require("./season.js");
const read = (f) => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
const src = () => read("play/scenarios/automotive.js") + "\n" + read("play/engine.js");
const pick = (g) => JSON.parse(JSON.stringify({ ytd: g.ytd, history: g.history, ai: g.ai, seed: g.seed }));
let pass = 0;
const test = (name, fn) => { fn(); pass++; console.log("ok -", name); };

test("matches the recorded golden season (seed 42)", () => {
  const golden = JSON.parse(read("tests/golden-automotive-seed42.json"));
  assert.deepStrictEqual(pick(playSeason(loadEngine(src()))), golden);
});
test("same seed gives the same season", () => {
  assert.deepStrictEqual(pick(playSeason(loadEngine(src()), { seed: 7 })), pick(playSeason(loadEngine(src()), { seed: 7 })));
});
test("a different seed changes the random draws", () => {
  assert.notDeepStrictEqual(pick(playSeason(loadEngine(src()), { seed: 7 })).history, pick(playSeason(loadEngine(src()), { seed: 42 })).history);
});
test("save and reload mid-season replays identically", () => {
  const straight = pick(playSeason(loadEngine(src())));
  const half = JSON.parse(JSON.stringify(playSeason(loadEngine(src()), { weeks: 6 })));   // what Firestore stores
  const resumed = pick(playSeason(loadEngine(src()), { from: half }));                     // a fresh page load
  assert.deepStrictEqual(resumed, straight);
});
test("season ends after 12 weeks with full history", () => {
  const g = playSeason(loadEngine(src()));
  assert.strictEqual(g.phase, "end"); assert.strictEqual(g.history.length, 12);
  g.history.forEach(h => ["util", "lost", "inv", "variance", "share"].forEach(k => assert.ok(k in h, k)));
});
test("new game records its scenario and stream", () => {
  const g = loadEngine(src()).initGame({ plantSp: 0, plantWo: 0, list: [] });
  assert.strictEqual(g.scenario, "automotive"); assert.strictEqual(g.stream, "ops");
});

// ---------- Shared games (up to five players) ----------
const { decisionsFor, SETUP } = require("./season.js");
function playShared(api, n, tweak = () => {}) {
  let gs = Array.from({ length: n }, () => { const g = api.initGame(JSON.parse(JSON.stringify(SETUP))); g.ai = api.rivalsFor(n); g.seed = 99; return g; });
  while (gs[0].phase !== "end") gs = api.advanceAll(gs, gs.map((g, k) => { const d = decisionsFor(g.week); tweak(d, k); return d; }));
  return gs;
}
test("3-player shared game runs 12 weeks with one computer rival", () => {
  const gs = playShared(loadEngine(src()), 3);
  assert.strictEqual(gs.length, 3); gs.forEach(g => { assert.strictEqual(g.phase, "end"); assert.strictEqual(g.history.length, 12); assert.strictEqual(g.ai.length, 1); });
});
test("5-player shared game has no computer rivals and shares never exceed the market", () => {
  const gs = playShared(loadEngine(src()), 5);
  gs.forEach(g => assert.strictEqual(g.ai.length, 0));
  for (let w = 0; w < 12; w++) { const tot = gs.reduce((a, g) => a + g.history[w].share, 0); assert.ok(tot <= 1.0001, `week ${w + 1} total share ${tot}`); }
});
test("every player sees the same market size each week", () => {
  const gs = playShared(loadEngine(src()), 4);
  for (let w = 0; w < 12; w++) assert.ok(gs.every(g => g.history[w].industry === gs[0].history[w].industry));
});
test("in a shared game, the firm that prices lower wins more share", () => {
  const gs = playShared(loadEngine(src()), 2, (d, k) => { if (k === 0) [1, 2, 3].forEach(r => { d.prices[r].sp = 340; d.prices[r].wo = 175; }); });
  const share = (g) => g.history.reduce((a, h) => a + h.share, 0);
  assert.ok(share(gs[0]) > share(gs[1]), `${share(gs[0])} vs ${share(gs[1])}`);
});
console.log(`\n${pass} passed`);
