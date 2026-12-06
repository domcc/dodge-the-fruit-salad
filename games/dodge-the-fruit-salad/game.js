// Dodge The Fruit Salad
// A sideways runner: you're a banana dodging fruit and knives.
// Reach the portal before time runs out, fly the fruit-bowl spaceship
// past the blueberries, and you're on to the next (harder) level.

// ================= SETTINGS (fun to tweak!) =================
const SETTINGS = {
  maxEnergy: 100,
  raspberryDamage: 35,  // 3 raspberries from full = blender time
  watermelonDamage: 50, // big and heavy
  rockMelonDamage: 35,  // rolls towards you
  peelDamage: 10,       // banana peels make you slip
  pickupEnergy: 15,     // energy from a puddle or a sunshine
  bonusEvery: 5,        // every 5th sun/puddle gives a bonus...
  bonusEnergy: 35,      // ...this much energy if you've lost some
  maxHearts: 3,         // ...or a heart if you're full (each heart saves you once)
  shieldFrames: 100,    // how long you're safe after a heart saves you
  demoReadPause: 70,    // how-to-play: frames to stop on each new caption so you can read it
  jumpPower: 14.5,      // bigger = higher jumps
  gravity: 0.8,
  sprintBoost: 1.4,     // speed multiplier while holding → / D
  stumbleSlow: 0.45,    // speed multiplier right after a raspberry hit
  stumbleFrames: 35,
  hurtFrames: 70,       // how long you flash after a raspberry hit
  shipLift: 0.55,       // spaceship: how fast it rises while you hold jump
  shipFall: 0.5,        // spaceship: how fast it sinks when you let go
  volcanoEvery: 30,     // every 30th level is a volcano obstacle course
  lavaZoneEvery: 2,     // every 2nd level has a lava zone partway through
  fireballDamage: 35,
  alienEvery: 20,       // a fruit alien chases you every 20th level
  alienStartGap: 400,   // how far behind you it starts
  alienHitJump: 140,    // how much closer it gets each time you're hit or slip
  alienFallBack: 0.4,   // how fast it drops back while you run cleanly (faster if you hold →)
  alienCatchGap: 35,    // it catches you when it gets this close
};

const MAX_LEVEL = 80;

// Grows from 0 at level 1 towards 1 by the later levels.
// Smaller k = gets hard sooner, bigger k = more gradual.
const ramp = (n, k) => 1 - Math.exp(-(n - 1) / k);

// How each running level is built. n = level number (1 to 80)
function levelConfig(n) {
  const speed = 5.5 + 7 * ramp(n, 14);              // 5.5 at level 1, ~9 at 10, ~12.5 later
  const alien = n % SETTINGS.alienEvery === 0;
  const volcano = n % SETTINGS.volcanoEvery === 0;
  const lavaZone = n % SETTINGS.lavaZoneEvery === 0 && !volcano;
  let length = 5500 + Math.min(n - 1, 20) * 650;    // distance to the portal (stops growing at level 21)
  if (lavaZone) length += 3000;                     // extra room for the lava zone
  if (volcano) length = Math.round(length * 1.5);   // volcano levels are longer
  const margin = 1.25 - 0.17 * ramp(n, 12);         // spare time: 25% early on, 8% later
  return {
    speed,
    length,
    blueChance: 0.3 + 0.5 * ramp(n, 12),            // chance a fruit is a blueberry
    floatChance: 0.2 + 0.35 * ramp(n, 12),          // chance fruit floats (duck under!)
    groupChance: n === 1 ? 0.05 : 0.15 + 0.45 * ramp(n, 8), // 2-3 in a row
    platformChance: 0.18 + 0.17 * ramp(n, 12),
    knifeChance: 0.12 + 0.2 * ramp(n, 12),
    // of the fruit that appear, how many are the special ones
    peelChance: 0.15 + 0.05 * ramp(n, 12),
    watermelonChance: n < 2 ? 0 : 0.12 + 0.06 * ramp(n, 12),
    rockMelonChance: n < 3 ? 0 : 0.12 + 0.08 * ramp(n, 12),
    pickupChance: 0.3,                              // puddle or sunshine in a gap
    gapVariety: 0.8 - 0.65 * ramp(n, 10),           // smaller = packed tighter
    gapTight: 0.15 * ramp(n, 15),                   // shaves the gap between hazards
    timeLimit: Math.ceil((length / (speed * 60)) * margin),
    alien,       // fruit alien chase level
    volcano,     // volcano obstacle course
    lavaZone,    // a lava section partway through
  };
}

// How each spaceship flight is built
function flightConfig(n) {
  return {
    speed: 5.5 + 5 * ramp(n, 15),
    length: 2600 + Math.min(n - 1, 15) * 220,
    gateChance: 0.4 + 0.55 * ramp(n, 10),           // walls of blueberries
    gap: 160 - 50 * ramp(n, 12),                    // hole in the wall
  };
}

// ================= SETUP =================
const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const W = canvas.width;
const H = canvas.height;
const GROUND_Y = 380;
const PLAYER_X = 170;
const SHIP_X = 195;
const STAND = { w: 40, h: 50 };
const DUCK = { w: 48, h: 24 };
const EMOJI_FONT = '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
const TEXT_FONT = '"Trebuchet MS","Comic Sans MS",sans-serif';

// Colour schemes, one per level. Kept deep and cool so the yellow banana stands out
// (avoid pale yellows, creams and oranges near the ground).
const PALETTES = [
  { skyTop: "#2f7fd0", skyBot: "#7cc0ec", hill: "#3f9b4f", ground: "#2f7d3a", dirt: "#6b4a2b" }, // blue day
  { skyTop: "#43246f", skyBot: "#b04f7c", hill: "#6e3262", ground: "#4e7a3a", dirt: "#4a3020" }, // dusk
  { skyTop: "#14163f", skyBot: "#3e3580", hill: "#2a2468", ground: "#3a337a", dirt: "#221c4a" }, // night
  { skyTop: "#0d5c68", skyBot: "#3fa3a3", hill: "#1d6e55", ground: "#2a8a58", dirt: "#553a22" }, // teal
];

const VOLCANO_PALETTE = { skyTop: "#1a0505", skyBot: "#8a2a0a", hill: "#2b1010", ground: "#3d2b2b", dirt: "#1f1414", cloud: "rgba(70,50,50,0.55)" };

const startScreen = document.getElementById("start-screen");
const gameOverScreen = document.getElementById("gameover-screen");
const goTitle = document.getElementById("go-title");
const goMsg = document.getElementById("go-msg");
const bestEl = document.getElementById("best");
const retryBtn = document.getElementById("retry-btn");
const continueBtn = document.getElementById("continue-btn");
const controls = document.getElementById("controls");
const pauseBtn = document.getElementById("pause-btn");

let bestLevel = 1;
try { bestLevel = Number(localStorage.getItem("dtfs-best-level")) || 1; } catch (e) {}
bestLevel = Math.min(bestLevel, MAX_LEVEL);
bestEl.textContent = bestLevel;
function updateContinueButton() {
  continueBtn.classList.toggle("hidden", bestLevel <= 1);
  continueBtn.textContent = `Continue from level ${bestLevel}`;
}
updateContinueButton();

// ================= SOUND (made with code, no files needed) =================
const Sound = {
  ctx: null,
  muted: false,
  noiseBuf: null,
  init() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      const len = this.ctx.sampleRate;
      this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state === "suspended") this.ctx.resume();
  },
  ready() { return this.ctx && !this.muted && !solving; },
  tone(f1, f2, start, dur, type = "sine", vol = 0.2) {
    const c = this.ctx, t = c.currentTime + start;
    const o = c.createOscillator(), g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f1, t);
    o.frequency.exponentialRampToValueAtTime(f2, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(c.destination);
    o.start(t);
    o.stop(t + dur + 0.05);
  },
  noise(start, dur, vol, filterType, f1, f2) {
    const c = this.ctx, t = c.currentTime + start;
    const s = c.createBufferSource();
    s.buffer = this.noiseBuf;
    s.loop = true;
    const f = c.createBiquadFilter();
    f.type = filterType;
    f.frequency.setValueAtTime(f1, t);
    f.frequency.exponentialRampToValueAtTime(f2, t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(c.destination);
    s.start(t);
    s.stop(t + dur + 0.05);
  },
  // energy pickup: a little "ring"
  ring() {
    if (!this.ready()) return;
    this.tone(1319, 1319, 0, 0.12, "sine", 0.18);
    this.tone(1976, 1976, 0.07, 0.4, "sine", 0.16);
    this.tone(3951, 3951, 0.07, 0.25, "sine", 0.03);
  },
  jump() {
    if (!this.ready()) return;
    this.tone(380, 720, 0, 0.09, "square", 0.035);
  },
  hurt() {
    if (!this.ready()) return;
    this.tone(320, 140, 0, 0.18, "square", 0.07);
    this.noise(0, 0.12, 0.15, "lowpass", 2000, 400);
  },
  // a squishy banana splat
  squash(start = 0) {
    if (!this.ready()) return;
    this.noise(start, 0.35, 0.6, "lowpass", 1800, 150);
    this.tone(260, 55, start, 0.32, "sine", 0.35);
    this.tone(140, 70, start + 0.05, 0.25, "triangle", 0.2);
    this.noise(start + 0.12, 0.2, 0.25, "bandpass", 900, 300);
  },
  chop() {
    if (!this.ready()) return;
    for (const s of [0, 0.12, 0.24]) {
      this.noise(s, 0.09, 0.35, "highpass", 6000, 2500);
      this.tone(2400, 1300, s, 0.08, "triangle", 0.06);
    }
    this.squash(0.3);
  },
  blend(dur = 1.2) {
    if (!this.ready()) return;
    const c = this.ctx, t = c.currentTime;
    const o = c.createOscillator();
    o.type = "sawtooth";
    o.frequency.setValueAtTime(70, t);
    o.frequency.linearRampToValueAtTime(150, t + 0.3);
    const lfo = c.createOscillator();
    lfo.frequency.value = 18;
    const lg = c.createGain();
    lg.gain.value = 25;
    lfo.connect(lg).connect(o.frequency);
    const f = c.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.value = 900;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.12, t + 0.1);
    g.gain.setValueAtTime(0.12, t + dur - 0.2);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(f).connect(g).connect(c.destination);
    o.start(t); lfo.start(t);
    o.stop(t + dur + 0.05); lfo.stop(t + dur + 0.05);
    this.noise(0, dur, 0.07, "bandpass", 1500, 1200);
  },
  ding() {
    if (!this.ready()) return;
    this.tone(880, 880, 0, 0.5, "sine", 0.12);
  },
  whoosh() {
    if (!this.ready()) return;
    this.noise(0, 0.45, 0.12, "bandpass", 300, 1400);
  },
  sizzle() {
    if (!this.ready()) return;
    this.noise(0, 1.1, 0.25, "highpass", 3500, 1500);
    this.squash(0.05);
  },
  growl() {
    if (!this.ready()) return;
    const c = this.ctx, t = c.currentTime;
    const o = c.createOscillator(), g = c.createGain(), lfo = c.createOscillator(), lg = c.createGain();
    o.type = "sawtooth";
    o.frequency.setValueAtTime(90, t);
    o.frequency.linearRampToValueAtTime(60, t + 0.7);
    lfo.frequency.value = 25; lg.gain.value = 18;
    lfo.connect(lg).connect(o.frequency);
    const f = c.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = 500;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.25, t + 0.08);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.75);
    o.connect(f).connect(g).connect(c.destination);
    o.start(t); lfo.start(t); o.stop(t + 0.8); lfo.stop(t + 0.8);
  },
  chomp() {
    if (!this.ready()) return;
    this.noise(0, 0.08, 0.5, "lowpass", 1200, 300);
    this.tone(180, 90, 0, 0.1, "square", 0.12);
  },
  burp() {
    if (!this.ready()) return;
    this.tone(120, 70, 0, 0.45, "sawtooth", 0.2);
    this.noise(0, 0.4, 0.15, "bandpass", 400, 200);
  },
  slip() {
    if (!this.ready()) return;
    this.tone(900, 200, 0, 0.35, "sine", 0.12);
    this.noise(0, 0.25, 0.12, "bandpass", 2500, 800);
  },
  boing() {
    if (!this.ready()) return;
    this.tone(160, 420, 0, 0.14, "triangle", 0.12);
    this.tone(420, 240, 0.12, 0.18, "triangle", 0.07);
  },
  bonus() {
    if (!this.ready()) return;
    [1047, 1319, 1568, 2093].forEach((f, i) => this.tone(f, f, 0.15 + i * 0.06, 0.3, "sine", 0.12));
  },
  save() {
    if (!this.ready()) return;
    [784, 988, 1175, 1568].forEach((f, i) => this.tone(f, f, i * 0.05, 0.35, "triangle", 0.12));
  },
  portal() {
    if (!this.ready()) return;
    [523, 659, 784, 1047, 1319].forEach((f, i) => this.tone(f, f, i * 0.07, 0.25, "triangle", 0.08));
  },
};

// ================= MUSIC: "Banana banana banana, Anna Anna banana, Anna Anna" =================
// A synth voice sings each syllable on a note, over a bouncy beat. Press N to turn music on/off.
const BPM = 132;
const EIGHTH = 60 / BPM / 2;
const NOTE_INDEX = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const noteFreq = (n) => 440 * 2 ** ((NOTE_INDEX[n[0]] + 12 * (Number(n.slice(-1)) + 1) - 69) / 12);

// [step (in eighth notes), syllable, note, length in eighths]
// Syllables: "ba", "na", "NA" (stressed, as in ba-NA-na), "an", "ooh", "mash", "smash"
const SONG_VOICE = [
  // banana, banana, banana, banana
  [0, "ba", "C4", 1], [1, "NA", "E4", 1], [2, "na", "G4", 1],
  [3, "ba", "C4", 1], [4, "NA", "E4", 1], [5, "na", "G4", 1],
  [6, "ba", "A4", 1], [7, "NA", "G4", 1], [8, "na", "E4", 1],
  [9, "ba", "F4", 1], [10, "NA", "E4", 1], [11, "na", "D4", 2],
  // SMASH!
  [14, "smash", "A4", 2],
  // banana, banana, banana
  [16, "ba", "G4", 1], [17, "NA", "A4", 1], [18, "na", "G4", 1],
  [19, "ba", "E4", 1], [20, "NA", "G4", 1], [21, "na", "E4", 1],
  [22, "ba", "C4", 1], [23, "NA", "D4", 1], [24, "na", "E4", 2],
  // SMASH!
  [27, "smash", "C5", 3],
];
const SONG_HOOK = []; // optional extra tune: [step, note, length]
const SONG_BASS = ["C2", "C2", "F2", "G2", "C2", "F2", "G2", "C2"]; // one chord root per half bar
const SONG_STEPS = 32;
const SONG_CRASH = [14, 27]; // cymbal crash on each SMASH

