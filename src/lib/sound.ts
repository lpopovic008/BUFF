// The app's sounds: small, dry, a little lo-fi — a walkie-talkie's chirps and a desk's clicks, to go with the room
// and the radio in the logo. Every one's made as it plays (Web Audio: oscillators and filtered noise), so there's
// nothing to download and nothing to wait for.
//
// What makes a game's clicks satisfying, kept here in the app's own voice: each one's short and lands the instant
// you touch (on the press, not the release); no two are quite alike (a touch of pitch drift each time); taps in quick
// succession climb a scale, a step a tap, and fall back to the root once you pause; and moving — a page, a swipe, a
// panel rising off the floor — has a sound with a shape of its own, so the room feels like it has weight.
//
// On by default, at a modest volume, and remembered on this device (see SOUND_KEY): Settings → Appearance turns it
// off or down. On an iPhone the session's "ambient": the silent switch silences it, and it never stops your music.

/** Everything the app sounds. */
export type Cue =
  | "hover"
  | "tap"
  | "press"
  | "toggleOn"
  | "toggleOff"
  | "nav"
  | "swipe"
  | "rise"
  | "sink"
  | "tick"
  | "confirm"
  | "dud";

export const SOUND_KEY = "commish:sound";
export const VOLUME_KEY = "commish:sound-volume";
const CHANGE_EVENT = "commish:sound-change";
/** The volume it starts at (0–1), before one's picked. */
export const DEFAULT_VOLUME = 0.6;

// ---------- The setting ----------

export function soundOn(): boolean {
  try {
    return window.localStorage.getItem(SOUND_KEY) !== "off";
  } catch {
    return true;
  }
}

export function soundVolume(): number {
  try {
    const v = Number(window.localStorage.getItem(VOLUME_KEY));
    return window.localStorage.getItem(VOLUME_KEY) !== null && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : DEFAULT_VOLUME;
  } catch {
    return DEFAULT_VOLUME;
  }
}

