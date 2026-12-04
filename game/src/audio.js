// Synthesized sound: every noise the survey makes is built from oscillators at runtime, so
// the game ships no audio assets and asks the network for nothing. The context is created
// lazily on the first user gesture (browser autoplay rules), and every entry point is safe
// to call before that: silence, never an exception.

export function createAudio() {
  let context = null;
  let master = null;
  let thrustOsc = null;
  let thrustGain = null;
  let lastAlarmAt = 0;
  let lastScanPingAt = 0;

  /** Create (once) and resume the context. Call from a click or key handler. */
  function unlock() {
    try {
      if (!context) {
        const Ctor = window.AudioContext || window.webkitAudioContext;
        if (!Ctor) return;
        context = new Ctor();
        master = context.createGain();
        master.gain.value = 0.5;
        master.connect(context.destination);
        // The engine hum: a low sawtooth through a soft low-pass, gain driven by thrust.
        thrustOsc = context.createOscillator();
        thrustOsc.type = 'sawtooth';
        thrustOsc.frequency.value = 55;
        const filter = context.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = 220;
        thrustGain = context.createGain();
        thrustGain.gain.value = 0;
        thrustOsc.connect(filter);
        filter.connect(thrustGain);
        thrustGain.connect(master);
        thrustOsc.start();
      }
      if (context.state === 'suspended') context.resume();
    } catch {
      context = null;
    }
  }

  function tone(freq, seconds, type = 'sine', volume = 0.2, delay = 0, slideTo = null) {
    if (!context || !master) return;
    try {
      const start = context.currentTime + delay;
      const osc = context.createOscillator();
      const gain = context.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, start);
      if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, start + seconds);
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(volume, start + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + seconds);
      osc.connect(gain);
      gain.connect(master);
      osc.start(start);
      osc.stop(start + seconds + 0.05);
    } catch {
      // A failed blip is not worth a console error in the middle of a survey.
    }
  }

  return {
    unlock,
    /** Engine hum follows the ship's thrust level (0..1), called every frame. */
    setThrust(level) {
      if (!context || !thrustGain || !thrustOsc) return;
      try {
        const now = context.currentTime;
        thrustGain.gain.setTargetAtTime(level * 0.11, now, 0.08);
        thrustOsc.frequency.setTargetAtTime(50 + level * 46, now, 0.1);
      } catch {
        // ignore: audio is decoration
      }
    },
    /** A soft sonar ping while a scan runs, at most twice a second. */
    scanPing(nowSeconds) {
      if (nowSeconds - lastScanPingAt < 0.5) return;
      lastScanPingAt = nowSeconds;
      tone(1180, 0.14, 'sine', 0.07, 0, 880);
    },
    scanDone() {
      tone(880, 0.16, 'sine', 0.14);
      tone(1318, 0.22, 'sine', 0.12, 0.09);
    },
    /** The discovery chime: a small rising arpeggio. */
    discovery() {
      tone(659, 0.18, 'triangle', 0.16);
      tone(880, 0.18, 'triangle', 0.16, 0.09);
      tone(1175, 0.3, 'triangle', 0.18, 0.18);
      tone(1568, 0.42, 'sine', 0.12, 0.27);
    },
    charted() {
      tone(523, 0.2, 'triangle', 0.15);
      tone(784, 0.3, 'triangle', 0.15, 0.1);
    },
    refuel() {
      tone(392, 0.14, 'sine', 0.12, 0, 523);
      tone(523, 0.18, 'sine', 0.1, 0.1, 659);
    },
    upgrade() {
      tone(440, 0.12, 'square', 0.06);
      tone(660, 0.12, 'square', 0.06, 0.08);
      tone(880, 0.2, 'square', 0.06, 0.16);
    },
    denied() {
      tone(196, 0.16, 'square', 0.08);
    },
    /** Hazard alarm, rate-limited so it warns instead of nagging. */
    alarm(nowSeconds) {
      if (nowSeconds - lastAlarmAt < 0.85) return;
      lastAlarmAt = nowSeconds;
      tone(740, 0.12, 'square', 0.07);
      tone(740, 0.12, 'square', 0.07, 0.16);
    },
    /** The atlas-complete sting. */
    win() {
      tone(523, 0.22, 'triangle', 0.18);
      tone(659, 0.22, 'triangle', 0.18, 0.12);
      tone(784, 0.22, 'triangle', 0.18, 0.24);
      tone(1047, 0.5, 'triangle', 0.2, 0.36);
      tone(1319, 0.7, 'sine', 0.12, 0.48);
    },
    lose() {
      tone(330, 0.4, 'sawtooth', 0.1, 0, 165);
      tone(220, 0.6, 'sawtooth', 0.08, 0.25, 110);
    },
  };
}
