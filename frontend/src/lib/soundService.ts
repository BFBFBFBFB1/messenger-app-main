/** Web Audio + optional file sounds for notifications and calls */

type SoundKey = "message" | "callIncoming" | "callOutgoing";

let audioUnlocked = false;
const audioCache: Partial<Record<SoundKey, HTMLAudioElement>> = {};
let callLoopAudio: HTMLAudioElement | null = null;

function unlockAudio() {
  audioUnlocked = true;
}

if (typeof window !== "undefined") {
  window.addEventListener("click", unlockAudio, { once: true });
  window.addEventListener("keydown", unlockAudio, { once: true });
}

function getAudio(key: SoundKey, loop = false): HTMLAudioElement {
  if (!audioCache[key]) {
    const paths: Record<SoundKey, string> = {
      message: "/sounds/message.mp3",
      callIncoming: "/sounds/call-incoming.mp3",
      callOutgoing: "/sounds/call-outgoing.mp3",
    };
    const el = new Audio(paths[key]);
    el.preload = "auto";
    audioCache[key] = el;
  }
  const el = audioCache[key]!;
  el.loop = loop;
  return el;
}

function playTone(frequency: number, durationMs: number, type: OscillatorType = "sine") {
  if (!audioUnlocked) return;
  try {
    const ctx = new AudioContext();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.value = frequency;
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + durationMs / 1000);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + durationMs / 1000);
    setTimeout(() => ctx.close(), durationMs + 100);
  } catch {
    // ignore
  }
}

function playMelody(notes: Array<{ f: number; d: number }>) {
  if (!audioUnlocked) return;
  let delay = 0;
  for (const { f, d } of notes) {
    setTimeout(() => playTone(f, d), delay);
    delay += d;
  }
}

export const soundService = {
  unlock: unlockAudio,

  playMessageSound() {
    const el = getAudio("message");
    el.loop = false;
    el.currentTime = 0;
    el.play().catch(() => {
      playMelody([
        { f: 880, d: 80 },
        { f: 1100, d: 120 },
      ]);
    });
  },

  playIncomingRingtone() {
    stopCallSounds();
    const el = getAudio("callIncoming", true);
    callLoopAudio = el;
    el.currentTime = 0;
    el.play().catch(() => {
      playIncomingSynthLoop();
    });
    if (navigator.vibrate) navigator.vibrate([200, 100, 200, 100, 200]);
  },

  playOutgoingRingback() {
    stopCallSounds();
    const el = getAudio("callOutgoing", true);
    callLoopAudio = el;
    el.currentTime = 0;
    el.play().catch(() => {
      playOutgoingSynthLoop();
    });
  },

  stopCallSounds() {
    if (callLoopAudio) {
      callLoopAudio.pause();
      callLoopAudio.currentTime = 0;
      callLoopAudio = null;
    }
    stopSynthLoop();
  },
};

let synthLoopTimer: ReturnType<typeof setInterval> | null = null;

function stopSynthLoop() {
  if (synthLoopTimer) {
    clearInterval(synthLoopTimer);
    synthLoopTimer = null;
  }
}

function playIncomingSynthLoop() {
  stopSynthLoop();
  const play = () =>
    playMelody([
      { f: 523, d: 200 },
      { f: 659, d: 200 },
      { f: 784, d: 300 },
    ]);
  play();
  synthLoopTimer = setInterval(play, 1400);
}

function playOutgoingSynthLoop() {
  stopSynthLoop();
  synthLoopTimer = setInterval(() => playTone(440, 400), 2000);
}
