/**
 * Web Audio API synthesizer for RFID reader beeps.
 */

export type SoundCue = "success" | "denied" | "enroll";

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!Ctor) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new Ctor();
  }
  if (sharedAudioCtx.state === "suspended") {
    void sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

function playTone(
  ctx: AudioContext,
  freq: number,
  startOffset: number,
  duration: number,
  type: OscillatorType = "sine",
  gainValue = 0.14
): void {
  const now = ctx.currentTime + startOffset;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(gainValue, now + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

export function playSoundCue(cue: SoundCue): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  switch (cue) {
    case "success":
      playTone(ctx, 1760, 0, 0.08, "sine", 0.12);
      playTone(ctx, 2349, 0.09, 0.12, "sine", 0.14);
      playTone(ctx, 220, 0.12, 0.05, "triangle", 0.16);
      break;
    case "denied":
      playTone(ctx, 240, 0, 0.14, "sawtooth", 0.11);
      playTone(ctx, 180, 0.17, 0.22, "sawtooth", 0.12);
      break;
    case "enroll":
      playTone(ctx, 880, 0, 0.08, "sine", 0.11);
      playTone(ctx, 1174, 0.08, 0.08, "sine", 0.11);
      playTone(ctx, 1567, 0.16, 0.14, "sine", 0.13);
      break;
  }
}
