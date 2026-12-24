/*
 * Tethered High - game loop
 *
 * Sections
 *   1. Settings
 *   2. Particles
 *   3. FollowCamera
 *   4. Game              input -> physics -> hazards -> rules -> drawing
 *
 * Phases: 'select' (pick a student) and 'play'. During Auto play the AI drives
 * everybody, see botPilot.js and testTools.js.
 *   5. Start-up
 *
 * Shapes come from scenery.js, creatures.js and studentModel.js.
 */
(function () {
  'use strict';

  const TH = window.TetheredHigh;
  const MeshBuilder = TH.render.MeshBuilder;
  const Mat4 = TH.render.Mat4;
  const hex = TH.student.hex;

  // ---------------------------------------------------------------- 1. Settings

  const CAMERA = { fov: 0.82, pitch: 0.56, near: 9.5, far: 30, side: 0.8, top: 0.66, turn: Math.PI / 4 };
  const VIEW_AHEAD = 6;            // metres before the end of a floor at which the automatic camera starts to turn
  const VIEW_SETTLE = 0.3;         // seconds player 1 stands on a new floor before the automatic camera turns
  const SIGHT = 62;                // things farther than this from the camera target are not drawn
  // How surfaces take the light, see Renderer.draw(). GRAIN: how rough each ground style looks.
  const SURFACE = {
    still: { grain: 1, shine: 0 },
    moving: { grain: 0.5, shine: 0.15 },
    far: { shadow: false, grain: 0.5, shine: 0 }
  };
  const GRAIN = { tiles: 0.35, rock: 0.9, snow: 0.3, grass: 0.8, earth: 0.8, street: 0.5, candy: 0.35, paper: 0.35, metal: 0.4 };
  // What floats in the air, by ground style of the world.
  const AIR = {
    tiles: { colors: ['#ffc4d6', '#fff0f4', '#ffd9e4'].map(hex), size: 0.11, rise: -0.5, wind: 0.5 },
    rock: { colors: ['#ffb03c', '#ff6a2e', '#ffd98a'].map(hex), size: 0.1, rise: 1.1, wind: 0.2 },
    grass: { colors: ['#fff6b0', '#e6ffb0', '#ffffff'].map(hex), size: 0.09, rise: 0.15, wind: 0.2, blink: true },
    earth: { colors: ['#ffe9b8', '#fff6e0'].map(hex), size: 0.08, rise: 0.1, wind: 0.35 },
    street: { colors: ['#fff6e0', '#ffe9b8'].map(hex), size: 0.07, rise: 0.12, wind: 0.3 },
    candy: { colors: ['#ffd0e0', '#d0f0ff', '#fff3c0'].map(hex), size: 0.11, rise: 0.25, wind: 0.15 },
    paper: { colors: ['#f3c74f', '#ef8fae', '#7fdcea', '#8fc25a'].map(hex), size: 0.1, rise: -0.45, wind: 0.25 },
    metal: { colors: ['#7fdcea', '#d6e8ff'].map(hex), size: 0.07, rise: 0.08, wind: 0.05, blink: true },
    snow: { colors: ['#ffffff'].map(hex), size: 0.08, rise: -0.6, wind: 0.5 },
    night: hex('#ffe9a0')
  };
  const ROPE = { slack: hex('#4fe0f5'), taut: hex('#ffd23c'), full: hex('#ff4b3e'), ink: hex('#1a2340') };
  const CLEAR_SECONDS = 5;          // Auto play: seconds on a cleared stage
  const BOARD_SECONDS = 14;        // players: seconds the leaderboard shows after a clear
  const BOARD_SKIP = 2.5;          // after this, {JUMP} goes on to the next stage
  const TRIES = 3;                 // team wipes per stage; after the last one the stage starts over
  // Leaderboard points for what each student does in a stage.
  const POINTS = { hit: 10, revive: 30, chest: 15, special: 5, ko: -20 };
  const REVIVE = { seconds: 3, quick: 2, quickHp: 50, reach: 1.35 }; // quick: a Support helps
  const PARTNER_SECONDS = 12;
  // Test mode: what the AI partner does.
  const PARTNER_MODES = {
    play: { name: 'Plays', about: 'The normal partner.' },
    still: { name: 'Stands still', about: 'Does nothing at all. Every jump is measured.' },
    hold: { name: 'Holds on', about: 'Stands still and holds GRAB, as an anchor. Every jump is measured.' },
    free: { name: 'No rope', about: 'Stands still, and nobody is tied. Every jump is measured.' }
  };
  TH.partnerModes = PARTNER_MODES;
  const LOST_SECONDS = 25;         // a knocked-out student nobody reaches: back to the checkpoint
  const SAFE_SECONDS = 1.1;        // no second hit right after the first
  const LAVA = { damage: 22, kick: 13.5, push: 2.5 };
  const COMBO_SECONDS = 1.3;
  // What chests hold. times: how much the stat grows while it lasts.
  const POWERS = {
    power: { name: 'Power Glove', about: 'Double damage', color: '#ff6a4f', times: 2 },
    speed: { name: 'Speed Shoes', about: 'Runs faster', color: '#4fd3ea', times: 1.25 },
    jump: { name: 'Spring Shoes', about: 'Jumps higher', color: '#a5e65a', times: 1.15 },
    shield: { name: 'Bubble Shield', about: 'Takes the next hit', color: '#8fb0ff', seconds: 45 },
    heart: { name: 'Big Heart', about: '+30 HP for everyone', color: '#ff5d7a', heal: 30 }
  };
  const CHEST = { reach: 1.25 };
  const EMOTE = { seconds: 2.4, gap: 1.1 };
  const MINI_SCALE = 2.3;
  const MINI_VOICE = { damage: 'gorilla', slayer: 'nutcracker', support: 'alienking', tank: 'yeti' };
  const STUCK_SECONDS = 40;        // Auto play goes back to a checkpoint after this

  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
  const mix = (a, b, t) => a + (b - a) * t;
  const mixColor = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
  const byId = (id) => document.getElementById(id);
  const esc = (text) => String(text).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
  // 95 -> "1:35"
  const clock = (seconds) => { const t = Math.max(0, Math.round(seconds)); return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'); };

  const Scenery = TH.scenery, dice = TH.dice, P = TH.paints;
  const BRICK = P.BRICK, CRACK = P.CRACK;

  // --------------------------------------------------------------- 2. Particles

  class Particles {
    constructor() { this.list = []; }

    burst(x, y, z, count, colors, power, size, gravity) {
      for (let i = 0; i < count && this.list.length < 260; i++) {
        const a = Math.random() * Math.PI * 2, up = Math.random();
        const v = power * (0.4 + Math.random() * 0.6);
        const life = 0.35 + Math.random() * 0.45;
        this.list.push({
          x: x, y: y, z: z, vx: Math.cos(a) * v, vy: up * v * 0.9, vz: Math.sin(a) * v,
          life: life, max: life, size: size * (0.6 + Math.random() * 0.7),
          color: colors[i % colors.length], gravity: gravity === undefined ? 9 : gravity
        });
      }
    }

    update(dt, renderer) {
      this.list = this.list.filter((p) => (p.life -= dt) > 0);
      this.list.forEach((p) => {
        p.vy -= p.gravity * dt;
        p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
        const k = p.life / p.max;
        renderer.spark(p.x, p.y, p.z, p.size * (0.4 + 0.6 * k), p.color, Math.min(1, k * 2));
      });
    }
  }

  // ------------------------------------------------------------ 3. FollowCamera

  class FollowCamera {
    constructor() {
      this.target = [0, 1, 0];
      this.distance = 14;
      this.fov = CAMERA.fov;
      this.yaw = 0;                // 0 looks towards -Z, positive turns left
      this.pitch = CAMERA.pitch;
      this.wantYaw = 0;
      this.wantPitch = CAMERA.pitch;
      this.eye = [0, 0, 0];
      this.aim();
    }

    aim() {
      const cy = Math.cos(this.yaw), sy = Math.sin(this.yaw), cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
      this.forward = [-sy * cp, -sp, -cy * cp];
      this.up = [-sy * sp, cp, -cy * sp];
      this.right = [cy, 0, -sy];
    }

    // points: [{x, y, z}] to keep in view.
    update(points, aspect, dt, snap) {
      const gap = Math.atan2(Math.sin(this.wantYaw - this.yaw), Math.cos(this.wantYaw - this.yaw));
      this.yaw += gap * (snap ? 1 : 1 - Math.exp(-6 * dt));
      this.pitch += (this.wantPitch - this.pitch) * (snap ? 1 : 1 - Math.exp(-3 * dt));
      this.aim();
      if (points.length) {
        const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity], mean = [0, 0, 0];
        points.forEach((p) => {
          [p.x, p.y + 0.8, p.z].forEach((v, i) => {
            lo[i] = Math.min(lo[i], v); hi[i] = Math.max(hi[i], v); mean[i] += v / points.length;
          });
        });
        // Between centre of mass and middle of the group, looking a little ahead.
        const goal = mean.map((m, i) => (m + (lo[i] + hi[i]) / 2) / 2);
        goal[0] -= Math.sin(this.yaw) * 1.6;
        goal[2] -= Math.cos(this.yaw) * 1.6;

        // The exact distance at which every student still fits.
        const ty = Math.tan(this.fov / 2), tx = ty * aspect, f = this.forward, u = this.up, r = this.right;
        let need = CAMERA.near + (this.wantPitch > 0.8 ? 4 : 0); // mazes need an overview
        points.forEach((p) => {
          const x = p.x - goal[0], y = p.y + 0.8 - goal[1], z = p.z - goal[2];
          const depth = x * f[0] + y * f[1] + z * f[2];
          need = Math.max(need,
            (Math.abs(x * r[0] + z * r[2]) + 1) / (tx * CAMERA.side) - depth,
            (Math.abs(x * u[0] + y * u[1] + z * u[2]) + 1) / (ty * CAMERA.top) - depth);
        });
        need = Math.min(need, CAMERA.far);

        const k = snap ? 1 : 1 - Math.exp(-5 * dt);
        for (let i = 0; i < 3; i++) this.target[i] += (goal[i] - this.target[i]) * k;
        const zoom = snap ? 1 : 1 - Math.exp(-(need > this.distance ? 4.5 : 1.6) * dt);
        this.distance += (need - this.distance) * zoom;
      }
      for (let i = 0; i < 3; i++) this.eye[i] = this.target[i] - this.forward[i] * this.distance;
    }
  }

  // -------------------------------------------------------------------- 4. Game

  class Game {
    constructor(host) {
      this.host = host;
      this.renderer = new TH.render.Renderer(byId('view'));
      this.camera = new FollowCamera();
      this.particles = new Particles();
      this.pilot = new TH.BotPilot(this);
      this.actors = [];            // { player, body, pose, mesh, tag, chip, color, safe, revive }
      this.time = 0;
      this.speed = 1;
      this.autoplay = false;
      this.viewFloor = null;       // automatic camera: the floor it looks along
      this.viewNext = null;        // the floor player 1 stands on, and since when
      this.viewSince = 0;
      this.viewLean = 0;           // turned aside by the captain, in radians
      this.partnerMode = 'play';   // test mode only: play, still, hold or free (no rope)
      this.flight = null;
      this.shake = 0;              // camera shake, fades out
      this.meshes = [];            // freed when the stage changes
      this.pops = [];              // floating numbers
      this.phase = 'select';

      const model = (make) => { const b = new MeshBuilder(); make(b); return this.renderer.mesh(b.build()); };
      this.chalkMesh = model((b) => {
        b.glow = 0.35; b.soft(0, 0, 0, 2.2, 0.25, 2.2, 0.1, hex('#fff6e0')); b.outline = 0;
        b.box(0, 0.13, 0, 1.76, 0.012, 1.76, hex('#f3b6c8')); b.box(0, 0.136, 0, 1.4, 0.012, 1.4, hex('#fff6e0'));
      });
      this.bentoMesh = model((b) => {
        b.soft(0, 0.14, 0, 0.66, 0.28, 0.46, 0.07, hex('#c9414d')); b.soft(0, 0.28, 0, 0.58, 0.06, 0.38, 0.03, hex('#fffdf4'));
        b.soft(-0.15, 0.34, 0, 0.14, 0.1, 0.22, 0.04, hex('#f3c74f')); b.orb(0.1, 0.33, 0.06, 0.07, 0.07, 0.07, hex('#7dbb5a'), 8, 6); b.orb(0.2, 0.33, -0.05, 0.07, 0.07, 0.07, hex('#e8604c'), 8, 6);
      });
      this.jackMesh = model((b) => Scenery.jack(b));
      this.chestMesh = model((b) => {
        const wood = hex('#9a6238'), dark = hex('#6f4426');
        b.soft(0, 0.3, 0, 1.0, 0.6, 0.7, 0.07, wood); b.soft(0, 0.06, 0, 1.06, 0.12, 0.76, 0.04, dark);
        [-0.36, 0.36].forEach((x) => b.soft(x, 0.3, 0, 0.12, 0.64, 0.74, 0.03, P.GOLD));
        b.outline = 0; b.box(0, 0.593, 0, 0.86, 0.02, 0.56, hex('#2a1c14')); b.outline = 1;
      });
      this.lidMesh = model((b) => { // hinge at the origin, along the back edge
        const wood = hex('#a96c3e');
        b.orb(0, 0, 0.35, 0.51, 0.3, 0.36, wood, 14, 8, 0, 0.5); b.soft(0, 0.02, 0.35, 1.02, 0.07, 0.72, 0.03, hex('#6f4426'));
        [-0.36, 0.36].forEach((x) => b.orb(x, 0, 0.35, 0.065, 0.32, 0.38, P.GOLD, 12, 8, 0, 0.5));
        b.soft(0, 0.02, 0.72, 0.2, 0.24, 0.08, 0.03, P.GOLD); b.glow = 0.6; b.orb(0, -0.02, 0.77, 0.045, 0.06, 0.03, hex('#2a1c14'), 6, 4); b.glow = 0;
      });
      this.giftMeshes = {
        power: model((b) => { b.glow = 0.4; b.soft(0, 0, 0, 0.5, 0.42, 0.3, 0.1, hex('#ff6a4f')); b.soft(-0.3, -0.02, 0, 0.16, 0.24, 0.26, 0.07, hex('#ff6a4f')); b.soft(0.02, -0.3, 0, 0.36, 0.2, 0.28, 0.05, P.PAGE); }),
        speed: model((b) => { b.glow = 0.4; b.soft(0, -0.1, 0, 0.28, 0.24, 0.6, 0.09, hex('#4fd3ea')); b.soft(0, 0.12, -0.16, 0.26, 0.3, 0.26, 0.09, hex('#4fd3ea')); b.soft(0, -0.24, 0, 0.3, 0.08, 0.64, 0.03, P.PAGE); [0.08, 0.2].forEach((y) => b.sweep([[0.14, y, -0.3], [0.2, y + 0.06, -0.55], [0.2, y + 0.04, -0.7]], [0.04, 0.03, 0.005], P.PAGE, { around: 5 })); }),
        jump: model((b) => { b.glow = 0.4; b.soft(0, 0.2, 0, 0.3, 0.2, 0.56, 0.08, hex('#a5e65a')); for (let i = 0; i < 4; i++) b.round(() => b.torus(0, 0.04 - i * 0.1, 0, 0.16, 0.035, 12, 5, hex('#cfd6e6'))); }),
        shield: model((b) => { b.glow = 0.5; b.orb(0, 0, 0, 0.34, 0.34, 0.34, hex('#8fb0ff'), 14, 10); b.outline = 0; b.orb(-0.1, 0.12, 0.26, 0.1, 0.12, 0.05, hex('#ffffff'), 8, 5); b.outline = 1; }),
        heart: model((b) => { b.glow = 0.5; const c = hex('#ff5d7a'); [-1, 1].forEach((s) => b.orb(s * 0.14, 0.08, 0, 0.19, 0.19, 0.16, c, 12, 8)); b.sweep([[0, 0.02, 0], [0, -0.14, 0], [0, -0.3, 0]], [0.3, 0.2, 0.01], c, { around: 10, flat: 0.55 }); })
      };
      this.crownMesh = model((b) => {
        b.glow = 0.35;
        b.lathe(0, 0, [[0.3, 0], [0.33, 0.07], [0.3, 0.14]], 14, P.GOLD);
        for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2; b.sweep([[Math.sin(a) * 0.3, 0.12, Math.cos(a) * 0.3], [Math.sin(a) * 0.34, 0.3, Math.cos(a) * 0.34], [Math.sin(a) * 0.36, 0.46, Math.cos(a) * 0.36]], [0.1, 0.07, 0.01], P.GOLD, { around: 6 }); b.glow = 1; b.orb(Math.sin(a) * 0.32, 0.09, Math.cos(a) * 0.32, 0.045, 0.045, 0.045, P.RED, 6, 4); b.glow = 0.35; }
      });
      this.rockMesh = model((b) => Scenery.boulder(b, 1.1, 1, 1.05, hex('#8a8494'), 12));

      TH.portraits = new TH.Portraits(this.renderer);
      this.menu = new TH.PauseMenu(this, host);
      this.story = new TH.Story(this, host);
      this.select = new TH.SelectScreen(host, (stage) => {
        const go = () => { if (!this.practising) this.loadStage(stage); this.begin(); };
        // The intro plays once, before the very first stage.
        if (TH.save.data.seenIntro || this.practising) go();
        else this.story.start('intro', () => { TH.save.set('seenIntro', true); go(); });
      });
      TH.save.onChange = () => { if (this.select.open) this.select.render(); };
      host.on('join', (p) => { if (this.phase === 'play') { this.join(p); this.checkPartner(); } });
      host.on('leave', (p) => { this.leave(p); this.checkPartner(); });
      host.on('press', (p, action) => this.press(p, action));
      host.on('view', (p, way) => { if (!this.menu.isOpen) this.turnView(way); });
      host.on('emote', (p, id) => { if (this.phase === 'play' && !this.menu.isOpen) this.emote(this.actorOf(p), id); });
      host.on('release', (p, action) => {
        const actor = this.actorOf(p);
        if (actor && action === 'jump') actor.body.releaseJump();
      });

      this.loadStage(0);
      this.openSelect();
    }

    // ---- stage ----

    stageMesh(build) {
      const b = new MeshBuilder();
      build(b);
      const mesh = this.renderer.mesh(b.build());
      this.meshes.push(mesh);
      return mesh;
    }

    // seed: the layout number. Left out, every load gives a new layout.
    loadStage(index, seed) {
      this.stage = index;
      this.restarts = 0;           // times the team ran out of tries on this stage
      this.level = TH.makeStage(TH.levels[index], seed || 1 + Math.floor(Math.random() * 1e6));
      const F = this.level.floors, reach = (f) => Math.max(f.w, f.length) / 2;
      const least = (fn) => Math.min.apply(null, F.map(fn)), most = (fn) => Math.max.apply(null, F.map(fn));
      this.level.bounds = {
        x0: least((f) => f.x - reach(f)), x1: most((f) => f.x + reach(f)),
        z0: least((f) => f.z - reach(f)), z1: most((f) => f.z + reach(f)),
        low: least((f) => f.top), top: most((f) => f.top)
      };
      this.meshes.forEach((m) => this.renderer.freeMesh(m));
      this.meshes = [];
      this.buildScenery();
      this.restart();
      const pick = byId('stagePick');
      if (pick) pick.value = String(index);
    }

    buildScenery() {
      const level = this.level, rnd = dice(3);
      SURFACE.still.grain = GRAIN[this.worldAt(0).ground] || 0.6;
      SURFACE.still.shine = this.worldAt(0).ground === 'metal' ? 0.2 : 0;
      // Still scenery is merged into a few chunks, so far ones can be skipped.
      const chunks = [];
      const chunkAt = (x, z) => {
        let c = chunks.find((k) => Math.hypot(k.x - x, k.z - z) < 20);
        if (!c) chunks.push(c = { x: x, z: z, b: new MeshBuilder() });
        return c.b;
      };
      const placed = (b, at, yaw, make) => {
        b.at(at[0], at[1], at[2], yaw || 0);
        b.base = b.matrix;
        make(b);
        b.base = null;
        b.origin();
      };
      const shared = {};           // equal moving parts use one mesh
      this.models = level.solids.map((def) => {
        const moves = def.move || def.spin || def.sink || def.shift || def.crumble || def.crate || def.breakable || def.show || def.hide || def.spring;
        const theme = def.look === 'barrier' || def.look === 'spring' || def.look === 'tile' ? this.worldAt(def.floor) : level.theme;
        const make = (b) => Scenery[def.look](b, def.size[0], def.size[1], def.size[2], theme, rnd, def);
        if (!moves) {
          const b = chunkAt(def.at[0], def.at[2]), from = b.data.length;
          placed(b, def.at, def.yaw, make);
          if (def.look !== 'island' && def.look !== 'mazefloor') Scenery.ground(b, from, def.at[1] - def.size[1] / 2, 0.8, 0.35);
          return null;
        }
        const key = def.look + def.size.map((v) => v.toFixed(2)).join('x') + (def.color === undefined ? '' : 'c' + def.color) + theme.name;
        return shared[key] || (shared[key] = this.stageMesh(make));
      });
      level.decor.forEach((item) => {
        const b = chunkAt(item.at[0], item.at[2]), from = b.data.length;
        placed(b, item.at, item.yaw, (m) => Scenery[item.look](m, item));
        Scenery.ground(b, from, item.at[1], 0.7, 0.42);
      });
      this.chunks = chunks.map((c) => {
        const mesh = this.renderer.mesh(c.b.build());
        this.meshes.push(mesh);
        return { mesh: mesh, x: c.x, z: c.z };
      });
      const kinds = {};
      this.hazardModels = level.hazards.map((def) => {
        const big = def.boss && !def.mini, name = big ? def.boss : def.skin || def.kind, key = name + (def.radius || '') + (def.reach || '');
        return kinds[key] || (kinds[key] = this.stageMesh((b) => (big ? TH.creatures.big[name].make(b) : TH.creatures.small[name](b, def))));
      });
      const plates = {};
      this.plateMeshes = level.plates.map((p) => {
        const key = p.kind + (p.color === undefined ? '' : p.color);
        return plates[key] || (plates[key] = this.stageMesh((b) => Scenery.plate(b, p)));
      });
      this.padMeshes = level.puzzles.length ? [0, 1, 2, 3, 4].map((n) => this.stageMesh((b) => Scenery.pad(b, n, n === 4))) : [];
      this.far = this.stageMesh((b) => Scenery.backdrop(b, level));
      this.lavaMesh = level.lava ? this.stageMesh((b) => Scenery.lava(b)) : null;
      this.clouds = this.stageMesh((b) => Scenery.clouds(b, level));
      // The way out: a solid gate on a plinth, filled with a turning pool of light.
      this.gate = this.stageMesh((b) => {
        const stone = hex('#453f7d'), dark = hex('#332e63'), gold = hex('#f3c74f'), light = hex('#9ff4ff');
        b.soft(0, -2.16, 0, 5.4, 0.28, 1.5, 0.08, dark);
        b.soft(0, -1.93, 0, 4.5, 0.2, 1.15, 0.07, stone);
        b.round(() => b.torus(0, 0, 0, 2.12, 0.3, 48, 10, stone));
        [-0.27, 0.27].forEach((z) => b.round(() => b.torus(0, 0, z, 2.12, 0.085, 48, 6, gold)));
        [-1, 1].forEach((side) => {
          b.tube(side * 2.42, 0, -2.06, -0.75, 0.2, 0.15, 8, stone);
          b.tube(side * 2.42, 0, -0.75, -0.66, 0.24, 0.24, 8, gold);
        });
        b.glow = 1;
        b.outline = 0;
        for (let i = 0; i < 8; i++) {
          const a = (i + 0.5) / 8 * Math.PI * 2;
          b.at(Math.cos(a) * 2.12, Math.sin(a) * 2.12, 0, 0, 0, a);
          b.soft(0, 0, 0, 0.2, 0.42, 0.72, 0.08, light);
        }
        b.origin();
        [-1, 1].forEach((side) => b.orb(side * 2.42, -0.42, 0, 0.21, 0.24, 0.21, light, 12, 8));
      });
      // Both faces of the pool. Arms of light wind from a white middle out to a blue rim.
      const pool = (b, arms, wide, twist, tones, z, base) => {
        b.glow = 1;
        b.outline = 0;
        const mix = (k) => { const n = tones.length - 1, i = Math.min(n - 1, Math.floor(k * n)), f = k * n - i; return tones[i].map((v, c) => v + (tones[i + 1][c] - v) * f); };
        [0, Math.PI].forEach((yaw) => {
          b.at(0, 0, 0, yaw);
          if (base) b.disc(0, 0, z, 1.95, 1.95, base, 40);
          for (let arm = 0; arm < arms; arm++) {
            const start = arm / arms * Math.PI * 2, n = 16;
            const at = (i, side) => {
              const k = i / n, rad = 0.1 + k * 1.82, a = start + twist * k + side * wide * (1 - 0.45 * k) * (0.35 + 0.65 * Math.sin(Math.min(1, k * 2.2) * Math.PI / 2));
              return [Math.cos(a) * rad, Math.sin(a) * rad, z + 0.012];
            };
            for (let i = 0; i < n; i++) b.quad(at(i, -1), at(i + 1, -1), at(i + 1, 1), at(i, 1), mix((i + 0.5) / n));
          }
        });
        b.origin();
      };
      this.gatePool = this.stageMesh((b) => pool(b, 3, 0.62, 2.6, [hex('#f4feff'), hex('#7deeff'), hex('#4a8cf5'), hex('#3a4fd0')], 0.03, hex('#2a2f9c')));
      this.gateSwirl = this.stageMesh((b) => {
        pool(b, 5, 0.2, -1.9, [hex('#ffffff'), hex('#d9fbff'), hex('#9fe9ff'), hex('#6fa8ff')], 0.07, null);
        [0, Math.PI].forEach((yaw) => { b.at(0, 0, 0, yaw); b.disc(0, 0, 0.1, 0.46, 0.46, hex('#ffffff'), 20); });
        b.origin();
      });
    }

    // World of a floor. The last world mixes them.
    worldAt(floor) { const t = this.level.theme; return t.mix ? t.mix[(floor || 0) % t.mix.length] : t; }

    // Highest stage the players may start from, see saveData.js.
    get unlocked() { return clamp(TH.save.data.stage, 0, TH.campaignLength - 1); }

    // Fresh physics world: crates, walls and platforms go back to the start.
    restart() {
      this.world = new TH.physics.World(this.level.solids, { plates: this.level.plates, zones: this.level.zones, gravity: this.level.theme.gravity });
      this.world.solids.forEach((b, i) => { b.model = this.models[i]; });
      this.marks = {};             // lesson id -> players who have done it
      this.viewFloor = null;
      this.viewLean = 0;
      this.strikes = 0;            // falls since the last checkpoint
      this.ease = 0;
      this.hazards = new TH.Hazards(this, this.level.hazards);
      this.puzzles = new TH.Puzzles(this, this.level.puzzles);
      this.chests = this.level.chests.map((def) => ({ def: def, x: def.at[0], y: def.at[1], z: def.at[2], open: -1, gift: '' })); // open: seconds since, -1 closed
      this.actors.forEach((a) => { if (a.power) this.endPower(a, true); });
      this.checkpoint = 0;
      this.lavaY = null;
      this.clearedAt = null;
      this.runTime = 0;
      this.falls = 0;
      this.stalls = 0;             // Auto play only: times the AI got nowhere
      this.kos = 0;
      this.tries = TRIES;
      this.ranking = null;
      this.notice = null;
      this.actors.forEach((a) => {
        a.stats = this.freshStats();
        a.body = this.world.addStudent(a.player.slot);
        a.player.cooldownEnd = 0;
        this.host.startCooldown(a.player, 0);
      });
      this.respawn();
      this.setBanner();
    }

    freshStats() { return { points: 0, hits: 0, revives: 0, chests: 0, specials: 0, kos: 0 }; }

    // Leaderboard points. what: a key of POINTS.
    score(actor, what, count) {
      if (!actor || !actor.stats || this.clearedAt !== null) return;
      const key = { hit: 'hits', revive: 'revives', chest: 'chests', special: 'specials', ko: 'kos' }[what];
      actor.stats[key]++;
      actor.stats.points += POINTS[what] * (count || 1);
    }

    // Tries left, on the screen and on every phone. Auto play has no limit.
    showTries() {
      const el = byId('tries');
      if (el) {
        el.hidden = this.autoplay || this.phase !== 'play';
        el.innerHTML = 'Tries ' + [0, 1, 2].map((i) => '<i class="' + (i < this.tries ? 'on' : '') + '">\u2665</i>').join('');
      }
      if (this.host.setTries) this.host.setTries(this.autoplay ? -1 : this.tries);
    }

    // A short message in the middle of the screen.
    flash(title, text, seconds) {
      this.notice = { title: title, text: text, until: this.time + seconds };
      this.setBanner();
    }

    // The whole team is down: one try is gone. After the last one the stage starts over.
    teamDown() {
      this.falls++;
      this.strikes++;
      this.sound('reset');
      this.actors.forEach((a) => this.host.buzz(a.player, 120));
      if (this.autoplay) { this.respawn(); return; }
      this.tries--;
      if (this.tries > 0) {
        this.respawn();
        this.flash(this.tries === 1 ? 'Last try!' : this.tries + ' tries left', 'Back to the last checkpoint.', 2.2);
        return;
      }
      this.restarts = (this.restarts || 0) + 1;
      this.restart();
      this.flash('Out of tries', 'The stage starts again from the beginning, with ' + TRIES + ' new tries.', 3.5);
    }

    get floors() { return this.level.floors; }

    spot(slot) {
      const f = this.floors[this.checkpoint];
      const side = TH.turns.toWorld((slot - 1.5) * Math.min(0.95, (f.w - 1.4) / 3), (slot % 2) * 0.5, f.turn);
      return [f.start[0] + side[0], f.top + 0.05, f.start[2] + side[1]];
    }

    respawn() {
      this.zones = [];             // rings from skills
      this.items = [];             // bentos on the floor
      this.waves = [];             // expanding circles, only for show
      this.world.solids.forEach((b) => {
        if (b.held) this.world.sendHome(b);
        if (b.def.crumble) { b.gone = false; b.fuse = null; }
        b.thrown = 0;
      });
      this.hazards.reset();
      const f = this.floors[this.checkpoint], ahead = TH.turns.toWorld(0, -1, f.turn);
      this.actors.forEach((a) => {
        const s = this.spot(a.player.slot);
        a.body.place(s[0], s[1], s[2]);
        a.body.floor = this.checkpoint;
        a.body.faceX = ahead[0]; a.body.faceZ = ahead[1];
        a.safe = SAFE_SECONDS;
        a.revive = 0;
        a.downFor = 0;
        this.host.setHp(a.player, a.player.maxHp);
        this.host.note(a.player, '');
      });
      this.world.relayTethers();
      this.pilot.forget();
      this.bestRank = -1;
      this.lavaClock = 0;
      if (this.level.lava) this.lavaY = f.low + this.level.lava.y;
      this.stuckFor = 0;
      this.snap = true;
    }

    // The captain turns the camera in eighths of a circle. With the automatic camera that
    // is a lean to one side, which lasts until the way ahead turns.
    turnView(way) {
      if (this.autoplay) return;
      if (TH.save.data.camera === 'auto') this.viewLean = clamp(this.viewLean + way * CAMERA.turn, -Math.PI, Math.PI);
      else this.camera.wantYaw += way * CAMERA.turn;
      this.sound('view');
    }

    // Mazes are seen from higher up. Auto play looks along the path by itself, and so does
    // the automatic camera: it turns to the way ahead of player 1.
    steerView() {
      const lead = this.leadFloor();
      this.camera.wantPitch = lead && lead.view ? lead.view : CAMERA.pitch;
      if (this.autoplay) { if (lead) this.camera.wantYaw = lead.turn * Math.PI / 2 + 0.2; return; }
      if (TH.save.data.camera !== 'auto') { this.viewFloor = null; this.viewLean = 0; return; }
      const first = this.actorOf(this.host.captain) || this.actors[0];
      const floor = first ? this.floors[first.body.floor] : null;
      if (!floor) return;
      // A step onto the next floor and straight back does not swing the view.
      if (floor !== this.viewNext) { this.viewNext = floor; this.viewSince = this.time; }
      if (!this.viewFloor || (floor !== this.viewFloor && this.time - this.viewSince >= VIEW_SETTLE)) {
        if (this.viewFloor && this.viewFloor.turn !== floor.turn) this.viewLean = 0;
        this.viewFloor = floor;
      }
      // Near the end of a floor the view already swings towards where the way goes next.
      const here = this.viewFloor, next = this.floors[here.index + 1], heading = (f) => f.turn * Math.PI / 2 + 0.2;
      let yaw = heading(here);
      if (next && next.turn !== here.turn && first.body.floor === here.index) {
        const at = (x, z) => TH.turns.toLocal(x, z, here.turn)[1];
        const centre = at(here.x, here.z), way = Math.sign(at(next.x, next.z) - centre) || 1;
        const left = (centre + way * here.length / 2 - at(first.body.x, first.body.z)) * way;
        const k = clamp(1 - left / Math.min(VIEW_AHEAD, here.length * 0.45), 0, 1), turn = heading(next) - yaw;
        yaw += Math.atan2(Math.sin(turn), Math.cos(turn)) * k * k * (3 - 2 * k);
      }
      this.camera.wantYaw = yaw + this.viewLean;
    }

    leadFloor() {
      if (!this.actors.length) return null;
      return this.floors[Math.max.apply(null, this.actors.map((a) => a.body.floor))];
    }

    // ---- phases and players ----

    openSelect(keepStage) {
      this.practising = Boolean(keepStage); // test tools: stay on the chosen stage
      this.phase = 'select';
      this.host.leave('bot:partner');
      this.actors.slice().forEach((a) => this.leave(a.player));
      this.restart();
      this.startFlight(true);
      byId('keys').hidden = false;
      this.select.show();
      this.setBanner();
    }

    begin() {
      if (this.select.open) this.select.hide();
      this.phase = 'play';
      this.flight = null;
      this.camera.wantYaw = 0;
      byId('keys').hidden = true;
      this.host.players.forEach((p) => { if (p && !this.actorOf(p)) this.join(p); });
      this.checkPartner();
      this.restart();
    }

    // One person gets an AI partner. A second person takes its place.
    checkPartner() {
      if (this.phase !== 'play' || this.autoplay || this.checking) return;
      this.checking = true;
      const people = this.host.players.filter((p) => p && !p.isBot).length;
      if (people === 1 && !this.host.find('bot:partner')) this.host.join('bot:partner', 'AI partner');
      else if (people !== 1) this.host.leave('bot:partner');
      this.checking = false;
      if (people === 0) this.openSelect();
    }

    freeCharacter() {
      const used = this.host.players.filter(Boolean).map((p) => p.character);
      const free = TH.characters.filter((c) => !used.includes(c));
      return free[Math.floor(Math.random() * free.length)];
    }

    // New random students for everybody, so long test runs try every skill.
    shuffle() {
      this.host.players.forEach((p) => { if (p) p.character = null; });
      this.actors.forEach((a) => {
        this.host.setCharacter(a.player, this.freeCharacter());
        this.dress(a);
        this.fillChip(a);
      });
    }

    // (Re)builds the model of a student. Faces are made when a mood first shows.
    dress(a) {
      if (a.mesh) this.renderer.freeMesh(a.mesh);
      Object.keys(a.faces || {}).forEach((m) => this.renderer.freeMesh(a.faces[m]));
      a.mesh = this.renderer.mesh(TH.student.build(a.player.character, a.player.color));
      a.faces = {};
    }

    face(a, mood) { return a.faces[mood] || (a.faces[mood] = this.renderer.mesh(TH.student.face(a.player.character, mood))); }

    actorOf(player) { return this.actors.find((a) => a.player === player); }

    join(player) {
      if (this.actorOf(player)) return;
      const used = this.host.players.some((p) => p && p !== player && p.character === player.character);
      if (!player.character || used) this.host.setCharacter(player, this.freeCharacter());
      const tag = document.createElement('div');
      tag.className = 'tag';
      tag.style.setProperty('--player', player.color);
      tag.innerHTML = '<i class="bubble" hidden></i><span></span>';
      byId('tags').appendChild(tag);
      const chip = document.createElement('div');
      chip.className = 'chip';
      chip.style.setProperty('--player', player.color);
      chip.innerHTML = '<div class="face"><canvas width="96" height="96" hidden></canvas></div><div class="info"><strong></strong><span class="bar"><i></i></span><em></em></div>';

      const body = this.world.addStudent(player.slot);
      const actor = {
        player: player, body: body, pose: new TH.student.Pose(), tag: tag, label: tag.lastChild, bubble: tag.firstChild, chip: chip, color: hex(player.color),
        buzzAt: 0, safe: SAFE_SECONDS, revive: 0, reviveNeed: REVIVE.seconds, power: null, hits: 0, hitAt: -9, emoteFor: 0, emoteAt: -9,
        shout: 0, hitFor: 0,         // seconds left of the skill name and of the hit blink
        mood: 'calm', moodFor: 0, cheer: 0, blink: 2 + Math.random() * 3,
        stats: this.freshStats()
      };
      this.dress(actor);
      // Late arrivals drop in beside a teammate who is standing.
      const mate = this.actors.find((a) => a.body.grounded);
      const s = this.spot(player.slot);
      if (mate) {
        const m = mate.body;
        const side = [[1.1, 0], [-1.1, 0], [0, 1.1], [0, -1.1], [0, 0]].find((o) =>
          this.world.floorBelow(m.x + o[0], m.y + 1, m.z + o[1]) !== null &&
          this.actors.every((a) => Math.hypot(a.body.x - m.x - o[0], a.body.z - m.z - o[1]) > 0.8)) || [0, 0];
        s[0] = m.x + side[0]; s[1] = m.y + 1.8; s[2] = m.z + side[1];
      }
      body.place(s[0], s[1], s[2]);
      body.floor = mate ? mate.body.floor : this.checkpoint;
      this.actors.push(actor);
      this.actors.sort((a, b) => a.player.slot - b.player.slot);
      this.actors.forEach((a) => byId('chips').appendChild(a.chip));
      this.fillChip(actor);
      this.world.relayTethers();
      if (this.actors.length === 1) this.snap = true;
      this.setBanner();
    }

    chipFace(a) {
      const p = a.player;
      TH.portraits.show(a.chip.querySelector('canvas'), { character: p.character, color: p.color, back: p.color, mood: a.mood });
    }

    fillChip(a) {
      this.chipFace(a);
      a.chip.querySelector('strong').textContent = a.player.tag + ' ' + a.player.character.name + (a.player.isBot ? ' (AI)' : '');
    }

    leave(player) {
      const actor = this.actorOf(player);
      if (!actor) return;
      if (actor.body.carry) this.world.dropItem(actor.body, true);
      this.world.removeStudent(actor.body);
      this.renderer.freeMesh(actor.mesh);
      Object.keys(actor.faces).forEach((m) => this.renderer.freeMesh(actor.faces[m]));
      actor.tag.parentNode.removeChild(actor.tag);
      actor.chip.parentNode.removeChild(actor.chip);
      this.actors = this.actors.filter((a) => a !== actor);
      this.zones = this.zones.filter((z) => z.actor !== actor);
      this.pilot.minds.delete(actor);
      this.setBanner();
    }

    // From the settings page: the intro again, then back to the select screen.
    playIntro() {
      if (this.phase !== 'select') return;
      this.select.hide();
      this.story.start('intro', () => this.select.show());
    }

    // After the last stage: the ending, then the select screen.
    showEnding() {
      this.openSelect();
      this.select.hide();
      this.story.start('ending', () => this.select.show());
    }

    press(player, action) {
      const actor = this.phase === 'play' && !this.menu.isOpen && this.actorOf(player);
      if (!actor || actor.body.ko) return;
      // On the leaderboard, JUMP goes on to the next stage.
      if (this.clearedAt !== null && !this.autoplay) {
        if (action === 'jump' && this.time - this.clearedAt > BOARD_SKIP) this.clearedAt = this.time - BOARD_SECONDS;
        return;
      }
      if (action === 'jump') actor.body.pressJump();
      if (action === 'punch') this.punch(actor, 1);
      if (action === 'special') this.special(actor);
      if (action === 'use') {
        // The press that moves an item does not also haul the rope.
        const chest = !actor.body.carry && this.chestFor(actor.body);
        if (chest) { this.openChest(chest, actor); actor.useSpent = true; }
        else actor.useSpent = this.world.useHands(actor.body) !== '';
        if (!actor.useSpent && actor.body.carry) this.sound('deny');
      }
      this.markLesson(actor, action);
    }

    punch(actor, power) {
      const s = actor.body, throwing = Boolean(s.carry);
      if (!this.world.punch(s, power)) return;
      actor.pose.punch = 1;
      if (throwing) return;
      const x = s.x + s.faceX * 0.8, z = s.z + s.faceZ * 0.8;
      const chest = this.chestFor(s);
      if (chest) { this.openChest(chest, actor); return; }
      // Damage Dealers: the third hit in a row lands twice as hard.
      const combo = actor.player.character.kind === 'damage' && actor.hits === 2 && this.time - actor.hitAt < COMBO_SECONDS;
      const points = this.damageOf(actor) * (combo ? 2 : 1);
      if (this.hazards.punch(x, s.y + 0.8, z, 0.75, s.faceX, s.faceZ, power, points)) {
        actor.hits = combo || this.time - actor.hitAt > COMBO_SECONDS ? (combo ? 0 : 1) : (actor.hits || 0) + 1;
        actor.hitAt = this.time;
        this.score(actor, 'hit');
        this.particles.burst(x, s.y + 0.8, z, combo ? 30 : 16, [hex('#ffc93c'), hex('#ffffff')], (combo ? 8 : 5) * power, 0.2, 4);
        this.sound('dizzy', s);
        this.sound('punch', s, { power: combo ? 2 : power });
      }
    }

    // ---- chests, power-ups and emotes ----

    // The closed chest this student can reach, if any.
    chestFor(s) {
      return this.chests.find((c) => c.open < 0 && Math.abs(c.y - s.y) < 1.2 &&
        Math.hypot(c.x - s.x - s.faceX * 0.5, c.z - s.z - s.faceZ * 0.5) < CHEST.reach) || null;
    }

    // Whoever opens it gets what is inside. A heart is for the whole team.
    openChest(chest, actor) {
      const hurt = this.actors.some((a) => !a.body.ko && a.player.hp < a.player.maxHp * 0.6);
      const pool = ['power', 'power', 'speed', 'jump', 'shield', 'shield', 'heart'].concat(hurt ? ['heart', 'heart', 'heart'] : []);
      const kind = pool[Math.floor(Math.random() * pool.length)], gift = POWERS[kind];
      chest.open = 0;
      chest.gift = kind;
      this.score(actor, 'chest');
      this.sound('chest', chest);
      this.sound('powerUp', chest);
      this.pop(chest.x, chest.y + 1.9, chest.z, gift.name + ': ' + gift.about, 'gift');
      this.particles.burst(chest.x, chest.y + 0.8, chest.z, 34, [P.GOLD, hex(gift.color), hex('#ffffff')], 6, 0.2, 5);
      this.host.buzz(actor.player, 90);
      actor.cheer = 1;
      if (kind === 'heart') { this.actors.forEach((a) => this.heal(a, gift.heal)); return; }
      this.givePower(actor, kind);
    }

    givePower(actor, kind) {
      const seconds = POWERS[kind].seconds || this.rules.power;
      actor.power = { kind: kind, left: seconds, all: seconds };
      this.host.power(actor.player, POWERS[kind].name, seconds * 1000);
    }

    // quiet: taken away or used up, not run out.
    endPower(actor, quiet) {
      if (!actor.power) return;
      actor.power = null;
      this.host.power(actor.player, '', 0);
      if (!quiet) this.sound('powerEnd', actor.body);
    }

    // A bubble over the head, a face and a sound.
    emote(actor, id) {
      if (!actor || this.time - actor.emoteAt < EMOTE.gap) return;
      actor.emoteAt = this.time;
      actor.emoteFor = EMOTE.seconds;
      actor.emoteId = id;
      actor.bubble.innerHTML = TH.emoteIcon(id);
      actor.bubble.hidden = false;
      actor.moodFor = 9;           // the face follows at once
      this.sound('emote' + { laugh: 'Laugh', angry: 'Angry', thanks: 'Thanks', what: 'What', help: 'Help', cheer: 'Cheer' }[id], actor.body, { slot: actor.player.slot });
    }

    // The exit: gate, pool of light, and the glow it throws around itself.
    drawGate(g) {
      const r = this.renderer, t = this.time, won = this.clearedAt !== null;
      const behind = TH.turns.toWorld(0, -2.2, g.turn), yaw = g.turn * Math.PI / 2;
      const x = g.at[0] + behind[0], y = g.at[1] + 2.3, z = g.at[2] + behind[1];
      const speed = won ? 2.6 : 1, beat = 0.5 + 0.5 * Math.sin(t * 2.4);
      r.draw(this.gate, Mat4.place(x, y, z, yaw));
      r.draw(this.gatePool, Mat4.place(x, y, z, yaw, 0, t * 0.9 * speed), { shadow: false });
      r.draw(this.gateSwirl, Mat4.place(x, y, z, yaw, 0, -t * 1.7 * speed, 1 + beat * 0.04), { shadow: false });

      // Light: a halo around the gate, motes drawn in on both sides, a wash on the floor.
      const cyan = hex('#8ff0ff'), white = hex('#ffffff'), side = [Math.cos(yaw), -Math.sin(yaw)], out = [Math.sin(yaw), Math.cos(yaw)];
      r.spark(x, y, z, 6.6 + beat * 0.7, cyan, won ? 0.34 : 0.22);
      r.spark(x, y, z, 4.4 + beat * 0.4, white, won ? 0.3 : 0.16);
      for (let i = 0; i < 14; i++) {
        const k = (i / 14 + t * 0.22 * speed) % 1, a = i * 2.4 + k * 5, rad = 2.5 * (1 - k) + 0.2, face = i % 2 ? 1 : -1;
        const px = Math.cos(a) * rad, py = Math.sin(a) * rad, pz = face * (0.25 + (1 - k) * 0.9);
        r.spark(x + side[0] * px + out[0] * pz, y + py, z + side[1] * px + out[1] * pz, 0.1 + 0.16 * (1 - k), i % 3 ? cyan : P.GOLD, Math.min(1, k * 4));
      }
      r.floorRing(g.at[0], g.at[1] + 0.03, g.at[2], g.radius - 0.16, g.radius, hex('#4fd3ea'), 0.9);
      r.floorRing(g.at[0], g.at[1] + 0.025, g.at[2], 0, g.radius - 0.16, cyan, 0.1 + beat * 0.08);
    }

    drawChests(inSight) {
      const r = this.renderer;
      this.chests.forEach((c) => {
        if (!inSight(c)) return;
        const yaw = c.def.yaw, open = c.open >= 0, k = open ? Math.min(1, c.open * 3.5) : 0;
        r.draw(this.chestMesh, Mat4.place(c.x, c.y, c.z, yaw));
        r.draw(this.lidMesh, Mat4.multiply(Mat4.place(c.x, c.y, c.z, yaw), Mat4.place(0, 0.6, -0.35, 0, -1.9 * k * (1 + Math.max(0, 0.25 - c.open) * 0.6), 0)));
        if (!open) {
          const beat = Math.sin(this.time * 4) * 0.05;
          r.floorRing(c.x, c.y + 0.03, c.z, 0.86 + beat, 0.98 + beat, P.GOLD, 0.85);
          for (let i = 0; i < 4; i++) { const q = (i / 4 + this.time * 0.5) % 1, a = i * 1.7 + this.time; r.spark(c.x + Math.sin(a) * 0.55, c.y + 0.5 + q * 1.1, c.z + Math.cos(a) * 0.55, 0.14 * (1 - q), P.GOLD, 0.9 * (1 - q)); }
        } else if (c.open < 1.6) { // what was inside rises and fades
          const q = c.open / 1.6, s = 1.5 * Math.min(1, c.open * 5) * (1 - Math.max(0, q - 0.75) * 4);
          r.draw(this.giftMeshes[c.gift], Mat4.place(c.x, c.y + 0.9 + q * 0.9, c.z, this.time * 4, 0, 0, Math.max(0.01, s)), { shadow: false });
        }
      });
    }

    // Points one punch of this student is worth, see TH.stats.
    damageOf(actor) { return TH.statOf(actor.player.character, 'damage') * (actor.power && actor.power.kind === 'power' ? 2 : 1); }

    special(actor) {
      const p = actor.player, skill = TH.skills[p.character.skill];
      if (p.cooldownLeft > 0 || actor.body.stagger > 0) return;
      if (skill.use(this, actor) === false) { this.host.buzz(p, 15); this.sound('deny'); return; }
      TH.audio.skill(p.character.skill);
      this.score(actor, 'special');
      this.host.startCooldown(p, p.character.cooldown * 1000);
      actor.shout = 1.3;
      const s = actor.body;
      this.particles.burst(s.x, s.y + 1, s.z, 18, [actor.color, hex('#ffffff')], 4, 0.18, 1);
    }

    // ---- health ----

    // The difficulty that applies, see saveData.js.
    get rules() { return TH.save.rules; }

    hurt(actor, damage, vx, vy, vz) {
      const s = actor.body;
      if (s.ko || actor.safe > 0 || this.clearedAt !== null) return false;
      actor.safe = SAFE_SECONDS;
      if (actor.power && actor.power.kind === 'shield') { // the bubble takes this one
        this.endPower(actor, true);
        this.sound('shield', s);
        this.particles.burst(s.x, s.y + 0.9, s.z, 26, [hex('#8fb0ff'), hex('#ffffff')], 5, 0.2, 2);
        return false;
      }
      actor.hitFor = 0.8;
      this.world.knock(s, vx, vy, vz);
      this.host.setHp(actor.player, actor.player.hp - Math.max(1, Math.round(damage * this.rules.hurt)));
      this.particles.burst(s.x, s.y + 0.9, s.z, 12, [hex('#ff5a4e'), hex('#ffffff')], 4, 0.2, 6);
      this.sound('hurt', s);
      if (actor.player.hp > 0) return true;
      this.sound('ko');
      s.ko = true;
      this.kos++;
      this.score(actor, 'ko');
      actor.revive = 0;
      this.host.buzz(actor.player, 300);
      this.host.note(actor.player, 'Knocked out. A teammate can hold GRAB beside you.');
      return true;
    }

    heal(actor, amount) {
      if (actor.body.ko) return;
      this.sound('heal', actor.body);
      this.host.setHp(actor.player, actor.player.hp + amount);
      const s = actor.body;
      actor.cheer = 1.2;
      this.particles.burst(s.x, s.y + 0.6, s.z, 18, [hex('#7df09a'), hex('#ffffff')], 2.6, 0.2, -3);
    }

    updateRevives(dt) {
      this.actors.forEach((a) => {
        a.safe -= dt;
        const s = a.body;
        a.downFor = s.ko ? (a.revive > 0 ? 0 : (a.downFor || 0) + dt) : 0;
        if (!s.ko) return;
        const helper = this.actors.find((h) => !h.body.ko && h.body.grounded && h.body.grab &&
          Math.hypot(h.body.x - s.x, h.body.z - s.z) < REVIVE.reach && Math.abs(h.body.y - s.y) < 1);
        a.revive = helper ? a.revive + dt : Math.max(0, a.revive - dt * 2);
        const quick = Boolean(helper) && helper.player.character.kind === 'support';
        if (helper) a.reviveNeed = quick ? REVIVE.quick : REVIVE.seconds;
        this.host.note(a.player, helper ? 'Hold on, help is here.' : 'Knocked out. A teammate can hold GRAB beside you.', a.revive / a.reviveNeed);
        const tick = Math.floor(a.revive * 3);
        if (helper && tick !== a.reviveTick) this.sound('reviveTick', s, { part: a.revive / a.reviveNeed });
        a.reviveTick = tick;
        if (a.revive < a.reviveNeed) return;
        this.sound('revived');
        this.score(helper, 'revive');
        s.ko = false;
        a.revive = 0;
        a.safe = 2;
        this.host.setHp(a.player, quick ? Math.max(REVIVE.quickHp, this.rules.reviveHp) : this.rules.reviveHp);
        if (a.player.isBot) this.emote(a, 'thanks');
        this.host.note(a.player, '');
        this.host.buzz(a.player, 80);
        this.particles.burst(s.x, s.y + 0.6, s.z, 30, [hex('#7df09a'), hex('#ffffff'), a.color], 4, 0.2, -2);
      });
    }

    // ---- lava ----

    updateLava(dt) {
      const lava = this.level.lava;
      if (!lava) return;
      if (this.clearedAt === null) this.lavaClock += dt;
      const goal = this.floors[this.checkpoint].low + Math.min(lava.max, lava.y + lava.rise * (1 - this.ease) * this.lavaClock);
      this.lavaY += clamp(goal - this.lavaY, -3 * dt, 3 * dt);
      this.actors.forEach((a) => {
        const s = a.body;
        if (s.y > this.lavaY - 0.1 || s.ko || s.vy > 0) return;
        this.sound('burn', s);
        this.particles.burst(s.x, this.lavaY + 0.2, s.z, 16, [hex('#ffb03c'), hex('#ff5a2e')], 5, 0.28, 12);
        this.hurt(a, LAVA.damage, 0, 0, 0);
        if (s.ko) return;
        // Burnt, but thrown up high enough to reach for a ledge.
        const tilt = Math.hypot(s.moveX, s.moveZ);
        this.world.knock(s, tilt > 0.1 ? s.moveX * LAVA.push : 0, LAVA.kick, tilt > 0.1 ? s.moveZ * LAVA.push : 0);
        s.stagger = 0;
        s.ledgeWait = 0.2;
      });
    }

    // ---- sound ----

    // at: anything with x, so the sound comes from the right side of the screen.
    sound(name, at, options) {
      const o = Object.assign({}, options);
      if (at) {
        const r = this.camera.right, t = this.camera.target;
        o.pan = clamp(((at.x - t[0]) * r[0] + (at.z - t[2]) * r[2]) / 12, -0.8, 0.8);
      }
      TH.audio.play(name, o);
    }

    updateSound(dt) {
      const audio = TH.audio, music = audio.music;
      audio.quiet = this.speed > 2;
      const playing = this.phase === 'play';
      const big = playing && this.bossHtml ? 'boss' : null;
      music.play(audio.tryout || big || (playing ? this.level.music : 'menu'));
      const total = this.floors.length;
      const want = !playing ? 0.5 : this.clearedAt !== null ? 1 : 0.4 + 0.6 * this.checkpoint / Math.max(1, total - 1);
      music.energy += ((big ? 1 : want) - music.energy) * Math.min(1, dt * 0.8);
      music.worry = playing && !audio.tryout && this.actors.some((a) => a.body.ko);
      if (TH.testTools && TH.testTools.soundTest) TH.testTools.soundTest();
      if (!audio.tension) audio.tethers(playing ? this.world.tethers.map((t) => Math.round(t.tension * 50) / 50) : []);

      this.actors.forEach((a) => {
        const s = a.body;
        if (s.anchored && !a.wasAnchored) this.sound('anchor', s);
        a.wasAnchored = s.anchored;
        // Feet touch down twice per stride.
        const beat = Math.floor(a.pose.stride / Math.PI);
        if (beat !== a.beat && s.grounded && !s.anchored) this.sound('step', s);
        a.beat = beat;
        if (s.pulling && this.world.tethers.some((t) => (t.a === s && t.b.hauled) || (t.b === s && t.a.hauled))) this.sound('haul', s);
      });
      this.monsterSounds(dt, playing);
      this.hazards.list.forEach((h) => {
        if (h.kind !== 'vent' && h.kind !== 'wind' && h.kind !== 'laser') return;
        if (h.def.by) return;
        const near = clamp(1.2 - Math.hypot(h.x - this.camera.target[0], h.z - this.camera.target[2]) / 22, 0, 1);
        if (near > 0.05 && h.warning && !h.warned) this.sound(h.kind === 'wind' ? 'gust' : h.kind === 'laser' ? 'laserTell' : 'warn', h, { near: near });
        if (near > 0.05 && h.burning && !h.burned && h.kind !== 'wind') this.sound(h.kind === 'laser' ? 'laserOn' : 'burst', h, { near: near });
        h.warned = h.warning; h.burned = h.burning;
      });
      this.world.solids.forEach((b) => {
        if (b.def.sink && b.load > 0 && !b.wasLoaded) this.sound('sink', b);
        b.wasLoaded = b.load > 0;
      });
    }

    // Steps, moans, a heartbeat that quickens, and the wind.
    monsterSounds(dt, playing) {
      const t = this.camera.target, part = (h, far) => clamp(1.15 - Math.hypot(h.x - t[0], h.z - t[2]) / far, 0, 1);
      let wind = 0, dread = 0;
      this.hazards.list.forEach((h) => {
        if (h.kind === 'wind') { wind = Math.max(wind, h.force * part(h, 20)); return; }
        if (h.kind === 'boss' && (h.state === 'walk' || (h.state === 'act' && h.act === 'charge'))) {
          const foot = Math.floor(h.clock * (h.state === 'act' ? 16 : 6) / Math.PI);
          if (foot !== h.foot) { this.sound('tread', h, { near: part(h, 26) }); this.shake = Math.max(this.shake, 0.07); }
          h.foot = foot;
        }
        if (h.kind === 'stalker' && h.state === 'hunt') {
          const close = Math.min.apply(null, this.actors.filter((a) => !a.body.ko).map((a) => Math.hypot(a.body.x - h.x, a.body.y - h.y, a.body.z - h.z)).concat(99));
          dread = Math.max(dread, clamp(1 - (close - 2) / 13, 0, 1));
        }
        const undead = h.def.skin === 'zombie' && (h.kind === 'stalker' ? h.state === 'hunt' : h.running);
        if (!undead) return;
        h.moan = (h.moan === undefined ? Math.random() * 3 : h.moan) - dt;
        if (h.moan > 0) return;
        h.moan = 2.6 + Math.random() * 4;
        const near = part(h, 18);
        if (near > 0.1) this.sound('moan', h, { near: near });
      });
      TH.audio.wind(playing ? wind : 0);
      this.beatIn = (this.beatIn || 0) - dt;
      if (!playing || dread <= 0 || this.clearedAt !== null || this.beatIn > 0) return;
      this.beatIn = 1.05 - dread * 0.6;
      this.sound('heart', null, { near: 0.35 + dread * 0.65 });
    }

    // ---- the big ones ----

    roar(h, big) {
      TH.audio.duck(big ? 2.4 : 1.2);
      const mini = h.def.mini;
      this.sound('roar', h, { voice: mini ? MINI_VOICE[h.role] : h.def.boss, big: big, pitch: mini ? 1.55 : 1 });
      this.shake = Math.max(this.shake, big ? 0.8 : 0.3);
    }

    bossWakes(h) {
      this.roar(h, true);
      this.actors.forEach((a) => this.host.buzz(a.player, 400));
    }

    stalkerRises(h) {
      TH.audio.duck(2.6);
      this.sound('stalk', h);
      this.shake = Math.max(this.shake, 0.45);
      this.actors.forEach((a) => this.host.buzz(a.player, 250));
    }

    burnt(actor) {
      const s = actor.body;
      this.sound('zap', s);
      this.shake = Math.max(this.shake, 0.45);
      this.host.buzz(actor.player, 220);
      this.particles.burst(s.x, s.y + 0.8, s.z, 34, [hex('#ff2f45'), hex('#ffd9dc'), hex('#ff8a3c')], 7, 0.2, 6);
    }

    // full: the hit got through whole. Otherwise the armour took most of it.
    bossHit(h, dealt, full, thrown) {
      const top = h.def.mini ? 1.6 : 2.4;
      this.pop(h.x, h.y + top + 0.8, h.z, '-' + dealt, full ? 'hit' : 'weak');
      if (full) {
        this.sound(h.def.mini ? 'yelp' : 'agony', h);
        this.sound('punch', h, { power: 2 });
        this.particles.burst(h.x, h.y + top, h.z, thrown ? 34 : 20, [P.GOLD, P.PAGE, P.RED], 7, 0.26, 8);
        this.shake = Math.max(this.shake, 0.3);
        this.actors.forEach((a) => { if (!a.body.ko) a.cheer = 0.6; this.host.buzz(a.player, 40); });
      } else {
        this.sound('clank', h);
        this.particles.burst(h.x, h.y + top, h.z, 6, [hex('#cfd6e6'), P.PAGE], 4, 0.16, 8);
      }
    }

    bossHeals(h, points) {
      this.pop(h.x, h.y + (h.def.mini ? 2.4 : 3.2), h.z, '+' + points, 'heal');
      this.sound('heal', h);
      this.particles.burst(h.x, h.y + 1.5, h.z, 24, [hex('#7df09a'), hex('#ffffff')], 3, 0.24, -3);
    }

    // A helper appears or vanishes.
    poof(h) {
      this.particles.burst(h.x, h.y + 0.6, h.z, 18, [hex('#3a2a55'), hex('#b9a4e6'), hex('#ffffff')], 3.5, 0.24, 1);
    }

    bossDown(h) {
      this.sound('solved');
      this.sound('gate');
      this.actors.forEach((a) => { a.cheer = 2.5; this.host.buzz(a.player, 160); });
      this.particles.burst(h.x, h.y + 2.4, h.z, h.def.mini ? 45 : 70, P.PARTY, 9, 0.22, 7);
    }

    // Short text that floats up from a point: damage numbers, power-up names.
    pop(x, y, z, text, kind) {
      if (this.renderer.lost) return;
      if (this.pops.length >= 14) this.dropPop(this.pops[0]);
      const el = document.createElement('span');
      el.className = 'pop ' + kind;
      el.textContent = text;
      byId('tags').appendChild(el);
      this.pops.push({ el: el, x: x + (Math.random() - 0.5) * 0.8, y: y, z: z + (Math.random() - 0.5) * 0.8, age: 0 });
    }

    dropPop(p) {
      if (p.el.parentNode) p.el.parentNode.removeChild(p.el);
      this.pops = this.pops.filter((k) => k !== p);
    }

    drawPops(dt) {
      const r = this.renderer, c = r.canvas;
      this.pops.slice().forEach((p) => {
        p.age += dt;
        if (p.age > 1.1) { this.dropPop(p); return; }
        const at = r.project(p.x, p.y + p.age * 1.3, p.z);
        p.el.hidden = !at;
        if (!at) return;
        p.el.style.transform = 'translate(' + Math.round(at[0] * c.clientWidth) + 'px,' + Math.round(at[1] * c.clientHeight) + 'px) translate(-50%,-50%) scale(' + (1 + Math.max(0, 0.18 - p.age) * 3).toFixed(2) + ')';
        p.el.style.opacity = String(Math.min(1, (1.1 - p.age) * 3));
      });
    }

    quake(at, power) {
      this.sound('stomp', at);
      this.shake = Math.max(this.shake, 0.4 * power);
      this.particles.burst(at.x, at.y + 0.1, at.z, Math.round(10 + 20 * power), [P.PAGE, hex('#c9b7a4')], 4 + 3 * power, 0.26, 8);
    }

    impact(x, y, z) {
      this.sound('punch', { x: x, z: z }, { power: 2 });
      this.particles.burst(x, y, z, 18, [P.GOLD, P.PAGE], 5, 0.2, 5);
    }

    // ---- feelings ----

    // Picks a mood from what is going on. Faces, name cards and phones follow it.
    updateMoods(dt) {
      this.actors.forEach((a) => {
        const s = a.body, hp = a.player.hp / a.player.maxHp;
        a.cheer -= dt;
        a.moodFor += dt;
        const boss = this.hazards.list.find((h) => h.kind === 'boss' && (h.state === 'tell' || h.state === 'act') && this.hazards.bossDanger(h, s.x, s.z) && h.def.floor === s.floor);
        const strain = this.world.tethers.some((t) => (t.a === s || t.b === s) && t.tension > 0.55);
        let mood = 'calm';
        if (s.ko) mood = 'ko';
        else if (a.hitFor > 0 || s.stagger > 0) mood = 'hurt';
        else if (a.emoteFor > 0) mood = TH.emotes[a.emoteId].mood;
        else if (this.clearedAt !== null || a.cheer > 0) mood = 'happy';
        else if (s.reversed > 0) mood = 'dizzy';
        else if ((!s.supported && (s.vy < -11 || s.airTime > 1.2)) || boss || this.hazards.list.some((h) => h.kind === 'stalker' && h.state === 'hunt' && Math.hypot(h.x - s.x, h.z - s.z) < 5)) mood = 'scared';
        else if (s.ledge || s.vault || s.pulling || s.climbTo || (strain && s.supported) || (s.carry && s.carry.def.heavy > 0.5)) mood = 'effort';
        else if (hp <= 0.35) mood = 'tired';
        if (mood !== a.mood && (a.moodFor > 0.35 || mood === 'hurt' || mood === 'ko')) {
          a.mood = mood;
          a.moodFor = 0;
          this.chipFace(a);
          this.host.mood(a.player, mood);
        }
        a.blink -= dt;
        if (a.blink < -0.12) a.blink = 1.8 + Math.random() * 3.5;
      });
    }

    stomp(h) {
      this.sound('stomp', h);
      this.waves.push({ x: h.x, y: h.y + 0.05, z: h.z, radius: h.ring, age: 0, color: hex('#ff8a3c') });
      this.particles.burst(h.x, h.y + 0.1, h.z, 12, [hex('#fff6e0'), hex('#ff8a3c')], 4, 0.18, 6);
    }

    // ---- skill effects ----

    addZone(zone) { this.zones.push(zone); }

    wave(actor, radius, color) {
      this.waves.push({ x: actor.body.x, y: actor.body.y + 0.1, z: actor.body.z, radius: radius, age: 0, color: hex(color) });
    }

    addPlatform(x, y, z, size, seconds) {
      const b = this.world.addTemporary({ look: 'chalk', at: [x, y, z], size: size }, seconds);
      b.model = this.chalkMesh;
    }

    updateEffects(dt) {
      this.actors.forEach((a) => {
        const s = a.body, c = a.player.character, kind = a.power ? a.power.kind : '';
        s.jumpBoost = 0; s.gravityScale = 1; a.shout -= dt; a.hitFor -= dt; a.emoteFor -= dt;
        // Stats, role and power-up of the student, see characters.js.
        s.speedMul = TH.statOf(c, 'speed') * (kind === 'speed' ? POWERS.speed.times : 1);
        s.jumpMul = TH.statOf(c, 'jump') * (kind === 'jump' ? POWERS.jump.times : 1);
        s.sturdy = c.kind === 'tank' ? 0.5 : 1;
        s.strong = c.kind === 'slayer';
        s.haulMul = c.kind === 'slayer' ? 1.5 : 1;
        if (a.power && (a.power.left -= dt) <= 0) this.endPower(a, false);
        if (a.emoteFor <= 0 && !a.bubble.hidden) a.bubble.hidden = true;
      });
      this.zones = this.zones.filter((z) => (z.left -= dt) > 0);
      this.zones.forEach((z) => {
        const c = z.actor.body;
        this.actors.forEach((a) => {
          const s = a.body;
          if (Math.hypot(s.x - c.x, s.z - c.z) < z.radius && Math.abs(s.y - c.y) < 4) z.touch(a);
        });
      });
      this.waves = this.waves.filter((w) => (w.age += dt) < 0.5);
      this.chests.forEach((c) => { if (c.open >= 0) c.open += dt; });
      this.items = this.items.filter((item) => {
        item.age += dt;
        const who = item.age > 0.35 && this.actors.find((a) => !a.body.ko && a.player.hp < a.player.maxHp &&
          Math.hypot(a.body.x - item.x, a.body.z - item.z) < 0.85 && Math.abs(a.body.y - item.y) < 1.2);
        if (who) this.heal(who, item.heal);
        return !who && item.age < item.left;
      });
    }

    setBanner() {
      let title = '', text = '', stars = 0, board = '';
      if (this.phase === 'play' && this.clearedAt !== null) {
        title = 'Stage clear!';
        const level = this.level;
        text = level.name + ' in ' + clock(this.runTime) + ' (par ' + clock(level.par) + ')' + (this.newBest ? '. New best!' : '');
        stars = this.stars;
        if (this.stage === TH.campaignLength - 1) title = 'The rift is open!';
        if (!this.autoplay) board = this.boardHtml();
      } else if (this.notice && this.phase === 'play') {
        title = this.notice.title;
        text = this.notice.text;
      }
      byId('bannerStars').innerHTML = stars ? [1, 2, 3].map((n) => '<i class="' + (n <= stars ? 'on' : '') + '">\u2605</i>').join('') : '';
      byId('banner').hidden = !title;
      byId('bannerTitle').textContent = title;
      byId('bannerText').textContent = text;
      this.showTries();
      const el = byId('bannerBoard');
      if (el) { el.innerHTML = board; el.hidden = !board; byId('banner').classList.toggle('with-board', Boolean(board)); }
    }

    // Students in leaderboard order: points, then fewer knockouts, then player number.
    rankActors() {
      return this.actors.filter((a) => a.stats).sort((a, b) => b.stats.points - a.stats.points || a.stats.kos - b.stats.kos || a.player.slot - b.player.slot);
    }

    crewName() { return this.actors.map((a) => a.player.character.name).join(', '); }

    // The leaderboard after a clear: this run per student, then the best team times.
    boardHtml() {
      const rows = (this.ranking || this.rankActors()).map((a, i) => {
        const st = a.stats;
        return '<tr style="--player:' + a.player.color + '"><td>' + (i + 1) + '</td><td class="who"><i></i>' + esc(a.player.tag) + ' <small>' + esc(a.player.character.name) + '</small>' +
          (i === 0 && this.actors.length > 1 ? ' <b>MVP</b>' : '') + '</td><td>' + Math.max(0, st.points) + '</td><td>' + st.hits + '</td><td>' + st.revives + '</td><td>' + st.chests + '</td><td>' + st.kos + '</td></tr>';
      }).join('');
      const best = TH.save.boardOf(this.stage).map((r, i) => {
        const mine = this.newBest !== undefined && Math.round(this.runTime) === r.t && r.who === this.crewName();
        return '<li' + (mine ? ' class="mine"' : '') + '><span>' + (i + 1) + '.</span><b>' + clock(r.t) + '</b><em>' + '\u2605'.repeat(r.s) + '</em>' + esc(r.who) + '</li>';
      }).join('');
      const tries = this.restarts ? ' Started over ' + this.restarts + (this.restarts === 1 ? ' time.' : ' times.') : '';
      return '<table><thead><tr><th>#</th><th>Student</th><th>Points</th><th>Hits</th><th>Revives</th><th>Chests</th><th>KOs</th></tr></thead><tbody>' + rows + '</tbody></table>' +
        '<h3>Best times on this stage</h3><ol>' + best + '</ol>' +
        '<p class="board-foot">Team falls: ' + this.falls + '.' + tries + ' Press <b>' + this.controlName('JUMP') + '</b> to go on.</p>';
    }

    // {JUMP} in a hint becomes the control's name, plus the keys on a keyboard.
    setHint(text) {
      if (text === this.hintText) return;
      this.hintText = text;
      byId('hintText').innerHTML = text.replace(/\{(\w+)\}/g, (m, name) => '<b>' + this.controlName(name) + '</b>');
      this.showHintBox();
    }

    controlName(name) {
      const local = this.host.keyboard !== null;
      if (name === 'VIEW') return local ? 'Z and C' : 'the two arrow buttons';
      const keys = { JUMP: 'Space, Shift', GRAB: 'E, Enter', PUNCH: 'F, K', SPECIAL: 'Q, L', USE: 'R, J' };
      return name + (local && keys[name] ? ' (' + keys[name] + ')' : '');
    }

    showHintBox() { byId('hint').hidden = !this.hintText && !this.lesson; }

    // ---- lessons: everybody does something once, then the gate opens ----

    lessonDone(id, actor) { return Boolean(this.marks[id] && this.marks[id].has(actor.player)); }

    markLesson(actor, action) {
      const l = this.lesson;
      if (!l || l.action !== action || actor.body.floor !== l.floor) return;
      if (action === 'grab' && !actor.body.grounded) return;
      if (!this.marks[l.id]) this.marks[l.id] = new Set();
      if (this.marks[l.id].has(actor.player)) return;
      this.marks[l.id].add(actor.player);
      this.sound('tick', actor.body, { slot: actor.player.slot });
      this.host.note(actor.player, '');
    }

    updateLessons() {
      const lead = this.leadFloor();
      const l = (lead && this.level.lessons.find((k) => k.floor === lead.index && !this.world.signals[k.id])) || null;
      if (l !== this.lesson) {
        this.lesson = l;
        this.actors.forEach((a) => {
          // Skills are ready for their own lesson.
          if (l && l.action === 'special') this.host.startCooldown(a.player, 0);
          this.host.note(a.player, l ? this.lessonNote(l, a) : '');
        });
        this.showHintBox();
      }
      let html = '';
      if (l) {
        if (this.actors.filter((a) => !a.body.ko).every((a) => this.lessonDone(l.id, a))) {
          this.world.signals[l.id] = true;
          this.sound('gate');
          return;
        }
        html = this.actors.map((a) => '<span class="mark' + (this.lessonDone(l.id, a) ? ' done' : '') + '" style="--player:' + a.player.color + '">P' +
          (a.player.slot + 1) + (l.action === 'special' ? ' ' + a.player.character.skillName + ': ' + a.player.character.how : '') + '</span>').join('');
      }
      if (html !== this.lessonHtml) { this.lessonHtml = html; byId('lesson').innerHTML = html; }
    }

    lessonNote(l, a) {
      const c = a.player.character;
      return l.action === 'special' ? c.skillName + ': ' + c.about : l.text + ' to open the gate.';
    }

    // ---- rules ----

    applyRules(dt) {
      const bodies = this.actors.map((a) => a.body);
      if (!bodies.length) { this.setHint(''); return; }
      const level = this.level;

      if (this.notice && this.time > this.notice.until) { this.notice = null; this.setBanner(); }
      if (this.clearedAt === null) this.runTime += dt;
      else if (this.time - this.clearedAt > (this.autoplay ? CLEAR_SECONDS : BOARD_SECONDS)) {
        const next = this.stage + 1;
        if (this.host.adBreak && !this.autoplay) this.host.adBreak();
        if (next < TH.campaignLength) this.loadStage(next);
        else if (this.autoplay) this.loadStage(0);
        else this.showEnding();
        return;
      }

      for (let i = level.floors.length - 1; i > this.checkpoint; i--) {
        if (!level.floors[i].save) continue;
        const there = bodies.find((s) => s.grounded && !s.ko && s.floor >= i);
        if (!there) continue;
        this.checkpoint = i;
        this.lavaClock = 0;        // the lava drains back down
        this.strikes = 0;
        this.sound('checkpoint');
        this.particles.burst(there.x, there.y + 1.8, there.z, 24, [hex('#ffc93c'), hex('#ffffff')], 4, 0.16, 5);
        break;
      }
      // Each fall at the same spot makes bots, traps, tiles and lava a little slower,
      // up to 30%. The next checkpoint sets everything back to full speed.
      this.ease = Math.min(0.4, this.rules.slow + this.strikes * 0.075);
      this.world.ease = this.ease;
      this.updateLessons();

      // Back to the checkpoint only when nobody is left standing.
      const allOut = bodies.every((s) => s.ko) || this.actors.some((a) => a.downFor > LOST_SECONDS);
      const allFalling = !bodies.some((s) => s.supported && !s.ko) && bodies.some((s) => s.y < level.floors[this.checkpoint].low - (level.lava ? 11 : 9));
      if (allOut || allFalling) { this.teamDown(); return; }

      const g = level.goal;
      if (this.clearedAt === null && bodies.every((s) =>
        s.supported && !s.ko && Math.hypot(s.x - g.at[0], s.z - g.at[2]) < g.radius && Math.abs(s.y - g.at[1]) < 1.6)) {
        this.clearedAt = this.time;
        this.stars = 1 + (this.runTime <= level.par ? 1 : 0) + (this.falls + this.kos === 0 ? 1 : 0);
        this.sound('clear');
        this.newBest = !this.autoplay && TH.save.record(this.stage, this.stars, this.runTime, this.crewName());
        this.ranking = this.rankActors();
        this.ranking.forEach((a, i) => this.host.note(a.player, (i === 0 && this.ranking.length > 1 ? 'MVP! ' : '') + 'Rank ' + (i + 1) + ' of ' + this.ranking.length + ', ' + Math.max(0, a.stats.points) + ' points'));
        this.actors.forEach((a) => { if (a.player.isBot && !this.autoplay) this.emote(a, 'cheer'); });
        this.particles.burst(g.at[0], g.at[1] + 1.5, g.at[2], 90,
          [hex('#ffc93c'), hex('#4fd3ea'), hex('#ff8fc7'), hex('#b9e769')], 9, 0.2, 7);
        this.actors.forEach((a) => this.host.buzz(a.player, 200));
        this.setBanner();
      }

      // Auto play that makes no headway starts again from the checkpoint.
      if (this.autoplay && this.clearedAt === null) {
        const rank = Math.min.apply(null, bodies.map((s) => this.pilot.rank(s)));
        // A boss that loses health counts as headway too.
        const foe = this.hazards.list.reduce((sum, h) => sum + (h.kind === 'boss' && h.state !== 'sleep' ? h.hp : 0), 0);
        if (rank > this.bestRank || foe < this.foeLeft) { this.bestRank = Math.max(rank, this.bestRank); this.stuckFor = 0; }
        else if ((this.stuckFor += dt) > STUCK_SECONDS) { this.falls++; this.stalls++; this.respawn(); }
        this.foeLeft = foe;
      }

      this.catchUpPartner(dt);
      const lead = this.leadFloor();
      const solo = !this.autoplay && this.actors.some((a) => a.player.isBot);
      const byHand = TH.save.data.camera !== 'auto';
      this.setHint(this.clearedAt === null && lead ? (byHand && lead.manualHint) || (solo && lead.soloHint) || lead.hint : '');
    }

    // ---- test mode: what the AI partner does, and a measure of every jump ----

    setPartnerMode(mode) {
      if (!PARTNER_MODES[mode] || mode === this.partnerMode) return;
      const was = this.partnerMode;
      this.partnerMode = mode;
      this.actors.forEach((a) => { if (a.player.isBot) this.host.release(a.player); });
      // The rope comes back with a fresh start from the checkpoint.
      if (was === 'free' && this.phase === 'play') this.restart();
      const pick = byId('partnerMode');
      if (pick) pick.value = mode;
      this.sound('move');
    }

    // Runs after every physics step while a test mode is on.
    measureJumps() {
      this.actors.forEach((a) => {
        const s = a.body, j = a.jumpMeasure;
        if (a.player.isBot || s.ko) { a.jumpMeasure = null; return; }
        if (!j) {
          if (!s.grounded && s.jumpAge < 0.05 && s.vy > 1) a.jumpMeasure = { x: s.x, y: s.y, z: s.z, top: s.y, t: this.time };
          return;
        }
        j.top = Math.max(j.top, s.y);
        if (!s.grounded && !s.ledge && this.time - j.t < 6) return;
        a.jumpMeasure = null;
        const up = j.top - j.y, across = Math.hypot(s.x - j.x, s.z - j.z), rise = s.y - j.y;
        let text = 'Up ' + up.toFixed(1) + ' m, across ' + across.toFixed(1) + ' m';
        if (s.ledge) text += ', caught a ledge';
        else if (rise > 0.6) text += ', ' + rise.toFixed(1) + ' m higher';
        else if (rise < -0.6) text += ', ' + (-rise).toFixed(1) + ' m lower';
        this.pop(s.x, s.y + 2.3, s.z, text, 'gift');
      });
    }

    // Solo Mode: a partner who is behind and makes no headway reappears beside the human.
    catchUpPartner(dt) {
      const bot = this.actors.find((a) => a.player.source === 'bot:partner'), me = this.actors.find((a) => !a.player.isBot);
      if (!bot || !me || bot.body.ko || this.autoplay || this.partnerMode !== 'play') return;
      const rank = this.pilot.rank(bot.body);
      if (rank !== bot.lastRank || rank >= this.pilot.rank(me.body) || !me.body.grounded || me.body.ko) {
        bot.lastRank = rank;
        bot.behindFor = 0;
        return;
      }
      bot.behindFor += dt;
      if (bot.behindFor < PARTNER_SECONDS) return;
      bot.behindFor = 0;
      const m = me.body, floor = m.floor;
      if (bot.body.carry) this.world.dropItem(bot.body, true);
      bot.body.place(m.x, m.y + 1.7, m.z);
      bot.body.floor = floor;
      this.world.relayTethers();
      this.particles.burst(m.x, m.y + 1.6, m.z, 20, [bot.color, hex('#ffffff')], 3, 0.2, 1);
    }

    handleEvents() {
      const actorOf = (body) => this.actors.find((a) => a.body === body);
      const dust = [hex('#fff6e0'), hex('#e6d6bd')];
      this.world.events.forEach((e) => {
        const s = e.student;
        const actor = s && actorOf(s);
        if (e.type === 'jump') this.sound('jump', s, { slot: s.id });
        if (e.type === 'sync' || e.type === 'sling' || e.type === 'hop' || e.type === 'ledge' || e.type === 'vault') this.sound(e.type, s);
        if (e.type === 'land') this.sound('land', s, { speed: e.speed });
        if (e.type === 'punch') this.sound(e.hit ? 'punch' : 'swing', s, { power: e.power });
        if (e.type === 'take' || e.type === 'drop') this.sound(e.type, s);
        if (e.type === 'plateOn') {
          this.sound(e.plate.group && !this.world.signals[e.plate.group] ? 'note' : 'gate', null, { slot: e.plate.color || 0 });
          this.particles.burst(e.plate.at[0], e.plate.at[1] + 0.4, e.plate.at[2], 18, [P.GOLD, P.PAGE], 4, 0.18, 5);
        }
        if (e.type === 'throw') this.sound('throw', s);
        if (e.type === 'mirror') { this.sound('mirror', s); if (actor) this.host.buzz(actor.player, 120); }
        if (e.type === 'spring') {
          this.sound('boing', s);
          this.particles.burst(s.x, s.y + 0.1, s.z, 14, [P.GOLD, P.PAGE], 4, 0.18, 5);
          if (actor) { actor.pose.squash = 0.8; actor.cheer = 0.7; }
        }
        if (e.type === 'cut' || e.type === 'appear') {
          const b = e.solid, w = b.hx * 2, n = Math.min(8, Math.round(w / 1.2) + 2);
          this.sound(e.type === 'cut' ? 'snip' : 'drop', b);
          for (let i = 0; i < n; i++) this.particles.burst(b.x + b.m[0] * (i / (n - 1) - 0.5) * w, b.y, b.z + b.m[2] * (i / (n - 1) - 0.5) * w, 6, [P.RED, P.GOLD, P.PAGE], 3, 0.2, 8);
        }
        if (e.type === 'shake') this.sound('shake', e.solid);
        if (e.type === 'crumble') {
          this.sound('crumble', e.solid);
          this.particles.burst(e.solid.x, e.solid.y, e.solid.z, 10, [hex('#e8b48a'), hex('#b98a6a')], 3, 0.24, 14);
        }
        if (e.type === 'crack') this.sound('crack');
        if (e.type === 'break') this.sound('smash');
        if (e.type === 'jump') this.particles.burst(s.x, s.y + 0.1, s.z, 6, dust, 2, 0.14, 4);
        if (e.type === 'hop') this.particles.burst(s.x, s.y, s.z, 14, [ROPE.slack, hex('#ffffff')], 3, 0.18, 2);
        if (e.type === 'land' && actor) {
          actor.pose.squash = clamp(e.speed / 14, 0.2, 1);
          this.particles.burst(s.x, s.y + 0.1, s.z, 8, dust, 2.6, 0.15, 4);
        }
        if (e.type === 'sync') [s, e.mate].forEach((one) => this.pop(one.x, one.y + 2.2, one.z, 'SYNC +20%', 'hit'));
        if (e.type === 'sync' || e.type === 'sling') {
          [s, e.mate].forEach((one) => {
            this.particles.burst(one.x, one.y + 0.4, one.z, 16, [ROPE.slack, hex('#ffffff')], 4.5, 0.17, 2);
            const a = actorOf(one);
            if (a) this.host.buzz(a.player, 45);
          });
        }
        if (e.type === 'punch') {
          this.particles.burst(e.x, e.y, e.z, (e.hit ? 14 : 3) * e.power, [hex('#ffc93c'), hex('#ffffff')], e.hit ? 5 : 2, 0.18, 3);
        }
        if (e.type === 'shove' && actor) this.host.buzz(actor.player, 70);
        if (e.type === 'break' || e.type === 'crack') {
          const b = e.solid;
          this.particles.burst(b.x, b.y, b.z, e.type === 'break' ? 60 : 12, [BRICK, CRACK, hex('#ffd0c2')], 7, 0.34, 16);
        }
      });
      this.world.events.length = 0;
    }

    // ---- frame ----

    // Advances the game without drawing.
    simulate(dt) {
      this.time += dt;
      this.updateEffects(dt);
      this.pilot.update(dt);
      this.actors.forEach((a) => {
        const p = a.player, s = a.body;
        const ai = p.isBot || this.autoplay, tilt = Math.hypot(p.x, p.y), angle = Math.atan2(p.x, p.y);
        // Stick forward means "away from the camera". While the stick is held, a
        // turning camera does not bend the walk: the new view counts from the next
        // clear change of direction.
        const bend = Math.abs(Math.atan2(Math.sin(angle - a.stickAngle), Math.cos(angle - a.stickAngle)));
        if (a.walkYaw === undefined || tilt < 0.3 || bend > 0.5) { a.walkYaw = this.camera.yaw; a.stickAngle = angle; }
        const yaw = ai ? 0 : a.walkYaw, c = Math.cos(yaw), n = Math.sin(yaw);
        s.moveX = c * p.x - n * p.y;
        s.moveZ = -n * p.x - c * p.y;
        if (s.reversed > 0 && !ai) { s.moveX = -s.moveX; s.moveZ = -s.moveZ; }
        s.grab = p.held.grab;
        if (!p.held.use) a.useSpent = false;
        s.pull = p.held.use && !a.useSpent;
        if (p.held.grab) this.markLesson(a, 'grab');
      });
      if (this.partnerMode === 'free' && this.world.tethers.length) this.world.tethers.length = 0;
      const blend = this.world.advance(dt);
      if (this.partnerMode !== 'play' && !this.autoplay) this.measureJumps();
      this.hazards.update(dt);
      this.puzzles.update(dt);
      this.updateLava(dt);
      this.updateRevives(dt);
      this.handleEvents();
      this.applyRules(dt);
      this.updateMoods(dt);
      return blend;
    }

    frame(dt) {
      let blend = 1;
      this.menu.update(dt);
      // The pause menu stops everything but the picture.
      const still = this.menu.isOpen;
      if (!still) this.story.update(dt);
      if (!still) {
        this.select.update(dt);
        for (let i = 0; i < this.speed; i++) {
          blend = this.simulate(dt);
          if (TH.testTools) TH.testTools.watch();
        }
      }
      this.updatePrompts();
      this.updateSound(still ? 0 : dt);
      this.draw(still ? 0 : dt, this.snap ? 1 : blend);
      this.snap = false;
    }

    // Camera ride along the checkpoints to the goal. loop: keep going (select screen).
    startFlight(loop) {
      this.flight = { at: 0, loop: Boolean(loop) };
      this.snap = true;
    }

    flightPoint(dt) {
      const f = this.flight, F = this.floors;
      let left = f.at += dt * 10;
      for (let i = 0; i + 1 < F.length; i++) {
        const a = F[i], b = F[i + 1], d = Math.hypot(b.x - a.x, b.z - a.z);
        if (left > d) { left -= d; continue; }
        const t = left / d;
        this.camera.wantYaw = Math.atan2(a.x - b.x, a.z - b.z) + 0.25;
        this.camera.wantPitch = (a.view || CAMERA.pitch) + 0.1;
        return { x: mix(a.x, b.x, t), y: mix(a.top, b.top, t), z: mix(a.z, b.z, t) };
      }
      if (!f.loop) { this.flight = null; this.snap = true; return null; }
      f.at = 0;
      this.snap = true;
      return { x: F[0].x, y: F[0].top, z: F[0].z };
    }

    // What USE would do for each player, shown on the tag and on the phone button.
    updatePrompts() {
      const world = this.world;
      const low = (s, mate) => !mate.supported && mate.y < s.y - 1 && mate.airTime > 0.5;
      this.actors.forEach((a) => {
        const s = a.body, able = !s.ko && s.grounded;
        let text = 'Use';
        const spot = s.carry && world.plates.find((p) => p.id === s.carry.def.key && Math.hypot(p.at[0] - s.x, p.at[2] - s.z) < 1.6);
        if (spot) text = spot.kind === 'scissors' ? 'Cut' : spot.kind === 'ladder' ? 'Place' : 'Put down';
        else if (s.carry) text = 'Put down';
        else if (able && this.chestFor(s)) text = 'Open';
        else if (able && this.world.itemFor(s)) text = 'Pick up';
        else if (able && this.world.tethers.some((t) => (t.a === s && low(s, t.b)) || (t.b === s && low(s, t.a)))) text = 'Haul';
        // Loose things show on the phone only, or the screen would be full of labels.
        const near = text === 'Pick up' && world.itemFor(s);
        a.prompt = text === 'Use' || (near && !near.def.key) ? '' : text === 'Open' ? 'Open the chest' : text;
        this.host.useLabel(a.player, text);
      });
    }

    draw(dt, blend) {
      const r = this.renderer, level = this.level, world = this.world;
      const spots = this.actors.map((a) => ({
        x: mix(a.body.px, a.body.x, blend), y: mix(a.body.py, a.body.y, blend), z: mix(a.body.pz, a.body.z, blend)
      }));
      const canvas = r.canvas;
      TH.portraits.update(performance.now() / 1000);
      const guide = this.flight ? this.flightPoint(dt) : null;
      if (!guide) this.steerView();
      this.camera.update(guide ? [guide, { x: guide.x + 5, y: guide.y, z: guide.z + 4 }, { x: guide.x - 5, y: guide.y, z: guide.z - 4 }] : spots,
        canvas.clientWidth / Math.max(1, canvas.clientHeight), dt, this.snap);
      if (this.shake > 0.01) { // after the camera has moved, so the follow stays calm
        this.shake *= Math.exp(-6 * dt);
        for (let i = 0; i < 3; i++) this.camera.eye[i] += (Math.random() - 0.5) * this.shake * 0.9;
      }
      r.begin(this.camera);

      const still = Mat4.identity();
      const eye = this.camera.target;
      const inSight = (o) => Math.abs(o.x - eye[0]) < SIGHT && Math.abs(o.z - eye[2]) < SIGHT;
      this.chunks.forEach((c) => { if (Math.hypot(c.x - eye[0], c.z - eye[2]) < SIGHT + 24) r.draw(c.mesh, still, SURFACE.still); });
      r.draw(this.far, still, SURFACE.far);
      r.draw(this.clouds, Mat4.place(Math.sin(this.time * 0.03) * 6, 0, 0), { shadow: false, outline: false, shine: 0 });

      world.solids.forEach((b) => {
        if (!b.model || (b.gone && !b.held) || !inSight(b)) return;
        if (b.life !== undefined && b.life < 0.8 && Math.floor(b.life * 12) % 2) return; // blinks before it goes
        const yaw = b.pyaw + (b.yaw - b.pyaw) * blend;
        if (b.def.crumble) { // shakes until it falls. No outline or shadow: there can be many
          const j = b.fuse === null ? 0 : 0.05;
          r.draw(b.model, Mat4.place(b.x + (Math.random() - 0.5) * j, b.y + (Math.random() - 0.5) * j, b.z, yaw),
            { outline: false, shadow: false, grain: 0.6, tint: b.fuse === null ? null : [1, 0.35, 0.25, 0.35] });
          return;
        }
        if (b.def.spring) { // stretches when it has just thrown somebody up
          const m = Mat4.place(b.x, b.y, b.z, yaw), k = b.bounce > 0 ? Math.sin(b.bounce * 9) * b.bounce : 0;
          for (let n = 4; n < 8; n++) m[n] *= 1 + k * 0.5;
          r.draw(b.model, m);
          if (b.bounce > 0 && this.worldAt(b.def.floor).spring === 'jack') {
            const j = Mat4.place(b.x, b.y + 0.1, b.z, this.camera.yaw + Math.sin(b.bounce * 12) * 0.2, Math.sin(b.bounce * 15) * 0.2 * b.bounce, 0), up = Math.min(1, (1 - b.bounce) * 6) * Math.min(1, b.bounce * 3);
            for (let n = 4; n < 8; n++) j[n] *= Math.max(0.02, up);
            r.draw(this.jackMesh, j);
          }
          return;
        }
        const hurt = b.def.breakable && b.hits < b.def.breakable;
        r.draw(b.model, Mat4.place(mix(b.px, b.x, blend), mix(b.py, b.y, blend), mix(b.pz, b.z, blend), yaw, b.pitch, b.roll),
          hurt ? { grain: 0.6, tint: [0.35, 0.15, 0.2, 0.3] } : b.sunk > 0.1 ? { grain: 0.6, tint: [1, 0.35, 0.1, Math.min(0.4, b.sunk * 0.2)] } : SURFACE.moving);
      });

      if (this.lavaMesh) {
        // The sheet follows the camera in whole steps, so it never ends and never slides.
        const x = Math.round(this.camera.target[0] / 196) * 196, z = Math.round(this.camera.target[2] / 196) * 196;
        const ex = this.camera.target[0] < x ? -196 : 196, ez = this.camera.target[2] < z ? -196 : 196;
        const bob = this.lavaY + Math.sin(this.time * 0.9) * 0.06;
        const drift = Math.sin(this.time * 0.25) * 1.2;
        [[x, z], [x + ex, z], [x, z + ez], [x + ex, z + ez]].forEach((at) =>
          r.draw(this.lavaMesh, Mat4.place(at[0] + drift, bob, at[1]), { shadow: false, outline: false, lava: true }));
        if (Math.random() < 0.25 * Math.min(1, this.speed)) {
          const t0 = this.camera.target;
          this.particles.burst(t0[0] + (Math.random() - 0.5) * 34, this.lavaY, t0[2] + (Math.random() - 0.5) * 30, 2, [hex('#ffb03c'), hex('#ff6a2e')], 2.4, 0.22, 1.5);
        }
      }
      this.level.plates.forEach((p, i) => {
        if (!inSight({ x: p.at[0], z: p.at[2] })) return;
        const on = world.signals[p.id];
        if (on && p.uses) return;
        r.draw(this.plateMeshes[i], Mat4.place(p.at[0], p.at[1] - (on ? 0.03 : 0), p.at[2]), on ? { tint: [0.5, 1, 0.6, 0.4] } : null);
        const c = p.kind === 'sort' ? P.KEYS[p.color] : P.GOLD, held = this.actors.some((a) => a.body.carry && a.body.carry.def.key === p.id);
        if (!on) r.floorRing(p.at[0], p.at[1] + 0.04, p.at[2], 1.12, 1.22 + (held ? 0.16 : 0.03) * (1 + Math.sin(this.time * (held ? 8 : 4))), c, 0.9);
      });
      world.solids.forEach((b) => { // items call for attention
        if (b.def.key && !b.held && !b.gone && !world.signals[b.def.key] && inSight(b)) r.floorRing(b.x, b.y - b.hy + 0.03, b.z, 0.7, 0.8 + Math.sin(this.time * 5) * 0.05, hex('#7fdcea'), 0.9);
      });
      this.drawZones(inSight);
      this.drawPuzzles(inSight);
      this.drawHazards(inSight);
      this.drawChests(inSight);
      this.drawEffects();

      this.drawGate(level.goal);

      this.drawTethers(spots);
      this.actors.forEach((a, i) => this.drawStudent(a, spots[i], dt));
      this.particles.update(dt, r);
      if (level.theme.snowfall) this.drawSnow();
      else this.drawAir();
      this.updateBossBar();
      this.drawPops(dt);
      const t = this.camera.target;
      const f = this.camera.forward;
      r.end([t[0] + f[0] * 3.5, t[1], t[2] + f[2] * 3.5], level.theme, clamp(this.camera.distance * 1.35, 18, 34));
    }

    drawStudent(a, p, dt) {
      const r = this.renderer, world = this.world, s = a.body, canvas = r.canvas;
      const hanging = !s.supported && world.tethers.some((t) => (t.a === s || t.b === s) && t.tension > 0.15 &&
        (t.a === s ? t.b : t.a).y > s.y + 1);
      a.pose.update(s, dt * this.speed, this.time, { hanging: hanging, cheer: this.clearedAt !== null, dizzy: s.reversed > 0 });
      const flash = a.hitFor > 0 && Math.floor(a.hitFor * 14) % 2;
      const look = { outline: 0.0017, through: a.color, shine: 0.8 };
      if (s.ko) look.tint = [0.45, 0.47, 0.6, 0.35];
      else if (flash) look.tint = [1, 0.35, 0.3, 0.55];
      else if (s.iron > 0) look.tint = [0.75, 0.8, 0.9, 0.5];
      const bones = a.pose.matrices(p.x, p.y, p.z);
      r.draw(a.mesh, bones, look);
      const mood = a.mood === 'calm' && a.blink < 0 ? 'blink' : a.mood;
      r.draw(this.face(a, mood), bones, { outline: false, shadow: false, shine: 0, through: a.color, tint: look.tint });
      if (s.ko || s.reversed > 0) { // stars, or arrows that point the wrong way round
        for (let i = 0; i < 5; i++) {
          const q = this.time * (s.ko ? 3 : -4) + i * 1.257, y = p.y + (s.ko ? 0.75 : 1.85);
          r.spark(p.x + Math.sin(q) * 0.5, y + Math.sin(q * 2) * 0.05, p.z + Math.cos(q) * 0.5, 0.16, s.ko ? P.GOLD : i % 2 ? hex('#ef8fae') : hex('#7fdcea'), 1);
        }
      }

      if (a.power) {
        const c = hex(POWERS[a.power.kind].color), fading = a.power.left < 3 && Math.floor(this.time * 8) % 2;
        if (a.power.kind === 'shield') for (let i = 0; i < 14; i++) { const q = i / 14 * Math.PI * 2 + this.time * 1.5, h = 0.85 + Math.sin(q * 3 + this.time * 2) * 0.55; r.spark(p.x + Math.sin(q) * 0.62, p.y + h, p.z + Math.cos(q) * 0.62, 0.2, c, 0.75); }
        else if (!fading) for (let i = 0; i < 5; i++) { const q = (i / 5 + this.time * 0.9) % 1, k = i * 2.5 + this.time * 3; r.spark(p.x + Math.sin(k) * 0.42, p.y + 0.1 + q * 1.7, p.z + Math.cos(k) * 0.42, 0.2 * (1 - q * 0.6), c, 0.95 * (1 - q)); }
        if (!fading) r.floorRing(p.x, p.y + 0.045, p.z, 0.5, 0.58, c, 0.85, a.power.left / a.power.all);
      }

      // Landing marker: shows where an airborne student will come down.
      const floor = world.floorBelow(p.x, p.y + 0.3, p.z);
      if (floor !== null && !s.ledge) {
        const high = clamp((p.y - floor) / 3, 0, 1);
        r.floorRing(p.x, floor + 0.025, p.z, 0.36 + high * 0.12, 0.46 + high * 0.2, a.color, 0.75);
      }
      if (s.anchored) r.floorRing(p.x, p.y + 0.035, p.z, 0.56, 0.7 + Math.sin(this.time * 9) * 0.04, hex('#ffffff'), 0.9);
      if (s.ko) {
        r.floorRing(p.x, p.y + 0.04, p.z, 0.85, 1.05, hex('#2a2238'), 0.5);
        r.floorRing(p.x, p.y + 0.05, p.z, 0.85, 1.05, hex('#7df09a'), 1, a.revive / a.reviveNeed);
      }

      const at = r.project(p.x, p.y + 2.05, p.z);
      a.tag.hidden = !at;
      if (at) {
        a.tag.style.transform = 'translate(' + Math.round(at[0] * canvas.clientWidth) + 'px,' +
          Math.round(at[1] * canvas.clientHeight) + 'px) translate(-50%,-100%)';
      }
      const label = a.player.tag + (a.player.isCaptain ? ' \u2605' : '') + (s.ko ? ' needs help' : s.reversed > 0 ? ' reversed ' + Math.ceil(s.reversed) + 's' : a.shout > 0 ? ' ' + a.player.character.skillName + '!'
        : a.prompt ? ' USE: ' + a.prompt : '');
      if (a.label.textContent !== label) a.label.textContent = label;

      const hp = a.player.hp / a.player.maxHp, left = a.player.cooldownLeft;
      const bar = a.chip.querySelector('i'), line = a.chip.querySelector('em');
      bar.style.transform = 'scaleX(' + hp + ')';
      bar.style.background = hp > 0.6 ? '#5ddb7c' : hp > 0.3 ? '#ffc93c' : '#ff5d5d';
      const skill = a.power ? POWERS[a.power.kind].name + ' ' + Math.ceil(a.power.left) + 's' : a.player.character.skillName + (left > 0 ? ' ' + Math.ceil(left / 1000) + 's' : ' ready');
      if (line.textContent !== skill) line.textContent = skill;
      a.chip.classList.toggle('ko', s.ko);
      a.chip.classList.toggle('cooling', left > 0);
    }

    // Flakes in a box around the camera. Each has a fixed path, so nothing is stored.
    drawSnow() {
      const t0 = this.camera.target, size = 26;
      for (let i = 0; i < 150; i++) {
        const wrap = (v, c) => ((v - c + size * 50) % size) - size / 2 + c;
        const x = wrap(i * 7.31 + Math.sin(this.time * 0.6 + i) * 0.7 + this.time * 0.8, t0[0]), z = wrap(i * 11.17, t0[2]), y = wrap(i * 5.73 - this.time * (1.3 + (i % 5) * 0.2), t0[1] + 5);
        this.renderer.spark(x, y, z, 0.09 + (i % 4) * 0.035, [1, 1, 1], 0.85);
      }
    }

    // Small things in the air that suit the world: petals, embers, fireflies, dust.
    // Fixed paths like the snow, and no part in the game.
    drawAir() {
      const kind = AIR[this.worldAt(0).ground] || AIR.tiles, t0 = this.camera.target, size = 24, t = this.time;
      const night = (this.level.theme.stars || 0) > 0.2 && kind !== AIR.rock;
      for (let i = 0; i < 42; i++) {
        const wrap = (v, c) => ((v - c + size * 50) % size) - size / 2 + c;
        const x = wrap(i * 7.31 + Math.sin(t * 0.5 + i) * 0.9 + t * kind.wind, t0[0]), z = wrap(i * 11.17 + Math.cos(t * 0.4 + i * 2) * 0.7, t0[2]), y = wrap(i * 5.73 + t * kind.rise * (0.7 + (i % 5) * 0.15), t0[1] + 3);
        const fade = Math.min(1, (size / 2 - Math.abs(x - t0[0])) / 3, (size / 2 - Math.abs(z - t0[2])) / 3, (size / 2 - Math.abs(y - t0[1] - 3)) / 3);
        const beat = night || kind.blink ? 0.35 + 0.65 * Math.max(0, Math.sin(t * 1.6 + i * 2.4)) : 0.75;
        this.renderer.spark(x, y, z, kind.size * (0.7 + (i % 4) * 0.2), night ? AIR.night : kind.colors[i % kind.colors.length], Math.max(0, fade) * beat * 0.8);
      }
    }

    // Speed lanes, mud and mirror tiles.
    drawZones(inSight) {
      const r = this.renderer, t = this.time;
      this.level.zones.forEach((z) => {
        if (!inSight({ x: z.at[0], z: z.at[2] })) return;
        const y = z.at[1] + 0.02, w = z.size[0], d = z.size[1];
        // Zone coordinates: a to the right, f forward, both from the middle.
        const at = (a, f, up) => { const p = TH.turns.toWorld(a, -f, z.turn); return [z.at[0] + p[0], y + (up || 0), z.at[2] + p[1]]; };
        const box = (a, f, sw, sd, c, alpha, up) => r.glowQuad(at(a - sw / 2, f - sd / 2, up), at(a + sw / 2, f - sd / 2, up), at(a + sw / 2, f + sd / 2, up), at(a - sw / 2, f + sd / 2, up), c, alpha);
        if (z.kind === 'boost') {
          box(0, 0, w, d, hex('#2f8fb0'), 0.8);
          [-1, 1].forEach((s) => box(s * (w / 2 - 0.08), 0, 0.12, d, hex('#d6f5fa'), 0.95, 0.004));
          const n = 4, gap = d / n;
          for (let i = 0; i < n; i++) { // chevrons that run along
            const f = ((i / n + t * 0.9) % 1 - 0.5) * (d - 0.9), fade = Math.min(1, (d / 2 - Math.abs(f)) / 0.8), k = w * 0.3;
            [-1, 1].forEach((s) => r.glowQuad(at(0, f + gap * 0.28, 0.006), at(0, f - gap * 0.02, 0.006), at(s * k, f - gap * 0.34, 0.006), at(s * k, f - gap * 0.04, 0.006), hex('#fff6e0'), 0.95 * fade));
          }
        } else if (z.kind === 'mud') {
          const look = this.worldAt(0), c = { candy: '#b5652e', snow: '#c3d8ee', grass: '#6b5138', earth: '#7d5a3a' }[look.ground] || '#6b5f58';
          const n = Math.max(2, Math.round(w / 1.6));
          box(0, 0, w - 0.5, d - 0.3, hex(c), 0.96);
          for (let i = 0; i < n; i++) [-1, 1].forEach((s) => { const p = at((i / (n - 1) - 0.5) * (w - 1.2), s * (d / 2 - 0.25)); r.floorRing(p[0], p[1], p[2], 0, 0.45 + (i % 3) * 0.08, hex(c), 0.96); });
          for (let i = 0; i < 5; i++) { const q = (t * 0.35 + i * 0.21) % 1, p = at(Math.sin(i * 5.1) * w * 0.36, Math.cos(i * 3.7) * d * 0.28, 0.01); r.floorRing(p[0], p[1], p[2], 0.2 * q, 0.2 * q + 0.05, [1, 1, 1], 0.35 * (1 - q)); }
        } else {
          box(0, 0, w, d, hex('#8a3f78'), 0.9);
          box(0, 0, w - 0.24, d - 0.24, hex('#f0a8c8'), 0.95, 0.004);
          const n = Math.max(1, Math.round(w / 1.8));
          for (let i = 0; i < n; i++) { // two arrows going round each other
            const a = ((i + 0.5) / n - 0.5) * w, spin = -t * 2.4;
            [0, Math.PI].forEach((o) => {
              for (let k = 0; k < 7; k++) {
                const u = spin + o + k * 0.33, v = u + 0.33, R = 0.5, T = 0.09;
                r.glowQuad(at(a + Math.cos(u) * (R - T), Math.sin(u) * (R - T), 0.008), at(a + Math.cos(u) * (R + T), Math.sin(u) * (R + T), 0.008), at(a + Math.cos(v) * (R + T), Math.sin(v) * (R + T), 0.008), at(a + Math.cos(v) * (R - T), Math.sin(v) * (R - T), 0.008), hex('#8a3f78'), 1);
              }
              const u = spin + o + 2.31, tip = u + 0.5;
              r.glowQuad(at(a + Math.cos(u) * 0.26, Math.sin(u) * 0.26, 0.008), at(a + Math.cos(u) * 0.74, Math.sin(u) * 0.74, 0.008), at(a + Math.cos(tip) * 0.5, Math.sin(tip) * 0.5, 0.008), at(a + Math.cos(tip) * 0.5, Math.sin(tip) * 0.5, 0.008), hex('#8a3f78'), 1);
            });
          }
        }
      });
    }

    drawPuzzles(inSight) {
      const r = this.renderer;
      this.puzzles.list.forEach((p) => {
        const solved = this.world.signals[p.def.id], plain = p.def.kind === 'together';
        p.def.pads.forEach((at, n) => {
          if (!inSight({ x: at[0], z: at[2] })) return;
          const lit = solved ? 0.5 : Math.min(1, p.lit[n]), tint = p.wrong > 0 ? [1, 0.2, 0.15, 0.5] : lit > 0 ? [1, 1, 0.85, lit * 0.65] : plain || solved ? null : [0.12, 0.14, 0.3, 0.28];
          r.draw(this.padMeshes[plain ? 4 : n], Mat4.place(at[0], at[1] - (p.under[n] ? 0.05 : 0), at[2], Math.PI * 0), tint ? { tint: tint, shadow: false } : { shadow: false });
          if (lit > 0.05 && !solved) r.floorRing(at[0], at[1] + 0.13, at[2], 1.0, 1.0 + lit * 0.35, plain ? P.GOLD : P.KEYS[n], lit);
        });
      });
    }

    drawHazards(inSight) {
      const r = this.renderer, C = TH.creatures;
      this.hazards.shots.forEach((p) => {
        for (let k = 0; k < 5; k++) r.spark(p.x - p.vx * k * 0.018, p.y, p.z - p.vz * k * 0.018, 0.42 - k * 0.07, k ? hex('#ff8a3c') : hex('#fff6a0'), 1 - k * 0.18);
        r.floorRing(p.x, p.y - 0.5, p.z, 0, 0.2, P.INKY, 0.3);
      });
      this.hazards.list.forEach((h, i) => {
        if (h.gone || !inSight(h)) return;
        const look = h.frozen > 0 ? { tint: [0.75, 0.92, 1, 0.6] } : h.slow > 0 ? { tint: [0.8, 0.6, 1, 0.4] } : {};
        const mesh = this.hazardModels[i], dizzy = h.stun > 0, wobble = dizzy ? Math.sin(this.time * 18) * 0.25 : 0;
        const stars = (y) => { if (dizzy) for (let k = 0; k < 4; k++) { const q = this.time * 5 + k * 1.57; r.spark(h.x + Math.sin(q) * 0.45, h.y + y, h.z + Math.cos(q) * 0.45, 0.16, P.GOLD, 1); } };
        if (h.kind === 'boss') { this.drawBoss(h, mesh, look); return; }
        if (h.kind === 'wind') { this.drawWind(h, mesh); return; }
        if (h.kind === 'laser') { this.drawLaser(h, mesh); return; }
        if (h.kind === 'stalker') { this.drawStalker(h, mesh, look); return; }
        if (h.kind === 'hopper') {
          const squash = h.land ? 1.08 : 1 - (h.boom || 0) * 0.6 + Math.sin(h.clock * 5) * 0.03, wide = 2 - squash;
          const m = Mat4.place(h.x, h.y, h.z, h.yaw + wobble, 0, dizzy ? 0.35 : 0);
          for (let k = 0; k < 4; k++) { m[k] *= wide; m[4 + k] *= squash; m[8 + k] *= wide; }
          r.draw(mesh, C.poseSmall(m, h.clock, h.land ? 1 : 0, 0).slice(), look);
          if (h.land) { // shows where it lands and how far the shock reaches
            r.floorRing(h.land.x, h.home[1] + 0.04, h.land.z, h.ring - 0.14, h.ring, hex('#ff5a3c'), 0.9);
            r.floorRing(h.land.x, h.home[1] + 0.04, h.land.z, 0, h.ring * clamp(1 - h.landsIn / 0.75, 0, 1), hex('#ff8a3c'), 0.3);
          }
          stars(1.4);
          return;
        }
        if (h.kind === 'flyer') {
          const down = h.mode === 'go' ? 0.6 : h.mode === 'aim' ? -0.4 : 0;
          r.draw(mesh, C.poseSmall(Mat4.place(h.x, h.y, h.z, h.yaw + wobble, down, dizzy ? 0.5 : 0), this.time + i, 0, h.mode === 'go' ? 8 : 22).slice(), look);
          const floor = this.world.floorBelow(h.x, h.y, h.z);
          if (floor !== null && !h.land) r.floorRing(h.x, floor + 0.03, h.z, 0, 0.4, P.INKY, 0.25);
          if (h.land) {
            const k = h.mode === 'aim' ? 1 - h.left / 0.75 : 1;
            r.floorRing(h.land.x, h.home[1] + 0.04, h.land.z, 0.82, 0.95, hex('#ff5a3c'), 0.95);
            r.floorRing(h.land.x, h.home[1] + 0.04, h.land.z, 0, 0.9 * k, hex('#ff8a3c'), 0.35);
          }
          stars(1.2);
          return;
        }
        if (h.kind === 'turret') {
          r.draw(mesh, Mat4.place(h.x, h.y, h.z, h.yaw + wobble, dizzy ? 0.3 : h.aiming ? -0.08 : 0, 0), h.aiming && !dizzy ? { tint: [1, 0.3, 0.25, 0.35] } : look);
          stars(1.4);
          return;
        }
        if (h.kind === 'bot' || h.kind === 'chaser' || h.kind === 'charger') {
          const still = dizzy || h.frozen > 0, aim = h.kind === 'charger' && h.mode === 'aim';
          const go = still ? 0 : h.kind === 'bot' ? 0.7 : h.kind === 'charger' ? (h.mode === 'go' || aim ? 1.2 : 0) : h.running ? 1 : 0;
          const hop = Math.abs(Math.sin(h.clock * 11)) * 0.06 * go, shiver = aim ? (Math.random() - 0.5) * 0.06 : 0;
          r.draw(mesh, C.poseSmall(Mat4.place(h.x + shiver, h.y + hop, h.z, h.yaw + wobble, aim ? 0.16 : h.mode === 'go' ? 0.1 : 0, dizzy ? 0.3 : 0), aim ? h.clock * 1.6 : h.clock, go, 0).slice(), look);
          if (aim) {
            let long = 2;
            while (long < 11 && this.hazards.footing(h, h.x + h.dir[0] * long, h.z + h.dir[1] * long)) long += 0.5;
            this.floorLane(h.x, h.y, h.z, h.dir, long, 0.6, 1 - h.left / 0.85);
          }
          stars(1.5);
          return;
        }
        r.draw(mesh, Mat4.place(h.x, h.y, h.z, h.kind === 'sweeper' ? h.yaw : 0), look);
        if (h.kind === 'sweeper') { r.floorRing(h.x, h.y + 0.02, h.z, h.reach - 0.06, h.reach + 0.06, P.RED, 0.45); return; }
        // Vent: orange ring while it warns, flames while it burns.
        const R = h.def.radius;
        if (h.warning) r.floorRing(h.x, h.y + 0.1, h.z, R * 0.86, R * 1.05, hex('#ff7a3c'), 0.5 + Math.sin(h.clock * 30) * 0.4);
        if (h.burning) {
          const cold = h.frozen > 0;
          r.floorRing(h.x, h.y + 0.1, h.z, 0, R, hex(cold ? '#bfeaff' : '#ff8a3c'), 0.5);
          for (let k = 0; k < 22; k++) {
            const q = (k * 0.37 + (cold ? 0 : h.clock * 1.9)) % 1, a = k * 2.4;
            r.spark(h.x + Math.sin(a) * R * 0.75 * (1 - q * 0.5), h.y + 0.1 + q * 2.5, h.z + Math.cos(a) * R * 0.75 * (1 - q * 0.5),
              0.8 * (1 - q * 0.7), cold ? hex('#e6f7ff') : mixColor(hex('#ffe27a'), hex('#ff5a3c'), q), 0.8 - q * 0.5);
          }
        }
      });
    }

    // Streaks in the air, arrows on the floor before a gust, and a windsock.
    drawWind(h, mesh) {
      const r = this.renderer, d = h.def.dir, w = h.way, hx = h.def.half[0] - 1, hz = h.def.half[1] - 1, y = h.home[1];
      const gx = d[0] * w, gz = d[1] * w, across = Math.abs(d[0]) * hx + Math.abs(d[1]) * hz, along = Math.abs(d[1]) * hx + Math.abs(d[0]) * hz;
      const at = (a, f, up) => ({ x: h.x + gx * a + gz * f, y: y + up, z: h.z + gz * a - gx * f });
      const tell = h.warning ? 1 - (h.def.off - h.moment) / 0.9 : 0, white = hex('#f2fbff');
      if (h.force > 0.02 || tell > 0) {
        const power = Math.max(h.force, tell * 0.25), pale = this.worldAt(0).ground === 'snow', streak = pale ? hex('#5f93c4') : white;
        for (let i = 0; i < 34; i++) {
          const q = (i * 0.618 + this.time * (0.7 + (i % 5) * 0.12) * (0.5 + power)) % 1, a = (q * 2 - 1) * (across + 1.5), f = Math.sin(i * 12.9) * along;
          const up = 0.35 + (i % 7) * 0.36, long = 0.8 + (i % 3) * 0.5, p = [];
          for (let k = 0; k <= 4; k++) { const u = a - long * (1 - k / 4); p.push(at(u, f + Math.sin(u * 1.7 + i) * 0.16, up + Math.sin(u * 2.3 + i * 2) * 0.12)); }
          r.ribbon(p, 0.075, streak, 0.9 * power * Math.sin(q * Math.PI));
        }
      }
      if (tell > 0 || h.force > 0.02) {
        const alpha = tell > 0 ? 0.35 + 0.5 * Math.abs(Math.sin(this.time * 12)) : 0.45 * h.force, ink = hex('#3f8fd0');
        for (let n = -1; n <= 1; n++) for (let k = 0; k < 2; k++) {
          const a0 = -across * 0.4 + k * across * 0.8 + ((this.time * 1.6) % 1) * 0.5, f0 = n * along * 0.62;
          [-1, 1].forEach((s) => { const v = [at(a0 + 0.55, f0, 0.05), at(a0 + 0.2, f0, 0.05), at(a0 - 0.3, f0 + s * 0.5, 0.05), at(a0 + 0.05, f0 + s * 0.5, 0.05)].map((p) => [p.x, p.y, p.z]); r.glowQuad(v[0], v[1], v[2], v[3], ink, alpha); });
        }
      }
      const p = h.def.sock, lift = Math.max(h.force, tell * 0.5), top = y + 2.5, sock = [];
      r.draw(mesh, Mat4.place(p[0], y, p[2], 0));
      for (let k = 0; k <= 6; k++) {
        const u = k / 6 * 1.25, drop = (1 - lift) * u * 0.95 + Math.sin(this.time * (5 + lift * 16) - k) * 0.05 * k * (0.3 + lift);
        sock.push({ x: p[0] + gx * u * (0.18 + lift * 0.82), y: top - drop, z: p[2] + gz * u * (0.18 + lift * 0.82) });
      }
      for (let k = 0; k < 6; k++) r.ribbon([sock[k], sock[k + 1]], 0.34 - k * 0.03, k % 2 ? P.PAGE : P.RED, 1);
    }

    drawLaser(h, mesh) {
      const r = this.renderer, d = h.def.dir, half = h.def.half, low = Boolean(h.def.by), y = h.home[1];
      const end = (s, up, over) => ({ x: h.x + d[0] * s * (half - (over || 0)), y: y + up, z: h.z + d[1] * s * (half - (over || 0)) });
      const on = low ? h.frozen <= 0 : h.burning && h.frozen <= 0, red = hex('#ff1f3a'), hot = hex('#fff0f2');
      [-1, 1].forEach((s) => { const p = end(s, 0); r.draw(mesh, Mat4.place(p.x, y, p.z, Math.atan2(-d[0] * s, -d[1] * s)), on ? { tint: [1, 0.2, 0.25, 0.25] } : undefined); });
      const n = [d[1], -d[0]], strip = (wide, c, alpha) => {
        const a = end(-1, 0.04, 0.2), b = end(1, 0.04, 0.2);
        r.glowQuad([a.x + n[0] * wide, a.y, a.z + n[1] * wide], [b.x + n[0] * wide, b.y, b.z + n[1] * wide], [b.x - n[0] * wide, b.y, b.z - n[1] * wide], [a.x - n[0] * wide, a.y, a.z - n[1] * wide], c, alpha);
      };
      const levels = low ? [0.36] : [0.35, 0.95, 1.55, 2.15];
      if (on) {
        strip(0.46, red, 0.22 + Math.random() * 0.06);
        levels.forEach((up, i) => {
          const a = end(-1, up, 0.2), b = end(1, up, 0.2), beat = 1 + Math.sin(this.time * 40 + i) * 0.18;
          r.ribbon([a, b], 0.5 * beat, red, 0.22);
          r.ribbon([a, b], 0.2 * beat, red, 0.9);
          r.ribbon([a, b], 0.075, hot, 1);
          [a, b].forEach((p) => r.spark(p.x, p.y, p.z, 0.4 * beat, red, 0.7));
        });
      } else if (h.warning) { // thin flickering lines, then it fires
        const k = 1 - (h.def.off - h.moment) / 0.75;
        strip(0.46, red, 0.08 + 0.22 * k);
        if (Math.random() < 0.45 + k * 0.5) levels.forEach((up) => r.ribbon([end(-1, up, 0.2), end(1, up, 0.2)], 0.035, red, 0.35 + 0.5 * k));
        levels.forEach((up) => [-1, 1].forEach((s) => { const p = end(s, up, 0.2); r.spark(p.x, p.y, p.z, 0.16 + k * 0.3, red, 0.9); }));
      }
      if (!low) return;
      // Rails show where it travels.
      const by = h.def.by;
      [-1, 1].forEach((s) => {
        const x = h.home[0] + d[0] * s * half, z = h.home[2] + d[1] * s * half, q = 0.05;
        r.glowQuad([x - d[0] * q, y + 0.03, z - d[1] * q], [x + d[0] * q, y + 0.03, z + d[1] * q], [x + by[0] + d[0] * q, y + 0.03, z + by[1] + d[1] * q], [x + by[0] - d[0] * q, y + 0.03, z + by[1] - d[1] * q], red, 0.5);
      });
    }

    drawStalker(h, mesh, look) {
      const r = this.renderer;
      if (h.state === 'gone' || h.state === 'wait') return;
      const k = h.state === 'rise' ? 1 - h.left / 1.6 : h.state === 'sink' ? h.left / 1.6 : 1, dead = h.def.skin === 'zombie';
      const go = h.running ? 1 : 0.15, sway = Math.sin(h.clock * 5.5) * 0.09, lean = h.shoved > 0 ? -0.45 : h.running ? 0.14 : 0;
      r.draw(mesh, TH.creatures.poseSmall(Mat4.place(h.x, h.y - (1 - k) * 1.7, h.z, h.yaw, lean, sway), h.clock * 0.6, go, 0).slice(), look);
      r.floorRing(h.x, h.y + 0.04, h.z, 0, k < 1 ? 0.9 : 0.62, k < 1 ? hex('#1b1030') : P.INKY, k < 1 ? 0.75 : 0.35);
      if (h.state === 'hunt' && h.shoved <= 0) r.floorRing(h.x, h.y + 0.05, h.z, 0.72 + Math.sin(this.time * 6) * 0.05, 0.82 + Math.sin(this.time * 6) * 0.05, hex('#ff3048'), 0.7);
      if (k < 1) for (let i = 0; i < 12; i++) { const q = (i * 0.37 + this.time * 1.4) % 1, a = i * 2.1; r.spark(h.x + Math.sin(a) * 0.8, h.y + q * 1.4, h.z + Math.cos(a) * 0.8, 0.26 * (1 - q), hex(dead ? '#9ad06a' : '#7a4fd0'), 0.8 * (1 - q)); }
      if (!dead) for (let i = 0; i < 7; i++) { const q = (i * 0.29 + this.time * 0.9) % 1, a = i * 1.9; r.spark(h.x - Math.sin(h.yaw) * q * 1.1 + Math.sin(a) * 0.25, h.y + 0.3 + (i % 4) * 0.3 + q * 0.4, h.z - Math.cos(h.yaw) * q * 1.1 + Math.cos(a) * 0.25, 0.42 * (1 - q), hex('#2b1a4a'), 0.6 * (1 - q)); }
    }

    // Warning strip on the floor that fills up. part: 0 to 1
    floorLane(x, y, z, dir, long, half, part) {
      const at = (f, a) => [x + dir[0] * f + dir[1] * a, y + 0.045, z + dir[1] * f - dir[0] * a];
      this.renderer.glowQuad(at(0.4, -half), at(long, -half), at(long, half), at(0.4, half), hex('#ff5a3c'), 0.25);
      this.renderer.glowQuad(at(0.4, -half), at(0.4 + (long - 0.4) * part, -half), at(0.4 + (long - 0.4) * part, half), at(0.4, half), hex('#ff5a3c'), 0.35);
    }

    drawBoss(h, mesh, look) {
      const r = this.renderer, S = TH.bossShape, y = h.home[1];
      const beat = h.state === 'tired' ? 1 + Math.sin(this.time * 7) * 0.025 : h.state === 'down' || h.state === 'sleep' ? 1 + Math.sin(this.time * 2) * 0.02 : 1;
      const flash = (h.state === 'ouch' && Math.floor(this.time * 14) % 2) || h.flash > 0, mini = h.def.mini, top = mini ? 2.5 : 3.9;
      const paint = Object.assign({ outline: 0.0026 }, look, flash ? { tint: [1, 1, 1, 0.5] } : h.state === 'tired' ? { tint: [0.5, 0.6, 1, 0.16] } : null);
      if (mini) {
        // A small creature, more than twice its size. It leans and squashes where the big ones move their limbs.
        const k = h.part || 0, tell = h.state === 'tell', act = h.state === 'act', down = h.state === 'down', tired = h.state === 'tired';
        const lean = tell ? -0.3 * k : act && h.act === 'charge' ? 0.3 : tired ? 0.28 + Math.sin(this.time * 4) * 0.05 : h.state === 'ouch' ? -0.5 : 0;
        const roll = down ? 1.45 : tired ? Math.sin(this.time * 4) * 0.1 : 0;
        const squash = tell && (h.act === 'slam' || h.act === 'leap') ? 1 - 0.25 * k : act && h.act === 'slam' ? 0.8 + 0.2 * Math.min(1, k * 3) : beat;
        const hover = h.def.flies && !down ? 0.55 + Math.sin(this.time * 3) * 0.12 - (tired ? 0.45 : 0) : 0;
        const m = Mat4.place(h.x, h.y + hover + (down ? 0.5 : 0), h.z, h.yaw, lean, roll, MINI_SCALE);
        for (let n = 0; n < 3; n++) { m[n] *= 2 - squash; m[4 + n] *= squash; m[8 + n] *= 2 - squash; }
        const go = h.state === 'walk' ? 1 : act && h.act === 'charge' ? 1.6 : tell && h.act === 'charge' ? 0.8 : 0.08;
        r.draw(mesh, TH.creatures.poseSmall(m, h.clock * 0.55, go, h.def.flies && !down ? (tired ? 7 : 20) : 0).slice(), paint);
        if (!down) r.draw(this.crownMesh, Mat4.place(h.x, h.y + hover + top + 0.25 + Math.sin(this.time * 2.2) * 0.08, h.z, this.time * 1.4, 0, 0, 1.5), { shadow: false });
      } else {
        const m = Mat4.place(h.x, h.y - (h.state === 'down' ? 0.25 : 0), h.z, h.yaw, 0, 0);
        for (let k = 4; k < 8; k++) m[k] *= beat * (h.state === 'down' ? 0.86 : 1);
        r.draw(mesh, TH.creatures.poseBig(m, h.def.boss, h, this.time).slice(), paint);
      }
      if (h.state === 'sleep' || h.state === 'down') for (let k = 0; k < 3; k++) { const q = (this.time * 0.4 + k / 3) % 1; r.spark(h.x + 0.6 + q * 0.8, y + top - 0.9 + q * 1.4, h.z, 0.16 + q * 0.22, hex('#dfe9ff'), 0.8 * (1 - q)); }
      if (h.state === 'tired') for (let k = 0; k < 6; k++) { const q = this.time * 4 + k * 1.05; r.spark(h.x + Math.sin(q) * 0.9, y + top, h.z + Math.cos(q) * 0.9, 0.26, P.GOLD, 1); }
      if (h.state === 'tell' && h.act === 'call') for (let k = 0; k < 10; k++) { const q = (k * 0.37 + this.time * 1.2) % 1, a = k * 2.2; r.spark(h.x + Math.sin(a) * (2.6 - q * 2), y + 0.3 + q * 2.4, h.z + Math.cos(a) * (2.6 - q * 2), 0.3 * (1 - q), hex('#b9a4e6'), 0.9 * (1 - q)); }
      const tell = h.state === 'tell', act = h.state === 'act';
      if (h.act === 'slam' && tell) { r.floorRing(h.x, y + 0.05, h.z, h.body, h.body + 0.5 + h.part, hex('#ff5a3c'), 0.35 + 0.4 * h.part); r.floorRing(h.x, y + 0.05, h.z, h.shape.slam - 0.12, h.shape.slam, hex('#ff5a3c'), 0.5); }
      if (h.act === 'slam' && act) { r.floorRing(h.x, y + 0.06, h.z, Math.max(0, h.ring - 0.5), h.ring + 0.25, hex('#ff8a3c'), 0.9); r.floorRing(h.x, y + 0.07, h.z, h.ring, h.ring + 0.14, hex('#fff1cf'), 1); }
      if (h.act === 'charge' && tell) this.floorLane(h.x, y, h.z, h.dir, h.shape.charge, h.body + 0.4, h.part);
      if (h.act === 'breath' && (tell || act)) {
        const n = 14, cone = (long, alpha) => { for (let i = 0; i < n; i++) { const a = h.yaw + (i / n * 2 - 1) * S.BREATH.half, b = h.yaw + ((i + 1) / n * 2 - 1) * S.BREATH.half; r.glowQuad([h.x, y + 0.05, h.z], [h.x + Math.sin(a) * long, y + 0.05, h.z + Math.cos(a) * long], [h.x + Math.sin(b) * long, y + 0.05, h.z + Math.cos(b) * long], [h.x, y + 0.05, h.z], hex('#ff5a3c'), alpha); } };
        cone(h.shape.breath, 0.25); cone(h.shape.breath * (tell ? h.part : 1), 0.3);
        const cold = h.def.boss === 'yeti' || (mini && this.worldAt(h.def.floor).ground === 'snow'), odd = h.def.boss === 'alienking';
        if (act) for (let k = 0; k < 60; k++) {
          const q = (k * 0.377 + this.time * 1.8) % 1, a = h.yaw + Math.sin(k * 12.9) * S.BREATH.half * (0.35 + q * 0.6), d = 1.6 + q * 7;
          const c = cold ? mixColor(hex('#ffffff'), hex('#8fd3ea'), q) : odd ? mixColor(hex('#eaffd0'), hex('#58b368'), q) : mixColor(hex('#fff0a0'), hex('#e8402a'), q);
          r.spark(h.x + Math.sin(a) * d, y + 2.7 * (1 - Math.min(1, q * 1.5)) + 0.5 + Math.sin(k * 7) * 0.4 * q, h.z + Math.cos(a) * d, 0.5 + q * 1.3, c, 0.75 * (1 - q * 0.6));
        }
      }
      h.rocks.forEach((k) => {
        const part = clamp(1 - k.left / k.all, 0, 1);
        r.floorRing(k.x, y + 0.05, k.z, k.radius - 0.14, k.radius, hex('#ff5a3c'), 0.95);
        r.floorRing(k.x, y + 0.05, k.z, 0, k.radius * part, hex('#ff8a3c'), 0.35);
        if (!k.flies) return;
        r.draw(this.rockMesh, Mat4.place(mix(k.fx, k.x, part), y + 0.5 + Math.sin(part * Math.PI) * 5 + (1 - part) * 2.5, mix(k.fz, k.z, part), this.time * 3, this.time * 5, 0));
      });
    }

    // Name and health of the big one at the top of the screen.
    updateBossBar() {
      const lead = this.leadFloor();
      const h = this.phase === 'play' && lead && this.hazards.list.find((k) => k.kind === 'boss' && k.def.floor === lead.index && k.state !== 'sleep' && k.state !== 'down');
      const kind = h && TH.kinds[h.role];
      const html = h ? '<strong>' + (h.def.mini ? 'Mini-boss: ' : '') + this.hazards.bossTitle(h) + '</strong><b style="background:' + kind.color + '">' + kind.name + '</b>' +
        '<span><i style="width:' + Math.ceil(h.hp / h.maxHp * 100) + '%"></i><u>' + h.hp + ' / ' + h.maxHp + '</u></span><em>' +
        (h.state === 'tired' ? 'Out of breath: PUNCH now!' : h.act === 'call' && h.state === 'tell' ? 'It calls for help!' : h.state === 'walk' || h.state === 'ouch' ? 'Armour up: punches barely count' : 'Dodge!') + '</em>' : '';
      if (html === this.bossHtml) return;
      this.bossHtml = html;
      byId('bossBar').hidden = !h;
      byId('bossBar').innerHTML = html;
    }

    drawEffects() {
      const r = this.renderer;
      this.items.forEach((item) => {
        const fading = item.left - item.age < 3 && Math.floor(item.age * 8) % 2;
        if (!fading) r.draw(this.bentoMesh, Mat4.place(item.x, item.y + 0.12 + Math.sin(item.age * 3) * 0.06, item.z, item.age));
        r.floorRing(item.x, item.y + 0.03, item.z, 0.5, 0.62, hex('#7df09a'), 0.8);
      });
      this.zones.forEach((z) => {
        const s = z.actor.body, floor = this.world.floorBelow(s.x, s.y + 0.3, s.z), y = (floor === null ? s.y : floor) + 0.04;
        const color = hex(z.color), beat = (this.time * 1.6) % 1;
        r.floorRing(s.x, y, s.z, z.radius - 0.16, z.radius, color, 0.95);
        r.floorRing(s.x, y, s.z, z.radius * beat, z.radius * beat + 0.12, color, 0.6 * (1 - beat));
      });
      this.waves.forEach((w) => {
        const k = w.age / 0.5;
        r.floorRing(w.x, w.y, w.z, w.radius * k * 0.82, w.radius * k, w.color, 0.75 * (1 - k));
      });
    }

    drawTethers(spots) {
      const r = this.renderer;
      this.world.tethers.forEach((t) => {
        const ia = this.actors.findIndex((a) => a.body === t.a), ib = this.actors.findIndex((a) => a.body === t.b);
        if (ia < 0 || ib < 0) return;
        const k = t.tension;
        let color = k < 0.45 ? mixColor(ROPE.slack, ROPE.taut, k / 0.45) : mixColor(ROPE.taut, ROPE.full, (k - 0.45) / 0.45);
        color = mixColor(color, [1, 1, 1], Math.min(1, t.flash) * 0.8).map((v) => clamp(v, 0, 1));
        const n = t.nodes.length, knots = t.nodes.map((p) => ({ x: p.x, y: p.y, z: p.z }));
        // The ends follow the students as drawn this frame, and the rope near them follows along.
        [[0, 1, ia], [n - 1, -1, ib]].forEach((e) => {
          const s = spots[e[2]], p = t.nodes[e[0]], dx = s.x - p.x, dy = s.y + 0.74 - p.y, dz = s.z - p.z;
          for (let i = 0; i < 4; i++) { const q = knots[e[0] + e[1] * i], f = 1 - i / 4; q.x += dx * f; q.y += dy * f; q.z += dz * f; }
        });
        if (k > 0.8) { // a tight rope hums: it swings like a string
          const size = (k - 0.8) * 0.22 * Math.sin(this.time * 62);
          for (let i = 1; i < n - 1; i++) knots[i].y += size * Math.sin(i / (n - 1) * Math.PI * 3);
        }
        // Smooth curve through the points.
        const points = [], curve = (a, b, c, d, u) => 0.5 * (2 * b + (c - a) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (3 * b - a - 3 * c + d) * u * u * u);
        for (let i = 0; i + 1 < n; i++) {
          const a = knots[Math.max(0, i - 1)], b = knots[i], c = knots[i + 1], d = knots[Math.min(n - 1, i + 2)];
          for (let u = 0; u < 1; u += 0.5) points.push({ x: curve(a.x, b.x, c.x, d.x, u), y: curve(a.y, b.y, c.y, d.y, u), z: curve(a.z, b.z, c.z, d.z, u) });
        }
        points.push(knots[n - 1]);
        const thin = 1 - 0.28 * k;   // stretched rope gets thinner
        // Halo, thin dark edge, coloured body, bright heart.
        // The halo is a row of soft lights at even steps, so it stays round in tight bends.
        let run = 0, next = 0;
        for (let i = 0; i + 1 < points.length && run < 14; i++) {
          const p = points[i], q = points[i + 1], l = Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z);
          for (; next <= run + l && l > 0; next += 0.24) { const u = (next - run) / l; r.spark(mix(p.x, q.x, u), mix(p.y, q.y, u), mix(p.z, q.z, u), 0.72 + t.flash * 0.4 + k * 0.2, color, 0.24, true); }
          run += l;
        }
        r.ribbon(points, 0.185 * thin, ROPE.ink, 0.75);
        r.ribbon(points, 0.14 * thin, color, 1);
        r.ribbon(points, 0.1 * thin, mixColor(color, [1, 1, 1], 0.75), 0.95, true);
        // Beads of energy that run from one student to the other.
        for (let i = 0; i < 3; i++) {
          const at = ((i / 3 + this.time * 0.32) % 1) * (points.length - 1), a = Math.floor(at), u = at - a, p = points[a], q = points[Math.min(a + 1, points.length - 1)];
          r.spark(mix(p.x, q.x, u), mix(p.y, q.y, u), mix(p.z, q.z, u), 0.17, mixColor(color, [1, 1, 1], 0.6), 0.9 * Math.sin(at / (points.length - 1) * Math.PI));
        }

        if (k > 0.92) {
          const p = points[1 + Math.floor(Math.random() * (points.length - 2))];
          this.particles.burst(p.x, p.y, p.z, 2, [ROPE.full, ROPE.taut], 3, 0.13, 8);
          [this.actors[ia], this.actors[ib]].forEach((a) => {
            if (this.time < a.buzzAt) return;
            a.buzzAt = this.time + 0.6;
            this.host.buzz(a.player, 35);
          });
        }
      });
    }
  }

  // ---------------------------------------------------------------- 5. Start-up

  let game;
  try {
    game = new Game(TH.host);
  } catch (err) {
    byId('banner').hidden = false;
    byId('bannerTitle').textContent = 'This screen cannot show 3D';
    byId('bannerText').textContent = 'Tethered High needs WebGL. Try another browser or turn on hardware acceleration.';
    console.warn(err);
    return;
  }
  TH.game = game;

  let last = performance.now();
  function loop(now) {
    const ms = Math.max(0, now - last);
    last = now;
    game.renderer.adapt(ms);
    if (!TH.paused) game.frame(Math.min(ms / 1000, 0.1));
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
})();
