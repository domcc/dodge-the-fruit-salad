// Christmas Tree Dilemma
// Drag the Christmas tree home on your sled. At the end of each level you find a
// decoration: put it in the right spot so the tree ends up looking like the goal picture.

// ================= SETTINGS (fun to tweak!) =================
const SETTINGS = {
  maxEnergy: 100,
  jumpPower: 14.5,
  gravity: 0.8,
  sprintBoost: 1.4,     // speed while holding →
  stumbleSlow: 0.45,
  stumbleFrames: 35,
  hurtFrames: 70,
  snowmanDamage: 40,
  presentsDamage: 30,
  snowballDamage: 25,
  iceDamage: 10,        // slipping on ice
  cocoaEnergy: 20,      // hot chocolate
};

// The decorations. Each new game picks a different design for the goal tree.
const DECOR_TYPES = ["red", "blue", "gold", "purple", "cane", "bell", "ginger", "snowflake"];
const DECOR_NAMES = {
  star: "gold star", red: "red bauble", blue: "blue bauble", gold: "gold bauble", purple: "purple bauble",
  cane: "candy cane", bell: "silver bell", ginger: "gingerbread man", snowflake: "snowflake",
};
// Spots on the tree (relative to the bottom of the trunk, tree about 300 tall). Spot 0 is the star.
const SLOTS = [
  { x: 0, y: -292 },
  { x: -24, y: -215 }, { x: 24, y: -205 },
  { x: -52, y: -152 }, { x: 2, y: -168 }, { x: 50, y: -140 }, { x: -18, y: -120 },
  { x: -85, y: -62 }, { x: -40, y: -85 }, { x: 8, y: -52 }, { x: 55, y: -88 }, { x: 90, y: -50 },
];

const ramp = (n, k) => 1 - Math.exp(-(n - 1) / k);
function levelConfig(n) {
  return {
    speed: 6 + 5 * ramp(n, 10),             // gets faster each level
    length: 4200 + Math.min(n - 1, 12) * 400,
    snowmanChance: 0.3,
    presentsChance: 0.2,
    snowballChance: 0.15 + 0.15 * ramp(n, 8),   // flying snowballs: duck!
    rollChance: 0.12 + 0.08 * ramp(n, 8),       // rolling snowballs: jump!
    gapVariety: 0.9 - 0.6 * ramp(n, 10),
    cocoaChance: 0.3,
  };
}

// ================= SETUP =================
const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const W = canvas.width;
const H = canvas.height;
const GROUND_Y = 380;
const PLAYER_X = 210;
const TEXT_FONT = '"Trebuchet MS","Comic Sans MS",sans-serif';
const $ = (id) => document.getElementById(id);
const startScreen = $("start-screen"), failScreen = $("fail-screen"), winScreen = $("win-screen");
const controls = $("controls"), pauseBtn = $("pause-btn"), continueBtn = $("continue-btn");

// ================= SAVED PROGRESS =================
let save = null;
function loadSave() {
  try { return JSON.parse(localStorage.getItem("ctd-save")); } catch (e) { return null; }
}
function storeSave() {
  try { localStorage.setItem("ctd-save", JSON.stringify(save)); } catch (e) {}
}
save = loadSave();

function makeTarget() {
  // every decoration at least once, plus a few extra, shuffled into the 11 spots
  const list = [...DECOR_TYPES];
  while (list.length < SLOTS.length - 1) list.push(DECOR_TYPES[Math.floor(Math.random() * DECOR_TYPES.length)]);
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return ["star", ...list];
}
const placedCount = () => Object.keys(save.placed).length;
const emptySlots = () => SLOTS.map((_, i) => i).filter((i) => save.placed[i] === undefined);

// ================= SOUND (made with code) =================
const Sound = {
  ctx: null, muted: false, noiseBuf: null,
  init() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.noiseBuf = this.ctx.createBuffer(1, this.ctx.sampleRate, this.ctx.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state === "suspended") this.ctx.resume();
  },
  ready() { return this.ctx && !this.muted; },
  tone(f1, f2, start, dur, type = "sine", vol = 0.2, dest) {
    const c = this.ctx, t = c.currentTime + start;
    const o = c.createOscillator(), g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f1, t);
    o.frequency.exponentialRampToValueAtTime(f2, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(dest || c.destination);
    o.start(t); o.stop(t + dur + 0.05);
  },
  noise(start, dur, vol, type, f1, f2) {
    const c = this.ctx, t = c.currentTime + start;
    const s = c.createBufferSource(); s.buffer = this.noiseBuf; s.loop = true;
    const f = c.createBiquadFilter(); f.type = type;
    f.frequency.setValueAtTime(f1, t); f.frequency.exponentialRampToValueAtTime(f2, t + dur);
    const g = c.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(c.destination);
    s.start(t); s.stop(t + dur + 0.05);
  },
  jump() { if (this.ready()) this.tone(380, 720, 0, 0.09, "square", 0.035); },
  thud() { if (!this.ready()) return; this.noise(0, 0.25, 0.5, "lowpass", 900, 120); this.tone(160, 60, 0, 0.2, "sine", 0.3); },
  slip() { if (!this.ready()) return; this.tone(900, 200, 0, 0.35, "sine", 0.12); this.noise(0, 0.25, 0.1, "bandpass", 2500, 800); },
  ring() { if (!this.ready()) return; this.tone(1319, 1319, 0, 0.12, "sine", 0.18); this.tone(1976, 1976, 0.07, 0.4, "sine", 0.16); },
  unwrap() { if (!this.ready()) return; this.noise(0, 0.3, 0.2, "highpass", 2000, 5000); [784, 988, 1175].forEach((f, i) => this.tone(f, f, 0.2 + i * 0.08, 0.3, "triangle", 0.1)); },
  correct() { if (!this.ready()) return; [1047, 1319, 1568, 2093].forEach((f, i) => this.tone(f, f, i * 0.07, 0.4, "sine", 0.13)); },
  wrong() { if (!this.ready()) return; [392, 370, 349, 311].forEach((f, i) => this.tone(f, f * 0.98, i * 0.22, 0.3, "triangle", 0.14)); this.noise(0.05, 0.2, 0.2, "highpass", 4000, 2000); },
  win() { if (!this.ready()) return; [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => this.tone(f, f, i * 0.12, 0.4, "triangle", 0.12)); },
};

