// Christmas Tree Dilemma
// Each level: drag the Christmas tree home on your sled, then fly the sleigh and grab
// the present. Open it, and put the decoration in the right spot so the tree ends up
// looking exactly like the goal picture. 80 levels, and they keep getting harder.

// ================= SETTINGS (fun to tweak!) =================
const SETTINGS = {
  maxEnergy: 100,
  halfHit: 50,          // blue baubles and leaf piles take half your energy
  jumpPower: 14.5,
  gravity: 0.8,
  sprintBoost: 1.4,     // speed while holding →
  stumbleSlow: 0.45,
  stumbleFrames: 35,
  hurtFrames: 70,
  shieldFrames: 100,    // safe time after a heart saves you
  pickupEnergy: 15,     // each star or water drop
  heartEvery: 5,        // collect 5 stars/water drops (mixed) for a heart
  maxHearts: 3,
  sleighLift: 0.55,
  sleighFall: 0.5,
  maxLevel: 80,
};

// The decorations: six bauble colours (easy to mix up!) and six other kinds. The star goes on top.
const DECOR_TYPES = ["red", "blue", "gold", "purple", "green", "pink", "cane", "bell", "ginger", "snowflake", "stocking", "holly"];
const DECOR_NAMES = {
  star: "gold star", red: "red bauble", blue: "blue bauble", gold: "gold bauble", purple: "purple bauble",
  green: "green bauble", pink: "pink bauble", cane: "candy cane", bell: "silver bell", ginger: "gingerbread man",
  snowflake: "snowflake", stocking: "stocking", holly: "holly",
};

// 30 spots on the tree: the star, then rows of decorations getting wider towards the bottom
const SLOTS = (() => {
  const slots = [{ x: 0, y: -305 }];
  const rows = [[-268, 2], [-238, 3], [-205, 4], [-172, 4], [-140, 5], [-108, 5], [-74, 6]];
  rows.forEach(([y, n], r) => {
    const hw = (135 * (y + 300)) / 260;
    const gap = Math.min(38, (2 * hw * 0.85) / Math.max(1, n - 1));
    for (let i = 0; i < n; i++) slots.push({ x: (i - (n - 1) / 2) * gap + (r % 2 ? 4 : -4), y });
  });
  return slots;
})();

const ramp = (n, k) => 1 - Math.exp(-(n - 1) / k);
// After level 80, if the tree still isn't finished, you keep going on bonus levels (as hard as level 80)
const levelName = (n) => (n <= SETTINGS.maxLevel ? `Level ${n} of ${SETTINGS.maxLevel}` : `Bonus level ${n - SETTINGS.maxLevel}`);
function levelConfig(n) {
  const m = Math.min(n, SETTINGS.maxLevel);
  return {
    speed: 6 + 6 * ramp(m, 20),
    length: 3600 + Math.min(m - 1, 30) * 120,
    redChance: 0.15 + 0.35 * ramp(m, 18),     // of the baubles, how many are red
    hangChance: 0.1 + 0.25 * ramp(m, 15),     // baubles hanging at head height (duck!)
    leavesChance: 0.2,
    calendarChance: 0.15 + 0.15 * ramp(m, 15),
    groupChance: m === 1 ? 0 : 0.45 * ramp(m, 12),
    gapVariety: 0.9 - 0.7 * ramp(m, 15),
    gapTight: 0.15 * ramp(m, 18),
    pickupChance: 0.4,
  };
}
function flightConfig(n) {
  const m = Math.min(n, SETTINGS.maxLevel);
  return {
    speed: 5.5 + 4.5 * ramp(m, 20),
    length: 2600 + Math.min(m - 1, 30) * 60,
    gateChance: 0.2 + 0.6 * ramp(m, 15),      // walls of baubles with a gap to fly through
    gap: 175 - 45 * ramp(m, 20),
    redChance: 0.3 + 0.4 * ramp(m, 15),
  };
}

// ================= SETUP =================
const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const W = canvas.width;
const H = canvas.height;
const GROUND_Y = 380;
const PLAYER_X = 210;
const SLEIGH_X = 200;
const TEXT_FONT = '"Trebuchet MS","Comic Sans MS",sans-serif';
const OUTLINE = "#1a0f2e";
const $ = (id) => document.getElementById(id);
const startScreen = $("start-screen"), failScreen = $("fail-screen"), winScreen = $("win-screen");
const controls = $("controls"), pauseBtn = $("pause-btn"), continueBtn = $("continue-btn");

// ================= SAVED PROGRESS =================
let save = null;
function loadSave() {
  try {
    const s = JSON.parse(localStorage.getItem("ctd-save2"));
    return s && s.target && s.target.length === SLOTS.length ? s : null;
  } catch (e) { return null; }
}
function storeSave() { if (demo) return; try { localStorage.setItem("ctd-save2", JSON.stringify(save)); } catch (e) {} }
// The how-to-play demo (see further down). While it runs it uses its own pretend save.
let demo = null;      // { attract: true for the silent preview on the title screen, realSave }
let demoKeys = null;  // the buttons the demo is "pressing"
let solving = false;  // true while the demo works out its moves
save = loadSave();

function makeTarget() {
  // each decoration at least twice, plus a few extra, shuffled into the 29 spots under the star
  const list = [...DECOR_TYPES, ...DECOR_TYPES];
  while (list.length < SLOTS.length - 1) list.push(DECOR_TYPES[Math.floor(Math.random() * DECOR_TYPES.length)]);
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return ["star", ...list];
}
const placedCount = () => Object.keys(save.placed).length;
const emptySlots = () => SLOTS.map((_, i) => i).filter((i) => save.placed[i] === undefined);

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
  ready() { return this.ctx && !this.muted && !solving && !(demo && demo.attract); },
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
  pop() { if (!this.ready()) return; this.tone(900, 300, 0, 0.12, "square", 0.08); this.noise(0, 0.15, 0.4, "highpass", 3000, 1500); },
  crash() { if (!this.ready()) return; this.noise(0, 0.5, 0.5, "highpass", 4000, 800); this.tone(300, 60, 0, 0.4, "sawtooth", 0.15); },
  rustle() { if (!this.ready()) return; this.noise(0, 0.3, 0.3, "bandpass", 2500, 900); },
  heart() { if (!this.ready()) return; [784, 988, 1175, 1568].forEach((f, i) => this.tone(f, f, i * 0.06, 0.35, "triangle", 0.12)); },
  bells() { if (!this.ready()) return; for (let i = 0; i < 6; i++) this.tone(2400 + (i % 2) * 300, 2400, i * 0.07, 0.12, "sine", 0.05); },
  win() { if (!this.ready()) return; [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => this.tone(f, f, i * 0.12, 0.4, "triangle", 0.12)); },
};

// ================= THE SONG =================
// "Oh Christmas trees, oh Christmas trees, dodge the bad of Christmas trees..."
// sung by a synth voice to the tune of "O Christmas Tree" (a very old tune, free for anyone to use).
// Press N to turn it on or off.
const BPM = 112, BEAT = 60 / BPM;
const NOTE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const freq = (n) => 440 * 2 ** ((NOTE[n[0]] + 12 * (Number(n.slice(-1)) + 1) - 69) / 12);
// How each word sounds: [start sound, vowel, end sound]
const VOWELS = { o: [500, 900, 2400], i: [380, 1900, 2700], a: [800, 1250, 2600], ee: [300, 2250, 3000], uh: [600, 1150, 2500] };
const SYL = {
  oh: ["", "o", ""], christ: ["k", "i", "s"], mas: ["m", "a", "s"], trees: ["t", "ee", "z"],
  dodge: ["d", "o", "j"], the: ["th", "uh", ""], bad: ["b", "a", "d"], of: ["", "uh", "v"],
};
// [word, note, beats]
const SONG = [
  ["oh", "G4", 1], ["christ", "C5", 1.5], ["mas", "C5", 0.5], ["trees", "C5", 2],
  ["oh", "D5", 1], ["christ", "E5", 1.5], ["mas", "E5", 0.5], ["trees", "E5", 2],
  ["dodge", "E5", 1], ["the", "D5", 0.5], ["bad", "E5", 0.5], ["of", "F5", 1], ["christ", "B4", 1], ["mas", "D5", 1], ["trees", "C5", 2],
  ["dodge", "G5", 1], ["the", "G5", 0.5], ["bad", "E5", 0.5], ["of", "A5", 1], ["christ", "G5", 1], ["mas", "F5", 1], ["trees", "F5", 2],
  ["christ", "E5", 1], ["mas", "D5", 1], ["trees", "C5", 3], [null, null, 2],
];
const BASS = ["C3", "C3", "G2", "C3", "F2", "G2", "C3", "G2", "F2", "G2", "C3"];

