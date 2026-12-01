// Shared test harness: load engine source into a sandbox and play a scripted 12-week season.
const vm = require("vm");

function loadEngine(source) {
  const ctx = vm.createContext({ console, Math, JSON, fetch: () => Promise.reject(), topojson: {} });
  ctx.window = ctx; ctx.globalThis = ctx;
  vm.runInContext(source + "\n;globalThis.__api={initGame,advanceWeek,advanceAll,rivalsFor,setSeed:(s)=>{seed=s;}};", ctx);
  return ctx.__api;
}

// A deliberately busy policy: price moves, promotion, every supplier and freight mode, rush runs,
// a capacity change and shipments in all three modes, so most cost lines are exercised.
function decisionsFor(week) {
  const sup = [[1, "rel", 20000], [3, "rail", 25000], [5, "cheap", 8000], [6, "rel", 12000], [2, "cheap", week % 3 ? 0 : 15000], [4, "rail", week % 2 ? 30000 : 0]];
  return {
    prices: { 1: { sp: 400 + week * 5, wo: 200 }, 2: { sp: 390, wo: 195 + week }, 3: { sp: 420, wo: 210 } },
    promo: { 1: 20000, 2: week > 6 ? 15000 : 0, 3: 5000 },
    orders: sup.map(([s, mode, qty]) => ({ sup: s, qty, mode })),
    reg: { sp: 900, wo: 1000 }, exp: { sp: week === 2 ? 100 : 0, wo: 0 }, rush: { sp: week % 2 ? 50 : 0, wo: 40 },
    ships: [0, 1, 2].map((dc, i) => ({ dc, mode: ["rel", "prem", "cheap"][(i + week) % 3], sp: 300, wo: 320 }))
      .concat([{}, {}, {}].map(() => ({ dc: 0, mode: "rel", sp: 0, wo: 0 }))),
    capChange: week === 3 ? 500 : 0,
  };
}
const SETUP = { plantSp: 0, plantWo: 0, list: [
  { market: 1, cap: 1500, sp: 700, wo: 700 }, { market: 2, cap: 2000, sp: 700, wo: 700 }, { market: 3, cap: 1500, sp: 600, wo: 600 }] };

function playSeason(api, { seed = 42, weeks = 12, from = null } = {}) {
  let g = from || api.initGame(JSON.parse(JSON.stringify(SETUP)));
  if (!from) { api.setSeed(seed); g.seed = seed; }
  while (g.phase !== "end" && weeks-- > 0) g = api.advanceWeek(g, decisionsFor(g.week));
  return g;
}
module.exports = { loadEngine, playSeason, decisionsFor, SETUP };