// Jingle Bells (a very old tune, free for anyone to use), plus a little bass
const BPM = 150, BEAT = 60 / BPM;
const NOTE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const freq = (n) => 440 * 2 ** ((NOTE[n[0]] + 12 * (Number(n.slice(-1)) + 1) - 69) / 12);
// [note, beats]
const MELODY = [
  ["E5", 1], ["E5", 1], ["E5", 2], ["E5", 1], ["E5", 1], ["E5", 2], ["E5", 1], ["G5", 1], ["C5", 1.5], ["D5", 0.5], ["E5", 4],
  ["F5", 1], ["F5", 1], ["F5", 1.5], ["F5", 0.5], ["F5", 1], ["E5", 1], ["E5", 1], ["E5", 0.5], ["E5", 0.5],
  ["E5", 1], ["D5", 1], ["D5", 1], ["E5", 1], ["D5", 2], ["G5", 2],
];
const Music = {
  enabled: true, playing: false, timer: null, out: null, i: 0, next: 0, beat: 0,
  start() {
    const c = Sound.ctx;
    if (!c || this.playing) return;
    this.playing = true; this.i = 0; this.beat = 0; this.next = c.currentTime + 0.1;
    this.out = c.createGain(); this.out.gain.value = 0.4; this.out.connect(c.destination);
    this.timer = setInterval(() => this.schedule(), 30);
  },
  stop() {
    if (!this.playing) return;
    this.playing = false; clearInterval(this.timer);
    const g = this.out; g.gain.setTargetAtTime(0, Sound.ctx.currentTime, 0.05);
    setTimeout(() => g.disconnect(), 500);
  },
  schedule() {
    const c = Sound.ctx;
    const on = this.enabled && !Sound.muted;
    this.out.gain.setTargetAtTime(on ? 0.4 : 0, c.currentTime, 0.03);
    while (this.next < c.currentTime + 0.15) {
      const [n, beats] = MELODY[this.i];
      const dur = beats * BEAT;
      if (on) {
        Sound.tone(freq(n), freq(n), this.next - c.currentTime, dur * 0.9, "triangle", 0.12, this.out);
        Sound.tone(freq(n) * 2, freq(n) * 2, this.next - c.currentTime, 0.15, "sine", 0.03, this.out); // sleigh-bell sparkle
        if (Math.floor(this.beat) % 2 === 0 && this.beat % 1 === 0) {
          const bass = ["C3", "C3", "F3", "G3"][Math.floor(this.beat / 4) % 4];
          Sound.tone(freq(bass), freq(bass), this.next - c.currentTime, BEAT * 0.9, "sine", 0.18, this.out);
        }
      }
      this.next += dur;
      this.beat += beats;
      this.i = (this.i + 1) % MELODY.length;
    }
  },
};

// ================= INPUT =================
const keys = {};
const pointers = new Map();
window.addEventListener("keydown", (e) => {
  Sound.init();
  const k = e.key.toLowerCase();
  if ([" ", "arrowup", "arrowdown", "arrowleft", "arrowright"].includes(k)) e.preventDefault();
  keys[k] = true;
  if (e.repeat) return;
  if (k === "m") Sound.muted = !Sound.muted;
  if (k === "n") Music.enabled = !Music.enabled;
  if (k === "p" || k === "escape") setPaused(!paused);
  if (mode === "intro" && (k === " " || k === "enter")) startLevel(save.level);
  else if (mode === "place") placeKey(k);
  else if (mode === "result" && L.t > 50 && (k === " " || k === "enter")) afterResult();
});
window.addEventListener("keyup", (e) => { keys[e.key.toLowerCase()] = false; });
window.addEventListener("blur", () => { for (const k in keys) keys[k] = false; });

function canvasPoint(e) {
  const r = canvas.getBoundingClientRect();
  return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H, half: e.clientX - r.left < r.width / 2 };
}
canvas.addEventListener("pointerdown", (e) => {
  Sound.init();
  const pt = canvasPoint(e);
  if (mode === "intro") return startLevel(save.level);
  if (mode === "place") return placeAt(pt.x, pt.y);
  if (mode === "result" && L.t > 50) return afterResult();
  pointers.set(e.pointerId, pt.half ? "duck" : "jump");
});
canvas.addEventListener("pointermove", (e) => {
  if (mode !== "place") return;
  const pt = canvasPoint(e);
  L.hover = slotAt(pt.x, pt.y);
  canvas.style.cursor = L.hover !== null ? "pointer" : "default";
});
const endPointer = (e) => pointers.delete(e.pointerId);
window.addEventListener("pointerup", endPointer);
window.addEventListener("pointercancel", endPointer);
const anyKey = (...ks) => ks.some((k) => keys[k]);
const touching = (a) => [...pointers.values()].includes(a);
const wantJump = () => anyKey(" ", "arrowup", "w") || touching("jump");
const wantDuck = () => anyKey("arrowdown", "s") || touching("duck");
const wantSprint = () => anyKey("arrowright", "d");

// ================= GAME STATE =================
// title | intro | playing | unwrap | place | result | fail | finished
let mode = "title";
let L = null;
let paused = false;
let titleT = 0;

function setPaused(on) {
  paused = on && (mode === "playing" || mode === "unwrap");
  pauseBtn.textContent = paused ? "▶ Resume" : "⏸ Pause";
}
function hideOverlays() { for (const o of [startScreen, failScreen, winScreen]) o.classList.add("hidden"); }
function showMenu() {
  hideOverlays();
  mode = "title";
  L = null;
  setPaused(false);
  controls.classList.add("hidden");
  continueBtn.classList.toggle("hidden", !(save && placedCount() < SLOTS.length));
  if (save) continueBtn.textContent = `Continue (${placedCount()}/${SLOTS.length} on the tree)`;
  startScreen.classList.remove("hidden");
}

function newGame() {
  save = { target: makeTarget(), placed: {}, level: 1 };
  storeSave();
  showIntro();
}
function showIntro() {
  hideOverlays();
  controls.classList.add("hidden");
  L = { t: 0, frame: 0 };
  mode = "intro";
}

function startLevel(n) {
  hideOverlays();
  const cfg = levelConfig(n);
  save.level = n;
  storeSave();
  L = {
    n, cfg,
    distance: 0, frame: 0, t: 0,
    energy: SETTINGS.maxEnergy, hurt: 0, stumble: 0,
    player: { y: GROUND_Y, vy: 0, onGround: true, ducking: false, angle: 0, slip: 0 },
    ...generateLevel(cfg),
    particles: [], texts: [],
  };
  mode = "playing";
  setPaused(false);
  controls.classList.remove("hidden");
}

// ================= LEVEL BUILDING =================
function generateLevel(cfg) {
  const obs = [], pickups = [];
  const air = 38 * cfg.speed * SETTINGS.sprintBoost;
  let x = 900;
  while (x < cfg.length - 650) {
    const r = Math.random();
    let a = cfg.snowmanChance, b = a + cfg.presentsChance, c = b + cfg.snowballChance, d = c + cfg.rollChance;
    if (r < a) obs.push({ type: "snowman", x });
    else if (r < b) obs.push({ type: "presents", x });
    else if (r < c) obs.push({ type: "snowball", x, y: 335, vx: -(2 + Math.random() * 2) });
    else if (r < d) obs.push({ type: "roll", x, vx: -(1.5 + Math.random() * 1.5), spin: 0 });
    else obs.push({ type: "ice", x });
    const gap = (air + 150) * (1 + Math.random() * cfg.gapVariety);
    if (Math.random() < cfg.cocoaChance) pickups.push({ x: x + gap / 2, y: Math.random() < 0.5 ? GROUND_Y - 95 : GROUND_Y - 22, taken: false });
    x += gap;
  }
  return { obs, pickups };
}