const Music = {
  enabled: true, playing: false, timer: null, out: null, i: 0, next: 0, beat: 0,
  start() {
    const c = Sound.ctx;
    if (!c || this.playing) return;
    this.playing = true; this.i = 0; this.beat = 0; this.next = c.currentTime + 0.1;
    this.out = c.createGain(); this.out.gain.value = 0.5; this.out.connect(c.destination);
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
    this.out.gain.setTargetAtTime(on ? 0.5 : 0, c.currentTime, 0.03);
    while (this.next < c.currentTime + 0.15) {
      const [word, note, beats] = SONG[this.i];
      const dur = beats * BEAT;
      if (on) {
        if (word) {
          const [onset, vowel, coda] = SYL[word];
          this.voice(onset, vowel, coda, freq(note), this.next, dur * 0.92);
          Sound.tone(freq(note) * 2, freq(note) * 2, this.next - c.currentTime, 0.12, "sine", 0.025, this.out); // little bell sparkle
        }
        // bass on every third beat
        for (let b = Math.ceil(this.beat / 3) * 3; b < this.beat + beats; b += 3) {
          const bass = BASS[Math.floor(b / 3) % BASS.length];
          Sound.tone(freq(bass), freq(bass), this.next - c.currentTime + (b - this.beat) * BEAT, BEAT * 1.5, "triangle", 0.16, this.out);
        }
      }
      this.next += dur;
      this.beat += beats;
      this.i = (this.i + 1) % SONG.length;
      if (this.i === 0) this.beat = 0;
    }
  },
  noiseAt(t, dur, vol, type, f) {
    const c = Sound.ctx;
    const s = c.createBufferSource(); s.buffer = Sound.noiseBuf; s.loop = true;
    const fl = c.createBiquadFilter(); fl.type = type; fl.frequency.value = f;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(fl).connect(g).connect(this.out);
    s.start(t); s.stop(t + dur + 0.02);
  },
  // A singing voice: a buzzy tone shaped by vowel filters, with little noises for the consonants
  voice(onset, vowel, coda, f0, t, dur) {
    const c = Sound.ctx;
    const V = VOWELS[vowel];
    const codaDur = coda ? Math.min(0.13, dur * 0.3) : 0;
    const vStart = t + (onset && onset !== "m" ? 0.035 : 0);
    const vEnd = Math.max(vStart + 0.06, t + dur - codaDur);
    // start sounds
    if (onset === "k") this.noiseAt(t, 0.045, 0.3, "bandpass", 2200);
    else if (onset === "t") this.noiseAt(t, 0.035, 0.3, "highpass", 4000);
    else if (onset === "d") this.noiseAt(t, 0.025, 0.2, "bandpass", 1600);
    else if (onset === "b") this.noiseAt(t, 0.02, 0.25, "lowpass", 800);
    else if (onset === "th") this.noiseAt(t, 0.05, 0.12, "highpass", 3200);
    // the sung vowel
    const src = c.createOscillator();
    src.type = "sawtooth";
    src.frequency.setValueAtTime(f0, vStart);
    const vib = c.createOscillator(); vib.frequency.value = 5.5;
    const vibAmt = c.createGain();
    vibAmt.gain.setValueAtTime(0, vStart);
    vibAmt.gain.linearRampToValueAtTime(f0 * 0.014, vEnd);
    vib.connect(vibAmt).connect(src.frequency);
    const env = c.createGain();
    env.connect(this.out);
    const formants = [[V[0], 4, 1.4], [V[1], 5, 0.9], [V[2], 8, 0.3]].map(([fr, q, gn]) => {
      const bp = c.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.setValueAtTime(fr, vStart); bp.Q.value = q;
      const g = c.createGain(); g.gain.value = gn;
      src.connect(bp).connect(g).connect(env);
      return bp;
    });
    const dry = c.createBiquadFilter(); dry.type = "lowpass"; dry.frequency.value = 1600;
    const dryG = c.createGain(); dryG.gain.value = 0.12;
    src.connect(dry).connect(dryG).connect(env);
    const v = 0.45;
    env.gain.setValueAtTime(0.0001, vStart);
    if (onset === "m") {
      // "m": a short hum before the vowel opens up
      env.gain.exponentialRampToValueAtTime(v * 0.45, vStart + 0.015);
      env.gain.setValueAtTime(v * 0.45, vStart + 0.05);
      env.gain.exponentialRampToValueAtTime(v, vStart + 0.09);
      formants[0].frequency.setValueAtTime(270, vStart);
      formants[0].frequency.setValueAtTime(270, vStart + 0.05);
      formants[0].frequency.exponentialRampToValueAtTime(V[0], vStart + 0.09);
    } else {
      env.gain.exponentialRampToValueAtTime(v, vStart + 0.025);
    }
    env.gain.setValueAtTime(v, Math.max(vStart + 0.09, vEnd - 0.04));
    env.gain.exponentialRampToValueAtTime(0.0001, vEnd);
    src.start(vStart); vib.start(vStart);
    src.stop(vEnd + 0.05); vib.stop(vEnd + 0.05);
    // end sounds
    if (coda === "s") this.noiseAt(vEnd - 0.01, codaDur, 0.2, "highpass", 5000);
    else if (coda === "z") this.noiseAt(vEnd - 0.01, codaDur, 0.13, "highpass", 4500);
    else if (coda === "j") this.noiseAt(vEnd - 0.01, codaDur, 0.2, "bandpass", 2600);
    else if (coda === "d") this.noiseAt(vEnd, 0.03, 0.2, "bandpass", 1600);
    else if (coda === "v") this.noiseAt(vEnd - 0.01, codaDur, 0.08, "lowpass", 1500);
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
  if (demo && demo.attract) return; // the preview behind the title screen ignores keys
  if (k === "p" || k === "escape") setPaused(!paused);
  if (demo) return;
  if (mode === "intro" && L.t > 20 && (k === " " || k === "enter")) startLevel(save.level);
  else if (mode === "place") placeKey(k);
  else if ((mode === "result" || mode === "missed") && L.t > 50 && (k === " " || k === "enter")) afterMessage();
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
  if (mode === "intro" && L.t > 20) return startLevel(save.level);
  if (mode === "place") return placeAt(pt.x, pt.y);
  if ((mode === "result" || mode === "missed") && L.t > 50) return afterMessage();
  pointers.set(e.pointerId, pt.half && mode !== "flying" ? "duck" : "jump");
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
const wantJump = () => (demoKeys ? !!demoKeys.jump : anyKey(" ", "arrowup", "w") || touching("jump"));
const wantDuck = () => (demoKeys ? !!demoKeys.duck : anyKey("arrowdown", "s") || touching("duck"));
const wantSprint = () => (demoKeys ? false : anyKey("arrowright", "d"));

// ================= GAME STATE =================
// title | intro | playing | takeoff | flying | missed | unwrap | place | result | fail | finished
let mode = "title";
let L = null;
let paused = false;
let titleT = 0;
const PAUSABLE = ["playing", "takeoff", "flying", "unwrap"];

function setPaused(on) {
  paused = on && PAUSABLE.includes(mode);
  pauseBtn.textContent = paused ? "▶ Resume" : "⏸ Pause";
  if (paused) for (const k in keys) keys[k] = false;
}
function hideOverlays() { for (const o of [startScreen, failScreen, winScreen]) o.classList.add("hidden"); }
function stopDemo() {
  if (!demo) return;
  save = demo.realSave;
  demo = null;
  demoKeys = null;
}
function showMenu() {
  stopDemo();
  hideOverlays();
  mode = "title";
  L = null;
  setPaused(false);
  controls.classList.add("hidden");
  const canContinue = save && placedCount() < SLOTS.length;
  continueBtn.classList.toggle("hidden", !canContinue);
  if (canContinue) continueBtn.textContent = `Continue (level ${save.level}, ${placedCount()}/${SLOTS.length} on the tree)`;
  startScreen.classList.remove("hidden");
  startDemo(true); // the moving preview behind the title screen
}
function newGame() {
  stopDemo();
  save = { target: makeTarget(), placed: {}, level: 1, hearts: 0, stars: 0, waters: 0 };
  storeSave();
  showIntro();
}
function showIntro() {
  hideOverlays();
  controls.classList.add("hidden");
  L = { t: 0, frame: 0, particles: [], texts: [] };
  mode = "intro";
}

function startLevel(n, preset = null) {
  if (!preset) stopDemo();
  hideOverlays();
  const cfg = preset ? preset.cfg : levelConfig(n);
  save.level = n;
  storeSave();
  L = {
    n, cfg, phase: "ground",
    distance: 0, frame: 0, t: 0,
    energy: SETTINGS.maxEnergy, hurt: 0, stumble: 0, shield: 0,
    player: { y: GROUND_Y, vy: 0, onGround: true, ducking: false, board: null },
    ...(preset ? structuredClone(preset.world) : generateGround(cfg, n)),
    demoFlight: preset ? preset.flight : null,
    particles: [], texts: [],
    startSave: { hearts: save.hearts, stars: save.stars, waters: save.waters },
  };
  mode = "playing";
  setPaused(false);
  controls.classList.toggle("hidden", !!(demo && demo.attract));
}

function startFlight() {
  L.phase = "flight";
  L.flight = L.demoFlight ? L.demoFlight.cfg : flightConfig(L.n);
  L.flyDist = 0;
  L.frame = 0;
  L.t = 0;
  L.sleigh = { y: 200, vy: 0 };
  L.energy = Math.max(L.energy, 50);
  L.hurt = 0;
  L.shield = 0;
  Object.assign(L, L.demoFlight ? structuredClone(L.demoFlight.world) : generateFlight(L.flight));
  L.particles = [];
  L.texts = [];
  L.flightSave = { hearts: save.hearts, stars: save.stars, waters: save.waters, energy: L.energy };
  mode = "flying";
  setPaused(false);
  controls.classList.toggle("hidden", !!(demo && demo.attract));
  Sound.bells();
}

// ================= LEVEL BUILDING =================
function bauble(color, x, hang = false) {
  return hang ? { type: "bauble", color, x, y: 330, r: 14, hang: true } : { type: "bauble", color, x, y: GROUND_Y - 16, r: 16, hang: false };
}

function generateGround(cfg, n) {
  const obs = [], calendars = [], pickups = [];
  const air = 38 * cfg.speed * SETTINGS.sprintBoost;
  const color = () => (Math.random() < cfg.redChance ? "red" : "blue");
  let x = 900;
  while (x < cfg.length - 600) {
    const r = Math.random();
    if (r < cfg.calendarChance) {
      // a staircase of wobbly advent calendars, with red baubles underneath
      const tiers = n >= 5 && Math.random() < 0.5 ? 3 : 2;
      const w = 160, heights = [80, 150, 215];
      for (let t = 0; t < tiers; t++) calendars.push({ x: x + t * (w + 40), y: GROUND_Y - heights[t], w, wobble: 0, day: 1 + Math.floor(Math.random() * 24) });
      const c2 = calendars[calendars.length - tiers + 1];
      const count = n >= 8 ? 3 : 2;
      for (let k = 0; k < count; k++) obs.push(bauble("red", c2.x + 15 + k * 35));
      const top = calendars[calendars.length - 1];
      pickups.push({ kind: "star", x: top.x + top.w / 2, y: top.y - 70, taken: false });
      x = top.x + top.w + 60;
    } else if (r < cfg.calendarChance + cfg.leavesChance) {
      obs.push({ type: "leaves", x });
    } else {
      const hang = Math.random() < cfg.hangChance;
      const count = Math.random() < cfg.groupChance ? (hang ? 3 : 2) : 1;
      const spacing = hang ? 40 : 36;
      for (let k = 0; k < count; k++) obs.push(bauble(color(), x + k * spacing, hang));
      x += (count - 1) * spacing;
    }
    const gap = (air * (1 - cfg.gapTight) + 150) * (1 + Math.random() * cfg.gapVariety);
    if (Math.random() < cfg.pickupChance) {
      const kind = Math.random() < 0.5 ? "star" : "water";
      pickups.push({ kind, x: x + gap / 2, y: Math.random() < 0.5 ? GROUND_Y - 95 : GROUND_Y - 24, taken: false });
    }
    x += gap;
  }
  return { obs, calendars, pickups };
}

function generateFlight(fc) {
  const flyObs = [], flyPickups = [];
  const presentX = fc.length * (0.55 + Math.random() * 0.2);
  const present = { x: presentX, y: 90 + Math.random() * (GROUND_Y - 190), got: false };
  let x = 650, c = 200;
  while (x < fc.length - 250) {
    if (Math.abs(x - presentX) < 160) { x += 120; continue; } // keep the present reachable
    const color = () => (Math.random() < fc.redChance ? "red" : "blue");
    if (Math.random() < fc.gateChance) {
      const lo = 60 + fc.gap / 2 - 20, hi = GROUND_Y - 30 - fc.gap / 2 + 20;
      c = Math.max(lo, Math.min(hi, c + (Math.random() - 0.5) * 220));
      for (let y = 30; y <= GROUND_Y - 10; y += 34) if (Math.abs(y - c) > fc.gap / 2) flyObs.push({ x, y, r: 15, color: color() });
    } else {
      const count = 1 + Math.floor(Math.random() * 2);
      for (let k = 0; k < count; k++) flyObs.push({ x: x + k * 60, y: 60 + Math.random() * (GROUND_Y - 110), r: 15, color: color() });
    }
    if (Math.random() < 0.35) flyPickups.push({ kind: Math.random() < 0.5 ? "star" : "water", x: x + fc.speed * 30, y: 70 + Math.random() * (GROUND_Y - 130), taken: false });
    x += fc.speed * 45 + Math.random() * fc.speed * 25;
  }
  return { flyObs, flyPickups, present };
}

// ================= UPDATE =================
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, k) => a + (b - a) * k;
const easeOut = (k) => 1 - (1 - k) ** 3;
function boxesTouch(a, b) { return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y; }
function circleHitsBox(cx, cy, r, b) {
  const nx = clamp(cx, b.x, b.x + b.w), ny = clamp(cy, b.y, b.y + b.h);
  return (cx - nx) ** 2 + (cy - ny) ** 2 < r * r;
}
function kidBox(p) { const h = p.ducking ? 24 : 44; return { x: PLAYER_X - 11, y: p.y - h, w: 22, h }; }
function sledBox(p) { return { x: PLAYER_X - 86, y: p.y - 26, w: 60, h: 24 }; }
function sleighBox(s) { return { x: SLEIGH_X - 52, y: s.y - 26, w: 100, h: 40 }; }
// Only the kid's body gets hurt. The sled, the sleigh and the tree can touch things safely.
function riderBox(s) { return { x: SLEIGH_X + 15, y: s.y - 54, w: 22, h: 50 }; }

function floatText(text, x, y, color = "white") { L.texts.push({ text, x, y, color, life: 70 }); }
function burst(x, y, color, count, power = 4) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2, s = Math.random() * power + 1;
    L.particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 2, life: 30 + Math.random() * 20, color, size: 2 + Math.random() * 4 });
  }
}

