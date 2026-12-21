/*
 * Tethered High - hazards
 *
 * Described in the stage data:
 *   { kind: 'bot',     from: [x,y,z], to: [x,y,z], speed }          patrols, can be punched away
 *   { kind: 'vent',    at: [x,y,z], radius, on, off, phase }        bursts on a timer, warns first
 *   { kind: 'sweeper', at: [x,y,z], reach, spin }                   turning bar to jump over
 *   { kind: 'chaser',  at: [x,y,z], speed }                         runs after the nearest student
 *   { kind: 'hopper',  at: [x,y,z], rest }                          leaps at students, shock ring on landing
 *   { kind: 'turret',  at: [x,y,z], dir: [x,z], every, phase }      shoots straight across the floor
 *   { kind: 'flyer',   at: [x,y,z], rest }                          hovers, then dives at a student
 *   { kind: 'charger', at: [x,y,z], speed }                         lowers its head, then runs straight on
 *   { kind: 'wind',    at: [x,y,z], half: [x,z], dir: [x,z], power, on, off, phase }  gusts that push sideways
 *   { kind: 'laser',   at: [x,y,z], dir: [x,z], half, on, off, phase }   curtain of beams on a timer, warns first
 *                      with by: [x,z], speed instead of on/off: one low beam that travels, jump over it
 *   { kind: 'stalker', at: [x,y,z], floor, until, speed, lag }      follows the team's own path and cannot be beaten
 *   { kind: 'boss',    at: [x,y,z], boss, id, floor, hp }           the big ones, see bosses.js
 *                      with mini: true, skin, role, half: a mini-boss, a giant small creature
 *   "minion: id" on a chaser: a helper that waits out of sight until that boss calls it
 * "skin" names the creature that is drawn. All but vents, sweepers and bosses can be
 * punched, and thrown things knock them over too.
 *
 * Every hazard keeps its own clock, so skills can slow or freeze it.
 */