// ================= UPDATE =================
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, k) => a + (b - a) * k;
const easeOut = (k) => 1 - (1 - k) ** 3;

function kidBox(p) {
  const h = p.ducking ? 24 : 44;
  return { x: PLAYER_X - 11, y: p.y - h, w: 22, h };
}
function sledBox(p) { return { x: PLAYER_X - 86, y: p.y - 26, w: 60, h: 24 }; }
function boxesTouch(a, b) { return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y; }
function circleHitsBox(cx, cy, r, b) {
  const nx = clamp(cx, b.x, b.x + b.w), ny = clamp(cy, b.y, b.y + b.h);
  return (cx - nx) ** 2 + (cy - ny) ** 2 < r * r;
}
function obstacleHits(o, sx, boxes) {
  if (o.type === "snowman") return boxes.some((b) => boxesTouch(b, { x: sx - 16, y: GROUND_Y - 54, w: 32, h: 54 }));
  if (o.type === "presents") return boxes.some((b) => boxesTouch(b, { x: sx - 20, y: GROUND_Y - 40, w: 40, h: 40 }));
  if (o.type === "snowball") return boxes.some((b) => circleHitsBox(sx, o.y, 8, b));
  if (o.type === "roll") return boxes.some((b) => circleHitsBox(sx, GROUND_Y - 13, 11, b));
  return false;
}

function floatText(text, x, y, color = "white") { L.texts.push({ text, x, y, color, life: 70 }); }
function burst(x, y, color, count, power = 4) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2, s = Math.random() * power + 1;
    L.particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 2, life: 30 + Math.random() * 20, color, size: 2 + Math.random() * 4 });
  }
}

function updatePlaying() {
  L.frame++;
  const p = L.player, cfg = L.cfg;
  let speed = cfg.speed;
  if (wantSprint()) speed *= SETTINGS.sprintBoost;
  if (L.stumble > 0) { speed *= SETTINGS.stumbleSlow; L.stumble--; }
  L.distance += speed;
  if (L.hurt > 0) L.hurt--;
  if (p.slip > 0) p.slip--;

  if (p.onGround && wantJump()) { p.vy = -SETTINGS.jumpPower; p.onGround = false; Sound.jump(); }
  p.ducking = p.onGround && wantDuck();
  p.vy += SETTINGS.gravity + (!p.onGround && wantDuck() ? 1.2 : 0);
  p.y += p.vy;
  if (p.y >= GROUND_Y) {
    if (!p.onGround) burst(PLAYER_X - 40, GROUND_Y, "#ffffff", 6, 2);
    p.y = GROUND_Y; p.vy = 0; p.onGround = true;
  } else p.onGround = false;

  // moving snowballs
  for (const o of L.obs) {
    if (o.vx === undefined || o.hit) continue;
    const sx = o.x - L.distance + PLAYER_X;
    if (sx < W + 60) { o.x += o.vx; if (o.type === "roll") o.spin += o.vx / 12; }
  }

  const boxes = [kidBox(p), sledBox(p)];
  for (const o of L.obs) {
    if (o.hit) continue;
    const sx = o.x - L.distance + PLAYER_X;
    if (sx < PLAYER_X - 140 || sx > PLAYER_X + 60) continue;
    if (o.type === "ice") {
      if (p.onGround && Math.abs(sx - PLAYER_X) < 40 && L.hurt <= 0) {
        o.hit = true;
        hurt(SETTINGS.iceDamage, 40, "#bde0fe", sx);
        p.slip = 40;
        floatText("Whoa, slippery!", PLAYER_X + 30, p.y - 80, "#bde0fe");
        Sound.slip();
      }
      continue;
    }
    if (L.hurt > 0 || !obstacleHits(o, sx, boxes)) continue;
    o.hit = true;
    const dmg = { snowman: SETTINGS.snowmanDamage, presents: SETTINGS.presentsDamage, snowball: SETTINGS.snowballDamage, roll: SETTINGS.snowballDamage }[o.type];
    hurt(dmg, SETTINGS.stumbleFrames, o.type === "presents" ? "#e63946" : "#ffffff", sx);
    Sound.thud();
    if (mode !== "playing") return;
  }

  for (const pk of L.pickups) {
    if (pk.taken) continue;
    const sx = pk.x - L.distance + PLAYER_X;
    if (Math.abs(sx - PLAYER_X) > 50) continue;
    if (circleHitsBox(sx, pk.y, 16, boxes[0])) {
      pk.taken = true;
      L.energy = Math.min(SETTINGS.maxEnergy, L.energy + SETTINGS.cocoaEnergy);
      floatText("Hot cocoa! +energy", PLAYER_X + 30, p.y - 80, "#ffd6a5");
      burst(sx, pk.y, "#ffd6a5", 10, 3);
      Sound.ring();
    }
  }

  if (L.distance >= cfg.length) {
    L.distance = cfg.length;
    L.award = nextAward();
    L.t = 0;
    mode = "unwrap";
    Sound.unwrap();
  }
}

function hurt(dmg, stumble, color, sx) {
  L.energy -= dmg;
  L.hurt = SETTINGS.hurtFrames;
  L.stumble = stumble;
  burst(sx, GROUND_Y - 30, color, 14);
  if (L.energy <= 0) {
    L.energy = 0;
    mode = "fail";
    controls.classList.add("hidden");
    $("fail-msg").textContent = `You ran out of energy on level ${L.n}. The tree is still waiting!`;
    failScreen.classList.remove("hidden");
  }
}

// Which decoration you get: one that's still missing from the tree (the star comes last)
function nextAward() {
  const empty = emptySlots();
  const others = empty.filter((i) => i !== 0);
  if (!others.length) return "star";
  return save.target[others[Math.floor(Math.random() * others.length)]];
}

function updateUnwrap() {
  L.t++;
  if (L.t >= 100) {
    mode = "place";
    L.t = 0;
    L.hover = null;
    L.sel = emptySlots().find((i) => i !== 0) ?? 0;
  }
}