const Music = {
  enabled: true,
  playing: false,
  step: 0,
  nextTime: 0,
  timer: null,
  out: null,

  start() {
    const c = Sound.ctx;
    if (!c || this.playing) return;
    this.playing = true;
    this.step = 0;
    this.nextTime = c.currentTime + 0.1;
    this.out = c.createGain();
    this.out.gain.value = 0.55;
    this.out.connect(c.destination);
    this.timer = setInterval(() => this.schedule(), 25);
  },
  stop() {
    if (!this.playing) return;
    this.playing = false;
    clearInterval(this.timer);
    const g = this.out, c = Sound.ctx;
    g.gain.setTargetAtTime(0, c.currentTime, 0.05);
    setTimeout(() => g.disconnect(), 600);
  },
  schedule() {
    const c = Sound.ctx;
    const audible = this.enabled && !Sound.muted;
    this.out.gain.setTargetAtTime(audible ? 0.55 : 0, c.currentTime, 0.03);
    while (this.nextTime < c.currentTime + 0.12) {
      if (audible) this.playStep(this.step % SONG_STEPS, this.nextTime);
      this.nextTime += EIGHTH;
      this.step++;
    }
  },
  playStep(s, t) {
    for (const [st, syl, note, len] of SONG_VOICE) if (st === s) this.sing(syl, noteFreq(note), t, len * EIGHTH * 0.92);
    for (const [st, note, len] of SONG_HOOK) if (st === s) this.lead(noteFreq(note), t, len * EIGHTH * 0.9);
    const bar8 = s % 8;
    const root = noteFreq(SONG_BASS[Math.floor(s / 4)]);
    if (bar8 % 2 === 0) this.bass(bar8 === 2 || bar8 === 6 ? root * 2 : root, t, EIGHTH * 0.9);
    if (bar8 === 0 || bar8 === 4) this.kick(t);
    if (SONG_CRASH.includes(s)) { this.kick(t); this.noiseHit(t, 0.8, 0.2, "highpass", 4500); }
    if (bar8 === 2 || bar8 === 6) this.snare(t);
    this.hat(t, bar8 % 2 ? 0.05 : 0.025);
  },

  // A singing "voice": a buzzy tone shaped by vowel filters (formants)
  sing(syl, freq, t, dur) {
    const c = Sound.ctx;
    if (syl === "smash") {
      this.noiseHit(t, 0.08, 0.22, "highpass", 5000);
      return this.sing("mash", freq, t + 0.06, dur - 0.06);
    }
    if (syl === "mash") {
      // "ma" then a "sh" hiss
      this.voice("m", "ah", freq, t, dur - 0.13, 1.35);
      this.noiseHit(t + dur - 0.15, 0.2, 0.3, "bandpass", 3000);
      return;
    }
    if (syl === "ooh") return this.voice("", "oo", freq, t, dur, 1.1);
    if (syl === "ba") return this.voice("b", "ah", freq, t, dur, 1);
    if (syl === "NA") return this.voice("n", "ah", freq, t, dur, 1.35);
    if (syl === "an") return this.voice("", "ah", freq, t, dur, 1, true);
    return this.voice("n", "ah", freq, t, dur, 1);
  },
  voice(consonant, vowel, freq, t, dur, stress = 1, endsInN = false) {
    const c = Sound.ctx;
    const V = vowel === "oo" ? [350, 850, 2700] : [800, 1250, 2700]; // vowel formants
    const NASAL = 260;
    const src = c.createOscillator();
    src.type = "sawtooth";
    src.frequency.setValueAtTime(freq, t);
    const vib = c.createOscillator();
    vib.frequency.value = 6;
    const vibAmt = c.createGain();
    vibAmt.gain.setValueAtTime(0, t);
    vibAmt.gain.linearRampToValueAtTime(freq * 0.015, t + dur);
    vib.connect(vibAmt).connect(src.frequency);

    const env = c.createGain();
    env.connect(this.out);
    const formant = (f, q, g) => {
      const bp = c.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.setValueAtTime(f, t);
      bp.Q.value = q;
      const gain = c.createGain();
      gain.gain.setValueAtTime(g, t);
      src.connect(bp).connect(gain).connect(env);
      return { bp, gain };
    };
    const F1 = formant(V[0], 4, 1.4);
    const F2 = formant(V[1], 5, vowel === "oo" ? 0.4 : 0.9);
    formant(V[2], 8, 0.3);
    const dry = c.createBiquadFilter();
    dry.type = "lowpass";
    dry.frequency.value = 2000;
    const dryG = c.createGain();
    dryG.gain.value = 0.12;
    src.connect(dry).connect(dryG).connect(env);

    const v = 0.45 * stress;
    const f2Open = vowel === "oo" ? 0.4 : 0.9;
    env.gain.setValueAtTime(0.0001, t);
    if (consonant === "b") {
      env.gain.exponentialRampToValueAtTime(v, t + 0.02);
      F1.bp.frequency.setValueAtTime(350, t);
      F1.bp.frequency.exponentialRampToValueAtTime(V[0], t + 0.05);
    } else if (consonant === "n" || consonant === "m") {
      env.gain.exponentialRampToValueAtTime(v * 0.45, t + 0.015);
      env.gain.setValueAtTime(v * 0.45, t + 0.05);
      env.gain.exponentialRampToValueAtTime(v, t + 0.08);
      F1.bp.frequency.setValueAtTime(NASAL, t);
      F1.bp.frequency.setValueAtTime(NASAL, t + 0.05);
      F1.bp.frequency.exponentialRampToValueAtTime(V[0], t + 0.09);
      F2.gain.gain.setValueAtTime(0.12, t);
      F2.gain.gain.setValueAtTime(0.12, t + 0.05);
      F2.gain.gain.linearRampToValueAtTime(f2Open, t + 0.09);
    } else {
      env.gain.exponentialRampToValueAtTime(v, t + 0.03);
    }
    let endLevel = v;
    if (endsInN) {
      F1.bp.frequency.setValueAtTime(V[0], t + dur * 0.55);
      F1.bp.frequency.exponentialRampToValueAtTime(NASAL, t + dur * 0.8);
      F2.gain.gain.setValueAtTime(f2Open, t + dur * 0.55);
      F2.gain.gain.linearRampToValueAtTime(0.12, t + dur * 0.8);
      env.gain.setValueAtTime(v, t + dur * 0.6);
      env.gain.exponentialRampToValueAtTime(v * 0.45, t + dur * 0.85);
      endLevel = v * 0.45;
    }
    env.gain.setValueAtTime(endLevel, t + dur - 0.04);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    src.start(t); vib.start(t);
    src.stop(t + dur + 0.05); vib.stop(t + dur + 0.05);
  },
  lead(freq, t, dur) {
    const c = Sound.ctx;
    const o = c.createOscillator(), g = c.createGain();
    o.type = "square";
    o.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.06, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.out);
    o.start(t); o.stop(t + dur + 0.05);
  },
  bass(freq, t, dur) {
    const c = Sound.ctx;
    const o = c.createOscillator(), g = c.createGain();
    o.type = "triangle";
    o.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.3, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.out);
    o.start(t); o.stop(t + dur + 0.05);
  },
  kick(t) {
    const c = Sound.ctx;
    const o = c.createOscillator(), g = c.createGain();
    o.frequency.setValueAtTime(140, t);
    o.frequency.exponentialRampToValueAtTime(45, t + 0.12);
    g.gain.setValueAtTime(0.5, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.15);
    o.connect(g).connect(this.out);
    o.start(t); o.stop(t + 0.2);
  },
  noiseHit(t, dur, vol, type, freq) {
    const c = Sound.ctx;
    const s = c.createBufferSource();
    s.buffer = Sound.noiseBuf;
    const f = c.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    const g = c.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(this.out);
    s.start(t); s.stop(t + dur + 0.02);
  },
  snare(t) { this.noiseHit(t, 0.12, 0.18, "bandpass", 1800); },
  hat(t, vol) { this.noiseHit(t, 0.04, vol, "highpass", 7000); },
};

// Music plays during the game, stops for the blender, game over and menu
function syncMusic() {
  if (solving) return;
  const want = PAUSABLE.includes(mode) && !paused;
  if (want && !Music.playing) Music.start();
  else if (!want && Music.playing) Music.stop();
}

// ================= INPUT =================
const keys = {};
const pointers = new Map();
const GAME_KEYS = [" ", "arrowup", "arrowdown", "arrowleft", "arrowright"];

window.addEventListener("keydown", (e) => {
  Sound.init();
  const k = e.key.toLowerCase();
  if (GAME_KEYS.includes(k)) e.preventDefault();
  keys[k] = true;
  if (k === "m" && !e.repeat) Sound.muted = !Sound.muted;
  if (k === "n" && !e.repeat) Music.enabled = !Music.enabled;
  if ((k === "p" || k === "escape") && !e.repeat) setPaused(!paused);
  if ((k === " " || k === "enter") && !e.repeat) {
    if (mode === "title") startGame();
    else if (mode === "over") retry();
  }
});
window.addEventListener("keyup", (e) => { keys[e.key.toLowerCase()] = false; });
window.addEventListener("blur", () => { for (const k in keys) keys[k] = false; });

// Touch: right half = jump (or fly up), left half = duck
canvas.addEventListener("pointerdown", (e) => {
  Sound.init();
  const rect = canvas.getBoundingClientRect();
  pointers.set(e.pointerId, e.clientX - rect.left < rect.width / 2 ? "duck" : "jump");
});
const endPointer = (e) => pointers.delete(e.pointerId);
window.addEventListener("pointerup", endPointer);
window.addEventListener("pointercancel", endPointer);

const anyKey = (...ks) => ks.some((k) => keys[k]);
const touching = (a) => [...pointers.values()].includes(a);
// In the how-to-play demo the game presses the buttons itself (demoKeys)
let demoKeys = null;
let solving = false;
const wantJump = () => (demoKeys ? !!demoKeys.jump : anyKey(" ", "arrowup", "w") || touching("jump"));
const wantDuck = () => (demoKeys ? !!demoKeys.duck : anyKey("arrowdown", "s") || touching("duck"));
const wantSprint = () => (demoKeys ? false : anyKey("arrowright", "d"));

// ================= GAME STATE =================
// title | playing | cutscene | flying | warp | dying | over
let mode = "title";
let L = null; // everything about the current level
let titleScroll = 0;
let paused = false;
// Things you collect that carry over from level to level
let run = { suns: 0, waters: 0, hearts: 0 };

function startLevel(n, preset = null) {
  const cfg = preset ? preset.cfg : levelConfig(n);
  const world = preset ? structuredClone(preset.world) : cfg.volcano ? generateVolcano(cfg, n) : generateLevel(cfg, n);
  demoKeys = null;
  L = {
    n,
    cfg,
    phase: "run",
    palette: cfg.volcano ? VOLCANO_PALETTE : PALETTES[Math.max(0, n - 1) % PALETTES.length],
    distance: 0,
    frame: 0,
    timeLeft: cfg.timeLimit * 60,
    energy: SETTINGS.maxEnergy,
    hurt: 0,
    stumble: 0,
    player: { y: GROUND_Y, vy: 0, onGround: true, ducking: false, angle: 0 },
    ...world,
    particles: [],
    texts: [],
    shield: 0,
    alienGap: SETTINGS.alienStartGap,
    startRun: { ...run },
    cutT: 0,
    secondsLeft: 0,
  };
  mode = "playing";
  setPaused(false);
  showControls(true);
}

// The spaceship part at the end of each level
// ================= HOW TO PLAY (a demo the game plays by itself) =================
const DEMO_CAPTIONS = [
  [0, 1150, "Jump!", "Space, ↑ or W  (on a phone: tap the right side)"],
  [1150, 1800, "Duck!", "Hold ↓ or S  (on a phone: hold the left side)"],
  [1800, 2700, "Blueberries and knives get you straight away!", "Raspberries just take some energy ⚡"],
  [2700, 3600, "Grab suns ☀️ and splash through puddles 💧", "They give you energy. Every 5th one gives a bonus!"],
  [3600, 4550, "Jump up the wobbly cutting boards", "Hold → to run faster"],
  [4550, 6150, "Lava! Don't fall in", "Hop across the rock ledges and dodge the fireballs"],
  [6150, 99999, "Jump over banana peels", "Reach the portal before the timer runs out!"],
];
let demoShipObs = null;

function buildDemoLevel() {
  const cfg = { ...levelConfig(3), speed: 6, length: 6900, alien: false, volcano: false, lavaZone: false, timeLimit: 999 };
  const world = { fruits: [], knives: [], platforms: [], pickups: [], pits: [], fireballs: [], zone: null };
  world.fruits.push(makeFruit("rasp", 900, false));                     // jump
  world.fruits.push(makeFruit("blue", 1500, true));                     // duck
  world.knives.push({ x: 2100 });                                       // instant hazards
  world.fruits.push(makeFruit("blue", 2450, false));
  world.fruits.push(makeFruit("rasp", 3000, false));                    // energy
  world.pickups.push({ kind: "sun", x: 3010, y: GROUND_Y - 95, taken: false });
  world.pickups.push({ kind: "puddle", x: 3380, y: GROUND_Y, taken: false });
  world.platforms.push({ x: 3800, y: GROUND_Y - 80, w: 170, wobble: 0 }, { x: 4010, y: GROUND_Y - 150, w: 170, wobble: 0 });
  world.knives.push({ x: 4035 }, { x: 4080 });                          // knives under the boards
  world.pickups.push({ kind: "sun", x: 4095, y: GROUND_Y - 225, taken: false });
  world.pits.push({ x: 4700, w: 390 });                                 // lava lake with ledges
  world.platforms.push({ x: 4750, y: GROUND_Y - 70, w: 110, wobble: 0, rock: true }, { x: 4930, y: GROUND_Y - 125, w: 110, wobble: 0, rock: true });
  world.pits.push({ x: 5500, w: 110 });                                 // lava pit
  world.fireballs.push({ x: 6000, y: GROUND_Y - 18, vx: -3, wave: 0, t: 0, hit: false, heard: false });
  world.fruits.push(makeFruit("peel", 6400, false));                    // banana peel
  return { cfg, world };
}

