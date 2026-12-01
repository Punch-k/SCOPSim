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
console.log(`\n${pass} passed`);
