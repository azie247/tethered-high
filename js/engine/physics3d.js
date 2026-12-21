/*
 * Tethered High - 3D physics
 *
 * Everything here is simulation only: no drawing, no DOM, no sound. The game reads
 * positions from it and drains world.events for effects.
 *
 * Sections
 *   1. Tuning
 *   2. Solid             oriented box: island, moving platform or crate
 *   3. Overlap tests     sphere/box and box/box (separating axes)
 *   4. Student           upright capsule with a platformer controller
 *   5. Tether            elastic line between two students plus a Verlet rope for its shape
 *   6. World             fixed-step loop
 *
 * Units are metres and seconds. +Y is up. Stages run towards -Z.
 */
(function () {
  'use strict';

  // ------------------------------------------------------------------ 1. Tuning

  const TUNE = {
    step: 1 / 120,
    gravity: 24,
    maxFall: 26,

    radius: 0.38,
    height: 1.6,
    runSpeed: 6.5,
    groundAccel: 45,
    idleGrip: 22.5,       // braking while the tether pulls a student who is not moving
    airAccel: 16,
    overspeedLoss: 3,    // slow decay above run speed, keeps slingshots fast

    jumpHeight: 2,
    syncBonus: 0.2,      // +20% jump height
    syncWindow: 0.25,
    jumpCut: 0.45,
    coyote: 0.1,
    jumpBuffer: 0.12,

    ledgeReach: 1.75,    // highest ledge above the feet that hands can catch
    ledgeHang: 1.42,
    ledgeGap: 0.45,

    ropeRest: 5.6,       // slack up to here
    ropeStretch: 2.2,    // then springs this much further before the hard stop
    ropeSpring: 22,      // running back just reaches full stretch
    ropeSoft: 0.22,      // metres over which the pull fades in, so it never jerks
    ropeDamping: 3.5,
    ropeSettle: 3,       // damping on the way back between two free students: no rebound
    ropeHang: 8.5,       // ... and for somebody dangling: no bouncing up and down
    swingLoss: 0.75,     // a pendulum calms down by this share per second
    edgeSlide: 9,        // how fast the rope slides along an edge, m/s
    ropeLoose: 3.4,      // rope between two students who stand side by side
    ropeFooting: 0.7,    // share of the pull felt while standing and a mate dangles
    ropeClimbSpeed: 1.3, // a hanging student alone is slow
    ropePullSpeed: 2.1,  // each teammate who pulls adds this
    carrySpeed: 0.9,     // share of the run speed while carrying something light
    heavyDrag: 0.45,     // a thing with "heavy: 1" takes this much more off
    throwSpeed: 12,
    boostSpeed: 5.5,     // added by a speed lane
    mudSpeed: 0.5,       // share of the run speed in mud, caramel or deep snow
    windAir: 1.1,        // pull of the wind in mid-air, per second and m/s of wind
    reverseSeconds: 4,   // how long a mirror tile keeps the stick reversed
    slingSpeed: 7.5,     // jumping faster than this past an anchored mate is a slingshot
    slingSlack: 3.9,     // extra rope paid out during that flight
    slingTime: 1.3,
    slingCharge: 0.4,    // share of full stretch against an anchored mate that arms a slingshot
    slingArmed: 1.6,     // seconds the run-up stays armed after that
    slingEdge: 0.45,     // the runner takes off this far before the floor ends
    liftTime: 2.0,       // a jump at a high wall with a teammate holding on above: seconds of pull
    liftSpeed: 4.6,      // how fast the rope shortens during that pull
    liftReach: 2.6,      // the jump has to start this close to the wall
    ropeNodes: 20,

    punchReach: 1.25,
    punchDelay: 0.4,
    punchShove: 7,
    punchCrate: 8.5
  };

  const JUMP_SPEED = Math.sqrt(2 * TUNE.gravity * TUNE.jumpHeight);
  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

  // ------------------------------------------------------------------- 2. Solid

  class Solid {
    // def: { at:[x,y,z], size:[x,y,z], yaw, pitch, roll, move, spin, crate, breakable, grip }
    //   move: { by:[x,y,z], time, phase }   there and back again in "time" seconds
    //   spin: radians per second around Y
    //   shift: { by:[x,y,z], when, time }   slides there while signal "when" is on (gates)
    //   crumble: { delay, back }            falls away after being stepped on, then returns
    //   item: true                          can be carried (also needs crate: true)
    //   heavy: 0 to 1                       how much an item slows its carrier
    //   show / hide: signal                 only there after / until that signal
    //   spring: speed                       throws students up at this speed
    //   sink: { speed, rise, depth }        goes down while somebody stands on it
    constructor(def) {
      this.def = def;
      this.x = def.at[0]; this.y = def.at[1]; this.z = def.at[2];
      this.hx = def.size[0] / 2; this.hy = def.size[1] / 2; this.hz = def.size[2] / 2;
      this.yaw = def.yaw || 0;
      this.pitch = def.pitch || 0;
      this.roll = def.roll || 0;
      this.grip = def.grip === undefined ? 1 : def.grip;
      this.isMover = Boolean(def.move || def.spin || def.sink || def.shift);
      this.along = 0;              // moving platforms: 0 at the start, 1 at the far end
      this.sunk = 0;               // metres a sinking slab has gone down
      this.load = 0;               // students standing on it
      this.open = 0;               // gates: 0 closed, 1 open
      this.fuse = null;            // crumbling tiles: seconds until it falls
      this.away = 0;               // ... and until it is back
      this.held = null;            // items: the student who carries it
      this.thrown = 0;             // items: seconds left in which a throw still hurts enemies
      this.bounce = 0;             // jump pads: 1 right after a launch, for drawing
      this.isCrate = Boolean(def.crate);
      this.hits = def.breakable || 0;
      this.gone = Boolean(def.show);
      this.m = new Float64Array(9); // rows: the box's X, Y and Z axes in world space
      this.vx = 0; this.vy = 0; this.vz = 0;
      this.grounded = false;
      this.rotate();
      this.savePrevious();
    }

    rotate() {
      const cy = Math.cos(this.yaw), sy = Math.sin(this.yaw);
      const cx = Math.cos(this.pitch), sx = Math.sin(this.pitch);
      const cz = Math.cos(this.roll), sz = Math.sin(this.roll);
      const m = this.m; // Ry * Rx * Rz, stored as column axes
      m[0] = cy * cz + sy * sx * sz; m[1] = cx * sz; m[2] = -sy * cz + cy * sx * sz;
      m[3] = -cy * sz + sy * sx * cz; m[4] = cx * cz; m[5] = sy * sz + cy * sx * cz;
      m[6] = sy * cx; m[7] = -sx; m[8] = cy * cx;
      this.bounds();
    }

    bounds() {
      const m = this.m;
      this.ex = Math.abs(m[0]) * this.hx + Math.abs(m[3]) * this.hy + Math.abs(m[6]) * this.hz;
      this.ey = Math.abs(m[1]) * this.hx + Math.abs(m[4]) * this.hy + Math.abs(m[7]) * this.hz;
      this.ez = Math.abs(m[2]) * this.hx + Math.abs(m[5]) * this.hy + Math.abs(m[8]) * this.hz;
    }

    savePrevious() {
      this.px = this.x; this.py = this.y; this.pz = this.z; this.pyaw = this.yaw;
    }

    animate(time, dt, signals) {
      const d = this.def;
      this.savePrevious();
      if (d.shift) {
        const way = signals[d.shift.when] ? 1 : -1;
        this.open = clamp(this.open + way * dt / d.shift.time, 0, 1);
        this.x = d.at[0] + d.shift.by[0] * this.open;
        this.y = d.at[1] + d.shift.by[1] * this.open;
        this.z = d.at[2] + d.shift.by[2] * this.open;
      }
      if (d.move) {
        const t = (time / d.move.time + (d.move.phase || 0)) * Math.PI * 2;
        const k = (1 - Math.cos(t)) / 2; // eases at both ends
        this.along = k;
        this.x = d.at[0] + d.move.by[0] * k;
        this.y = d.at[1] + d.move.by[1] * k;
        this.z = d.at[2] + d.move.by[2] * k;
      }
      if (d.sink) {
        // A short memory, or a light step would make the slab tremble.
        this.pressed = this.load > 0 ? 0.15 : (this.pressed || 0) - dt;
        this.sunk = this.pressed > 0 ? Math.min(d.sink.depth, this.sunk + d.sink.speed * dt)
          : Math.max(0, this.sunk - d.sink.rise * dt);
        this.y = d.at[1] - this.sunk;
      }
      if (d.spin) {
        this.yaw = (d.yaw || 0) + d.spin * time;
        this.rotate();
      }
      this.vx = (this.x - this.px) / dt;
      this.vy = (this.y - this.py) / dt;
      this.vz = (this.z - this.pz) / dt;
    }

    get top() { return this.y + this.hy; }
    get level() { return this.m[4] > 0.97; }

    toLocal(x, y, z, out) {
      const dx = x - this.x, dy = y - this.y, dz = z - this.z, m = this.m;
      out[0] = dx * m[0] + dy * m[1] + dz * m[2];
      out[1] = dx * m[3] + dy * m[4] + dz * m[5];
      out[2] = dx * m[6] + dy * m[7] + dz * m[8];
      return out;
    }

    dirToWorld(x, y, z, out) {
      const m = this.m;
      out[0] = x * m[0] + y * m[3] + z * m[6];
      out[1] = x * m[1] + y * m[4] + z * m[7];
      out[2] = x * m[2] + y * m[5] + z * m[8];
      return out;
    }

    toWorld(x, y, z, out) {
      this.dirToWorld(x, y, z, out);
      out[0] += this.x; out[1] += this.y; out[2] += this.z;
      return out;
    }
  }

  // ----------------------------------------------------------- 3. Overlap tests

  const L = [0, 0, 0], N = [0, 0, 0], W = [0, 0, 0];

  // Sphere against a box. Returns the overlap depth (0 = apart) and writes the
  // direction that pushes the sphere out into "normal".
  function sphereBox(x, y, z, r, box, normal) {
    if (Math.abs(x - box.x) > box.ex + r || Math.abs(y - box.y) > box.ey + r ||
        Math.abs(z - box.z) > box.ez + r) return 0;
    box.toLocal(x, y, z, L);
    const qx = clamp(L[0], -box.hx, box.hx);
    const qy = clamp(L[1], -box.hy, box.hy);
    const qz = clamp(L[2], -box.hz, box.hz);
    const dx = L[0] - qx, dy = L[1] - qy, dz = L[2] - qz;
    const d2 = dx * dx + dy * dy + dz * dz;
    if (d2 >= r * r) return 0;
    if (d2 > 1e-10) {
      const d = Math.sqrt(d2);
      box.dirToWorld(dx / d, dy / d, dz / d, normal);
      return r - d;
    }
    // Centre is inside: leave through the nearest face.
    const fx = box.hx - Math.abs(L[0]), fy = box.hy - Math.abs(L[1]), fz = box.hz - Math.abs(L[2]);
    if (fy <= fx && fy <= fz) box.dirToWorld(0, L[1] < 0 ? -1 : 1, 0, normal);
    else if (fx <= fz) box.dirToWorld(L[0] < 0 ? -1 : 1, 0, 0, normal);
    else box.dirToWorld(0, 0, L[2] < 0 ? -1 : 1, normal);
    return r + Math.min(fx, fy, fz);
  }

  function pointInside(x, y, z, box) {
    box.toLocal(x, y, z, L);
    return Math.abs(L[0]) < box.hx && Math.abs(L[1]) < box.hy && Math.abs(L[2]) < box.hz;
  }

  // Box against box. Writes the shortest push for "a" into normal, returns the depth.
  function boxBox(a, b, normal) {
    const dx = a.x - b.x, dy = a.y - b.y, dz = a.z - b.z;
    if (Math.abs(dx) > a.ex + b.ex || Math.abs(dy) > a.ey + b.ey || Math.abs(dz) > a.ez + b.ez) return 0;
    const A = a.m, B = b.m;
    let best = Infinity;
    const test = (x, y, z, bias) => {
      const len = Math.sqrt(x * x + y * y + z * z);
      if (len < 1e-4) return true;
      x /= len; y /= len; z /= len;
      const reach =
        a.hx * Math.abs(x * A[0] + y * A[1] + z * A[2]) +
        a.hy * Math.abs(x * A[3] + y * A[4] + z * A[5]) +
        a.hz * Math.abs(x * A[6] + y * A[7] + z * A[8]) +
        b.hx * Math.abs(x * B[0] + y * B[1] + z * B[2]) +
        b.hy * Math.abs(x * B[3] + y * B[4] + z * B[5]) +
        b.hz * Math.abs(x * B[6] + y * B[7] + z * B[8]);
      const gap = x * dx + y * dy + z * dz;
      const depth = reach - Math.abs(gap);
      if (depth <= 0) return false;
      if (depth + bias < best) {
        best = depth + bias;
        const s = gap < 0 ? -1 : 1;
        normal[0] = x * s; normal[1] = y * s; normal[2] = z * s;
      }
      return true;
    };
    for (let i = 0; i < 9; i += 3) {
      if (!test(A[i], A[i + 1], A[i + 2], 0) || !test(B[i], B[i + 1], B[i + 2], 0)) return 0;
    }
    for (let i = 0; i < 9; i += 3) {
      for (let j = 0; j < 9; j += 3) {
        // The small bias prefers clean face contacts over edge contacts.
        if (!test(A[i + 1] * B[j + 2] - A[i + 2] * B[j + 1],
          A[i + 2] * B[j] - A[i] * B[j + 2],
          A[i] * B[j + 1] - A[i + 1] * B[j], 0.01)) return 0;
      }
    }
    return best;
  }

  // ----------------------------------------------------------------- 4. Student

  class Student {
    constructor(id) {
      this.id = id;
      this.x = 0; this.y = 0; this.z = 0; // feet
      this.px = 0; this.py = 0; this.pz = 0;
      this.vx = 0; this.vy = 0; this.vz = 0;
      this.faceX = 0; this.faceZ = -1;

      // Set by the game every step, in world directions.
      this.moveX = 0;
      this.moveZ = 0;
      this.grab = false;
      this.pull = false;           // USE held with empty hands
      this.floor = 0;              // number of the stage floor last stood on

      this.reset();
    }

    reset() {
      this.vx = this.vy = this.vz = 0;
      this.grounded = false;
      this.ground = null;          // Solid under the feet
      this.airTime = 0;
      this.anchored = false;
      this.ledge = null;           // { box, lx, lz, nx, nz }
      this.lostLedge = null;       // allows GRAB -> JUMP with the same thumb
      this.vault = null;
      this.slip = null;            // { nx, nz, left }: squeezing in past a closed gate
      this.jumpWish = 0;
      this.jumpAge = 9;            // seconds since the last jump
      this.jumpSynced = false;
      this.rising = false;         // holding jump still matters
      this.charged = 0;            // seconds a slingshot run-up stays armed
      this.slingRun = false;       // on the run-up right now
      this.slung = 0;              // seconds left of a slingshot flight
      this.lift = 0;               // seconds left of a pull up a wall by a teammate above
      this.heldJump = false;       // JUMP came early on the run-up and waits for the edge
      this.punchWait = 0;
      this.stagger = 0;
      this.ledgeWait = 0;

      // Set by rules and skills.
      this.ko = false;             // dead weight until revived
      this.iron = 0;               // seconds left during which nothing moves an anchor
      this.magnet = 0;             // seconds left of automatic ledge catching
      this.extraJump = 0;          // seconds left to use one jump in mid-air
      this.dash = null;            // { x, z, left }
      this.tossed = 0;             // flying after a throw: steering is gentle
      this.jumpBoost = 0;          // extra jump height, 0.25 = +25%. Cleared every frame
      this.speedMul = 1;           // from the student's stats and power-ups, set by the game
      this.jumpMul = 1;
      this.sturdy = 1;             // share of a knockback that gets through
      this.strong = false;         // heavy things do not slow this one
      this.haulMul = 1;            // pulls the rope this much faster
      this.gravityScale = 1;       // also cleared every frame
      this.grabAge = 9;            // seconds since GRAB was last held
      this.climbTo = null;         // the teammate whose rope is being climbed
      this.pulling = false;        // holding USE to haul a teammate up
      this.hauled = 0;             // how many teammates haul this one
      this.carry = null;           // the item in hand
      this.reversed = 0;           // seconds left with the stick reversed
      this.zone = null;            // floor zone underfoot: boost, mud or mirror
      this.windX = this.windZ = 0; // set by the game every frame, m/s
    }

    place(x, y, z) {
      this.reset();
      this.x = this.px = x; this.y = this.py = y; this.z = this.pz = z;
    }

    get supported() { return this.grounded || this.ledge !== null || this.vault !== null; }
    get fixed() { return this.anchored || this.ledge !== null || this.vault !== null; }
    get chestY() { return this.y + 0.75; }

    pressJump() { this.jumpWish = TUNE.jumpBuffer; }
    releaseJump() {
      // A slingshot always flies its full arc, however short the tap.
      if (this.rising && this.vy > 0 && this.slung <= 0) this.vy *= TUNE.jumpCut;
      this.rising = false;
    }
  }

  // ------------------------------------------------------------------ 5. Tether

  class Tether {
    constructor(a, b) {
      this.a = a;
      this.b = b;
      this.rest = TUNE.ropeRest;
      this.length = 0;
      this.tension = 0;            // 0 slack, 1 fully stretched
      this.pivot = null;           // the edge the rope bends over, if any
      this.flash = 0;
      this.sling = 0;
      this.locked = 0;             // seconds left as a rigid beam
      this.lockLength = 0;
      this.nodes = [];
      this.layOut();
    }

    layOut() {
      const a = this.a, b = this.b, n = TUNE.ropeNodes;
      this.nodes = [];
      for (let i = 0; i < n; i++) {
        const t = i / (n - 1);
        const x = a.x + (b.x - a.x) * t, y = a.chestY + (b.chestY - a.chestY) * t, z = a.z + (b.z - a.z) * t;
        this.nodes.push({ x: x, y: y, z: z, px: x, py: y, pz: z });
      }
    }

    // When one student hangs below an island the rope bends over its edge instead of
    // cutting through the floor. Finds that bend.
    findPivot(dt) {
      const old = this.pivot, want = this.pivotFor(this.a, this.b) || this.pivotFor(this.b, this.a);
      this.pivot = want;
      if (!want || !old || !dt) return;
      // It slides along the edge instead of hopping to the new place.
      const dx = want.x - old.x, dy = want.y - old.y, dz = want.z - old.z, far = Math.sqrt(dx * dx + dy * dy + dz * dz);
      const most = TUNE.edgeSlide * dt;
      if (far <= most || far > 4) return;
      const k = most / far;
      want.x = old.x + dx * k; want.y = old.y + dy * k; want.z = old.z + dz * k;
    }

    pivotFor(holder, hanger) {
      const box = holder.ledge ? holder.ledge.box : holder.grounded ? holder.ground : null;
      if (!box || !box.level || hanger.grounded || hanger.chestY > box.top) return null;
      const h = box.toLocal(hanger.x, box.y, hanger.z, [0, 0, 0]);
      const s = box.toLocal(holder.x, box.y, holder.z, [0, 0, 0]);
      const inside = Math.abs(h[0]) < box.hx && Math.abs(h[2]) < box.hz;
      let x, z;
      if (inside) {
        // Straight below the island: go around the closest side.
        if (box.hx - Math.abs(h[0]) < box.hz - Math.abs(h[2])) { x = h[0] < 0 ? -box.hx : box.hx; z = h[2]; }
        else { x = h[0]; z = h[2] < 0 ? -box.hz : box.hz; }
      } else {
        s[0] = clamp(s[0], -box.hx, box.hx);
        s[2] = clamp(s[2], -box.hz, box.hz);
        const dx = h[0] - s[0], dz = h[2] - s[2];
        let t = 1;
        if (Math.abs(h[0]) > box.hx) t = Math.min(t, ((dx > 0 ? box.hx : -box.hx) - s[0]) / dx);
        if (Math.abs(h[2]) > box.hz) t = Math.min(t, ((dz > 0 ? box.hz : -box.hz) - s[2]) / dz);
        x = s[0] + dx * t;
        z = s[2] + dz * t;
      }
      // Sit slightly outside the edge so the hanging student clears the wall.
      const out = TUNE.radius + 0.06;
      if (box.hx - Math.abs(x) < box.hz - Math.abs(z)) x += x < 0 ? -out : out;
      else z += z < 0 ? -out : out;
      const p = box.toWorld(x, box.hy + 0.08, z, [0, 0, 0]);
      return { x: p[0], y: p[1], z: p[2] };
    }

    // Unit direction from a student towards the rope, and the total rope length.
    measure() {
      const a = this.a, b = this.b, p = this.pivot;
      const ax = p ? p.x : b.x, ay = p ? p.y : b.chestY, az = p ? p.z : b.z;
      const bx = p ? p.x : a.x, by = p ? p.y : a.chestY, bz = p ? p.z : a.z;
      const dax = ax - a.x, day = ay - a.chestY, daz = az - a.z;
      const dbx = bx - b.x, dby = by - b.chestY, dbz = bz - b.z;
      const la = Math.sqrt(dax * dax + day * day + daz * daz) || 1e-6;
      const lb = Math.sqrt(dbx * dbx + dby * dby + dbz * dbz) || 1e-6;
      this.length = p ? la + lb : la;
      this.split = p ? la / this.length : -1;
      this.ua = [dax / la, day / la, daz / la];
      this.ub = [dbx / lb, dby / lb, dbz / lb];
    }

    lock(seconds) {
      this.findPivot();
      this.measure();
      this.locked = seconds;
      this.lockLength = clamp(this.length, 1.5, TUNE.ropeRest + TUNE.ropeStretch);
      this.flash = 1;
    }

    hoisting(s, other) { return !s.supported && other.supported && (s.climbTo === other || other.pulling || (s.lift > 0 && other.anchored)); }

    pull(dt) {
      const a = this.a, b = this.b;
      // A hanging student who holds GRAB climbs. A teammate on solid ground who holds
      // USE hauls. Together they are quick, alone either is slow.
      const up = this.sling > 0 ? null : this.hoisting(a, b) ? a : this.hoisting(b, a) ? b : null;
      if (up) {
        const other = up === a ? b : a;
        const speed = (up.climbTo === other ? TUNE.ropeClimbSpeed : 0) + (other.pulling ? TUNE.ropePullSpeed * other.haulMul : 0) +
          (up.lift > 0 && other.anchored ? TUNE.liftSpeed : 0);
        // Short enough that the hands reach the edge, however far back the holder is.
        const holderSide = up === a ? 1 - this.split : this.split;
        const least = this.pivot ? holderSide * this.length - 0.7 : 0.8;
        this.rest = Math.max(least, Math.min(this.rest, this.length) - speed * dt);
        if (other.pulling || (up.lift > 0 && other.anchored)) up.hauled++;
      }
      else if (this.sling > 0 || a.climbTo || b.climbTo || a.hauled || b.hauled) this.rest = TUNE.ropeRest + TUNE.slingSlack;
      else if (this.rest > TUNE.ropeRest) this.rest = Math.max(TUNE.ropeRest, this.rest - 5 * dt);
      else this.rest = Math.min(TUNE.ropeRest, this.rest + 5 * dt);
      this.sling -= dt;

      this.findPivot(dt);
      this.measure();
      if (this.locked > 0) {
        this.locked -= dt;
        this.rest = this.lockLength;
        this.tension = 0.2;
        return;                    // limit() keeps the length exact
      }
      const stretch = this.length - this.rest;
      this.tension = clamp(stretch / TUNE.ropeStretch, 0, 1);
      // Stretched against somebody who holds on: the makings of a slingshot.
      if (this.tension > TUNE.slingCharge) {
        const level = Math.abs(a.y - b.y) <= 1.2;
        if (level && a.anchored && !b.fixed) b.charged = TUNE.slingArmed;
        else if (level && b.anchored && !a.fixed) a.charged = TUNE.slingArmed;
      }
      if (stretch <= 0) return;

      const ua = this.ua, ub = this.ub;
      const closing = a.vx * ua[0] + a.vy * ua[1] + a.vz * ua[2] + b.vx * ub[0] + b.vy * ub[1] + b.vz * ub[2];
      // Somebody who hangs is held firmly and settles at once. Two free students are
      // drawn together without a rebound. Only an anchored mate makes a real slingshot:
      // there the stored energy comes back in full.
      const hangs = (s, other) => !s.supported && s.airTime > 0.45 && other.supported && s.chestY < other.chestY - 0.6;
      const down = hangs(a, b) ? a : hangs(b, a) ? b : null;
      const back = down ? TUNE.ropeHang : a.fixed || b.fixed || this.sling > 0 ? 0 : TUNE.ropeSettle;
      const soft = stretch * stretch / (stretch + TUNE.ropeSoft);
      const force = TUNE.ropeSpring * soft - closing * (closing < 0 ? Math.max(TUNE.ropeDamping, back) : back);
      if (down && this.sling <= 0) { // the swing dies down
        const u = down === a ? ua : ub, along = down.vx * u[0] + down.vy * u[1] + down.vz * u[2];
        const keep = Math.exp(-TUNE.swingLoss * dt);
        down.vx = u[0] * along + (down.vx - u[0] * along) * keep;
        down.vz = u[2] * along + (down.vz - u[2] * along) * keep;
      }
      const dv = clamp(force, 0, 90) * dt;
      const light = (s, other) => (!s.supported && !other.supported && (s.hauled || s.climbTo) ? 0.12 : 1);
      const da = a.supported && !b.supported && b.airTime > 0.5 ? dv * TUNE.ropeFooting : dv * light(a, b);
      const db = b.supported && !a.supported && a.airTime > 0.5 ? dv * TUNE.ropeFooting : dv * light(b, a);
      if (!a.fixed) { a.vx += ua[0] * da; a.vy += ua[1] * da; a.vz += ua[2] * da; }
      if (!b.fixed) { b.vx += ub[0] * db; b.vy += ub[1] * db; b.vz += ub[2] * db; }
    }

    // Hard stop at full stretch.
    limit() {
      const a = this.a, b = this.b;
      this.measure();
      const over = this.locked > 0 ? this.length - this.lockLength : this.length - this.rest - TUNE.ropeStretch;
      if (over <= 0 && !(this.locked > 0 && over < -0.01)) return;
      // Somebody on the way up carries those below along instead of being dragged down.
      const rising = (s) => !s.supported && (s.hauled || s.climbTo);
      const weight = (s) => (s.fixed ? 0 : s.grounded ? 0.35 : s.ko ? 0.6 : 1);
      const held = (s, other) => weight(s) * (rising(s) && !other.supported ? 0.12 : 1);
      const wa = held(a, b), wb = held(b, a), sum = wa + wb;
      if (sum === 0) {
        // Both hold on while a platform carries one away: the rope wins.
        if (over > 0.8) {
          [a, b].forEach((s) => {
            if (s.iron > 0) return;
            s.anchored = false; s.ledge = null; s.ledgeWait = 0.5; s.stagger = 0.3;
          });
        }
        return;
      }
      const ua = this.ua, ub = this.ub;
      const ka = over * wa / sum, kb = over * wb / sum;
      a.x += ua[0] * ka; a.y += ua[1] * ka; a.z += ua[2] * ka;
      b.x += ub[0] * kb; b.y += ub[1] * kb; b.z += ub[2] * kb;
      const closing = a.vx * ua[0] + a.vy * ua[1] + a.vz * ua[2] + b.vx * ub[0] + b.vy * ub[1] + b.vz * ub[2];
      if (over > 0 ? closing < 0 : closing > 0) {
        const j = -closing / sum;
        a.vx += ua[0] * j * wa; a.vy += ua[1] * j * wa; a.vz += ua[2] * j * wa;
        b.vx += ub[0] * j * wb; b.vy += ub[1] * j * wb; b.vz += ub[2] * j * wb;
      }
    }

    // Verlet rope. It decides how the tether looks and drapes, not how it pulls. The
    // drawn rope is straight exactly when the tether starts to pull.
    drape(dt, solids) {
      const nodes = this.nodes, n = nodes.length, a = this.a, b = this.b;
      const fall = -TUNE.gravity * 0.7 * dt * dt, air = Math.exp(-1.6 * dt);
      const wx = (a.windX + b.windX) * 1.3 * dt * dt, wz = (a.windZ + b.windZ) * 1.3 * dt * dt;
      for (let i = 1; i < n - 1; i++) {
        const p = nodes[i], keep = p.rests ? 0.7 : air; // rope on the floor does not slide about
        const vx = clamp(p.x - p.px, -0.25, 0.25) * keep, vy = clamp(p.y - p.py, -0.25, 0.25) * keep, vz = clamp(p.z - p.pz, -0.25, 0.25) * keep;
        p.px = p.x; p.py = p.y; p.pz = p.z;
        p.x += vx + wx; p.y += vy + fall; p.z += vz + wz;
        p.rests = false;
      }
      const pin = (p, x, y, z) => { p.x = p.px = x; p.y = p.py = y; p.z = p.pz = z; };
      const reach = this.locked > 0 || this.length >= TUNE.ropeRest ? this.length
        : TUNE.ropeLoose + (TUNE.ropeRest - TUNE.ropeLoose) * this.length / TUNE.ropeRest;
      // Over an edge, one point of the rope sits on the bend. It changes place slowly.
      let bend = -1;
      if (this.pivot) {
        const ideal = clamp(this.split * (n - 1), 2, n - 3);
        if (!this.bend || Math.abs(this.bend - ideal) > 0.8) this.bend = Math.round(ideal);
        bend = this.bend;
      } else this.bend = 0;
      let hx = 0, hy = 0, hz = 0;    // that point glides to the edge, so nothing pops
      if (bend > 0) {
        const p = nodes[bend], dx = this.pivot.x - p.x, dy = this.pivot.y - p.y, dz = this.pivot.z - p.z;
        const far = Math.sqrt(dx * dx + dy * dy + dz * dz), k = far > 10 * dt ? 10 * dt / far : 1;
        hx = p.x + dx * k; hy = p.y + dy * k; hz = p.z + dz * k;
      }
      const total = Math.max(reach, this.length + 0.02);
      const la = bend > 0 ? total * this.split / bend : total / (n - 1);
      const lb = bend > 0 ? total * (1 - this.split) / (n - 1 - bend) : la;

      // Only what the rope can touch.
      const x0 = Math.min(a.x, b.x) - 2, x1 = Math.max(a.x, b.x) + 2, z0 = Math.min(a.z, b.z) - 2, z1 = Math.max(a.z, b.z) + 2;
      const y0 = Math.min(a.y, b.y) - 2, y1 = Math.max(a.y, b.y) + 2;
      const touch = solids.filter((o) => !o.gone && o.x + o.ex > x0 && o.x - o.ex < x1 && o.z + o.ez > z0 && o.z - o.ez < z1 && o.y + o.ey > y0 && o.y - o.ey < y1);
      const passes = 14;
      for (let pass = 0; pass < passes; pass++) {
        pin(nodes[0], a.x, a.chestY, a.z);
        pin(nodes[n - 1], b.x, b.chestY, b.z);
        if (bend > 0) pin(nodes[bend], hx, hy, hz);
        for (let i = 0; i < n - 1; i++) {
          const p = nodes[i], q = nodes[i + 1], link = i < bend ? la : lb;
          const dx = q.x - p.x, dy = q.y - p.y, dz = q.z - p.z;
          const d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6;
          if (d <= link) continue;
          const held = (k) => k === 0 || k === n - 1 || k === bend;
          const wp = held(i) ? 0 : 1, wq = held(i + 1) ? 0 : 1;
          if (wp + wq === 0) continue;
          const k = (d - link) / d / (wp + wq);
          p.x += dx * k * wp; p.y += dy * k * wp; p.z += dz * k * wp;
          q.x -= dx * k * wq; q.y -= dy * k * wq; q.z -= dz * k * wq;
        }
        // A rope has some stiffness: it bends in curves, not in corners.
        for (let i = 0; i < n - 2; i++) {
          if (i + 1 === bend) continue;
          const p = nodes[i], m = nodes[i + 1], q = nodes[i + 2];
          const k = 0.06;
          m.x += ((p.x + q.x) / 2 - m.x) * k; m.y += ((p.y + q.y) / 2 - m.y) * k; m.z += ((p.z + q.z) / 2 - m.z) * k;
        }
        if (pass % 5 !== 3) continue;   // passes 3, 8 and 13
        for (let i = 1; i < n - 1; i++) {
          if (i === bend) continue;
          const p = nodes[i];
          for (let s = 0; s < touch.length; s++) {
            const depth = sphereBox(p.x, p.y, p.z, 0.08, touch[s], N);
            if (depth <= 0) continue;
            p.x += N[0] * depth; p.y += N[1] * depth; p.z += N[2] * depth;
            if (N[1] > 0.5) p.rests = true;
          }
        }
      }
    }
  }

  // ------------------------------------------------------------------- 6. World

  class World {
    // o: { plates, zones, gravity }
    //   zones: { kind: 'boost' | 'mud' | 'mirror', at: [x, y, z], half: [x, z], dir: [x, z] }
    constructor(defs, o) {
      this.solids = defs.map((d) => new Solid(d));
      this.students = [];
      this.tethers = [];
      this.events = [];            // { type, ... } drained by the game
      this.plates = o.plates || []; // { id, group, at:[x,y,z], radius }
      this.zones = o.zones || [];
      this.gravity = TUNE.gravity * (o.gravity || 1);
      this.switched = this.solids.filter((b) => b.def.show || b.def.hide);
      this.springs = this.solids.filter((b) => b.def.spring);
      this.signals = {};           // plate or lesson id -> true while on
      this.ease = 0;               // 0 to 0.3: slower crumbling after repeated falls
      this.near = this.solids;     // solids close enough to matter, refreshed often
      this.time = 0;
      this.spare = 0;
      this.tick = 0;
    }

    addStudent(id) {
      const s = new Student(id);
      this.students.push(s);
      this.students.sort((p, q) => p.id - q.id);
      this.chain();
      return s;
    }

    removeStudent(s) {
      this.students = this.students.filter((o) => o !== s);
      this.chain();
    }

    // One tether between each pair of neighbours in player order.
    chain() {
      const old = this.tethers;
      this.tethers = [];
      for (let i = 0; i + 1 < this.students.length; i++) {
        const a = this.students[i], b = this.students[i + 1];
        this.tethers.push(old.find((t) => t.a === a && t.b === b) || new Tether(a, b));
      }
    }

    // A platform that disappears by itself after "seconds".
    addTemporary(def, seconds) {
      const b = new Solid(def);
      b.life = seconds;
      this.solids.push(b);
      return b;
    }

    // Throws a student back. Holding GRAB during Iron Anchor shrugs it off.
    knock(s, vx, vy, vz) {
      if (s.iron > 0 && s.grab) return false;
      if (s.carry) this.dropItem(s, true);
      s.anchored = false;
      s.ledge = null;
      s.vault = null;
      s.dash = null;
      s.vx = vx * s.sturdy; s.vy = vy; s.vz = vz * s.sturdy;
      s.grounded = false;
      s.ground = null;
      s.ledgeWait = 0.35;
      s.stagger = 0.3;
      return true;
    }

    relayTethers() {
      this.tethers.forEach((t) => { t.rest = TUNE.ropeRest; t.sling = 0; t.locked = 0; t.pivot = null; t.layOut(); });
    }

    emit(type, data) { this.events.push(Object.assign({ type: type }, data)); }

    // Advances by real time in fixed steps. Returns 0-1, how far to blend from the
    // previous step to the current one when drawing.
    advance(seconds) {
      this.spare = Math.min(this.spare + seconds, 0.1);
      while (this.spare >= TUNE.step) {
        this.step(TUNE.step);
        this.spare -= TUNE.step;
      }
      return this.spare / TUNE.step;
    }

    step(dt) {
      this.time += dt;
      this.tick++;
      const students = this.students, solids = this.solids;
      for (const s of students) { s.hauled = 0; s.pulling = s.pull && s.grounded && !s.ko && !s.carry && s.stagger <= 0; }

      if (this.tick % 12 === 1) this.findNear();
      this.readPlates();
      for (const b of this.switched) this.switchSolid(b);
      for (const b of this.springs) b.bounce = Math.max(0, b.bounce - dt * 1.6);
      for (const b of solids) b.load = 0;
      for (const s of students) {
        const under = s.ledge ? s.ledge.box : s.ground;
        if (under) under.load++;
      }
      for (const b of solids) {
        if (b.isMover) b.animate(this.time, dt, this.signals);
        if (b.def.crumble) this.crumble(b, dt);
        if (b.life !== undefined) b.life -= dt;
      }
      if (solids.some((b) => b.life <= 0)) this.solids = solids.filter((b) => !(b.life <= 0));
      for (const s of students) {
        s.px = s.x; s.py = s.y; s.pz = s.z;
        this.carry(s);
        this.control(s, dt);
      }
      for (const s of students) this.chooseClimb(s);
      for (const t of this.tethers) t.pull(dt);
      for (const s of students) this.integrate(s, dt);
      for (const b of this.near) if (b.isCrate && !b.gone) this.moveCrate(b, dt);
      for (const s of students) if (s.carry) this.holdItem(s);
      for (let i = 0; i < 2; i++) for (const t of this.tethers) t.limit();

      for (const s of students) { s.wasGrounded = s.grounded; s.grounded = false; s.ground = null; s.hitSpeed = s.vy; }
      for (let pass = 0; pass < 2; pass++) {
        for (const s of students) if (!s.ledge) this.collide(s);
        for (let i = 0; i < students.length; i++) {
          for (let j = i + 1; j < students.length; j++) this.bump(students[i], students[j]);
        }
      }
      for (const s of students) this.settle(s, dt);
      if (this.tick % 2 === 0) for (const t of this.tethers) t.drape(dt * 2, this.near);
      for (const t of this.tethers) t.flash = Math.max(0, t.flash - dt * 2.5);
    }

    findNear() {
      const reach = 15;
      this.near = this.solids.filter((b) => this.students.some((s) =>
        Math.abs(s.x - b.x) < b.ex + reach && Math.abs(s.z - b.z) < b.ez + reach) || b.def.move);
    }

    crumble(b, dt) {
      const c = b.def.crumble;
      if (b.gone) {
        b.away -= dt;
        const blocked = this.students.some((s) => Math.abs(s.x - b.x) < b.ex + 0.4 && Math.abs(s.z - b.z) < b.ez + 0.4 &&
          s.y < b.y + b.ey + 0.2 && s.y + TUNE.height > b.y - b.ey);
        if (b.away <= 0 && !blocked) { b.gone = false; b.fuse = null; }
        return;
      }
      if (b.fuse === null) {
        if (b.load > 0) {
          // Bigger teams need longer to get across, so tiles wait for them.
          b.fuse = c.delay * (1 + this.ease) * (1 + 0.25 * Math.max(0, this.students.length - 2));
          this.emit('shake', { solid: b });
        }
        return;
      }
      b.fuse -= dt;
      if (b.fuse <= 0) { b.gone = true; b.away = c.back; this.emit('crumble', { solid: b }); }
    }

    // An item on a plate switches its signal on for good, so a gate can never close
    // behind half the team.
    readPlates() {
      for (const p of this.plates) {
        if (this.signals[p.id]) continue;
        const on = this.near.some((b) => b.def.key === p.id && !b.gone && Math.hypot(b.x - p.at[0], b.z - p.at[2]) < p.radius &&
          Math.abs(b.y - b.hy - p.at[1]) < 0.35);
        if (!on) continue;
        this.signals[p.id] = true;
        if (p.group && this.plates.every((q) => q.group !== p.group || this.signals[q.id])) this.signals[p.group] = true;
        if (p.uses) this.solids.find((b) => b.def.key === p.id).gone = true; // the ladder is in its place now
        this.emit('plateOn', { plate: p });
      }
    }

    switchSolid(b) {
      const d = b.def, gone = d.show ? !this.signals[d.show] : Boolean(this.signals[d.hide]);
      if (gone === b.gone) return;
      b.gone = gone;
      this.emit(gone ? 'cut' : 'appear', { solid: b });
    }

    zoneAt(s) {
      for (const z of this.zones) {
        if (Math.abs(s.x - z.at[0]) < z.half[0] && Math.abs(s.z - z.at[2]) < z.half[1] && Math.abs(s.y - z.at[1]) < 0.5) return z;
      }
      return null;
    }

    // ---- carrying ----

    itemFor(s) {
      let best = null, far = 1.5;
      for (const b of this.near) {
        if (!b.def.item || b.gone || Math.abs(b.y - s.y - 0.4) > 1.2) continue;
        if (b.def.key && this.signals[b.def.key]) continue;                 // already where it belongs
        const d = Math.hypot(b.x - s.x, b.z - s.z) - (b.def.key ? 0.8 : 0); // puzzle items come first
        if (d < far) { far = d; best = b; }
      }
      return best;
    }

    // USE pressed. Returns 'take', 'drop' or '' when there was nothing to do.
    useHands(s) {
      if (s.ko || s.ledge || s.vault || s.stagger > 0) return '';
      if (s.carry) return this.dropItem(s) ? 'drop' : '';
      const b = this.itemFor(s);
      if (!b) return '';
      b.held = s;
      b.gone = true;               // no collisions while in hand
      s.carry = b;
      s.anchored = false;
      this.holdItem(s);
      this.emit('take', { student: s, solid: b });
      return 'take';
    }

    holdItem(s) {
      const b = s.carry;
      b.savePrevious();
      b.x = s.x + s.faceX * 0.5;
      b.y = s.y + 0.68 + b.hy * 0.5;
      b.z = s.z + s.faceZ * 0.5;
      b.vx = b.vy = b.vz = 0;
    }

    // Puts the item down in front, or onto a plate within reach. force: drop it even
    // over the edge (it then finds its own way home).
    dropItem(s, force) {
      const b = s.carry;
      if (!b) return false;
      const plate = this.plates.find((p) => p.id === b.def.key && Math.hypot(p.at[0] - s.x, p.at[2] - s.z) < 1.6 && Math.abs(p.at[1] - s.y) < 1.1);
      let x = s.x + s.faceX * 0.95, z = s.z + s.faceZ * 0.95;
      if (plate) { x = plate.at[0]; z = plate.at[2]; }
      let floor = this.floorBelow(x, s.y + 0.5, z);
      const walled = this.near.some((o) => !o.gone && pointInside(x, s.y + 0.6, z, o));
      if (!force && (floor === null || s.y - floor > 2 || walled)) {
        if (!s.grounded) return false;
        x = s.x; z = s.z; floor = s.y;   // no room ahead: set it down here and stand on it
      }
      s.carry = null;
      b.held = null;
      b.gone = false;
      b.x = x; b.z = z;
      b.y = (floor !== null && s.y - floor <= 2 ? floor : s.y) + b.hy + 0.02;
      b.vx = b.vy = b.vz = 0;
      b.savePrevious();
      this.emit('drop', { student: s, solid: b });
      return true;
    }

    // PUNCH with something in hand. It flies in an arc and knocks enemies over.
    throwItem(s) {
      const b = s.carry;
      if (!b || s.ko || s.stagger > 0) return false;
      const k = 1 - 0.3 * (b.def.heavy || 0);
      s.carry = null;
      b.held = null;
      b.gone = false;
      b.x = s.x + s.faceX * 0.7; b.z = s.z + s.faceZ * 0.7; b.y = s.y + 1.1;
      b.vx = s.faceX * TUNE.throwSpeed * k + s.vx * 0.4; b.vz = s.faceZ * TUNE.throwSpeed * k + s.vz * 0.4; b.vy = 4.5;
      b.grounded = false;
      b.thrown = 1.3;
      b.savePrevious();
      s.punchWait = TUNE.punchDelay;
      this.emit('throw', { student: s, solid: b });
      return true;
    }

    sendHome(b) {
      if (b.def.key && this.signals[b.def.key]) return;
      if (b.held) { b.held.carry = null; b.held = null; }
      b.gone = false;
      b.x = b.def.at[0]; b.y = b.def.at[1]; b.z = b.def.at[2];
      b.vx = b.vy = b.vz = 0;
      b.lost = 0;
      b.savePrevious();
    }

    // Hanging and holding GRAB: pick one rope to climb. With a teammate on each side
    // the stick decides, and the other rope pays out instead of pulling back.
    chooseClimb(s) {
      s.climbTo = null;
      if (!s.grab || s.ko || s.supported) return;
      let best = -Infinity;
      for (const t of this.tethers) {
        const mate = t.a === s ? t.b : t.b === s ? t.a : null;
        if (!mate || !mate.supported || t.sling > 0) continue;
        const dx = mate.x - s.x, dz = mate.z - s.z, d = Math.sqrt(dx * dx + dz * dz) || 1;
        const score = (dx * s.moveX + dz * s.moveZ) / d * 10 + mate.y - s.y - d * 0.1;
        if (score > best) { best = score; s.climbTo = mate; }
      }
    }

    // Moves a student along with the platform they stand on or hang from.
    carry(s) {
      const box = s.ledge ? s.ledge.box : s.ground;
      if (!box || !box.isMover) return;
      const c = Math.cos(box.yaw - box.pyaw), n = Math.sin(box.yaw - box.pyaw);
      const dx = s.x - box.px, dz = s.z - box.pz;
      s.x = box.x + dx * c + dz * n;
      s.z = box.z - dx * n + dz * c;
      s.y += box.y - box.py;
      const fx = s.faceX;
      s.faceX = fx * c + s.faceZ * n;
      s.faceZ = -fx * n + s.faceZ * c;
    }

    control(s, dt) {
      s.jumpWish -= dt;
      s.jumpAge += dt;
      s.charged -= dt;
      // Just jumped off one of the steps beside a high wall: the next edge counts as a step too.
      s.fromStep = s.grounded && s.ground && s.ground.def && s.ground.def.step ? 0.9 : (s.fromStep || 0) - dt;
      s.slung -= dt;
      s.lift = s.grounded && s.jumpAge > 0.25 ? 0 : s.lift - dt;
      s.punchWait -= dt;
      s.stagger -= dt;
      s.ledgeWait -= dt;
      s.iron -= dt;
      s.magnet -= dt;
      s.extraJump -= dt;
      s.tossed -= dt;
      s.reversed -= dt;
      s.zone = s.grounded ? this.zoneAt(s) : null;
      if (s.zone && s.zone.kind === 'mirror') {
        if (s.reversed <= 0) this.emit('mirror', { student: s });
        s.reversed = TUNE.reverseSeconds;
      }
      s.grabAge = s.grab ? 0 : s.grabAge + dt;
      if (s.carry && s.grab) this.dropItem(s, true); // hands are needed for something else
      if (s.slip) {
        s.vx = -s.slip.nx * 3.6; s.vz = -s.slip.nz * 3.6;
        if ((s.slip.left -= dt) <= 0) s.slip = null;
        return;
      }
      if (s.ko && s.vault) { this.runVault(s, dt); return; }
      if (s.ko) {
        if (s.carry) this.dropItem(s, true);
        s.anchored = false;
        s.ledge = s.dash = null;
        s.jumpWish = 0;
        if (s.grounded) {
          const v = Math.sqrt(s.vx * s.vx + s.vz * s.vz), k = v > 12 * dt ? 1 - 12 * dt / v : 0;
          s.vx *= k; s.vz *= k;
        }
        return;
      }
      if (s.lostLedge) {
        s.lostLedge.left -= dt;
        if (s.lostLedge.left <= 0) s.lostLedge = null;
      }

      let mx = s.moveX, mz = s.moveZ;
      let tilt = Math.sqrt(mx * mx + mz * mz);
      if (tilt > 1) { mx /= tilt; mz /= tilt; tilt = 1; }
      if (s.stagger > 0) { mx = mz = tilt = 0; }

      // Ledge: hold on, climb up with JUMP, let go by releasing GRAB.
      if (s.ledge) {
        if (s.jumpWish > 0) this.startVault(s, s.ledge);
        else if (!s.grab && !s.ledge.auto) {
          s.lostLedge = { box: s.ledge.box, nx: s.ledge.nx, nz: s.ledge.nz, left: 0.18, through: s.ledge.through };
          s.ledge = null;
          s.ledgeWait = 0.25;
        } else {
          s.vx = s.vy = s.vz = 0;
          return;
        }
      } else if (s.lostLedge && s.jumpWish > 0) this.startVault(s, s.lostLedge);

      if (s.vault) { this.runVault(s, dt); return; }

      if (s.dash) {
        s.dash.left -= dt;
        s.vx = s.dash.x; s.vz = s.dash.z;
        if (s.dash.left <= 0) { s.vx *= 0.6; s.vz *= 0.6; s.dash = null; }
        if (s.jumpWish > 0 && s.grounded) this.jump(s);
        return;
      }

      s.anchored = (s.grab || s.pulling) && s.grounded && s.stagger <= 0;
      if (tilt > 0.05) {
        const turn = 1 - Math.exp(-16 * dt);
        s.faceX += (mx / tilt - s.faceX) * turn;
        s.faceZ += (mz / tilt - s.faceZ) * turn;
        const f = Math.sqrt(s.faceX * s.faceX + s.faceZ * s.faceZ);
        if (f > 0.05) { s.faceX /= f; s.faceZ /= f; } else { s.faceX = mx / tilt; s.faceZ = mz / tilt; }
      }

      // Slingshot run-up: the snap of the rope carries the runner past the teammate who
      // holds on. The take-off comes by itself where the floor ends, and JUMP pressed too
      // early waits for that spot, so nobody has to hit the edge at full speed.
      s.slingRun = s.grounded && s.charged > 0 && this.slingRunning(s);
      // The run-up ended without a take-off: a JUMP that was kept back happens now.
      if (!s.slingRun && s.heldJump) { s.heldJump = false; s.jumpWish = s.grounded ? TUNE.jumpBuffer : 0; }
      if (s.slingRun && this.floorAhead(s, TUNE.slingEdge)) {
        if (s.jumpWish > 0) { s.jumpWish = TUNE.jumpBuffer; s.heldJump = true; }
      }
      else if (s.slingRun && (s.jumpWish > 0 || s.vx * s.vx + s.vz * s.vz > TUNE.slingSpeed * TUNE.slingSpeed)) {
        s.heldJump = false;
        this.jump(s);
      }
      else if (s.jumpWish > 0 && (s.grounded || s.airTime < TUNE.coyote || this.skimming(s)) && s.jumpAge > 0.15) this.jump(s);
      else if (s.jumpWish > 0 && s.extraJump > 0 && !s.grounded && s.jumpAge > 0.15) {
        s.extraJump = 0;
        this.jump(s);
        this.emit('hop', { student: s });
      }

      if (s.anchored) { s.vx = s.vz = 0; return; }

      const speed = Math.sqrt(s.vx * s.vx + s.vz * s.vz);
      // On a slingshot run-up a rough push in the right direction is enough.
      const along = tilt > (s.slingRun ? 0.3 : 0.5) && speed > TUNE.runSpeed * s.speedMul &&
        (s.vx * mx + s.vz * mz) / (speed * tilt) > (s.slingRun ? 0.2 : 0.5);
      const mud = s.zone && s.zone.kind === 'mud', lane = s.zone && s.zone.kind === 'boost' ? s.zone : null;
      const run = TUNE.runSpeed * s.speedMul;
      const pace = run * (s.carry ? TUNE.carrySpeed - (s.strong ? 0 : TUNE.heavyDrag * (s.carry.def.heavy || 0)) : 1) * (mud ? TUNE.mudSpeed : 1);
      let tx = mx * pace, tz = mz * pace;
      const windy = s.windX !== 0 || s.windZ !== 0;
      if (windy) { tx += s.windX; tz += s.windZ; }
      if (lane) { tx += lane.dir[0] * TUNE.boostSpeed; tz += lane.dir[1] * TUNE.boostSpeed; }
      else if (along && !mud) {
        // Keep slingshot speed while the stick points the same way.
        const keep = Math.max(run, speed - (s.slingRun ? 0 : s.grounded ? TUNE.overspeedLoss : 0.5) * dt) / tilt;
        tx = mx * keep; tz = mz * keep;
      }
      let accel;
      if (s.grounded) {
        const grip = s.ground ? s.ground.grip : 1;
        accel = (tilt < 0.05 && this.pulled(s) ? TUNE.idleGrip : TUNE.groundAccel) * (lane ? 1 : grip);
      } else {
        if (windy) { s.vx += s.windX * TUNE.windAir * dt; s.vz += s.windZ * TUNE.windAir * dt; }
        if (tilt < 0.05) return; // no air brakes, so swings and launches carry through
        accel = s.tossed > 0 ? 4 : TUNE.airAccel;
      }
      const dx = tx - s.vx, dz = tz - s.vz;
      const need = Math.sqrt(dx * dx + dz * dz);
      const k = need > accel * dt ? accel * dt / need : 1;
      s.vx += dx * k;
      s.vz += dz * k;
    }

    runVault(s, dt) {
      const v = s.vault;
      v.left -= dt;
      if (s.y > v.box.top - 0.05) {
        s.vx = -v.nx * 3.6; s.vz = -v.nz * 3.6;
        if (v.through) s.slip = { nx: v.nx, nz: v.nz, left: 0.42 };
        s.vault = null;
      } else if (v.left <= 0) s.vault = null;
      else { s.vx = -v.nx * 0.6; s.vz = -v.nz * 0.6; }
    }

    pulled(s) { return this.tethers.some((t) => (t.a === s || t.b === s) && t.tension > 0); }

    // Heading for an anchored teammate with the rope still pulling, or already fast.
    slingRunning(s) {
      const speed2 = s.vx * s.vx + s.vz * s.vz;
      for (const t of this.tethers) {
        const mate = t.a === s ? t.b : t.b === s ? t.a : null;
        // A teammate holding on up a wall is no slingshot: the jump must not wait for an edge.
        if (!mate || !mate.anchored || Math.abs(mate.y - s.y) > 1.2) continue;
        const dx = mate.x - s.x, dz = mate.z - s.z;
        if (speed2 > TUNE.slingSpeed * TUNE.slingSpeed) { if (dx * s.vx + dz * s.vz > 0 || dx * dx + dz * dz < 20) return true; }
        else if (t.tension > 0.05 && speed2 > 9 && dx * s.vx + dz * s.vz > 0) return true;
      }
      return false;
    }

    // A jump right at a wall too high to jump, with a tethered teammate on top who holds
    // GRAB or USE: the rope pulls the jumper up, so nobody needs a double jump there.
    wallHelper(s) {
      for (const t of this.tethers) {
        const mate = t.a === s ? t.b : t.b === s ? t.a : null;
        if (!mate || !mate.anchored || mate.ko || mate.y < s.y + 2.4 || mate.y > s.y + 6) continue;
        for (const box of this.near) {
          if (box.gone || box.top < s.y + 2.4 || box.top > mate.y + 0.4) continue;
          box.toLocal(s.x, box.y, s.z, W);
          const dx = Math.max(0, Math.abs(W[0]) - box.hx), dz = Math.max(0, Math.abs(W[2]) - box.hz);
          if (Math.hypot(dx, dz) <= TUNE.liftReach) return true;
        }
      }
      return false;
    }

    // A rope that pulls up at a steep angle can keep feet a hand's width off the floor.
    // That still counts as standing for a jump.
    skimming(s) {
      if (s.ledge || s.vault || s.vy > 1.5 || s.jumpAge < 0.4 || s.ko) return false;
      const below = this.floorBelow(s.x, s.y, s.z);
      return below !== null && s.y - below < 0.3 && this.pulled(s);
    }

    // Is there something to stand on a little way ahead of this student?
    floorAhead(s, reach) {
      const v = Math.sqrt(s.vx * s.vx + s.vz * s.vz) || 1;
      const x = s.x + s.vx / v * reach, z = s.z + s.vz / v * reach;
      for (const box of this.near) {
        if (box.gone || box.top > s.y + 0.45 || box.top < s.y - 0.7) continue;
        box.toLocal(x, box.y, z, W);
        if (Math.abs(W[0]) <= box.hx && Math.abs(W[2]) <= box.hz) return true;
      }
      return false;
    }

    jump(s) {
      s.anchored = false;
      s.vy = JUMP_SPEED * s.jumpMul * Math.sqrt(1 + s.jumpBoost);
      if (s.ground && s.ground.isMover) {
        s.vx += s.ground.vx; s.vz += s.ground.vz;
        s.vy += Math.max(0, s.ground.vy);
      }
      s.grounded = false;
      s.ground = null;
      s.airTime = 9;
      s.jumpWish = 0;
      s.jumpAge = 0;
      s.jumpSynced = false;
      if (this.wallHelper(s)) s.lift = TUNE.liftTime;
      s.rising = true;
      this.emit('jump', { student: s });

      const speed = Math.sqrt(s.vx * s.vx + s.vz * s.vz);
      for (const t of this.tethers) {
        const mate = t.a === s ? t.b : t.b === s ? t.a : null;
        if (mate && mate.fixed && speed > TUNE.slingSpeed) {
          t.sling = TUNE.slingTime;
          s.slung = TUNE.slingTime;
          t.flash = 1;
          this.emit('sling', { student: s, mate: mate });
        }
        if (!mate || mate.jumpAge > TUNE.syncWindow || mate.jumpAge === 9) continue;
        [s, mate].forEach((one) => {
          if (one.jumpSynced) return;
          one.jumpSynced = true;
          // Adds exactly the missing energy, even if this jump is already under way.
          if (one.vy > 0) one.vy = Math.sqrt(one.vy * one.vy + TUNE.syncBonus * JUMP_SPEED * JUMP_SPEED);
        });
        t.flash = 1;
        this.emit('sync', { student: s, mate: mate });
      }
    }

    startVault(s, from) {
      s.ledge = null;
      s.lostLedge = null;
      s.jumpWish = 0;
      s.rising = false;
      s.vault = { box: from.box, nx: from.nx, nz: from.nz, left: 0.6, through: from.through };
      const rise = Math.max(0.5, from.box.top - s.y + 0.35);
      s.vy = Math.sqrt(2 * TUNE.gravity * rise);
      this.emit('vault', { student: s });
    }

    integrate(s, dt) {
      if (s.ledge) return;
      s.vy = Math.max(s.vy - this.gravity * s.gravityScale * dt, -TUNE.maxFall);
      if (s.vy <= 0) s.rising = false;
      const speed = Math.sqrt(s.vx * s.vx + s.vz * s.vz);
      if (speed > 20) { s.vx *= 20 / speed; s.vz *= 20 / speed; }
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.z += s.vz * dt;
    }

    collide(s) {
      const r = TUNE.radius;
      const levels = [r, TUNE.height / 2, TUNE.height - r];
      for (const box of this.near) {
        if (box.gone || ((s.slip || (s.vault && s.vault.through)) && (box.def.shift || box.def.hide))) continue;
        if (Math.abs(s.x - box.x) > box.ex + r || Math.abs(s.z - box.z) > box.ez + r ||
            s.y > box.y + box.ey + 0.01 || s.y + TUNE.height < box.y - box.ey) continue;
        for (let i = 0; i < 3; i++) {
          const depth = sphereBox(s.x, s.y + levels[i], s.z, r, box, N);
          if (depth <= 0) continue;
          const nx = N[0], ny = N[1], nz = N[2];
          if (ny > 0.6) {
            // Walkable: push straight up so nobody creeps down slopes or off edges.
            s.y += depth / ny;
            const lift = box.isMover ? Math.max(0, box.vy) : 0;
            if (s.vy < lift) s.vy = lift;
            s.grounded = true;
            s.ground = box;
            continue;
          }
          s.x += nx * depth; s.y += ny * depth; s.z += nz * depth;
          const bx = box.isMover || box.isCrate ? box.vx : 0;
          const bz = box.isMover || box.isCrate ? box.vz : 0;
          const vn = (s.vx - bx) * nx + s.vy * ny + (s.vz - bz) * nz;
          if (vn >= 0) continue;
          if (box.isCrate) {
            if (ny < -0.6) { // landed on someone's head: slide off
              box.vx += (box.x - s.x) * 4; box.vz += (box.z - s.z) * 4; box.vy = 2;
              continue;
            }
            const give = vn * 0.45;
            box.vx += nx * give; box.vz += nz * give;
            s.vx -= nx * (vn - give); s.vz -= nz * (vn - give);
          } else {
            s.vx -= nx * vn; s.vy -= ny * vn; s.vz -= nz * vn;
          }
        }
      }
    }

    bump(a, b) {
      const r = TUNE.radius, reach = TUNE.height - 2 * r;
      let dx = b.x - a.x, dz = b.z - a.z;
      // Closest points of two upright capsules.
      const gap = b.y - a.y;
      const dy = gap > reach ? gap - reach : gap < -reach ? gap + reach : 0;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 >= 4 * r * r) return;
      let d = Math.sqrt(d2);
      if (d < 1e-4) { dx = 0.01 * (a.id < b.id ? 1 : -1); d = 0.01; }
      const nx = dx / d, ny = dy / d, nz = dz / d, depth = 2 * r - d;
      if (Math.abs(ny) > 0.6) { // standing on a teammate's head
        const up = ny > 0 ? b : a;
        if (up.ledge) return;
        up.y += depth / Math.abs(ny);
        if (up.vy < 0) up.vy = 0;
        up.grounded = true;
        return;
      }
      // A slingshot runner slips past the teammate who holds the rope.
      const fast = (s) => s.vx * s.vx + s.vz * s.vz > TUNE.slingSpeed * TUNE.slingSpeed;
      if ((a.fixed && fast(b)) || (b.fixed && fast(a))) return;
      const wa = a.fixed ? 0 : 1, wb = b.fixed ? 0 : 1, sum = wa + wb;
      if (!sum) return;
      a.x -= nx * depth * wa / sum; a.z -= nz * depth * wa / sum;
      b.x += nx * depth * wb / sum; b.z += nz * depth * wb / sum;
      const vn = (b.vx - a.vx) * nx + (b.vz - a.vz) * nz;
      if (vn < 0) {
        a.vx += nx * vn * wa / sum; a.vz += nz * vn * wa / sum;
        b.vx -= nx * vn * wb / sum; b.vz -= nz * vn * wb / sum;
      }
    }

    // After collisions: landing, ledge catching.
    settle(s, dt) {
      if (s.grounded && s.jumpAge > 0.05) {
        if (!s.wasGrounded && s.hitSpeed < -4) this.emit('land', { student: s, speed: -s.hitSpeed });
        s.airTime = 0;
        s.vault = null;
        if (s.ground && s.ground.def.floor !== undefined) s.floor = s.ground.def.floor;
        if (s.ground && s.ground.def.spring && !s.ko) {
          const b = s.ground;
          s.vy = b.def.spring * Math.sqrt(this.gravity / TUNE.gravity);
          s.vx *= 0.35; s.vz *= 0.35;
          s.grounded = false;
          s.ground = null;
          s.anchored = false;
          s.airTime = 9;
          s.jumpAge = 0;
          s.rising = false;
          b.bounce = 1;
          this.emit('spring', { student: s, solid: b });
        }
      } else {
        s.airTime += dt;
        s.anchored = false;
        // A slingshot flight that comes in low catches the far edge without GRAB.
        // A Sync Jump catches the edge by itself, so nobody needs to know about GRAB for it.
        const synced = s.jumpSynced && s.jumpAge < 1.6;
        // Jumping at one of the steps beside a high wall: the hands find its edge too.
        const stepping = !s.ko && s.jumpAge < 1.4 && s.moveX * s.moveX + s.moveZ * s.moveZ > 0.09;
        const helped = s.hauled || ((s.grab || s.magnet > 0 || s.slung > 0 || synced) && !s.ko);
        if ((helped || stepping) && !s.ledge && !s.vault && s.ledgeWait <= 0 && s.vy < 4) this.catchLedge(s, !helped);
      }
    }

    // stepsOnly: no GRAB or other help, so only the steps beside a high wall count.
    catchLedge(s, stepsOnly) {
      const r = TUNE.radius, pull = s.magnet > 0, least = s.vy < 0 ? 0.1 : 0.85;
      for (const box of this.near) {
        if (box.gone || box.isCrate || box.def.noLedge || box.life !== undefined || box.hits || !box.level) continue;
        if (stepsOnly && ((!box.def.step && !(s.fromStep > 0)) || s.vy > 2.5 || s.jumpAge < 0.12)) continue;
        const rise = box.top - s.y;
        if (rise < least || rise > TUNE.ledgeReach + (pull ? 0.9 : 0)) continue;
        box.toLocal(s.x, box.y, s.z, W);
        const qx = clamp(W[0], -box.hx, box.hx), qz = clamp(W[2], -box.hz, box.hz);
        const dx = W[0] - qx, dz = W[2] - qz;
        const d = Math.sqrt(dx * dx + dz * dz);
        if (d < 0.05 || d > r + TUNE.ledgeGap + (pull ? 1.4 : 0)) continue;
        const n = box.dirToWorld(dx / d, 0, dz / d, [0, 0, 0]);
        // Steering away from an edge means "not this one".
        const tilt = Math.sqrt(s.moveX * s.moveX + s.moveZ * s.moveZ);
        if (!s.hauled && tilt > 0.3 && -(s.moveX * n[0] + s.moveZ * n[2]) / tilt < (rise < 0.85 ? 0 : -0.5)) continue;
        const edge = box.toWorld(qx, box.hy, qz, [0, 0, 0]);
        // There must be room to climb onto. Something in the way: shuffle along the edge.
        const free = (k, skip) => {
          const ix = edge[0] - n[0] * 0.4 - n[2] * k, iz = edge[2] - n[2] * 0.4 + n[0] * k;
          box.toLocal(ix, box.y, iz, W);
          return Math.abs(W[0]) < box.hx && Math.abs(W[2]) < box.hz && !this.near.some((o) => o !== box && !o.gone && !o.def.key && !skip(o) &&
            (pointInside(ix, box.top + 0.4, iz, o) || pointInside(ix, box.top + 1.2, iz, o)));
        };
        // A closed gate along the whole edge would leave somebody dangling for good. With
        // a teammate on the rope they squeeze in past it. Nobody gets out that way.
        const barred = (o) => Boolean(o.def.shift || o.def.hide);
        let through = false;
        let side = [0, 0.6, -0.6, 1.2, -1.2].find((k) => free(k, () => false));
        if (side === undefined && (s.hauled || s.climbTo)) {
          side = [0, 0.6, -0.6, 1.2, -1.2].find((k) => free(k, barred));
          through = side !== undefined;
        }
        if (side === undefined) continue;
        edge[0] -= n[2] * side; edge[2] += n[0] * side;
        s.ledge = { box: box, nx: n[0], nz: n[2], auto: !s.grab, through: through };
        s.x = edge[0] + n[0] * (r + 0.02);
        s.z = edge[2] + n[2] * (r + 0.02);
        if (rise >= 0.85) s.y = box.top - TUNE.ledgeHang;
        s.vx = s.vy = s.vz = 0;
        s.rising = false;
        s.faceX = -n[0]; s.faceZ = -n[2];
        this.emit('ledge', { student: s });
        // Hauled by teammates, slung across, or barely short of the edge: straight over it.
        if (s.hauled || rise < 0.85 || (s.slung > 0 && !s.grab) || stepsOnly) this.startVault(s, s.ledge);
        return;
      }
    }

    // power 2 is Toby's Power Shove.
    punch(s, power) {
      const force = power || 1;
      if (s.carry && s.punchWait <= 0) return this.throwItem(s);
      if (s.ko || s.punchWait > 0 || s.ledge || s.stagger > 0) return false;
      s.punchWait = TUNE.punchDelay;
      const cx = s.x + s.faceX * 0.75, cy = s.y + 0.8, cz = s.z + s.faceZ * 0.75;
      let hit = false;
      for (const o of this.students) {
        if (o === s) continue;
        const dx = o.x - s.x, dz = o.z - s.z, d = Math.sqrt(dx * dx + dz * dz) || 1e-6;
        if (d > TUNE.punchReach + TUNE.radius || Math.abs(o.y - s.y) > 1.2) continue;
        if ((dx * s.faceX + dz * s.faceZ) / d < 0.4) continue;
        hit = true;
        if (o.fixed) continue; // an anchored friend shrugs it off
        o.vx += s.faceX * TUNE.punchShove * force; o.vz += s.faceZ * TUNE.punchShove * force;
        o.vy = Math.max(o.vy, 3.5);
        o.grounded = false;
        o.stagger = 0.25;
        this.emit('shove', { student: o, by: s });
      }
      for (const b of this.near) {
        if (b.gone || !(b.isCrate || b.hits) || sphereBox(cx, cy, cz, 0.65, b, N) <= 0) continue;
        hit = true;
        if (b.hits) {
          b.hits -= force;
          if (b.hits <= 0) { b.gone = true; this.emit('break', { solid: b, by: s }); }
          else this.emit('crack', { solid: b, by: s });
        } else {
          b.vx = s.faceX * TUNE.punchCrate * force; b.vz = s.faceZ * TUNE.punchCrate * force; b.vy = 3;
        }
      }
      this.emit('punch', { student: s, hit: hit, x: cx, y: cy, z: cz, power: force });
      return true;
    }

    // Crates slide, fall and stack. They stay upright by design: a crate that tips
    // over is hard to read on a TV and useless as a step.
    moveCrate(b, dt) {
      b.savePrevious();
      b.thrown = Math.max(0, b.thrown - dt);
      b.vy = Math.max(b.vy - TUNE.gravity * dt, -TUNE.maxFall);
      const speed = Math.sqrt(b.vx * b.vx + b.vz * b.vz);
      const drop = (b.grounded ? 14 : 1) * dt;
      const k = speed > drop ? (speed - drop) / speed : 0;
      b.vx *= k; b.vz *= k;
      b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
      b.grounded = false;
      for (const o of this.near) {
        if (o === b || o.gone) continue;
        const depth = boxBox(b, o, N);
        if (depth <= 0) continue;
        const share = o.isCrate && N[1] < 0.6 ? 0.5 : 1;
        b.x += N[0] * depth * share; b.y += N[1] * depth * share; b.z += N[2] * depth * share;
        const ox = o.isCrate || o.isMover ? o.vx : 0, oz = o.isCrate || o.isMover ? o.vz : 0;
        const vn = (b.vx - ox) * N[0] + b.vy * N[1] + (b.vz - oz) * N[2];
        if (vn < 0) {
          b.vx -= N[0] * vn; b.vy -= N[1] * vn; b.vz -= N[2] * vn;
          if (o.isCrate) { o.vx += N[0] * vn * 0.5; o.vz += N[2] * vn * 0.5; }
        }
        if (N[1] > 0.6) {
          b.grounded = true;
          if (o.isMover) { b.x += o.x - o.px; b.z += o.z - o.pz; }
        }
      }
      if (b.y < b.def.at[1] - 12) this.sendHome(b);
      // An item stuck on top of a wall or gate would end the run: send it back.
      if (b.def.item) {
        b.lost = Math.abs(b.y - b.def.at[1]) > 1.3 ? (b.lost || 0) + dt : 0;
        if (b.lost > 2) this.sendHome(b);
      }
    }

    // Height of the highest floor below a point, or null.
    floorBelow(x, y, z) {
      let best = null;
      for (const b of this.solids) {
        if (b.gone || !b.level) continue;
        const top = b.top;
        if (top > y + 0.1 || (best !== null && top < best)) continue;
        b.toLocal(x, b.y, z, L);
        if (Math.abs(L[0]) <= b.hx && Math.abs(L[2]) <= b.hz) best = top;
      }
      return best;
    }
  }

  window.TetheredHigh = window.TetheredHigh || {};
  window.TetheredHigh.physics = { World: World, TUNE: TUNE };
})();