const actionKeys = (a) => ({ jump: a === 1, duck: a === 2 });

// Find button presses that get through: try nothing / jump / duck a few frames at a time,
// backing up whenever the banana would get hurt or die. Returns one action per frame.
function planPhase(from, to, acts, stepN) {
  const snap = () => ({ L: structuredClone(L), mode });
  const load = (sv) => { L = structuredClone(sv.L); mode = sv.mode; };
  const stack = [{ s: snap(), i: 0, via: null }];
  let tries = 0;
  while (stack.length && tries++ < 200000) {
    const top = stack[stack.length - 1];
    if (top.i >= acts.length) { stack.pop(); continue; }
    load(top.s);
    const a = acts[top.i++];
    const energy = L.energy;
    for (let f = 0; f < stepN; f++) { demoKeys = actionKeys(a); update(); if (mode !== from) break; }
    if (mode === to) {
      const path = [...stack.slice(1).map((n) => n.via), a];
      return path.flatMap((x) => Array(stepN).fill(x));
    }
    // in the demo, don't take hits either (it's showing you how to do it properly)
    if (mode === from && L.energy >= energy) stack.push({ s: snap(), i: 0, via: a });
  }
  return null;
}

function startDemo() {
  hideOverlays();
  const preset = buildDemoLevel();
  demoShipObs = null;
  const saveRun = { ...run };
  solving = true;
  startLevel(0, preset);
  L.demo = true;
  const runPlan = planPhase("playing", "cutscene", [0, 2, 1], 4);
  while (mode === "cutscene") { demoKeys = {}; update(); }
  const flyPlan = mode === "flying" ? planPhase("flying", "warp", [0, 1], 3) : null;
  solving = false;
  run = saveRun;
  // now play it for real
  startLevel(0, preset);
  L.demo = true;
  L.plan = { run: runPlan || [], fly: flyPlan || [] };
  L.runI = 0;
  L.flyI = 0;
}

const DEMO_FLIGHT_CAPTION = [0, 0, "Fly the fruit bowl!", "Hold Space to go up, let go to come down. Dodge the blueberries!"];
function currentDemoCaption() {
  if (L.phase === "flight") return DEMO_FLIGHT_CAPTION;
  return DEMO_CAPTIONS.find(([a, b]) => L.distance >= a && L.distance < b) || null;
}

function drawDemoCaption() {
  const c = currentDemoCaption();
  if (!c) return;
  const [, , title, sub] = c;
  ctx.save();
  ctx.fillStyle = "rgba(255,248,230,0.92)";
  ctx.strokeStyle = "#3b2a1a";
  ctx.lineWidth = 3;
  const bw = 620, bh = 74, bx = W / 2 - bw / 2, by = 112;
  ctx.beginPath();
  ctx.roundRect ? ctx.roundRect(bx, by, bw, bh, 16) : ctx.rect(bx, by, bw, bh);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#3b2a1a";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `bold 26px ${TEXT_FONT}`;
  ctx.fillText(title, W / 2, by + 26);
  ctx.font = `17px ${TEXT_FONT}`;
  ctx.fillText(sub, W / 2, by + 54);
  ctx.restore();
}

// Start the current level again from the beginning
function replayLevel() {
  if (!L) return;
  if (L.demo) return startDemo();
  hideOverlays();
  run = { ...L.startRun };
  startLevel(L.n);
}

function startShip() {
  L.phase = "flight";
  L.distance = L.cfg.length;
  L.shipDist = 0;
  L.flyT = 0;
  L.ship = { y: 130, vy: 0 };
  L.flight = L.demo ? { ...flightConfig(2), length: 1800 } : flightConfig(L.n);
  if (L.demo) {
    if (!demoShipObs) demoShipObs = generateFlight(L.flight);
    L.shipObs = structuredClone(demoShipObs);
  } else {
    L.shipObs = generateFlight(L.flight);
  }
  L.particles = [];
  L.texts = [];
  L.shield = 0;
  L.shipRun = { ...run };
  mode = "flying";
}

function hideOverlays() {
  startScreen.classList.add("hidden");
  gameOverScreen.classList.add("hidden");
}
function startGame() { hideOverlays(); run = { suns: 0, waters: 0, hearts: 0 }; startLevel(1); }
function continueGame() { hideOverlays(); run = { suns: 0, waters: 0, hearts: 0 }; startLevel(bestLevel); }
// Try again from where you died (running part, or the spaceship part)
function retry() {
  hideOverlays();
  if (!L || L.won) return startGame();
  if (L.phase === "flight") { run = { ...L.shipRun }; startShip(); L.energy = SETTINGS.maxEnergy; }
  else { run = { ...L.startRun }; startLevel(L.n); }
}
function backToMenu() {
  hideOverlays();
  L = null;
  demoKeys = null;
  mode = "title";
  setPaused(false);
  showControls(false);
  bestEl.textContent = bestLevel;
  updateContinueButton();
  startScreen.classList.remove("hidden");
}

// ================= LEVEL BUILDING =================
// Fruit types: blue (blueberry), rasp (raspberry), melon (watermelon),
// rock (rock melon, rolls towards you), peel (banana peel, makes you slip)
const FRUIT_SIZE = { blue: 17, rasp: 20, melon: 30, rock: 24, peel: 14 };
function makeFruit(type, x, floating, surfaceY = GROUND_Y) {
  const r = FRUIT_SIZE[type];
  // Floating fruit sits at head height: duck under it (or jump right over it)
  let y = floating ? 345 - r : surfaceY - r;
  if (type === "peel") y = surfaceY - 6;
  const o = { type, x, y, r, floating, hit: false, bob: Math.random() * Math.PI * 2, spin: 0 };
  if (type === "rock") o.vx = -(1.5 + Math.random() * 1.5);
  return o;
}

function generateLevel(cfg, n) {
  const fruits = [], knives = [], platforms = [], pickups = [];
  const airDistance = 38 * cfg.speed * SETTINGS.sprintBoost; // how far a jump carries you
  const pick = () => (Math.random() < cfg.blueChance ? "blue" : "rasp");
  let x = 900; // a little run-up first
  const world = { fruits, knives, platforms, pickups, pits: [], fireballs: [], zone: null };
  let zone = null;
  if (cfg.lavaZone) {
    const start = cfg.length * 0.3;
    zone = { start, end: start + 4500 + Math.min(n, 40) * 50 };
  }

  while (x < cfg.length - 700) {
    if (zone && !world.zone && x >= zone.start) {
      // the lava zone
      const zs = x;
      x = addVolcanoSection(world, cfg, zs, Math.min(zone.end, cfg.length - 900), true);
      world.zone = { start: zs, end: x };
      continue;
    }
    const r = Math.random();
    if (r < cfg.platformChance) {
      // A staircase of cutting boards with knives underneath
      const tiers = n >= 3 && Math.random() < 0.5 ? 3 : 2;
      const w = 170, heights = [80, 150, 220];
      for (let t = 0; t < tiers; t++) platforms.push({ x: x + t * (w + 40), y: GROUND_Y - heights[t], w, wobble: 0 });
      const p2 = platforms[platforms.length - tiers + 1];
      const kCount = n >= 4 ? 3 : 2;
      for (let k = 0; k < kCount; k++) knives.push({ x: p2.x + 25 + k * 45 });
      const top = platforms[platforms.length - 1];
      pickups.push({ kind: "sun", x: top.x + top.w / 2, y: top.y - 75, taken: false });
      if (Math.random() < 0.5) {
        const f = makeFruit(pick(), top.x + top.w - 30, false, top.y);
        f.board = top; // bounces along with the board
        fruits.push(f);
      }
      x = top.x + top.w + 60;
    } else if (r < cfg.platformChance + cfg.knifeChance) {
      const count = Math.random() < cfg.groupChance ? 2 : 1;
      for (let k = 0; k < count; k++) knives.push({ x: x + k * 34 });
      x += (count - 1) * 34;
    } else {
      const sp = Math.random();
      if (sp < cfg.peelChance) {
        fruits.push(makeFruit("peel", x, false));
      } else if (sp < cfg.peelChance + cfg.watermelonChance) {
        fruits.push(makeFruit("melon", x, false));
      } else if (sp < cfg.peelChance + cfg.watermelonChance + cfg.rockMelonChance) {
        fruits.push(makeFruit("rock", x, false));
        x += 120; // extra room, it rolls towards you
      } else {
        const floating = Math.random() < cfg.floatChance;
        const count = Math.random() < cfg.groupChance ? (floating ? 3 : 2) : 1;
        const spacing = floating ? 44 : 38;
        for (let k = 0; k < count; k++) fruits.push(makeFruit(pick(), x + k * spacing, floating));
        x += (count - 1) * spacing;
      }
    }

    const gap = (airDistance * (1 - cfg.gapTight) + 90) * (1 + Math.random() * cfg.gapVariety);
    if (Math.random() < cfg.pickupChance) {
      const kind = Math.random() < 0.5 ? "puddle" : "sun";
      pickups.push({ kind, x: x + gap / 2, y: kind === "sun" ? GROUND_Y - 95 : GROUND_Y, taken: false });
    }
    x += gap;
  }
  return world;
}

// Volcano pieces between world x = start and end: lava pits, lava lakes with
// rock ledges, a few knives and fruit, and fireballs. Returns where it finished.
function addVolcanoSection(world, cfg, start, end, lakeFirst = false) {
  const { fruits, knives, platforms, pickups, pits, fireballs } = world;
  const airDistance = 38 * cfg.speed * SETTINGS.sprintBoost;
  let x = start;
  let first = true;
  while (x < end) {
    const r = first && lakeFirst ? 0.5 : Math.random() * (lakeFirst ? 0.8 : 1); // zones: lava only, no fruit
    first = false;
    if (r < 0.35) {
      // a lava pit to jump over
      const w = 90 + Math.random() * 70;
      pits.push({ x, w });
      x += w;
    } else if (r < 0.65) {
      // a lava lake: hop across the rock ledges
      const count = 2 + Math.floor(Math.random() * 2);
      const lw = 110, between = 70;
      const heights = [70, 125, 85, 140]; // first ledge is always the low one, so you can reach it from the ground
      const shift = 0;
      const lakeStart = x;
      let lx = x + 50;
      for (let i = 0; i < count; i++) {
        platforms.push({ x: lx, y: GROUND_Y - heights[(i + shift) % 4], w: lw, wobble: 0, rock: true });
        lx += lw + between;
      }
      const lakeEnd = lx - between + 50;
      pits.push({ x: lakeStart, w: lakeEnd - lakeStart });
      if (Math.random() < 0.5) {
        const top = platforms[platforms.length - 1];
        pickups.push({ kind: "sun", x: top.x + top.w / 2, y: top.y - 75, taken: false });
      }
      x = lakeEnd;
    } else if (r < 0.8) {
      knives.push({ x });
    } else {
      fruits.push(makeFruit(Math.random() < 0.6 ? "blue" : "rasp", x, Math.random() < 0.3));
    }
    x += (airDistance * (1 - cfg.gapTight) + 90) * (1 + Math.random() * cfg.gapVariety);
  }
  // Fireballs fly across from the right at three heights:
  // low (jump over), middle (duck under), high (watch out on the ledges)
  for (let fx = start + 600; fx < x + 300; fx += 450 + Math.random() * 500) {
    const lane = Math.random();
    const y = lane < 0.4 ? GROUND_Y - 18 : lane < 0.75 ? 330 : 205;
    fireballs.push({ x: fx, y, vx: -(3 + Math.random() * 3), wave: lane >= 0.75 ? 20 : 0, t: 0, hit: false, heard: false });
  }
  return x;
}

// A whole volcano level
function generateVolcano(cfg, n) {
  const world = { fruits: [], knives: [], platforms: [], pickups: [], pits: [], fireballs: [], zone: null };
  addVolcanoSection(world, cfg, 900, cfg.length - 800);
  return world;
}


function generateFlight(fc) {
  const obs = [];
  let x = 650;
  let c = 200; // centre of the hole in the last wall
  while (x < fc.length - 200) {
    if (Math.random() < fc.gateChance) {
      const lo = 60 + fc.gap / 2 - 20, hi = GROUND_Y - 30 - fc.gap / 2 + 20;
      c = Math.max(lo, Math.min(hi, c + (Math.random() - 0.5) * 220));
      for (let y = 30; y <= GROUND_Y - 10; y += 34) {
        if (Math.abs(y - c) > fc.gap / 2) obs.push({ x, y, r: 17, hit: false });
      }
    } else {
      const count = 1 + Math.floor(Math.random() * 2);
      for (let k = 0; k < count; k++) obs.push({ x: x + k * 60, y: 60 + Math.random() * (GROUND_Y - 110), r: 17, hit: false });
    }
    x += fc.speed * 45 + Math.random() * fc.speed * 25;
  }
  return obs;
}

// ================= UPDATE =================
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function fireballY(fb) {
  return fb.y + Math.sin(fb.t * 0.08) * fb.wave;
}

function fruitY(o) {
  return o.floating ? o.y + Math.sin(L.frame * 0.08 + o.bob) * 3 : o.y;
}

function playerBox(p) {
  const s = p.ducking ? DUCK : STAND;
  const inset = 5; // slightly forgiving hitbox
  return { x: PLAYER_X - s.w / 2 + inset, y: p.y - s.h + inset, w: s.w - inset * 2, h: s.h - inset };
}

function circleHitsBox(cx, cy, r, b) {
  const nx = clamp(cx, b.x, b.x + b.w);
  const ny = clamp(cy, b.y, b.y + b.h);
  return (cx - nx) ** 2 + (cy - ny) ** 2 < r * r;
}
function boxesTouch(a, b) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}
const knifeBox = (sx) => ({ x: sx - 5, y: GROUND_Y - 54, w: 10, h: 54 });

function floatText(text, x, y, color = "white") {
  L.texts.push({ text, x, y, color, life: 70 });
}

