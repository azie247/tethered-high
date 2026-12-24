/*
 * Tethered High - AI player
 *
 * Plays through the same stick and buttons as a person, so a stage the AI can finish
 * is a stage people can finish. It has two jobs:
 *   - partner in Solo Mode, where it follows the human's lead
 *   - Auto play, where it drives every student to show and test a stage
 *
 * A stage is a chain of floors, and every floor has the steps that lead to the next
 * one (see stageBuilder.js). Where a student is comes from the floor they last stood
 * on, so falls and detours need no bookkeeping.
 *
 * Steps are written in the heading of their floor: forward is always -z. The pilot
 * looks at the world through the same rotation, so one set of rules plays north,
 * south, east and west alike.
 */
(function () {
  'use strict';

  const TH = window.TetheredHigh;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
  const local = (x, z, turn) => TH.turns.toLocal(x, z, turn);
  const bits = (v) => (v & 1) + (v >> 1 & 1) + (v >> 2 & 1) + (v >> 3 & 1);

  // A body or solid seen in another heading.
  class Seen {
    constructor(thing, turn) { this.t = thing; this.turn = turn; }
    get x() { return local(this.t.x, this.t.z, this.turn)[0]; }
    get z() { return local(this.t.x, this.t.z, this.turn)[1]; }
    get y() { return this.t.y; }
    get faceZ() { return local(this.t.faceX, this.t.faceZ, this.turn)[1]; }
  }

  class BotPilot {
    constructor(game) {
      this.game = game;
      this.minds = new Map(); // actor -> memory
      this.turn = 0;          // heading the current step is written in
      this.workers = {};
    }

    forget() {
      this.minds.clear();
      this.workers = {};      // plate id -> who fetches the item
      this.game.actors.forEach((a) => { a.body.trail = null; });
    }

    mind(actor) {
      let m = this.minds.get(actor);
      if (!m) {
        m = { hold: { jump: 0, punch: 0, special: 0, use: 0 }, aim: null, aimTop: 0, step: '', go: false, charged: false,
          via: false, slowFor: 0, waited: 0, specialWait: 1 + Math.random() * 2, ready: false, ledgeFor: 0, lessonWait: Math.random(),
          pause: Math.random() * Math.min(0.9, this.game.strikes * 0.3) }; // after a fall, try a different rhythm
        this.minds.set(actor, m);
      }
      return m;
    }

    // ---- where everybody is ----

    get floors() { return this.game.level.floors; }
    seen(body) { return new Seen(body, this.turn); }

    // Steps of the current floor that are already behind this student.
    stepNumber(s) {
      const steps = this.floors[s.floor].steps;
      if (!s.trail || s.trail.floor !== s.floor) s.trail = { floor: s.floor, walked: {} };
      let i = 0;
      while (i < steps.length - 1 && (s.trail.walked[i] || this.done(steps[i], s))) {
        // A walk stays done: after a corner the way may lead back over the same ground.
        if (steps[i].do === 'walk' || steps[i].do === 'break') s.trail.walked[i] = true;
        i++;
      }
      return i;
    }

    done(step, s) {
      if (step.id) return Boolean(this.game.world.signals[step.id]); // lessons, puzzles and bosses
      if (step.do === 'fetch') return Boolean(this.game.world.signals[step.plate]);
      if (step.do === 'cross') {
        const g = this.floors[s.floor].grid;
        return this.cellOf(g, s) === g.outCell;
      }
      return local(s.x, s.z, step.turn)[1] <= step.end;
    }

    // Comparable progress: floor first, then step.
    rank(s) { return s.floor * 100 + this.stepNumber(s); }
    behind(me) { const r = this.rank(me); return this.team.filter((a) => this.rank(a.body) <= r); }

    solid(id) { return this.game.world.solids.find((b) => b.def.id === id); }

    // ---- one frame ----

    update(dt) {
      const game = this.game;
      // Test mode: the partner stays where it is, and holds on if told to.
      if (!game.autoplay && game.partnerMode !== 'play') {
        game.actors.forEach((a) => {
          if (!a.player.isBot) return;
          game.host.setStick(a.player, 0, 0);
          ['jump', 'punch', 'special', 'use'].forEach((k) => game.host.setButton(a.player, k, false));
          game.host.setButton(a.player, 'grab', game.partnerMode === 'hold');
        });
        return;
      }
      const driven = game.actors.filter((a) => a.player.isBot || game.autoplay);
      if (!driven.length) return;
      this.team = game.actors.filter((a) => !a.body.ko);
      this.human = game.autoplay ? null : this.team.find((a) => !a.player.isBot) || null;
      driven.forEach((a) => this.think(a, dt));
    }

    think(actor, dt) {
      const s = actor.body, m = this.mind(actor), host = this.game.host;
      ['jump', 'punch', 'special', 'use'].forEach((k) => {
        if (m.hold[k] <= 0) return;
        m.hold[k] -= dt;
        if (m.hold[k] <= 0) host.setButton(actor.player, k, false);
      });
      const out = { x: 0, z: 0, grab: false, haul: false };
      this.turn = 0;
      if (!s.ko) {
        const key = s.floor + '/' + this.stepNumber(s);
        if (key !== m.step) {
          m.step = key; m.go = m.charged = m.via = m.ready = false; m.waited = 0;
        }
        m.waited += dt;
        const step = this.floors[s.floor].steps[this.stepNumber(s)];
        if (s.ledge) this.onLedge(actor, m, out, dt);
        else if (!s.grounded) this.inAir(actor, m, out, step);
        else if (s.carry && !s.carry.def.key && step.do !== 'boss') this.press(actor, 'use', 0.1); // no use for it here
        else if (!s.vault && !this.reflex(actor, m, out, step) && !this.helpOverWall(actor, m, out) && !this.stayWithHuman(actor, m, out) && !this.leaveIsland(actor, m, out, step)) {
          this.turn = step.turn || 0;
          this[step.do](actor, m, out, step);
          const w = TH.turns.toWorld(out.x, out.z, this.turn);
          out.x = w[0]; out.z = w[1];
          this.turn = 0;
        }
        this.watchFeet(actor, m, out, dt);
        this.maybeSpecial(actor, m, dt);
      }
      host.stickToWorld(actor.player, clamp(out.x, -1, 1), clamp(out.z, -1, 1));
      host.setButton(actor.player, 'grab', out.grab);
      if (m.hold.use <= 0) host.setButton(actor.player, 'use', out.haul);
    }

    press(actor, action, seconds) {
      const m = this.mind(actor);
      if (m.hold[action] > 0) return;
      m.hold[action] = seconds;
      this.game.host.setButton(actor.player, action, true);
    }

    // ---- shared moves (coordinates are in the current heading) ----

    lane(actor, width) {
      const all = this.game.actors;
      return (all.indexOf(actor) - (all.length - 1) / 2) * (width === undefined ? 1 : width);
    }

    // Steers towards a spot. Returns the distance left.
    head(actor, out, x, z, stop) {
      const s = this.seen(actor.body), dx = x - s.x, dz = z - s.z, d = Math.hypot(dx, dz);
      if (d <= (stop || 0.15)) return d;
      const icy = actor.body.ground && actor.body.ground.grip < 1; // brake earlier on ice
      const speed = clamp(d / (icy ? 2 : 0.7), icy ? 0.12 : 0.22, 1);
      out.x = dx / d * speed;
      out.z = dz / d * speed;
      return d;
    }

    leap(actor, m, x, z, top) {
      m.aim = TH.turns.toWorld(x, z, this.turn);
      m.aimTop = top || 0;
      this.press(actor, 'jump', 0.45);
    }

    // Stay close enough for the tether, and never run ahead of the human.
    mayAdvance(actor) {
      const s = actor.body, mine = this.rank(s), z = this.seen(s).z;
      if (this.human && this.rank(this.human.body) <= mine && this.seen(this.human.body).z > z + 0.8) return false;
      return !this.team.some((a) => a !== actor && this.rank(a.body) <= mine && flat(a.body, s) > 3.8 &&
        (a.body.floor < s.floor || this.seen(a.body).z > z + 2));
    }

    inAir(actor, m, out, step) {
      const s = actor.body;
      const holder = this.game.world.tethers.map((t) => (t.a === s ? t.b : t.b === s ? t.a : null))
        .find((mate) => mate && mate.supported && mate.y > s.y + 1);
      const dangling = Boolean(holder);
      m.hangs = dangling ? (m.hangs || 0) + 1 / 60 : 0;
      if (m.hangs > 0.5) { m.aim = [holder.x, holder.z]; m.aimTop = holder.y; } // the jump failed: up to whoever holds the rope
      const aim = m.aim || (step.to ? TH.turns.toWorld(step.to[0], step.to[1], step.turn) : [s.x, s.z]);
      this.head(actor, out, aim[0], aim[1], 0.35);
      out.grab = !s.carry && s.vy < 2 && (s.y < m.aimTop - 0.05 || (dangling && s.airTime > 0.9));
      if (s.carry && dangling && s.airTime > 1.2) out.grab = true; // drop it and save yourself
    }

    onLedge(actor, m, out, dt) {
      out.grab = true;
      m.ledgeFor += dt;
      if (m.ledgeFor > 0.22) { m.ledgeFor = 0; this.press(actor, 'jump', 0.2); }
    }

    // Walking but not getting anywhere: hop over whatever is in the way.
    watchFeet(actor, m, out, dt) {
      const s = actor.body;
      const trying = Math.hypot(out.x, out.z) > 0.6 && s.grounded && !s.anchored;
      m.slowFor = trying && Math.hypot(s.vx, s.vz) < 1.4 ? m.slowFor + dt : 0;
      if (m.slowFor > 0.35) {
        m.slowFor = 0;
        m.aim = [s.x + out.x * 2, s.z + out.z * 2];
        m.aimTop = -99;
        this.press(actor, 'jump', 0.45);
      }
    }

    maybeSpecial(actor, m, dt) {
      m.specialWait -= dt;
      if (m.specialWait > 0 || actor.player.cooldownLeft > 0) return;
      m.specialWait = 0.12;
      if (TH.skills[actor.player.character.skill].wants(this.game, actor)) this.press(actor, 'special', 0.1);
    }

    // Solo Mode: the human is still below a wall that I am already on top of. Wait at the
    // edge right above them, hold on, and haul the moment they jump. Waiting further back
    // would drag them about on the rope.
    helpOverWall(actor, m, out) {
      const h = this.human && this.human.body, s = actor.body;
      if (!h || this.human === actor || h.ko || s.carry || h.floor >= s.floor) return false;
      if (!this.game.world.tethers.some((t) => (t.a === s && t.b === h) || (t.b === s && t.a === h))) return false;
      const below = this.floors[h.floor], wall = below.steps[this.stepNumber(h)];
      if (!wall || wall.do !== 'wall' || this.floors[s.floor] !== this.floors[h.floor + 1]) return false;
      const spot = TH.turns.toWorld(wall.x, wall.at - 1.6, wall.turn);
      if (this.travel(actor, out, spot[0], spot[1], 0.5) > 0.6) return true;
      out.x = out.z = 0;
      out.grab = true;
      return true;
    }

    // Solo Mode: when the human wanders off the route, keep them company.
    stayWithHuman(actor, m, out) {
      const h = this.human && this.human.body, s = actor.body;
      if (!h || this.human === actor || this.rank(h) > this.rank(s) || flat(h, s) < 4.2) return false;
      const step = this.floors[s.floor].steps[this.stepNumber(s)];
      if (step.do === 'sling' || s.carry) return false;
      if (step.do === 'fetch' && !h.carry && m.waited >= 6) return false; // off to get the item myself
      const d = this.travel(actor, out, h.x, h.z, 2.6);
      // Open air ahead and the human beyond it: jump after them.
      const ax = s.x + out.x * 0.7, az = s.z + out.z * 0.7;
      if (d > 2.6 && h.supported && this.game.world.floorBelow(ax, s.y + 0.6, az) === null) {
        if (d < 6.6) { m.aim = [h.x, h.z]; m.aimTop = h.y; this.press(actor, 'jump', 0.45); } else out.x = out.z = 0;
      }
      return true;
    }

    // Dragged onto a side island by the tether: the route goes on from the main floor.
    leaveIsland(actor, m, out, step) {
      const s = actor.body, island = s.ground;
      if (step.do === 'fetch' || !island || !island.def || !island.def.branch) return false;
      const floor = this.floors[island.def.floor], odd = floor.turn & 1;
      const hx = (odd ? floor.length : floor.w) / 2 - 1.2, hz = (odd ? floor.w : floor.length) / 2 - 1.2;
      const x = clamp(s.x, floor.x - hx, floor.x + hx), z = clamp(s.z, floor.z - hz, floor.z + hz);
      const dx = x - s.x, dz = z - s.z, d = Math.hypot(dx, dz) || 1;
      out.x = dx / d; out.z = dz / d;
      this.hopGap(actor, m, out, x, z, floor.top);
      return true;
    }

    // ---- things that come before the route (world coordinates) ----

    reflex(actor, m, out, step) {
      const game = this.game, s = actor.body;

      // Somebody hangs from my tether: stand still and haul.
      const hanging = !s.carry && game.world.tethers.some((t) => {
        const mate = t.a === s ? t.b : t.b === s ? t.a : null;
        const person = this.human && mate === this.human.body;
        return mate && !mate.supported && mate.y < s.y - 1 && mate.airTime > (person ? 0.15 : 0.6) && t.sling <= 0 &&
          !(mate.climbTo && mate.climbTo !== s); // already climbing to someone else
      });
      if (hanging) { out.haul = true; return true; }

      // A gust: feet on the ground until it has passed.
      if (!s.carry && !step.hurry && s.floor < this.floors.length && game.hazards.list.some((h) => h.kind === 'wind' && h.frozen <= 0 &&
        (h.force > 0.3 || (h.warning && h.quietLeft < 0.2)) && Math.abs(s.x - h.x) < h.def.half[0] && Math.abs(s.z - h.z) < h.def.half[1] && Math.abs(s.y - h.y) < 2)) {
        const hunted = game.hazards.list.some((h) => h.kind === 'stalker' && h.state === 'hunt' && flat(h, s) < 3);
        if (!hunted) { out.grab = true; return true; }
      }

      // Out of the way of something that runs or dives. World coordinates.
      for (const h of game.hazards.list) {
        if (h.gone || h.frozen > 0 || flat(h, s) > 12 || Math.abs(h.home[1] - s.y) > 1.5) continue;
        if (h.kind === 'charger' && (h.mode === 'aim' || h.mode === 'go')) {
          const dx = s.x - h.x, dz = s.z - h.z, along = dx * h.dir[0] + dz * h.dir[1], side = dx * h.dir[1] - dz * h.dir[0];
          if (along > 0 && Math.abs(side) < 1.5) { const k = side < 0 ? -1 : 1; this.dodge(actor, out, h.dir[1] * k, -h.dir[0] * k); return true; }
        }
        if (h.kind === 'flyer' && h.land && flat(h.land, s) < 1.4) {
          const d = flat(h.land, s) || 1; this.dodge(actor, out, (s.x - h.land.x) / d || 1, (s.z - h.land.z) / d); return true;
        }
      }

      const near = game.hazards.list.filter((h) => !h.gone && Math.abs(h.y - s.y) < 1.6 && flat(h, s) < 12);
      const goal = step.to ? TH.turns.toWorld(step.to[0], step.to[1], step.turn) : null;
      const duck = () => { m.aim = goal || [s.x, s.z]; m.aimTop = -99; this.press(actor, 'jump', 0.45); };
      for (const h of near) {
        if (h.frozen > 0) continue;
        if (h.kind === 'sweeper') { // jump just before the bar arrives
          const d = flat(s, h);
          if (d > h.reach + 0.7) continue;
          const spin = h.def.spin, angle = Math.atan2(s.x - h.x, s.z - h.z);
          let lead = ((angle - h.yaw) * Math.sign(spin)) % Math.PI;
          if (lead < 0) lead += Math.PI;
          if (lead < 0.56 / Math.max(0.8, d) + 0.16 * Math.abs(spin)) duck();
        }
        if (h.kind === 'laser' && h.def.by) { // the low beam that travels
          const d = h.def.dir, dx = s.x - h.x, dz = s.z - h.z, off = dx * d[1] - dz * d[0], way = off < 0 ? -1 : 1;
          const closing = -way * ((s.vx - h.vx) * d[1] - (s.vz - h.vz) * d[0]); // how fast the gap shrinks
          if (Math.abs(dx * d[0] + dz * d[1]) < h.def.half && Math.abs(off) - 0.46 < Math.max(0.35, closing * 0.22)) {
            // Over it, and to the other side.
            m.aim = goal && closing < 6 ? [s.x - way * d[1] * 2.4, s.z + way * d[0] * 2.4] : goal || [s.x, s.z];
            m.aimTop = -99;
            this.press(actor, 'jump', 0.45);
          }
        }
        if (h.kind === 'hopper' && h.landsIn > 0 && h.landsIn < 0.28 && flat(s, h.land || h) < h.ring + 0.6) duck();
      }
      for (const shot of game.hazards.shots) {
        const dx = s.x - shot.x, dz = s.z - shot.z, along = dx * shot.vx + dz * shot.vz, v = Math.hypot(shot.vx, shot.vz);
        const side = Math.abs(dx * shot.vz - dz * shot.vx) / v;
        if (Math.abs(shot.y - s.y - 0.5) < 0.9 && along > 0 && side < 0.75 && along / v < v * 0.34) duck();
      }

      // Close enemy: face it and punch.
      const foe = near.filter((h) => h.punchable && !h.calm && Math.abs(h.y - s.y) < 1 && flat(h, s) < 2.1 && this.clearLine(s, h))
        .sort((a, b) => flat(a, s) - flat(b, s))[0];
      if (foe && !s.carry && !step.hurry) {
        const dx = foe.x - s.x, dz = foe.z - s.z, d = Math.hypot(dx, dz) || 1;
        out.x = dx / d * 0.25; out.z = dz / d * 0.25;
        if (d < 1.75 && (dx * s.faceX + dz * s.faceZ) / d > 0.7 && s.punchWait <= 0) this.press(actor, 'punch', 0.1);
        return true;
      }

      // Knocked-out teammate: go and help.
      const down = game.actors.find((a) => a.body.ko && a.body.grounded && Math.abs(a.body.y - s.y) < 1.2 && flat(a.body, s) < 9);
      if (down && !step.hurry) {
        const helper = this.team.filter((a) => a.body.grounded && a !== this.human)
          .sort((a, b) => flat(a.body, down.body) - flat(b.body, down.body))[0];
        if (helper === actor) {
          if (s.carry) this.press(actor, 'use', 0.1);
          if (flat(down.body, s) < 1.1) out.grab = true;
          else if (!this.waitForVent(actor, out, down.body.x, down.body.z)) {
            this.travel(actor, out, down.body.x, down.body.z, 0.9);
            this.hopGap(actor, m, out, down.body.x, down.body.z, down.body.y);
          }
          return true;
        }
      }

      // I crossed a slingshot gap and the next one has not: hold the far end.
      const all = game.actors, at = all.indexOf(actor);
      for (const mate of [all[at - 1], all[at + 1]]) {
        if (!mate || mate.body.ko || mate.body.floor >= s.floor) continue;
        const steps = this.floors[mate.body.floor].steps, last = steps[steps.length - 1];
        if (last.do !== 'sling' || mate.body.floor !== s.floor - 1) continue;
        const w = TH.turns.toWorld(last.x + this.lane(actor, 0.9), last.end - 0.75, last.turn);
        if (this.head(actor, out, w[0], w[1], 0.3) < 0.35) out.grab = true;
        return true;
      }
      return false;
    }

    // Steps aside, the other way round when there is no floor on that side.
    dodge(actor, out, x, z) {
      const s = actor.body, safe = (k) => this.game.world.floorBelow(s.x + x * k, s.y + 0.6, s.z + z * k) !== null;
      const k = safe(1.1) ? 1 : safe(-1.1) ? -1 : 0;
      if (!k) { this.press(actor, 'jump', 0.3); return; }
      out.x = x * k; out.z = z * k;
    }

    clearLine(a, b) {
      const mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2;
      return !this.game.world.near.some((o) => o.def.look === 'mazewall' &&
        Math.abs(o.x - mx) < o.ex + 0.05 && Math.abs(o.z - mz) < o.ez + 0.05 && a.y + 0.8 < o.top);
    }

    // Jumps when the way to (x, z) leads over open air.
    hopGap(actor, m, out, x, z, top) {
      const s = actor.body;
      const ax = s.x + out.x * 0.55, az = s.z + out.z * 0.55;
      if (Math.hypot(out.x, out.z) < 0.5 || this.game.world.floorBelow(ax, s.y + 0.6, az) !== null) return;
      m.aim = [x, z]; m.aimTop = top;
      this.press(actor, 'jump', 0.45);
    }

    // Stops in front of a vent that is about to burst. World coordinates.
    waitForVent(actor, out, goalX, goalZ) {
      const s = actor.body, gx = goalX - s.x, gz = goalZ - s.z, far = Math.hypot(gx, gz) || 1;
      for (const v of this.game.hazards.list) {
        if (v.kind === 'laser' && !v.def.by && Math.abs(v.home[1] - s.y) < 1.5) {
          const d = v.def.dir, off = (s.x - v.x) * d[1] - (s.z - v.z) * d[0], side = (s.x - v.x) * d[0] + (s.z - v.z) * d[1];
          const want = (goalX - v.x) * d[1] - (goalZ - v.z) * d[0];
          if (Math.abs(side) > v.def.half + 0.3 || off * want > 0 || Math.abs(off) > 1.9) continue; // not in my way
          if (v.quietLeft > 0.62 || (Math.abs(off) < 0.5 && v.quietLeft > 0)) continue;
          // Stop in front of it, and step back when too close.
          const back = Math.abs(off) < 0.95 ? 1 : 0, k = off < 0 ? -1 : 1;
          out.x = d[1] * k * back; out.z = -d[0] * k * back;
          return true;
        }
        if (v.kind !== 'vent' || Math.abs(v.y - s.y) > 1.5) continue;
        const dx = v.x - s.x, dz = v.z - s.z;
        const along = (dx * gx + dz * gz) / far, side = Math.abs(dx * gz - dz * gx) / far;
        const edge = v.def.radius + 0.35;
        if (side > edge + 0.6 || along > edge + 0.8) continue;
        if (Math.hypot(dx, dz) < edge) {          // inside: just get out
          out.x = gx / far; out.z = gz / far;
          return true;
        }
        if (along < 0) continue;
        if (v.quietLeft < 0.95) { out.x = out.z = 0; return true; }
      }
      return false;
    }

    // ---- grids ----

    cellOf(g, s) {
      let best = 0, far = Infinity;
      g.at.forEach((p, i) => { const d = Math.abs(p[0] - s.x) + Math.abs(p[1] - s.z); if (d < far) { far = d; best = i; } });
      return best;
    }

    pathIn(g, from, to) {
      const before = {}, queue = [from];
      before[from] = from;
      while (queue.length) {
        const c = queue.shift();
        if (c === to) break;
        g.links[c].forEach((n) => { if (before[n] === undefined) { before[n] = c; queue.push(n); } });
      }
      if (before[to] === undefined) return null;
      const path = [];
      for (let c = to; c !== from; c = before[c]) path.unshift(c);
      return path;
    }

    // Walks to a world position, along the corridors when standing in a maze.
    travel(actor, out, x, z, stop) {
      const s = actor.body, floor = this.floors[s.floor], keep = this.turn;
      this.turn = 0;
      let d;
      const g = floor.grid;
      const inside = g && Math.abs(x - floor.x) < g.cols * g.cell && Math.abs(z - floor.z) < g.rows * g.cell;
      if (inside) {
        const from = this.cellOf(g, s), to = this.cellOf(g, { x: x, z: z });
        const path = from === to ? [] : this.pathIn(g, from, to);
        if (path && path.length) {
          // Cut the corner once the next cell is open in a straight line.
          const p = g.at[path[0]], here = g.at[from];
          const dx = p[0] - here[0], dz = p[1] - here[1];
          const off = Math.abs(dx) > Math.abs(dz) ? Math.abs(s.z - here[1]) : Math.abs(s.x - here[0]);
          if (off > 0.75) this.head(actor, out, here[0], here[1], 0.1);
          else this.head(actor, out, p[0], p[1], 0.1);
          d = path.length * g.cell;
        }
      }
      if (d === undefined) d = this.head(actor, out, x, z, stop);
      this.turn = keep;
      if (keep) { const l = local(out.x, out.z, keep); out.x = l[0]; out.z = l[1]; }
      return d;
    }

    // ---- route steps (heading coordinates) ----

    // Runs a maze or a field of falling tiles to its exit cell.
    cross(actor, m, out, step) {
      const s = actor.body, floor = this.floors[s.floor], g = floor.grid, exit = g.at[g.outCell];
      if (!step.hurry) {
        const path = this.pathIn(g, this.cellOf(g, s), g.outCell) || [];
        const ahead = this.team.some((a) => a !== actor && a.body.floor <= s.floor && flat(a.body, s) > 3.4 &&
          (a.body.floor < s.floor || (this.pathIn(g, this.cellOf(g, a.body), g.outCell) || []).length > path.length));
        if (ahead || (this.human && this.human.body.floor <= s.floor && (this.pathIn(g, this.cellOf(g, this.human.body), g.outCell) || []).length > path.length)) return;
        this.travel(actor, out, exit[0], exit[1], 0.2);
        return;
      }
      const world = this.game.world;
      const tile = (c) => world.solids.find((b) => b.def.floor === s.floor && b.def.cell === c);
      const path = this.pathIn(g, this.cellOf(g, s), g.outCell);
      if (!path || !path.length) { this.travel(actor, out, exit[0], exit[1], 0.2); return; }
      const there = tile(path[0]);
      const gone = !there || there.gone || (there.fuse !== null && there.fuse < 0.3);
      if (gone) { // the next tile has fallen: leap to the first one that is still there
        const next = path.slice(1, 3).find((c) => { const t = tile(c); return t && !t.gone && !(t.fuse !== null && t.fuse < 0.5); });
        if (next !== undefined) {
          const p = local(g.at[next][0], g.at[next][1], this.turn);
          this.head(actor, out, p[0], p[1]);
          this.leap(actor, m, p[0], p[1], floor.top);
          return;
        }
      }
      const p = local(g.at[path[0]][0], g.at[path[0]][1], this.turn);
      this.head(actor, out, p[0] + this.lane(actor, 0.25), p[1], 0.1);
    }

    lesson(actor, m, out, step) {
      const s = actor.body, l = this.seen(s), f = this.floors[s.floor];
      const spot = local(f.x, f.z, this.turn);
      const there = this.head(actor, out, spot[0] + this.lane(actor, 1.3), spot[1] + 0.6, 0.3) < 0.6;
      if (!there || l.z === undefined || this.game.lessonDone(step.id, actor)) return;
      m.lessonWait -= 1 / 60;
      if (m.lessonWait > 0) return;
      if (step.action === 'grab') { out.grab = true; return; }
      m.lessonWait = 0.8;
      this.press(actor, step.action, 0.12);
    }

    // Brings the item to its plate.
    fetch(actor, m, out, step) {
      const s = actor.body, world = this.game.world;
      const item = this.solid(step.plate + '-item');
      if (s.carry && s.carry !== item) { this.press(actor, 'use', 0.1); return; } // wrong thing in hand
      const plate = world.plates.find((p) => p.id === step.plate);
      const floor = this.floors[s.floor];
      const go = (x, z, y) => {
        // Over to the side island and back.
        const d = this.travel(actor, out, x, z, 0.5);
        const w = TH.turns.toWorld(out.x, out.z, this.turn);
        this.hopGap(actor, m, { x: w[0], z: w[1] }, x, z, y);
        return d;
      };
      const busy = this.human && (this.human.body.carry || m.waited < 6);
      const able = (a) => a && a !== this.human && !a.body.ko && a.body.floor === s.floor;
      if (!able(this.workers[step.plate])) {
        this.workers[step.plate] = this.team.filter(able).sort((a, b) => flat(a.body, item) - flat(b.body, item))[0];
      }
      const worker = item.held ? this.game.actors.find((a) => a.body === item.held) : this.workers[step.plate];
      if (worker === actor && !busy) {
        if (s.carry) {
          const p = plate.at;
          if (go(p[0], p[2], p[1]) < 1.4 && flat(s, { x: p[0], z: p[2] }) < 1.4) this.press(actor, 'use', 0.1);
        } else {
          go(item.x, item.z, item.y - 0.4);
          if (flat(s, item) < 1.3) this.press(actor, 'use', 0.1);
        }
        return;
      }
      // Everyone else keeps the tether loose without getting in the way.
      const lead = this.human ? this.human.body : worker ? worker.body : item;
      if (flat(s, lead) < 3.2) return;
      if (floor.grid) { this.travel(actor, out, lead.x, lead.z, 2.4); return; }
      const c = local(floor.x, floor.z, this.turn), l = this.seen(lead);
      const half = (floor.turn ^ this.turn) & 1;
      const hw = (half ? floor.length : floor.w) / 2 - 1, hl = (half ? floor.w : floor.length) / 2 - 1;
      const tx = clamp(l.x, c[0] - hw, c[0] + hw) + this.lane(actor, 0.4), tz = clamp(l.z + this.lane(actor, 0.9), c[1] - hl, c[1] + hl);
      this.head(actor, out, tx, tz, 0.5);
      // From the side island that means a jump, not a walk into the gap.
      const w = TH.turns.toWorld(out.x, out.z, this.turn), t = TH.turns.toWorld(tx, tz, this.turn);
      this.hopGap(actor, m, { x: w[0], z: w[1] }, t[0], t[1], floor.top);
    }

    walk(actor, m, out, step) {
      const s = this.seen(actor.body), lane = this.lane(actor, step.lane);
      const goal = TH.turns.toWorld(step.to[0] + lane, step.to[1], this.turn);
      if (this.ventAhead(actor, out, goal)) return;
      if (!this.mayAdvance(actor)) return;
      if (step.via && !m.via) {
        if (this.head(actor, out, step.via[0], step.via[1], 0.3) < 0.8 || s.z < step.via[1]) m.via = true;
        return;
      }
      this.head(actor, out, step.to[0] + lane, step.to[1]);
    }

    ventAhead(actor, out, goal) {
      const w = { x: 0, z: 0 };
      if (!this.waitForVent(actor, w, goal[0], goal[1])) return false;
      const l = local(w.x, w.z, this.turn);
      out.x = l[0]; out.z = l[1];
      return true;
    }

    // Everybody still on my floor is close to the edge.
    gathered(actor, edge, reach) {
      const s = actor.body;
      return this.behind(s).every((a) => a.body.floor === s.floor && this.seen(a.body).z < edge + reach);
    }

    waitingHuman(actor) {
      return this.human && this.human !== actor && this.rank(this.human.body) <= this.rank(actor.body) ? this.human.body : null;
    }

    jump(actor, m, out, step) {
      const s = this.seen(actor.body), lane = this.lane(actor, step.lane);
      if (!m.go) {
        const human = this.waitingHuman(actor);
        if (human) m.go = human.floor === actor.body.floor && this.seen(human).z < step.edge + (step.free ? 2.6 : step.run ? step.near - 0.5 : 0.7);
        else if (step.free) m.go = !this.team.some((a) => a.body.floor < actor.body.floor && flat(a.body, actor.body) > 4.6);
        else m.go = this.gathered(actor, step.edge, step.near + 1.9);
        // The human may already be in the air or across.
        if (human && !human.grounded && this.seen(human).z < step.edge) m.go = true;
        if (!m.go && this.ventAhead(actor, out, TH.turns.toWorld(step.x, step.edge, this.turn))) return;
        this.head(actor, out, step.x + lane, step.edge + step.near, 0.2);
        return;
      }
      if (!step.free && (m.pause -= 1 / 60) > 0) return;
      const x = step.to[0] + lane, z = step.to[1];
      this.head(actor, out, x, z);
      if (s.z < step.edge + 0.5) this.leap(actor, m, x, z, step.rise);
    }

    wall(actor, m, out, step) {
      const waiting = this.behind(actor.body), lane = step.x + this.lane(actor, 1.1);
      m.ready = this.head(actor, out, lane, step.at + 0.5, 0.2) < 0.45;
      if (!m.ready) return;
      out.x = 0; out.z = -0.06;
      const human = this.waitingHuman(actor);
      let now;
      if (human) now = human.jumpAge < 0.15 && human.vy > 0;
      else if (waiting.length < 2) now = m.waited > 0.5;      // a teammate is up there: climb the tether
      else now = waiting.every((a) => this.mind(a).ready && a.body.grounded && a.body.jumpAge > 0.4);
      if (!now) return;
      (human || waiting.length < 2 ? [actor] : waiting).forEach((a) =>
        this.leap(a, this.mind(a), step.x + this.lane(a, 1.1), step.at - 1.2, step.rise));
    }

    break(actor, m, out, step) {
      const s = this.seen(actor.body);
      const blocks = this.game.world.solids.filter((b) => b.def.breakable && flat(b, actor.body) < 16 && Math.abs(this.seen(b).z - step.at) < 1)
        .map((b) => ({ b: b, x: this.seen(b).x }));
      const open = blocks.find((k) => k.b.gone);
      if (open) {
        if (Math.abs(s.x - open.x) > 0.9 && s.z > step.at + 0.6) this.head(actor, out, open.x, step.at + 1.4);
        else this.head(actor, out, open.x + this.lane(actor, 0.3), step.end - 1);
        return;
      }
      const target = blocks[Math.floor(blocks.length / 2)];
      const first = this.behind(actor.body).filter((a) => a !== this.human)[0];
      if (first !== actor) { this.head(actor, out, target.x + this.lane(actor, 1.3), step.at + 2.4); return; }
      if (this.head(actor, out, target.x, step.at + 1.15, 0.2) < 0.8) {
        out.x = 0; out.z = -0.1;
        if (actor.body.punchWait <= 0 && s.faceZ < -0.8) this.press(actor, 'punch', 0.1);
      }
    }

    sling(actor, m, out, step) {
      const body = actor.body, s = this.seen(body), all = this.game.actors;
      const over = this.team.filter((a) => a.body.floor > body.floor);
      const at = all.indexOf(actor), mid = step.x;

      if (over.length) {
        // The far side has a hand for whoever is tied to it. Others wait their turn.
        const hand = [all[at - 1], all[at + 1]].find((a) => a && over.includes(a) && a.body.supported);
        if (!hand) { this.head(actor, out, mid + this.lane(actor, 1.2), step.edge + 0.5); return; }
        const held = hand === this.human || hand.body.anchored;
        if (!m.go) {
          m.go = held && m.waited > 0.4 && s.z < step.edge + 1.6;
          this.head(actor, out, mid + this.lane(actor, 0.9), step.edge + 1.1);
          return;
        }
        this.head(actor, out, mid + this.lane(actor, 0.9), step.end - 2);
        if (s.z < step.edge + 0.45) this.leap(actor, m, mid + this.lane(actor, 0.9), step.end - 1.6, step.rise);
        return;
      }

      let runner = all[0], anchor = all[1];
      if (this.human) {
        const h = this.human.body;
        const helps = h.grab && h.grounded && this.seen(h).z < step.edge + 2.4;
        runner = helps ? actor : this.human;
        anchor = helps ? this.human : actor;
      }
      if (actor === anchor) {
        if (this.head(actor, out, mid + 1, step.edge + 0.55, 0.2) < 0.35) out.grab = true;
        return;
      }
      if (actor !== runner) { this.head(actor, out, mid + 2.6 + (at - 2) * 1.2, step.edge + 1.2); return; }
      if (!anchor || !anchor.body.anchored) { this.head(actor, out, mid - 0.5, step.edge + 3); return; }
      const tether = this.game.world.tethers.find((t) => (t.a === body && t.b === anchor.body) || (t.b === body && t.a === anchor.body));
      out.x = clamp(mid - 0.5 - s.x, -0.3, 0.3);
      if (!m.charged) {
        out.z = 1;
        m.charged = tether.tension > 0.86 || s.z > step.back;
        return;
      }
      out.z = -1;
      if (s.z < step.edge + 0.55) {
        if (Math.hypot(body.vx, body.vz) > 7.6) this.leap(actor, m, mid - 0.5, step.end - 1.2, step.rise);
        else m.charged = false;                  // too slow, take another run
      }
    }

    ride(actor, m, out, step) {
      const body = actor.body, s = this.seen(body), boat = this.solid(step.on), b = this.seen(boat);
      const lane = this.lane(actor, 0.75), half = boat.hz;
      const human = this.waitingHuman(actor);
      if (body.ground === boat) {
        const others = human ? human.ground === boat || this.seen(human).z < b.z - half : true;
        if (boat.along > 0.86 && others) m.go = true;
        if (!m.go) { this.head(actor, out, b.x + lane, b.z, 0.25); return; }
        this.head(actor, out, step.to[0] + lane * 0.5, step.to[1]);
        if (s.z < b.z - half + 0.55) this.leap(actor, m, step.to[0] + lane * 0.5, step.to[1], boat.top);
        return;
      }
      m.go = false;
      const ready = human ? human.ground === boat || (this.seen(human).z < step.edge + 0.4 && !human.grounded)
        : this.gathered(actor, step.edge, 2.6) || this.team.some((a) => a.body.ground === boat);
      if (!(boat.along < 0.14 && ready)) { this.head(actor, out, step.x + lane, step.edge + 1.3); return; }
      this.head(actor, out, b.x + lane, b.z);
      if (s.z < step.edge + 0.45) this.leap(actor, m, b.x + lane, b.z, boat.top);
    }

    spin(actor, m, out, step) {
      const body = actor.body, s = this.seen(body), lane = this.lane(actor, 0.5);
      if (!m.go) {
        const human = this.waitingHuman(actor);
        const together = human ? this.seen(human).z < step.hub[1] - 0.6 && !human.grounded
          : this.team.every((a) => a.body.floor >= body.floor && a.body.grounded);
        m.go = together && m.waited > 0.5 || Boolean(this.human && this.human.body.floor > body.floor);
        this.head(actor, out, step.hub[0] + lane, step.hub[1] + 0.3, 0.2);
        return;
      }
      this.head(actor, out, step.to[0] + lane, step.to[1]);
      if (s.z < step.hub[1] - 0.75) this.leap(actor, m, step.to[0] + lane, step.to[1], step.rise);
    }

    // Over the ladder, one behind the other.
    bridge(actor, m, out, step) {
      if (!this.mayAdvance(actor)) return;
      const s = this.seen(actor.body);
      if (s.z > step.edge + 0.6 && Math.abs(s.x - step.x) > 0.35) this.head(actor, out, step.x, step.edge + 1, 0.2);
      else this.head(actor, out, step.x, step.end - 1.5);
    }

    // Onto the jump pad, one at a time.
    spring(actor, m, out, step) {
      const body = actor.body, all = this.game.actors, human = this.waitingHuman(actor);
      const first = human || (all.find((a) => !a.body.ko && a.body.floor <= body.floor) || actor).body;
      if (body.carry) { this.press(actor, 'use', 0.1); return; }
      if (first !== body) { this.head(actor, out, step.pad[0] + this.lane(actor, 1.3), step.pad[1] + 2, 0.3); return; }
      m.aim = TH.turns.toWorld(step.to[0], step.to[1], this.turn);
      m.aimTop = step.rise;
      this.head(actor, out, step.pad[0], step.pad[1], 0.05);
    }

    // ---- puzzles ----

    memory(actor, m, out, step) {
      const p = this.game.puzzles.find(step.id), floor = this.floors[actor.body.floor], order = p.def.order;
      const worker = this.human || this.team.find((a) => a.body.floor === actor.body.floor);
      if (actor !== worker) { this.head(actor, out, floor.nearX + this.lane(actor, 1.2), floor.near - 1.3, 0.3); return; }
      const c = [0, 1].map((k) => p.def.pads.reduce((n, at) => n + at[k * 2] / 4, 0));
      const mid = local(c[0], c[1], this.turn), s = this.seen(actor.body);
      const shown = p.clock > 0.7 + order.length * 0.7;
      if (p.done === 0 && !shown) { this.head(actor, out, mid[0], mid[1], 0.2); return; }
      const at = p.def.pads[this.game.puzzles.expect(p)], goal = local(at[0], at[2], this.turn);
      const onPad = p.under.some((a) => a === actor);
      // Between two pads the way leads through the middle, so no other pad is touched.
      const near = Math.hypot(s.x - goal[0], s.z - goal[1]) < 1.6;
      if (!onPad && !near && Math.hypot(s.x - mid[0], s.z - mid[1]) > 0.5) this.head(actor, out, mid[0], mid[1], 0.2);
      else this.head(actor, out, goal[0], goal[1], 0.1);
    }

    // Walks to pad n through the middle of the square, so no other pad is touched.
    padWalk(actor, out, p, n) {
      const c = [0, 1].map((k) => p.def.pads.reduce((sum, at) => sum + at[k * 2] / 4, 0));
      const mid = local(c[0], c[1], this.turn), s = this.seen(actor.body);
      const at = p.def.pads[n], goal = local(at[0], at[2], this.turn);
      const near = Math.hypot(s.x - goal[0], s.z - goal[1]) < 1.6;
      if (!near && Math.hypot(s.x - mid[0], s.z - mid[1]) > 0.5) this.head(actor, out, mid[0], mid[1], 0.2);
      else this.head(actor, out, goal[0], goal[1], 0.1);
    }


    // Lanterns: the fewest pads to step on, worked out from the lights that are on.
    lanterns(actor, m, out, step) {
      const p = this.game.puzzles.find(step.id), floor = this.floors[actor.body.floor];
      const worker = this.human || this.team.find((a) => a.body.floor === actor.body.floor);
      if (actor !== worker) { this.head(actor, out, floor.nearX + this.lane(actor, 1.2), floor.near - 1.3, 0.3); return; }
      let best = 0;
      for (let mask = 1; mask < 16; mask++) {
        const on = p.on.slice();
        for (let n = 0; n < 4; n++) if (mask & (1 << n)) [n + 3, n, n + 1].forEach((k) => { on[k % 4] = 1 - on[k % 4]; });
        if (on.every((v) => v) && (!best || bits(mask) < bits(best))) best = mask;
      }
      if (!best) return;
      let n = 0;
      while (!(best & (1 << n))) n++;
      // A pad counts again only after stepping off it: through the middle and back.
      if (p.under[n] === actor) {
        const c = [0, 1].map((k) => p.def.pads.reduce((sum, at) => sum + at[k * 2] / 4, 0)), mid = local(c[0], c[1], this.turn);
        this.head(actor, out, mid[0], mid[1], 0.2);
        return;
      }
      this.padWalk(actor, out, p, n);
    }

    // Catch: run to the lit pad.
    catch(actor, m, out, step) {
      const p = this.game.puzzles.find(step.id), floor = this.floors[actor.body.floor];
      const worker = this.human || this.team.find((a) => a.body.floor === actor.body.floor);
      if (actor !== worker) { this.head(actor, out, floor.nearX + this.lane(actor, 1.2), floor.near - 1.3, 0.3); return; }
      this.padWalk(actor, out, p, p.target);
    }

    // Offbeat: the AI is told which pad is odd. It waits a moment first, as a person would.
    offbeat(actor, m, out, step) {
      const p = this.game.puzzles.find(step.id), floor = this.floors[actor.body.floor];
      const worker = this.human || this.team.find((a) => a.body.floor === actor.body.floor);
      if (actor !== worker) { this.head(actor, out, floor.nearX + this.lane(actor, 1.2), floor.near - 1.3, 0.3); return; }
      const c = [0, 1].map((k) => p.def.pads.reduce((sum, at) => sum + at[k * 2] / 4, 0));
      const mid = local(c[0], c[1], this.turn);
      if (p.clock < 2.4 && p.done === 0) { this.head(actor, out, mid[0], mid[1], 0.2); return; }
      if (p.under[p.odd] === actor) return;
      this.padWalk(actor, out, p, p.odd);
    }

    together(actor, m, out, step) {
      const p = this.game.puzzles.find(step.id), all = this.game.actors;
      let n = all.indexOf(actor);
      if (this.human && actor !== this.human) {
        const his = p.under.findIndex((a) => a === this.human);
        if (his < 0) return;
        n = (his + 1) % 4;
      }
      const goal = local(p.def.pads[n][0], p.def.pads[n][2], this.turn);
      this.head(actor, out, goal[0], goal[1], 0.15);
    }

    // ---- the big ones (world coordinates) ----

    boss(actor, m, out, step) {
      const s = actor.body, h = this.game.hazards.list.find((k) => k.def.id === step.id), floor = this.floors[s.floor];
      const go = (x, z, stop) => {
        const k = floor.w / 2 - 1.2, gx = clamp(x, floor.x - k, floor.x + k), gz = clamp(z, floor.z - k, floor.z + k);
        const dx = gx - s.x, dz = gz - s.z, d = Math.hypot(dx, dz);
        if (d <= (stop || 0.2)) return d;
        const l = local(dx / d * clamp(d / 0.7, 0.22, 1), dz / d * clamp(d / 0.7, 0.22, 1), this.turn);
        out.x = l[0]; out.z = l[1];
        return d;
      };
      const danger = this.game.hazards.bossDanger(h, s.x, s.z);
      if (danger && danger.jump) { m.aim = [s.x, s.z]; m.aimTop = -99; this.press(actor, 'jump', 0.45); return; }
      if (danger) {
        // Along the wall when the straight way out ends there.
        let x = danger.x, z = danger.z;
        if (Math.abs(s.x + x * 1.2 - floor.x) > floor.w / 2 - 0.9) { x = 0; z = z || 1; }
        if (Math.abs(s.z + z * 1.2 - floor.z) > floor.w / 2 - 0.9) { z = 0; x = x || 1; }
        go(s.x + x * 3, s.z + z * 3);
        return;
      }
      // Helpers first: the boss heals for each one that is left.
      const pest = !s.carry && this.game.hazards.list.filter((m) => m.def.minion === step.id && !m.gone && flat(m, s) < 3.2).sort((a, b) => flat(a, s) - flat(b, s))[0];
      if (pest) {
        const px = pest.x - s.x, pz = pest.z - s.z, pd = Math.hypot(px, pz) || 0.01;
        if (pd > 1.1) go(pest.x, pest.z, 0.9);
        else { const l = local(px / pd * 0.2, pz / pd * 0.2, this.turn); out.x = l[0]; out.z = l[1]; }
        if (pd < 1.5 && (px * s.faceX + pz * s.faceZ) / pd > 0.8 && s.punchWait <= 0) this.press(actor, 'punch', 0.1);
        return;
      }
      const dx = h.x - s.x, dz = h.z - s.z, far = Math.hypot(dx, dz) || 0.01;
      if (h.state === 'sleep') { if (this.mayAdvance(actor) || flat(h, s) > h.shape.wake + 0.5) go(h.x, h.z, h.shape.wake - 3); return; }
      const facing = (dx * s.faceX + dz * s.faceZ) / far > 0.9;
      const turnTo = () => { const l = local(dx / far * 0.2, dz / far * 0.2, this.turn); out.x = l[0]; out.z = l[1]; };
      if (s.carry) {
        if (far > 7) go(h.x, h.z, 6); else { turnTo(); if (facing && s.punchWait <= 0) this.press(actor, 'punch', 0.1); }
        return;
      }
      if (h.state === 'tired') {
        if (far > h.body + 1.35) go(h.x - dx / far * (h.body + 1), h.z - dz / far * (h.body + 1), 0.1);
        else { turnTo(); if (facing && s.punchWait <= 0) this.press(actor, 'punch', 0.1); }
        return;
      }
      // Somebody picks up a thing to throw, the others keep their distance.
      const toy = this.game.actors.indexOf(actor) === 0 && this.game.world.near.filter((b) => b.def.item && !b.def.key && !b.gone && flat(b, s) < 6 && flat(b, h) > 2.6).sort((a, b) => flat(a, s) - flat(b, s))[0];
      if (toy) { go(toy.x, toy.z, 0.6); if (flat(toy, s) < 1.3) this.press(actor, 'use', 0.1); return; }
      const lead = this.team[0].body;
      if (far < 4.2) go(s.x - dx / far * 2, s.z - dz / far * 2);
      else if (flat(lead, s) > 4) go(lead.x, lead.z, 3);
      else if (far > 6.5) go(h.x, h.z, 6);
    }

    goal(actor, m, out, step) {
      if (!this.human && !this.mayAdvance(actor)) return;
      this.head(actor, out, step.to[0] + this.lane(actor, 0.8), step.to[1], 0.25);
    }
  }

  TH.BotPilot = BotPilot;
})();