// ---------- Putting the decoration on the tree ----------
const BIG_TREE = { x: 300, y: 410, s: 1.12 };
function slotScreen(i, tree = BIG_TREE) { return { x: tree.x + SLOTS[i].x * tree.s, y: tree.y + SLOTS[i].y * tree.s }; }
function slotAt(x, y) {
  let best = null, bestD = 26;
  for (const i of emptySlots()) {
    const s = slotScreen(i);
    const d = Math.hypot(s.x - x, s.y - y);
    if (d < bestD) { best = i; bestD = d; }
  }
  return best;
}
function placeAt(x, y) {
  const i = slotAt(x, y);
  if (i !== null) choose(i);
}
function placeKey(k) {
  // arrows move between empty spots (sorted left to right, then top to bottom), Enter/Space puts it there
  const order = emptySlots().sort((a, b) => SLOTS[a].x - SLOTS[b].x || SLOTS[a].y - SLOTS[b].y);
  let idx = order.indexOf(L.sel);
  if (k === "arrowright" || k === "arrowdown") L.sel = order[(idx + 1) % order.length];
  else if (k === "arrowleft" || k === "arrowup") L.sel = order[(idx - 1 + order.length) % order.length];
  else if (k === " " || k === "enter") choose(L.sel);
}
function choose(i) {
  const ok = save.target[i] === L.award;
  L.result = { slot: i, ok, t: 0 };
  L.t = 0;
  if (ok) {
    save.placed[i] = L.award;
    Sound.correct();
  } else {
    // where it should have gone (any empty spot that wants this decoration)
    L.result.right = emptySlots().filter((j) => save.target[j] === L.award);
    Sound.wrong();
  }
  save.level = L.n + 1;
  storeSave();
  mode = "result";
}
function updateResult() {
  L.t++;
  if (L.t > 260) afterResult();
}
function afterResult() {
  if (placedCount() >= SLOTS.length) {
    mode = "finished";
    L.t = 0;
    controls.classList.add("hidden");
    winScreen.classList.remove("hidden");
    Sound.win();
  } else {
    startLevel(L.n + 1);
  }
}

function updateParticles() {
  if (!L || !L.particles) return;
  for (const pt of L.particles) { pt.x += pt.vx; pt.y += pt.vy; pt.vy += 0.25; pt.life--; }
  L.particles = L.particles.filter((pt) => pt.life > 0);
  for (const tx of L.texts) { tx.y -= 0.6; tx.life--; }
  L.texts = L.texts.filter((tx) => tx.life > 0);
}

function update() {
  titleT++;
  syncMusic();
  if (paused) return;
  if (mode === "playing") updatePlaying();
  else if (mode === "unwrap") updateUnwrap();
  else if (mode === "result") updateResult();
  else if (mode === "intro" || mode === "place" || mode === "finished") L.t++;
  if (L) updateParticles();
}
function syncMusic() {
  const want = ["playing", "unwrap", "place", "result", "finished", "intro"].includes(mode) && !paused;
  if (want && !Music.playing) Music.start();
  else if (!want && Music.playing) Music.stop();
}

// ================= DRAWING =================
const snow = Array.from({ length: 110 }, () => ({ x: Math.random() * W, y: Math.random() * H, r: 1 + Math.random() * 2.3, s: 0.5 + Math.random(), d: Math.random() * 6 }));
const stars = Array.from({ length: 60 }, () => ({ x: Math.random() * W, y: Math.random() * 200, r: Math.random() * 1.4 + 0.3 }));

function outlinedText(text, x, y, size, fill = "white", align = "center") {
  ctx.font = `bold ${size}px ${TEXT_FONT}`;
  ctx.textAlign = align;
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  ctx.lineWidth = Math.max(3, size / 7);
  ctx.strokeStyle = "#0b1d2a";
  ctx.strokeText(text, x, y);
  ctx.fillStyle = fill;
  ctx.fillText(text, x, y);
}

function drawSky(dist, t) {
  const g = ctx.createLinearGradient(0, 0, 0, GROUND_Y);
  g.addColorStop(0, "#0b1d2a");
  g.addColorStop(1, "#28476b");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  for (const s of stars) {
    ctx.fillStyle = `rgba(255,255,255,${0.5 + 0.5 * Math.sin(t * 0.05 + s.x)})`;
    ctx.fillRect(s.x, s.y, s.r * 2, s.r * 2);
  }
  // moon
  ctx.fillStyle = "#fdf6d8";
  ctx.beginPath(); ctx.arc(660, 70, 30, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#e9e1bd";
  ctx.beginPath(); ctx.arc(650, 62, 6, 0, Math.PI * 2); ctx.arc(670, 80, 4, 0, Math.PI * 2); ctx.fill();
  // snowy hills
  ctx.fillStyle = "#c9dcea";
  ctx.beginPath(); ctx.moveTo(0, GROUND_Y);
  for (let x = 0; x <= W; x += 10) { const k = x + dist * 0.25; ctx.lineTo(x, GROUND_Y - 70 - 28 * Math.sin(k * 0.008) - 12 * Math.sin(k * 0.021)); }
  ctx.lineTo(W, GROUND_Y); ctx.fill();
  // pine trees on the hills
  for (let i = 0; i < 9; i++) {
    const span = W + 200;
    const px = (((i * 130 - dist * 0.4) % span) + span) % span - 100;
    const py = GROUND_Y - 30;
    ctx.fillStyle = "#1b4332";
    ctx.beginPath(); ctx.moveTo(px, py - 70); ctx.lineTo(px + 26, py); ctx.lineTo(px - 26, py); ctx.fill();
    ctx.fillStyle = "#e9f5fb";
    ctx.beginPath(); ctx.moveTo(px, py - 70); ctx.lineTo(px + 9, py - 46); ctx.lineTo(px - 9, py - 46); ctx.fill();
  }
  // ground
  ctx.fillStyle = "#eef6fb";
  ctx.fillRect(0, GROUND_Y, W, H - GROUND_Y);
  ctx.fillStyle = "rgba(120,160,200,0.25)";
  for (let x = -(dist % 50); x < W; x += 50) ctx.fillRect(x, GROUND_Y + 22, 26, 4);
}

function drawSnowfall(t) {
  ctx.fillStyle = "white";
  for (const f of snow) {
    if (!paused) { f.y += f.s; f.x += Math.sin(t * 0.01 + f.d) * 0.4; }
    if (f.y > H) { f.y = -4; f.x = Math.random() * W; }
    ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2); ctx.fill();
  }
}

