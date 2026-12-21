/*
 * Tethered High - the big ones
 *
 * Adds bosses to the hazard system. Every stage has a mini-boss, and every fifth
 * stage ends with a super boss. Both live on a floor of their own and go round in a
 * circle of states:
 *
 *   sleep   until somebody steps close
 *   walk    strolls towards the nearest student
 *   tell    shows the next attack on the floor, time to move
 *   act     the attack itself
 *   tired   out of breath: punches land in full
 *   ouch    knocked back by something thrown
 *   down    beaten. It falls asleep and the gate opens.
 *
 * Attacks: slam (ring that runs outwards, jump over it), charge (straight line),
 * breath (cone), lob (rocks on marked circles), leap (lands on a marked circle),
 * call (a Support raises helpers).
 *
 * Health is counted in points. A punch takes off the puncher's Damage stat. Outside
 * "tired" the armour swallows most of it, so the team's damage dealers decide how
 * many rounds a fight lasts. Thrown things always land in full and interrupt.
 * Health grows with the number of students, so four are not done twice as fast.
 *
 * Roles, like the students have them:
 *   tank      much more health, thicker armour, slower
 *   damage    hits harder, a little less health
 *   slayer    fast, short warnings, short rests, less health
 *   support   raises helpers and heals a little for each one still standing when it
 *             gets its breath back
 */
