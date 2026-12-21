/*
 * Tethered High - sound
 *
 * Every sound is made while the game runs, with the browser's Web Audio API. There
 * are no audio files.
 *
 * Sections
 *   1. Building blocks   tone(), noise() and beast(), the throat of every monster
 *   2. Effects           one function per sound, see EFFECTS
 *   3. Skill sounds      one per Mini Special
 *   4. TetherVoice       creaking of one tether while it stretches
 *      WindVoice         howl that follows the wind
 *   5. Songs             music data
 *   6. Music             step sequencer with layers
 *   7. AudioSynth        volume, playback, public functions
 *
 * Use: TetheredHigh.audio.play('land', { speed: 12, pan: 0.2 })
 */
(function () {
  'use strict';

  const TH = window.TetheredHigh = window.TetheredHigh || {};
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const midi = (n) => 440 * Math.pow(2, (n - 69) / 12);

  // Each player has a note. Together the four make a chord, so a team in rhythm
  // sounds like music.
  const PLAYER_NOTES = [72, 76, 79, 83];

  // --------------------------------------------------------- 1. Building blocks

  class Bench {
    constructor(ctx, out) {
      this.ctx = ctx;
      this.out = out;
      const n = ctx.sampleRate * 2;
      this.noiseBuffer = ctx.createBuffer(1, n, ctx.sampleRate);
      const d = this.noiseBuffer.getChannelData(0);
      let seed = 7;
      for (let i = 0; i < n; i++) { seed = (seed * 16807) % 2147483647; d[i] = seed / 1073741823.5 - 1; }
    }

    envelope(o, t) {
      const g = this.ctx.createGain(), peak = Math.max(0.0002, o.gain === undefined ? 0.3 : o.gain);
      const attack = o.attack === undefined ? 0.004 : o.attack;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(peak, t + attack);
      if (o.hold) g.gain.setValueAtTime(peak, t + attack + o.hold);
      g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(attack + 0.01, o.time));
      let last = g;
      if (o.pan && this.ctx.createStereoPanner) {
        const p = this.ctx.createStereoPanner();
        p.pan.value = clamp(o.pan, -0.8, 0.8);
        g.connect(p);
        last = p;
      }
      last.connect(o.out || this.out);
      return g;
    }

    filter(o, t, into) {
      if (!o.filter) return into;
      const f = this.ctx.createBiquadFilter();
      f.type = o.filter;
      f.Q.value = o.q || 0.8;
      f.frequency.setValueAtTime(o.cut, t);
      if (o.cutTo) f.frequency.exponentialRampToValueAtTime(o.cutTo, t + o.time);
      f.connect(into);
      return f;
    }

    // { freq, to, time, type, gain, at, attack, hold, vibrato, filter, cut, cutTo, q, pan }
    tone(o) {
      const t = (o.when || this.ctx.currentTime) + (o.at || 0);
      const osc = this.ctx.createOscillator();
      osc.type = o.type || 'triangle';
      osc.frequency.setValueAtTime(o.freq, t);
      if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, t + (o.glide || o.time));
      if (o.detune) osc.detune.value = o.detune;
      if (o.vibrato) {
        const l = this.ctx.createOscillator(), lg = this.ctx.createGain();
        l.frequency.value = o.vibrato[0];
        lg.gain.value = o.vibrato[1];
        l.connect(lg); lg.connect(osc.frequency);
        l.start(t); l.stop(t + o.time + 0.05);
      }
      osc.connect(this.filter(o, t, this.envelope(o, t)));
      osc.start(t);
      osc.stop(t + o.time + 0.05);
    }

    noise(o) {
      const t = (o.when || this.ctx.currentTime) + (o.at || 0);
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      src.loop = true;
      src.connect(this.filter(o, t, this.envelope(o, t)));
      src.start(t, (o.at || 0) % 1);
      src.stop(t + o.time + 0.05);
    }

    // Waveshaper curve. amount 1 is warm, 12 tears.
    grit(amount) {
      const c = new Float32Array(513), norm = Math.tanh(amount);
      for (let i = 0; i < 513; i++) { const x = i / 256 - 1; c[i] = Math.tanh(x * amount + 0.25 * Math.sin(x * 9) * Math.min(1, amount / 6)) / norm; }
      return c;
    }

    // A monster's throat: folds that shake at an uneven rate (two saws and noise), torn
    // by distortion, then shaped by a moving mouth (resonances), with weight underneath.
    // { freq: [start, peak, end], time, gain, at, attack, rough: flutter in Hz, depth,
    //   drive, mouth: [[from, to, q, level], ...], breath, sub, pan }
    beast(o) {
      const ctx = this.ctx, t = ctx.currentTime + (o.at || 0), T = o.time, end = t + T;
      const vary = 0.94 + Math.random() * 0.12, f = o.freq.map((v) => v * vary), peak = t + T * 0.22;
      const throat = ctx.createGain(), tear = ctx.createWaveShaper(), shake = ctx.createGain(), all = this.envelope({ gain: o.gain, attack: o.attack || 0.06, time: T, hold: T * 0.4, pan: o.pan }, t);
      const stops = [];
      const run = (node) => { node.start(t); node.stop(end + 0.05); stops.push(node); return node; };
      tear.curve = this.grit(o.drive || 5);
      throat.gain.value = 0.5;
      [0, 17, -1210].forEach((cents, i) => {
        const v = ctx.createOscillator(), g = ctx.createGain();
        v.type = i === 2 ? 'square' : 'sawtooth';
        v.detune.value = cents;
        v.frequency.setValueAtTime(f[0], t);
        v.frequency.exponentialRampToValueAtTime(f[1], peak);
        v.frequency.exponentialRampToValueAtTime(f[2], end);
        g.gain.value = i === 2 ? 0.35 : 0.5;
        // Noise on the pitch makes it hoarse instead of musical.
        const hoarse = run(ctx.createBufferSource()), low = ctx.createBiquadFilter(), bend = ctx.createGain();
        hoarse.buffer = this.noiseBuffer; hoarse.loop = true;
        low.type = 'lowpass'; low.frequency.value = 45 + i * 20;
        bend.gain.value = f[1] * (o.hoarse === undefined ? 2.2 : o.hoarse);
        hoarse.connect(low); low.connect(bend); bend.connect(v.frequency);
        v.connect(g); g.connect(throat); run(v);
      });
      const air = run(ctx.createBufferSource()), airGain = ctx.createGain();
      air.buffer = this.noiseBuffer; air.loop = true;
      airGain.gain.value = o.breath === undefined ? 0.35 : o.breath;
      air.connect(airGain); airGain.connect(throat);
      // Flutter: the fast shaking that makes a growl a growl.
      const flutter = run(ctx.createOscillator()), depth = ctx.createGain(), deep = o.depth === undefined ? 0.45 : o.depth;
      flutter.type = 'triangle';
      flutter.frequency.setValueAtTime((o.rough || 26) * vary, t);
      flutter.frequency.linearRampToValueAtTime((o.rough || 26) * vary * 0.6, end);
      depth.gain.value = deep; shake.gain.value = 1 - deep;
      flutter.connect(depth); depth.connect(shake.gain);
      throat.connect(tear); tear.connect(shake);
      o.mouth.forEach((m) => {
        const r = ctx.createBiquadFilter(), g = ctx.createGain();
        r.type = 'bandpass'; r.Q.value = m[2];
        r.frequency.setValueAtTime(m[0] * 0.7, t);
        r.frequency.exponentialRampToValueAtTime(m[0], peak);
        r.frequency.exponentialRampToValueAtTime(m[1], end);
        g.gain.value = m[3];
        shake.connect(r); r.connect(g); g.connect(all);
      });
      if (o.sub) this.tone({ type: 'sine', freq: o.sub, to: o.sub * 0.6, time: T * 1.1, gain: o.gain * 0.9, attack: 0.08, hold: T * 0.3, at: o.at, pan: o.pan });
    }

    chord(notes, o, spread) {
      notes.forEach((n, i) => this.tone(Object.assign({}, o, { freq: midi(n), at: (o.at || 0) + i * (spread || 0) })));
    }
  }

  // ----------------------------------------------------------------- 2. Effects
  // b: Bench, o: options from the caller. "gap" is the shortest time between two
  // plays in seconds, so a pile-up of the same sound never gets loud.

  const note = (o) => PLAYER_NOTES[(o.slot || 0) % 4];

  const EFFECTS = {
    jump: { label: 'Jump', gap: 0.02, make(b, o) {
      const f = midi(note(o) - 12);
      b.tone({ type: 'triangle', freq: f, to: f * 1.9, time: 0.16, gain: 0.26, pan: o.pan });
      b.tone({ type: 'sine', freq: f * 2, to: f * 3, time: 0.09, gain: 0.08, at: 0.03, pan: o.pan });
    } },
    sync: { label: 'Sync Boost', gap: 0.1, make(b) {
      b.chord([72, 76, 79, 84], { type: 'triangle', time: 0.55, gain: 0.15 }, 0.045);
      b.chord([84, 88, 91], { type: 'sine', time: 0.7, gain: 0.07, at: 0.12 }, 0.05);
      b.noise({ filter: 'highpass', cut: 5000, cutTo: 11000, time: 0.4, gain: 0.035, attack: 0.05 });
    } },
    hop: { label: 'Mid-air hop', gap: 0.05, make(b, o) {
      b.tone({ type: 'square', freq: 420, to: 1150, time: 0.14, gain: 0.08, filter: 'lowpass', cut: 2600, pan: o.pan });
      b.noise({ filter: 'bandpass', cut: 900, cutTo: 2600, q: 1.5, time: 0.16, gain: 0.12, pan: o.pan });
    } },
    // speed 4 (small hop) to 26 (terminal): heavier and lower the harder it is.
    land: { label: 'Landing', gap: 0.04, make(b, o) {
      const k = clamp(((o.speed || 9) - 4) / 18, 0, 1);
      b.tone({ type: 'sine', freq: 170 - k * 70, to: 52, time: 0.12 + k * 0.16, gain: 0.16 + k * 0.34, pan: o.pan });
      b.noise({ filter: 'lowpass', cut: 700 + k * 500, cutTo: 160, time: 0.08 + k * 0.14, gain: 0.08 + k * 0.2, pan: o.pan });
    } },
    step: { label: 'Footstep', gap: 0.05, make(b, o) {
      b.noise({ filter: 'bandpass', cut: 850 + Math.random() * 350, q: 1.8, time: 0.045, gain: 0.2, pan: o.pan });
    } },
    anchor: { label: 'Anchor', gap: 0.12, make(b, o) {
      b.tone({ type: 'square', freq: 196, to: 98, time: 0.09, gain: 0.09, filter: 'lowpass', cut: 1200, pan: o.pan });
      b.tone({ type: 'sine', freq: 1180, time: 0.13, gain: 0.05, at: 0.01, pan: o.pan });
    } },
    ledge: { label: 'Catch a ledge', gap: 0.1, make(b, o) {
      b.noise({ filter: 'bandpass', cut: 1500, q: 1.2, time: 0.05, gain: 0.2, pan: o.pan });
      b.tone({ type: 'triangle', freq: 320, to: 240, time: 0.1, gain: 0.16, pan: o.pan });
    } },
    vault: { label: 'Climb up', gap: 0.1, make(b, o) {
      b.noise({ filter: 'bandpass', cut: 500, cutTo: 1700, q: 1, time: 0.2, gain: 0.12, attack: 0.03, pan: o.pan });
      b.tone({ type: 'triangle', freq: 260, to: 420, time: 0.16, gain: 0.12, pan: o.pan });
    } },
    sling: { label: 'Slingshot', gap: 0.15, make(b) {
      b.tone({ type: 'sawtooth', freq: 110, to: 880, glide: 0.22, time: 0.34, gain: 0.15, filter: 'lowpass', cut: 900, cutTo: 4200 });
      b.tone({ type: 'triangle', freq: 196, time: 0.7, gain: 0.2, vibrato: [26, 22] });
      b.noise({ filter: 'bandpass', cut: 500, cutTo: 4000, q: 1, time: 0.5, gain: 0.16, attack: 0.06 });
    } },
    swing: { label: 'Punch, miss', gap: 0.05, make(b, o) {
      b.noise({ filter: 'bandpass', cut: 1800, cutTo: 600, q: 1.4, time: 0.13, gain: 0.22, attack: 0.02, pan: o.pan });
    } },
    punch: { label: 'Punch, hit', gap: 0.05, make(b, o) {
      const k = (o.power || 1) > 1 ? 1.35 : 1;
      b.noise({ filter: 'lowpass', cut: 2400, cutTo: 260, time: 0.12 * k, gain: 0.32, pan: o.pan });
      b.tone({ type: 'sine', freq: 230 / k, to: 60, time: 0.16 * k, gain: 0.38, pan: o.pan });
    } },
    crack: { label: 'Wall cracks', gap: 0.08, make(b) {
      [0, 0.035, 0.08].forEach((at, i) => b.noise({ filter: 'bandpass', cut: 1600 - i * 350, q: 2, time: 0.08, gain: 0.45, at: at }));
    } },
    smash: { label: 'Wall breaks', gap: 0.1, make(b) {
      b.noise({ filter: 'lowpass', cut: 3200, cutTo: 180, time: 0.65, gain: 0.36 });
      b.tone({ type: 'sine', freq: 120, to: 38, time: 0.4, gain: 0.36 });
      [0.12, 0.2, 0.29, 0.4].forEach((at, i) => b.noise({ filter: 'bandpass', cut: 1300 - i * 190, q: 3, time: 0.07, gain: 0.16, at: at }));
    } },
    hurt: { label: 'Hurt', gap: 0.08, make(b, o) {
      b.tone({ type: 'square', freq: 520, to: 170, time: 0.2, gain: 0.12, filter: 'lowpass', cut: 2200, pan: o.pan });
      b.noise({ filter: 'bandpass', cut: 1100, q: 1, time: 0.09, gain: 0.18, pan: o.pan });
    } },
    ko: { label: 'Knocked out', gap: 0.2, make(b) {
      [67, 63, 60, 55].forEach((n, i) => b.tone({ type: 'triangle', freq: midi(n), to: midi(n - 1), time: 0.26, gain: 0.22, at: i * 0.13 }));
    } },
    // part 0 to 1: the tick climbs as the revive completes.
    reviveTick: { label: 'Reviving', gap: 0.12, make(b, o) {
      b.tone({ type: 'sine', freq: midi(64 + Math.round((o.part === undefined ? 0.5 : o.part) * 12)), time: 0.12, gain: 0.14 });
    } },
    revived: { label: 'Revived', gap: 0.2, make(b) {
      b.chord([64, 67, 72, 76, 79], { type: 'triangle', time: 0.5, gain: 0.15 }, 0.06);
    } },
    heal: { label: 'Heal', gap: 0.1, make(b, o) {
      b.chord([79, 84, 88], { type: 'sine', time: 0.42, gain: 0.13, pan: o.pan }, 0.07);
    } },
    burn: { label: 'Lava burn', gap: 0.15, make(b, o) {
      b.noise({ filter: 'highpass', cut: 1800, cutTo: 5200, time: 0.55, gain: 0.17, pan: o.pan });
      b.tone({ type: 'sawtooth', freq: 130, to: 420, time: 0.28, gain: 0.12, filter: 'lowpass', cut: 1400, pan: o.pan });
    } },
    warn: { label: 'Vent warning', gap: 0.1, make(b, o) {
      [0, 0.16, 0.32].forEach((at, i) => b.tone({ type: 'square', freq: 660 + i * 110, time: 0.07, gain: 0.05 * (o.near === undefined ? 1 : o.near), at: at, filter: 'lowpass', cut: 2400, pan: o.pan }));
    } },
    burst: { label: 'Vent burst', gap: 0.1, make(b, o) {
      const k = o.near === undefined ? 1 : o.near;
      b.noise({ filter: 'lowpass', cut: 500, cutTo: 2800, time: 0.95, gain: 0.26 * k, attack: 0.04, hold: 0.3, pan: o.pan });
      b.tone({ type: 'sine', freq: 70, to: 46, time: 0.8, gain: 0.26 * k, attack: 0.02, pan: o.pan });
    } },
    dizzy: { label: 'Bot knocked away', gap: 0.1, make(b, o) {
      b.tone({ type: 'square', freq: 900, to: 190, time: 0.4, gain: 0.07, vibrato: [18, 130], filter: 'lowpass', cut: 2600, pan: o.pan });
      b.tone({ type: 'triangle', freq: 150, to: 70, time: 0.14, gain: 0.3, pan: o.pan });
    } },
    sink: { label: 'Slab sinking', gap: 0.5, make(b, o) {
      b.noise({ filter: 'lowpass', cut: 320, cutTo: 120, time: 0.7, gain: 0.5, attack: 0.08, pan: o.pan });
    } },
    take: { label: 'Pick up', gap: 0.08, make(b, o) {
      b.tone({ type: 'triangle', freq: 330, to: 660, time: 0.12, gain: 0.2, pan: o.pan });
      b.noise({ filter: 'bandpass', cut: 1200, q: 1.5, time: 0.05, gain: 0.14, pan: o.pan });
    } },
    drop: { label: 'Put down', gap: 0.08, make(b, o) {
      b.tone({ type: 'triangle', freq: 300, to: 130, time: 0.13, gain: 0.26, pan: o.pan });
      b.noise({ filter: 'lowpass', cut: 900, time: 0.07, gain: 0.18, pan: o.pan });
    } },
    gate: { label: 'Gate opens', gap: 0.3, make(b) {
      b.chord([67, 71, 74], { type: 'triangle', time: 0.4, gain: 0.15 }, 0.07);
      b.noise({ filter: 'lowpass', cut: 260, cutTo: 120, time: 0.9, gain: 0.4, attack: 0.1 });
    } },
    // Rope running through hands: a dry rub in small slips, and a pull of the body.
    haul: { label: 'Haul the rope', gap: 0.46, make(b, o) {
      for (let i = 0; i < 7; i++) {
        const at = i * 0.034 + Math.random() * 0.012, up = 620 + i * 110 + Math.random() * 160;
        b.noise({ filter: 'bandpass', cut: up, cutTo: up * 1.25, q: 5, time: 0.05, gain: 0.5 - i * 0.03, attack: 0.006, at: at, pan: o.pan });
      }
      b.noise({ filter: 'bandpass', cut: 1900, cutTo: 2700, q: 0.9, time: 0.26, gain: 0.09, attack: 0.07, pan: o.pan });
      b.tone({ type: 'sine', freq: 96, to: 62, time: 0.2, gain: 0.3, at: 0.2, attack: 0.015, pan: o.pan });
    } },
    shake: { label: 'Tile shakes', gap: 0.06, make(b, o) {
      [0, 0.06, 0.12].forEach((at) => b.noise({ filter: 'bandpass', cut: 900, q: 3, time: 0.04, gain: 0.4, at: at, pan: o.pan }));
    } },
    crumble: { label: 'Tile falls', gap: 0.05, make(b, o) {
      b.noise({ filter: 'lowpass', cut: 1400, cutTo: 200, time: 0.35, gain: 0.26, pan: o.pan });
      b.tone({ type: 'sine', freq: 150, to: 50, time: 0.22, gain: 0.2, pan: o.pan });
    } },
    boing: { label: 'Hopper leaps', gap: 0.1, make(b, o) {
      b.tone({ type: 'sine', freq: 180, to: 520, time: 0.3, gain: 0.2, vibrato: [22, 40], pan: o.pan });
    } },
    stomp: { label: 'Hopper lands', gap: 0.08, make(b, o) {
      b.tone({ type: 'sine', freq: 120, to: 36, time: 0.35, gain: 0.45, pan: o.pan });
      b.noise({ filter: 'lowpass', cut: 900, cutTo: 160, time: 0.25, gain: 0.24, pan: o.pan });
    } },
    shoot: { label: 'Turret shoots', gap: 0.08, make(b, o) {
      b.tone({ type: 'square', freq: 820, to: 240, time: 0.13, gain: 0.09, filter: 'lowpass', cut: 2600, pan: o.pan });
      b.noise({ filter: 'highpass', cut: 2400, time: 0.05, gain: 0.12, pan: o.pan });
    } },
    throw: { label: 'Throw', gap: 0.08, make(b, o) {
      b.noise({ filter: 'bandpass', cut: 700, cutTo: 2400, q: 1.2, time: 0.22, gain: 0.3, attack: 0.03, pan: o.pan });
      b.tone({ type: 'triangle', freq: 220, to: 480, time: 0.16, gain: 0.14, pan: o.pan });
    } },
    snip: { label: 'Cut', gap: 0.2, make(b) {
      [0, 0.12].forEach((at) => { b.noise({ filter: 'highpass', cut: 3800, time: 0.05, gain: 0.16, at: at }); b.tone({ type: 'triangle', freq: 1900, to: 1200, time: 0.06, gain: 0.1, at: at }); });
      b.noise({ filter: 'lowpass', cut: 1200, cutTo: 300, time: 0.35, gain: 0.22, at: 0.2 });
    } },
    mirror: { label: 'Controls reversed', gap: 0.4, make(b, o) {
      b.tone({ type: 'triangle', freq: 880, to: 330, time: 0.4, gain: 0.16, vibrato: [9, 60], pan: o.pan });
      b.tone({ type: 'triangle', freq: 330, to: 880, time: 0.4, gain: 0.12, at: 0.12, vibrato: [9, 60], pan: o.pan });
    } },
    note: { label: 'Puzzle note', gap: 0.05, make(b, o) {
      const f = midi([67, 71, 74, 79][(o.slot || 0) % 4]);
      b.tone({ type: 'triangle', freq: f, time: 0.5, gain: 0.22 }); b.tone({ type: 'sine', freq: f * 2, time: 0.7, gain: 0.07 });
    } },
    solved: { label: 'Puzzle solved', gap: 0.5, make(b) {
      b.chord([67, 71, 74, 79, 83], { type: 'triangle', time: 0.6, gain: 0.15 }, 0.08);
      b.chord([79, 83, 86], { type: 'sine', time: 1, gain: 0.07, at: 0.4 }, 0.03);
    } },
    screech: { label: 'Flyer dives', gap: 0.2, make(b, o) {
      b.beast({ freq: [700, 1250, 520], time: 0.62, gain: 0.45, attack: 0.02, rough: 48, depth: 0.5, drive: 9, hoarse: 1.1, breath: 0.5, pan: o.pan, mouth: [[1900, 1100, 3, 0.9], [3600, 2200, 4, 0.7]] });
      b.noise({ filter: 'bandpass', cut: 900, cutTo: 3200, q: 1.2, time: 0.5, gain: 0.16, attack: 0.3, at: 0.2, pan: o.pan });
    } },
    snort: { label: 'Charger aims', gap: 0.2, make(b, o) {
      b.beast({ freq: [70, 88, 54], time: 0.72, gain: 0.75, rough: 31, depth: 0.5, drive: 8, breath: 0.7, pan: o.pan, mouth: [[420, 260, 2.5, 1], [980, 620, 3, 0.4]] });
      [0, 0.3].forEach((at) => b.noise({ filter: 'bandpass', cut: 520, cutTo: 230, q: 1.4, time: 0.2, gain: 0.5, attack: 0.02, at: at, pan: o.pan }));
    } },
    growl: { label: 'Chaser has seen you', gap: 0.5, make(b, o) {
      b.beast({ freq: [92, 128, 70], time: 0.8, gain: 0.72, rough: 27, depth: 0.5, drive: 8, breath: 0.45, pan: o.pan, mouth: [[520, 330, 3, 1], [1250, 760, 4, 0.45]] });
    } },
    croak: { label: 'Hopper crouches', gap: 0.15, make(b, o) {
      b.beast({ freq: [58, 110, 150], time: 0.34, gain: 0.7, attack: 0.02, rough: 38, depth: 0.55, drive: 7, breath: 0.2, pan: o.pan, mouth: [[380, 760, 4, 1], [900, 1500, 5, 0.4]] });
    } },
    moan: { label: 'Zombie', gap: 0.7, make(b, o) {
      const k = o.near === undefined ? 1 : o.near, low = 78 + Math.random() * 34;
      b.beast({ freq: [low, low * 1.28, low * 0.72], time: 1.5 + Math.random() * 0.5, gain: 0.8 * k, attack: 0.22, rough: 15 + Math.random() * 6, depth: 0.32, drive: 3.5, hoarse: 1.5, breath: 0.4, pan: o.pan, mouth: [[430, 300, 6, 1], [860, 620, 7, 0.6], [2300, 1900, 5, 0.18]] });
    } },
    // Something that cannot be stopped comes up from below.
    stalk: { label: 'It is coming', gap: 2, make(b, o) {
      b.tone({ type: 'sine', freq: 46, to: 34, time: 2.6, gain: 0.5, attack: 0.5 });
      [55, 58.3, 82.4].forEach((f) => b.tone({ type: 'sawtooth', freq: f, to: f * 0.94, time: 2.6, gain: 0.07, attack: 0.9, filter: 'lowpass', cut: 260, cutTo: 900, vibrato: [5.5, 1.5] }));
      b.noise({ filter: 'bandpass', cut: 260, cutTo: 2600, q: 2.4, time: 1.5, gain: 0.12, attack: 1.3 });
      b.beast({ freq: [44, 86, 40], at: 1.3, time: 1.7, gain: 0.6, attack: 0.1, rough: 22, depth: 0.5, drive: 10, breath: 0.6, sub: 42, pan: o.pan, mouth: [[360, 210, 2.6, 1], [920, 560, 3, 0.5], [2400, 1500, 3, 0.2]] });
    } },
    // Two beats of a heart. Played faster the closer it gets.
    heart: { label: 'Heartbeat', gap: 0.2, make(b, o) {
      const k = o.near === undefined ? 1 : o.near;
      [[0, 1], [0.17, 0.7]].forEach((h) => { b.tone({ type: 'sine', freq: 68, to: 38, time: 0.15, gain: 0.6 * k * h[1], at: h[0] }); b.noise({ filter: 'lowpass', cut: 160, time: 0.07, gain: 0.5 * k * h[1], at: h[0] }); });
    } },
    charge: { label: 'Charger runs', gap: 0.2, make(b, o) {
      for (let i = 0; i < 8; i++) b.tone({ type: 'sine', freq: 96, to: 40, time: 0.1, gain: 0.42, at: i * 0.075, pan: o.pan });
      b.noise({ filter: 'lowpass', cut: 700, cutTo: 250, time: 0.65, gain: 0.3, pan: o.pan });
      b.beast({ freq: [120, 190, 84], time: 0.65, gain: 0.46, attack: 0.03, rough: 33, depth: 0.5, drive: 11, breath: 0.5, pan: o.pan, mouth: [[700, 420, 2.4, 1], [1700, 950, 3, 0.5]] });
    } },
    // voice: which of the big ones. Each has its own throat.
    roar: { label: 'Roar', gap: 0.5, make(b, o) {
      const V = {
        gorilla: { freq: [80, 150, 62], rough: 24, drive: 9, sub: 48, mouth: [[520, 300, 2, 1], [1150, 700, 2.6, 0.55], [2600, 1700, 3, 0.2]] },
        yeti: { freq: [62, 118, 44], rough: 19, drive: 8, breath: 0.8, sub: 44, mouth: [[430, 240, 1.8, 1], [900, 520, 2.2, 0.6], [3200, 1900, 2, 0.22]] },
        robot: { freq: [55, 110, 41], rough: 62, depth: 0.5, drive: 14, hoarse: 0.25, breath: 0.12, sub: 41, mouth: [[640, 320, 7, 1], [1500, 760, 9, 0.8], [3100, 1600, 8, 0.4]] },
        gummy: { freq: [48, 96, 38], rough: 11, depth: 0.5, drive: 5, hoarse: 1.4, breath: 0.2, sub: 40, mouth: [[280, 520, 5, 1.2], [620, 1100, 6, 0.6]] },
        nutcracker: { freq: [98, 147, 73], rough: 43, depth: 0.5, drive: 13, hoarse: 0.5, breath: 0.2, sub: 46, mouth: [[780, 560, 8, 1], [1900, 1300, 9, 0.7], [3600, 2800, 8, 0.3]] },
        alienking: { freq: [140, 330, 70], rough: 37, depth: 0.5, drive: 10, hoarse: 1.2, breath: 0.4, sub: 39, mouth: [[900, 380, 6, 1], [2100, 820, 7, 0.8], [4200, 1500, 6, 0.4]] },
        trex: { freq: [95, 235, 46], rough: 29, drive: 12, breath: 0.6, sub: 38, mouth: [[780, 330, 1.7, 1], [1600, 700, 2.2, 0.65], [3400, 1700, 2.4, 0.35]] },
        dragon: { freq: [70, 175, 40], rough: 21, drive: 12, breath: 0.95, sub: 36, mouth: [[600, 260, 1.6, 1], [1350, 560, 2, 0.6], [4300, 2100, 1.6, 0.35]] },
        zombie: { freq: [66, 104, 47], rough: 14, depth: 0.4, drive: 9, hoarse: 2.6, breath: 0.7, sub: 42, mouth: [[460, 290, 3.4, 1.1], [980, 640, 4, 0.7], [2500, 1700, 3, 0.3]] }
      }, pick = V[o.voice] || V.trex, up = o.pitch || 1, long = (o.big ? 2.3 : 1.35) / Math.sqrt(up);
      // Mini-bosses use the same throats, higher and shorter.
      const v = Object.assign({}, pick, { freq: pick.freq.map((f) => f * up), sub: pick.sub * up, mouth: pick.mouth.map((m) => [m[0] * Math.sqrt(up), m[1] * Math.sqrt(up), m[2], m[3]]) });
      // A short breath in, then everything.
      b.noise({ filter: 'bandpass', cut: 380, cutTo: 1300, q: 1.6, time: 0.24, gain: 0.2, attack: 0.18, pan: o.pan });
      b.beast(Object.assign({ depth: 0.45, breath: 0.4 }, v, { at: 0.2, time: long, gain: 0.6, attack: 0.07, pan: o.pan }));
      b.beast(Object.assign({}, v, { freq: v.freq.map((f) => f * 0.51), at: 0.26, time: long * 1.15, gain: 0.42, attack: 0.12, rough: v.rough * 0.6, depth: 0.5, sub: 0, pan: o.pan }));
      b.noise({ filter: 'lowpass', cut: 240, cutTo: 60, time: long + 0.5, gain: 0.45, attack: 0.12, at: 0.22 }); // the ground joins in
    } },
    yelp: { label: 'A mini-boss is hit', gap: 0.12, make(b, o) {
      b.beast({ freq: [330, 460, 150], time: 0.45, gain: 0.5, attack: 0.02, rough: 44, depth: 0.5, drive: 10, breath: 0.5, pan: o.pan, mouth: [[1300, 620, 2.4, 1], [2600, 1400, 3, 0.5]] });
    } },
    clank: { label: 'Armour takes the hit', gap: 0.08, make(b, o) {
      [1180, 1730, 2650].forEach((f, i) => b.tone({ type: 'triangle', freq: f, to: f * 0.985, time: 0.16 - i * 0.03, gain: 0.2 - i * 0.05, pan: o.pan }));
      b.noise({ filter: 'bandpass', cut: 3200, q: 2, time: 0.04, gain: 0.3, pan: o.pan });
    } },
    chest: { label: 'Chest opens', gap: 0.2, make(b, o) {
      b.noise({ filter: 'bandpass', cut: 520, cutTo: 900, q: 6, time: 0.16, gain: 0.4, attack: 0.03, pan: o.pan });
      b.tone({ type: 'sine', freq: 120, to: 70, time: 0.14, gain: 0.4, at: 0.14, pan: o.pan });
      [0, 4, 7, 12, 16].forEach((n, i) => b.tone({ type: 'triangle', freq: 660 * Math.pow(2, n / 12), time: 0.3, gain: 0.16, at: 0.2 + i * 0.055, pan: o.pan }));
    } },
    powerUp: { label: 'Power-up', gap: 0.2, make(b, o) {
      b.tone({ type: 'square', freq: 330, to: 1320, glide: 0.28, time: 0.34, gain: 0.12, filter: 'lowpass', cut: 2400, pan: o.pan });
      [0, 7, 12].forEach((n, i) => b.tone({ type: 'triangle', freq: 880 * Math.pow(2, n / 12), time: 0.26, gain: 0.16, at: 0.26 + i * 0.07, pan: o.pan }));
    } },
    powerEnd: { label: 'Power-up runs out', gap: 0.2, make(b, o) {
      b.tone({ type: 'triangle', freq: 700, to: 260, glide: 0.3, time: 0.34, gain: 0.16, pan: o.pan });
    } },
    shield: { label: 'Shield takes a hit', gap: 0.1, make(b, o) {
      b.tone({ type: 'sine', freq: 1500, to: 520, glide: 0.2, time: 0.36, gain: 0.22, vibrato: [34, 60], pan: o.pan });
      b.noise({ filter: 'highpass', cut: 4200, time: 0.2, gain: 0.14, pan: o.pan });
    } },
    pause: { label: 'Pause', gap: 0.1, make(b) {
      [660, 495].forEach((f, i) => b.tone({ type: 'triangle', freq: f, time: 0.14, gain: 0.2, at: i * 0.1 }));
    } },
    resume: { label: 'Resume', gap: 0.1, make(b) {
      [495, 660].forEach((f, i) => b.tone({ type: 'triangle', freq: f, time: 0.14, gain: 0.2, at: i * 0.1 }));
    } },
    page: { label: 'Story page', gap: 0.1, make(b) {
      b.noise({ filter: 'bandpass', cut: 1800, cutTo: 3400, q: 1.2, time: 0.14, gain: 0.16, attack: 0.05 });
      b.tone({ type: 'sine', freq: 392, time: 0.5, gain: 0.12, attack: 0.05 });
    } },
    // Emotes. slot gives each player a slightly different voice.
    emoteLaugh: { label: 'Emote: laugh', gap: 0.3, make(b, o) {
      const key = 1 + (o.slot || 0) * 0.09;
      [0, 1, 2, 3].forEach((i) => b.tone({ type: 'triangle', freq: (620 - i * 45) * key, to: (760 - i * 45) * key, glide: 0.05, time: 0.1, gain: 0.36, at: i * 0.11, filter: 'bandpass', cut: 900, q: 1.1, pan: o.pan }));
    } },
    emoteAngry: { label: 'Emote: angry', gap: 0.3, make(b, o) {
      const key = 1 + (o.slot || 0) * 0.09;
      b.tone({ type: 'sawtooth', freq: 170 * key, to: 120 * key, time: 0.42, gain: 0.2, attack: 0.03, filter: 'lowpass', cut: 900, vibrato: [28, 16], pan: o.pan });
      b.noise({ filter: 'bandpass', cut: 2600, q: 1.5, time: 0.25, gain: 0.12, attack: 0.02, at: 0.1, pan: o.pan });
    } },
    emoteThanks: { label: 'Emote: thanks', gap: 0.3, make(b, o) {
      const key = 1 + (o.slot || 0) * 0.09;
      [[660, 0], [880, 0.12], [1100, 0.24]].forEach((n) => b.tone({ type: 'sine', freq: n[0] * key, time: 0.3, gain: 0.2, at: n[1], pan: o.pan }));
    } },
    emoteWhat: { label: 'Emote: question', gap: 0.3, make(b, o) {
      const key = 1 + (o.slot || 0) * 0.09;
      b.tone({ type: 'triangle', freq: 420 * key, to: 430 * key, time: 0.12, gain: 0.22, pan: o.pan });
      b.tone({ type: 'triangle', freq: 440 * key, to: 760 * key, glide: 0.2, time: 0.26, gain: 0.24, at: 0.15, pan: o.pan });
    } },
    emoteHelp: { label: 'Emote: help', gap: 0.3, make(b, o) {
      const key = 1 + (o.slot || 0) * 0.09;
      [0, 0.16, 0.32].forEach((at) => b.tone({ type: 'square', freq: 980 * key, time: 0.09, gain: 0.13, at: at, filter: 'lowpass', cut: 3000, pan: o.pan }));
    } },
    emoteCheer: { label: 'Emote: nice', gap: 0.3, make(b, o) {
      const key = 1 + (o.slot || 0) * 0.09;
      b.tone({ type: 'triangle', freq: 520 * key, to: 1040 * key, glide: 0.16, time: 0.22, gain: 0.22, pan: o.pan });
      b.tone({ type: 'sine', freq: 1300 * key, time: 0.2, gain: 0.16, at: 0.2, pan: o.pan });
    } },
    tread: { label: 'Heavy step', gap: 0.12, make(b, o) {
      const k = o.near === undefined ? 1 : o.near;
      b.tone({ type: 'sine', freq: 74, to: 28, time: 0.34, gain: 0.6 * k, pan: o.pan });
      b.noise({ filter: 'lowpass', cut: 420, cutTo: 90, time: 0.22, gain: 0.4 * k, pan: o.pan });
    } },
    agony: { label: 'A big one is hit', gap: 0.3, make(b, o) {
      b.beast({ freq: [210, 290, 80], time: 0.85, gain: 0.62, attack: 0.02, rough: 36, depth: 0.5, drive: 12, breath: 0.6, pan: o.pan, mouth: [[950, 420, 2, 1], [2100, 1000, 3, 0.6]] });
    } },
    gust: { label: 'Wind is about to rise', gap: 0.4, make(b, o) {
      const k = o.near === undefined ? 1 : o.near;
      b.noise({ filter: 'bandpass', cut: 420, cutTo: 1700, q: 7, time: 1, gain: 0.55 * k, attack: 0.85, pan: o.pan });
      b.noise({ filter: 'bandpass', cut: 640, cutTo: 2500, q: 11, time: 1, gain: 0.3 * k, attack: 0.9, pan: o.pan });
    } },
    laserTell: { label: 'Laser charges', gap: 0.1, make(b, o) {
      const k = o.near === undefined ? 1 : o.near;
      b.tone({ type: 'sawtooth', freq: 160, to: 1500, time: 0.66, gain: 0.11 * k, attack: 0.3, filter: 'lowpass', cut: 700, cutTo: 5200, pan: o.pan });
      b.tone({ type: 'square', freq: 1480, to: 1520, time: 0.12, gain: 0.07 * k, at: 0.5, filter: 'lowpass', cut: 4200, pan: o.pan });
    } },
    laserOn: { label: 'Laser fires', gap: 0.1, make(b, o) {
      const k = o.near === undefined ? 1 : o.near;
      b.tone({ type: 'sawtooth', freq: 2400, to: 110, glide: 0.12, time: 0.34, gain: 0.2 * k, filter: 'lowpass', cut: 6500, cutTo: 700, pan: o.pan });
      b.tone({ type: 'sine', freq: 130, to: 48, time: 0.3, gain: 0.4 * k, pan: o.pan });
      b.tone({ type: 'sawtooth', freq: 98, time: 1.3, gain: 0.07 * k, attack: 0.04, hold: 0.8, filter: 'bandpass', cut: 1100, q: 1.2, vibrato: [60, 9], pan: o.pan });
    } },
    zap: { label: 'Burnt by a laser', gap: 0.1, make(b, o) {
      for (let i = 0; i < 6; i++) b.noise({ filter: 'bandpass', cut: 2200 + Math.random() * 3800, q: 3, time: 0.06, gain: 0.5, at: i * 0.045, pan: o.pan });
      b.tone({ type: 'square', freq: 1900, to: 70, glide: 0.2, time: 0.42, gain: 0.2, filter: 'lowpass', cut: 5200, cutTo: 500, vibrato: [54, 400], pan: o.pan });
      b.tone({ type: 'sine', freq: 190, to: 42, time: 0.35, gain: 0.5, pan: o.pan });
    } },
    flame: { label: 'Breath attack', gap: 0.4, make(b, o) {
      b.noise({ filter: 'lowpass', cut: 900, cutTo: 2600, time: 1.3, gain: 0.34, attack: 0.08, hold: 0.7, pan: o.pan });
      b.noise({ filter: 'bandpass', cut: 300, q: 1, time: 1.2, gain: 0.26, attack: 0.1, hold: 0.6, pan: o.pan });
    } },
    pant: { label: 'Out of breath', gap: 0.5, make(b, o) {
      [0, 0.45, 0.9].forEach((at) => { b.noise({ filter: 'bandpass', cut: 500, cutTo: 900, q: 1.5, time: 0.18, gain: 0.26, attack: 0.06, at: at, pan: o.pan }); b.noise({ filter: 'bandpass', cut: 700, cutTo: 350, q: 1.5, time: 0.22, gain: 0.22, attack: 0.04, at: at + 0.2, pan: o.pan }); });
    } },
    tick: { label: 'Lesson done', gap: 0.05, make(b, o) { b.tone({ type: 'triangle', freq: midi(note(o) + 12), time: 0.22, gain: 0.2 }); } },
    view: { label: 'Camera turns', gap: 0.08, make(b) {
      b.noise({ filter: 'bandpass', cut: 900, cutTo: 2200, q: 1.5, time: 0.14, gain: 0.18, attack: 0.04 });
    } },
    checkpoint: { label: 'Checkpoint', gap: 0.5, make(b) {
      b.chord([76, 83], { type: 'triangle', time: 0.45, gain: 0.17 }, 0.1);
    } },
    reset: { label: 'Back to checkpoint', gap: 0.4, make(b) {
      b.tone({ type: 'triangle', freq: 620, to: 110, time: 0.6, gain: 0.2 });
      b.noise({ filter: 'bandpass', cut: 2600, cutTo: 300, q: 1, time: 0.6, gain: 0.1 });
    } },
    clear: { label: 'Stage clear', gap: 1, make(b) {
      const line = [[72, 0], [72, 0.14], [72, 0.28], [76, 0.42], [79, 0.63], [84, 0.84]];
      line.forEach((n) => {
        b.tone({ type: 'triangle', freq: midi(n[0]), time: 0.3, gain: 0.22, at: n[1] });
        b.tone({ type: 'square', freq: midi(n[0] - 12), time: 0.2, gain: 0.045, at: n[1], filter: 'lowpass', cut: 1600 });
      });
      b.chord([72, 76, 79, 84, 88], { type: 'triangle', time: 1.5, gain: 0.11, at: 1.06 }, 0.02);
      b.noise({ filter: 'highpass', cut: 6000, time: 1.1, gain: 0.04, at: 1.06, attack: 0.01 });
    } },
    move: { label: 'Menu move', gap: 0.03, make(b, o) { b.tone({ type: 'triangle', freq: midi(note(o)), time: 0.06, gain: 0.11 }); } },
    pick: { label: 'Menu pick', gap: 0.05, make(b, o) {
      b.tone({ type: 'triangle', freq: midi(note(o)), time: 0.12, gain: 0.18 });
      b.tone({ type: 'triangle', freq: midi(note(o) + 12), time: 0.3, gain: 0.16, at: 0.08 });
    } },
    deny: { label: 'Not possible', gap: 0.15, make(b) {
      [0, 0.09].forEach((at) => b.tone({ type: 'square', freq: 150, time: 0.07, gain: 0.07, at: at, filter: 'lowpass', cut: 900 }));
    } }
  };

  // ------------------------------------------------------------ 3. Skill sounds

  const SKILLS = {
    sync_pulse: (b) => [0, 0.22, 0.44].forEach((at) => b.tone({ type: 'sine', freq: 392, to: 784, time: 0.34, gain: 0.15, at: at })),
    first_aid: (b) => b.chord([72, 79, 84, 91], { type: 'sine', time: 0.7, gain: 0.12, attack: 0.02 }, 0.08),
    dash: (b) => {
      b.noise({ filter: 'bandpass', cut: 700, cutTo: 4600, q: 1.2, time: 0.3, gain: 0.26, attack: 0.02 });
      b.tone({ type: 'sawtooth', freq: 180, to: 620, time: 0.2, gain: 0.09, filter: 'lowpass', cut: 1800 });
    },
    elastic_lock: (b) => {
      b.tone({ type: 'square', freq: 98, to: 392, glide: 0.18, time: 0.5, gain: 0.08, filter: 'lowpass', cut: 1600 });
      b.chord([74, 81], { type: 'triangle', time: 0.5, gain: 0.12, at: 0.16 });
    },
    chalk_step: (b) => {
      [0, 0.07, 0.14].forEach((at) => b.noise({ filter: 'bandpass', cut: 3000, cutTo: 4200, q: 4, time: 0.06, gain: 0.2, at: at }));
      b.tone({ type: 'triangle', freq: 660, to: 880, time: 0.22, gain: 0.15, at: 0.18 });
    },
    mega_toss: (b) => {
      b.tone({ type: 'triangle', freq: 150, to: 980, time: 0.42, gain: 0.24 });
      b.noise({ filter: 'bandpass', cut: 400, cutTo: 3000, q: 1, time: 0.45, gain: 0.18, attack: 0.04 });
    },
    tempo_wave: (b) => [64, 67, 71, 74].forEach((n, i) =>
      b.tone({ type: 'sawtooth', freq: midi(n), to: midi(n - 3), glide: 0.8, time: 0.9, gain: 0.07, at: i * 0.05, filter: 'lowpass', cut: 2600, cutTo: 500 })),
    iron_anchor: (b) => {
      [196, 311, 523].forEach((f) => b.tone({ type: 'square', freq: f, time: 0.5, gain: 0.05, filter: 'bandpass', cut: f * 2, q: 1 }));
      b.tone({ type: 'sine', freq: 92, to: 60, time: 0.35, gain: 0.36 });
    },
    double_hop: (b) => [72, 84].forEach((n, i) => b.tone({ type: 'triangle', freq: midi(n), to: midi(n + 5), time: 0.13, gain: 0.2, at: i * 0.09 })),
    power_shove: (b) => {
      b.tone({ type: 'sine', freq: 160, to: 34, time: 0.45, gain: 0.45 });
      b.noise({ filter: 'lowpass', cut: 1800, cutTo: 120, time: 0.4, gain: 0.3 });
    },
    low_g: (b) => b.tone({ type: 'sine', freq: 520, to: 260, time: 0.9, gain: 0.2, vibrato: [7, 36] }),
    snack_drop: (b) => {
      b.tone({ type: 'sine', freq: 880, to: 440, time: 0.1, gain: 0.2 });
      b.chord([76, 79], { type: 'triangle', time: 0.22, gain: 0.14, at: 0.12 }, 0.09);
    },
    magnetic_grip: (b) => b.tone({ type: 'sawtooth', freq: 75, to: 150, time: 0.6, gain: 0.15, vibrato: [34, 18], filter: 'lowpass', cut: 900 }),
    flash_stun: (b) => {
      b.noise({ filter: 'highpass', cut: 3000, time: 0.05, gain: 0.3 });
      b.tone({ type: 'sine', freq: 3100, to: 4200, time: 0.6, gain: 0.05, at: 0.04, attack: 0.02 });
      b.noise({ filter: 'bandpass', cut: 5200, cutTo: 2200, q: 2, time: 0.4, gain: 0.1, at: 0.03 });
    }
  };

  // ------------------------------------------------------------- 4. TetherVoice

  // Stretched rope sticks and slips. Each slip is a small knock, and the knocks come
  // faster and higher the tighter it gets. Holding still makes it go quiet again, so
  // there is no constant tone.
  class TetherVoice {
    constructor(ctx, out, index, noise) {
      this.ctx = ctx;
      this.last = 0;
      const key = [1, 0.84, 1.19][index % 3];
      this.gain = ctx.createGain();
      this.gain.gain.value = 0;
      // Knocks: a falling ramp, sharpened, opens the gate for rubbing noise.
      this.slip = ctx.createOscillator();
      this.slip.type = 'sawtooth';
      this.slip.frequency.value = 9;
      const sharp = ctx.createWaveShaper(), curve = new Float32Array(257);
      for (let i = 0; i < 257; i++) curve[i] = Math.pow(i / 256, 9);
      sharp.curve = curve;
      const gate = ctx.createGain(), rub = ctx.createBufferSource();
      gate.gain.value = 0;
      rub.buffer = noise;
      rub.loop = true;
      this.slip.connect(sharp); sharp.connect(gate.gain);
      rub.connect(gate);
      // Uneven timing, or it would sound like an engine.
      const wander = ctx.createBufferSource(), slow = ctx.createBiquadFilter();
      this.loose = ctx.createGain();
      wander.buffer = noise; wander.loop = true; wander.playbackRate.value = 0.05;
      slow.type = 'lowpass'; slow.frequency.value = 7;
      this.loose.gain.value = 60;
      wander.connect(slow); slow.connect(this.loose); this.loose.connect(this.slip.frequency);
      this.body = [[410, 9, 1], [980, 11, 0.6], [1850, 8, 0.25]].map((k) => {
        const f = ctx.createBiquadFilter(), g = ctx.createGain();
        f.type = 'bandpass'; f.Q.value = k[1]; f.frequency.value = k[0] * key;
        g.gain.value = k[2] * 5;
        gate.connect(f); f.connect(g); g.connect(this.gain);
        return { f: f, base: k[0] * key };
      });
      this.gain.connect(out);
      [this.slip, rub, wander].forEach((n) => n.start());
    }

    // tension 0 to 1
    set(tension) {
      const t = this.ctx.currentTime, k = clamp((tension - 0.1) / 0.9, 0, 1), moved = Math.abs(tension - (this.was || 0));
      this.was = tension;
      const loud = k <= 0 ? 0 : (0.16 + 0.5 * k) * Math.min(1, 0.35 + moved * 14), g = this.gain.gain;
      g.cancelScheduledValues(t);
      g.setTargetAtTime(loud, t, 0.04);
      g.setTargetAtTime(k > 0.8 ? loud * 0.22 : 0, t + 0.14, 0.12);
      this.slip.frequency.setTargetAtTime(7 + k * 30, t, 0.06);
      this.body.forEach((b) => b.f.frequency.setTargetAtTime(b.base * (1 + k * 0.7), t, 0.06));
    }
  }

  class WindVoice {
    constructor(ctx, out, noise) {
      this.ctx = ctx;
      this.gain = ctx.createGain();
      this.gain.gain.value = 0;
      const air = ctx.createBufferSource();
      air.buffer = noise; air.loop = true;
      this.bands = [['lowpass', 320, 0.7, 1.1], ['bandpass', 620, 5, 1.1], ['bandpass', 1150, 9, 0.7]].map((k, i) => {
        const f = ctx.createBiquadFilter(), g = ctx.createGain(), sway = ctx.createOscillator(), by = ctx.createGain();
        f.type = k[0]; f.frequency.value = k[1]; f.Q.value = k[2];
        g.gain.value = k[3];
        sway.frequency.value = 0.37 + i * 0.23; by.gain.value = k[1] * 0.28;
        sway.connect(by); by.connect(f.frequency); sway.start();
        air.connect(f); f.connect(g); g.connect(this.gain);
        return { f: f, base: k[1] };
      });
      this.gain.connect(out);
      air.start();
    }

    // power 0 to 1
    set(power) {
      const t = this.ctx.currentTime;
      this.gain.gain.setTargetAtTime(power * 0.5, t, 0.12);
      this.bands.forEach((b) => b.f.frequency.setTargetAtTime(b.base * (0.7 + power * 0.8), t, 0.2));
    }
  }

  // ------------------------------------------------------------------- 5. Songs
  // Patterns are 16 steps per bar. Numbers are steps of the scale above the chord
  // root, "." is a rest, "-" lets the note ring on. Chords are scale steps.

  const MAJOR = [0, 2, 4, 5, 7, 9, 11], MINOR = [0, 2, 3, 5, 7, 8, 10], LYDIAN = [0, 2, 4, 6, 7, 9, 11];
  const bar = (s) => s.trim().split(/\s+/);

  const SONGS = {
    menu: {
      label: 'Student select', bpm: 92, root: 60, scale: LYDIAN, chords: [0, 3, 5, 4],
      pad: 0.05, bass: bar('0 - - . . . 0 . 4 - - . . . 2 .'),
      arp: bar('0 . 2 . 4 . 2 . 6 . 4 . 2 . 4 .'),
      lead: [bar('. . . . . . . . 4 - - . 6 - - .'), bar('7 - - - . . 6 . 4 - - - . . . .')],
      kick: '........ ........', snare: '........ ........', hat: '..x...x. ..x...x.'
    },
    courtyard: {
      label: 'Floating Campus', bpm: 126, root: 62, scale: MAJOR, chords: [0, 4, 5, 3, 0, 4, 3, 4],
      pad: 0.035, bass: bar('0 . 0 . . . 4 . 0 . 0 . 4 . 2 .'),
      arp: bar('0 2 4 2 7 4 2 4 0 2 4 2 7 4 2 4'),
      lead: [
        bar('4 - . 4 . 5 4 . 2 - - . . . 2 .'), bar('4 - . 4 . 5 7 . 6 - - . 4 . . .'),
        bar('2 - . 2 . 4 2 . 0 - - . . . 0 .'), bar('2 . 4 . 5 . 4 . 2 - - - . . . .')
      ],
      kick: 'x...x... x...x.x.', snare: '....x... ....x...', hat: 'x.x.x.x. x.x.x.xx'
    },
    magma: {
      label: 'Magma Caldera', bpm: 112, root: 52, scale: MINOR, chords: [0, 0, 5, 6, 0, 0, 3, 4],
      pad: 0.05, bass: bar('0 . 0 0 . 0 . 0 0 . 0 0 . 4 . 2'),
      arp: bar('0 . 4 . 2 . 4 . 7 . 4 . 2 . 4 .'),
      lead: [
        bar('7 - - - . . 6 . 4 - - - . . . .'), bar('. . . . 4 . 6 . 7 - . 8 - . 7 -'),
        bar('9 - - - . . 7 . 6 - - - . . . .'), bar('. . 4 . 6 . 4 . 2 - - - - - . .')
      ],
      kick: 'x..x..x. x..x..x.', snare: '....x... ....x..x', hat: '..x...x. ..x...x.', tom: '........ ..x.x.xx'
    },
    snow: {
      label: 'Snow Land', bpm: 104, root: 64, scale: MAJOR, chords: [0, 5, 3, 4, 0, 5, 1, 4],
      pad: 0.045, bass: bar('0 - - . 4 - . . 0 - - . 2 - . .'),
      arp: bar('7 . 9 . 11 . 9 . 7 . 4 . 7 . 4 .'),
      lead: [bar('4 - - 2 4 - 7 - 6 - - 4 5 - - .'), bar('4 - - 2 4 - 2 - 0 - - - . . . .'), bar('5 - - 4 5 - 7 - 8 - - 7 5 - - .'), bar('4 - 5 4 2 - 1 - 0 - - - . . . .')],
      kick: 'x....... x.......', snare: '........ ....x...', hat: 'x.xxx.x. x.xxx.x.'
    },
    forest: {
      label: 'Whisper Forest', bpm: 98, root: 57, scale: MINOR, chords: [0, 2, 3, 0, 5, 2, 6, 0],
      pad: 0.045, bass: bar('0 . . 4 . . 0 . . 4 . . 2 . . .'),
      arp: bar('0 . 2 4 . 2 7 . 4 . 2 4 . 2 . .'),
      lead: [bar('4 - 6 7 - 6 4 - 2 - . 4 - - . .'), bar('. . 7 - 9 - 8 7 6 - 4 - - . . .'), bar('4 - 2 4 - 6 7 - 9 - - 7 - - . .'), bar('6 - 4 - 2 - 1 - 0 - - - . . . .')],
      kick: 'x.....x. ..x.....', snare: '........ ....x...', hat: '...x..x. .x..x...', tom: '....x..x ....x.x.'
    },
    zombie: {
      label: 'Zombie Land', bpm: 88, root: 47, scale: [0, 1, 3, 5, 7, 8, 11], chords: [0, 0, 1, 0, 5, 4, 1, 0],
      pad: 0.07, bass: bar('0 - - - . . 0 . 1 - - - . . 0 .'),
      arp: bar('14 . . 11 . . 8 . 7 . . 8 . . . .'),
      lead: [bar('7 - - - 8 - 7 - - - . . 4 - - -'), bar('- - . . . . 11 - 8 - - - 7 - . .'), bar('7 - - - 8 - 7 - - - . . 11 - - -'), bar('13 - 11 - 8 - 7 - - - - - . . . .')],
      kick: 'x.x..... x.x.....', snare: '........ ....x...', hat: '....x... ....x...', tom: '......x. ....x.xx'
    },
    town: {
      label: 'Toy Town', bpm: 138, root: 60, scale: MAJOR, chords: [0, 0, 3, 3, 4, 3, 0, 4],
      pad: 0.028, bass: bar('0 . 2 . 4 . 5 . 6 . 5 . 4 . 2 .'),
      arp: bar('. . 4 2 . . 4 2 . . 4 2 . . 4 2'),
      lead: [bar('7 . 7 6 . 4 . 2 4 - - . . . 4 5'), bar('7 . 7 6 . 4 . 7 9 - - . . . . .'), bar('9 . 9 8 . 7 . 5 7 - - . 4 . 5 .'), bar('6 . 5 . 4 . 2 . 0 - - . . . . .')],
      kick: 'x...x... x...x...', snare: '....x... ....x..x', hat: 'x.xxx.xx x.xxx.xx'
    },
    candy: {
      label: 'Candy Land', bpm: 148, root: 65, scale: LYDIAN, chords: [0, 1, 0, 4, 5, 1, 4, 0],
      pad: 0.025, bass: bar('0 . . 4 . . 0 . 4 . 0 . 4 . 2 .'),
      arp: bar('4 7 . 4 9 . 4 7 . 4 9 . 7 . 4 .'),
      lead: [bar('4 . 5 . 7 - . 4 . 5 . 7 - - . .'), bar('9 . 8 . 7 - . 5 . 4 . 5 - - . .'), bar('4 . 5 . 7 - . 9 . 8 . 7 - - . .'), bar('5 . 4 . 2 . 4 . 0 - - - . . . .')],
      kick: 'x..x..x. x..x..x.', snare: '....x... ....x...', hat: '..x...x. ..x...x.'
    },
    gift: {
      label: 'Gift Land', bpm: 120, root: 62, scale: MAJOR, chords: [0, 4, 0, 4, 3, 0, 1, 4],
      pad: 0.035, bass: bar('0 . . . 4 . . . 0 . . . 4 . 2 .'),
      arp: bar('7 . 4 . 7 . 4 . 9 . 7 . 4 . 2 .'),
      lead: [bar('0 . 0 . 4 . 4 . 5 . 4 - 2 - . .'), bar('3 . 3 . 2 . 2 . 1 . 1 - 0 - . .'), bar('4 . 4 7 6 . 5 . 4 . 2 - 4 - . .'), bar('5 . 4 . 3 . 1 . 0 - - - . . . .')],
      kick: 'x...x... x...x...', snare: 'x.xxx.x. x.xxxxxx', hat: '....x... ....x...'
    },
    space: {
      label: 'Star Station', bpm: 110, root: 55, scale: MINOR, chords: [0, 5, 2, 6, 0, 5, 3, 4],
      pad: 0.07, bass: bar('0 - . 0 - . 0 . 0 - . 0 - . 4 .'),
      arp: bar('0 4 7 9 11 9 7 4 0 4 7 9 11 9 7 4'),
      lead: [bar('. . . . 7 - - - - - 6 - 4 - - -'), bar('- - - . . . 4 - 6 - 7 - 9 - - -'), bar('. . . . 11 - - - - - 9 - 7 - - -'), bar('6 - - - 4 - - - 2 - - - - - . .')],
      kick: 'x...x... x...x...', snare: '....x... ....x...', hat: '.xx..xx. .xx..xx.'
    },
    dino: {
      label: 'Dino Valley', bpm: 116, root: 50, scale: MINOR, chords: [0, 0, 6, 0, 3, 3, 6, 4],
      pad: 0.04, bass: bar('0 . 0 . . 4 . 0 . 0 . . 2 . 4 .'),
      arp: bar('7 . . 7 . . 4 . 7 . . 9 . . 7 .'),
      lead: [bar('0 - 2 - 4 - - . 4 . 2 . 4 - - .'), bar('7 - 6 - 4 - - . 2 . 4 . 2 - - .'), bar('0 - 2 - 4 - 6 - 7 - - - 9 - - .'), bar('7 - 4 - 2 - 4 - 0 - - - . . . .')],
      kick: 'x..x...x ..x.x...', snare: '........ ........', hat: 'x.x.x.x. x.x.x.x.', tom: 'x.xx..x. x.x.xxx.'
    },
    dream: {
      label: 'Dream Core', bpm: 132, root: 58, scale: LYDIAN, chords: [0, 4, 1, 5, 3, 0, 1, 4],
      pad: 0.055, bass: bar('0 . 0 . 4 . 0 . 0 . 4 . 6 . 4 .'),
      arp: bar('0 4 6 4 8 6 4 6 11 6 4 6 8 6 4 2'),
      lead: [bar('4 - - - 6 - 7 - 8 - - - 7 - 6 -'), bar('4 - - - 2 - 4 - 6 - - - - - . .'), bar('7 - - - 8 - 9 - 11 - - - 9 - 8 -'), bar('7 - 6 - 4 - 2 - 4 - - - - - . .')],
      kick: 'x...x... x...x.x.', snare: '....x... ....x..x', hat: 'x.x.x.xx x.x.x.xx', tom: '........ ......xx'
    },
    boss: {
      label: 'A big one', bpm: 152, root: 48, scale: MINOR, chords: [0, 0, 5, 5, 3, 3, 6, 4],
      pad: 0.05, bass: bar('0 0 . 0 0 . 0 . 0 0 . 0 2 . 4 .'),
      arp: bar('7 . 7 8 7 . 4 . 7 . 7 8 7 . 9 .'),
      lead: [bar('7 - - 7 - - 8 - 7 - - - 4 - - .'), bar('7 - - 7 - - 9 - 8 - - - 7 - - .'), bar('9 - - 9 - - 11 - 9 - - - 8 - 7 -'), bar('8 - 7 - 6 - 4 - 7 - - - - - . .')],
      kick: 'x.x...x. x.x...x.', snare: '....x... ....x.x.', hat: 'xxxxxxxx xxxxxxxx', tom: 'x....... ....xxxx'
    }
  };

  // ------------------------------------------------------------------- 6. Music

  class Music {
    constructor(synth) {
      this.synth = synth;
      this.name = '';
      this.song = null;
      this.step = 0;
      this.nextAt = 0;
      this.energy = 0.4;           // 0 calm, 1 full band
      this.worry = false;          // someone is knocked out
    }

    play(name) {
      if (name === this.name) return;
      this.name = name;
      this.song = SONGS[name] || null;
      this.step = 0;
      this.nextAt = 0;
    }

    // Books every note that starts within the next "ahead" seconds.
    schedule(ahead) {
      const s = this.synth, ctx = s.ctx;
      if (!this.song) return;
      const beat = 60 / this.song.bpm / 4;
      if (this.nextAt < ctx.currentTime) this.nextAt = ctx.currentTime + 0.06;
      while (this.nextAt < ctx.currentTime + ahead) {
        this.playStep(this.song, this.step, this.nextAt, beat);
        this.step++;
        this.nextAt += beat;
      }
    }

    pitch(song, chord, degree, octave) {
      const n = chord + degree, size = song.scale.length;
      return song.root + octave * 12 + song.scale[((n % size) + size) % size] + 12 * Math.floor(n / size);
    }

    // How long a note rings, counting the "-" marks after it.
    length(pattern, i) {
      let n = 1;
      while (i + n < pattern.length && pattern[i + n] === '-') n++;
      return n;
    }

    playStep(song, step, when, beat) {
      const b = this.synth.band, i = step % 16, barNo = Math.floor(step / 16);
      const chord = song.chords[barNo % song.chords.length];
      const hit = (p) => p && p.replace(/\s/g, '')[i] === 'x';
      const has = (x) => x !== '.' && x !== '-';
      const e = this.energy;

      if (i === 0) {
        [0, 2, 4].forEach((d, k) => b.tone({ type: 'sawtooth', freq: midi(this.pitch(song, chord, d, 0)), detune: k * 5 - 5,
          time: beat * 16, attack: beat * 3, hold: beat * 8, gain: song.pad * 0.8, filter: 'lowpass', cut: this.worry ? 420 : 900, when: when }));
      }
      if (has(song.bass[i])) {
        const f = midi(this.pitch(song, chord, Number(song.bass[i]), -2));
        b.tone({ type: 'triangle', freq: f, time: beat * (this.length(song.bass, i) + 0.6), gain: 0.2, when: when });
        b.tone({ type: 'square', freq: f, time: beat * 1.1, gain: 0.035, filter: 'lowpass', cut: 700, when: when });
      }
      if (e > 0.25 && has(song.arp[i])) {
        b.tone({ type: 'triangle', freq: midi(this.pitch(song, chord, Number(song.arp[i]), 1)), time: beat * 1.7, gain: 0.045,
          pan: i % 4 < 2 ? -0.35 : 0.35, when: when });
      }
      // The tune rests every other eight bars, so it does not wear out.
      const tune = song.lead[barNo % song.lead.length];
      if (e > 0.45 && !this.worry && Math.floor(barNo / 8) % 2 === 0 && has(tune[i])) {
        const f = midi(this.pitch(song, song.lead.length > 2 ? 0 : chord, Number(tune[i]), 1)), n = this.length(tune, i);
        b.tone({ type: 'square', freq: f, time: beat * (n + 0.4), hold: beat * (n - 1) * 0.7, gain: 0.045, filter: 'lowpass', cut: 2300,
          vibrato: n > 2 ? [5.5, f * 0.008] : null, when: when });
        b.tone({ type: 'sine', freq: f, time: beat * (n + 1.2), gain: 0.05, when: when });
      }
      if (this.worry) {            // heartbeat instead of drums
        if (i === 0 || i === 3) b.tone({ type: 'sine', freq: 74, to: 44, time: 0.2, gain: i ? 0.2 : 0.3, when: when });
        return;
      }
      if (hit(song.kick)) b.tone({ type: 'sine', freq: 130, to: 42, time: 0.17, gain: 0.3, when: when });
      if (e > 0.3 && hit(song.snare)) {
        b.noise({ filter: 'bandpass', cut: 1900, q: 0.8, time: 0.13, gain: 0.12, when: when });
        b.tone({ type: 'triangle', freq: 190, to: 120, time: 0.08, gain: 0.09, when: when });
      }
      if (e > 0.6 && hit(song.tom) && barNo % 2) b.tone({ type: 'sine', freq: 170 - i * 5, to: 70, time: 0.2, gain: 0.22, when: when });
      if (e > 0.35 && hit(song.hat)) b.noise({ filter: 'highpass', cut: 7500, time: 0.035, gain: 0.035, when: when });
    }
  }

  // -------------------------------------------------------------- 7. AudioSynth

  class AudioSynth {
    // ctx is only passed in by tests, which render offline.
    constructor(ctx) {
      this.levels = { music: 0.6, effects: 0.8 };
      this.muted = false;
      this.quiet = false;          // fast-forward: effects off
      this.lastPlayed = {};
      this.voices = [];
      this.music = new Music(this);
      this.ctx = null;
      // AirConsole wants sound settings back at their defaults after a reload.
      this.keep = !(window.parent !== window && typeof AirConsole !== 'undefined');
      try {
        const saved = this.keep ? JSON.parse(localStorage.getItem('th-sound') || '{}') : {};
        ['music', 'effects'].forEach((k) => { if (typeof saved[k] === 'number') this.levels[k] = clamp(saved[k], 0, 1); });
        this.muted = saved.muted === true;
      } catch (err) { /* storage blocked */ }
      if (ctx) this.setUp(ctx);
    }

    setUp(ctx) {
      this.ctx = ctx;
      // Soft limiter: many sounds at once get squeezed instead of distorting.
      this.master = ctx.createDynamicsCompressor();
      this.master.threshold.value = -14;
      this.master.ratio.value = 8;
      this.master.attack.value = 0.004;
      this.master.release.value = 0.18;
      this.trim = ctx.createGain();
      this.trim.gain.value = 0.82;
      this.master.connect(this.trim);
      this.trim.connect(ctx.destination);
      this.musicBus = ctx.createGain();
      this.duckGain = ctx.createGain();
      this.musicBus.connect(this.duckGain);
      this.duckGain.connect(this.master);
      this.effectBus = ctx.createGain();
      this.effectBus.connect(this.master);
      // A short echo gives effects some air.
      const echo = ctx.createDelay(0.5), back = ctx.createGain(), wet = ctx.createGain();
      echo.delayTime.value = 0.17; back.gain.value = 0.28; wet.gain.value = 0.16;
      this.effectBus.connect(echo); echo.connect(back); back.connect(echo); echo.connect(wet); wet.connect(this.master);
      this.bench = new Bench(ctx, this.effectBus);
      this.band = new Bench(ctx, this.musicBus);
      this.applyLevels();
    }

    // Browsers only allow sound after a click, key or touch, so this runs on input.
    wake() {
      if (!this.ctx) {
        const Context = window.AudioContext || window.webkitAudioContext;
        if (!Context) return;
        this.setUp(new Context());
        setInterval(() => { if (this.running) this.music.schedule(0.25); }, 60);
        document.addEventListener('visibilitychange', () => {
          if (document.hidden) this.ctx.suspend(); else this.ctx.resume();
        });
      }
      if (this.ctx.state === 'suspended' && !document.hidden) this.ctx.resume().catch(() => {});
    }

    get running() { return this.ctx !== null && this.ctx.state === 'running'; }

    applyLevels() {
      if (!this.ctx) return;
      const t = this.ctx.currentTime;
      this.musicBus.gain.setTargetAtTime(this.muted ? 0 : this.levels.music, t, 0.03);
      // Effects are short, so they need a head start over the music to be heard.
      this.effectBus.gain.setTargetAtTime(this.muted ? 0 : this.levels.effects * 1.5, t, 0.03);
    }

    setLevel(name, value) { this.levels[name] = clamp(value, 0, 1); this.applyLevels(); this.save(); }
    setMuted(on) { this.muted = on; this.applyLevels(); this.save(); }
    save() {
      if (!this.keep) return;
      try {
        localStorage.setItem('th-sound', JSON.stringify({ music: this.levels.music, effects: this.levels.effects, muted: this.muted }));
      } catch (err) { /* storage blocked */ }
    }

    play(name, options) {
      const e = EFFECTS[name];
      if (!e || !this.ctx || this.muted || this.quiet || this.ctx.state === 'suspended') return;
      const t = this.ctx.currentTime;
      if (t - (this.lastPlayed[name] === undefined ? -9 : this.lastPlayed[name]) < e.gap) return;
      this.lastPlayed[name] = t;
      e.make(this.bench, options || {});
    }

    // Wind strength, 0 to 1.
    wind(power) {
      if (!this.ctx) return;
      const k = this.quiet ? 0 : Math.round(power * 20) / 20;
      if (!this.windVoice) {
        if (k <= 0) return;
        this.windVoice = new WindVoice(this.ctx, this.effectBus, this.bench.noiseBuffer);
      }
      if (this.windVoice.last === k) return;
      this.windVoice.last = k;
      this.windVoice.set(k);
    }

    // The music steps back for a moment, so a roar fills the room.
    duck(seconds) {
      if (!this.ctx || this.muted || this.quiet) return;
      const g = this.duckGain.gain, t = this.ctx.currentTime;
      g.cancelScheduledValues(t);
      g.setTargetAtTime(0.28, t, 0.05);
      g.setTargetAtTime(1, t + seconds, 0.35);
    }

    // While the game is paused the music stays in the background.
    // Quieter behind the pause menu. silent: nothing at all, for AirConsole's own pauses.
    hush(on, silent) {
      this.silent = Boolean(on && silent);
      if (!this.ctx) return;
      const g = this.duckGain.gain, t = this.ctx.currentTime;
      g.cancelScheduledValues(t);
      g.setTargetAtTime(on ? (silent ? 0 : 0.3) : 1, t, silent ? 0.03 : 0.15);
    }

    skill(id) {
      if (SKILLS[id] && this.ctx && !this.muted && !this.quiet && this.ctx.state !== 'suspended') SKILLS[id](this.bench);
    }

    // tensions: one number per tether.
    tethers(tensions) {
      if (!this.ctx) return;
      for (let i = 0; i < 3; i++) {
        const k = this.quiet ? 0 : tensions[i] || 0;
        if (!this.voices[i]) {
          if (k <= 0) continue;
          this.voices[i] = new TetherVoice(this.ctx, this.effectBus, i, this.bench.noiseBuffer);
        }
        if (this.voices[i].last === k) continue;
        this.voices[i].last = k;
        this.voices[i].set(k);
      }
    }
  }

  TH.AudioSynth = AudioSynth;
  TH.sounds = { EFFECTS: EFFECTS, SKILLS: SKILLS, SONGS: SONGS };
  TH.audio = new AudioSynth();
  ['pointerdown', 'keydown', 'touchend'].forEach((e) => window.addEventListener(e, () => TH.audio.wake()));
})();
