// Headless game check: runs game.js without a browser and makes sure
// levels can be finished. Usage: node tests/check.js [level ...]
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
  const snap = () => ({ L: structuredClone(L), mode });
  const load = (s) => { L = structuredClone(s.L); mode = s.mode; };
  const setAct = (a) => { for (const k in keys) keys[k] = false; if (a === 1) keys[" "] = true; if (a === 2) keys["arrowdown"] = true; };
  function solve(acts, stepN) {
    const stack = [{ s: snap(), i: 0 }];
    let it = 0;
    while (stack.length) {
      if (++it > 300000) return "gave up";
      const top = stack[stack.length - 1];
      if (top.i >= acts.length) { stack.pop(); continue; }
      load(top.s);
      const a = acts[top.i++];
      for (let f = 0; f < stepN; f++) { setAct(a); update(); if (mode !== "playing") break; }
      if (mode === "unwrap") return "ok";
      if (mode === "playing") stack.push({ s: snap(), i: 0 });
    }
    return "IMPOSSIBLE";
  }
  save = { target: makeTarget(), placed: {}, level: 1 };
  const list = levels.length ? levels : [1, 2, 4, 6, 9, 12, 16];
  let bad = 0;
  for (const n of list) {
    const res = [];
    for (let t = 0; t < 2; t++) { startLevel(n); const r = solve([0, 1, 2], 4); if (r !== "ok") bad++; res.push(r); }
    console.log("Level " + n + ": " + res.join(" | "));
  }
  console.log(bad ? bad + " problem(s) found" : "All checked levels can be finished.");
})();
`);