// Stars and water drops: energy, and every 5th one gives a heart
function collect(kind, x, y) {
  save[kind === "star" ? "stars" : "waters"]++;
  L.energy = Math.min(SETTINGS.maxEnergy, L.energy + SETTINGS.pickupEnergy);
  burst(x, y, kind === "star" ? "#ffe94d" : "#4dd2ff", 10, 3);
  Sound.ring();
  if ((save.stars + save.waters) % SETTINGS.heartEvery === 0 && save.hearts < SETTINGS.maxHearts) {
    save.hearts++;
    floatText("+1 ❤️", x, y - 30, "#ff6fa8");
    Sound.heart();
  }
}

// Getting hit. "all" = red bauble (all your energy), "half" = blue bauble or leaves
function hit(kind, x, y, color) {
  burst(x, y, color, 16);
  if (kind === "all") {
    if (save.hearts > 0) {
      save.hearts--;
      L.shield = SETTINGS.shieldFrames;
      floatText("Saved by a ❤️!", x + 40, y - 40, "#ff6fa8");
      Sound.heart();
      return;
    }
    L.energy = 0;
    Sound.crash();
  } else {
    L.energy -= SETTINGS.halfHit;
    L.hurt = SETTINGS.hurtFrames;
    L.stumble = SETTINGS.stumbleFrames;
    Sound.pop();
  }
  if (L.energy <= 0) {
    if (save.hearts > 0) {
      save.hearts--;
      L.energy = SETTINGS.halfHit;
      L.shield = SETTINGS.shieldFrames;
      floatText("Saved by a ❤️!", x + 40, y - 40, "#ff6fa8");
      return;
    }
    L.energy = 0;
    fail();
  }
}

function fail() {
  if (solving) { mode = "fail"; return; } // the demo is just trying moves out: this one doesn't work
  if (demo) return endDemo();
  mode = "fail";
  controls.classList.add("hidden");
  $("fail-msg").textContent = L.phase === "flight"
    ? `Your sleigh hit too many baubles. Try the flight again!`
    : `You ran out of energy on level ${L.n}. Try again!`;
  failScreen.classList.remove("hidden");
}
function retry() {
  hideOverlays();
  if (L.phase === "flight") {
    Object.assign(save, { hearts: L.flightSave.hearts, stars: L.flightSave.stars, waters: L.flightSave.waters });
    L.energy = SETTINGS.maxEnergy;
    startFlight();
  } else {
    Object.assign(save, L.startSave);
    startLevel(L.n);
  }
}

function updateGround() {
  L.frame++;
  const p = L.player, cfg = L.cfg;
  let speed = cfg.speed;
  if (wantSprint()) speed *= SETTINGS.sprintBoost;
  if (L.stumble > 0) { speed *= SETTINGS.stumbleSlow; L.stumble--; }
  L.distance += speed;
  if (L.hurt > 0) L.hurt--;
  if (L.shield > 0) L.shield--;

  if (p.onGround && wantJump()) { p.vy = -SETTINGS.jumpPower; p.onGround = false; Sound.jump(); }
  p.ducking = p.onGround && wantDuck();
  p.vy += SETTINGS.gravity + (!p.onGround && wantDuck() ? 1.2 : 0);
  let newY = p.y + p.vy, landed = false, board = null;
  if (p.vy >= 0) {
    let best = Infinity;
    for (const c of L.calendars) {
      const sx = c.x - L.distance + PLAYER_X;
      if (PLAYER_X + 14 < sx || PLAYER_X - 14 > sx + c.w) continue;
      if (p.y <= c.y + 0.5 && newY >= c.y && c.y < best) { best = c.y; board = c; }
    }
    if (best < Infinity) { newY = best; landed = true; }
  }
  if (newY >= GROUND_Y) { newY = GROUND_Y; landed = true; board = null; }
  p.y = newY;
  if (landed) {
    if (!p.onGround) burst(PLAYER_X - 40, p.y, "#ffffff", 6, 2);
    p.vy = 0;
    p.onGround = true;
  } else p.onGround = false;
  // advent calendars wobble when you land on them
  if (board && board !== p.board) { board.wobble = 1; Sound.jump(); }
  if (board) board.wobble = Math.max(board.wobble, 0.3);
  p.board = board;
  for (const c of L.calendars) if (c.wobble > 0) c.wobble = c.wobble < 0.01 ? 0 : c.wobble * 0.965;

  const boxes = [kidBox(p), sledBox(p)];
  if (L.shield <= 0) {
    for (const o of L.obs) {
      if (o.hit) continue;
      const sx = o.x - L.distance + PLAYER_X;
      if (sx < PLAYER_X - 140 || sx > PLAYER_X + 60) continue;
      let touched;
      const body = boxes[0]; // just the kid
      if (o.type === "leaves") touched = boxesTouch(body, { x: sx - 26, y: GROUND_Y - 20, w: 52, h: 20 });
      else touched = circleHitsBox(sx, o.y, o.r * 0.85, body);
      if (!touched) continue;
      if (o.type === "bauble" && o.color === "red") { o.hit = true; hit("all", sx, o.y, "#ff2e4d"); }
      else {
        if (L.hurt > 0) continue;
        o.hit = true;
        if (o.type === "leaves") { hit("half", sx, GROUND_Y - 10, "#2fbf71"); Sound.rustle(); floatText("Prickly!", PLAYER_X + 30, p.y - 80, "#7dff9b"); }
        else hit("half", sx, o.y, "#3d8bff");
      }
      if (mode !== "playing") return;
    }
  }
  for (const pk of L.pickups) {
    if (pk.taken) continue;
    const sx = pk.x - L.distance + PLAYER_X;
    if (Math.abs(sx - PLAYER_X) > 60) continue;
    if (boxes.some((b) => circleHitsBox(sx, pk.y, 15, b))) { pk.taken = true; collect(pk.kind, sx, pk.y); }
  }
  if (L.distance >= cfg.length) {
    L.distance = cfg.length;
    L.t = 0;
    mode = "takeoff";
    Sound.bells();
  }
}

function updateTakeoff() {
  L.t++;
  if (L.t >= 80) startFlight();
}

function updateFlying() {
  L.frame++;
  const s = L.sleigh, fc = L.flight;
  L.flyDist += fc.speed;
  if (L.hurt > 0) L.hurt--;
  if (L.shield > 0) L.shield--;
  if (wantJump()) s.vy -= SETTINGS.sleighLift; else s.vy += SETTINGS.sleighFall;
  s.vy = clamp(s.vy, -6.5, 6.5);
  s.y += s.vy;
  if (s.y < 40) { s.y = 40; s.vy = 0; }
  if (s.y > GROUND_Y - 30) { s.y = GROUND_Y - 30; s.vy = 0; }
  if (L.frame % 4 === 0) L.particles.push({ x: SLEIGH_X - 60, y: s.y + 10, vx: -2, vy: 0.3, life: 25, color: ["#ffe94d", "#ffffff", "#ff6fa8"][L.frame % 3], size: 3, float: true });

  const box = sleighBox(s);
  if (L.shield <= 0) {
    for (const o of L.flyObs) {
      if (o.hit) continue;
      const sx = o.x - L.flyDist + SLEIGH_X;
      if (Math.abs(sx - SLEIGH_X) > 90) continue;
      if (!circleHitsBox(sx, o.y, o.r * 0.85, riderBox(s))) continue;
      if (o.color === "blue" && L.hurt > 0) continue;
      o.hit = true;
      if (o.color === "red") hit("all", sx, o.y, "#ff2e4d");
      else { L.stumble = 0; hit("half", sx, o.y, "#3d8bff"); }
      if (mode !== "flying") return;
    }
  }
  for (const pk of L.flyPickups) {
    if (pk.taken) continue;
    const sx = pk.x - L.flyDist + SLEIGH_X;
    if (Math.abs(sx - SLEIGH_X) < 80 && circleHitsBox(sx, pk.y, 15, box)) { pk.taken = true; collect(pk.kind, sx, pk.y); }
  }
  const pr = L.present;
  if (!pr.got) {
    const sx = pr.x - L.flyDist + SLEIGH_X;
    if (Math.abs(sx - SLEIGH_X) < 90 && circleHitsBox(sx, pr.y, 22, box)) {
      pr.got = true;
      burst(sx, pr.y, "#ffe94d", 20, 5);
      floatText("Got the present! 🎁", SLEIGH_X + 80, pr.y - 30, "#ffe94d");
      Sound.unwrap();
    }
  }
  if (L.flyDist >= fc.length) {
    L.t = 0;
    if (pr.got) {
      L.award = nextAward();
      mode = "unwrap";
      Sound.unwrap();
    } else {
      mode = "missed";
      controls.classList.add("hidden");
    }
  }
}

