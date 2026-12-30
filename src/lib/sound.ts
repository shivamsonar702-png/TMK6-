/**
 * Lightweight Web Audio API notification chimes for Punch In & Punch Out.
 * Zero external MP3 dependencies; works inside sandboxed iframes and offline.
 * Persists mute preference in localStorage.
 */

const SOUND_PREF_KEY = 'tmk6_punch_sound_enabled';

export function isPunchSoundEnabled(): boolean {
  try {
    const val = window.localStorage.getItem(SOUND_PREF_KEY);
    return val !== 'false';
  } catch {
    return true;
  }
}

export function setPunchSoundEnabled(enabled: boolean): void {
  try {
    window.localStorage.setItem(SOUND_PREF_KEY, enabled ? 'true' : 'false');
  } catch {
    // Ignore storage access errors in private/restricted browsers
  }
}

function getAudioContext(): AudioContext | null {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    return new AudioCtx();
  } catch {
    return null;
  }
}

function playToneSequence(
  notes: Array<{ freq: number; startOffset: number; duration: number; gain: number; type?: OscillatorType }>,
  force = false,
): void {
  if (!force && !isPunchSoundEnabled()) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }
    const baseTime = ctx.currentTime + 0.02;
    for (const note of notes) {
      const osc = ctx.createOscillator();
      const amp = ctx.createGain();
      osc.type = note.type ?? 'triangle';
      osc.frequency.setValueAtTime(note.freq, baseTime + note.startOffset);

      amp.gain.setValueAtTime(0.0001, baseTime + note.startOffset);
      amp.gain.exponentialRampToValueAtTime(note.gain, baseTime + note.startOffset + 0.02);
      amp.gain.exponentialRampToValueAtTime(0.0001, baseTime + note.startOffset + note.duration);

      osc.connect(amp);
      amp.connect(ctx.destination);
      osc.start(baseTime + note.startOffset);
      osc.stop(baseTime + note.startOffset + note.duration + 0.02);
    }

    const totalMs =
      Math.max(...notes.map((n) => (n.startOffset + n.duration) * 1000)) + 200;
    window.setTimeout(() => {
      void ctx.close().catch(() => undefined);
    }, totalMs);
  } catch {
    void ctx.close().catch(() => undefined);
  }
}

/**
 * Cheerful ascending chime played when an employee punches in.
 */
export function playPunchInSound(force = false): void {
  playToneSequence(
    [
      { freq: 523.25, startOffset: 0, duration: 0.16, gain: 0.18, type: 'triangle' }, // C5
      { freq: 659.25, startOffset: 0.11, duration: 0.18, gain: 0.2, type: 'triangle' }, // E5
      { freq: 783.99, startOffset: 0.22, duration: 0.34, gain: 0.22, type: 'sine' }, // G5
    ],
    force,
  );
}

/**
 * Warm double-chime completion notification played when an employee punches out.
 */
export function playPunchOutSound(force = false): void {
  playToneSequence(
    [
      { freq: 659.25, startOffset: 0, duration: 0.15, gain: 0.18, type: 'triangle' }, // E5
      { freq: 880.0, startOffset: 0.12, duration: 0.16, gain: 0.2, type: 'triangle' }, // A5
      { freq: 1046.5, startOffset: 0.25, duration: 0.42, gain: 0.22, type: 'sine' }, // C6
    ],
    force,
  );
}
