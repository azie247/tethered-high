/*
 * Tethered High - pad puzzles
 *
 *   memory     four pads light up in an order. Step on them in the same order. A wrong
 *              step starts it again and shows the order once more.
 *   together   every student who can stand takes a pad of their own, at the same time
 *
 * Solving one switches on the signal with its id, which opens the gate.
 * Sorting boxes, batteries, ladders and scissors need no code here: they are items
 * with a plate (physics3d.js).
 */
(function () {
  'use strict';

  const TH = window.TetheredHigh;
  const SHOW = { lead: 0.7, on: 0.5, off: 0.2, rest: 2.4 };
  const HOLD = 0.8;                // seconds everybody has to stand still together

  class Puzzles {
    constructor(game, defs) {
      this.game = game;
      this.list = defs.map((d) => ({ def: d, done: 0, clock: 0, held: 0, lit: [0, 0, 0, 0], under: [null, null, null, null], wrong: 0, awake: false }));
    }

    find(id) { return this.list.find((p) => p.def.id === id); }

    // Student on pad n, or null.
    on(p, n) {
      const at = p.def.pads[n];
      const a = this.game.actors.find((k) => k.body.grounded && !k.body.ko && Math.hypot(k.body.x - at[0], k.body.z - at[2]) < p.def.radius && Math.abs(k.body.y - at[1]) < 0.4);
      return a || null;
    }

    update(dt) {
      this.list.forEach((p) => {
        if (this.game.world.signals[p.def.id]) return;
        const here = this.game.actors.some((a) => a.body.floor === p.def.floor);
        if (!here) { p.awake = false; return; }
        if (!p.awake) { p.awake = true; p.clock = 0; }
        p.lit = p.lit.map((v) => Math.max(0, v - dt * 2.2));
        p.wrong = Math.max(0, p.wrong - dt);
        this[p.def.kind](p, dt);
      });
    }

    // Which pad the demonstration lights up now, or -1.
    showing(p) {
      const t = p.clock - SHOW.lead, one = SHOW.on + SHOW.off, n = p.def.order.length;
      if (t < 0 || t > n * one || t % one > SHOW.on) return -1;
      return p.def.order[Math.floor(t / one)];
    }

    memory(p, dt) {
      const order = p.def.order, whole = SHOW.lead + order.length * (SHOW.on + SHOW.off) + SHOW.rest;
      p.clock += dt;
      if (p.clock > whole && p.done === 0) p.clock = 0;
      if (p.done === 0) {
        const n = this.showing(p);
        if (n >= 0 && n !== p.shown) this.game.sound('note', null, { slot: n });
        p.shown = n;
        if (n >= 0) p.lit[n] = 1;
      }
      for (let n = 0; n < 4; n++) {
        const who = this.on(p, n), before = p.under[n];
        p.under[n] = who;
        if (!who || before) continue;
        if (n === order[p.done]) {
          p.done++;
          p.lit[n] = 1.6;
          this.game.sound('note', null, { slot: n });
          if (p.done === order.length) this.solve(p);
        } else if (p.done > 0 || n !== order[0]) {
          if (p.done > 0 && n === order[p.done - 1]) continue; // still the same pad
          p.done = 0;
          p.clock = 0;
          p.wrong = 0.6;
          this.game.sound('deny');
        }
      }
    }

    // How many pads are needed: one for each student on their feet, at most four.
    need() { return Math.min(4, this.game.actors.filter((a) => !a.body.ko).length); }

    together(p, dt) {
      let taken = 0;
      for (let n = 0; n < 4; n++) { p.under[n] = this.on(p, n); if (p.under[n]) { taken++; p.lit[n] = 1; } }
      const ready = taken > 0 && taken >= this.need();
      p.held = ready ? p.held + dt : 0;
      if (p.held > HOLD) this.solve(p);
    }

    solve(p) {
      this.game.world.signals[p.def.id] = true;
      this.game.sound('solved');
      p.def.pads.forEach((at) => this.game.particles.burst(at[0], at[1] + 0.3, at[2], 10, [TH.paints.GOLD, TH.paints.PAGE], 3, 0.16, 4));
    }
  }

  TH.Puzzles = Puzzles;
})();