// Which decoration is in the present: one that's still missing (the star comes last)
function nextAward() {
  const others = emptySlots().filter((i) => i !== 0);
  if (!others.length) return "star";
  return save.target[others[Math.floor(Math.random() * others.length)]];
}

function updateUnwrap() {
  L.t++;
  if (L.t >= 110) {
    mode = "place";
    L.t = 0;
    L.hover = null;
    L.sel = emptySlots().find((i) => i !== 0) ?? 0;
    controls.classList.add("hidden");
  }
}

// ---------- putting the decoration on the tree ----------
const BIG_TREE = { x: 280, y: 418, s: 1.15 };
function slotScreen(i, tree = BIG_TREE) { return { x: tree.x + SLOTS[i].x * tree.s, y: tree.y + SLOTS[i].y * tree.s }; }
function slotAt(x, y) {
  let best = null, bestD = 18;
  for (const i of emptySlots()) {
    const s = slotScreen(i);
    const d = Math.hypot(s.x - x, s.y - y);
    if (d < bestD) { best = i; bestD = d; }
  }
  return best;
}
function placeAt(x, y) { const i = slotAt(x, y); if (i !== null) choose(i); }
function placeKey(k) {
  const order = emptySlots();
  const idx = order.indexOf(L.sel);
  if (k === "arrowright") L.sel = order[(idx + 1) % order.length];
  else if (k === "arrowleft") L.sel = order[(idx - 1 + order.length) % order.length];
  else if (k === "arrowdown" || k === "arrowup") {
    // jump to the nearest empty spot in the row below / above
    const cur = SLOTS[L.sel];
    const dir = k === "arrowdown" ? 1 : -1;
    const cands = order.filter((i) => (SLOTS[i].y - cur.y) * dir > 5);
    if (cands.length) {
      const rowY = dir > 0 ? Math.min(...cands.map((i) => SLOTS[i].y)) : Math.max(...cands.map((i) => SLOTS[i].y));
      L.sel = cands.filter((i) => SLOTS[i].y === rowY).sort((a, b) => Math.abs(SLOTS[a].x - cur.x) - Math.abs(SLOTS[b].x - cur.x))[0];
    }
  } else if (k === " " || k === "enter") choose(L.sel);
}
function choose(i) {
  const ok = save.target[i] === L.award;
  L.result = { slot: i, ok };
  L.t = 0;
  if (ok) { save.placed[i] = L.award; Sound.correct(); }
  else { L.result.right = emptySlots().filter((j) => save.target[j] === L.award); Sound.wrong(); }
  save.level = L.n + 1;
  storeSave();
  mode = "result";
}
function afterMessage() {
  if (mode === "missed") {
    Object.assign(save, { hearts: L.flightSave.hearts, stars: L.flightSave.stars, waters: L.flightSave.waters });
    L.energy = L.flightSave.energy;
    return startFlight();
  }
  if (placedCount() >= SLOTS.length) {
    mode = "finished";
    L.t = 0;
    L.particles = [];
    controls.classList.add("hidden");
    winScreen.classList.remove("hidden");
    Sound.win();
  } else startLevel(L.n + 1);
}

function updateParticles() {
  if (!L || !L.particles) return;
  for (const pt of L.particles) { pt.x += pt.vx; pt.y += pt.vy; if (!pt.float) pt.vy += 0.25; pt.life--; }
  L.particles = L.particles.filter((pt) => pt.life > 0);
  for (const tx of L.texts) { tx.y -= 0.6; tx.life--; }
  L.texts = L.texts.filter((tx) => tx.life > 0);
}

function update() {
  titleT++;
  syncMusic();
  if (paused) return;
  if (demo && !solving && L && L.plan) { demoStep(); if (!demo) return; }
  if (mode === "playing") updateGround();
  else if (mode === "takeoff") updateTakeoff();
  else if (mode === "flying") updateFlying();
  else if (mode === "unwrap") updateUnwrap();
  else if (mode === "result" || mode === "missed") { L.t++; if (L.t > 280) afterMessage(); }
  else if (L) L.t++;
  updateParticles();
}
function syncMusic() {
  if (solving) return;
  const want = mode !== "title" && mode !== "fail" && !paused && !(demo && demo.attract);
  if (want && !Music.playing) Music.start();
  else if (!want && Music.playing) Music.stop();
}

// ================= HOW TO PLAY (a demo the game plays by itself) =================
const DEMO_CAPTIONS = [
  [0, 950, "Pull the tree to the sleigh!", "Jump: Space or ↑  (on a phone: tap the right side)"],
  [950, 1600, "🔵 Blue baubles take half your energy", "Jump over them!"],
  [1600, 2250, "Duck under hanging baubles", "Hold ↓  (on a phone: hold the left side)"],
  [2250, 2950, "🔴 Red baubles take ALL your energy!", "Never touch them"],
  [2950, 3550, "Prickly leaf piles take half", "Only your body counts. The sled is safe"],
  [3550, 4250, "Grab ⭐ stars and 💧 water for energy", "Every 5 gives you a ❤️ that saves you once"],
  [4250, 99999, "Jump up the wobbly advent calendars", "Then reach the sleigh!"],
];
const DEMO_STAGE_CAPTIONS = {
  takeoff: ["Into the sleigh!", "You and the tree fly together"],
  flying: ["Fly! Hold Space to go up", "Grab the 🎁 present, or you'll have to fly again"],
  unwrap: ["Open the present", "There's a decoration inside"],
  place: ["Put it in the right spot", "Look closely at the goal picture!"],
  result: ["Right spot: it goes on the tree", "Wrong spot: you lose it this round. Fill all 30 to win!"],
};
function currentDemoCaption() {
  if (DEMO_STAGE_CAPTIONS[mode]) return DEMO_STAGE_CAPTIONS[mode];
  const c = DEMO_CAPTIONS.find(([a, b]) => L.distance >= a && L.distance < b);
  return c ? [c[2], c[3]] : null;
}

function buildDemoLevel() {
  const cfg = { ...levelConfig(3), speed: 6, length: 5600 };
  const world = { obs: [], calendars: [], pickups: [] };
  world.obs.push(bauble("blue", 1150));
  world.obs.push(bauble("blue", 1800, true));
  world.obs.push(bauble("red", 2450));
  world.obs.push({ type: "leaves", x: 3150 });
  world.pickups.push({ kind: "water", x: 3700, y: GROUND_Y - 24, taken: false }, { kind: "star", x: 3880, y: GROUND_Y - 24, taken: false });
  world.calendars.push({ x: 4450, y: GROUND_Y - 80, w: 160, wobble: 0, day: 3 }, { x: 4650, y: GROUND_Y - 150, w: 160, wobble: 0, day: 14 });
  world.obs.push(bauble("red", 4665), bauble("red", 4700));
  const fcfg = { ...flightConfig(3), speed: 5.5, length: 1900 };
  const fworld = {
    flyObs: [{ x: 700, y: 140, r: 15, color: "blue" }, { x: 700, y: 330, r: 15, color: "red" }, { x: 1050, y: 90, r: 15, color: "red" }],
    flyPickups: [{ kind: "star", x: 880, y: 220, taken: false }],
    present: { x: 1350, y: 210, got: false },
  };
  return { cfg, world, flight: { cfg: fcfg, world: fworld } };
}

const actionKeys = (a) => ({ jump: a === 1, duck: a === 2 });
// Work out button presses that get through without getting hurt (and grab the present when flying)
function planPhase(from, to, acts, stepN) {
  const snap = () => ({ L: structuredClone(L), mode, save: structuredClone(save) });
  const load = (v) => { L = structuredClone(v.L); mode = v.mode; save = structuredClone(v.save); };
  const stack = [{ s: snap(), i: 0, via: null }];
  let tries = 0;
  while (stack.length && tries++ < 200000) {
    const top = stack[stack.length - 1];
    let order = acts;
    if (from === "flying") order = L.sleigh && L.sleigh.y > (L.present.got ? 200 : L.present.y) ? [1, 0] : [0, 1];
    if (top.i >= order.length) { stack.pop(); continue; }
    load(top.s);
    const a = order[top.i++];
    const energy = L.energy;
    for (let f = 0; f < stepN; f++) { demoKeys = actionKeys(a); update(); if (mode !== from) break; }
    if (mode === to) return [...stack.slice(1).map((n) => n.via), a].flatMap((x) => Array(stepN).fill(x));
    if (mode === from && L.energy >= energy) stack.push({ s: snap(), i: 0, via: a });
  }
  return null;
}

function startDemo(attract) {
  const realSave = demo ? demo.realSave : save;
  demo = { attract, realSave };
  if (!attract) hideOverlays();
  // a pretend game with a few decorations already on the tree
  const fake = { target: makeTarget(), placed: {}, level: 1, hearts: 0, stars: 0, waters: 0 };
  for (const i of [0, 2, 5, 9, 14, 17, 21, 26]) if (i !== 0) fake.placed[i] = fake.target[i];
  const preset = buildDemoLevel();
  save = structuredClone(fake);
  solving = true;
  startLevel(1, preset);
  const runPlan = planPhase("playing", "takeoff", [0, 2, 1], 4);
  while (mode === "takeoff") { demoKeys = {}; update(); }
  const flyPlan = mode === "flying" ? planPhase("flying", "unwrap", [0, 1], 3) : null;
  solving = false;
  demoKeys = null;
  save = structuredClone(fake);
  startLevel(1, preset);
  L.plan = { run: runPlan || [], fly: flyPlan || [] };
  L.runI = 0;
  L.flyI = 0;
  if (attract) { startScreen.classList.remove("hidden"); controls.classList.add("hidden"); }
}

function endDemo() {
  const attract = demo && demo.attract;
  stopDemo();
  if (attract) showMenu(); else showMenu();
}