function gainEnergy(kind, x, y) {
  run[kind]++;
  L.energy = Math.min(SETTINGS.maxEnergy, L.energy + SETTINGS.pickupEnergy);
  Sound.ring();
  splat(x, y, "#fff3a0", 10, 3);
  // Every 5th sun or puddle: a bonus
  if ((run.suns + run.waters) % SETTINGS.bonusEvery === 0) {
    if (L.energy < SETTINGS.maxEnergy) {
      L.energy = Math.min(SETTINGS.maxEnergy, L.energy + SETTINGS.bonusEnergy);
      floatText("Energy boost!", PLAYER_X + 40, L.player.y - 70, "#52d273");
    } else if (run.hearts < SETTINGS.maxHearts) {
      run.hearts++;
      floatText("+1 ❤️", PLAYER_X + 40, L.player.y - 70, "#ff8fab");
    } else {
      floatText("Super banana!", PLAYER_X + 40, L.player.y - 70, "#ffd93b");
    }
    Sound.bonus();
  }
}

function updatePlaying() {
  L.frame++;
  const p = L.player;
  const cfg = L.cfg;

  let speed = cfg.speed;
  if (wantSprint()) speed *= SETTINGS.sprintBoost;
  if (L.stumble > 0) { speed *= SETTINGS.stumbleSlow; L.stumble--; }
  L.distance += speed;

  // The fruit alien chases you (every 20th level)
  if (cfg.alien) {
    const back = SETTINGS.alienFallBack * (wantSprint() ? 4 : 1);
    L.alienGap = Math.min(L.alienGap + back, SETTINGS.alienStartGap + 80);
    if (L.alienGap < 230 && L.frame % 150 === 0) Sound.growl();
    if (L.alienGap < SETTINGS.alienCatchGap && L.shield <= 0) return die("alien");
  }
  if (L.hurt > 0) L.hurt--;
  L.timeLeft--;

  // Jump / duck / fall
  if (p.onGround && wantJump()) { p.vy = -SETTINGS.jumpPower; p.onGround = false; Sound.jump(); }
  p.ducking = p.onGround && wantDuck();
  p.vy += SETTINGS.gravity + (!p.onGround && wantDuck() ? 1.2 : 0); // hold duck in the air to drop faster
  let newY = p.y + p.vy;
  let landed = false;

  // Land on top of cutting boards (you can jump up through them from below)
  let board = null;
  if (p.vy >= 0) {
    let best = Infinity;
    for (const pl of L.platforms) {
      const sx = pl.x - L.distance + PLAYER_X;
      if (PLAYER_X + 14 < sx || PLAYER_X - 14 > sx + pl.w) continue;
      if (p.y <= pl.y + 0.5 && newY >= pl.y && pl.y < best) { best = pl.y; board = pl; }
    }
    if (best < Infinity) { newY = best; landed = true; }
  }
  const overLava = L.pits.some((pt) => {
    const sx = pt.x - L.distance + PLAYER_X;
    return PLAYER_X - 8 > sx && PLAYER_X + 8 < sx + pt.w;
  });
  if (overLava && newY > GROUND_Y + 2) p.sinking = true; // once you're in the lava, you can't get out
  if (newY >= GROUND_Y && !overLava && !p.sinking) { newY = GROUND_Y; landed = true; board = null; }
  p.y = newY;

  // Boards wobble when you land on them, and jiggle a little while you stand on them
  if (p.sinking && p.y > GROUND_Y + 30) return die("lava");

  if (board && !board.rock && board !== p.board) {
    board.wobble = 1;
    Sound.boing();
  }
  if (board && !board.rock) board.wobble = Math.max(board.wobble, 0.25);
  p.board = board;
  for (const pl of L.platforms) if (pl.wobble > 0) pl.wobble = pl.wobble < 0.01 ? 0 : pl.wobble * 0.965;
  if (landed) {
    if (!p.onGround) splat(PLAYER_X, p.y, "#c9a27a", 5, 2);
    p.vy = 0;
    p.onGround = true;
    p.angle = 0;
  } else {
    p.onGround = false;
    p.angle += 0.18; // Geometry Dash style spin
  }

  for (const o of L.fruits) {
    if (o.type !== "rock" || o.hit) continue;
    const sx = o.x - L.distance + PLAYER_X;
    if (sx < W + 150) { o.x += o.vx; o.spin += o.vx / o.r; } // starts rolling once it's nearly on screen
  }
  if (p.slip > 0) p.slip--;

  if (L.zone && !L.zoneWarned && L.distance > L.zone.start - 450) {
    L.zoneWarned = true;
    floatText("🌋 Lava zone!", W / 2, 170, "#ffb703");
    Sound.whoosh();
  }

  for (const fb of L.fireballs) {
    if (fb.hit) continue;
    const sx = fb.x - L.distance + PLAYER_X;
    if (sx < W + 60) {
      fb.x += fb.vx;
      fb.t++;
      if (!fb.heard) { fb.heard = true; Sound.whoosh(); }
    }
  }

  const box = playerBox(p);
  if (L.shield > 0) L.shield--;
  const safe = L.shield > 0;

  // Knives dice you up
  for (const k of L.knives) {
    if (safe) break;
    const sx = k.x - L.distance + PLAYER_X;
    if (Math.abs(sx - PLAYER_X) > 60) continue;
    if (boxesTouch(box, knifeBox(sx))) return die("knife");
  }

  // Fruit
  for (const o of L.fruits) {
    if (safe) break;
    if (o.hit) continue;
    const sx = o.x - L.distance + PLAYER_X;
    if (Math.abs(sx - PLAYER_X) > 80) continue;
    const oy = fruitY(o);
    if (!circleHitsBox(sx, oy, o.r * 0.85, box)) continue;

    if (o.type === "blue") {
      o.hit = true;
      splat(sx, oy, "#3b4cca", 20);
      return die("blue");
    }
    if (o.type === "peel" && !p.onGround) continue; // you only slip if you step on it
    if (L.hurt > 0) continue; // still flashing from the last hit
    o.hit = true;
    const hit = {
      rasp: { dmg: SETTINGS.raspberryDamage, color: "#e8284f", stumble: SETTINGS.stumbleFrames },
      melon: { dmg: SETTINGS.watermelonDamage, color: "#ff4d6d", stumble: 50 },
      rock: { dmg: SETTINGS.rockMelonDamage, color: "#ffa94d", stumble: SETTINGS.stumbleFrames },
      peel: { dmg: SETTINGS.peelDamage, color: "#ffd93b", stumble: 40 },
    }[o.type];
    L.energy -= hit.dmg;
    if (cfg.alien) L.alienGap -= SETTINGS.alienHitJump;
    L.hurt = SETTINGS.hurtFrames;
    L.stumble = hit.stumble;
    splat(sx, oy, hit.color, o.type === "melon" ? 22 : 14);
    if (o.type === "melon") splat(sx, oy, "#2b9348", 8);
    if (o.type === "peel") { p.slip = 40; floatText("Whoa!", PLAYER_X + 30, p.y - 70, "#ffd93b"); }
    if (L.energy <= 0) { L.energy = 0; return die(o.type); }
    if (o.type === "peel") Sound.slip(); else Sound.hurt();
  }

  // Fireballs
  for (const fb of L.fireballs) {
    if (safe || fb.hit) continue;
    const sx = fb.x - L.distance + PLAYER_X;
    if (Math.abs(sx - PLAYER_X) > 60) continue;
    if (!circleHitsBox(sx, fireballY(fb), 11, box) || L.hurt > 0) continue;
    fb.hit = true;
    L.energy -= SETTINGS.fireballDamage;
    L.hurt = SETTINGS.hurtFrames;
    L.stumble = SETTINGS.stumbleFrames;
    if (cfg.alien) L.alienGap -= SETTINGS.alienHitJump;
    splat(sx, fireballY(fb), "#ff9f1c", 16);
    floatText("Ouch, hot!", PLAYER_X + 30, p.y - 70, "#ff9f1c");
    if (L.energy <= 0) { L.energy = 0; return die("fire"); }
    Sound.hurt();
  }

  // Energy pickups
  for (const pk of L.pickups) {
    if (pk.taken) continue;
    const sx = pk.x - L.distance + PLAYER_X;
    if (Math.abs(sx - PLAYER_X) > 70) continue;
    if (pk.kind === "sun" && circleHitsBox(sx, pk.y, 18, box)) {
      pk.taken = true;
      gainEnergy("suns", sx, pk.y);
    } else if (pk.kind === "puddle" && p.y >= GROUND_Y - 2 && Math.abs(sx - PLAYER_X) < 45) {
      pk.taken = true;
      gainEnergy("waters", sx, GROUND_Y - 5);
      splat(sx, GROUND_Y - 5, "#5ab4ff", 12, 4);
    }
  }

  if (L.distance >= cfg.length) {
    L.distance = cfg.length;
    L.secondsLeft = Math.ceil(L.timeLeft / 60);
    L.cutT = 0;
    mode = "cutscene";
    Sound.portal();
    return;
  }
  if (L.timeLeft <= 0) return die("time");
}

// Banana into portal → spaceship beams you up → flight
function updateCutscene() {
  L.cutT++;
  if (L.cutT >= 160) startShip();
}

function updateFlying() {
  L.flyT++;
  const s = L.ship;
  const fc = L.flight;
  L.shipDist += fc.speed;

  if (wantJump()) s.vy -= SETTINGS.shipLift;
  else s.vy += SETTINGS.shipFall;
  s.vy = clamp(s.vy, -6.5, 6.5);
  s.y += s.vy;
  if (s.y < 40) { s.y = 40; s.vy = 0; }
  if (s.y > GROUND_Y - 30) { s.y = GROUND_Y - 30; s.vy = 0; }

  if (L.flyT % 3 === 0) {
    L.particles.push({ x: SHIP_X - 32, y: s.y + 8, vx: -3, vy: Math.random() - 0.5, life: 18, color: "#ffb347", size: 4, float: true });
  }

  const box = { x: SHIP_X - 30, y: s.y - 18, w: 60, h: 32 };
  if (L.shield > 0) L.shield--;
  for (const o of L.shipObs) {
    if (L.shield > 0) break;
    if (o.hit) continue;
    const sx = o.x - L.shipDist + SHIP_X;
    if (Math.abs(sx - SHIP_X) > 70) continue;
    if (circleHitsBox(sx, o.y, o.r * 0.85, box)) {
      o.hit = true;
      splat(sx, o.y, "#3b4cca", 20);
      return die("shipblue");
    }
  }

  if (L.shipDist >= fc.length) {
    mode = "warp";
    L.warpT = 0;
    Sound.portal();
    const next = Math.min(L.n + 1, MAX_LEVEL);
    if (next > bestLevel) {
      bestLevel = next;
      try { localStorage.setItem("dtfs-best-level", bestLevel); } catch (e) {}
    }
  }
}

function updateWarp() {
  L.warpT++;
  if (L.warpT >= 150) {
    if (L.demo) return backToMenu();
    if (L.n >= MAX_LEVEL) return showWin();
    startLevel(L.n + 1);
  }
}

// ---------- Dying ----------
function die(reason) {
  // A heart saves you once (but not from running out of time)
  if (reason !== "time" && run.hearts > 0) {
    run.hearts--;
    L.shield = SETTINGS.shieldFrames;
    if (L.energy <= 0) L.energy = SETTINGS.raspberryDamage;
    const y = L.phase === "flight" ? L.ship.y : L.player.y - 25;
    const x = L.phase === "flight" ? SHIP_X : PLAYER_X;
    floatText("Saved by a ❤️!", x + 60, y - 50, "#ff8fab");
    if (reason === "alien") L.alienGap = 300;
    if (reason === "lava") {
      // pop back out onto the far side of the lava
      const pit = L.pits.find((pt) => L.distance >= pt.x - 10 && L.distance <= pt.x + pt.w + 10);
      if (pit) L.distance = pit.x + pit.w + 15;
      L.player.y = GROUND_Y; L.player.vy = 0; L.player.onGround = true; L.player.sinking = false;
    }
    splat(x, y, "#ff8fab", 18, 4);
    Sound.save();
    return;
  }
  L.deathReason = reason;
  L.deathT = 0;
  L.deathStyle = reason === "knife" ? "dice" : reason === "alien" ? "eaten" : reason === "lava" ? "lava" : "blender";
  if (L.phase === "flight") { L.deadX = SHIP_X; L.deadY = L.ship.y; }
  else { L.deadX = PLAYER_X; L.deadY = L.player.y - 25; }
  mode = "dying";

  if (L.deathStyle === "dice") {
    Sound.chop();
    L.dice = [];
    for (let i = 0; i < 10; i++) {
      L.dice.push({
        kind: i < 7 ? "slice" : "peel",
        x: L.deadX + (Math.random() - 0.5) * 20,
        y: L.deadY + (Math.random() - 0.5) * 20,
        vx: (Math.random() - 0.5) * 8,
        vy: -3 - Math.random() * 6,
        rot: Math.random() * 6,
        vr: i === 0 ? 0 : (Math.random() - 0.5) * 0.4,
      });
    }
  } else if (L.deathStyle === "lava") {
    Sound.sizzle();
  } else if (L.deathStyle === "eaten") {
    Sound.growl();
  } else {
    Sound.squash();
  }
}

const BLENDER_TIME = 210;
const EATEN_TIME = 130;
const DICE_TIME = 90;
function updateDying() {
  L.deathT++;
  if (L.deathStyle === "lava") {
    if (L.deathT % 6 === 0 && L.deathT < 60) splat(L.deadX + (Math.random() - 0.5) * 30, GROUND_Y + 5, "#ffb703", 3, 3);
    if (L.deathT >= 110) showGameOver();
    return;
  }
  if (L.deathStyle === "eaten") {
    if (L.deathT === 30 || L.deathT === 50 || L.deathT === 70) Sound.chomp();
    if (L.deathT === 90) Sound.burp();
    if (L.deathT >= EATEN_TIME) showGameOver();
    return;
  }
  if (L.deathStyle === "blender") {
    if (L.deathT === 75) Sound.blend(1.2);
    if (L.deathT === 150) Sound.ding();
    if (L.deathT >= BLENDER_TIME) showGameOver();
  } else {
    for (const d of L.dice) {
      d.vy += 0.45;
      d.x += d.vx;
      d.y += d.vy;
      d.rot += d.vr;
      if (d.y > GROUND_Y - 5) { d.y = GROUND_Y - 5; d.vy *= -0.35; d.vx *= 0.7; d.vr *= 0.6; }
      if (d.x < 15 || d.x > W - 15) { d.x = clamp(d.x, 15, W - 15); d.vx *= -0.6; }
    }
    if (L.deathT >= DICE_TIME) showGameOver();
  }
}