// ---------- decorations ----------
function drawDecor(type, x, y, s = 1) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  if (type === "star") {
    ctx.fillStyle = "#ffd60a";
    ctx.strokeStyle = "#b58900";
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 8 : 19;
      ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.closePath(); ctx.fill(); ctx.stroke();
  } else if (["red", "blue", "gold", "purple"].includes(type)) {
    const c = { red: ["#ff6b6b", "#c1121f"], blue: ["#74c0fc", "#1864ab"], gold: ["#ffe066", "#e09f00"], purple: ["#d0a2f7", "#7b2cbf"] }[type];
    ctx.fillStyle = "#adb5bd";
    ctx.fillRect(-3.5, -15, 7, 5);
    const g = ctx.createRadialGradient(-4, -4, 1, 0, 0, 12);
    g.addColorStop(0, c[0]); g.addColorStop(1, c[1]);
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(0, 0, 11, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.6)";
    ctx.beginPath(); ctx.ellipse(-4, -4, 3, 2, -0.6, 0, Math.PI * 2); ctx.fill();
  } else if (type === "cane") {
    ctx.lineWidth = 6;
    ctx.strokeStyle = "white";
    const path = () => { ctx.beginPath(); ctx.moveTo(2, 14); ctx.lineTo(2, -6); ctx.arc(-4, -6, 6, 0, Math.PI, true); };
    path(); ctx.stroke();
    ctx.strokeStyle = "#e63946";
    ctx.setLineDash([3.5, 3.5]);
    path(); ctx.stroke();
    ctx.setLineDash([]);
  } else if (type === "bell") {
    ctx.fillStyle = "#ced4da";
    ctx.strokeStyle = "#6c757d";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-3, -12);
    ctx.quadraticCurveTo(-10, -10, -10, 2);
    ctx.lineTo(-13, 8);
    ctx.lineTo(13, 8);
    ctx.lineTo(10, 2);
    ctx.quadraticCurveTo(10, -10, 3, -12);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#e09f00";
    ctx.beginPath(); ctx.arc(0, 10, 3, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#e63946";
    ctx.fillRect(-4, -15, 8, 4);
  } else if (type === "ginger") {
    ctx.fillStyle = "#b5651d";
    ctx.beginPath(); ctx.arc(0, -8, 6, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(0, 4, 6, 8, 0, 0, Math.PI * 2); ctx.fill();
    ctx.lineWidth = 4.5;
    ctx.strokeStyle = "#b5651d";
    ctx.beginPath(); ctx.moveTo(-5, 0); ctx.lineTo(-11, -3); ctx.moveTo(5, 0); ctx.lineTo(11, -3);
    ctx.moveTo(-3, 10); ctx.lineTo(-6, 15); ctx.moveTo(3, 10); ctx.lineTo(6, 15); ctx.stroke();
    ctx.fillStyle = "white";
    ctx.fillRect(-3, -10, 1.6, 1.6); ctx.fillRect(1.5, -10, 1.6, 1.6);
    ctx.fillStyle = "#e63946";
    ctx.beginPath(); ctx.arc(0, 2, 1.4, 0, Math.PI * 2); ctx.arc(0, 6, 1.4, 0, Math.PI * 2); ctx.fill();
  } else if (type === "snowflake") {
    ctx.strokeStyle = "#e7f5ff";
    ctx.lineWidth = 2.2;
    for (let i = 0; i < 6; i++) {
      ctx.save();
      ctx.rotate((i * Math.PI) / 3);
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -13);
      ctx.moveTo(0, -8); ctx.lineTo(-4, -11); ctx.moveTo(0, -8); ctx.lineTo(4, -11);
      ctx.stroke();
      ctx.restore();
    }
    ctx.fillStyle = "#74c0fc";
    ctx.beginPath(); ctx.arc(0, 0, 2.5, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

// ---------- the Christmas tree (decorations: { slot: type }) ----------
function drawTree(cx, baseY, s, decorations, opts = {}) {
  const t = opts.t || 0;
  ctx.save();
  ctx.translate(cx, baseY);
  ctx.scale(s, s);
  // pot and trunk
  ctx.fillStyle = "#6b3e1f";
  ctx.fillRect(-12, -36, 24, 30);
  ctx.fillStyle = "#c1121f";
  ctx.beginPath(); ctx.moveTo(-32, -14); ctx.lineTo(32, -14); ctx.lineTo(24, 18); ctx.lineTo(-24, 18); ctx.closePath(); ctx.fill();
  ctx.fillStyle = "#ffd60a";
  ctx.fillRect(-30, -8, 60, 5);
  // branches
  for (const [top, bottom, hw] of [[-150, -30, 120], [-220, -110, 95], [-285, -180, 65]]) {
    const g = ctx.createLinearGradient(0, top, 0, bottom);
    g.addColorStop(0, "#40916c"); g.addColorStop(1, "#1b4332");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, top);
    ctx.lineTo(hw, bottom);
    ctx.quadraticCurveTo(0, bottom + 14, -hw, bottom);
    ctx.closePath();
    ctx.fill();
  }
  // fairy lights once it's finished
  if (opts.lights) {
    const colors = ["#ff4d6d", "#ffd60a", "#4cc9f0", "#80ed99", "#f72585"];
    for (let i = 0; i < 26; i++) {
      const k = i / 26;
      const y = -270 + k * 240;
      const hw = 20 + k * 100;
      const x = Math.sin(i * 1.9) * hw * 0.8;
      ctx.fillStyle = colors[(i + Math.floor(t / 12)) % colors.length];
      ctx.beginPath(); ctx.arc(x, y, 3.5, 0, Math.PI * 2); ctx.fill();
    }
  }
  // decorations
  for (const k in decorations) {
    const i = Number(k);
    drawDecor(decorations[k], SLOTS[i].x, SLOTS[i].y, i === 0 ? 1.15 : 1);
  }
  // empty spots to choose from
  if (opts.markers) {
    for (let i = 0; i < SLOTS.length; i++) {
      if (decorations[i] !== undefined) continue;
      const { x, y } = SLOTS[i];
      const hot = i === opts.hover || i === opts.sel;
      ctx.setLineDash([4, 4]);
      ctx.lineWidth = hot ? 3 : 2;
      ctx.strokeStyle = hot ? "#ffd60a" : "rgba(255,255,255,0.75)";
      ctx.beginPath(); ctx.arc(x, y, hot ? 17 + Math.sin(t * 0.2) * 2 : 14, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
    }
  }
  if (opts.flash) {
    for (const i of opts.flash) {
      ctx.strokeStyle = `rgba(128,237,153,${0.5 + 0.5 * Math.sin(t * 0.3)})`;
      ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(SLOTS[i].x, SLOTS[i].y, 19, 0, Math.PI * 2); ctx.stroke();
    }
  }
  ctx.restore();
}

// The goal picture in the corner
function drawGoal() {
  const x = W - 112, y = 10, w = 102, h = 126;
  ctx.save();
  ctx.fillStyle = "rgba(11,29,42,0.75)";
  ctx.strokeStyle = "#ffd60a";
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, y, w, h, 10) : ctx.rect(x, y, w, h); ctx.fill(); ctx.stroke();
  ctx.font = `bold 12px ${TEXT_FONT}`;
  ctx.fillStyle = "#ffd60a";
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  ctx.fillText("GOAL", x + w / 2, y + 4);
  const goal = {};
  save.target.forEach((type, i) => { goal[i] = type; });
  drawTree(x + w / 2, y + h - 10, 0.33, goal);
  ctx.restore();
}

// ---------- the kid and the sled ----------
function drawKid(x, bottomY, s) {
  const squash = s.ducking ? 0.55 : 1;
  const swing = s.air ? 0 : Math.sin(s.phase || 0);
  ctx.save();
  ctx.translate(x, bottomY);
  ctx.rotate(s.angle || 0);
  ctx.scale(1, squash);
  ctx.lineCap = "round";
  // legs
  ctx.strokeStyle = "#1d3557";
  ctx.lineWidth = 6;
  for (const [lx, a] of [[-4, swing * 0.6], [5, -swing * 0.6]]) {
    ctx.save(); ctx.translate(lx, -14); ctx.rotate(s.air ? 0.4 * Math.sign(lx) : a);
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, 10); ctx.stroke();
    ctx.fillStyle = "#212529"; ctx.beginPath(); ctx.ellipse(2, 12, 5, 3, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  // coat
  ctx.fillStyle = "#d62828";
  ctx.beginPath(); ctx.roundRect ? ctx.roundRect(-11, -38, 22, 26, 7) : ctx.rect(-11, -38, 22, 26); ctx.fill();
  ctx.fillStyle = "white";
  ctx.fillRect(-11, -16, 22, 4);
  ctx.fillRect(-1.5, -38, 3, 22);
  // arm pulling the rope (back)
  ctx.strokeStyle = "#d62828";
  ctx.lineWidth = 6;
  ctx.beginPath(); ctx.moveTo(-6, -32); ctx.lineTo(-16, -22); ctx.stroke();
  ctx.fillStyle = "#2d6a4f";
  ctx.beginPath(); ctx.arc(-17, -21, 3.5, 0, Math.PI * 2); ctx.fill();
  // other arm swinging
  ctx.beginPath(); ctx.moveTo(6, -32); ctx.lineTo(12 + swing * 3, -22); ctx.stroke();
  ctx.beginPath(); ctx.arc(13 + swing * 3, -21, 3.5, 0, Math.PI * 2); ctx.fill();
  // head
  ctx.fillStyle = "#ffd7ba";
  ctx.beginPath(); ctx.arc(1, -47, 10, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "rgba(255,120,140,0.6)";
  ctx.beginPath(); ctx.arc(-4, -44, 2.4, 0, Math.PI * 2); ctx.arc(8, -44, 2.4, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#212529";
  ctx.beginPath(); ctx.arc(-1, -48, 1.6, 0, Math.PI * 2); ctx.arc(5, -48, 1.6, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = "#212529";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  if (s.sad) ctx.arc(2, -40, 3, 1.15 * Math.PI, 1.85 * Math.PI);
  else ctx.arc(2, -45, 4, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.stroke();
  // Santa hat
  const bob = Math.sin(s.phase || 0) * 2;
  ctx.fillStyle = "#d62828";
  ctx.beginPath(); ctx.moveTo(-10, -52); ctx.quadraticCurveTo(0, -72, -16 + bob, -66); ctx.lineTo(11, -54); ctx.closePath(); ctx.fill();
  ctx.fillStyle = "white";
  ctx.fillRect(-11, -56, 23, 5);
  ctx.beginPath(); ctx.arc(-16 + bob, -66, 4, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

// The sled with the Christmas tree tied on, lying down. frontX = front of the sled.
function drawSled(frontX, bottomY, angle = 0) {
  ctx.save();
  ctx.translate(frontX, bottomY);
  ctx.rotate(angle);
  // tree lying on its side, tip pointing forwards
  ctx.fillStyle = "#6b3e1f";
  ctx.fillRect(-70, -20, 12, 7);
  for (const [back, len, half] of [[-60, 36, 13], [-44, 30, 11], [-28, 24, 9]]) {
    ctx.fillStyle = "#2d6a4f";
    ctx.beginPath(); ctx.moveTo(back, -16 - half); ctx.lineTo(back + len, -16); ctx.lineTo(back, -16 + half); ctx.closePath(); ctx.fill();
  }
  // ropes holding it on
  ctx.strokeStyle = "#e9c46a";
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(-50, -30); ctx.lineTo(-50, -8); ctx.moveTo(-30, -27); ctx.lineTo(-30, -8); ctx.stroke();
  // sled
  ctx.fillStyle = "#9c6644";
  ctx.fillRect(-64, -10, 60, 5);
  ctx.strokeStyle = "#ba181b";
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(-66, -1); ctx.lineTo(-6, -1); ctx.quadraticCurveTo(4, -1, 2, -10); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-54, -5); ctx.lineTo(-54, -1); ctx.moveTo(-18, -5); ctx.lineTo(-18, -1); ctx.stroke();
  ctx.restore();
}

function drawPlayer(p, alpha = 1, sad = false) {
  ctx.save();
  ctx.globalAlpha = alpha;
  const spin = p.slip > 0 ? Math.sin((40 - p.slip) * 0.6) * 0.3 : 0;
  const angle = p.onGround ? spin : -0.12;
  // rope from the kid's hand to the sled
  ctx.strokeStyle = "#e9c46a";
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(PLAYER_X - 17, p.y - (p.ducking ? 12 : 21)); ctx.quadraticCurveTo(PLAYER_X - 24, p.y - 6, PLAYER_X - 28, p.y - 9); ctx.stroke();
  drawSled(PLAYER_X - 24, p.y, angle * 0.6);
  drawKid(PLAYER_X, p.y, { ducking: p.ducking, air: !p.onGround, phase: L.frame * 0.35, angle, sad });
  ctx.restore();
}

// ---------- obstacles ----------
function drawSnowman(x) {
  const gy = GROUND_Y;
  ctx.fillStyle = "white";
  ctx.strokeStyle = "#a5c8e1";
  ctx.lineWidth = 2;
  for (const [y, r] of [[-14, 15], [-36, 11], [-53, 8]]) { ctx.beginPath(); ctx.arc(x, gy + y, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
  ctx.fillStyle = "#212529";
  ctx.beginPath(); ctx.arc(x - 3, gy - 55, 1.3, 0, Math.PI * 2); ctx.arc(x + 3, gy - 55, 1.3, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(x, gy - 38, 1.5, 0, Math.PI * 2); ctx.arc(x, gy - 32, 1.5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#f77f00";
  ctx.beginPath(); ctx.moveTo(x, gy - 53); ctx.lineTo(x - 9, gy - 51); ctx.lineTo(x, gy - 50); ctx.fill();
  ctx.fillStyle = "#212529";
  ctx.fillRect(x - 8, gy - 62, 16, 3);
  ctx.fillRect(x - 5, gy - 72, 10, 10);
  ctx.strokeStyle = "#6b3e1f";
  ctx.beginPath(); ctx.moveTo(x - 10, gy - 38); ctx.lineTo(x - 22, gy - 46); ctx.moveTo(x + 10, gy - 38); ctx.lineTo(x + 22, gy - 46); ctx.stroke();
  ctx.strokeStyle = "#d62828"; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(x - 8, gy - 45); ctx.lineTo(x + 8, gy - 45); ctx.lineTo(x + 10, gy - 34); ctx.stroke();
}
function drawPresents(x) {
  const gy = GROUND_Y;
  for (const [bx, by, w, h, col, rib] of [[x - 20, gy - 24, 26, 24, "#e63946", "#ffd60a"], [x + 2, gy - 18, 20, 18, "#4361ee", "#ffffff"], [x - 12, gy - 40, 20, 16, "#2a9d8f", "#e63946"]]) {
    ctx.fillStyle = col; ctx.fillRect(bx, by, w, h);
    ctx.fillStyle = rib; ctx.fillRect(bx + w / 2 - 2, by, 4, h); ctx.fillRect(bx, by + h / 2 - 2, w, 4);
  }
  ctx.strokeStyle = "#ffd60a"; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.ellipse(x - 6, gy - 42, 5, 3, -0.5, 0, Math.PI * 2); ctx.ellipse(x + 2, gy - 42, 5, 3, 0.5, 0, Math.PI * 2); ctx.stroke();
}
function drawSnowball(x, y, r, spin = 0) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(spin);
  const g = ctx.createRadialGradient(-r * 0.3, -r * 0.3, 1, 0, 0, r);
  g.addColorStop(0, "#ffffff"); g.addColorStop(1, "#bcd4e6");
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
  if (spin) { ctx.strokeStyle = "#a5c8e1"; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(0, 0, r * 0.6, 0, 2); ctx.stroke(); }
  ctx.restore();
}
function drawIce(x) {
  ctx.fillStyle = "rgba(160,210,240,0.85)";
  ctx.beginPath(); ctx.ellipse(x, GROUND_Y + 3, 38, 7, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.8)";
  ctx.fillRect(x - 20, GROUND_Y + 1, 12, 2); ctx.fillRect(x + 6, GROUND_Y + 3, 8, 2);
}
function drawCocoa(x, y, t) {
  ctx.fillStyle = "#f1faee";
  ctx.fillRect(x - 9, y - 9, 18, 18);
  ctx.strokeStyle = "#f1faee"; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(x + 10, y, 5, -Math.PI / 2, Math.PI / 2); ctx.stroke();
  ctx.fillStyle = "#6f4518"; ctx.fillRect(x - 7, y - 7, 14, 4);
  ctx.fillStyle = "#e63946"; ctx.fillRect(x - 9, y + 1, 18, 3);
  ctx.strokeStyle = "rgba(255,255,255,0.6)"; ctx.lineWidth = 2;
  for (const dx of [-3, 3]) { ctx.beginPath(); ctx.moveTo(x + dx, y - 11); ctx.quadraticCurveTo(x + dx + 4 * Math.sin(t * 0.1 + dx), y - 17, x + dx, y - 23); ctx.stroke(); }
}
function drawGift(x, t, open = 0) {
  const gy = GROUND_Y;
  ctx.save();
  ctx.shadowColor = "#ffd60a"; ctx.shadowBlur = 18 + Math.sin(t * 0.15) * 8;
  ctx.fillStyle = "#d62828"; ctx.fillRect(x - 28, gy - 46, 56, 46);
  ctx.restore();
  ctx.fillStyle = "#ffd60a"; ctx.fillRect(x - 4, gy - 46, 8, 46);
  // lid pops off when opening
  ctx.save();
  ctx.translate(x + open * 30, gy - 50 - open * 60);
  ctx.rotate(open * 0.8);
  ctx.fillStyle = "#b51f1f"; ctx.fillRect(-31, -6, 62, 12);
  ctx.fillStyle = "#ffd60a"; ctx.fillRect(-4, -6, 8, 12);
  ctx.strokeStyle = "#ffd60a"; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.ellipse(-8, -10, 8, 5, -0.5, 0, Math.PI * 2); ctx.ellipse(8, -10, 8, 5, 0.5, 0, Math.PI * 2); ctx.stroke();
  ctx.restore();
}

function drawHUD() {
  const x = 44, y = 18, w = 140, h = 16;
  ctx.font = `20px sans-serif`;
  ctx.textAlign = "left"; ctx.textBaseline = "middle";
  ctx.fillText("⚡", 14, y + h / 2);
  ctx.fillStyle = "rgba(0,0,0,0.35)"; ctx.fillRect(x, y, w, h);
  const k = clamp(L.energy / SETTINGS.maxEnergy, 0, 1);
  ctx.fillStyle = k > 0.6 ? "#52d273" : k > 0.3 ? "#ffd60a" : "#ff4d4d";
  ctx.fillRect(x, y, w * k, h);
  ctx.strokeStyle = "white"; ctx.lineWidth = 2; ctx.strokeRect(x, y, w, h);
  outlinedText(`🎄 ${placedCount()} / ${SLOTS.length} decorations`, 14, 54, 16, "white", "left");
  outlinedText(`Level ${L.n}`, W / 2 - 50, 26, 22);
  // progress to the present
  ctx.fillStyle = "rgba(0,0,0,0.3)"; ctx.fillRect(W / 2 - 160, 44, 220, 8);
  ctx.fillStyle = "#ffd60a"; ctx.fillRect(W / 2 - 160, 44, 220 * clamp(L.distance / L.cfg.length, 0, 1), 8);
  ctx.font = `13px ${TEXT_FONT}`; ctx.textAlign = "right"; ctx.textBaseline = "bottom"; ctx.fillStyle = "rgba(255,255,255,0.8)";
  ctx.fillText(`${Sound.muted ? "🔇 M: sound off" : "🔊 M: sound on"}  ·  ${Music.enabled ? "🎵 N: music on" : "N: music off"}`, W - 10, H - 8);
}

function drawRun() {
  const toScreen = (wx) => wx - L.distance + PLAYER_X;
  drawSky(L.distance, L.frame);
  const giftX = toScreen(L.cfg.length) + 110;
  if (giftX < W + 60) drawGift(giftX, L.frame, mode === "unwrap" ? easeOut(clamp(L.t / 35, 0, 1)) : 0);
  for (const pk of L.pickups) {
    if (pk.taken) continue;
    const sx = toScreen(pk.x);
    if (sx > -30 && sx < W + 30) drawCocoa(sx, pk.y + Math.sin(L.frame * 0.1 + pk.x) * 3, L.frame);
  }
  for (const o of L.obs) {
    if (o.hit && o.type !== "ice") continue;
    const sx = toScreen(o.x);
    if (sx < -60 || sx > W + 60) continue;
    if (o.type === "snowman") drawSnowman(sx);
    else if (o.type === "presents") drawPresents(sx);
    else if (o.type === "snowball") drawSnowball(sx, o.y, 9);
    else if (o.type === "roll") drawSnowball(sx, GROUND_Y - 13, 13, o.spin);
    else drawIce(sx);
  }
  const flashing = L.hurt > 0 && Math.floor(L.hurt / 5) % 2 === 0;
  drawPlayer(L.player, flashing ? 0.4 : 1, mode === "fail");
  if (mode === "unwrap") {
    const k = clamp((L.t - 20) / 50, 0, 1);
    drawDecor(L.award, giftX, GROUND_Y - 60 - easeOut(k) * 110, 1 + k * 1.2);
    if (L.t > 30) outlinedText(`You found a ${DECOR_NAMES[L.award]}!`, W / 2 - 40, 140, 34, "#ffd60a");
  }
  for (const pt of L.particles) { ctx.fillStyle = pt.color; ctx.fillRect(pt.x, pt.y, pt.size, pt.size); }
  for (const tx of L.texts) { ctx.save(); ctx.globalAlpha = Math.min(1, tx.life / 20); outlinedText(tx.text, tx.x, tx.y, 20, tx.color); ctx.restore(); }
  drawSnowfall(L.frame);
  drawHUD();
  drawGoal();
  if (mode === "playing" && L.frame < 110) {
    ctx.save();
    ctx.globalAlpha = L.frame < 80 ? 1 : 1 - (L.frame - 80) / 30;
    outlinedText(`Level ${L.n}`, W / 2 - 50, 170, 52, "#ffd60a");
    outlinedText("Get the tree home! A decoration is waiting at the end.", W / 2 - 50, 214, 20);
    ctx.restore();
  }
}

function drawPlaceScene() {
  drawSky(0, L.frame + L.t);
  const t = L.t + (L.result ? L.result.t || 0 : 0);
  const opts = { t: L.t, markers: mode === "place", hover: L.hover, sel: L.hover === null ? L.sel : null };
  if (mode === "result" && !L.result.ok && L.t > 40) opts.flash = L.result.right;
  drawTree(BIG_TREE.x, BIG_TREE.y, BIG_TREE.s, save.placed, opts);
  // the panel on the right
  const px = 500, py = 150;
  ctx.fillStyle = "rgba(11,29,42,0.75)";
  ctx.beginPath(); ctx.roundRect ? ctx.roundRect(px, py, 280, 200, 14) : ctx.rect(px, py, 280, 200); ctx.fill();
  if (mode === "place") {
    outlinedText("You found:", px + 140, py + 24, 20);
    drawDecor(L.award, px + 140, py + 80, 2.4);
    outlinedText(DECOR_NAMES[L.award], px + 140, py + 128, 22, "#ffd60a");
    outlinedText("Tap where it goes on the tree.", px + 140, py + 160, 15);
    outlinedText("Check the goal picture!", px + 140, py + 180, 15);
  } else {
    const r = L.result;
    const s = slotScreen(r.slot);
    if (r.ok) {
      outlinedText("Perfect! ✨", px + 140, py + 60, 34, "#80ed99");
      outlinedText(`${placedCount()} of ${SLOTS.length} on the tree`, px + 140, py + 105, 18);
      if (L.t < 40) for (let i = 0; i < 2; i++) L.particles.push({ x: s.x, y: s.y, vx: (Math.random() - 0.5) * 6, vy: (Math.random() - 0.5) * 6, life: 30, color: "#ffd60a", size: 3 });
    } else {
      outlinedText("Oops!", px + 140, py + 45, 34, "#ff8fab");
      outlinedText("That's not where it goes.", px + 140, py + 85, 17);
      outlinedText("It goes in the green circle.", px + 140, py + 108, 15, "#80ed99");
      outlinedText("You'll get another go later!", px + 140, py + 130, 15);
      // the decoration falls and breaks
      if (L.t < 45) drawDecor(L.award, s.x, s.y + L.t * L.t * 0.12, 1.12);
      else if (L.t === 45) for (let i = 0; i < 12; i++) L.particles.push({ x: s.x, y: GROUND_Y + 20, vx: (Math.random() - 0.5) * 8, vy: -Math.random() * 6, life: 40, color: "#ced4da", size: 3 });
    }
    if (L.t > 50) outlinedText("Press Space or tap to keep going", px + 140, py + 178, 14, "#ffd60a");
  }
  for (const pt of L.particles) { ctx.fillStyle = pt.color; ctx.fillRect(pt.x, pt.y, pt.size, pt.size); }
  drawSnowfall(L.frame + L.t);
  drawGoal();
}

function draw() {
  ctx.clearRect(0, 0, W, H);
  if (mode === "title") {
    drawSky(titleT * 0.5, titleT);
    const sample = {};
    (save ? save.target : ["star", "red", "gold", "blue", "cane", "bell", "purple", "ginger", "snowflake", "red", "gold", "blue"]).forEach((d, i) => { sample[i] = d; });
    drawTree(W / 2, GROUND_Y + 10, 1, sample, { lights: true, t: titleT });
    drawSnowfall(titleT);
    return;
  }
  if (mode === "intro") {
    drawSky(0, L.t);
    const goal = {};
    save.target.forEach((d, i) => { goal[i] = d; });
    drawTree(W / 2, GROUND_Y + 10, 1.05, goal, { t: L.t });
    outlinedText("Decorate the tree to look like this!", W / 2, 34, 28, "#ffd60a");
    outlinedText("You'll see this picture in the corner while you play.", W / 2, 66, 17);
    if (Math.floor(L.t / 30) % 2 === 0) outlinedText("Press Space or tap to start", W / 2, H - 22, 20, "#ffd60a");
    drawSnowfall(L.t);
    return;
  }
  if (mode === "finished") {
    drawSky(0, L.t);
    drawTree(W / 2, GROUND_Y + 10, 1.05, save.placed, { lights: true, t: L.t });
    outlinedText("You did it! 🎄", W / 2, 40, 40, "#ffd60a");
    outlinedText("The tree looks just like the picture. Merry Christmas!", W / 2, 80, 20);
    if (L.t % 8 === 0) L.particles.push({ x: Math.random() * W, y: -10, vx: (Math.random() - 0.5) * 2, vy: 1, life: 200, color: ["#ff4d6d", "#ffd60a", "#4cc9f0", "#80ed99"][Math.floor(Math.random() * 4)], size: 5 });
    for (const pt of L.particles) { ctx.fillStyle = pt.color; ctx.fillRect(pt.x, pt.y, pt.size, pt.size); }
    drawSnowfall(L.t);
    return;
  }
  if (mode === "place" || mode === "result") drawPlaceScene();
  else drawRun();
  if (paused) {
    ctx.fillStyle = "rgba(0,0,0,0.35)"; ctx.fillRect(0, 0, W, H);
    outlinedText("Paused", W / 2, 190, 56, "#ffd60a");
    outlinedText("Press Resume or P to keep going", W / 2, 240, 20);
  }
}

// ================= MAIN LOOP (60 updates a second) =================
const STEP = 1000 / 60;
let last = 0, acc = 0;
function frame(ts) {
  if (!last) last = ts;
  acc += Math.min(ts - last, 250);
  last = ts;
  while (acc >= STEP) { update(); acc -= STEP; }
  draw();
  requestAnimationFrame(frame);
}

const click = (fn) => (e) => { Sound.init(); e.currentTarget.blur(); fn(); };
$("new-btn").addEventListener("click", click(newGame));
continueBtn.addEventListener("click", click(() => (placedCount() ? startLevel(save.level) : showIntro())));
$("retry-btn").addEventListener("click", click(() => startLevel(L.n)));
$("menu-btn").addEventListener("click", click(showMenu));
$("menu-btn2").addEventListener("click", click(showMenu));
$("again-btn").addEventListener("click", click(newGame));
pauseBtn.addEventListener("click", click(() => setPaused(!paused)));
$("restart-btn").addEventListener("click", click(() => { if (L && L.n) startLevel(L.n); }));

showMenu();
requestAnimationFrame(frame);