// each frame of the demo: press the planned buttons, and do the decorating by itself
function demoStep() {
  if (mode === "playing") demoKeys = actionKeys(L.plan.run[L.runI++] || 0);
  else if (mode === "flying") demoKeys = actionKeys(L.plan.fly[L.flyI++] || 0);
  else demoKeys = {};
  if (mode === "place") {
    L.demoTarget = L.demoTarget ?? emptySlots().find((i) => save.target[i] === L.award);
    if (L.t > 90) { L.hover = L.demoTarget; }
    if (L.t > 120) choose(L.demoTarget);
  } else if (mode === "result" && L.t > 150) endDemo();
  else if (mode === "missed" || mode === "finished") endDemo();
}

// ================= DRAWING =================
const snow = Array.from({ length: 110 }, () => ({ x: Math.random() * W, y: Math.random() * H, r: 1 + Math.random() * 2.3, s: 0.5 + Math.random(), d: Math.random() * 6 }));
const stars = Array.from({ length: 70 }, () => ({ x: Math.random() * W, y: Math.random() * 230, r: Math.random() * 1.5 + 0.4 }));

function outlinedText(text, x, y, size, fill = "white", align = "center") {
  ctx.font = `bold ${size}px ${TEXT_FONT}`;
  ctx.textAlign = align;
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  ctx.lineWidth = Math.max(3, size / 6);
  ctx.strokeStyle = OUTLINE;
  ctx.strokeText(text, x, y);
  ctx.fillStyle = fill;
  ctx.fillText(text, x, y);
}
function roundRect(x, y, w, h, r) {
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, w, h, r); else ctx.rect(x, y, w, h);
}