(function () {
  'use strict';

  const TH = window.TetheredHigh;

  const KINDS = {
    gorilla: { body: 1.25, speed: 2.0, role: 'damage', attacks: ['slam', 'lob', 'leap'] },
    yeti: { body: 1.3, speed: 1.8, role: 'tank', attacks: ['slam', 'lob', 'breath'] },
    robot: { body: 1.2, speed: 1.6, role: 'tank', attacks: ['slam', 'charge', 'lob'] },
    gummy: { body: 1.25, speed: 1.8, role: 'support', attacks: ['leap', 'call', 'slam', 'leap'] },
    nutcracker: { body: 1.0, speed: 2.2, role: 'slayer', attacks: ['charge', 'slam', 'charge'] },
    alienking: { body: 1.1, speed: 1.9, role: 'support', attacks: ['lob', 'call', 'breath', 'slam'] },
    zombie: { body: 1.2, speed: 1.9, role: 'support', attacks: ['slam', 'call', 'lob', 'charge'] },
    trex: { body: 1.3, speed: 2.4, role: 'slayer', attacks: ['charge', 'breath', 'slam'] },
    dragon: { body: 1.3, speed: 2.1, role: 'damage', attacks: ['breath', 'leap', 'lob', 'breath'] }
  };
  // Mini-bosses are giant versions of the small creatures of their world.
  const MINI = {
    body: 0.9, speed: 2.0,
    attacks: { damage: ['slam', 'charge'], slayer: ['charge', 'leap', 'charge'], support: ['lob', 'call', 'slam'], tank: ['slam', 'lob'] }
  };
  const ROLES = {
    tank: { hp: 1.45, speed: 0.85, hurt: 1, tell: 1, tired: 1.1, armour: 0.22 },
    damage: { hp: 0.9, speed: 1, hurt: 1.35, tell: 1, tired: 1, armour: 0.35 },
    slayer: { hp: 0.8, speed: 1.4, hurt: 1, tell: 0.8, tired: 0.8, armour: 0.35 },
    support: { hp: 1, speed: 1, hurt: 0.9, tell: 1, tired: 1, armour: 0.35 }
  };
  // Health per "hp" unit in the stage data, for a team of one. See teamShare().
  const HEALTH = { big: 170, mini: 120 };
  const BIG = { slam: 8.5, charge: 13, breath: 8.5, leap: 2.5, lob: 1.15, wake: 9.5, power: 1 };
  const SMALL = { slam: 6.2, charge: 10, breath: 6.5, leap: 2, lob: 1.05, wake: 7.5, power: 0.8 };
  const TELL = { slam: 0.95, charge: 1.1, breath: 1.15, lob: 0.7, leap: 0.9, call: 0.9 };
  const SLAM = { speed: 7.5, wide: 0.42, damage: 14 };
  const CHARGE = { speed: 11, damage: 18 };
  const BREATH = { seconds: 1.3, half: 0.42, damage: 15 };
  const LOB = { fly: 1.15, damage: 14 };
  const LEAP = { fly: 0.85, high: 4, damage: 16 };
  const CALL = { heal: 0.03 };  // share of full health per helper still standing
  const THROWN = 30;            // points for a thrown thing
  const TIRED = 3.4, OUCH = 0.9;

  const proto = TH.Hazards.prototype;
  const spread = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const teamShare = (n) => 0.5 + 0.5 * Math.max(1, n);

  TH.Hazard.prototype.setUpBoss = function (def) {
    const k = def.mini ? MINI : KINDS[def.boss];
    this.role = def.role || k.role;
    this.rules = ROLES[this.role];
    this.info = { speed: k.speed * this.rules.speed, attacks: def.mini ? MINI.attacks[this.role] : k.attacks };
    this.body = k.body;
    this.shape = Object.assign({ half: def.half || 8.5 }, def.mini ? SMALL : BIG);
    this.reach = 3;
    this.state = 'sleep';
    this.hp = this.maxHp = 1;    // set when it wakes, see wakeBoss()
    this.left = 0;
    this.part = 0;               // 0 to 1 through the current state
    this.act = 'slam';
    this.turnOf = 0;
    this.flash = 0;
    this.rocks = [];             // { x, z, left } circles where something comes down
    this.yaw = def.turn * Math.PI / 2; // looks back at the way in
  };

  // Is (x, z) in danger? Returns { x, z } pointing to safety, { jump: true }, or null.
  // The AI players use this. People see the same shapes on the floor.
  proto.bossDanger = function (h, x, z) {
    const dx = x - h.x, dz = z - h.z, far = Math.hypot(dx, dz) || 0.01;
    for (const r of h.rocks) {
      const rx = x - r.x, rz = z - r.z, d = Math.hypot(rx, rz) || 0.01;
      if (d < r.radius + 0.7) return { x: rx / d, z: rz / d };
    }
    if (h.act === 'slam' && h.state === 'act') {
      const gap = far - h.ring;
      return gap > 0 && gap < 1.25 ? { jump: true } : null;
    }
    if (h.state !== 'tell' && h.state !== 'act') return null;
    const along = dx * h.dir[0] + dz * h.dir[1], side = dx * h.dir[1] - dz * h.dir[0];
    const way = side < 0 ? -1 : 1, out = { x: h.dir[1] * way, z: -h.dir[0] * way };
    if (h.act === 'charge' && along > -1 && Math.abs(side) < h.body + 1.1) return out;
    if (h.act === 'breath' && far < h.shape.breath + 1 && Math.abs(spread(Math.atan2(dx, dz) - h.yaw)) < BREATH.half + 0.2) return out;
    return null;
  };

  proto.wakeBoss = function (h) {
    const game = this.game, per = h.def.mini ? HEALTH.mini : HEALTH.big;
    h.maxHp = h.hp = Math.round(h.def.hp * per * teamShare(game.actors.length) * h.rules.hp * game.rules.bossHp);
    this.enter(h, 'walk', 1.2);
    game.bossWakes(h);
  };

  // points: what the hit is worth. thrown: something was thrown at it.
  // Returns the points that got through, 0 when it cannot be hit right now.
  proto.hitBoss = function (h, points, thrown) {
    if (h.state === 'down' || h.state === 'sleep' || h.y > h.home[1] + 1) return 0;
    const open = h.state === 'tired' || thrown;
    const dealt = Math.max(1, Math.round((thrown ? THROWN : points) * (open ? 1 : h.rules.armour)));
    h.hp = Math.max(0, h.hp - dealt);
    h.flash = 0.22;
    this.game.bossHit(h, dealt, open, thrown);
    if (h.hp <= 0) {
      h.rocks = [];
      h.y = h.home[1];
      this.enter(h, 'down', OUCH);
      this.game.world.signals[h.def.id] = true;
      this.helpers(h).forEach((m) => { if (!m.gone) this.game.poof(m); m.gone = true; m.away = Infinity; });
      this.game.bossDown(h);
    } else if (thrown && h.state !== 'tired' && h.state !== 'ouch') {
      h.rocks = [];
      this.enter(h, 'ouch', OUCH);
    }
    return dealt;
  };

  proto.helpers = function (h) { return this.list.filter((m) => m.def.minion === h.def.id); };

  proto.enter = function (h, state, seconds) { h.state = state; h.left = h.span = seconds; h.part = 0; };

  proto.boss = function (h, dt, rate) {
    const game = this.game, step = dt * rate, hard = game.level.hard, S = h.shape;
    const power = S.power * h.rules.hurt;
    h.clock += step;
    h.flash = Math.max(0, h.flash - dt);
    const here = game.actors.filter((a) => a.body.floor === h.def.floor && !a.body.ko);
    if (h.state === 'sleep') {
      if (here.some((a) => a.body.grounded && Math.hypot(a.body.x - h.x, a.body.z - h.z) < S.wake)) this.wakeBoss(h);
      return;
    }
    this.keepAway(h);
    if (h.state === 'down') return;
    h.left -= step;
    h.part = h.span ? Math.min(1, 1 - h.left / h.span) : 1;
    const prey = this.nearest(h, 30);
    const face = (speed) => { if (prey) h.yaw += spread(Math.atan2(prey.x - h.x, prey.z - h.z) - h.yaw) * Math.min(1, speed * step); };

    if (h.state === 'ouch') { if (h.left <= 0) this.enter(h, 'walk', 0.8); return; }
    if (h.state === 'tired') {
      if (h.left > 0) return;
      // A Support gets some health back for every helper that is still on its feet.
      const up = this.helpers(h).filter((m) => !m.gone).length;
      if (up && h.hp < h.maxHp) {
        const back = Math.min(h.maxHp - h.hp, Math.round(h.maxHp * CALL.heal * up));
        h.hp += back;
        game.bossHeals(h, back);
      }
      this.enter(h, 'walk', (1 + Math.random() * 0.6) * h.rules.tell);
      return;
    }
    if (h.state === 'walk') {
      face(5);
      if (prey && Math.hypot(prey.x - h.x, prey.z - h.z) > 3.2) this.shift(h, Math.sin(h.yaw) * h.info.speed * step, Math.cos(h.yaw) * h.info.speed * step);
      if (h.left > 0 || !prey || !here.length) return;
      h.act = h.info.attacks[h.turnOf++ % h.info.attacks.length];
      // Nobody left to call: straight on to the next attack.
      if (h.act === 'call' && !this.helpers(h).some((m) => m.gone)) h.act = h.info.attacks[h.turnOf++ % h.info.attacks.length];
      h.dir = [Math.sin(h.yaw), Math.cos(h.yaw)];
      this.enter(h, 'tell', TELL[h.act] * (1.25 - hard * 0.3) * h.rules.tell);
      game.roar(h, false);
      if (h.act === 'leap') h.rocks = [{ x: prey.x, z: prey.z, left: h.left + LEAP.fly, all: h.left + LEAP.fly, radius: S.leap }];
      return;
    }
    if (h.state === 'tell') {
      if (h.left > 0) return;
      if (h.act === 'slam') { this.enter(h, 'act', (S.slam - h.body) / SLAM.speed); h.ring = h.body; game.quake(h, 1); }
      if (h.act === 'charge') { this.enter(h, 'act', S.charge / CHARGE.speed); game.sound('charge', h); }
      if (h.act === 'breath') { this.enter(h, 'act', BREATH.seconds); game.sound('flame', h); }
      if (h.act === 'leap') { this.enter(h, 'act', LEAP.fly); h.from = [h.x, h.z]; game.sound('throw', h); }
      if (h.act === 'lob') {
        this.enter(h, 'act', LOB.fly + 0.15);
        here.forEach((a) => h.rocks.push({ x: a.body.x + a.body.vx * 0.3, z: a.body.z + a.body.vz * 0.3 }));
        while (h.rocks.length < 4) { const a = Math.random() * 6.3, r = 3 + Math.random() * (S.half - 4.5); h.rocks.push({ x: h.x + Math.sin(a) * r, z: h.z + Math.cos(a) * r }); }
        h.rocks.forEach((r, i) => { r.left = r.all = LOB.fly + i * 0.1; r.radius = S.lob; r.fx = h.x; r.fz = h.z; r.flies = true; });
        game.sound('shoot', h);
      }
      if (h.act === 'call') {
        // Helpers come up on both sides, and it goes straight back to work.
        this.helpers(h).filter((m) => m.gone).forEach((m, i) => {
          const side = i % 2 ? -1 : 1, lim = S.half - 1.2, f = game.level.floors[h.def.floor];
          m.x = Math.max(f.x - lim, Math.min(f.x + lim, h.x + h.dir[1] * side * 2.4));
          m.z = Math.max(f.z - lim, Math.min(f.z + lim, h.z - h.dir[0] * side * 2.4));
          m.y = h.home[1];
          m.home = [m.x, m.y, m.z];
          m.vx = m.vz = 0; m.vy = 5;
          m.gone = false; m.away = 0; m.stun = 0.8; m.wait = 0.8; m.seen = false; m.hurt = 0;
          game.poof(m);
        });
        game.sound('stalk', h);
        this.enter(h, 'walk', 1.1);
      }
      return;
    }

    // ---- act ----
    const strike = (a, damage, push) => {
      const s = a.body, dx = s.x - h.x, dz = s.z - h.z, far = Math.hypot(dx, dz) || 0.01;
      return game.hurt(a, damage * power, dx / far * push, 5, dz / far * push);
    };
    if (h.act === 'slam') {
      h.ring += SLAM.speed * step;
      here.forEach((a) => {
        const far = Math.hypot(a.body.x - h.x, a.body.z - h.z);
        if (Math.abs(far - h.ring) < SLAM.wide && a.body.y < h.y + 0.4) strike(a, SLAM.damage, 6);
      });
    }
    if (h.act === 'charge') {
      const bx = h.x, bz = h.z;
      this.shift(h, h.dir[0] * CHARGE.speed * step, h.dir[1] * CHARGE.speed * step);
      if (rate > 0 && Math.hypot(h.x - bx, h.z - bz) < CHARGE.speed * step * 0.4) h.left = 0; // at the edge
      here.forEach((a) => { if (Math.hypot(a.body.x - h.x, a.body.z - h.z) < h.body + 0.55 && a.body.y < h.y + 2.4) strike(a, CHARGE.damage, 9); });
    }
    if (h.act === 'breath') {
      here.forEach((a) => {
        const dx = a.body.x - h.x, dz = a.body.z - h.z;
        if (Math.hypot(dx, dz) < S.breath && Math.abs(spread(Math.atan2(dx, dz) - h.yaw)) < BREATH.half && a.body.y < h.y + 1.6) strike(a, BREATH.damage, 7);
      });
    }
    h.rocks = h.rocks.filter((r) => {
      r.left -= step;
      if (h.act === 'leap') {
        const k = h.part;
        h.x = h.from[0] + (r.x - h.from[0]) * k; h.z = h.from[1] + (r.z - h.from[1]) * k;
        h.y = h.home[1] + Math.sin(k * Math.PI) * LEAP.high;
        this.shift(h, 0, 0);
      }
      if (r.left > 0 && h.left > 0) return true;
      game.actors.forEach((a) => {
        const s = a.body, dx = s.x - r.x, dz = s.z - r.z, far = Math.hypot(dx, dz) || 0.01;
        if (far < r.radius && s.y < h.home[1] + 1) game.hurt(a, (h.act === 'leap' ? LEAP.damage : LOB.damage) * power, dx / far * 6, 5, dz / far * 6);
      });
      game.quake({ x: r.x, y: h.home[1], z: r.z, ring: r.radius }, h.act === 'leap' ? 1 : 0.3);
      return false;
    });
    if (h.left > 0 || (h.act === 'lob' && h.rocks.length)) return;
    h.y = h.home[1];
    h.rocks = [];
    this.enter(h, 'tired', (TIRED - hard * 0.9) * h.rules.tired);
    game.sound('pant', h);
  };

  // Moves, but never off its floor.
  proto.shift = function (h, dx, dz) {
    const lim = h.shape.half - h.body - 0.2, f = this.game.level.floors[h.def.floor];
    h.x = Math.max(f.x - lim, Math.min(f.x + lim, h.x + dx));
    h.z = Math.max(f.z - lim, Math.min(f.z + lim, h.z + dz));
  };

  // Nobody can stand inside it.
  proto.keepAway = function (h) {
    if (h.y > h.home[1] + 1.2) return;
    this.game.actors.forEach((a) => {
      const s = a.body, dx = s.x - h.x, dz = s.z - h.z, far = Math.hypot(dx, dz) || 0.01, room = h.body + 0.3;
      if (far >= room || s.y > h.y + 2.6 || s.y < h.y - 1) return;
      s.x = h.x + dx / far * room; s.z = h.z + dz / far * room;
    });
  };

  // Name over the health bar. Mini-bosses are named after what they are made of.
  const WORDS = {
    magmablob: 'Magma Blob', snowbunny: 'Snow Bunny', toycar: 'Toy Car', windup: 'Wind-up Toy', springdog: 'Spring Dog', gummybear: 'Gummy Bear',
    jackbox: 'Jack-in-the-Box', gingerbread: 'Gingerbread Man', rocker: 'Rocking Horse', trike: 'Triceratops', bus: 'Toy Bus', clock: 'Alarm Clock',
    paperplane: 'Paper Plane', ptero: 'Pterodactyl', ufo: 'UFO', snowcannon: 'Snow Cannon', raygun: 'Ray Gun'
  };
  const FRONT = { tank: 'Armoured', damage: 'Raging', slayer: 'Swift', support: 'Alpha' };
  proto.bossTitle = function (h) {
    if (!h.def.mini) return TH.creatures.big[h.def.boss].title;
    const skin = h.def.skin;
    return FRONT[h.role] + ' ' + (WORDS[skin] || skin.charAt(0).toUpperCase() + skin.slice(1));
  };

  TH.bossShape = { BREATH: BREATH };
  TH.bossKinds = KINDS;
})();
