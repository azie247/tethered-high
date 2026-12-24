/*
 * Tethered High - stage builder
 *
 * Turns a short list of rooms into full stage data: floors, hazards, checkpoints,
 * hints, and the route for the AI. Layouts are random. TH.makeStage() builds a stage
 * from a seed number and tries again when the path would run into itself.
 *
 * The path can turn. "turn" is the heading in quarter turns: 0 = -Z, 1 = -X, 2 = +Z,
 * 3 = +X. Route steps are written in the heading's own coordinates, where forward is
 * always -z, so the AI plays every direction the same way.
 *
 * Inside a floor, "f" is metres from the near edge and "a" metres to the right.
 *
 * Measured limits (physics3d.js):
 *   gap()    a plain jump reaches 5 m on the level, 4 m with an item in hand
 *   wall()   3.95 m needs a Sync Jump plus a ledge grab
 *   sling()  7.3 m needs the slingshot
 *   boost()  5.9 m needs the run-up on a speed lane
 *   bridge() 6.6 m needs the ladder
 *   spring() 3.6 m up needs the jump pad
 */
(function () {
  'use strict';

  const TH = window.TetheredHigh = window.TetheredHigh || {};
  const WALL = 3.95, SLING = 7.3, BRIDGE = 6.6, SPRING = 3.6, RUN_UP = 6;
  // Mini-bosses by place in their world: which small creature, and which role.
  const MINI_SKINS = ['bot', 'chaser', 'hopper', 'charger', 'flyer'];
  const MINI_ROLES = ['damage', 'slayer', 'support', 'tank', 'slayer'];
  const MINI_HINTS = {
    damage: 'A mini-boss. It hits hard. Dodge the red shapes, then {PUNCH} while it is out of breath.',
    slayer: 'A mini-boss, and a fast one. Short warnings, short rests. Stay on your toes.',
    support: 'A mini-boss that calls helpers. Knock them away first: it heals for each one left standing.',
    tank: 'A mini-boss in armour. Punches barely count until it is out of breath. Throw things at it.'
  };

  const PUZZLE_HINTS = {
    memory: 'Watch the pads light up, then step on them in the same order.',
    memoryBack: 'Watch the pads light up, then step on them in the opposite order: last one first.',
    memoryQuiet: 'The pads barely glow here. Listen to the notes, then step on them in the same order.',
    together: 'Everyone on a pad of their own, all at the same time.',
    lanterns: 'Each pad switches itself and the two pads beside it. Light all four.',
    catch: 'Catch the lit pad before it moves on. A miss costs one catch.',
    offbeat: 'Three pads blink together and one blinks out of time. Step on that one, once for each round.'
  };

  // World position to the coordinates of a heading, and back.
  const toLocal = (x, z, turn) => {
    const c = [1, 0, -1, 0][turn & 3], s = [0, 1, 0, -1][turn & 3];
    return [c * x - s * z, s * x + c * z];
  };
  const toWorld = (x, z, turn) => {
    const c = [1, 0, -1, 0][turn & 3], s = [0, 1, 0, -1][turn & 3];
    return [c * x + s * z, -s * x + c * z];
  };
  TH.turns = { toLocal: toLocal, toWorld: toWorld };

  class StageBuilder {
    // o: { name, theme, par, hard, saveEvery, lava }. hard runs from 0 (stage 1) to 1
    // and sets speeds, timers and gap sizes, so difficulty climbs evenly.
    constructor(o, seed, stretch) {
      this.level = {
        name: o.name, theme: o.theme, music: o.theme.music, par: o.par, hard: o.hard, seed: seed,
        lava: o.lava || null, solids: [], hazards: [], decor: [], plates: [], zones: [], puzzles: [], lessons: [], floors: [], chests: [], goal: null
      };
      this.hard = o.hard;
      this.number = o.number || 0; // stage number from 0. Decides who the mini-boss is
      this.superStage = Boolean(o.superStage);
      this.saveEvery = o.saveEvery || 1;
      this.sinceSave = 99;
      this.state = (seed * 48271) % 2147483647 || 1;
      this.heading = 0;
      this.top = 0;
      this.cx = 0; this.cz = 5;    // middle of the edge the path leaves from
      this.cur = null;
      this.link = null;
      this.space = 0;              // metres between the last floor and the next one
      this.ids = 0;
      this.rects = [];
      this.walked = 0;             // metres of floor and gap along the path so far
      this.roomCalls = 0;          // rooms() calls so far
      this.stretch = stretch || null; // { want, calls }: extra metres to add, see TH.makeStage
      this.extra = 0;              // extra metres added so far
    }

    // ---- chance ----

    rnd() { this.state = (this.state * 16807) % 2147483647; return this.state / 2147483647; }
    between(lo, hi) { return lo + (hi - lo) * this.rnd(); }
    whole(lo, hi) { return lo + Math.floor(this.rnd() * (hi - lo + 1)); }
    side() { return this.rnd() < 0.5 ? -1 : 1; }
    // Plays the given rooms in random order.
    shuffle(rooms) {
      const list = rooms.slice();
      while (list.length) list.splice(Math.floor(this.rnd() * list.length), 1)[0](this);
      return this;
    }
    // Extra rooms from a shared list, so no two runs are alike. How many depends on the
    // difficulty. Starts after any floor and ends on a calm one.
    rooms(share) {
      const n = Math.round((1.5 + this.hard * 2) * (share || 1));
      // Stages that end with a super boss meet their mini-boss on the way.
      if (this.superStage && !this.level.mini) this.gap().mini().gap().floor(8);
      for (let i = 0; i < n; i++) {
        this.deal();
        if (i + 1 < n && this.rnd() < 0.7) this.turn();
      }
      this.roomCalls++;
      // Longer stages: each rooms() call adds its share of the extra length.
      if (this.stretch && this.stretch.calls) this.lengthen(this.stretch.want * this.roomCalls / this.stretch.calls);
      return this;
    }

    // One room from the shared list.
    deal() {
      if (!this.deck || !this.deck.length) this.deck = TH.rooms.filter((r) => r.from <= this.hard);
      this.deck.splice(Math.floor(this.rnd() * this.deck.length), 1)[0].build(this);
    }

    // Extra rooms until "goal" extra metres have been added.
    lengthen(goal) {
      while (this.extra < goal - 4) {
        if (this.rnd() < 0.7) this.turn();
        const before = this.walked;
        this.deal();
        this.extra += this.walked - before;
      }
    }

    // A mixed bunch of enemies between f0 and f1.
    crowd(f0, f1) {
      const n = 1 + Math.round(this.hard * 1.6 + this.rnd() * 0.6), kinds = ['bot', 'chaser', 'hopper', 'turret', 'flyer', 'charger'];
      for (let i = 0; i < n; i++) this[kinds[Math.floor(this.rnd() * kinds.length)]](n > 1 ? f0 + (f1 - f0) * i / (n - 1) : (f0 + f1) / 2);
      return this;
    }

    // Plays one of them.
    one(rooms) { rooms[Math.floor(this.rnd() * rooms.length)](this); return this; }

    // ---- placing ----

    // Point "a" to the right and "f" ahead of the cursor.
    spot(a, f) {
      const l = toLocal(this.cx, this.cz, this.heading);
      return toWorld(l[0] + a, l[1] - f, this.heading);
    }

    solid(look, a, top, f, w, h, d, extra) {
      const p = this.spot(a, f);
      const def = Object.assign({ look: look, at: [p[0], top - h / 2, p[1]], size: [w, h, d], yaw: this.heading * Math.PI / 2 }, extra);
      this.level.solids.push(def);
      return def;
    }

    claim(a, f, w, d, top) {
      const p = this.spot(a, f), odd = this.heading & 1;
      this.rects.push({ x: p[0], z: p[1], w: odd ? d : w, d: odd ? w : d, top: top, n: this.level.floors.length });
    }

    // True when the path crosses itself.
    get tangled() { return Boolean(this.knot()); }

    knot() {
      const r = this.rects;
      for (let i = 0; i < r.length; i++) {
        for (let j = i + 1; j < r.length; j++) {
          const beside = r[j].branch === r[i].n || r[i].branch === r[j].n || (r[i].branch === undefined && r[j].branch === undefined && r[j].n - r[i].n < 2);
          if (beside || Math.abs(r[i].top - r[j].top) > 14) continue;
          const room = Math.abs(r[j].n - r[i].n) <= 2 ? 0.9 : 2.2; // around a corner floors may sit closer
          if (Math.abs(r[i].x - r[j].x) < (r[i].w + r[j].w) / 2 + room && Math.abs(r[i].z - r[j].z) < (r[i].d + r[j].d) / 2 + room) return [r[i], r[j]];
        }
      }
      return null;
    }

    // ---- floors ----

    // o: { w: width, up: step up or down, hint, view: camera pitch, save: true/false to force }
    floor(length, o) {
      const k = o || {}, L = this.level, w = k.w || 8.5;
      if (k.up) this.top += k.up;
      const index = L.floors.length, deep = this.link && this.link.do === 'wall' ? WALL + 1.6 : 1.6;
      const f = this.space + length / 2;
      this.solid('island', 0, this.top, f, w, deep, length, k.ice ? { floor: index, grip: 0.4 } : { floor: index });
      this.claim(0, f, w, length, this.top);
      const mid = this.spot(0, f);
      const next = this.enter({ x: mid[0], z: mid[1], w: w, length: length, kind: 'floor' }, k);
      const far = this.spot(0, this.space + length);
      this.cx = far[0]; this.cz = far[1];
      this.space = 0;
      if (!k.bare) this.decorate(next);
      return this;
    }

    // Registers a floor and writes the steps that lead to it.
    enter(next, k) {
      const L = this.level;
      next.index = L.floors.length;
      next.turn = this.heading;
      next.top = this.top;
      next.steps = [];
      next.hint = k.hint || '';
      next.soloHint = k.soloHint || '';   // shown instead while an AI partner plays along
      next.manualHint = k.manualHint || ''; // shown instead while the camera is turned by hand
      next.view = k.view || 0;
      const near = toLocal(this.spot(0, this.space)[0], this.spot(0, this.space)[1], this.heading);
      next.nearX = near[0]; next.near = near[1];
      next.save = k.save !== undefined ? k.save : next.kind === 'floor' && next.length >= 6 && this.sinceSave >= this.saveEvery;
      this.sinceSave = next.save ? 1 : this.sinceSave + 1;
      const inset = next.index === 0 ? 3 : 1.5, at = this.spot(0, this.space + inset);
      next.start = [at[0], this.top, at[1]];
      if (this.cur) this.connect(next);
      L.floors.push(next);
      this.walked += (next.length || 0) + this.space;
      this.cur = next;
      return next;
    }

    connect(next) {
      const from = this.cur, l = this.link || { do: 'jump' }, t = this.heading;
      this.link = null;
      const exit = toLocal(this.cx, this.cz, t), edge = exit[1], x = exit[0];
      const width = this.exitWidth(from);
      if (from.gate) { // barrier across the way out
        this.solid('gate', 0, from.top + 3.1, -0.5, width, 3.1, 0.35,
          { noLedge: true, shift: { by: [0, -3.3, 0], when: from.gate, time: 0.9 } });
      }
      if (from.barrier) this.solid('barrier', 0, from.top + 3, -0.7, width, 3, 0.4, { noLedge: true, hide: from.barrier });
      const turned = from.turn !== t;
      const back = l.run || 0;     // room to leave free before the edge
      if (from.kind === 'floor' && l.do !== 'sling' && (turned || from.length > 6)) {
        from.steps.push({ do: 'walk', turn: t, end: edge + 2.9 + back, to: [x, edge + 2.3 + back], lane: Math.min(1, (width - 1.6) / 3.2) });
      }
      const depth = next.length, to = [next.nearX, next.near - Math.min(1.6, depth / 2)];
      const narrow = Math.max(0, Math.min(0.9, (Math.min(width, next.laneWidth || next.w) - 1.5) / 3));
      const base = { turn: t, edge: edge, x: x, to: to, end: next.near - 0.05, rise: next.top };
      if (l.do === 'jump') {
        from.steps.push(Object.assign(base, { do: 'jump', lane: narrow, free: from.kind !== 'floor' && from.kind !== 'maze', near: from.length < 4 ? from.length / 2 : 1.7 + back * 0.9, run: back }));
      }
      if (l.do === 'bridge') from.steps.push(Object.assign(base, { do: 'bridge' }));
      if (l.do === 'spring') from.steps.push(Object.assign(base, { do: 'spring', pad: [x, edge + 1.5] }));
      if (l.do === 'wall') {
        from.steps.push({ do: 'wall', turn: t, at: next.near, end: next.near, rise: next.top, x: x });
        this.stairs(from, width);
      }
      if (l.do === 'sling') {
        const start = from.steps.length ? from.steps[from.steps.length - 1].end : from.near;
        from.steps.push({ do: 'sling', turn: t, edge: edge, x: x, end: next.near, rise: next.top, back: Math.min(start - 1, edge + 10.5) });
      }
      if (l.do === 'ride') from.steps.push(Object.assign(base, { do: 'ride', on: l.on }));
      if (l.do === 'spin') from.steps.push(Object.assign(base, { do: 'spin', on: l.on, hub: [this.spinning.x, this.spinning.z] }));
    }

    // Two steps against a high wall, to one side, so a single student can climb it too.
    // Each one is a plain jump high: 1.3 m, 1.3 m, then 1.35 m onto the next floor.
    stairs(from, width) {
      if (width < 5 || from.kind !== 'floor') return;
      const side = this.rnd() < 0.5 ? -1 : 1, a = side * (width / 2 - 1.05), rise = WALL / 3, L = this.level;
      // Room for them: loose things there go, anything fixed means no stairs here.
      const l = toLocal(this.cx, this.cz, this.heading);
      const inside = (x, z, pad) => {
        const q = toLocal(x, z, this.heading), across = q[0] - l[0], f = l[1] - q[1];
        return Math.abs(across - a) < 1.0 + pad && f > -3.3 - pad && f < 0.1 + pad;
      };
      const blocked = L.solids.some((d) => !d.item && !d.crate && d.floor === undefined && d.look !== 'gate' && d.at[1] - d.size[1] / 2 < from.top + 0.3 &&
        d.at[1] + d.size[1] / 2 > from.top + 0.05 && inside(d.at[0], d.at[2], Math.max(d.size[0], d.size[2]) / 2));
      if (blocked) return;
      // A closed gate across this spot: the steps wait inside the floor until it opens.
      const across = (d) => {
        const c = Math.cos(d.yaw || 0), sn = Math.sin(d.yaw || 0), n = 24;
        for (let k = 0; k <= n; k++) {
          const u = (k / n - 0.5) * d.size[0];
          if (inside(d.at[0] + c * u, d.at[2] - sn * u, 0.3)) return true;
        }
        return false;
      };
      const gate = L.solids.find((d) => d.look === 'gate' && d.shift && Math.abs(d.at[1] - d.size[1] / 2 - from.top) < 0.4 && across(d));
      const opens = from.gate || (gate && gate.shift.when);
      L.solids = L.solids.filter((d) => !((d.item || d.crate) && Math.abs(d.at[1] - from.top) < 2 && inside(d.at[0], d.at[2], 0.7)));
      L.decor = L.decor.filter((d) => !(Math.abs(d.at[1] - from.top) < 0.5 && inside(d.at[0], d.at[2], 0.6)));
      L.chests = L.chests.filter((d) => !(d.floor === from.index && inside(d.at[0], d.at[2], 0.9)));
      // Behind a gate the steps stay inside the floor until the gate opens, so nobody can
      // jump over the gate from them.
      [[2, 0.85], [1, 2.45]].forEach(([n, back]) => {
        const h = rise * n, extra = { floor: from.index, step: true };
        if (opens) extra.shift = { by: [0, h, 0], when: opens, time: 0.9 };
        this.solid('island', a, from.top + (opens ? 0 : h), -back, 1.9, h, 1.6, extra);
      });
      from.stairs = { a: a, side: side };
    }

    // How wide the current floor is across the way out.
    exitWidth(from) { return (from.turn ^ this.heading) & 1 ? from.length : from.w; }

    // Leaves the current floor by another side. d: 1 left, -1 right, 0 or empty: random.
    turn(d) {
      const c = this.cur;
      if (!c || c.kind !== 'floor') throw new Error('turn() needs a plain floor before it');
      let way = d || this.side();
      // Mostly avoid heading back to the start. It may still happen now and then.
      if (!d && ((this.heading + way) & 3) === 2 && this.rnd() < 0.75) way = -way;
      const before = this.heading;
      this.heading = (this.heading + way + 4) & 3;
      const half = (before ^ this.heading) & 1 ? c.w / 2 : c.length / 2;
      const l = toLocal(c.x, c.z, this.heading), p = toWorld(l[0], l[1] - half, this.heading);
      this.cx = p[0]; this.cz = p[1];
      return this;
    }

    // ---- ways across ----

    // Without a distance, the gap grows with the difficulty of the stage.
    gap(distance) { this.space = distance || 2.1 + this.hard * 0.9 + this.between(-0.1, 0.3); this.link = { do: 'jump' }; return this; }
    wall() { this.top += WALL; this.link = { do: 'wall' }; return this; }
    sling() { this.space = SLING; this.link = { do: 'sling' }; return this; }

    ferry(distance, seconds) {
      const id = 'move' + (++this.ids), far = distance || 4.5 + this.hard * 1.5;
      const f = toWorld(0, -far, this.heading);
      this.solid('lift', 0, this.top, 2.1, 3.6, 0.5, 3.2, { id: id, move: { by: [f[0], 0, f[1]], time: seconds || 7 } });
      this.claim(0, 2.1 + far / 2, 3.6, 3.2 + far, this.top);
      this.space = 2.1 + 1.6 + far + 1;
      this.link = { do: 'ride', on: id };
      return this;
    }

    lift(height, seconds) {
      const id = 'move' + (++this.ids);
      this.solid('lift', 0, this.top, 2.1, 3.6, 0.5, 3.2, { id: id, move: { by: [0, height, 0], time: seconds || 6 } });
      this.top += height;
      this.space = 2.1 + 1.6 + 0.7;
      this.link = { do: 'ride', on: id };
      return this;
    }

    // ---- new ways across: speed lane, jump pad, ladder ----

    zone(kind, a, f, w, d) {
      const p = this.spot(a, f), odd = this.heading & 1;
      this.level.zones.push({ kind: kind, at: [p[0], this.cur.top, p[1]], half: odd ? [d / 2, w / 2] : [w / 2, d / 2], dir: toWorld(0, -1, this.heading), turn: this.heading, size: [w, d] });
    }

    // Speed lane up to the edge. The floor must reach at least 9 m back from there.
    boost(distance) {
      this.zone('boost', 0, -RUN_UP / 2, Math.min(3.6, this.exitWidth(this.cur) - 1), RUN_UP);
      this.space = distance || 5.5 + this.hard * 0.5;
      this.link = { do: 'jump', run: RUN_UP - 1 };
      return this;
    }

    spring() {
      const p = this.spot(0, -1.5);
      this.level.solids.push({ look: 'spring', at: [p[0], this.top + 0.07, p[1]], size: [2, 0.14, 2], yaw: this.heading * Math.PI / 2,
        noLedge: true, floor: this.cur.index, spring: Math.sqrt(48 * (SPRING + 1.5)) });
      this.top += SPRING;
      this.space = 1.5;
      this.link = { do: 'spring', run: 1.4 };
      return this;
    }

    // Too far to jump. The ladder lies somewhere on this floor and goes to the edge.
    bridge() {
      const c = this.cur, id = this.key('ladder', 0, -1.4, { uses: true });
      this.solid('ladderbridge', 0, this.top + 0.07, BRIDGE / 2, 1.9, 0.24, BRIDGE + 0.9, { show: id, noLedge: true, floor: c.index });
      this.space = BRIDGE;
      this.link = { do: 'bridge' };
      return this;
    }

    // Something hangs across the way out. Cut it with the scissors, then go on as usual.
    cut() {
      this.cur.barrier = this.key('scissors', 0, -2.1, { uses: true });
      return this;
    }

    // Puts a tool on the current floor and its plate at (a, f) from the cursor.
    key(kind, a, f, extra) {
      const c = this.cur, L = this.level, id = 'plate' + (++this.ids), q = this.spot(a, f);
      // Anywhere on the floor, but not right beside the plate.
      let p = null;
      for (let i = 0; i < 30; i++) {
        p = this.on(this.between(-1, 1) * (c.w / 2 - 1.2), this.between(1.3, c.length - 1.3));
        if (Math.hypot(p[0] - q[0], p[1] - q[1]) > Math.min(4, c.length / 2)) break;
      }
      L.solids.push({ look: kind, item: true, crate: true, key: id, id: id + '-item', at: [p[0], c.top + 0.4, p[1]], size: [0.8, 0.8, 0.8], heavy: kind === 'ladder' ? 0.35 : 0 });
      L.plates.push(Object.assign({ id: id, kind: kind, at: [q[0], c.top, q[1]], radius: 0.95 }, extra));
      c.steps.push({ do: 'fetch', turn: c.turn, plate: id });
      return id;
    }

    // Turning cross, a floor of its own.
    gear(spin) {
      const s = (spin || 0.4 + this.hard * 0.2) * this.side(), index = this.level.floors.length, id = 'gear' + (++this.ids);
      const f = 1.1 + 3.7;
      this.solid('gear', 0, this.top, f, 7.4, 0.6, 2.3, { id: id, spin: s, floor: index });
      this.solid('gear', 0, this.top, f, 7.4, 0.6, 2.3, { spin: s, yaw: (this.heading + 1) * Math.PI / 2, floor: index });
      this.claim(0, f, 7.4, 7.4, this.top);
      this.space = 1.1;
      this.link = { do: 'jump' };
      const mid = this.spot(0, f);
      const next = this.enter({ x: mid[0], z: mid[1], w: 7.4, length: 7.4, kind: 'gear', laneWidth: 3 }, {});
      const c = toLocal(mid[0], mid[1], this.heading);
      const step = this.level.floors[next.index - 1].steps.slice(-1)[0];
      step.to = c;                 // aim for the hub, the arms keep moving
      const far = this.spot(0, f + 3.7);
      this.cx = far[0]; this.cz = far[1];
      this.space = 1.7;
      this.link = { do: 'spin', on: id };
      this.spinning = { on: id, x: c[0], z: c[1] };
      return this;
    }

    // Sinking stones.
    slabs(count, o) {
      const k = Object.assign({ speed: 0.5 + this.hard * 0.3, rise: 0.8, depth: 2.4, length: 3.2 }, o);
      for (let i = 0; i < count; i++) {
        this.space = 2.1 + this.hard * 0.4;
        const shift = this.between(-1.3, 1.3), index = this.level.floors.length, f = this.space + k.length / 2;
        this.link = { do: 'jump' };
        this.solid('basalt', shift, this.top, f, 4, 0.7, k.length, { floor: index, sink: { speed: k.speed, rise: k.rise, depth: k.depth } });
        this.claim(shift, f, 4, k.length, this.top);
        const mid = this.spot(shift, f), edge = this.spot(shift, this.space + k.length);
        const next = this.enter({ x: mid[0], z: mid[1], w: 4, length: k.length, kind: 'slab' }, {});
        next.nearX += shift;
        const step = this.level.floors[index - 1].steps.slice(-1)[0];
        step.to[0] += shift;
        this.cx = edge[0]; this.cz = edge[1];
      }
      return this.gap(2.1 + this.hard * 0.4);
    }

    // ---- grids: mazes and crumbling floors ----

    cellsPath(links, from, to) {
      const before = {}, queue = [from];
      before[from] = from;
      while (queue.length) {
        const c = queue.shift();
        if (c === to) break;
        links[c].forEach((n) => { if (before[n] === undefined) { before[n] = c; queue.push(n); } });
      }
      const path = [];
      for (let c = to; c !== from; c = before[c]) path.unshift(c);
      path.unshift(from);
      return path;
    }

    grid(cols, rows, cell, kind, k) {
      const L = this.level, index = L.floors.length;
      const inCol = Math.floor(this.rnd() * cols), w = cols * cell, d = rows * cell;
      const left = -(inCol + 0.5) * cell;                         // "a" of the grid's left side
      const f0 = this.space;
      const at = (c) => [left + (c % cols + 0.5) * cell, f0 + (Math.floor(c / cols) + 0.5) * cell];
      const links = [];
      for (let i = 0; i < cols * rows; i++) links.push([]);
      const join = (a, b) => { links[a].push(b); links[b].push(a); };
      const beside = (c) => {
        const x = c % cols, y = Math.floor(c / cols), out = [];
        if (x > 0) out.push(c - 1);
        if (x < cols - 1) out.push(c + 1);
        if (y > 0) out.push(c - cols);
        if (y < rows - 1) out.push(c + cols);
        return out;
      };
      const mid = this.spot(left + w / 2, f0 + d / 2);
      this.claim(left + w / 2, f0 + d / 2, w, d, this.top);
      const next = this.enter({ x: mid[0], z: mid[1], w: w, length: d, kind: kind, laneWidth: cell - 0.4 }, k);
      const world = [];
      for (let i = 0; i < cols * rows; i++) { const p = at(i), q = this.spot(p[0], p[1]); world.push(q); }
      next.grid = { cols: cols, rows: rows, cell: cell, links: links, at: world, inCell: inCol, outCell: 0 };
      return { next: next, at: at, beside: beside, join: join, links: links, left: left, f0: f0, w: w, d: d, index: index, inCell: inCol };
    }

    leaveGrid(g, outCell) {
      const p = g.at(outCell), e = this.spot(p[0], g.f0 + g.d);
      g.next.grid.outCell = outCell;
      this.cx = e[0]; this.cz = e[1];
      this.space = 0;
    }

    // Walled maze with one way through. o: { item: true } hides an item in a dead end
    // that must be brought to the plate by the exit. { bots: n } adds patrols.
    maze(cols, rows, o) {
      const k = Object.assign({ view: 0.98 }, o), cell = 3.3, L = this.level;
      const g = this.grid(cols, rows, cell, 'maze', k);
      const last = cols * rows - cols;
      // Depth-first digging gives long winding corridors.
      const seen = {}, stack = [g.inCell];
      seen[g.inCell] = true;
      while (stack.length) {
        const c = stack[stack.length - 1];
        const ways = g.beside(c).filter((n) => !seen[n]);
        if (!ways.length) { stack.pop(); continue; }
        const n = ways[Math.floor(this.rnd() * ways.length)];
        seen[n] = true;
        g.join(c, n);
        stack.push(n);
      }
      // The exit is the far cell with the longest walk.
      let out = last, best = -1;
      for (let i = 0; i < cols; i++) {
        const n = this.cellsPath(g.links, g.inCell, last + i).length + this.rnd();
        if (n > best) { best = n; out = last + i; }
      }
      const path = this.cellsPath(g.links, g.inCell, out);

      this.solid('mazefloor', g.left + g.w / 2, this.top, g.f0 + g.d / 2, g.w, 1.6, g.d, { floor: g.index });
      const wallTop = this.top + 2.7, thick = 0.36;
      for (let c = 0; c < cols * rows; c++) {
        const p = g.at(c);
        [[1, c % cols < cols - 1], [cols, c + cols < cols * rows]].forEach((way) => {
          if (!way[1] || g.links[c].indexOf(c + way[0]) >= 0) return;
          const across = way[0] !== 1;
          const a = p[0] + (across ? 0 : cell / 2), f = p[1] + (across ? cell / 2 : 0);
          this.solid('mazewall', a, wallTop, f, across ? cell + thick : thick, 2.7, across ? thick : cell + thick, { noLedge: true, floor: g.index });
        });
      }

      if (k.item) {
        // Farthest dead end that is off the main path.
        const ends = [];
        for (let c = 0; c < cols * rows; c++) if (path.indexOf(c) < 0 && g.links[c].length === 1) ends.push(c);
        if (!ends.length) for (let c = 0; c < cols * rows; c++) if (path.indexOf(c) < 0) ends.push(c);
        const cellOf = ends.length ? ends[Math.floor(this.rnd() * ends.length)] : path[Math.floor(path.length / 2)];
        const p = g.at(cellOf), q = g.at(out);
        this.item(g.next, p[0], p[1], q[0] + 0.7, q[1] + 0.2);
      }
      for (let i = 0; i < (k.bots || 0); i++) {
        // Patrol a straight bit of the way, away from the entrance.
        const j = 2 + Math.floor(this.rnd() * Math.max(1, path.length - 3));
        const a = g.next.grid.at[path[Math.min(j, path.length - 1)]], b = g.next.grid.at[path[Math.min(j, path.length - 1) - 1]];
        L.hazards.push({ kind: 'bot', skin: this.skin('bot'), from: [a[0], this.top, a[1]], to: [b[0], this.top, b[1]], speed: 1 + this.hard });
      }
      g.next.steps.push({ do: 'cross', turn: this.heading });
      this.leaveGrid(g, out);
      return this;
    }

    // Tiles that fall away after a touch. Some are missing from the start.
    tiles(cols, rows, o) {
      const k = Object.assign({ delay: 1.5 - this.hard * 0.5, back: 5 }, o), cell = 2.3;
      this.space = this.space || 0.7;
      this.link = { do: 'jump' };
      const g = this.grid(cols, rows, cell, 'tiles', k);
      // A wandering safe path, then random extra tiles around it.
      const keep = {};
      let c = g.inCell;
      keep[c] = true;
      let sideways = 0;
      while (c < cols * rows - cols) {
        const x = c % cols, ways = [c + cols];
        if (sideways < 1) { if (x > 0 && !keep[c - 1]) ways.push(c - 1); if (x < cols - 1 && !keep[c + 1]) ways.push(c + 1); }
        const n = ways[Math.floor(this.rnd() * ways.length)];
        sideways = n === c + cols ? 0 : sideways + 1;
        c = n;
        keep[c] = true;
      }
      const share = 0.55 - this.hard * 0.25;
      for (let i = 0; i < cols * rows; i++) if (!keep[i] && this.rnd() < share) keep[i] = true;
      for (let i = 0; i < cols * rows; i++) {
        if (!keep[i]) continue;
        const p = g.at(i);
        this.solid('tile', p[0], this.top, p[1], cell - 0.1, 0.4, cell - 0.1, { floor: g.index, cell: i, crumble: { delay: k.delay, back: k.back } });
        g.beside(i).forEach((n) => { if (n > i && keep[n]) g.join(i, n); });
      }
      g.next.steps.push({ do: 'cross', turn: this.heading, hurry: true });
      this.leaveGrid(g, c);
      return this.gap(0.8);
    }

    // ---- things on the current floor ----

    // Point on the current floor in world space.
    on(a, f) {
      const c = this.cur, l = [c.nearX + a, c.near - f];
      return toWorld(l[0], l[1], c.turn);
    }

    put(look, a, f, w, h, d, lift, extra) {
      const c = this.cur, p = this.on(a, f);
      const def = Object.assign({ look: look, at: [p[0], c.top + h / 2 + (lift || 0), p[1]], size: [w, h, d], yaw: c.turn * Math.PI / 2 }, extra);
      this.level.solids.push(def);
      return def;
    }

    desk(f, a, w) { this.put('desk', a, f, w || 3, 0.95, 1.7); return this; }
    crate(f, a) { this.put('crate', a, f, 1.2, 1.2, 1.2, 0, { crate: true }); return this; }

    bricks(f) {
      const c = this.cur, n = Math.max(1, Math.round(c.w / 3.3)), w = c.w / n;
      for (let i = 0; i < n; i++) this.put('cracked', -c.w / 2 + (i + 0.5) * w, f, w - 0.04, 3, 0.8, 0, { breakable: 2 });
      c.steps.push({ do: 'break', turn: c.turn, at: c.near - f, end: c.near - f - 1 });
      return this;
    }

    // An item, the plate it belongs on, and a gate on the way out.
    item(floor, a, f, pa, pf) {
      const L = this.level, id = 'plate' + (++this.ids);
      const p = this.spot(a, f), q = this.spot(pa, pf);
      L.solids.push({ look: 'battery', item: true, crate: true, key: id, id: id + '-item', at: [p[0], this.top + 0.4, p[1]], size: [0.8, 0.8, 0.8] });
      L.plates.push({ id: id, kind: 'battery', at: [q[0], this.top, q[1]], radius: 0.95 });
      floor.gate = id;
      floor.steps.push({ do: 'fetch', turn: floor.turn, plate: id });
    }

    // Item somewhere on this floor, or on a small island beside it ("branch").
    errand(branch) {
      const c = this.cur, s = this.side(), keepSpace = this.space;
      // spot() measures from the cursor, which sits on the far edge: step back onto the floor.
      const back = (f) => f - c.length;
      const plateA = -s * (c.w / 2 - 2.6), plateF = back(c.length / 2);
      if (!branch) {
        this.item(c, s * (c.w / 2 - 1.3), back(this.between(1.4, c.length - 1.4)), plateA, plateF);
        return this;
      }
      const out = c.w / 2 + 2 + 2.2, f = back(c.length / 2);
      this.solid('island', s * out, this.top, f, 4.4, 1.6, 4.4, { floor: c.index, branch: true });
      this.claim(s * out, f, 4.4, 4.4, this.top);
      Object.assign(this.rects[this.rects.length - 1], { n: c.index, branch: c.index });
      this.item(c, s * (out + 0.6), f, plateA, plateF);
      this.space = keepSpace;
      return this;
    }

    // ---- puzzles and challenges on the current floor (best on 11 x 12 or larger) ----

    // Coloured boxes lie around. Each goes to the plate with its colour and shape.
    sorter(count) {
      const c = this.cur, L = this.level, n = count || 2, gate = 'sort' + (++this.ids);
      const colors = [0, 1, 2, 3], taken = [];
      while (colors.length > n) colors.splice(Math.floor(this.rnd() * colors.length), 1);
      const slots = colors.map((v, i) => i);
      colors.forEach((color) => {
        const id = gate + '-' + color, slot = slots.splice(Math.floor(this.rnd() * slots.length), 1)[0];
        const q = this.on((slot - (n - 1) / 2) * 2.6, c.length - 3.6);
        let p = null;
        for (let i = 0; i < 40; i++) {
          p = this.on(this.between(-1, 1) * (c.w / 2 - 1.2), this.between(2, c.length / 2));
          if (taken.every((t) => Math.hypot(t[0] - p[0], t[1] - p[1]) > 1.8)) break;
        }
        taken.push(p);
        L.solids.push({ look: 'sortbox', color: color, item: true, crate: true, key: id, id: id + '-item', at: [p[0], c.top + 0.45, p[1]], size: [0.9, 0.9, 0.9], heavy: 0.4 });
        L.plates.push({ id: id, group: gate, kind: 'sort', color: color, at: [q[0], c.top, q[1]], radius: 0.95 });
        c.steps.push({ do: 'fetch', turn: c.turn, plate: id });
      });
      c.gate = gate;
      return this;
    }

    // Four pads light up in an order. Step on them in the same order.
    // o.reverse: in the opposite order. o.quiet: the pads barely glow, the notes tell.
    memory(length, o) {
      const c = this.cur, id = 'memory' + (++this.ids), order = [];
      while (order.length < (length || 3)) { const n = this.whole(0, 3); if (n !== order[order.length - 1]) order.push(n); }
      this.puzzle('memory', id, c, 2.7, { order: order, reverse: Boolean(o && o.reverse), quiet: Boolean(o && o.quiet) });
      return this;
    }

    // Each step switches a pad and its two neighbours. Light all four.
    lanterns() {
      let start = [1, 1, 1, 1];
      while (start.every((v) => v === start[0])) start = [0, 1, 2, 3].map(() => (this.rnd() < 0.5 ? 1 : 0));
      this.puzzle('lanterns', 'lanterns' + (++this.ids), this.cur, 3, { start: start });
      return this;
    }

    // Catch the lit pad before it moves on, "hits" times. Less time in later stages.
    catch(hits) {
      const time = 3.4 - this.hard * 1.1;
      this.puzzle('catch', 'catch' + (++this.ids), this.cur, 3, { hits: hits || 4, time: time });
      return this;
    }

    // Find the pad that blinks out of time, "rounds" times in a row.
    offbeat(rounds) {
      const odds = [];
      while (odds.length < (rounds || 3)) { const n = this.whole(0, 3); if (n !== odds[odds.length - 1]) odds.push(n); }
      this.puzzle('offbeat', 'offbeat' + (++this.ids), this.cur, 3, { rounds: odds.length, odds: odds });
      return this;
    }

    // Everybody stands on a pad at the same time.
    together() { this.puzzle('together', 'together' + (++this.ids), this.cur, 3, {}); return this; }

    // A pad puzzle explains itself when the stage gives no hint of its own.
    puzzle(kind, id, c, gap, extra) {
      if (!c.hint) c.hint = PUZZLE_HINTS[kind + (extra.reverse ? 'Back' : extra.quiet ? 'Quiet' : '')] || '';
      const pads = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map((k) => { const p = this.on(k[0] * gap / 2, c.length / 2 + 0.2 + k[1] * gap / 2); return [p[0], c.top, p[1]]; });
      this.level.puzzles.push(Object.assign({ kind: kind, id: id, floor: c.index, pads: pads, radius: 0.95 }, extra));
      c.gate = id;
      c.steps.push({ do: kind, turn: c.turn, id: id });
    }

    // Tiles that reverse the stick for a few seconds. A band across the floor cannot
    // be walked around, only jumped over.
    mirror(f, o) {
      const c = this.cur, k = Object.assign({ band: false, count: 4 }, o);
      const add = (a, at, w, d) => {
        const p = this.on(a, at), odd = c.turn & 1;
        this.level.zones.push({ kind: 'mirror', at: [p[0], c.top, p[1]], half: odd ? [d / 2, w / 2] : [w / 2, d / 2], dir: [0, 0], turn: c.turn, size: [w, d] });
      };
      if (k.band) { add(0, f, c.w - 0.3, 1.7); return this; }
      for (let i = 0; i < k.count; i++) add(((i + 0.5) / k.count - 0.5) * (c.w - 1) , f + (i % 2 ? 1.1 : -1.1), 1.7, 1.7);
      return this;
    }

    // Slow ground from f on, d metres deep.
    mud(f, d) {
      const c = this.cur, p = this.on(0, f + d / 2), odd = c.turn & 1, w = c.w - 0.5;
      this.level.zones.push({ kind: 'mud', at: [p[0], c.top, p[1]], half: odd ? [d / 2, w / 2] : [w / 2, d / 2], dir: [0, 0], turn: c.turn, size: [w, d] });
      return this;
    }

    // Loose things to carry or throw.
    props(count) {
      const c = this.cur, kinds = this.look.props;
      for (let i = 0; i < count; i++) {
        const k = kinds[Math.floor(this.rnd() * kinds.length)], d = TH.props[k], s = this.side();
        const p = this.on(s * (c.w / 2 - 1 - this.rnd() * 0.5), 1.4 + this.rnd() * (c.length - 2.8));
        this.level.solids.push({ look: k, item: true, crate: true, heavy: d.heavy, at: [p[0], c.top + d.size[1] / 2, p[1]], size: d.size, yaw: this.rnd() * 6, floorLook: c.index });
      }
      return this;
    }

    // A big one blocks the way. It needs a floor of 17 x 17, made here.
    // Helpers a Support boss can call. They wait out of sight.
    helpers(id, count) {
      const c = this.cur;
      for (let i = 0; i < count; i++) {
        this.level.hazards.push({ kind: 'chaser', skin: this.skin('chaser'), at: [c.x, c.top, c.z], speed: 2.1 + this.hard * 1.2, minion: id });
      }
    }

    // A chest. Whoever punches it open gets a power-up for a while. a, f as for on().
    chest(a, f) {
      const c = this.cur, p = this.on(a, f);
      this.level.chests.push({ at: [p[0], c.top, p[1]], yaw: c.turn * Math.PI / 2 + (a > 0 ? -0.5 : 0.5), floor: c.index });
      return this;
    }

    boss(kind, o) {
      const k = Object.assign({ hp: 3 }, o), name = kind || this.look.boss;
      this.floor(17, { w: 17, save: true, bare: true, hint: k.hint || 'Watch what it does. Dodge first, and {PUNCH} when it is out of breath. Thrown things hurt it at any time.' });
      const c = this.cur, p = this.on(0, 10.5), id = 'boss' + (++this.ids);
      this.level.hazards.push({ kind: 'boss', boss: name, id: id, floor: c.index, at: [p[0], c.top, p[1]], hp: k.hp, turn: c.turn, half: 8.5, role: k.role });
      if ((k.role || TH.bossRoles[name]) === 'support') this.helpers(id, 2 + (this.hard > 0.6 ? 1 : 0));
      c.gate = id;
      c.steps.push({ do: 'boss', turn: c.turn, id: id });
      return this.chest(this.side() * 6.6, 1.6).props(4);
    }

    // The mini-boss of the stage: a giant one of the small creatures, on a floor of
    // its own. Who it is and which role it plays follows from the stage number.
    mini(o) {
      const i = this.number % 5, k = Object.assign({ role: MINI_ROLES[i], hp: 1.4 + this.hard * 1.8 }, o);
      const skin = this.skin(MINI_SKINS[i]);
      this.floor(13, { w: 13, save: true, bare: true, hint: k.hint || MINI_HINTS[k.role] });
      const c = this.cur, p = this.on(0, 8), id = 'boss' + (++this.ids);
      this.level.hazards.push({ kind: 'boss', boss: 'mini', mini: true, skin: skin, flies: MINI_SKINS[i] === 'flyer', role: k.role, id: id, floor: c.index, at: [p[0], c.top, p[1]], hp: k.hp, turn: c.turn, half: 6.5 });
      if (k.role === 'support') this.helpers(id, 2);
      c.gate = id;
      c.steps.push({ do: 'boss', turn: c.turn, id: id });
      this.level.mini = id;
      return this.chest(this.side() * 4.7, 1.5).props(2);
    }

    // Look of the floor the path is on. In the last world every floor borrows from another one.
    get look() { const t = this.level.theme; return t.mix ? t.mix[(this.cur ? this.cur.index : 0) % t.mix.length] : t; }
    skin(kind) { return this.look.skins[kind]; }

    // Hovers, then dives at somebody.
    flyer(f, a) {
      const c = this.cur, p = this.on(a === undefined ? this.between(-1, 1) * (c.w / 2 - 1.6) : a, f);
      this.level.hazards.push({ kind: 'flyer', skin: this.skin('flyer'), at: [p[0], c.top, p[1]], rest: 2.6 - this.hard * 0.9, phase: this.rnd() });
      return this;
    }

    // Lowers its head, then runs straight on.
    charger(f, a) {
      const c = this.cur, p = this.on(a === undefined ? this.side() * (c.w / 2 - 1.5) : a, f);
      this.level.hazards.push({ kind: 'charger', skin: this.skin('charger'), at: [p[0], c.top, p[1]], speed: 7.5 + this.hard * 3 });
      return this;
    }

    // Everybody has to do something once before the gate opens.
    lesson(action, text) {
      const c = this.cur, id = 'lesson' + (++this.ids);
      this.level.lessons.push({ id: id, action: action, floor: c.index, text: text });
      c.gate = id;
      c.steps.push({ do: 'lesson', turn: c.turn, id: id, action: action });
      return this;
    }

    bot(f, speed, flip) {
      const c = this.cur, r = c.w / 2 - 1.1, s = flip === undefined ? this.side() : flip ? -1 : 1;
      const p = this.on(-r * s, f), q = this.on(r * s, f);
      this.level.hazards.push({ kind: 'bot', skin: this.skin('bot'), from: [p[0], c.top, p[1]], to: [q[0], c.top, q[1]], speed: speed || 1.5 + this.hard * 1.1 });
      return this;
    }

    // Runs after the nearest student on its floor.
    chaser(f, a) {
      const c = this.cur, p = this.on(a === undefined ? this.between(-1, 1) * (c.w / 2 - 1.6) : a, f);
      this.level.hazards.push({ kind: 'chaser', skin: this.skin('chaser'), at: [p[0], c.top, p[1]], speed: 2.1 + this.hard * 1.5 });
      return this;
    }

    // Jumps at students and lands with a shock ring.
    hopper(f, a) {
      const c = this.cur, p = this.on(a === undefined ? this.between(-1, 1) * (c.w / 2 - 1.8) : a, f);
      this.level.hazards.push({ kind: 'hopper', skin: this.skin('hopper'), at: [p[0], c.top, p[1]], rest: 1.7 - this.hard * 0.6 });
      return this;
    }

    // Stands at the side and shoots across the floor.
    turret(f) {
      const c = this.cur, s = this.side(), p = this.on(s * (c.w / 2 - 0.8), f);
      const way = toWorld(-s, 0, c.turn);
      this.level.hazards.push({ kind: 'turret', skin: this.skin('turret'), at: [p[0], c.top, p[1]], dir: way, every: 2.7 - this.hard * 1.1, phase: this.rnd() * 2, range: c.w });
      return this;
    }

    vent(f, o) {
      const c = this.cur, k = Object.assign({ a: 0, radius: 1.35, on: 1.3, off: 2.8 - this.hard * 0.6, phase: this.rnd() * 4 }, o);
      const p = this.on(k.a, f);
      this.level.hazards.push({ kind: 'vent', at: [p[0], c.top, p[1]], radius: k.radius, on: k.on, off: k.off, phase: k.phase });
      return this;
    }

    // Gusts across the whole floor. No items or puzzles here: an anchored student has
    // no free hands.
    wind(o) {
      const c = this.cur, k = Object.assign({ power: 3.4 + this.hard * 2.4, on: 1.9, off: 2.9 - this.hard * 0.7, phase: this.rnd() * 2 }, o);
      const odd = c.turn & 1, w = c.w / 2 + 1, l = c.length / 2 + 0.6, sock = this.on(this.side() * (c.w / 2 - 0.45), 0.8);
      this.level.hazards.push({ kind: 'wind', at: [c.x, c.top, c.z], half: odd ? [l, w] : [w, l], dir: toWorld(1, 0, c.turn), power: k.power, on: k.on, off: k.off, phase: k.phase, sock: [sock[0], c.top, sock[1]] });
      return this;
    }

    // Curtain of beams from side to side that switches on and off. Keep f between 3.6
    // and the floor length less 3.3, so nobody lands or waits in it.
    laser(f, o) {
      const c = this.cur, k = Object.assign({ on: 1.5, off: 2.7 - this.hard * 0.7, phase: this.rnd() * 4 }, o), p = this.on(0, f);
      this.level.hazards.push({ kind: 'laser', at: [p[0], c.top, p[1]], dir: toWorld(1, 0, c.turn), half: c.w / 2, on: k.on, off: k.off, phase: k.phase });
      return this;
    }

    // One low beam that travels between f0 and f1. Jump over it.
    beam(f0, f1, speed) {
      const c = this.cur, p = this.on(0, f0), q = this.on(0, f1);
      this.level.hazards.push({ kind: 'laser', at: [p[0], c.top, p[1]], by: [q[0] - p[0], q[1] - p[1]], dir: toWorld(1, 0, c.turn), half: c.w / 2, speed: speed || 1.9 + this.hard * 1.5, phase: this.rnd() * 2 });
      return this;
    }

    // Something wakes up on this floor and follows the team. Nothing stops it. safe()
    // ends the chase on a later floor. No items or long puzzles in between.
    hunt(count, o) {
      const c = this.cur, p = this.on(0, 0.9);
      this.chase = Object.assign({ floor: c.index, at: [p[0], c.top, p[1]], count: count || 1, speed: 2.9 + this.hard * 1.5, turn: c.turn }, o);
      return this;
    }

    safe() {
      const q = this.chase, c = this.cur;
      for (let i = 0; i < q.count; i++) {
        const side = i - (q.count - 1) / 2, off = toWorld(side * 1.1, 0, q.turn);
        this.level.hazards.push({ kind: 'stalker', skin: this.look.skins.stalker || 'shade', floor: q.floor, until: c.index, at: [q.at[0] + off[0], q.at[1], q.at[2] + off[1]], side: side, lag: i, speed: q.speed * (1 - i * 0.07) });
      }
      [-1, 1].forEach((s) => { const p = this.on(s * (c.w / 2 - 0.5), 0.6); this.level.decor.push({ look: 'lantern', at: [p[0], c.top, p[1]], yaw: 0 }); });
      this.chase = null;
      return this;
    }

    // Needs a floor at least 13 wide and 12 long.
    sweeper(f, spin) {
      const c = this.cur, r = 4.4, p = this.on(0, f), z = c.near - f, s = this.side();
      this.level.hazards.push({ kind: 'sweeper', at: [p[0], c.top, p[1]], reach: r, spin: (spin || 0.9 + this.hard * 0.45) * this.side() });
      c.steps.push({ do: 'walk', turn: c.turn, end: z - r - 0.6, to: [c.nearX + s * 2, z - r - 1.2], via: [c.nearX + s * (c.w / 2 - 1.2), z], lane: 0.5 });
      return this;
    }

    decorate(c) {
      if (c.w < 8.5 || c.length < 7) return;
      const kinds = this.look.decor;
      if (this.rnd() < 0.4) this.props(1);
      if (c.index > 1 && c.length >= 8 && this.rnd() < 0.16) this.chest(this.side() * (c.w / 2 - 1.3), this.between(2, c.length - 2));
      [-1, 1].forEach((side) => {
        if (this.rnd() < 0.4) return;
        const look = kinds[Math.floor(this.rnd() * kinds.length)], p = this.on(side * (c.w / 2 - 0.95), 1.2 + this.rnd() * (c.length - 2.6));
        this.level.decor.push({ look: look, at: [p[0], c.top, p[1]], yaw: this.rnd() * 6 });
      });
    }

    // Last floor, with the ring.
    finish(o) {
      if (this.chase) throw new Error('hunt() without safe()');
      // The mini-boss guards the ring, unless the stage has met it already.
      // A stage without rooms() gets its extra length here, before the mini-boss.
      if (this.stretch && !this.stretch.calls) this.lengthen(this.stretch.want);
      if (!this.level.mini) { this.mini(); this.gap(); }
      this.floor(10, Object.assign({ w: 10, save: true }, o));
      const c = this.cur, L = this.level, g = this.on(0, 6.8);
      L.goal = { at: [g[0], c.top, g[1]], radius: 2, turn: c.turn };
      const l = toLocal(g[0], g[1], c.turn);
      c.steps.push({ do: 'goal', turn: c.turn, to: l });
      if (L.theme.banner) {
        const b = this.on(0, 0.3);
        L.decor.push({ look: L.theme.banner, at: [b[0], c.top, b[1]], yaw: c.turn * Math.PI / 2, width: c.w - 1.4 });
      }
      // Loose things must not lie on plates, pads, springs, lanes or in the ring.
      const keep = L.plates.map((p) => p.at).concat(L.solids.filter((s) => s.spring || s.key).map((s) => s.at), L.goal.at ? [L.goal.at] : []);
      L.puzzles.forEach((p) => keep.push.apply(keep, p.pads));
      L.solids = L.solids.filter((s) => s.floorLook === undefined || (!keep.some((p) => Math.hypot(p[0] - s.at[0], p[2] - s.at[2]) < 2) &&
        !L.zones.some((z) => z.kind === 'boost' && Math.abs(z.at[0] - s.at[0]) < z.half[0] + 0.8 && Math.abs(z.at[2] - s.at[2]) < z.half[1] + 0.8)));
      L.chests = L.chests.filter((c) => !keep.some((p) => Math.hypot(p[0] - c.at[0], p[2] - c.at[2]) < 2.2) &&
        !L.zones.some((z) => Math.abs(z.at[0] - c.at[0]) < z.half[0] + 0.9 && Math.abs(z.at[2] - c.at[2]) < z.half[1] + 0.9));
      // Lowest floor between one checkpoint and the next: lava and falls count from there.
      let low = Infinity;
      for (let i = L.floors.length - 1; i >= 0; i--) {
        const fl = L.floors[i];
        low = Math.min(low, fl.top);
        fl.low = low;
        if (fl.save) low = Infinity;
      }
      return L;
    }
  }

  // Builds stage "recipe" from a seed. Tangled layouts are thrown away.
  TH.StageBuilder = StageBuilder;
  // Every stage is about half as long again as its recipe: a first build measures the
  // recipe, the second adds rooms from TH.rooms until the path is TH.stageStretch longer.
  TH.stageStretch = 0.5;
  const build = (recipe, seed, stretch) => {
    for (let i = 0; i < 400; i++) {
      const b = new StageBuilder(recipe, seed + i * 7919, stretch);
      recipe.build(b);
      if (!b.tangled) return b;
    }
    return null;
  };
  TH.makeStage = (recipe, seed) => {
    const plain = build(recipe, seed, null);
    if (!plain) throw new Error('No room for stage ' + recipe.name);
    if (!(TH.stageStretch > 0)) return plain.level;
    const long = build(recipe, seed, { want: plain.walked * TH.stageStretch, calls: plain.roomCalls });
    const level = (long || plain).level;
    level.plainLength = plain.walked;
    level.length = (long || plain).walked;
    return level;
  };
})();