function showWin() {
  mode = "over";
  L.won = true;
  goTitle.textContent = `You beat all ${MAX_LEVEL} levels!`;
  goMsg.textContent = `Banana champion! You collected ${run.suns} suns and ${run.waters} puddles.`;
  retryBtn.textContent = "Play again";
  gameOverScreen.classList.remove("hidden");
}

function showGameOver() {
  mode = "over";
  retryBtn.textContent = "Try again";
  const msgs = {
    blue: ["Blended!", "A blueberry got you. You're a banana milkshake now."],
    rasp: ["Blended!", "Too many raspberries. Banana milkshake time."],
    time: ["Out of time!", "The blender got you."],
    knife: ["Diced!", "Watch out for the knives."],
    alien: ["Gobbled!", "The fruit alien caught you. Keep running and don't trip!"],
    lava: ["Toasted!", "You fell in the lava."],
    fire: ["Toasted!", "Too many fireballs."],
    melon: ["Blended!", "Squashed by a watermelon."],
    rock: ["Blended!", "Flattened by a rolling rock melon."],
    peel: ["Blended!", "Slipped on one banana peel too many."],
    shipblue: ["Blended!", "Your spaceship hit a blueberry."],
  };
  const [title, line] = msgs[L.deathReason];
  goTitle.textContent = title;
  goMsg.textContent = L.phase === "flight"
    ? `${line} Level ${L.n}, in the spaceship.`
    : `${line} Level ${L.n}: you got ${Math.floor((L.distance / L.cfg.length) * 100)}% of the way.`;
  gameOverScreen.classList.remove("hidden");
}

// Juice splats and dust
function splat(x, y, color, count, power = 5) {
  if (!L) return;
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const s = Math.random() * power + 1;
    L.particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 2, life: 30 + Math.random() * 20, color, size: 2 + Math.random() * 4 });
  }
}
function updateParticles() {
  for (const pt of L.particles) {
    pt.x += pt.vx;
    pt.y += pt.vy;
    if (!pt.float) pt.vy += 0.3;
    pt.life--;
  }
  L.particles = L.particles.filter((pt) => pt.life > 0);
  for (const tx of L.texts) { tx.y -= 0.6; tx.life--; }
  L.texts = L.texts.filter((tx) => tx.life > 0);
}

const PAUSABLE = ["playing", "cutscene", "flying", "warp"];
function setPaused(on) {
  paused = on && PAUSABLE.includes(mode);
  pauseBtn.textContent = paused ? "▶ Resume" : "⏸ Pause";
  if (paused) for (const k in keys) keys[k] = false;
}
function showControls(on) {
  controls.classList.toggle("hidden", !on);
}

function update() {
  if (paused) { syncMusic(); return; }
  if (L && L.demo && L.plan && !solving) {
    if (mode === "playing") demoKeys = actionKeys(L.plan.run[L.runI++] || 0);
    else if (mode === "flying") demoKeys = actionKeys(L.plan.fly[L.flyI++] || 0);
    else demoKeys = {};
  }
  if (mode === "title") { titleScroll += 3; syncMusic(); return; }
  if (mode === "playing") updatePlaying();
  else if (mode === "cutscene") updateCutscene();
  else if (mode === "flying") updateFlying();
  else if (mode === "warp") updateWarp();
  else if (mode === "dying") updateDying();
  if (L) updateParticles();
  syncMusic();
}

// ================= DRAWING =================
const lerp = (a, b, k) => a + (b - a) * k;
const easeOut = (k) => 1 - (1 - k) ** 3;
function easeOutBounce(x) {
  const n1 = 7.5625, d1 = 2.75;
  if (x < 1 / d1) return n1 * x * x;
  if (x < 2 / d1) return n1 * (x -= 1.5 / d1) * x + 0.75;
  if (x < 2.5 / d1) return n1 * (x -= 2.25 / d1) * x + 0.9375;
  return n1 * (x -= 2.625 / d1) * x + 0.984375;
}