// Bright Christmas night: deep purple up top, glowing pink near the hills
function drawSky(dist, t, groundOn = true) {
  const g = ctx.createLinearGradient(0, 0, 0, GROUND_Y);
  g.addColorStop(0, "#14063d");
  g.addColorStop(0.55, "#4b1fa8");
  g.addColorStop(1, "#ff5fa2");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  for (const s of stars) {
    ctx.fillStyle = `rgba(255,255,220,${0.55 + 0.45 * Math.sin(t * 0.06 + s.x)})`;
    ctx.fillRect(s.x, s.y, s.r * 2, s.r * 2);
  }
  // big glowing moon
  ctx.save();
  ctx.shadowColor = "#fff4b0"; ctx.shadowBlur = 30;
  ctx.fillStyle = "#fff8d6";
  ctx.beginPath(); ctx.arc(660, 72, 30, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  // snowy hills
  ctx.fillStyle = "#b9d7ff";
  ctx.beginPath(); ctx.moveTo(0, GROUND_Y);
  for (let x = 0; x <= W; x += 10) { const k = x + dist * 0.25; ctx.lineTo(x, GROUND_Y - 70 - 28 * Math.sin(k * 0.008) - 12 * Math.sin(k * 0.021)); }
  ctx.lineTo(W, GROUND_Y); ctx.fill();
  // bright pine trees with lights
  for (let i = 0; i < 9; i++) {
    const span = W + 200;
    const px = (((i * 130 - dist * 0.4) % span) + span) % span - 100;
    const py = GROUND_Y - 28;
    ctx.fillStyle = "#0f9d58";
    ctx.beginPath(); ctx.moveTo(px, py - 72); ctx.lineTo(px + 27, py); ctx.lineTo(px - 27, py); ctx.fill();
    ctx.fillStyle = "white";
    ctx.beginPath(); ctx.moveTo(px, py - 72); ctx.lineTo(px + 9, py - 48); ctx.lineTo(px - 9, py - 48); ctx.fill();
    ctx.fillStyle = ["#ffe94d", "#ff4d6d", "#4dd2ff"][(i + Math.floor(t / 20)) % 3];
    ctx.beginPath(); ctx.arc(px - 8, py - 22, 2.5, 0, Math.PI * 2); ctx.arc(px + 10, py - 12, 2.5, 0, Math.PI * 2); ctx.fill();
  }
  if (!groundOn) return;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, GROUND_Y, W, H - GROUND_Y);
  ctx.fillStyle = "#cfe3ff";
  ctx.fillRect(0, GROUND_Y, W, 6);
  ctx.fillStyle = "rgba(90,130,220,0.3)";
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
const BAUBLE_COLORS = {
  red: ["#ff8a8a", "#d90429"], blue: ["#8fd3ff", "#0057d9"], gold: ["#fff3a0", "#e0a800"],
  purple: ["#e3b5ff", "#8a2be2"], green: ["#a6ffb8", "#0b9e43"], pink: ["#ffc2e2", "#ff2d95"],
};
function drawDecor(type, x, y, s = 1) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  if (type === "star") {
    ctx.shadowColor = "#ffe94d"; ctx.shadowBlur = 12;
    ctx.fillStyle = "#ffe94d"; ctx.strokeStyle = "#b58900"; ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 8 : 19; ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
    ctx.closePath(); ctx.fill(); ctx.stroke();
  } else if (BAUBLE_COLORS[type]) {
    const c = BAUBLE_COLORS[type];
    ctx.fillStyle = "#c0c7d0"; ctx.fillRect(-3.5, -15, 7, 5);
    const g = ctx.createRadialGradient(-4, -4, 1, 0, 0, 12);
    g.addColorStop(0, c[0]); g.addColorStop(1, c[1]);
    ctx.fillStyle = g;
    ctx.strokeStyle = OUTLINE; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(0, 0, 11, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "rgba(255,255,255,0.7)";
    ctx.beginPath(); ctx.ellipse(-4, -4, 3, 2, -0.6, 0, Math.PI * 2); ctx.fill();
  } else if (type === "cane") {
    const path = () => { ctx.beginPath(); ctx.moveTo(2, 14); ctx.lineTo(2, -6); ctx.arc(-4, -6, 6, 0, Math.PI, true); };
    ctx.lineWidth = 8; ctx.strokeStyle = OUTLINE; path(); ctx.stroke();
    ctx.lineWidth = 6; ctx.strokeStyle = "white"; path(); ctx.stroke();
    ctx.strokeStyle = "#ff1744"; ctx.setLineDash([3.5, 3.5]); path(); ctx.stroke(); ctx.setLineDash([]);
  } else if (type === "bell") {
    ctx.fillStyle = "#e9eef5"; ctx.strokeStyle = OUTLINE; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(-3, -12); ctx.quadraticCurveTo(-10, -10, -10, 2); ctx.lineTo(-13, 8); ctx.lineTo(13, 8); ctx.lineTo(10, 2); ctx.quadraticCurveTo(10, -10, 3, -12); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#ffc400"; ctx.beginPath(); ctx.arc(0, 10, 3, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#ff1744"; ctx.fillRect(-4, -15, 8, 4);
  } else if (type === "ginger") {
    ctx.fillStyle = "#c46a1b"; ctx.strokeStyle = "#c46a1b";
    ctx.beginPath(); ctx.arc(0, -8, 6, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(0, 4, 6, 8, 0, 0, Math.PI * 2); ctx.fill();
    ctx.lineWidth = 4.5;
    ctx.beginPath(); ctx.moveTo(-5, 0); ctx.lineTo(-11, -3); ctx.moveTo(5, 0); ctx.lineTo(11, -3); ctx.moveTo(-3, 10); ctx.lineTo(-6, 15); ctx.moveTo(3, 10); ctx.lineTo(6, 15); ctx.stroke();
    ctx.fillStyle = "white"; ctx.fillRect(-3, -10, 1.6, 1.6); ctx.fillRect(1.5, -10, 1.6, 1.6);
    ctx.fillStyle = "#ff1744"; ctx.beginPath(); ctx.arc(0, 2, 1.4, 0, Math.PI * 2); ctx.arc(0, 6, 1.4, 0, Math.PI * 2); ctx.fill();
  } else if (type === "snowflake") {
    ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 2.4;
    ctx.shadowColor = "#4dd2ff"; ctx.shadowBlur = 6;
    for (let i = 0; i < 6; i++) {
      ctx.save(); ctx.rotate((i * Math.PI) / 3);
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -13); ctx.moveTo(0, -8); ctx.lineTo(-4, -11); ctx.moveTo(0, -8); ctx.lineTo(4, -11); ctx.stroke();
      ctx.restore();
    }
  } else if (type === "stocking") {
    ctx.fillStyle = "#ff1744"; ctx.strokeStyle = OUTLINE; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(-5, -12); ctx.lineTo(5, -12); ctx.lineTo(5, 4); ctx.quadraticCurveTo(12, 6, 11, 11); ctx.quadraticCurveTo(4, 14, -3, 9); ctx.quadraticCurveTo(-6, 6, -5, 2); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "white"; ctx.fillRect(-6.5, -15, 13, 5);
  } else if (type === "holly") {
    ctx.fillStyle = "#0b9e43"; ctx.strokeStyle = OUTLINE; ctx.lineWidth = 1;
    for (const a of [-0.6, 0.6]) { ctx.save(); ctx.rotate(a); ctx.beginPath(); ctx.ellipse(0, -8, 5, 10, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); ctx.restore(); }
    ctx.fillStyle = "#ff1744";
    for (const [bx, by] of [[-3, 2], [3, 2], [0, -2]]) { ctx.beginPath(); ctx.arc(bx, by, 3.2, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
  }
  ctx.restore();
}

// ---------- the Christmas tree (decorations: { slot: type }) ----------
function drawTree(cx, baseY, s, decorations, opts = {}) {
  const t = opts.t || 0;
  ctx.save();
  ctx.translate(cx, baseY);
  ctx.scale(s, s);
  ctx.fillStyle = "#7a4419";
  ctx.fillRect(-13, -42, 26, 34);
  ctx.fillStyle = "#ff1744"; ctx.strokeStyle = OUTLINE; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(-34, -14); ctx.lineTo(34, -14); ctx.lineTo(25, 18); ctx.lineTo(-25, 18); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = "#ffe94d"; ctx.fillRect(-32, -8, 64, 5);
  for (const [top, bottom, hw] of [[-135, -40, 140], [-190, -95, 116], [-245, -150, 90], [-300, -205, 62]]) {
    const g = ctx.createLinearGradient(0, top, 0, bottom);
    g.addColorStop(0, "#2ee87a"); g.addColorStop(1, "#08803d");
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.moveTo(0, top); ctx.lineTo(hw, bottom); ctx.quadraticCurveTo(0, bottom + 14, -hw, bottom); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = "#055c2b"; ctx.lineWidth = 2; ctx.stroke();
  }
  if (opts.lights) {
    const colors = ["#ff4d6d", "#ffe94d", "#4dd2ff", "#7dff9b", "#ff6fe0"];
    for (let i = 0; i < 34; i++) {
      const k = i / 34, y = -285 + k * 240, hw = 15 + k * 115;
      ctx.fillStyle = colors[(i + Math.floor(t / 10)) % colors.length];
      ctx.beginPath(); ctx.arc(Math.sin(i * 1.9) * hw * 0.85, y, 3.2, 0, Math.PI * 2); ctx.fill();
    }
  }
  for (const k in decorations) {
    const i = Number(k);
    drawDecor(decorations[k], SLOTS[i].x, SLOTS[i].y, i === 0 ? 1.1 : 0.82);
  }
  if (opts.markers) {
    for (let i = 0; i < SLOTS.length; i++) {
      if (decorations[i] !== undefined) continue;
      const hot = i === opts.hover || i === opts.sel;
      ctx.setLineDash([3, 3]);
      ctx.lineWidth = hot ? 3 : 1.6;
      ctx.strokeStyle = hot ? "#ffe94d" : "rgba(255,255,255,0.85)";
      ctx.beginPath(); ctx.arc(SLOTS[i].x, SLOTS[i].y, hot ? 13 + Math.sin(t * 0.2) * 1.5 : 10, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
    }
  }
  if (opts.flash) {
    for (const i of opts.flash) {
      ctx.strokeStyle = `rgba(125,255,155,${0.5 + 0.5 * Math.sin(t * 0.3)})`;
      ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(SLOTS[i].x, SLOTS[i].y, 15, 0, Math.PI * 2); ctx.stroke();
    }
  }
  ctx.restore();
}
function targetMap() { const m = {}; save.target.forEach((d, i) => { m[i] = d; }); return m; }

// The goal picture: small in the corner while playing, bigger while placing
function drawGoal(big = false) {
  const w = big ? 230 : 120, h = big ? 270 : 145;
  const x = W - w - 10, y = 10;
  ctx.save();
  ctx.fillStyle = "rgba(20,6,61,0.85)";
  ctx.strokeStyle = "#ffe94d"; ctx.lineWidth = 3;
  roundRect(x, y, w, h, 12); ctx.fill(); ctx.stroke();
  ctx.font = `bold ${big ? 15 : 12}px ${TEXT_FONT}`;
  ctx.fillStyle = "#ffe94d"; ctx.textAlign = "center"; ctx.textBaseline = "top";
  ctx.fillText("GOAL", x + w / 2, y + 5);
  drawTree(x + w / 2, y + h - 12, big ? 0.72 : 0.38, targetMap());
  ctx.restore();
}

// ---------- the kid, the sled and the sleigh ----------
function drawKid(x, bottomY, s) {
  const squash = s.ducking ? 0.55 : 1;
  const swing = s.air ? 0 : Math.sin(s.phase || 0);
  ctx.save();
  ctx.translate(x, bottomY);
  ctx.rotate(s.angle || 0);
  ctx.scale(s.scale || 1, (s.scale || 1) * squash);
  ctx.lineCap = "round";
  if (!s.sitting) {
    ctx.strokeStyle = "#1e3fae"; ctx.lineWidth = 6;
    for (const [lx, a] of [[-4, swing * 0.6], [5, -swing * 0.6]]) {
      ctx.save(); ctx.translate(lx, -14); ctx.rotate(s.air ? 0.4 * Math.sign(lx) : a);
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, 10); ctx.stroke();
      ctx.fillStyle = "#111"; ctx.beginPath(); ctx.ellipse(2, 12, 5, 3, 0, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
  }
  ctx.fillStyle = "#ff1744"; ctx.strokeStyle = OUTLINE; ctx.lineWidth = 1.5;
  roundRect(-11, -38, 22, 26, 7); ctx.fill(); ctx.stroke();
  ctx.fillStyle = "white"; ctx.fillRect(-11, -16, 22, 4); ctx.fillRect(-1.5, -38, 3, 22);
  ctx.strokeStyle = "#ff1744"; ctx.lineWidth = 6;
  ctx.beginPath(); ctx.moveTo(-6, -32); ctx.lineTo(-16, -22); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(6, -32); ctx.lineTo(12 + swing * 3, s.sitting ? -40 : -22); ctx.stroke();
  ctx.fillStyle = "#0b9e43";
  ctx.beginPath(); ctx.arc(-17, -21, 3.5, 0, Math.PI * 2); ctx.arc(13 + swing * 3, s.sitting ? -41 : -21, 3.5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#ffd7ba"; ctx.strokeStyle = OUTLINE; ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.arc(1, -47, 10, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.fillStyle = "rgba(255,90,120,0.7)";
  ctx.beginPath(); ctx.arc(-4, -44, 2.4, 0, Math.PI * 2); ctx.arc(8, -44, 2.4, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#111";
  ctx.beginPath(); ctx.arc(-1, -48, 1.7, 0, Math.PI * 2); ctx.arc(5, -48, 1.7, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = "#111"; ctx.lineWidth = 1.5;
  ctx.beginPath();
  if (s.sad) ctx.arc(2, -40, 3, 1.15 * Math.PI, 1.85 * Math.PI); else ctx.arc(2, -45, 4, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.stroke();
  const bob = Math.sin(s.phase || 0) * 2;
  ctx.fillStyle = "#ff1744";
  ctx.beginPath(); ctx.moveTo(-10, -52); ctx.quadraticCurveTo(0, -72, -16 + bob, -66); ctx.lineTo(11, -54); ctx.closePath(); ctx.fill();
  ctx.fillStyle = "white"; ctx.fillRect(-11, -56, 23, 5);
  ctx.beginPath(); ctx.arc(-16 + bob, -66, 4, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function drawLyingTree(x, y, s = 1) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  ctx.fillStyle = "#7a4419"; ctx.fillRect(-70, -20, 12, 7);
  for (const [back, len, half] of [[-60, 36, 13], [-44, 30, 11], [-28, 24, 9]]) {
    ctx.fillStyle = "#14c45e"; ctx.strokeStyle = "#055c2b"; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(back, -16 - half); ctx.lineTo(back + len, -16); ctx.lineTo(back, -16 + half); ctx.closePath(); ctx.fill(); ctx.stroke();
  }
  ctx.restore();
}
function drawSled(frontX, bottomY, angle = 0) {
  ctx.save(); ctx.translate(frontX, bottomY); ctx.rotate(angle);
  drawLyingTree(0, 0);
  ctx.strokeStyle = "#ffc400"; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(-50, -30); ctx.lineTo(-50, -8); ctx.moveTo(-30, -27); ctx.lineTo(-30, -8); ctx.stroke();
  ctx.fillStyle = "#a0522d"; ctx.fillRect(-64, -10, 60, 5);
  ctx.strokeStyle = "#ff1744"; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(-66, -1); ctx.lineTo(-6, -1); ctx.quadraticCurveTo(4, -1, 2, -10); ctx.stroke();
  ctx.restore();
}
function drawPlayer(p, alpha = 1, sad = false) {
  ctx.save();
  ctx.globalAlpha = alpha;
  const wb = calendarWobble(p.board);
  ctx.translate(wb.dx, wb.dy);
  const angle = p.onGround ? wb.rot : -0.12;
  if (L.shield > 0) {
    ctx.save(); ctx.globalAlpha = 0.35 + Math.sin(L.frame * 0.3) * 0.15;
    ctx.fillStyle = "#ffb3d1"; ctx.beginPath(); ctx.ellipse(PLAYER_X - 40, p.y - 28, 75, 45, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  ctx.strokeStyle = "#ffc400"; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(PLAYER_X - 17, p.y - (p.ducking ? 12 : 21)); ctx.quadraticCurveTo(PLAYER_X - 24, p.y - 6, PLAYER_X - 28, p.y - 9); ctx.stroke();
  drawSled(PLAYER_X - 24, p.y, angle * 0.6);
  drawKid(PLAYER_X, p.y, { ducking: p.ducking, air: !p.onGround, phase: L.frame * 0.35, angle, sad });
  ctx.restore();
}

// The sleigh: the kid sits in front, the tree rides in the back
function drawSleigh(x, y, t, tilt = 0, scale = 1) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(tilt);
  ctx.scale(scale, scale);
  // tree in the back, sticking up
  ctx.save(); ctx.translate(-14, -6); ctx.rotate(-0.5); drawLyingTree(0, 0, 0.9); ctx.restore();
  // kid sitting in front
  drawKid(26, 2, { sitting: true, phase: t * 0.2, scale: 0.9 });
  // sleigh body
  ctx.fillStyle = "#ff1744"; ctx.strokeStyle = OUTLINE; ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-50, -14); ctx.lineTo(30, -14); ctx.quadraticCurveTo(48, -14, 46, -30); ctx.quadraticCurveTo(58, -26, 52, -6);
  ctx.quadraticCurveTo(46, 8, 20, 8); ctx.lineTo(-44, 8); ctx.quadraticCurveTo(-56, 0, -50, -14);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.strokeStyle = "#ffe94d"; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(-46, -6); ctx.lineTo(40, -6); ctx.stroke();
  // gold runners
  ctx.strokeStyle = "#ffc400"; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(-48, 18); ctx.lineTo(44, 18); ctx.quadraticCurveTo(60, 18, 58, 6); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-30, 8); ctx.lineTo(-30, 18); ctx.moveTo(26, 8); ctx.lineTo(26, 18); ctx.stroke();
  ctx.restore();
}

// ---------- obstacles and pickups ----------
function drawBauble(x, y, r, color, hang = false) {
  if (hang) {
    ctx.strokeStyle = "rgba(255,255,255,0.8)"; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, y - r - 4); ctx.stroke();
  }
  const c = color === "red" ? ["#ff8a8a", "#e0001b"] : ["#8fd3ff", "#0050e6"];
  ctx.save();
  ctx.shadowColor = color === "red" ? "#ff2e4d" : "#3d8bff"; ctx.shadowBlur = 14;
  const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.35, 2, x, y, r);
  g.addColorStop(0, c[0]); g.addColorStop(1, c[1]);
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  ctx.strokeStyle = OUTLINE; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = "#d0d6de"; ctx.fillRect(x - 4, y - r - 5, 8, 6);
  ctx.strokeRect(x - 4, y - r - 5, 8, 6);
  ctx.fillStyle = "rgba(255,255,255,0.75)";
  ctx.beginPath(); ctx.ellipse(x - r * 0.35, y - r * 0.4, r * 0.28, r * 0.17, -0.6, 0, Math.PI * 2); ctx.fill();
}
function drawLeaves(x) {
  // a prickly pile of Christmas tree needles
  const gy = GROUND_Y;
  ctx.fillStyle = "#0b9e43"; ctx.strokeStyle = OUTLINE; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(x - 30, gy); ctx.quadraticCurveTo(x - 20, gy - 24, x, gy - 24); ctx.quadraticCurveTo(x + 20, gy - 24, x + 30, gy); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.strokeStyle = "#2ee87a"; ctx.lineWidth = 1.6;
  for (let i = 0; i < 16; i++) {
    const px = x - 22 + (i * 37) % 44, py = gy - 4 - ((i * 13) % 18);
    const a = (i * 1.3) % Math.PI;
    ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px + Math.cos(a) * 7, py - Math.sin(a) * 7); ctx.stroke();
  }
}
// Advent calendar platforms
function calendarWobble(c) {
  if (!c || !c.wobble) return { dx: 0, dy: 0, rot: 0 };
  const sway = Math.sin((L.frame + c.x * 0.01) * 0.32);
  return { dx: sway * 10 * c.wobble, dy: Math.abs(sway) * 2 * c.wobble, rot: sway * 0.13 * c.wobble };
}
function drawCalendar(c, sx) {
  const wb = calendarWobble(c);
  ctx.save();
  ctx.translate(sx + c.w / 2 + wb.dx, c.y + wb.dy);
  ctx.rotate(wb.rot);
  const w = c.w, h = 30;
  ctx.fillStyle = "#e0001b"; ctx.strokeStyle = OUTLINE; ctx.lineWidth = 2;
  roundRect(-w / 2, 0, w, h, 4); ctx.fill(); ctx.stroke();
  ctx.fillStyle = "#0b9e43"; ctx.fillRect(-w / 2, 0, w, 5);
  // little numbered doors
  ctx.font = `bold 9px ${TEXT_FONT}`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  for (let i = 0; i < 8; i++) {
    const dx = -w / 2 + 8 + i * ((w - 16) / 8);
    ctx.fillStyle = i % 3 === 0 ? "#ffe94d" : "#fff3f3";
    ctx.fillRect(dx, 9, 14, 16);
    ctx.fillStyle = "#b5001a";
    ctx.fillText(((c.day + i * 5) % 24) + 1, dx + 7, 17.5);
  }
  ctx.restore();
}
function drawStarPickup(x, y, t) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(Math.sin(t * 0.08) * 0.3);
  ctx.shadowColor = "#ffe94d"; ctx.shadowBlur = 16;
  ctx.fillStyle = "#ffe94d"; ctx.strokeStyle = "#b58900"; ctx.lineWidth = 2;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 6 : 14; ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.restore();
}
function drawWater(x, y) {
  ctx.save();
  ctx.shadowColor = "#4dd2ff"; ctx.shadowBlur = 16;
  ctx.fillStyle = "#33c7ff"; ctx.strokeStyle = "#0057d9"; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(x, y - 15); ctx.quadraticCurveTo(x + 12, y + 2, x, y + 10); ctx.quadraticCurveTo(x - 12, y + 2, x, y - 15); ctx.fill(); ctx.stroke();
  ctx.restore();
  ctx.fillStyle = "rgba(255,255,255,0.8)"; ctx.beginPath(); ctx.ellipse(x - 3, y, 2, 4, 0.3, 0, Math.PI * 2); ctx.fill();
}
function drawPresent(x, y, t, open = 0, size = 1) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size, size);
  ctx.save(); ctx.shadowColor = "#ffe94d"; ctx.shadowBlur = 20 + Math.sin(t * 0.15) * 8;
  ctx.fillStyle = "#ff1744"; ctx.fillRect(-18, -14, 36, 30);
  ctx.restore();
  ctx.strokeStyle = OUTLINE; ctx.lineWidth = 2; ctx.strokeRect(-18, -14, 36, 30);
  ctx.fillStyle = "#ffe94d"; ctx.fillRect(-3, -14, 6, 30);
  ctx.save(); ctx.translate(open * 22, -18 - open * 40); ctx.rotate(open * 0.8);
  ctx.fillStyle = "#c4001a"; ctx.fillRect(-20, -4, 40, 9); ctx.strokeRect(-20, -4, 40, 9);
  ctx.fillStyle = "#ffe94d"; ctx.fillRect(-3, -4, 6, 9);
  ctx.strokeStyle = "#ffe94d"; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.ellipse(-6, -8, 6, 4, -0.5, 0, Math.PI * 2); ctx.ellipse(6, -8, 6, 4, 0.5, 0, Math.PI * 2); ctx.stroke();
  ctx.restore();
  ctx.restore();
}

function drawHUD() {
  const x = 44, y = 14, w = 140, h = 16;
  ctx.font = `20px sans-serif`; ctx.textAlign = "left"; ctx.textBaseline = "middle";
  ctx.fillText("⚡", 14, y + h / 2);
  ctx.fillStyle = "rgba(0,0,0,0.4)"; ctx.fillRect(x, y, w, h);
  const k = clamp(L.energy / SETTINGS.maxEnergy, 0, 1);
  ctx.fillStyle = k > 0.6 ? "#3dff7a" : k > 0.3 ? "#ffe94d" : "#ff2e4d";
  ctx.fillRect(x, y, w * k, h);
  ctx.strokeStyle = "white"; ctx.lineWidth = 2; ctx.strokeRect(x, y, w, h);
  ctx.font = `18px sans-serif`;
  for (let i = 0; i < save.hearts; i++) ctx.fillText("❤️", 192 + i * 24, y + h / 2);
  const toHeart = SETTINGS.heartEvery - ((save.stars + save.waters) % SETTINGS.heartEvery);
  outlinedText(`⭐ ${save.stars}  💧 ${save.waters}  (❤️ in ${toHeart})`, 14, 48, 15, "white", "left");
  outlinedText(`🎄 ${placedCount()} / ${SLOTS.length}`, 14, 72, 15, "white", "left");
  const flight = L.phase === "flight";
  outlinedText(demo ? "How to play" : `${levelName(L.n)}${flight ? " · Fly!" : ""}`, W / 2 - 60, 22, 22, "#ffe94d");
  const prog = flight ? L.flyDist / L.flight.length : L.distance / L.cfg.length;
  ctx.fillStyle = "rgba(0,0,0,0.35)"; ctx.fillRect(W / 2 - 170, 40, 220, 8);
  ctx.fillStyle = flight ? "#4dd2ff" : "#ffe94d"; ctx.fillRect(W / 2 - 170, 40, 220 * clamp(prog, 0, 1), 8);
  if (flight) outlinedText(L.present.got ? "🎁 Got it!" : "🎁 Grab the present!", W / 2 - 60, 62, 15, L.present.got ? "#7dff9b" : "#ffe94d");
  ctx.font = `13px ${TEXT_FONT}`; ctx.textAlign = "right"; ctx.textBaseline = "bottom"; ctx.fillStyle = "rgba(255,255,255,0.85)";
  ctx.fillText(`${Sound.muted ? "🔇 M: sound off" : "🔊 M: sound on"}  ·  ${Music.enabled ? "🎵 N: music on" : "N: music off"}`, W - 10, H - 8);
}

function drawParticlesAndTexts() {
  for (const pt of L.particles) { ctx.fillStyle = pt.color; ctx.fillRect(pt.x, pt.y, pt.size, pt.size); }
  for (const tx of L.texts) { ctx.save(); ctx.globalAlpha = Math.min(1, tx.life / 20); outlinedText(tx.text, tx.x, tx.y, 20, tx.color); ctx.restore(); }
}

function drawGround() {
  const toScreen = (wx) => wx - L.distance + PLAYER_X;
  drawSky(L.distance, L.frame + L.t);
  // the sleigh waiting at the end
  const sleighX = toScreen(L.cfg.length) + 120;
  if (mode !== "takeoff" && sleighX < W + 80) drawSleigh(sleighX, GROUND_Y - 18, L.frame, 0, 1);
  for (const c of L.calendars) { const sx = toScreen(c.x); if (sx < W && sx + c.w > 0) drawCalendar(c, sx); }
  for (const pk of L.pickups) {
    if (pk.taken) continue;
    const sx = toScreen(pk.x);
    if (sx < -30 || sx > W + 30) continue;
    const y = pk.y + Math.sin(L.frame * 0.1 + pk.x) * 3;
    if (pk.kind === "star") drawStarPickup(sx, y, L.frame); else drawWater(sx, y);
  }
  for (const o of L.obs) {
    if (o.hit) continue;
    const sx = toScreen(o.x);
    if (sx < -60 || sx > W + 60) continue;
    if (o.type === "leaves") drawLeaves(sx); else drawBauble(sx, o.y, o.r, o.color, o.hang);
  }
  if (mode === "takeoff") {
    // hop into the sleigh and take off
    const k = clamp(L.t / 80, 0, 1);
    const sx = lerp(sleighX, SLEIGH_X, easeOut(Math.min(k * 2, 1)));
    const sy = lerp(GROUND_Y - 18, 200, Math.max(0, k * 2 - 1) ** 2);
    drawSleigh(sx, sy, L.t, -0.15 * Math.max(0, k * 2 - 1), 1);
    outlinedText("Into the sleigh!", W / 2 - 40, 140, 36, "#ffe94d");
  } else {
    const flashing = L.hurt > 0 && Math.floor(L.hurt / 5) % 2 === 0;
    drawPlayer(L.player, flashing ? 0.4 : 1, mode === "fail");
  }
  drawParticlesAndTexts();
  drawSnowfall(L.frame + L.t);
  drawHUD();
  drawGoal();
  if (mode === "playing" && L.frame < 110 && !demo) {
    ctx.save(); ctx.globalAlpha = L.frame < 80 ? 1 : 1 - (L.frame - 80) / 30;
    outlinedText(L.n > SETTINGS.maxLevel ? `Bonus level ${L.n - SETTINGS.maxLevel}` : `Level ${L.n}`, W / 2 - 60, 170, 52, "#ffe94d");
    outlinedText("Pull the tree to the sleigh! Don't touch the baubles!", W / 2 - 60, 214, 19);
    ctx.restore();
  }
}

function drawFlight() {
  drawSky(L.distance + L.flyDist, L.frame);
  for (const o of L.flyObs) {
    if (o.hit) continue;
    const sx = o.x - L.flyDist + SLEIGH_X;
    if (sx > -40 && sx < W + 40) drawBauble(sx, o.y, o.r, o.color);
  }
  for (const pk of L.flyPickups) {
    if (pk.taken) continue;
    const sx = pk.x - L.flyDist + SLEIGH_X;
    if (sx < -30 || sx > W + 30) continue;
    if (pk.kind === "star") drawStarPickup(sx, pk.y, L.frame); else drawWater(sx, pk.y);
  }
  const pr = L.present;
  if (!pr.got) {
    const sx = pr.x - L.flyDist + SLEIGH_X;
    if (sx > -40 && sx < W + 40) drawPresent(sx, pr.y + Math.sin(L.frame * 0.08) * 6, L.frame, 0, 1.2);
    else if (sx >= W + 40 && sx < W + 600 && Math.floor(L.frame / 10) % 2) outlinedText("🎁 →", W - 40, pr.y, 22, "#ffe94d");
  }
  const s = L.sleigh;
  if (L.shield > 0) {
    ctx.save(); ctx.globalAlpha = 0.35 + Math.sin(L.frame * 0.3) * 0.15;
    ctx.fillStyle = "#ffb3d1"; ctx.beginPath(); ctx.ellipse(SLEIGH_X, s.y - 8, 75, 45, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  const flashing = L.hurt > 0 && Math.floor(L.hurt / 5) % 2 === 0;
  ctx.save(); ctx.globalAlpha = flashing ? 0.45 : 1;
  drawSleigh(SLEIGH_X, s.y, L.frame, s.vy * 0.03, 1);
  ctx.restore();
  drawParticlesAndTexts();
  drawSnowfall(L.frame);
  drawHUD();
  drawGoal();
  if (mode === "flying" && L.frame < 110 && !demo) {
    outlinedText("Fly the sleigh! Grab the present 🎁", W / 2 - 60, 170, 32, "#ffe94d");
    outlinedText("Hold Space / ↑ to go up, let go to come down", W / 2 - 60, 208, 18);
  }
  if (mode === "missed") {
    ctx.fillStyle = "rgba(20,6,61,0.6)"; ctx.fillRect(0, 0, W, H);
    outlinedText("You missed the present!", W / 2, 180, 40, "#ff6fa8");
    outlinedText("Try the flight again", W / 2, 225, 22);
    if (L.t > 50) outlinedText("Press Space or tap", W / 2, 265, 18, "#ffe94d");
  }
}

function drawUnwrap() {
  drawSky(0, L.t);
  drawSleigh(220, GROUND_Y - 18, L.t, 0, 1);
  const k = clamp(L.t / 35, 0, 1);
  drawPresent(470, GROUND_Y - 18, L.t, easeOut(k), 1.6);
  const r = clamp((L.t - 25) / 50, 0, 1);
  drawDecor(L.award, 470, GROUND_Y - 60 - easeOut(r) * 120, 1 + r * 1.4);
  if (L.t > 30) outlinedText(`You found a ${DECOR_NAMES[L.award]}!`, W / 2 - 60, 110, 32, "#ffe94d");
  drawSnowfall(L.t);
  drawGoal();
}

function drawPlace() {
  drawSky(0, L.t);
  const opts = { t: L.t, markers: mode === "place", hover: L.hover, sel: L.hover === null ? L.sel : null };
  if (mode === "result" && !L.result.ok && L.t > 40) opts.flash = L.result.right;
  drawTree(BIG_TREE.x, BIG_TREE.y, BIG_TREE.s, save.placed, opts);
  drawGoal(true);
  const px = W - 240, py = 290, pw = 230, ph = 150;
  ctx.fillStyle = "rgba(20,6,61,0.85)"; ctx.strokeStyle = "#ff6fa8"; ctx.lineWidth = 2;
  roundRect(px, py, pw, ph, 12); ctx.fill(); ctx.stroke();
  const cx = px + pw / 2;
  if (mode === "place") {
    outlinedText("You found:", cx - 45, py + 24, 16);
    drawDecor(L.award, cx + 40, py + 30, 1.9);
    outlinedText(DECOR_NAMES[L.award], cx, py + 72, 20, "#ffe94d");
    outlinedText("Tap the spot where it goes.", cx, py + 102, 14);
    outlinedText("Look closely at the goal!", cx, py + 124, 14);
  } else {
    const res = L.result, s = slotScreen(res.slot);
    if (res.ok) {
      outlinedText("Perfect! ✨", cx, py + 50, 30, "#7dff9b");
      outlinedText(`${placedCount()} of ${SLOTS.length} on the tree`, cx, py + 88, 16);
      if (L.t < 40) L.particles.push({ x: s.x, y: s.y, vx: (Math.random() - 0.5) * 6, vy: (Math.random() - 0.5) * 6, life: 30, color: "#ffe94d", size: 3 });
    } else {
      outlinedText("Oops!", cx, py + 30, 30, "#ff6fa8");
      outlinedText("It goes in a green circle.", cx, py + 64, 15, "#7dff9b");
      outlinedText("You lost this one, but", cx, py + 86, 14);
      outlinedText("you'll get another go later!", cx, py + 104, 14);
      if (L.t < 45) drawDecor(L.award, s.x, s.y + L.t * L.t * 0.12, 0.95);
      else if (L.t === 45) for (let i = 0; i < 12; i++) L.particles.push({ x: s.x, y: GROUND_Y + 20, vx: (Math.random() - 0.5) * 8, vy: -Math.random() * 6, life: 40, color: "#e0e6ee", size: 3 });
    }
    if (L.t > 50) outlinedText("Press Space or tap", cx, py + 134, 14, "#ffe94d");
  }
  drawParticlesAndTexts();
  drawSnowfall(L.t);
}

function draw() {
  ctx.clearRect(0, 0, W, H);
  if (mode === "title") {
    drawSky(titleT * 0.5, titleT);
    const sample = save ? targetMap() : Object.fromEntries(makeTargetPreview().map((d, i) => [i, d]));
    drawTree(W / 2, GROUND_Y + 10, 1, sample, { lights: true, t: titleT });
    drawSnowfall(titleT);
    return;
  }
  if (mode === "intro") {
    drawSky(0, L.t);
    drawTree(W / 2, GROUND_Y + 12, 1.08, targetMap(), { t: L.t });
    outlinedText("Decorate the tree to look EXACTLY like this!", W / 2, 30, 26, "#ffe94d");
    outlinedText("30 decorations. You'll see this picture in the corner while you play.", W / 2, 60, 16);
    if (Math.floor(L.t / 30) % 2 === 0) outlinedText("Press Space or tap to start", W / 2, H - 22, 20, "#ffe94d");
    drawSnowfall(L.t);
    return;
  }
  if (mode === "finished") {
    drawSky(0, L.t);
    drawTree(W / 2, GROUND_Y + 12, 1.08, save.placed, { lights: true, t: L.t });
    outlinedText("You did it! 🎄", W / 2, 38, 40, "#ffe94d");
    outlinedText("The tree looks exactly like the picture. Merry Christmas!", W / 2, 76, 19);
    if (L.t % 6 === 0) L.particles.push({ x: Math.random() * W, y: -10, vx: (Math.random() - 0.5) * 2, vy: 1, life: 220, color: ["#ff4d6d", "#ffe94d", "#4dd2ff", "#7dff9b", "#ff6fe0"][Math.floor(Math.random() * 5)], size: 5, float: true });
    drawParticlesAndTexts();
    drawSnowfall(L.t);
    return;
  }
  if (mode === "place" || mode === "result") drawPlace();
  else if (mode === "unwrap") drawUnwrap();
  else if (L.phase === "flight") drawFlight();
  else drawGround();
  if (demo && !demo.attract) { drawDemoHand(); drawDemoCaption(); }
  if (demo && demo.attract && L && (mode === "unwrap" || mode === "place" || mode === "result")) drawDemoHand();
  if (paused) {
    ctx.fillStyle = "rgba(0,0,0,0.4)"; ctx.fillRect(0, 0, W, H);
    outlinedText("Paused", W / 2, 190, 56, "#ffe94d");
    outlinedText("Press Resume or P to keep going", W / 2, 240, 20);
  }
}
function drawDemoCaption() {
  const c = currentDemoCaption();
  if (!c) return;
  ctx.save();
  ctx.fillStyle = "rgba(255,250,240,0.95)";
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 3;
  const bw = 560, bh = 70, bx = W / 2 - 60 - bw / 2, by = 92;
  roundRect(bx, by, bw, bh, 16); ctx.fill(); ctx.stroke();
  ctx.fillStyle = OUTLINE; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.font = `bold 24px ${TEXT_FONT}`; ctx.fillText(c[0], bx + bw / 2, by + 25);
  ctx.font = `16px ${TEXT_FONT}`; ctx.fillText(c[1], bx + bw / 2, by + 51);
  ctx.restore();
}
function drawDemoHand() {
  if (mode !== "place" || L.demoTarget === undefined) return;
  const k = easeOut(clamp((L.t - 30) / 60, 0, 1));
  const s = slotScreen(L.demoTarget);
  const x = lerp(W - 125, s.x, k), y = lerp(H - 90, s.y, k);
  ctx.font = "34px sans-serif"; ctx.textAlign = "left"; ctx.textBaseline = "top";
  ctx.fillText("👆", x - 10, y + 4);
}
let titlePreview = null;
function makeTargetPreview() { return titlePreview || (titlePreview = makeTarget()); }

// ================= MAIN LOOP (60 updates a second) =================
const STEP = 1000 / 60;
let last = 0, acc = 0;
let demoTick = false;
function frame(ts) {
  if (!last) last = ts;
  acc += Math.min(ts - last, 250);
  last = ts;
  while (acc >= STEP) {
    acc -= STEP;
    if (demo && !demo.attract && !paused && L && L.plan) {
      // the how-to-play demo runs at half speed and stops for a moment on each new caption
      if (L.demoHold > 0) { L.demoHold--; continue; }
      demoTick = !demoTick;
      if (!demoTick) continue;
      const cap = currentDemoCaption();
      const key = cap ? cap[0] : null;
      if (key !== L.demoCap) { L.demoCap = key; if (key) L.demoHold = 70; }
    }
    update();
  }
  draw();
  requestAnimationFrame(frame);
}

const click = (fn) => (e) => { Sound.init(); e.currentTarget.blur(); fn(); };
$("new-btn").addEventListener("click", click(newGame));
$("howto-btn").addEventListener("click", click(() => startDemo(false)));
continueBtn.addEventListener("click", click(() => { stopDemo(); startLevel(save.level); }));
$("retry-btn").addEventListener("click", click(retry));
$("menu-btn").addEventListener("click", click(showMenu));
$("menu-btn2").addEventListener("click", click(showMenu));
$("again-btn").addEventListener("click", click(newGame));
pauseBtn.addEventListener("click", click(() => setPaused(!paused)));
$("restart-btn").addEventListener("click", click(() => {
  if (demo) return startDemo(false);
  if (L && L.n) { Object.assign(save, L.startSave); startLevel(L.n); }
}));

showMenu();
requestAnimationFrame(frame);
