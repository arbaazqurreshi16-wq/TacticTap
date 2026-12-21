"use client";

/** Synthesized sound effects via the Web Audio API. No audio files needed (works offline). */
export type SoundName = "tap" | "move" | "capture" | "dice" | "start" | "pause" | "win" | "lose" | "foul" | "pocket" | "hit" | "tick" | "coin";

let ctx: AudioContext | null = null;
function readMuted() {
  try {
    return typeof window !== "undefined" && localStorage.getItem("tt-muted") === "1";
  } catch {
    return false; // storage blocked (private mode, some WebViews)
  }
}
let muted = readMuted();
const listeners = new Set<(m: boolean) => void>();

export const isMuted = () => muted;
export function setMuted(m: boolean) {
  muted = m;
  try {
    localStorage.setItem("tt-muted", m ? "1" : "0");
  } catch {
    /* storage blocked: keep the in-memory value */
  }
  listeners.forEach((l) => l(m));
}
export function onMuteChange(l: (m: boolean) => void) {
  listeners.add(l);
  return () => void listeners.delete(l);
}

function ac() {
  if (typeof window === "undefined") return null;
  if (!ctx) {
    const C = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!C) return null;
    ctx = new C();
  }
  if (ctx.state === "suspended") ctx.resume().catch(() => undefined);
  return ctx;
}

function tone(freq: number, dur: number, type: OscillatorType = "sine", gain = 0.15, delay = 0, slideTo?: number) {
  const a = ac();
  if (!a) return;
  const t = a.currentTime + delay;
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(a.destination);
  o.start(t);
  o.stop(t + dur + 0.02);
}

function noise(dur: number, gain = 0.2, delay = 0, hp = 800) {
  const a = ac();
  if (!a) return;
  const t = a.currentTime + delay;
  const buf = a.createBuffer(1, Math.floor(a.sampleRate * dur), a.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
  const src = a.createBufferSource();
  src.buffer = buf;
  const f = a.createBiquadFilter();
  f.type = "highpass";
  f.frequency.value = hp;
  const g = a.createGain();
  g.gain.value = gain;
  src.connect(f).connect(g).connect(a.destination);
  src.start(t);
}

/** Play a sound effect. Never throws: audio is optional and must not break game flow. */
export function play(name: SoundName, intensity = 1) {
  if (muted) return;
  try {
    playUnsafe(name, intensity);
  } catch {
    /* Web Audio unavailable or blocked by the browser/WebView */
  }
}

function playUnsafe(name: SoundName, intensity: number) {
  switch (name) {
    case "tap":
      return tone(660, 0.05, "triangle", 0.08);
    case "move":
      tone(320, 0.07, "triangle", 0.15);
      return noise(0.04, 0.08, 0, 2000);
    case "capture":
      tone(220, 0.12, "square", 0.08);
      return noise(0.08, 0.18, 0, 1200);
    case "dice":
      for (let i = 0; i < 5; i++) noise(0.03, 0.12, i * 0.06, 2500);
      return;
    case "start":
      tone(440, 0.1, "triangle", 0.12);
      return tone(660, 0.14, "triangle", 0.12, 0.1);
    case "pause":
      return tone(500, 0.12, "sine", 0.1, 0, 300);
    case "win":
      [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.18, "triangle", 0.13, i * 0.11));
      return;
    case "lose":
      [392, 330, 262].forEach((f, i) => tone(f, 0.22, "sine", 0.12, i * 0.15));
      return;
    case "foul":
      tone(180, 0.25, "sawtooth", 0.09);
      return tone(140, 0.25, "sawtooth", 0.09, 0.12);
    case "pocket":
      return tone(300, 0.18, "sine", 0.18, 0, 120);
    case "hit":
      return noise(0.05, Math.min(0.35, 0.08 + 0.25 * intensity), 0, 1500);
    case "tick":
      return tone(1000, 0.03, "square", 0.04);
    case "coin":
      tone(988, 0.08, "square", 0.06);
      return tone(1319, 0.2, "square", 0.06, 0.08);
  }
}