function outlinedText(text, x, y, size, fill = "white") {
  ctx.font = `bold ${size}px ${TEXT_FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  ctx.lineWidth = Math.max(3, size / 7);
  ctx.strokeStyle = "#3b2a1a";
  ctx.strokeText(text, x, y);
  ctx.fillStyle = fill;
  ctx.fillText(text, x, y);
}

function drawBackground(dist, pal) {
  const sky = ctx.createLinearGradient(0, 0, 0, GROUND_Y);
  sky.addColorStop(0, pal.skyTop);
  sky.addColorStop(1, pal.skyBot);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);

  ctx.fillStyle = pal.cloud || "rgba(255,255,255,0.4)";
  const span = W + 200;
  for (let i = 0; i < 6; i++) {
    const cx = (((i * 170 - dist * 0.15) % span) + span) % span - 100;
    const cy = 60 + ((i * 47) % 90);
    ctx.beginPath();
    ctx.arc(cx, cy, 22, 0, Math.PI * 2);
    ctx.arc(cx + 25, cy - 10, 26, 0, Math.PI * 2);
    ctx.arc(cx + 52, cy, 20, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = pal.hill;
  ctx.beginPath();
  ctx.moveTo(0, GROUND_Y);
  for (let x = 0; x <= W; x += 10) {
    const t = x + dist * 0.4;
    ctx.lineTo(x, GROUND_Y - 60 - 30 * Math.sin(t * 0.01) - 15 * Math.sin(t * 0.023));
  }
  ctx.lineTo(W, GROUND_Y);
  ctx.fill();

  ctx.fillStyle = pal.ground;
  ctx.fillRect(0, GROUND_Y, W, 14);
  ctx.fillStyle = pal.dirt;
  ctx.fillRect(0, GROUND_Y + 14, W, H - GROUND_Y - 14);
  ctx.fillStyle = "rgba(0,0,0,0.12)";
  for (let x = -(dist % 40); x < W; x += 40) ctx.fillRect(x, GROUND_Y + 26, 18, 8);
}

// The banana kid. s = { angle, scale, ducking, face, phase, air }
// face: "happy" | "scared" | "sad"
function drawBanana(x, bottomY, s, alpha = 1) {
  const scale = s.scale ?? 1;
  const squash = s.ducking ? 0.55 : 1;
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.translate(x, bottomY - 31 * scale * squash);
  ctx.rotate(s.angle || 0);
  ctx.scale(scale * (s.ducking ? 1.2 : 1), scale * squash);
  drawBananaKid(s);
  ctx.restore();
}

function drawBananaKid(s) {
  const air = !!s.air;
  const swing = air ? 0 : Math.sin(s.phase ?? 0);
  ctx.lineCap = "round";

  // Legs with red sneakers
  ctx.strokeStyle = "#5c3b12";
  ctx.lineWidth = 3.5;
  const legs = air ? [[-7, 0.5], [2, -0.4]] : [[-7, swing * 0.6], [2, -swing * 0.6]];
  for (const [lx, a] of legs) {
    ctx.save();
    ctx.translate(lx, 18);
    ctx.rotate(a);
    const len = air ? 8 : 10;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, len); ctx.stroke();
    ctx.fillStyle = "#e63946";
    ctx.beginPath(); ctx.ellipse(2.5, len + 1, 4.5, 2.6, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  // Arms with white gloves (up in the air when jumping)
  ctx.lineWidth = 3;
  const arms = air ? [[-14, 2.6], [8, -2.6]] : [[-14, 0.3 + swing * 0.5], [8, -0.3 + swing * 0.5]];
  for (const [ax, a] of arms) {
    ctx.save();
    ctx.translate(ax, 2);
    ctx.rotate(a);
    ctx.strokeStyle = "#5c3b12";
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, 11); ctx.stroke();
    ctx.fillStyle = "white";
    ctx.strokeStyle = "#555";
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(0, 13, 3.2, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.lineWidth = 3;
    ctx.restore();
  }

  // Banana body
  const g = ctx.createLinearGradient(-16, 0, 10, 0);
  g.addColorStop(0, "#f4b400");
  g.addColorStop(0.5, "#ffe14d");
  g.addColorStop(1, "#f2c200");
  ctx.fillStyle = g;
  ctx.strokeStyle = "#7a4f00";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(4, -24);
  ctx.quadraticCurveTo(-34, 0, 4, 22);
  ctx.quadraticCurveTo(-2, 0, 10, -22);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // stem and tip
  ctx.fillStyle = "#6b4a1a";
  ctx.beginPath();
  ctx.moveTo(4, -23); ctx.lineTo(10, -21); ctx.lineTo(12, -29); ctx.lineTo(7, -30);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath(); ctx.arc(4, 21, 2.2, 0, Math.PI * 2); ctx.fill();
  // shine
  ctx.strokeStyle = "rgba(255,255,255,0.55)";
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(-10, -12); ctx.quadraticCurveTo(-15, 0, -10, 10); ctx.stroke();

  drawFace(-6, -4, s.face || "happy");
}

// A face centred at (cx, cy). mood: "happy" | "scared" | "sad"
function drawFace(cx, cy, mood) {
  ctx.lineCap = "round";
  // eyes
  for (const ex of [cx - 3.5, cx + 3.5]) {
    ctx.fillStyle = "white";
    ctx.strokeStyle = "#3b2a1a";
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(ex, cy - 4, 3.3, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#1b1b1b";
    ctx.beginPath(); ctx.arc(ex + (mood === "sad" ? 0 : 0.7), cy - 3.6 + (mood === "sad" ? 0.8 : 0), mood === "scared" ? 1.2 : 1.7, 0, Math.PI * 2); ctx.fill();
  }
  ctx.strokeStyle = "#3b2a1a";
  ctx.lineWidth = 1.5;
  if (mood === "happy") {
    ctx.fillStyle = "rgba(255,120,140,0.5)";
    ctx.beginPath(); ctx.arc(cx - 7, cy + 2, 2.2, 0, Math.PI * 2); ctx.arc(cx + 7, cy + 2, 2.2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#7a1f1f";
    ctx.beginPath(); ctx.arc(cx, cy + 2, 4.5, 0, Math.PI); ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#ff7a8a";
    ctx.beginPath(); ctx.arc(cx, cy + 5, 2, 0, Math.PI); ctx.fill();
  } else if (mood === "scared") {
    ctx.beginPath(); ctx.moveTo(cx - 6, cy - 10); ctx.lineTo(cx - 2, cy - 9); ctx.moveTo(cx + 2, cy - 9); ctx.lineTo(cx + 6, cy - 10); ctx.stroke();
    ctx.fillStyle = "#7a1f1f";
    ctx.beginPath(); ctx.ellipse(cx, cy + 4, 2.6, 3.4, 0, 0, Math.PI * 2); ctx.fill();
  } else {
    // sad: droopy eyebrows, frown and a tear
    ctx.beginPath(); ctx.moveTo(cx - 6.5, cy - 8); ctx.lineTo(cx - 2, cy - 9.5); ctx.moveTo(cx + 2, cy - 9.5); ctx.lineTo(cx + 6.5, cy - 8); ctx.stroke();
    ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.arc(cx, cy + 7, 4, 1.15 * Math.PI, 1.85 * Math.PI); ctx.stroke();
    ctx.fillStyle = "#5ab4ff";
    ctx.beginPath(); ctx.moveTo(cx - 5, cy - 1); ctx.quadraticCurveTo(cx - 7.5, cy + 3, cx - 5, cy + 3.5); ctx.quadraticCurveTo(cx - 2.5, cy + 3, cx - 5, cy - 1); ctx.fill();
  }
}

function drawBlueberry(x, y, r) {
  const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.3, 2, x, y, r);
  g.addColorStop(0, "#7d90ff");
  g.addColorStop(1, "#262b85");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#14174d";
  ctx.lineWidth = 2;
  const cy = y - r * 0.62;
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(x, cy);
    ctx.lineTo(x + Math.cos(a) * r * 0.28, cy + Math.sin(a) * r * 0.18);
    ctx.stroke();
  }
  ctx.fillStyle = "rgba(255,255,255,0.35)";
  ctx.beginPath();
  ctx.arc(x - r * 0.4, y - r * 0.1, r * 0.18, 0, Math.PI * 2);
  ctx.fill();
}

function drawWatermelon(x, y, r) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = "#2b9348";
  ctx.beginPath(); ctx.ellipse(0, 0, r * 1.1, r, 0, 0, Math.PI * 2); ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.strokeStyle = "#155d27";
  ctx.lineWidth = 5;
  for (let i = -3; i <= 3; i++) {
    ctx.beginPath();
    ctx.moveTo(i * r * 0.32, -r);
    ctx.quadraticCurveTo(i * r * 0.45 + 4, 0, i * r * 0.32, r);
    ctx.stroke();
  }
  ctx.restore();
  ctx.fillStyle = "rgba(255,255,255,0.25)";
  ctx.beginPath(); ctx.ellipse(-r * 0.45, -r * 0.45, r * 0.3, r * 0.15, -0.6, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = "#0b3d1a";
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.ellipse(0, 0, r * 1.1, r, 0, 0, Math.PI * 2); ctx.stroke();
  ctx.restore();
}

function drawRockMelon(x, y, r, spin) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(spin);
  const g = ctx.createRadialGradient(-r * 0.3, -r * 0.3, 2, 0, 0, r);
  g.addColorStop(0, "#f4c27a");
  g.addColorStop(1, "#c98a3d");
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
  // netted skin
  ctx.save();
  ctx.clip();
  ctx.strokeStyle = "rgba(255,240,210,0.75)";
  ctx.lineWidth = 1.5;
  for (let i = -r; i <= r; i += 7) {
    ctx.beginPath(); ctx.moveTo(i - r, -r); ctx.lineTo(i + r, r); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(i + r, -r); ctx.lineTo(i - r, r); ctx.stroke();
  }
  ctx.restore();
  // a stripe so you can see it rolling
  ctx.strokeStyle = "#8d5a1f";
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(0, -r); ctx.quadraticCurveTo(r * 0.4, 0, 0, r); ctx.stroke();
  ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.stroke();
  ctx.restore();
}

// A squashed banana peel lying on the ground
function drawBananaPeel(x, y) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = "#ffd93b";
  ctx.strokeStyle = "#a07800";
  ctx.lineWidth = 1.5;
  for (const [a, len] of [[-2.6, 18], [-1.9, 15], [-1.2, 17], [-0.5, 16]]) {
    ctx.save();
    ctx.rotate(a + Math.PI / 2);
    ctx.beginPath();
    ctx.moveTo(-4, 0);
    ctx.quadraticCurveTo(-5, len * 0.6, 0, len);
    ctx.quadraticCurveTo(5, len * 0.6, 4, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
  ctx.fillStyle = "#f4c430";
  ctx.beginPath(); ctx.ellipse(0, 2, 7, 5, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.fillStyle = "#5c4013";
  ctx.fillRect(-2, -3, 4, 4);
  ctx.restore();
}

const DRUPELETS = [
  [0, -0.55], [-0.42, -0.35], [0.42, -0.35], [-0.6, 0.05], [0.6, 0.05],
  [-0.2, -0.1], [0.2, -0.1], [-0.38, 0.38], [0.38, 0.38], [0, 0.25], [0, 0.65],
];
function drawRaspberry(x, y, r) {
  for (const [dx, dy] of DRUPELETS) {
    const px = x + dx * r, py = y + dy * r;
    ctx.fillStyle = "#e8284f";
    ctx.strokeStyle = "#a3123a";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(px, py, r * 0.34, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "rgba(255,255,255,0.45)";
    ctx.beginPath();
    ctx.arc(px - r * 0.1, py - r * 0.1, r * 0.07, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = "#3fa34d";
  for (const dir of [-1, 0, 1]) {
    ctx.beginPath();
    ctx.moveTo(x, y - r * 0.85);
    ctx.lineTo(x + dir * r * 0.5 - 3, y - r * 1.15);
    ctx.lineTo(x + dir * r * 0.5 + 3, y - r * 1.05);
    ctx.fill();
  }
}

// A kitchen knife stuck in the ground, blade up
function drawKnife(x) {
  ctx.save();
  ctx.translate(x, GROUND_Y);
  ctx.fillStyle = "#6b3e1f";
  ctx.fillRect(-6, -16, 12, 16);
  ctx.fillStyle = "#e9d3b0";
  ctx.beginPath(); ctx.arc(0, -11, 1.6, 0, Math.PI * 2); ctx.arc(0, -5, 1.6, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#8d99ae";
  ctx.fillRect(-7, -20, 14, 4);
  const g = ctx.createLinearGradient(-6, 0, 7, 0);
  g.addColorStop(0, "#f8f9fa");
  g.addColorStop(1, "#adb5bd");
  ctx.fillStyle = g;
  ctx.strokeStyle = "#6c757d";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-5, -20);
  ctx.lineTo(-5, -48);
  ctx.quadraticCurveTo(-4, -56, 4, -58);
  ctx.lineTo(6, -20);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = "rgba(255,255,255,0.9)";
  ctx.beginPath(); ctx.moveTo(-2, -24); ctx.lineTo(-2, -46); ctx.stroke();
  ctx.restore();
}

// The fruit alien: a big pink dragon fruit with eyes on stalks and a toothy mouth.
// (x, gy) = middle of its feet on the ground. chomp: 0 closed .. 1 wide open
function drawFruitAlien(x, gy, t, chomp = 0.5) {
  ctx.save();
  ctx.translate(x, gy);
  const bob = Math.sin(t * 0.15) * 4;
  ctx.lineCap = "round";

  // tentacle legs
  ctx.strokeStyle = "#7b2cbf";
  ctx.lineWidth = 8;
  for (let i = 0; i < 5; i++) {
    const lx = -40 + i * 20, w = Math.sin(t * 0.35 + i * 1.3) * 9;
    ctx.beginPath();
    ctx.moveTo(lx, -32 + bob);
    ctx.quadraticCurveTo(lx + w, -14, lx - w * 0.6, 0);
    ctx.stroke();
  }

  ctx.translate(0, -72 + bob);

  // green leafy spikes all round
  ctx.fillStyle = "#38b000";
  ctx.strokeStyle = "#1b5e20";
  ctx.lineWidth = 2;
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI + i * (Math.PI * 2 / 10) + Math.sin(t * 0.1 + i) * 0.05;
    const ca = Math.cos(a), sa = Math.sin(a);
    ctx.beginPath();
    ctx.moveTo(ca * 44 - sa * 10, sa * 40 + ca * 10);
    ctx.lineTo(ca * 68, sa * 62);
    ctx.lineTo(ca * 44 + sa * 10, sa * 40 - ca * 10);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // body
  const g = ctx.createRadialGradient(-15, -15, 5, 0, 0, 55);
  g.addColorStop(0, "#ff8fc0");
  g.addColorStop(1, "#c9184a");
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.ellipse(0, 0, 54, 48, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = "#800f2f";
  ctx.lineWidth = 2.5;
  ctx.stroke();
  // little green scales on the body
  ctx.fillStyle = "#70e000";
  for (const [sx, sy, a] of [[-30, 18, -0.6], [-12, 30, -0.2], [28, -26, 0.8], [-34, -14, -1.2]]) {
    ctx.save(); ctx.translate(sx, sy); ctx.rotate(a);
    ctx.beginPath(); ctx.ellipse(0, 0, 4, 9, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  // eyes on stalks, looking at you
  for (const [ex, h] of [[-22, 70], [0, 82], [22, 70]]) {
    const sway = Math.sin(t * 0.12 + ex) * 6;
    const tipX = ex + sway, tipY = -h;
    ctx.strokeStyle = "#38b000";
    ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(ex * 0.6, -36); ctx.quadraticCurveTo(ex, -50, tipX, tipY); ctx.stroke();
    ctx.fillStyle = "white";
    ctx.strokeStyle = "#1b1b1b";
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(tipX, tipY, 10, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#d00000";
    ctx.beginPath(); ctx.arc(tipX + 3, tipY, 5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#1b1b1b";
    ctx.beginPath(); ctx.arc(tipX + 4, tipY, 2.5, 0, Math.PI * 2); ctx.fill();
  }

  // big toothy mouth (faces right, towards you)
  const open = 6 + chomp * 22;
  ctx.fillStyle = "#3a0012";
  ctx.beginPath(); ctx.ellipse(18, 12, 26, open / 2 + 2, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "white";
  for (let i = 0; i < 6; i++) {
    const tx = -2 + i * 8;
    ctx.beginPath(); ctx.moveTo(tx, 12 - open / 2); ctx.lineTo(tx + 4, 12 - open / 2 + 7); ctx.lineTo(tx + 8, 12 - open / 2); ctx.fill();
    ctx.beginPath(); ctx.moveTo(tx, 12 + open / 2); ctx.lineTo(tx + 4, 12 + open / 2 - 7); ctx.lineTo(tx + 8, 12 + open / 2); ctx.fill();
  }
  ctx.restore();
}

// ---------- Volcano pieces ----------
function drawVolcanoBackdrop(dist, t) {
  const span = W + 700;
  const cx = (((760 - dist * 0.08) % span) + span) % span - 350;
  // the volcano
  ctx.fillStyle = "#2a0d0d";
  ctx.beginPath();
  ctx.moveTo(cx - 260, GROUND_Y - 30);
  ctx.lineTo(cx - 45, 150);
  ctx.lineTo(cx + 45, 150);
  ctx.lineTo(cx + 260, GROUND_Y - 30);
  ctx.closePath();
  ctx.fill();
  // glowing crater and lava streams
  ctx.fillStyle = "#ff6d00";
  ctx.beginPath(); ctx.ellipse(cx, 152, 44, 8, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = "rgba(255,120,0,0.8)";
  ctx.lineWidth = 5;
  for (const [dx, k] of [[-20, -1], [15, 1]]) {
    ctx.beginPath();
    ctx.moveTo(cx + dx, 155);
    ctx.quadraticCurveTo(cx + dx + k * 40, 230, cx + dx + k * 70, GROUND_Y - 40);
    ctx.stroke();
  }
  // eruption blobs
  for (let i = 0; i < 6; i++) {
    const k = ((t * 1.2 + i * 37) % 90) / 90;
    const bx = cx + Math.sin(i * 2.1) * 60 * k;
    const by = 150 - Math.sin(k * Math.PI) * 110;
    ctx.fillStyle = `rgba(255,${120 + i * 15},0,${1 - k})`;
    ctx.beginPath(); ctx.arc(bx, by, 6 - k * 3, 0, Math.PI * 2); ctx.fill();
  }
  // embers floating up everywhere
  for (let i = 0; i < 28; i++) {
    const ex = ((i * 97 - dist * 0.3) % W + W) % W;
    const ey = H - ((t * 0.9 + i * 41) % H);
    ctx.fillStyle = i % 3 ? "rgba(255,140,0,0.8)" : "rgba(255,220,100,0.8)";
    ctx.fillRect(ex, ey, 3, 3);
  }
}

function drawLavaPit(sx, w, t) {
  ctx.fillStyle = "#120808";
  ctx.fillRect(sx - 4, GROUND_Y, w + 8, H - GROUND_Y);
  const g = ctx.createLinearGradient(0, GROUND_Y + 6, 0, H);
  g.addColorStop(0, "#ffb703");
  g.addColorStop(0.4, "#fb5607");
  g.addColorStop(1, "#9d0208");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(sx, H);
  ctx.lineTo(sx, GROUND_Y + 10);
  for (let x = sx; x <= sx + w; x += 8) ctx.lineTo(x, GROUND_Y + 8 + Math.sin(x * 0.08 + t * 0.12) * 3);
  ctx.lineTo(sx + w, GROUND_Y + 10);
  ctx.lineTo(sx + w, H);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "rgba(255,235,140,0.85)";
  for (let i = 0; i < w / 35; i++) {
    const bx = sx + ((i * 53 + t * 0.7) % w);
    ctx.beginPath(); ctx.arc(bx, GROUND_Y + 16 + ((i * 7) % 12), 1.5 + ((t + i * 13) % 20) / 10, 0, Math.PI * 2); ctx.fill();
  }
}

function drawLavaPits() {
  for (const pt of L.pits) {
    const sx = pt.x - L.distance + PLAYER_X;
    if (sx > W || sx + pt.w < 0) continue;
    drawLavaPit(sx, pt.w, L.frame + (L.deathT || 0));
  }
}

function drawRockLedge(x, y, w) {
  ctx.fillStyle = "rgba(255,109,0,0.7)";
  ctx.fillRect(x + 6, y + 13, w - 12, 4);
  ctx.fillStyle = "#4a3b3b";
  ctx.strokeStyle = "#1f1414";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x, y + 4);
  ctx.lineTo(x + 9, y);
  ctx.lineTo(x + w - 12, y);
  ctx.lineTo(x + w, y + 5);
  ctx.lineTo(x + w - 6, y + 15);
  ctx.lineTo(x + 7, y + 16);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = "rgba(255,120,0,0.75)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(x + w * 0.3, y + 3); ctx.lineTo(x + w * 0.36, y + 9); ctx.lineTo(x + w * 0.32, y + 14);
  ctx.moveTo(x + w * 0.7, y + 2); ctx.lineTo(x + w * 0.66, y + 10);
  ctx.stroke();
}

function drawFireball(x, y, t) {
  // fiery tail (it flies to the left, so the tail trails to the right)
  for (let i = 3; i >= 1; i--) {
    ctx.fillStyle = `rgba(255,${100 + i * 30},0,${0.25 / i + 0.1})`;
    ctx.beginPath(); ctx.arc(x + i * 11, y + Math.sin(t * 0.5 + i) * 2, 12 - i * 2, 0, Math.PI * 2); ctx.fill();
  }
  const g = ctx.createRadialGradient(x, y, 2, x, y, 20);
  g.addColorStop(0, "#fff3b0");
  g.addColorStop(0.4, "#ffb703");
  g.addColorStop(0.8, "#fb5607");
  g.addColorStop(1, "rgba(251,86,7,0)");
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(x, y, 20, 0, Math.PI * 2); ctx.fill();
}

// Where to draw the alien: its real position, but always peeking in from the left edge
function alienScreenX() {
  return Math.max(PLAYER_X - L.alienGap - 45, -35);
}

// How far a wobbling board is bouncing and tilting right now
function boardWobble(pl) {
  if (!pl || !pl.wobble) return { dx: 0, dy: 0, rot: 0 };
  const t = L.frame + pl.x * 0.01;
  const sway = Math.sin(t * 0.32); // -1 (left) .. 1 (right)
  return {
    dx: sway * 10 * pl.wobble,                    // slides side to side
    dy: Math.abs(sway) * 2 * pl.wobble,           // dips a little at each end
    rot: sway * 0.13 * pl.wobble,                 // tilts towards the side it's swaying to
  };
}

// Platforms are cutting boards
function drawPlatform(x, y, w) {
  ctx.fillStyle = "#a8703a";
  ctx.fillRect(x, y + 4, w, 12);
  ctx.fillStyle = "#d9a066";
  ctx.fillRect(x, y, w, 12);
  ctx.strokeStyle = "rgba(120,70,30,0.35)";
  ctx.lineWidth = 1;
  for (let i = 1; i < 3; i++) {
    ctx.beginPath(); ctx.moveTo(x + 6, y + i * 4); ctx.lineTo(x + w - 20, y + i * 4); ctx.stroke();
  }
  ctx.fillStyle = "#7a4a20";
  ctx.beginPath(); ctx.arc(x + w - 10, y + 6, 3.5, 0, Math.PI * 2); ctx.fill();
}

function drawSun(x, y, t) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(t * 0.03);
  ctx.strokeStyle = "#ffb703";
  ctx.lineWidth = 3;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * 15, Math.sin(a) * 15);
    ctx.lineTo(Math.cos(a) * 22, Math.sin(a) * 22);
    ctx.stroke();
  }
  ctx.fillStyle = "#ffd60a";
  ctx.beginPath(); ctx.arc(0, 0, 12, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function drawPuddle(x, t) {
  ctx.fillStyle = "#4ea8de";
  ctx.beginPath(); ctx.ellipse(x, GROUND_Y + 3, 36, 7, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.6)";
  ctx.beginPath(); ctx.ellipse(x - 10 + Math.sin(t * 0.1) * 6, GROUND_Y + 1, 9, 2, 0, 0, Math.PI * 2); ctx.fill();
}

function drawPortal(x, t) {
  const cy = GROUND_Y - 62;
  ctx.save();
  ctx.fillStyle = "#2a0a4a";
  ctx.beginPath();
  ctx.ellipse(x, cy, 24, 58, 0, 0, Math.PI * 2);
  ctx.fill();
  const colors = ["#c77dff", "#ff70a6", "#70d6ff", "#ffd670"];
  ctx.lineWidth = 5;
  for (let i = 0; i < 4; i++) {
    ctx.strokeStyle = colors[(i + Math.floor(t / 6)) % 4];
    ctx.beginPath();
    ctx.ellipse(x, cy, 26 + i * 6 + Math.sin(t * 0.1 + i) * 2, 60 + i * 6, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.fillStyle = "white";
  for (let i = 0; i < 6; i++) {
    const a = t * 0.05 + i;
    ctx.beginPath();
    ctx.arc(x + Math.cos(a) * 16, cy + Math.sin(a * 1.3) * 45, 2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawPeel(cx, cy) {
  ctx.fillStyle = "#ffd93b";
  ctx.strokeStyle = "#c99a00";
  ctx.lineWidth = 1.5;
  for (const [dx, len, tilt] of [[-7, 26, 0.3], [0, 32, 0], [7, 24, -0.3]]) {
    ctx.save();
    ctx.translate(cx + dx, cy);
    ctx.rotate(tilt);
    ctx.beginPath();
    ctx.moveTo(-4, 0);
    ctx.quadraticCurveTo(-6, len * 0.6, 0, len);
    ctx.quadraticCurveTo(6, len * 0.6, 4, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
  ctx.fillStyle = "#7a5a1e";
  ctx.fillRect(cx - 3, cy - 7, 6, 8);
}

// The fruit-bowl spaceship, draped in banana peels
function drawShip(x, y, t, flame, scale = 1, tilt = 0, withBanana = false) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(tilt);
  ctx.scale(scale, scale);

  if (flame) {
    const f = 30 + Math.random() * 20;
    ctx.fillStyle = "#ff9f1c";
    ctx.beginPath();
    ctx.moveTo(-22, 38); ctx.lineTo(22, 38); ctx.lineTo(0, 38 + f);
    ctx.fill();
    ctx.fillStyle = "#ffe066";
    ctx.beginPath();
    ctx.moveTo(-11, 38); ctx.lineTo(11, 38); ctx.lineTo(0, 30 + f * 0.6);
    ctx.fill();
  }

  // Inside the glass dome
  if (withBanana) {
    ctx.save();
    ctx.translate(0, -24);
    ctx.scale(0.8, 0.8);
    drawBananaKid({ face: "happy", air: true });
    ctx.restore();
  }
  for (const [fx, fy, fr, col] of [[-30, -10, 12, "#ff9f1c"], [30, -10, 11, "#e63946"], [-12, -6, 8, "#8ac926"], [14, -5, 7, "#7b2cbf"]]) {
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(fx, fy, fr, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = "rgba(190,235,255,0.45)";
  ctx.strokeStyle = "rgba(255,255,255,0.9)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(0, -2, 56, 50, 0, Math.PI, 0);
  ctx.fill();
  ctx.stroke();

  // Bowl
  const g = ctx.createLinearGradient(0, 0, 0, 44);
  g.addColorStop(0, "#f2994a");
  g.addColorStop(1, "#b5562b");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(0, 0, 85, 44, 0, 0, Math.PI);
  ctx.fill();
  ctx.fillStyle = "#ffc078";
  ctx.beginPath();
  ctx.ellipse(0, 0, 88, 10, 0, 0, Math.PI * 2);
  ctx.fill();

  for (const px of [-60, -20, 22, 62]) drawPeel(px, 3);

  [-55, -20, 20, 55].forEach((lx, i) => {
    const ly = 0.75 * 44 * Math.sqrt(1 - (lx / 85) ** 2);
    ctx.fillStyle = Math.floor(t / 8 + i) % 2 ? "#fff3b0" : "#70d6ff";
    ctx.beginPath();
    ctx.arc(lx, ly, 4, 0, Math.PI * 2);
    ctx.fill();
  });

  ctx.restore();
}

function drawBeam(x, shipY) {
  ctx.fillStyle = "rgba(255,250,170,0.35)";
  ctx.beginPath();
  ctx.moveTo(x - 30, shipY + 36);
  ctx.lineTo(x + 30, shipY + 36);
  ctx.lineTo(x + 70, GROUND_Y);
  ctx.lineTo(x - 70, GROUND_Y);
  ctx.fill();
}

function drawBananaSlice(x, y, rot) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.fillStyle = "#fff3c4";
  ctx.strokeStyle = "#f2c200";
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(0, 0, 7, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.fillStyle = "#c9a66b";
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    ctx.beginPath(); ctx.arc(Math.cos(a) * 2.5, Math.sin(a) * 2.5, 0.9, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}
function drawPeelBit(x, y, rot) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.fillStyle = "#ffd93b";
  ctx.strokeStyle = "#c99a00";
  ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.ellipse(0, 0, 4, 11, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.fillStyle = "#5c4013";
  ctx.fillRect(-1.5, -12, 3, 4);
  ctx.restore();
}

// ---------- The blender ----------
const JAR = { baseH: 34, h: 110, topW: 96, botW: 70 };
function drawBlender(x, groundY, t) {
  const blending = t >= 75 && t < 150;
  const shake = blending ? (Math.random() - 0.5) * 5 : 0;
  const fill = clamp((t - 85) / 65, 0, 1) * 0.85;
  const jb = -JAR.baseH;           // jar bottom (relative)
  const jt = -JAR.baseH - JAR.h;   // jar top
  ctx.save();
  ctx.translate(x + shake, groundY);

  // Motor base
  ctx.fillStyle = "#d62828";
  ctx.fillRect(-48, -JAR.baseH, 96, JAR.baseH);
  ctx.fillStyle = "#9d0208";
  ctx.fillRect(-48, -6, 96, 6);
  ctx.fillStyle = blending ? "#80ed99" : "#f1faee";
  ctx.beginPath(); ctx.arc(-18, -18, 5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#f1faee";
  ctx.beginPath(); ctx.arc(0, -18, 5, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(18, -18, 5, 0, Math.PI * 2); ctx.fill();

  // Jar shape
  const jarPath = new Path2D();
  jarPath.moveTo(-JAR.botW / 2, jb);
  jarPath.lineTo(-JAR.topW / 2, jt);
  jarPath.lineTo(JAR.topW / 2, jt);
  jarPath.lineTo(JAR.botW / 2, jb);
  jarPath.closePath();
  ctx.fillStyle = "rgba(220,240,255,0.35)";
  ctx.fill(jarPath);

  // What's inside
  ctx.save();
  ctx.clip(jarPath);
  if (t >= 65 && t < 85) {
    ctx.save();
    ctx.translate(0, jb - 30);
    ctx.rotate(Math.sin(t * 0.8) * 0.3);
    drawBananaKid({ face: "scared", air: true });
    ctx.restore();
  }
  if (t >= 85) {
    const chunkAlpha = clamp(1 - (fill - 0.5) * 3, 0, 1);
    ctx.globalAlpha = chunkAlpha;
    for (let i = 0; i < 9; i++) {
      const a = t * 0.35 + i * 0.7;
      drawBananaSlice(Math.cos(a) * 28, jb - 18 - ((i * 13) % 75) + Math.sin(a) * 8, a);
    }
    ctx.globalAlpha = 1;
  }
  if (fill > 0) {
    const top = jb - JAR.h * fill;
    ctx.fillStyle = "#fff1a8";
    ctx.beginPath();
    ctx.moveTo(-60, jb);
    ctx.lineTo(-60, top);
    for (let wx = -60; wx <= 60; wx += 10) ctx.lineTo(wx, top + Math.sin(wx * 0.2 + t * 0.5) * (blending ? 4 : 1.5));
    ctx.lineTo(60, jb);
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.35)";
    ctx.fillRect(-60, top + 6, 120, 4);
  }
  // Blades
  ctx.strokeStyle = "#adb5bd";
  ctx.lineWidth = 4;
  const ba = blending ? t * 0.9 : 0;
  ctx.beginPath();
  ctx.moveTo(Math.cos(ba) * -18, jb - 6);
  ctx.lineTo(Math.cos(ba) * 18, jb - 6);
  ctx.moveTo(Math.sin(ba) * -12, jb - 10);
  ctx.lineTo(Math.sin(ba) * 12, jb - 10);
  ctx.stroke();
  ctx.restore();

  // Glass outline, shine and handle
  ctx.strokeStyle = "rgba(255,255,255,0.95)";
  ctx.lineWidth = 3;
  ctx.stroke(jarPath);
  ctx.strokeStyle = "rgba(255,255,255,0.6)";
  ctx.beginPath(); ctx.moveTo(-26, jb - 10); ctx.lineTo(-36, jt + 12); ctx.stroke();
  ctx.strokeStyle = "#495057";
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(JAR.topW / 2 - 6, jt + 20);
  ctx.quadraticCurveTo(JAR.topW / 2 + 26, jt + 50, JAR.botW / 2 + 2, jb - 15);
  ctx.stroke();

  // Lid
  if (t >= 65) {
    const lidDrop = t < 72 ? (72 - t) * 8 : 0;
    ctx.fillStyle = "#343a40";
    ctx.fillRect(-JAR.topW / 2 - 4, jt - 10 - lidDrop, JAR.topW + 8, 10);
    ctx.fillRect(-10, jt - 18 - lidDrop, 20, 8);
  }

  // Straw (and a sad little face) once it's a milkshake
  if (t >= 150) {
    ctx.save();
    ctx.translate(0, jb - 45);
    ctx.scale(1.6, 1.6);
    drawFace(0, 0, "sad");
    ctx.restore();
    ctx.strokeStyle = "#ff4d6d";
    ctx.lineWidth = 6;
    ctx.beginPath(); ctx.moveTo(8, jt + 30); ctx.lineTo(30, jt - 40); ctx.stroke();
    ctx.strokeStyle = "white";
    ctx.lineWidth = 6;
    ctx.setLineDash([6, 6]);
    ctx.beginPath(); ctx.moveTo(8, jt + 30); ctx.lineTo(30, jt - 40); ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.restore();
}

function drawDeath() {
  const t = L.deathT;
  if (L.deathStyle === "lava") {
    const sinkY = L.deadY + 25 + Math.min(t, 50) * 1.3;
    drawBanana(L.deadX, sinkY, { face: "sad", angle: Math.sin(t * 0.3) * 0.2 });
    drawLavaPits(); // lava covers the sinking banana
    if (t > 25) {
      for (let i = 0; i < 4; i++) {
        const k = ((t - 25 + i * 12) % 50) / 50;
        ctx.fillStyle = `rgba(90,90,90,${0.6 * (1 - k)})`;
        ctx.beginPath(); ctx.arc(L.deadX + Math.sin(i + t * 0.05) * 12, GROUND_Y - k * 120, 10 + k * 18, 0, Math.PI * 2); ctx.fill();
      }
    }
    return;
  }
  if (L.deathStyle === "eaten") {
    const startX = alienScreenX();
    const ax = lerp(startX, PLAYER_X - 55, easeOut(Math.min(t / 22, 1)));
    const chomping = t >= 25 && t < 85;
    drawFruitAlien(ax, GROUND_Y, L.frame + t, chomping ? 0.5 + 0.5 * Math.sin(t * 0.5) : t < 25 ? 1 : 0.15);
    if (t < 25) {
      drawBanana(PLAYER_X, GROUND_Y, { face: "scared", angle: Math.sin(t) * 0.1 });
    } else if (t < 40) {
      const k = (t - 25) / 15; // banana gets pulled into the mouth
      drawBanana(lerp(PLAYER_X, ax + 18, k), lerp(GROUND_Y, GROUND_Y - 50, k), { face: "scared", scale: 1 - k, angle: k * 4 });
    }
    if (t >= 90) outlinedText("BURP!", ax + 60, GROUND_Y - 170, 36, "#c77dff");
    return;
  }
  if (L.deathStyle === "dice") {
    [...L.dice.slice(1), L.dice[0]].forEach((d) => {
      if (d === L.dice[0]) {
        ctx.save();
        ctx.translate(d.x, d.y - 6);
        ctx.scale(2, 2);
        drawBananaSlice(0, 0, 0);
        ctx.scale(0.55, 0.55);
        drawFace(0, 3, "sad");
        ctx.restore();
      } else if (d.kind === "slice") drawBananaSlice(d.x, d.y, d.rot);
      else drawPeelBit(d.x, d.y, d.rot);
    });
    return;
  }
  // Blender drops in, banana hops in, whizz, milkshake
  const bx = clamp(L.deadX, 70, W - 70);
  const dropK = Math.min(t / 35, 1);
  const by = GROUND_Y - (1 - easeOutBounce(dropK)) * 500;
  drawBlender(bx, by, t);
  if (t < 35) {
    drawBanana(L.deadX + Math.sin(t * 1.3) * 2, L.deadY + 25, { angle: Math.sin(t * 0.9) * 0.15, face: "scared" });
  } else if (t < 65) {
    const k = (t - 35) / 30;
    const x = lerp(L.deadX, bx, k);
    const y = lerp(L.deadY, GROUND_Y - JAR.baseH - JAR.h + 10, k) - Math.sin(k * Math.PI) * 90;
    drawBanana(x, y + 25, { angle: k * 8, scale: lerp(1, 0.85, k), face: "scared", air: true });
  }
  if (t >= 150) {
    outlinedText("Banana milkshake!", bx < W / 2 ? bx + 200 : bx - 200, 200, 34, "#fff1a8");
  }
}

// Banana into the portal, then the spaceship comes down and beams it up
function drawCutscene(portalX) {
  const t = L.cutT;
  const restY = 130;
  let shipY = -150;
  if (t < 30) {
    const k = t / 30;
    drawBanana(lerp(PLAYER_X, portalX, k), GROUND_Y - k * 35, { angle: k * 6, scale: 1 - k, air: true });
  } else if (t < 90) {
    shipY = lerp(-150, restY, easeOut((t - 30) / 60));
  } else {
    shipY = restY;
    drawBeam(portalX, shipY);
    const k = (t - 90) / 70;
    if (k < 0.85) drawBanana(portalX, lerp(GROUND_Y - 20, restY + 30, easeOut(k)), { angle: Math.sin(t * 0.2) * 0.4, scale: lerp(0.4, 0.8, Math.min(k * 2, 1)), air: true });
  }
  drawShip(portalX, shipY, t, false, 1, 0, t >= 150);
  if (t >= 30) {
    outlinedText("Level complete!", W / 2, 300, 44, "#ffd93b");
    outlinedText(`${L.secondsLeft}s to spare`, W / 2, 342, 22);
  }
}

function drawShield(x, y) {
  ctx.save();
  ctx.globalAlpha = 0.35 + Math.sin(L.frame * 0.3) * 0.15;
  ctx.fillStyle = "#ffb3c6";
  ctx.strokeStyle = "#ff4d8d";
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(x, y, 38, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.restore();
}

function drawEnergyBar() {
  const x = 44, y = 36, w = 140, h = 16;
  ctx.font = `20px ${EMOJI_FONT}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText("⚡", 14, y + h / 2);
  ctx.fillStyle = "rgba(0,0,0,0.3)";
  ctx.fillRect(x, y, w, h);
  const k = clamp(L.energy / SETTINGS.maxEnergy, 0, 1);
  ctx.fillStyle = k > 0.6 ? "#52d273" : k > 0.3 ? "#ffd60a" : "#ff4d4d";
  ctx.fillRect(x, y, w * k, h);
  ctx.strokeStyle = "#3b2a1a";
  ctx.lineWidth = 2;
  ctx.strokeRect(x, y, w, h);
}

