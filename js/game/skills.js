/*
 * Tethered High - the 14 Mini Specials
 *
 * use(game, actor)   does the skill. Returning false means it could not be used
 *                    right now, and no cooldown is spent.
 * wants(game, actor) tells the AI when the skill is worth using.
 *
 * Lasting effects sit on the actor's body (physics) or in game.zones (rings that
 * follow the student who made them).
 */
(function () {
  'use strict';

  const TH = window.TetheredHigh;

  const PULSE = { seconds: 2, radius: 3.5, boost: 0.25 };
  const FIRST_AID = 20;
  const DASH = { speed: 14, seconds: 0.24 };
  const LOCK_SECONDS = 3;
  const CHALK = { size: [2.2, 0.25, 2.2], seconds: 3 };
  const TOSS = { reach: 1.7, forward: 10.5, up: 12.5 };
  const TEMPO = { radius: 9, rate: 0.7, seconds: 3 };
  const IRON_SECONDS = 4;
  const BUBBLE = { seconds: 3, radius: 5, gravity: 0.5 };
  const BENTO = { heal: 15, seconds: 20 };
  const GRIP_SECONDS = 3;
  const FLASH = { radius: 8, seconds: 3 };

  const away = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
  const mates = (game, actor) => game.actors.filter((a) => a !== actor);
  const hazardsNear = (game, s, radius) =>
    game.hazards.list.filter((h) => !h.gone && Math.hypot(h.x - s.x, h.z - s.z) < radius + (h.reach || 0));
  const busy = (game, actor) => hazardsNear(game, actor.body, 5).some((h) => !h.calm);

  TH.skills = {
    sync_pulse: {
      use(game, actor) {
        game.addZone({ kind: 'pulse', actor: actor, radius: PULSE.radius, left: PULSE.seconds, color: '#ffe27a',
          touch: (a) => { if (a !== actor) a.body.jumpBoost = PULSE.boost; } });
      },
      wants: (game, actor) => mates(game, actor).some((a) => a.body.grounded && away(a.body, actor.body) < 2.5) && actor.body.grounded
    },

    first_aid: {
      target(game, actor) {
        const hurt = mates(game, actor).filter((a) => !a.body.ko && a.player.hp < a.player.maxHp);
        hurt.sort((a, b) => away(a.body, actor.body) - away(b.body, actor.body));
        return hurt[0] || (actor.player.hp < actor.player.maxHp ? actor : null);
      },
      use(game, actor) {
        const who = this.target(game, actor);
        if (!who) return false;
        game.heal(who, FIRST_AID);
        return true;
      },
      wants(game, actor) { const t = this.target(game, actor); return Boolean(t) && t.player.hp <= 75; }
    },

    dash: {
      use(game, actor) {
        const s = actor.body;
        if (s.ledge) return false;
        const tilt = Math.hypot(s.moveX, s.moveZ);
        const x = tilt > 0.1 ? s.moveX / tilt : s.faceX, z = tilt > 0.1 ? s.moveZ / tilt : s.faceZ;
        s.dash = { x: x * DASH.speed, z: z * DASH.speed, left: DASH.seconds };
        s.anchored = false;
        if (!s.grounded) s.vy = Math.max(s.vy, 1);
      },
      wants: (game, actor) => !actor.body.grounded && actor.body.vy < -3 && !actor.body.ledge
    },

    elastic_lock: {
      use(game, actor) {
        const mine = game.world.tethers.filter((t) => t.a === actor.body || t.b === actor.body);
        if (!mine.length) return false;
        mine.forEach((t) => t.lock(LOCK_SECONDS));
      },
      wants: (game, actor) => actor.body.grounded && mates(game, actor).some((a) => !a.body.supported && a.body.y < actor.body.y - 2)
    },

    chalk_step: {
      use(game, actor) {
        const s = actor.body;
        if (s.supported) return false;
        game.addPlatform(s.x, s.y - 0.12, s.z, CHALK.size, CHALK.seconds);
        s.vy = Math.max(s.vy, 0);
      },
      wants: (game, actor) => {
        const s = actor.body;
        return !s.supported && s.vy < -7 && game.world.floorBelow(s.x, s.y, s.z) === null;
      }
    },

    mega_toss: {
      target(game, actor) {
        const s = actor.body;
        return mates(game, actor).filter((a) => away(a.body, s) < TOSS.reach && !a.body.ledge)
          .sort((a, b) => away(a.body, s) - away(b.body, s))[0];
      },
      use(game, actor) {
        const s = actor.body, who = this.target(game, actor);
        // A moment of grace lets one thumb slide from GRAB to SPECIAL.
        if (!who || s.grabAge > 0.5) return false;
        const b = who.body;
        b.anchored = false;
        b.grounded = false;
        b.y += 0.15;
        b.vx = s.faceX * TOSS.forward; b.vz = s.faceZ * TOSS.forward; b.vy = TOSS.up;
        b.airTime = 9;
        b.tossed = 1.1;
        game.world.tethers.forEach((t) => { if (t.a === b || t.b === b) { t.sling = 1.1; t.flash = 1; } });
        return true;
      },
      wants: () => false // throwing a teammate needs a plan the AI does not have
    },

    tempo_wave: {
      use(game, actor) {
        hazardsNear(game, actor.body, TEMPO.radius).forEach((h) => { h.slow = TEMPO.seconds; h.slowRate = TEMPO.rate; });
        game.wave(actor, TEMPO.radius, '#d59bff');
      },
      wants: busy
    },

    iron_anchor: {
      use(game, actor) { actor.body.iron = IRON_SECONDS; },
      wants: (game, actor) => actor.body.anchored && mates(game, actor).some((a) => !a.body.supported)
    },

    double_hop: {
      use(game, actor) {
        const s = actor.body;
        if (s.ledge) return false;
        s.extraJump = 5;                          // ready for the next 5 seconds
        if (!s.grounded) s.pressJump();           // already in the air: hop now
      },
      wants: (game, actor) => !actor.body.grounded && actor.body.vy < -5 && !actor.body.ledge
    },

    power_shove: {
      use(game, actor) {
        if (actor.body.ledge) return false;
        actor.body.punchWait = 0;
        game.punch(actor, 2);
      },
      wants: (game, actor) => hazardsNear(game, actor.body, 1.6).some((h) => h.punchable && !h.calm)
    },

    low_g: {
      use(game, actor) {
        game.addZone({ kind: 'bubble', actor: actor, radius: BUBBLE.radius, left: BUBBLE.seconds, color: '#8fd0ff',
          touch: (a) => { a.body.gravityScale = BUBBLE.gravity; } });
      },
      wants: (game, actor) => !actor.body.grounded && !actor.body.ledge && actor.body.vy > 4
    },

    snack_drop: {
      use(game, actor) {
        const s = actor.body;
        let x = s.x + s.faceX * 0.9, z = s.z + s.faceZ * 0.9;
        let y = game.world.floorBelow(x, s.y + 0.6, z);
        if (y === null || s.y - y > 1.5) { x = s.x; z = s.z; y = game.world.floorBelow(x, s.y + 0.6, z); }
        if (y === null) return false;             // never waste a bento on the abyss
        game.items.push({ x: x, y: y, z: z, heal: BENTO.heal, left: BENTO.seconds, age: 0 });
        return true;
      },
      wants: (game, actor) => actor.body.grounded && game.actors.some((a) => !a.body.ko && a.player.hp <= 80)
    },

    magnetic_grip: {
      use(game, actor) { actor.body.magnet = GRIP_SECONDS; },
      wants: (game, actor) => !actor.body.supported && actor.body.vy < -2
    },

    flash_stun: {
      use(game, actor) {
        hazardsNear(game, actor.body, FLASH.radius).forEach((h) => { h.frozen = FLASH.seconds; });
        game.wave(actor, FLASH.radius, '#ffffff');
      },
      wants: busy
    }
  };
})();