(function () {
  'use strict';

  const TH = window.TetheredHigh;
  const WARNING = 0.7;
  const BOT = { radius: 0.5, damage: 12, stun: 2.5, push: 8, back: 9 };
  const VENT = { damage: 15, height: 2.6 };
  const CHASER = { radius: 0.5, damage: 12, sight: 8.5, push: 7 };
  const HOPPER = { radius: 0.55, damage: 12, sight: 9, air: 0.75, high: 2.4, ring: 1.9, push: 6 };
  const TURRET = { radius: 0.5, speed: 7.5, damage: 10, stun: 4 };
  const FLYER = { radius: 0.55, high: 2.1, aim: 0.75, dive: 0.38, sight: 9, damage: 10, push: 6 };
  const CHARGER = { radius: 0.6, sight: 10, tell: 0.85, damage: 14, push: 9, tired: 1.5 };
  const LASER = { damage: 40, warn: 0.75, thick: 0.46, high: 2.6, low: 0.36, push: 8 };
  const WIND = { warn: 0.9, rise: 0.3, fall: 0.45, tall: 6 };
  const STALKER = { radius: 0.55, damage: 18, push: 7, shove: 1.3, rise: 1.6, gloat: 2.2, direct: 5.5 };
  const BAR = { damage: 10, height: 0.42, thick: 0.2 };
  const HELPER_HEALTH = 18;        // points of punches a boss's helper takes: two from most students

  const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

  class Hazard {
    constructor(def) {
      this.def = def;
      this.kind = def.kind;
      this.clock = 0;
      this.slow = 0;
      this.slowRate = 1;
      this.frozen = 0;
      this.stun = 0;
      this.gone = false;
      this.away = 0;
      this.vx = this.vy = this.vz = 0;
      const p = def.at || def.from;
      this.x = p[0]; this.y = p[1]; this.z = p[2];
      this.reach = def.reach || def.radius || 0;
      this.yaw = def.dir ? Math.atan2(def.dir[0], def.dir[1]) : 0;
      this.heading = 1;
      this.home = [p[0], p[1], p[2]];
      this.punchable = ['bot', 'chaser', 'hopper', 'turret', 'flyer', 'charger', 'stalker'].indexOf(def.kind) >= 0;
      this.ring = HOPPER.ring;
      this.land = null;            // hopper: where it will come down
      this.landsIn = 0;
      this.wait = 0.8 + (def.phase || 0);
      this.awake = true;
      this.mode = 'rest';          // flyer and charger: rest, aim, go, back
      if (def.kind === 'flyer') this.y += FLYER.high;
      if (def.kind === 'boss') this.setUpBoss(def);
      if (def.minion) { this.gone = true; this.away = Infinity; }
      this.force = 0;              // wind: 0 to 1 right now
      this.way = 1;                // wind: which side it blows to
      this.state = this.state || 'wait'; // stalker: wait, rise, hunt, sink, gone
      this.shoved = 0;
    }

    // True while touching it is harmless.
    get calm() {
      if (this.gone || this.frozen > 0 || this.stun > 0) return true;
      if (this.kind === 'stalker') return this.state !== 'hunt' || this.shoved > 0 || this.wait > 0;
      if (this.kind === 'laser') return !this.def.by && !this.burning;
      return this.kind === 'wind' || (this.kind === 'vent' && !this.burning);
    }

    // ---- vents, lasers and wind share this clock ----
    get cycle() { return this.def.on + this.def.off; }
    get moment() { return (this.clock + (this.def.phase || 0)) % this.cycle; } // quiet first, then the burst
    get burning() { return this.moment >= this.def.off; }
    get warning() { return !this.burning && this.def.off - this.moment < (this.kind === 'laser' ? LASER.warn : this.kind === 'wind' ? WIND.warn : WARNING); }
    get quietLeft() { return this.burning ? 0 : this.frozen > 0 ? this.frozen + this.def.off - this.moment : this.def.off - this.moment; }
  }

  class Hazards {
    constructor(game, defs) {
      this.game = game;
      this.list = (defs || []).map((d) => new Hazard(d));
      this.shots = [];             // { x, y, z, vx, vz, left }
    }

    // After a fall: whatever was hunting starts again behind the checkpoint.
    reset() {
      this.shots = [];
      this.trails = new Map();     // actor -> the path it walked, for stalkers
      const floors = this.game.floors, cp = this.game.checkpoint;
      this.list.forEach((h) => {
        if (h.kind !== 'stalker') return;
        h.base = Math.max(h.def.floor, cp);
        h.state = h.base >= h.def.until ? 'gone' : 'wait';
        h.prey = null; h.shoved = 0; h.wait = 0; h.step = 0; h.vx = h.vz = 0;
        if (h.base === h.def.floor) { h.x = h.home[0]; h.y = h.home[1]; h.z = h.home[2]; return; }
        const f = floors[h.base], back = TH.turns.toWorld(h.def.side * 0.6, 0.9, f.turn);
        h.x = f.start[0] + back[0]; h.y = f.top; h.z = f.start[2] + back[1];
      });
    }

    update(dt) {
      this.game.actors.forEach((a) => { a.body.windX = a.body.windZ = 0; });
      if (this.list.some((h) => h.kind === 'stalker' && h.state !== 'gone')) this.recordTrails();
      this.list.forEach((h) => {
        h.frozen = Math.max(0, h.frozen - dt);
        h.slow = Math.max(0, h.slow - dt);
        // Far-off hazards sleep, except the ones whose rhythm players can see coming.
        h.awake = this.game.actors.some((a) => Math.abs(a.body.x - h.x) < 32 && Math.abs(a.body.z - h.z) < 32);
        if (!h.awake && ['vent', 'sweeper', 'laser', 'wind', 'stalker'].indexOf(h.kind) < 0) return;
        const rate = (h.frozen > 0 ? 0 : h.slow > 0 ? h.slowRate : 1) * (1 - this.game.ease);
        this[h.kind](h, dt, rate);
      });
      this.moveShots(dt);
      this.thrownThings();
    }

    // Things thrown by students knock enemies over and hurt the big ones.
    thrownThings() {
      this.game.world.near.forEach((b) => {
        if (!b.thrown || b.gone) return;
        this.list.forEach((h) => {
          if (!b.thrown || h.gone || (!h.punchable && h.kind !== 'boss')) return;
          if (h.kind === 'stalker' && h.state !== 'hunt') return;
          const tall = h.kind === 'boss' ? 3 : 1.1, wide = h.kind === 'boss' ? h.body : 0.5;
          if (Math.hypot(h.x - b.x, h.z - b.z) > wide + b.hx + 0.25 || b.y < h.y - 0.4 || b.y > h.y + tall + 0.3) return;
          if (h.kind === 'boss') { if (!this.hitBoss(h, 0, true)) return; }
          else if (h.kind === 'stalker') { const v = Math.hypot(b.vx, b.vz) || 1; this.shove(h, b.vx / v, b.vz / v, 1.5); }
          else {
            const v = Math.hypot(b.vx, b.vz) || 1;
            h.vx = b.vx / v * 8; h.vz = b.vz / v * 8; h.vy = 3;
            h.stun = BOT.stun * 1.4; h.mode = 'rest'; h.land = null;
            if (h.kind === 'turret') h.vx = h.vz = h.vy = 0;
            if (h.def.minion) { h.gone = true; h.away = Infinity; h.hurt = 0; this.game.poof(h); }
          }
          this.game.impact(b.x, b.y, b.z);
          b.thrown = 0;
          b.vx *= -0.25; b.vz *= -0.25; b.vy = 3;
        });
      });
    }

    // Falling, being knocked around, coming back. Returns true while the hazard is
    // not in control of itself.
    tumble(h, dt) {
      const world = this.game.world;
      if (h.gone) {
        h.away -= dt;
        if (h.away <= 0) { // comes back to its post
          h.gone = false; h.stun = 0;
          h.x = h.home[0]; h.y = h.home[1]; h.z = h.home[2];
          h.vx = h.vy = h.vz = 0;
        }
        return true;
      }
      h.stun = Math.max(0, h.stun - dt);
      const pushed = Math.hypot(h.vx, h.vz) > 0.2;
      const floor = world.floorBelow(h.x, h.y + 0.4, h.z);
      if (floor === null || h.y > floor + 0.02) h.vy -= 24 * dt;
      h.y += h.vy * dt;
      if (floor !== null && h.y <= floor) { h.y = floor; h.vy = 0; }
      if (h.y < h.home[1] - 14) { h.gone = true; h.away = h.def.minion ? Infinity : 8; return true; }
      if (pushed || h.stun > 0) {
        h.x += h.vx * dt; h.z += h.vz * dt;
        const k = Math.exp(-(floor === null ? 0.2 : 3.2) * dt);
        h.vx *= k; h.vz *= k;
        return true;
      }
      return floor === null;
    }

    // Touching it hurts and throws the student back.
    touch(h, radius, damage, push) {
      if (h.calm) return false;
      let hit = false;
      this.game.actors.forEach((a) => {
        const s = a.body, dx = s.x - h.x, dz = s.z - h.z, far = Math.hypot(dx, dz) || 0.01;
        if (far > radius + 0.4 || s.y > h.y + 0.95 || s.y + 1.5 < h.y) return;
        hit = this.game.hurt(a, damage, dx / far * push, 4, dz / far * push) || hit;
      });
      return hit;
    }

    nearest(h, sight) {
      let best = null, far = sight;
      this.game.actors.forEach((a) => {
        const s = a.body, d = Math.hypot(s.x - h.x, s.z - h.z);
        if (!s.ko && Math.abs(s.y - h.home[1]) < 2.5 && d < far) { far = d; best = s; }
      });
      return best;
    }

    // Solid ground there, at the same height?
    footing(h, x, z) {
      const f = this.game.world.floorBelow(x, h.home[1] + 0.4, z);
      return f !== null && Math.abs(f - h.home[1]) < 0.3;
    }

    chaser(h, dt, rate) {
      const free = !this.tumble(h, dt);
      h.clock += dt * rate;
      h.wait -= dt * rate;
      if (free && rate > 0 && h.wait <= 0) {
        const prey = this.nearest(h, CHASER.sight);
        const gx = prey ? prey.x : h.home[0], gz = prey ? prey.z : h.home[2];
        const dx = gx - h.x, dz = gz - h.z, far = Math.hypot(dx, dz);
        h.running = far > 0.3;
        if (prey && !h.seen) this.game.sound(h.def.skin === 'zombie' ? 'moan' : 'growl', h);
        h.seen = Boolean(prey);
        if (h.running) {
          const step = h.def.speed * (prey ? 1 : 0.6) * rate * dt, nx = dx / far, nz = dz / far;
          if (this.footing(h, h.x + nx * 0.7, h.z + nz * 0.7)) { h.x += nx * step; h.z += nz * step; }
          h.yaw = Math.atan2(dx, dz);
        }
      } else h.running = false;
      if (this.touch(h, CHASER.radius, CHASER.damage, CHASER.push)) h.wait = 1.4; // gloats for a moment
    }

    hopper(h, dt, rate) {
      h.clock += dt * rate;
      if (h.land) { // in the air
        h.landsIn -= dt * rate;
        const k = clamp01(1 - h.landsIn / HOPPER.air);
        h.x = h.from[0] + (h.land.x - h.from[0]) * k;
        h.z = h.from[1] + (h.land.z - h.from[1]) * k;
        h.y = h.home[1] + Math.sin(k * Math.PI) * HOPPER.high;
        if (h.landsIn > 0) return;
        h.y = h.home[1];
        h.land = null;
        h.wait = h.def.rest;
        h.boom = 0.35;
        this.game.stomp(h);
        this.game.actors.forEach((a) => {
          const s = a.body, dx = s.x - h.x, dz = s.z - h.z, far = Math.hypot(dx, dz) || 0.01;
          if (far < HOPPER.ring && s.y < h.y + 0.5 && s.y > h.y - 0.6) this.game.hurt(a, HOPPER.damage, dx / far * HOPPER.push, 5, dz / far * HOPPER.push);
        });
        return;
      }
      h.boom = Math.max(0, (h.boom || 0) - dt);
      if (this.tumble(h, dt)) { h.wait = Math.max(h.wait, 0.6); return; }
      h.wait -= dt * rate;
      if (h.wait > 0) return;
      const prey = this.nearest(h, HOPPER.sight);
      if (!prey) { h.wait = 0.5; return; }
      const dx = prey.x - h.x, dz = prey.z - h.z, far = Math.hypot(dx, dz) || 0.01, leap = Math.min(far, 4.2);
      for (let k = 1; k > 0.2; k -= 0.2) { // shorten the leap until it lands on the floor
        const x = h.x + dx / far * leap * k, z = h.z + dz / far * leap * k;
        if (!this.footing(h, x, z)) continue;
        h.from = [h.x, h.z];
        h.land = { x: x, z: z };
        h.landsIn = HOPPER.air;
        h.yaw = Math.atan2(dx, dz);
        this.game.sound('croak', h);
        return;
      }
      h.wait = 0.5;
    }

    // Hovers over its spot, aims, dives, and climbs back up.
    flyer(h, dt, rate) {
      h.clock += dt * rate;
      if (h.mode === 'rest') {
        if (h.stun > 0 || h.gone) {
          if (this.tumble(h, dt)) return;
          if (!h.gone && h.stun <= 0) h.mode = 'back';
          return;
        }
        h.x = h.home[0] + Math.sin(h.clock * 0.8) * 0.8; h.z = h.home[2] + Math.cos(h.clock * 0.6) * 0.8;
        h.y = h.home[1] + FLYER.high + Math.sin(h.clock * 2.4) * 0.15;
        h.wait -= dt * rate;
        const prey = this.nearest(h, FLYER.sight);
        if (prey) h.yaw = Math.atan2(prey.x - h.x, prey.z - h.z);
        if (h.wait > 0 || !prey) return;
        h.mode = 'aim'; h.left = FLYER.aim;
        h.land = { x: prey.x + prey.vx * 0.25, z: prey.z + prey.vz * 0.25 };
        this.game.sound('screech', h);
        return;
      }
      if (h.mode === 'aim') {
        h.left -= dt * rate;
        h.y += 0.5 * dt * rate;
        if (h.left > 0) return;
        h.mode = 'go'; h.left = FLYER.dive; h.from = [h.x, h.y, h.z];
        return;
      }
      if (h.mode === 'go') {
        h.left -= dt * rate;
        const k = clamp01(1 - h.left / FLYER.dive);
        h.x = h.from[0] + (h.land.x - h.from[0]) * k; h.z = h.from[2] + (h.land.z - h.from[2]) * k;
        h.y = h.from[1] + (h.home[1] + 0.1 - h.from[1]) * k * k;
        this.touch(h, FLYER.radius, FLYER.damage, FLYER.push);
        if (h.left <= 0) { h.mode = 'back'; h.land = null; h.wait = 0.7; }
        return;
      }
      // Back up, slowly at first: a good moment to punch it.
      if (h.stun > 0) { h.mode = 'rest'; return; }
      h.wait -= dt * rate;
      if (h.wait > 0) return;
      const dx = h.home[0] - h.x, dy = h.home[1] + FLYER.high - h.y, dz = h.home[2] - h.z, far = Math.hypot(dx, dy, dz);
      const step = 3.4 * dt * rate;
      if (far < step + 0.1) { h.mode = 'rest'; h.wait = h.def.rest; h.clock = 0; return; }
      h.x += dx / far * step; h.y += dy / far * step; h.z += dz / far * step;
    }

    charger(h, dt, rate) {
      h.clock += dt * rate;
      if (h.mode === 'go' && h.stun <= 0 && !h.gone) {
        const step = h.def.speed * rate * dt;
        h.left -= step;
        const hit = this.touch(h, CHARGER.radius, CHARGER.damage, CHARGER.push);
        if (hit || h.left <= 0 || !this.footing(h, h.x + h.dir[0] * 0.9, h.z + h.dir[1] * 0.9)) { h.mode = 'rest'; h.wait = 1; h.stun = CHARGER.tired; h.land = null; return; }
        h.x += h.dir[0] * step; h.z += h.dir[1] * step;
        return;
      }
      if (this.tumble(h, dt)) { h.mode = 'rest'; h.wait = Math.max(h.wait, 0.5); h.running = false; return; }
      h.wait -= dt * rate;
      const prey = this.nearest(h, CHARGER.sight);
      if (h.mode === 'aim') {
        h.left -= dt * rate;
        if (h.left <= 0) { h.mode = 'go'; h.left = 11; this.game.sound('charge', h); }
        return;
      }
      h.running = false;
      if (!prey) return;
      const dx = prey.x - h.x, dz = prey.z - h.z, far = Math.hypot(dx, dz) || 0.01;
      h.yaw = Math.atan2(dx, dz);
      if (h.wait > 0) return;
      h.mode = 'aim'; h.left = CHARGER.tell; h.dir = [dx / far, dz / far];
      this.game.sound('snort', h);
    }

    turret(h, dt, rate) {
      h.stun = Math.max(0, h.stun - dt);
      h.vx = h.vz = 0;
      if (h.stun > 0) return;
      h.clock += dt * rate;
      h.wait -= dt * rate;
      h.aiming = h.wait < 0.45;
      if (h.wait > 0) return;
      h.wait = h.def.every;
      const d = h.def.dir;
      this.shots.push({ x: h.x + d[0] * 0.8, y: h.y + 0.55, z: h.z + d[1] * 0.8, vx: d[0] * TURRET.speed, vz: d[1] * TURRET.speed, left: (h.def.range + 1) / TURRET.speed });
      this.game.sound('shoot', h);
    }

    moveShots(dt) {
      const pace = 1 - this.game.ease;
      this.shots = this.shots.filter((p) => {
        p.left -= dt * pace;
        p.x += p.vx * dt * pace; p.z += p.vz * dt * pace;
        const hit = this.game.actors.find((a) => {
          const s = a.body;
          return !s.ko && Math.hypot(s.x - p.x, s.z - p.z) < 0.55 && s.y < p.y + 0.15 && s.y + 1.5 > p.y;
        });
        if (hit) this.game.hurt(hit, TURRET.damage, p.vx * 0.8, 3.5, p.vz * 0.8);
        return !hit && p.left > 0;
      });
    }

    bot(h, dt, rate) {
      const d = h.def;
      if (!this.tumble(h, dt) && rate > 0) {
        const goal = h.heading > 0 ? d.to : d.from;
        const dx = goal[0] - h.x, dz = goal[2] - h.z, far = Math.hypot(dx, dz);
        const step = d.speed * rate * dt;
        if (far <= step + 0.02) h.heading = -h.heading;
        else { h.x += dx / far * step; h.z += dz / far * step; h.yaw = Math.atan2(dx, dz); }
      }
      h.clock += dt * rate;
      this.touch(h, BOT.radius, BOT.damage, BOT.push);
    }

    vent(h, dt, rate) {
      h.clock += dt * rate;
      if (h.calm) return;
      this.game.actors.forEach((a) => {
        const s = a.body, dx = s.x - h.x, dz = s.z - h.z, far = Math.hypot(dx, dz);
        if (far > h.def.radius + 0.15 || s.y > h.y + VENT.height || s.y < h.y - 0.5) return;
        const k = far > 0.1 ? 5 / far : 0;
        this.game.hurt(a, VENT.damage, dx * k, 7, dz * k);
      });
    }

    sweeper(h, dt, rate) {
      h.clock += dt * rate;
      h.yaw = h.def.spin * h.clock;
      if (h.calm) return;
      const ax = Math.sin(h.yaw), az = Math.cos(h.yaw);
      this.game.actors.forEach((a) => {
        const s = a.body, dx = s.x - h.x, dz = s.z - h.z;
        if (s.y > h.y + BAR.height + BAR.thick || s.y + 1.5 < h.y) return;
        const along = dx * ax + dz * az, side = dx * az - dz * ax;
        if (Math.abs(along) > h.reach + 0.2 || Math.abs(side) > BAR.thick + 0.36) return;
        // Pushed the way the bar is moving.
        const way = (along > 0 ? 1 : -1) * Math.sign(h.def.spin);
        this.game.hurt(a, BAR.damage, az * way * 8, 5, -ax * way * 8);
      });
    }

    // ---- wind ----

    // Gusts push everybody sideways. An anchored student does not move, and neither
    // does anyone on a ledge (see physics3d.js).
    wind(h, dt, rate) {
      const before = h.moment;
      h.clock += dt * rate;
      if (h.moment < before) h.way = Math.random() < 0.5 ? -1 : 1; // next gust, maybe the other way
      const m = h.moment - h.def.off; // seconds into the gust
      const full = m < 0 ? 0 : Math.min(1, m / WIND.rise, (h.def.on - m) / WIND.fall);
      // Turbulence: it never pushes evenly.
      const t = h.clock;
      h.force = h.frozen > 0 ? 0 : full * (0.8 + 0.13 * Math.sin(t * 7.3) + 0.09 * Math.sin(t * 17.1 + 1));
      if (h.force <= 0) return;
      const push = h.force * h.def.power * h.way * (1 - this.game.ease), eddy = h.force * h.def.power * 0.16 * Math.sin(t * 4.1);
      const d = h.def.dir;
      this.game.actors.forEach((a) => {
        const s = a.body;
        if (s.ko || Math.abs(s.x - h.x) > h.def.half[0] || Math.abs(s.z - h.z) > h.def.half[1] || s.y < h.y - 2 || s.y > h.y + WIND.tall) return;
        s.windX += d[0] * push + d[1] * eddy;
        s.windZ += d[1] * push - d[0] * eddy;
      });
    }

    // ---- lasers ----

    laser(h, dt, rate) {
      h.clock += dt * rate;
      const by = h.def.by, d = h.def.dir;
      if (by) { // there and back again
        const long = Math.hypot(by[0], by[1]), p = (h.clock * h.def.speed + (h.def.phase || 0) * long) % (long * 2), k = (p < long ? p : 2 * long - p) / long;
        h.vx = by[0] / long * h.def.speed * (p < long ? 1 : -1); h.vz = by[1] / long * h.def.speed * (p < long ? 1 : -1);
        h.x = h.home[0] + by[0] * k; h.z = h.home[2] + by[1] * k;
      }
      if (h.calm) return;
      this.game.actors.forEach((a) => {
        const s = a.body, dx = s.x - h.x, dz = s.z - h.z, side = dx * d[0] + dz * d[1], off = dx * d[1] - dz * d[0];
        if (Math.abs(side) > h.def.half || Math.abs(off) > LASER.thick || s.y + 1.4 < h.y) return;
        if (s.y > h.y + (by ? LASER.low + 0.08 : LASER.high)) return;
        const way = off < 0 ? -1 : 1;
        if (this.game.hurt(a, LASER.damage, d[1] * way * LASER.push, 5, -d[0] * way * LASER.push)) this.game.burnt(a);
      });
    }

    // ---- stalkers: they follow, and nothing stops them ----

    recordTrails() {
      this.game.actors.forEach((a) => {
        let t = this.trails.get(a);
        if (!t) this.trails.set(a, t = []);
        const s = a.body, last = t[t.length - 1];
        if (s.ko || (!s.supported && s.airTime > 1.1)) return; // not down into the void
        if (last && Math.hypot(s.x - last[0], s.y - last[1], s.z - last[2]) < 0.4) return;
        t.push([s.x, s.y, s.z]);
      });
    }

    // Punched or hit by something: it only slides back and comes on again.
    shove(h, dx, dz, power) {
      h.shoved = STALKER.shove * (power > 1 ? 1.5 : 1);
      h.vx = dx * 7; h.vz = dz * 7;
      this.game.sound(h.def.skin === 'zombie' ? 'moan' : 'growl', h);
    }

    clearWay(h, x, z) {
      const dx = x - h.x, dz = z - h.z, far = Math.hypot(dx, dz), n = Math.ceil(far / 0.6);
      for (let i = 1; i <= n; i++) {
        const px = h.x + dx * i / n, pz = h.z + dz * i / n, f = this.game.world.floorBelow(px, h.y + 0.5, pz);
        if (f === null || Math.abs(f - h.y) > 0.4) return false;
        if (this.game.world.near.some((o) => !o.gone && o.def.look === 'mazewall' && Math.abs(o.x - px) < o.ex + 0.3 && Math.abs(o.z - pz) < o.ez + 0.3 && o.top > h.y + 0.5)) return false;
      }
      return true;
    }

    stalker(h, dt, rate) {
      const game = this.game, def = h.def, step = dt * rate;
      h.clock += step;
      if (h.state === 'gone') return;
      const up = game.actors.filter((a) => !a.body.ko), safe = up.length > 0 && up.every((a) => a.body.floor >= def.until);
      if (h.state === 'wait') {
        if (safe) { h.state = 'gone'; return; }
        // Comes up once everybody has passed and nobody stands on the spot.
        const near = Math.min.apply(null, up.map((a) => Math.hypot(a.body.x - h.x, a.body.z - h.z)).concat(99));
        if (!up.length || !up.every((a) => a.body.floor >= h.base) || near < 5 + def.lag * 1.5) return;
        h.state = 'rise'; h.left = STALKER.rise;
        if (!def.lag) game.stalkerRises(h);
        return;
      }
      if (h.state === 'rise' || h.state === 'sink') {
        h.left -= step;
        if (h.left <= 0) h.state = h.state === 'rise' ? 'hunt' : 'gone';
        return;
      }
      if (safe) { h.state = 'sink'; h.left = STALKER.rise; return; }
      h.shoved = Math.max(0, h.shoved - step);
      if (h.shoved > 0) {
        const nx = h.x + h.vx * dt, nz = h.z + h.vz * dt, f = game.world.floorBelow(nx, h.y + 0.5, nz), k = Math.exp(-4 * dt);
        if (f !== null && Math.abs(f - h.y) < 0.4) { h.x = nx; h.z = nz; }
        h.vx *= k; h.vz *= k;
        h.running = false;
        return;
      }
      h.wait -= step;
      h.running = h.wait <= 0 && rate > 0;
      if (!h.running) return;

      // The last one of the team is the prey, then the closest.
      const open = up.filter((a) => a.body.floor < def.until);
      if (!open.length) { h.running = false; return; }
      const far = (a) => Math.hypot(a.body.x - h.x, a.body.y - h.y, a.body.z - h.z);
      const prey = open.sort((a, b) => a.body.floor - b.body.floor || far(a) - far(b))[0], s = prey.body, d = far(prey);
      const trail = this.trails.get(prey) || [];
      if (h.prey !== prey || h.lost) { // continue from the closest point of the new path
        h.prey = prey; h.lost = false;
        let best = Infinity;
        trail.forEach((p, i) => { const q = Math.hypot(p[0] - h.x, p[1] - h.y, p[2] - h.z); if (q <= best) { best = q; h.step = i; } });
      }
      let gx, gy, gz;
      if (d < STALKER.direct && Math.abs(s.y - h.y) < 0.8 && this.clearWay(h, s.x, s.z)) { gx = s.x; gy = h.y; gz = s.z; h.lost = true; }
      else {
        while (h.step < trail.length - 1 && Math.hypot(trail[h.step][0] - h.x, trail[h.step][1] - h.y, trail[h.step][2] - h.z) < 0.35) h.step++;
        const p = trail[h.step];
        if (!p) return;
        gx = p[0]; gy = p[1]; gz = p[2];
      }
      const dx = gx - h.x, dy = gy - h.y, dz = gz - h.z, long = Math.hypot(dx, dy, dz);
      // Never too far behind to be felt, never fast enough to catch a runner.
      const pace = def.speed * (d > 18 ? 2 : d > 10 ? 1.35 : 1) * (1 - 0.5 * game.ease) * step;
      if (long > 0.05) {
        const k = Math.min(1, pace / long);
        h.x += dx * k; h.y += dy * k; h.z += dz * k;
        if (Math.hypot(dx, dz) > 0.05) h.yaw = Math.atan2(dx, dz);
      }
      // A pack keeps some room between its members.
      this.list.forEach((o) => {
        if (o === h || o.kind !== 'stalker' || o.state !== 'hunt') return;
        const ox = h.x - o.x, oz = h.z - o.z, gap = Math.hypot(ox, oz) || 0.01;
        if (gap > 1 || Math.abs(o.y - h.y) > 0.5) return;
        const nx = h.x + ox / gap * step * 1.5, nz = h.z + oz / gap * step * 1.5, f = game.world.floorBelow(nx, h.y + 0.5, nz);
        if (f !== null && Math.abs(f - h.y) < 0.3) { h.x = nx; h.z = nz; }
      });
      if (this.touch(h, STALKER.radius, STALKER.damage, STALKER.push)) h.wait = STALKER.gloat;
    }

    // A punch lands at a point. power: 2 for a Power Shove. points: the puncher's damage.
    // Returns how many enemies it hit.
    punch(x, y, z, reach, dirX, dirZ, power, points) {
      let hits = 0;
      const worth = points === undefined ? 11 : points, long = Math.max(0.7, Math.min(1.6, worth / 11));
      this.list.forEach((h) => {
        if (h.kind === 'boss') { if (!h.gone && Math.hypot(h.x - x, h.z - z) < reach + h.body + 0.3 && this.hitBoss(h, worth * power, false)) hits++; return; }
        if (!h.punchable || h.gone || (h.land && h.kind === 'hopper') || Math.hypot(h.x - x, h.z - z) > reach + BOT.radius || Math.abs(h.y + 0.5 - y) > 1.2) return;
        if (h.def.minion && (h.hurt = (h.hurt || 0) + worth * power) >= HELPER_HEALTH) { // helpers do not get up again
          h.gone = true; h.away = Infinity; h.hurt = 0;
          this.game.poof(h);
          hits++;
          return;
        }
        if (h.kind === 'stalker') { if (h.state !== 'hunt') return; this.shove(h, dirX, dirZ, power); }
        else if (h.kind === 'turret') h.stun = TURRET.stun * power * long; // bolted to the floor
        else {
          h.vx = dirX * BOT.back * power; h.vz = dirZ * BOT.back * power; h.vy = 3;
          h.stun = BOT.stun * long;
          h.mode = 'rest'; h.land = null;
        }
        hits++;
      });
      return hits;
    }
  }

  TH.Hazards = Hazards;
  TH.Hazard = Hazard;
  TH.hazardShape = { BAR: BAR, VENT: VENT, BOT: BOT, LASER: LASER, STALKER: STALKER };
})();