export function setSoundOn(on: boolean): void {
  try {
    if (on) window.localStorage.removeItem(SOUND_KEY);
    else window.localStorage.setItem(SOUND_KEY, "off");
  } catch {
    // Storage blocked: for this page view only.
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

export function setSoundVolume(volume: number): void {
  try {
    window.localStorage.setItem(VOLUME_KEY, String(Math.min(1, Math.max(0, volume))));
  } catch {
    // Storage blocked: for this page view only.
  }
  if (master && ctx) master.gain.setTargetAtTime(outputGain(), ctx.currentTime, 0.02);
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

/** useSyncExternalStore subscriber: fires on a change from this tab or another one. */
export function subscribeSound(onChange: () => void): () => void {
  const onStorage = (e: StorageEvent) => {
    if (e.key === SOUND_KEY || e.key === VOLUME_KEY) onChange();
  };
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener("storage", onStorage);
  };
}

// ---------- The engine ----------

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let noise: AudioBuffer | null = null;

/** The master gain for the picked volume: squared, so the slider's low end is usefully quiet. */
const outputGain = () => 0.9 * soundVolume() ** 2;

/**
 * Whether the app's been away (switched off, its tab hidden, the phone locked) since its sound last started. An
 * iPhone interrupts a page's sound as it goes, and coming back it may not start again — or say it's running and stay
 * silent — so the next touch starts it afresh rather than trusting it.
 */
let away = false;
let watching = false;

/**
 * Starts the sound (a browser only lets a page make sound once it's been touched): call from a touch, click or key.
 * Cheap to call again. Back from being away (see `away`), or stopped by the system some other way, it's started anew.
 */
export function unlockSound(): void {
  if (typeof window === "undefined") return;
  if (!watching) {
    watching = true;
    const leaving = () => {
      if (document.visibilityState === "hidden") away = true;
    };
    document.addEventListener("visibilitychange", leaving);
    window.addEventListener("pagehide", () => (away = true));
  }
  // (An iPhone's own word for its sound being cut off by the system: "interrupted".)
  const state = ctx?.state as AudioContextState | "interrupted" | undefined;
  if (ctx && (away || state === "closed" || state === "interrupted")) {
    void ctx.close().catch(() => {});
    ctx = null;
    master = null;
    noise = null;
  }
  away = false;
  if (!ctx) {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    // On an iPhone: ambient — under the silent switch, and mixed with (never stopping) what's already playing.
    const session = (navigator as unknown as { audioSession?: { type: string } }).audioSession;
    if (session) {
      try {
        session.type = "ambient";
      } catch {
        // (An older Safari: its default, which the silent switch also silences for web audio.)
      }
    }
    ctx = new Ctor({ latencyHint: "interactive" });
    master = ctx.createGain();
    master.gain.value = outputGain();
    // Warm and a little lo-fi, as through a small speaker: the very top rolled off, and nothing let clip.
    const tone = ctx.createBiquadFilter();
    tone.type = "lowpass";
    tone.frequency.value = 6500;
    tone.Q.value = 0.5;
    const limit = ctx.createDynamicsCompressor();
    limit.threshold.value = -14;
    limit.ratio.value = 6;
    master.connect(tone).connect(limit).connect(ctx.destination);
    noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  if (ctx.state !== "running") void ctx.resume().catch(() => {});
}

// The scale quick taps climb: a major pentatonic, so any run of them is in tune with itself.
const PENTATONIC = [0, 2, 4, 7, 9, 12, 14, 16, 19];
/** Taps closer together than this (ms) climb the scale; a longer pause starts it over. */
const STREAK_MS = 650;
let streak = { step: -1, at: 0 };
const lastPlayed = new Map<Cue, number>();
/** The least time between two of the same cue (ms): hovers sweeping a list tick, not buzz. */
const MIN_GAP: Partial<Record<Cue, number>> = { hover: 45, tick: 25, swipe: 90, rise: 150, sink: 150, nav: 80 };

/** How far up the scale the next of a run of taps is, as a pitch ratio — and the step taken. */
function climb(now: number): number {
  streak = { step: now - streak.at < STREAK_MS ? Math.min(PENTATONIC.length - 1, streak.step + 1) : 0, at: now };
  return 2 ** (PENTATONIC[streak.step] / 12);
}

/** A little drift, so no two sound quite alike (±`cents`). */
const drift = (cents = 30) => 2 ** (((Math.random() * 2 - 1) * cents) / 1200);

/** An envelope on a fresh gain: up to `peak` in `attack`s, down to silence over `decay`s. */
function envelope(c: AudioContext, t: number, peak: number, attack: number, decay: number): GainNode {
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  g.connect(master!);
  return g;
}

/** A tone from `from` Hz gliding to `to` Hz over its length. */
function tone(c: AudioContext, t: number, o: { type: OscillatorType; from: number; to?: number; peak: number; attack?: number; decay: number; out?: AudioNode }) {
  const osc = c.createOscillator();
  osc.type = o.type;
  osc.frequency.setValueAtTime(o.from, t);
  if (o.to !== undefined) osc.frequency.exponentialRampToValueAtTime(o.to, t + (o.attack ?? 0.002) + o.decay);
  const env = envelope(c, t, o.peak, o.attack ?? 0.002, o.decay);
  if (o.out) {
    env.disconnect();
    env.connect(o.out);
  }
  osc.connect(env);
  osc.start(t);
  osc.stop(t + (o.attack ?? 0.002) + o.decay + 0.02);
}

/** A burst of noise through a filter (its center gliding `from` → `to`). */
function hiss(c: AudioContext, t: number, o: { type: BiquadFilterType; from: number; to?: number; q?: number; peak: number; attack?: number; decay: number }) {
  const src = c.createBufferSource();
  src.buffer = noise;
  src.playbackRate.value = drift(200);
  const filter = c.createBiquadFilter();
  filter.type = o.type;
  filter.Q.value = o.q ?? 1;
  filter.frequency.setValueAtTime(o.from, t);
  if (o.to !== undefined) filter.frequency.exponentialRampToValueAtTime(o.to, t + (o.attack ?? 0.002) + o.decay);
  src.connect(filter).connect(envelope(c, t, o.peak, o.attack ?? 0.002, o.decay));
  src.start(t, Math.random() * 0.5);
  src.stop(t + (o.attack ?? 0.002) + o.decay + 0.02);
}

/** The click on top of every press: a short, bright tick. */
function click(c: AudioContext, t: number, pitch: number, peak: number) {
  tone(c, t, { type: "triangle", from: 1500 * pitch, to: 900 * pitch, peak, decay: 0.03 });
  hiss(c, t, { type: "highpass", from: 3500, peak: peak * 0.35, decay: 0.012 });
}

/**
 * Plays `cue` — if the sound's on and the page has been touched yet (see unlockSound). `dir`: which way a swipe went
 * (1 on, -1 back), for its sweep to go that way. `pitch`: a tick's own pitch (a ratio), in place of its climb — a
 * slider's, by where it's set.
 */
export function playSound(cue: Cue, { dir = 1, pitch }: { dir?: number; pitch?: number } = {}): void {
  // (Still starting — the very first touch — it's played as soon as it has.)
  if (!ctx || !master || !noise || ctx.state === "closed" || !soundOn() || soundVolume() === 0) return;
  const now = performance.now();
  const gap = MIN_GAP[cue] ?? 20;
  if (now - (lastPlayed.get(cue) ?? -Infinity) < gap) return;
  lastPlayed.set(cue, now);
  const c = ctx;
  const t = c.currentTime + 0.004;

  switch (cue) {
    case "hover":
      // A whisper of a tick, as a finger passes over something to press.
      tone(c, t, { type: "sine", from: 2300 * drift(60), peak: 0.035, decay: 0.014 });
      break;
    case "tap": {
      // Something picked (a link out, a row): a light tick, climbing with quick taps.
      const p = climb(now) * drift();
      click(c, t, p, 0.16);
      break;
    }
    case "press": {
      // A button: a soft, round pop — a cork, a bubble — its note springing up and settling, a breath of air at its
      // start. The same note every time (a touch of drift aside): it doesn't climb, however quickly they come.
      const f = 330 * drift(25);
      tone(c, t, { type: "sine", from: f, to: f * 2.1, peak: 0.4, attack: 0.004, decay: 0.022 });
      tone(c, t + 0.022, { type: "sine", from: f * 2.1, to: f * 1.6, peak: 0.26, attack: 0.003, decay: 0.06 });
      hiss(c, t, { type: "bandpass", from: 1400, q: 1.2, peak: 0.03, decay: 0.012 });
      break;
    }
    case "toggleOn":
      // On: two quick notes, up a fifth.
      tone(c, t, { type: "triangle", from: 660 * drift(15), peak: 0.13, decay: 0.05 });
      tone(c, t + 0.045, { type: "triangle", from: 990 * drift(15), peak: 0.13, decay: 0.08 });
      break;
    case "toggleOff":
      // Off: the same, down.
      tone(c, t, { type: "triangle", from: 740 * drift(15), peak: 0.12, decay: 0.05 });
      tone(c, t + 0.045, { type: "triangle", from: 494 * drift(15), peak: 0.12, decay: 0.08 });
      break;
    case "nav": {
      // Another page: the walkie-talkie's chirp — a quick bright blip up, and a breath of squelch after it.
      const band = c.createBiquadFilter();
      band.type = "bandpass";
      band.frequency.value = 1700;
      band.Q.value = 3;
      band.connect(master);
      tone(c, t, { type: "square", from: 1150 * drift(20), to: 1750, peak: 0.09, decay: 0.055, out: band });
      hiss(c, t + 0.05, { type: "bandpass", from: 2600, to: 1800, q: 2.5, peak: 0.05, attack: 0.004, decay: 0.08 });
      break;
    }
    case "swipe": {
      // Pages sliding: a swipe's sweep, made synthetic — a buzzy tone whose pitch climbs in quick digital stairs the
      // way they went (falls, going back), through a resonant filter sweeping with it: a sci-fi zip, not air.
      const up = dir > 0;
      const len = 0.13;
      const steps = 7;
      const [lo, hi] = [420 * drift(20), 1250 * drift(20)];
      const osc = c.createOscillator();
      osc.type = "sawtooth";
      for (let i = 0; i < steps; i++) {
        const k = i / (steps - 1);
        osc.frequency.setValueAtTime(lo * Math.pow(hi / lo, up ? k : 1 - k), t + (len * i) / steps);
      }
      const band = c.createBiquadFilter();
      band.type = "bandpass";
      band.Q.value = 5;
      band.frequency.setValueAtTime(up ? 900 : 3600, t);
      band.frequency.exponentialRampToValueAtTime(up ? 3600 : 900, t + len);
      osc.connect(band).connect(envelope(c, t, 1, 0.035, len - 0.02));
      osc.start(t);
      osc.stop(t + len + 0.05);
      break;
    }
    case "rise":
      // Something standing up off the floor: a low note lifting.
      tone(c, t, { type: "sine", from: 196, to: 294, peak: 0.17, attack: 0.03, decay: 0.22 });
      break;
    case "sink":
      // Back down into it: the same, falling.
      tone(c, t, { type: "sine", from: 294, to: 165, peak: 0.16, attack: 0.02, decay: 0.2 });
      break;
    case "tick": {
      // A step (a slider's notch, a picker's next): a tiny tick, climbing as the steps come quickly.
      const p = (pitch ?? climb(now)) * drift(10);
      tone(c, t, { type: "triangle", from: 1900 * p, peak: 0.07, decay: 0.018 });
      break;
    }
    case "confirm":
      // Done, and done well: a bright little chord, played up — root, third, fifth, octave.
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
        tone(c, t + i * 0.055, { type: "triangle", from: f, peak: 0.1, attack: 0.004, decay: 0.45 });
        tone(c, t + i * 0.055, { type: "sine", from: f * 2, peak: 0.03, attack: 0.004, decay: 0.3 });
      });
      break;
    case "dud":
      // Pressed but nothing to do (it's off): a dull, low knock.
      tone(c, t, { type: "sine", from: 150, to: 95, peak: 0.2, decay: 0.07 });
      break;
  }
}
