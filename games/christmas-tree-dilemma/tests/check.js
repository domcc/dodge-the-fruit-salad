// Headless game check: runs game.js without a browser and makes sure each level's
// ground part and flight (including grabbing the present) can be finished.
// Usage: node tests/check.js [level ...]
const fs = require("fs");
const path = require("path");
const fn = () => {};
const grad = { addColorStop: fn };
const ctx = new Proxy({}, { get: (t, k) => (k in t ? t[k] : k.startsWith("create") ? () => grad : fn), set: (t, k, v) => ((t[k] = v), true) });
const el = () => ({ classList: { add: fn, remove: fn, toggle: fn }, addEventListener: fn, textContent: "", style: {}, getContext: () => ctx, width: 800, height: 450, getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 450 }) });
global.document = { getElementById: el };
global.window = { addEventListener: fn };
global.localStorage = { getItem: () => null, setItem: fn };
global.requestAnimationFrame = fn;
const levels = process.argv.slice(2).map(Number);
const src = fs.readFileSync(path.join(__dirname, "..", "game.js"), "utf8");
eval(src + `
;(function () {
  stopDemo(); // switch off the title-screen preview
  const snap = () => ({ L: structuredClone(L), mode, save: structuredClone(save) });
  const load = (s) => { L = structuredClone(s.L); mode = s.mode; save = structuredClone(s.save); };
  const setAct = (a) => { for (const k in keys) keys[k] = false; if (a === 1) keys[" "] = true; if (a === 2) keys["arrowdown"] = true; };
  function solve(from, to, acts, stepN) {
    const stack = [{ s: snap(), i: 0 }];
    let it = 0;
    while (stack.length) {
      if (++it > 300000) return "gave up";
      const top = stack[stack.length - 1];
      if (top.i >= acts.length) { stack.pop(); continue; }
      load(top.s);
      // in the sleigh, try steering towards the present first
      let order = acts;
      if (from === "flying" && L.sleigh) {
        const target = !L.present.got ? L.present.y : 200;
        order = L.sleigh.y > target ? [1, 0] : [0, 1];
      }
      const a = order[top.i++];
      for (let f = 0; f < stepN; f++) { setAct(a); update(); if (mode !== from) break; }
      if (mode === to) return "ok";
      if (mode === from) stack.push({ s: snap(), i: 0 });
    }
    return "IMPOSSIBLE";
  }
  const list = levels.length ? levels : [1, 2, 5, 10, 20, 40, 60, 80];
  let bad = 0;
  for (const n of list) {
    const res = [];
    for (let t = 0; t < 2; t++) {
      save = { target: makeTarget(), placed: {}, level: n, hearts: 0, stars: 0, waters: 0 };
      startLevel(n);
      const g = solve("playing", "takeoff", [0, 1, 2], 4);
      let f = "-";
      if (g === "ok") { for (let i = 0; i < 100 && mode === "takeoff"; i++) update(); f = solve("flying", "unwrap", [0, 1], 3); }
      if (g !== "ok" || f !== "ok") bad++;
      res.push("ground " + g + ", flight " + f);
    }
    console.log("Level " + n + ": " + res.join(" | "));
  }
  console.log(bad ? bad + " problem(s) found" : "All checked levels can be finished.");
})();
`);