function drawHUD() {
  const flight = L.phase === "flight";
  const prog = flight ? Math.min(L.shipDist / L.flight.length, 1) : Math.min(L.distance / L.cfg.length, 1);
  ctx.fillStyle = "rgba(0,0,0,0.25)";
  ctx.fillRect(W / 2 - 150, 12, 300, 10);
  ctx.fillStyle = flight ? "#70d6ff" : "#ffd93b";
  ctx.fillRect(W / 2 - 150, 12, 300 * prog, 10);

  drawEnergyBar();

  // hearts, and what you've collected
  ctx.font = `20px ${EMOJI_FONT}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  for (let i = 0; i < run.hearts; i++) ctx.fillText("❤️", 194 + i * 26, 44);
  ctx.font = `bold 16px ${TEXT_FONT}`;
  ctx.fillStyle = "white";
  ctx.strokeStyle = "#3b2a1a";
  ctx.lineWidth = 3;
  const toBonus = SETTINGS.bonusEvery - ((run.suns + run.waters) % SETTINGS.bonusEvery);
  const counter = `☀️ ${run.suns}   💧 ${run.waters}   (bonus in ${toBonus})`;
  ctx.strokeText(counter, 14, 70);
  ctx.fillText(counter, 14, 70);

  if (!flight && L.cfg.alien) {
    const danger = clamp(1 - (L.alienGap - SETTINGS.alienCatchGap) / (SETTINGS.alienStartGap - SETTINGS.alienCatchGap), 0, 1);
    ctx.font = `bold 16px ${TEXT_FONT}`;
    ctx.textAlign = "left";
    ctx.lineWidth = 3;
    ctx.strokeStyle = "#3b2a1a";
    ctx.fillStyle = danger > 0.6 && Math.floor(L.frame / 8) % 2 ? "#ff4d4d" : "white";
    ctx.strokeText("👾 Alien", 14, 96);
    ctx.fillText("👾 Alien", 14, 96);
    ctx.fillStyle = "rgba(0,0,0,0.3)";
    ctx.fillRect(96, 89, 88, 12);
    ctx.fillStyle = danger > 0.6 ? "#ff4d4d" : danger > 0.3 ? "#ffa94d" : "#c77dff";
    ctx.fillRect(96, 89, 88 * danger, 12);
    ctx.strokeRect(96, 89, 88, 12);
  }

  outlinedText(L.demo ? "How to play" : flight ? `Level ${L.n} of ${MAX_LEVEL} · Fly!` : `Level ${L.n} of ${MAX_LEVEL}`, W / 2, 44, 22);

  if (!flight && !L.demo) {
    const secs = Math.max(0, Math.ceil(L.timeLeft / 60));
    outlinedText(`⏱ ${secs}`, W - 55, 44, 24, secs <= 5 ? "#ff4d4d" : "white");
  }

  ctx.font = `13px ${TEXT_FONT}`;
  ctx.textAlign = "right";
  ctx.textBaseline = "bottom";
  ctx.fillStyle = "rgba(255,255,255,0.8)";
  ctx.fillText(`${Sound.muted ? "🔇 M: sound off" : "🔊 M: sound on"}  ·  ${Music.enabled ? "🎵 N: music on" : "N: music off"}`, W - 10, H - 8);
}

function drawRunWorld() {
  const toScreen = (wx) => wx - L.distance + PLAYER_X;
  if (L.cfg.volcano) {
    drawVolcanoBackdrop(L.distance, L.frame + L.cutT + (L.deathT || 0));
  } else if (L.zone) {
    // fade the volcano in as you get near the lava zone, and out after it
    const d = L.distance;
    const k = clamp(Math.min(d - (L.zone.start - 450), L.zone.end + 250 - d) / 350, 0, 1);
    if (k > 0) {
      ctx.save();
      ctx.globalAlpha = k * 0.6;
      const g = ctx.createLinearGradient(0, 0, 0, GROUND_Y);
      g.addColorStop(0, VOLCANO_PALETTE.skyTop);
      g.addColorStop(1, VOLCANO_PALETTE.skyBot);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, GROUND_Y);
      ctx.globalAlpha = k;
      drawVolcanoBackdrop(d, L.frame + (L.deathT || 0));
      ctx.restore();
    }
  }
  if (L.pits.length) drawLavaPits();
  const portalX = toScreen(L.cfg.length) + 25;
  if (portalX < W + 100) drawPortal(portalX, L.frame + L.cutT);

  for (const pl of L.platforms) {
    const sx = toScreen(pl.x);
    if (sx > W || sx + pl.w < 0) continue;
    if (pl.rock) { drawRockLedge(sx, pl.y, pl.w); continue; }
    const wb = boardWobble(pl);
    ctx.save();
    ctx.translate(sx + pl.w / 2 + wb.dx, pl.y + wb.dy);
    ctx.rotate(wb.rot);
    drawPlatform(-pl.w / 2, 0, pl.w);
    ctx.restore();
  }
  for (const pk of L.pickups) {
    if (pk.taken) continue;
    const sx = toScreen(pk.x);
    if (sx < -50 || sx > W + 50) continue;
    if (pk.kind === "sun") drawSun(sx, pk.y + Math.sin(L.frame * 0.1 + pk.x) * 3, L.frame);
    else drawPuddle(sx, L.frame);
  }
  for (const k of L.knives) {
    const sx = toScreen(k.x);
    if (sx < -30 || sx > W + 30) continue;
    drawKnife(sx);
  }
  for (const o of L.fruits) {
    if (o.hit) continue;
    const sx = toScreen(o.x);
    if (sx < -50 || sx > W + 50) continue;
    const bw = boardWobble(o.board);
    const fx = sx + bw.dx, fy = fruitY(o) + bw.dy;
    if (o.type === "blue") drawBlueberry(fx, fy, o.r);
    else if (o.type === "rasp") drawRaspberry(fx, fy, o.r);
    else if (o.type === "melon") drawWatermelon(fx, fy, o.r);
    else if (o.type === "rock") drawRockMelon(fx, fy, o.r, o.spin);
    else drawBananaPeel(fx, fy);
  }

  if (mode === "playing") {
    const p = L.player;
    const flashing = L.hurt > 0 && Math.floor(L.hurt / 5) % 2 === 0;
    const angle = p.onGround ? 0 : p.angle;
    const face = L.hurt > SETTINGS.hurtFrames - 25 ? "sad" : "happy";
    if (L.shield > 0) drawShield(PLAYER_X, p.y - 25);
    const ride = boardWobble(p.board);
    const slipSpin = p.slip > 0 ? (40 - p.slip) * 0.3 : 0;
    drawBanana(PLAYER_X + ride.dx, p.y + ride.dy, { angle: angle + ride.rot + slipSpin, ducking: p.ducking, face, phase: L.frame * 0.35, air: !p.onGround }, flashing ? 0.35 : 1);
  }
  for (const fb of L.fireballs) {
    if (fb.hit) continue;
    const sx = toScreen(fb.x);
    const fy = fireballY(fb);
    if (sx > W + 20 && sx < W + 320 && mode === "playing") {
      // warning at the edge: a fireball is coming at this height
      if (Math.floor(L.frame / 6) % 2) outlinedText("⚠️", W - 22, fy, 22, "#ffb703");
    } else if (sx > -40 && sx <= W + 20) {
      drawFireball(sx, fy, L.frame);
    }
  }

  if (L.cfg.alien && mode !== "dying" && mode !== "over") {
    if (mode === "cutscene") {
      // you made it: the alien gives up and runs away
      drawFruitAlien(alienScreenX() - L.cutT * 5, GROUND_Y, L.frame + L.cutT, 0.2);
    } else {
      const close = L.alienGap < 200;
      drawFruitAlien(alienScreenX(), GROUND_Y, L.frame, close ? 0.5 + 0.5 * Math.sin(L.frame * 0.4) : 0.3);
    }
  }
  if (mode === "cutscene") drawCutscene(portalX);
}

function drawFlightWorld() {
  for (const o of L.shipObs) {
    if (o.hit) continue;
    const sx = o.x - L.shipDist + SHIP_X;
    if (sx < -50 || sx > W + 50) continue;
    drawBlueberry(sx, o.y, o.r);
  }
  const s = L.ship;
  if (mode === "flying") {
    if (L.shield > 0) drawShield(SHIP_X, s.y - 5);
    drawShip(SHIP_X, s.y, L.flyT, true, 0.42, s.vy * 0.03, true);
  } else if (mode === "warp") {
    const t = L.warpT;
    drawShip(SHIP_X + t * t * 0.08, s.y - t * t * 0.06, t, true, 0.42, -0.3, true);
    if (t > 40 && L.demo) {
      outlinedText("That's how you play!", W / 2, 200, 52, "#ffd93b");
      outlinedText("Now press Play and have a go", W / 2, 250, 24);
    } else if (t > 40 && L.n >= MAX_LEVEL) {
      outlinedText("YOU DID IT!", W / 2, 200, 60, "#ffd93b");
    } else if (t > 40) {
      outlinedText(`Level ${L.n + 1}`, W / 2, 200, 60, "#ffd93b");
      outlinedText("It's getting harder...", W / 2, 250, 24);
    }
  }
  if (mode === "flying" && L.flyT < 110 && !L.demo) {
    outlinedText("Fly the fruit bowl!", W / 2, 180, 40, "#ffd93b");
    outlinedText("Hold Space / ↑ to go up. Dodge the blueberries!", W / 2, 222, 20);
  }
}

function draw() {
  ctx.clearRect(0, 0, W, H);

  if (!L) {
    drawBackground(titleScroll, PALETTES[0]);
    drawBanana(PLAYER_X, GROUND_Y, { phase: titleScroll * 0.12 });
    return;
  }

  const flight = L.phase === "flight";
  drawBackground(flight ? L.cfg.length + L.shipDist : L.distance, L.palette);
  if (flight) drawFlightWorld();
  else drawRunWorld();

  if (mode === "dying" || mode === "over") drawDeath();

  for (const pt of L.particles) {
    ctx.fillStyle = pt.color;
    ctx.fillRect(pt.x, pt.y, pt.size, pt.size);
  }

  for (const tx of L.texts) {
    ctx.save();
    ctx.globalAlpha = Math.min(1, tx.life / 20);
    outlinedText(tx.text, tx.x, tx.y, 24, tx.color);
    ctx.restore();
  }

  drawHUD();

  if (paused) {
    ctx.fillStyle = "rgba(0,0,0,0.35)";
    ctx.fillRect(0, 0, W, H);
    outlinedText("Paused", W / 2, 190, 60, "#ffd93b");
    outlinedText("Press Resume or P to keep going", W / 2, 245, 22);
  }

  if (L.demo) drawDemoCaption();
  else if (mode === "playing" && L.frame < 120) {
    ctx.save();
    ctx.globalAlpha = L.frame < 90 ? 1 : 1 - (L.frame - 90) / 30;
    outlinedText(`Level ${L.n}`, W / 2, 170, 56, "#ffd93b");
    if (L.cfg.volcano) {
      outlinedText("VOLCANO! Jump the lava and dodge the fireballs!", W / 2, 218, 26, "#ffb703");
      if (L.cfg.alien) outlinedText("...and a fruit alien is chasing you!", W / 2, 252, 22, "#ff8fc0");
    } else if (L.cfg.alien) {
      outlinedText("RUN! A fruit alien is chasing you!", W / 2, 218, 26, "#ff8fc0");
      if (L.cfg.lavaZone) outlinedText("...and there's a lava zone!", W / 2, 252, 22, "#ffb703");
    } else if (L.cfg.lavaZone) {
      outlinedText(`Reach the portal in ${L.cfg.timeLimit}s! Watch out for the lava zone!`, W / 2, 218, 24);
    }
    else outlinedText(`Reach the portal in ${L.cfg.timeLimit}s!`, W / 2, 218, 24);
    ctx.restore();
  }
}

// ================= MAIN LOOP (fixed 60 updates/sec) =================
const STEP = 1000 / 60;
let last = 0, acc = 0;
let demoTick = false;
function frame(ts) {
  if (!last) last = ts;
  acc += Math.min(ts - last, 250);
  last = ts;
  while (acc >= STEP) {
    acc -= STEP;
    if (L && L.demo && !paused) {
      // the how-to-play demo runs at half speed, and stops for a moment on each new caption
      if (L.demoHold > 0) { L.demoHold--; continue; }
      demoTick = !demoTick;
      if (!demoTick) continue;
      const cap = currentDemoCaption();
      if (cap !== L.demoCap) { L.demoCap = cap; L.demoHold = SETTINGS.demoReadPause; }
    }
    update();
  }
  draw();
  requestAnimationFrame(frame);
}

function clickThen(fn) {
  return (e) => { Sound.init(); e.currentTarget.blur(); fn(); };
}
document.getElementById("start-btn").addEventListener("click", clickThen(startGame));
document.getElementById("retry-btn").addEventListener("click", clickThen(retry));
continueBtn.addEventListener("click", clickThen(continueGame));
document.getElementById("howto-btn").addEventListener("click", clickThen(startDemo));
pauseBtn.addEventListener("click", clickThen(() => setPaused(!paused)));
document.getElementById("replay-btn").addEventListener("click", clickThen(replayLevel));
document.getElementById("menu-btn2").addEventListener("click", clickThen(backToMenu));
document.getElementById("menu-btn").addEventListener("click", clickThen(backToMenu));

requestAnimationFrame(frame);
