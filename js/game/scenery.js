/*
 * Tethered High - scenery
 *
 * Builds floors, obstacles, props and backgrounds in code. Every function gets a
 * MeshBuilder first. Solids: look(b, width, height, depth, theme, rnd, def), centred
 * on their middle. Decor: look(b, item), with the origin on the floor.
 */
(function () {
  'use strict';

  const TH = window.TetheredHigh;
  const MeshBuilder = TH.render.MeshBuilder;
  const hex = TH.student.hex;

  const mix = (a, b, t) => a + (b - a) * t;
  const mixColor = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
  const tone = (c, k) => c.map((v) => Math.min(1, v * k));
  const TAU = Math.PI * 2;

  // Repeatable pseudo-random numbers, so scenery looks the same every time.
  function dice(seed) {
    let n = seed;
    return () => { n = (n * 16807) % 2147483647; return n / 2147483647; };
  }

  const WOOD = hex('#d99a5b'), WOOD_DARK = hex('#a86b3c'), BARK = hex('#8a6040'), STEEL = hex('#8592b4'), DARK_STEEL = hex('#4a5578');
  const BRICK = hex('#d98672'), CRACK = hex('#5a2f3a'), INKY = hex('#2a2238'), PAGE = hex('#fff6e0');
  const RED = hex('#e0485a'), GOLD = hex('#f3c74f'), CYAN = hex('#7fdcea'), LEAF = hex('#5f9f48');
  const PARTY = ['#e8604c', '#f3c74f', '#4fb3d9', '#8fc25a', '#ef8fae'].map(hex);
  // Colours of sorting boxes, their plates and the memory pads.
  const KEYS = ['#e8604c', '#3f9fd8', '#f3c74f', '#58b368'].map(hex);

  const Scenery = {
    // ------------------------------------------------------------------ floors

    // Slab with cut corners along its edges. y is the top.
    slab(b, w, d, y, high, color, side, cut) {
      const x = w / 2, z = d / 2, c = cut || 0.07, s = side || color;
      const t = [[-x + c, y, z - c], [x - c, y, z - c], [x - c, y, -z + c], [-x + c, y, -z + c]];
      const m = [[-x, y - c, z], [x, y - c, z], [x, y - c, -z], [-x, y - c, -z]];
      const u = m.map((p) => [p[0], y - high, p[2]]);
      b.quad(t[0], t[1], t[2], t[3], color);
      for (let i = 0; i < 4; i++) {
        const j = (i + 1) % 4;
        b.quad(m[i], m[j], t[j], t[i], tone(color, 1.04));
        b.quad(u[i], u[j], m[j], m[i], s);
      }
      b.quad(u[3], u[2], u[1], u[0], tone(s, 0.8));
    },

    // Runs along the rim and hands out positions: make(x, z, yaw outwards, size)
    rim(w, d, step, rnd, make) {
      [[w, d / 2, 0], [d, w / 2, Math.PI / 2], [w, d / 2, Math.PI], [d, w / 2, -Math.PI / 2]].forEach((side) => {
        const n = Math.max(2, Math.round(side[0] / step));
        for (let i = 0; i < n; i++) {
          const along = ((i + 0.5) / n - 0.5) * side[0], s = Math.sin(side[2]), c = Math.cos(side[2]);
          make(c * along + s * side[1], -s * along + c * side[1], side[2], side[0] / n * (0.85 + rnd() * 0.35));
        }
      });
    },

    // Soft lumps that hang over the rim: snow, grass, icing.
    drips(b, w, d, y, color, rnd, long) {
      b.outline = 0.6;
      this.rim(w, d, 0.95, rnd, (x, z, yaw, size) => {
        const r = size * 0.58, drop = (long || 0.35) * (0.5 + rnd());
        b.at(x, y - 0.02, z, yaw, 0, 0);
        b.round(() => b.ball(0, -drop * 0.3, -0.06, r, 0.1 + drop * 0.75, 0.17, 8, 5, tone(color, 0.96 + rnd() * 0.05)));
      });
      b.origin();
      b.outline = 1;
    },

    under(b, w, h, d, top, theme, rnd) {
      const rock = theme.rock, deep = Math.max(1.1, h - 0.6), y = top - 0.5;
      if (theme.ground === 'metal') {
        b.box(0, y - 0.35, 0, w * 0.86, 0.7, d * 0.86, theme.trim, [1.1, 1.1]);
        const n = Math.round((w + d) / 7);
        for (let i = 0; i < n; i++) {
          const x = (rnd() - 0.5) * w * 0.6, z = (rnd() - 0.5) * d * 0.6;
          b.lathe(x, z, [[0.1, y - 1.9], [0.5, y - 1.7], [0.62, y - 0.7]], 10, theme.rock);
          b.glow = 1; b.lathe(x, z, [[0, y - 1.94], [0.32, y - 1.86], [0.44, y - 1.76]], 10, CYAN); b.glow = 0;
        }
        return;
      }
      if (theme.ground === 'paper') {
        // The floor is the lid of a present.
        this.slab(b, w * 0.94, d * 0.94, y, 2.1, theme.trim, theme.trim, 0.04);
        b.box(0, y - 1.03, 0, 0.5, 2.12, d * 0.95, GOLD);
        b.box(0, y - 1.03, 0, w * 0.95, 2.12, 0.5, GOLD);
        return;
      }
      b.box(0, y - deep / 2, 0, w * 0.84, deep, d * 0.84, rock, [1.15, 1.15]);
      const count = Math.round(w * d / 24) + 2;
      for (let i = 0; i < count; i++) {
        const r = 0.9 + rnd() * 1.3, drop = 1.2 + rnd() * 2.8, x = (rnd() - 0.5) * (w * 0.8 - r), z = (rnd() - 0.5) * (d * 0.8 - r), k = y - deep;
        b.lathe(x, z, [[0, k - drop], [r * 0.35, k - drop * 0.62], [r * 0.8, k - drop * 0.2], [r, k + 0.15]], 8, tone(rock, 0.84 + rnd() * 0.18));
      }
    },

    island(b, w, h, d, base, rnd, def) {
      const theme = base.mix ? base.mix[((def && def.floor) || 0) % base.mix.length] : base;
      const top = h / 2, ice = def && def.grip < 1;
      this.under(b, w, h, d, top, theme, rnd);
      const flatOn = (make) => { b.outline = 0; make(); b.outline = 1; };
      const A = theme.tileA, B = theme.tileB;
      // Paint on the floor: rectangle slightly above the top.
      const paint = (x, z, sx, sz, color, lift, yaw) => {
        const c = Math.cos(yaw || 0), s = Math.sin(yaw || 0), y = top + (lift || 0.006);
        const p = (i, j) => [x + c * i * sx / 2 + s * j * sz / 2, y, z - s * i * sx / 2 + c * j * sz / 2];
        b.quad(p(-1, 1), p(1, 1), p(1, -1), p(-1, -1), color);
      };
      const blot = (x, z, r, color, lift, n, wobble) => {
        const y = top + (lift || 0.005), k = n || 12, rr = [];
        for (let i = 0; i < k; i++) rr.push(r * (1 - (wobble || 0) * rnd()));
        for (let i = 0; i < k; i++) {
          const a = i / k * TAU, e = (i + 1) / k * TAU, q = rr[(i + 1) % k];
          b.tri([x, y, z], [x + Math.sin(a) * rr[i], y, z + Math.cos(a) * rr[i]], [x + Math.sin(e) * q, y, z + Math.cos(e) * q], color);
        }
      };
      const some = (n, edge) => { for (let i = 0; i < n; i++) if (w > 3 && d > 3) edge((rnd() - 0.5) * (w - 1.7), (rnd() - 0.5) * (d - 1.7), i); };
      const area = w * d;

      if (theme.ground === 'tiles') {
        this.slab(b, w + 0.16, d + 0.16, top - 0.1, 0.45, theme.trim);
        this.slab(b, w, d, top, 0.16, tone(B, 0.9));
        const nx = Math.max(1, Math.round(w / 1.7)), nz = Math.max(1, Math.round(d / 1.7)), tw = w / nx, td = d / nz;
        flatOn(() => {
          for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
            paint(-w / 2 + (i + 0.5) * tw, -d / 2 + (j + 0.5) * td, tw - 0.07, td - 0.07, tone((i + j) % 2 ? A : B, 0.975 + rnd() * 0.04));
          }
        });
        return;
      }
      if (theme.ground === 'rock') {
        this.slab(b, w + 0.14, d + 0.14, top - 0.14, 0.4, tone(B, 0.8));
        this.slab(b, w, d, top, 0.2, tone(B, 0.82), tone(B, 0.75), 0.09);
        const nx = Math.max(1, Math.round(w / 1.9)), nz = Math.max(1, Math.round(d / 1.9)), pts = {};
        const at = (i, j) => pts[i + ',' + j] || (pts[i + ',' + j] = [(i / nx - 0.5) * (w - 0.16) + (i > 0 && i < nx ? (rnd() - 0.5) * 0.9 : 0), (j / nz - 0.5) * (d - 0.16) + (j > 0 && j < nz ? (rnd() - 0.5) * 0.9 : 0)]);
        flatOn(() => {
          for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
            const q = [at(i, j + 1), at(i + 1, j + 1), at(i + 1, j), at(i, j)], m = [0, 1].map((k) => q.reduce((s, p) => s + p[k] / 4, 0));
            const p = q.map((v) => [m[0] + (v[0] - m[0]) * 0.94, top + 0.006, m[1] + (v[1] - m[1]) * 0.94]);
            b.quad(p[0], p[1], p[2], p[3], tone(rnd() < 0.5 ? A : B, 0.94 + rnd() * 0.14));
          }
        });
        return;
      }
      if (theme.ground === 'snow') {
        this.slab(b, w + 0.1, d + 0.1, top - 0.22, 0.4, theme.trim);
        if (ice) {
          this.slab(b, w, d, top, 0.26, hex('#a8dcf0'), hex('#7cbfe0'), 0.1);
          flatOn(() => {
            some(Math.round(area / 9), (x, z) => paint(x, z, 0.6 + rnd() * 1.6, 0.07, hex('#e8faff'), 0.007, 0.6));
            some(Math.round(area / 22), (x, z) => blot(x, z, 0.5 + rnd() * 0.7, hex('#c2ebf8'), 0.005, 10, 0.4));
          });
          this.rim(w, d, 1.5, rnd, (x, z, yaw) => { const l = 0.3 + rnd() * 0.6; b.lathe(x * 0.99, z * 0.99, [[0, top - 0.3 - l], [0.09, top - 0.2]], 6, hex('#d6f3fc')); });
          return;
        }
        this.slab(b, w, d, top, 0.26, A, B, 0.1);
        this.drips(b, w, d, top, A, rnd, 0.3);
        flatOn(() => some(Math.round(area / 11), (x, z) => blot(x, z, 0.4 + rnd() * 0.9, tone(B, 0.98 + rnd() * 0.04), 0.005, 12, 0.35)));
        return;
      }
      if (theme.ground === 'grass' || theme.ground === 'earth') {
        const grass = theme.ground === 'grass', edge = grass ? A : theme.trim;
        this.slab(b, w + 0.06, d + 0.06, top - 0.2, 0.5, grass ? theme.trim : tone(theme.rock, 1.1));
        this.slab(b, w, d, top, 0.22, A, edge, 0.1);
        this.drips(b, w, d, top, tone(edge, 0.97), rnd, grass ? 0.42 : 0.3);
        flatOn(() => {
          some(Math.round(area / 9), (x, z) => blot(x, z, 0.5 + rnd() * 1, tone(rnd() < 0.5 ? B : A, rnd() < 0.5 ? 1.05 : 0.97), 0.005, 12, 0.35));
          if (!grass) some(Math.round(area / 26), (x, z) => [0, 1, 2].forEach((i) => blot(x + (i - 1) * 0.16, z - Math.abs(i - 1) * -0.08, 0.1, tone(B, 0.82), 0.008, 8))); // footprints
        });
        b.outline = 0;
        some(Math.round(area / (grass ? 5 : 11)), (x, z) => {
          for (let i = 0; i < 4; i++) {
            const a = rnd() * TAU, l = 0.13 + rnd() * 0.14, q = Math.sin(a) * 0.1, e = Math.cos(a) * 0.1;
            const p = [x + q * 0.6, top, z + e * 0.6], g = tone(theme.trim === edge || !grass ? hex('#7fae4f') : hex('#5f9f48'), 0.9 + rnd() * 0.3);
            b.tri([p[0] - 0.035, top, p[2]], [p[0] + 0.035, top, p[2]], [p[0] + q, top + l, p[2] + e], g);
            b.tri([p[0] + 0.035, top, p[2]], [p[0] - 0.035, top, p[2]], [p[0] + q, top + l, p[2] + e], g);
          }
        });
        if (grass) some(Math.round(area / 16), (x, z, i) => {
          const col = [hex('#fff6e0'), hex('#f3c74f'), hex('#ef8fae')][i % 3];
          for (let k = 0; k < 5; k++) blot(x + Math.sin(k / 5 * TAU) * 0.07, z + Math.cos(k / 5 * TAU) * 0.07, 0.052, col, 0.05, 6);
          blot(x, z, 0.045, hex('#e8983f'), 0.055, 6);
        });
        b.outline = 1;
        return;
      }
      if (theme.ground === 'street') {
        this.slab(b, w + 0.1, d + 0.1, top - 0.12, 0.6, theme.trim);
        this.slab(b, w, d, top, 0.2, B, tone(B, 0.85));
        const narrow = Math.min(w, d) < 5.4, k = narrow ? 0.5 : 1.35;
        flatOn(() => {
          paint(0, 0, w - k * 2, d - k * 2, A, 0.006);
          const n = Math.floor(Math.max(w, d) / 1.2);
          for (let i = 1; i < n; i++) { // joints in the pavement
            const t = (i / n - 0.5);
            [-1, 1].forEach((s) => {
              paint(t * w, s * (d / 2 - k / 2), 0.035, k - 0.1, tone(B, 0.82), 0.008);
              paint(s * (w / 2 - k / 2), t * d, k - 0.1, 0.035, tone(B, 0.82), 0.008);
            });
          }
          if (!narrow) {
            const dash = Math.floor((d - k * 2) / 1.7);
            for (let i = 0; i < dash; i++) paint(0, -d / 2 + k + (i + 0.5) * (d - k * 2) / dash, 0.16, 0.85, PAGE, 0.009);
            for (let i = 0; i < 6; i++) paint((i - 2.5) * Math.min(0.75, (w - k * 2.4) / 6), d / 2 - k - 0.55, 0.36, 0.95, PAGE, 0.009);
          }
        });
        return;
      }
      if (theme.ground === 'candy') {
        // Iced biscuit: waffle body, pink icing, sprinkles.
        this.slab(b, w + 0.02, d + 0.02, top - 0.14, 0.62, hex('#dda765'), hex('#c98f50'), 0.06);
        b.outline = 0;
        this.rim(w + 0.04, d + 0.04, 0.8, rnd, (x, z, yaw) => { b.at(x, top - 0.46, z, yaw); b.box(0, 0, 0, 0.07, 0.56, 0.03, hex('#a87038')); });
        b.origin(); b.outline = 1;
        this.slab(b, w, d, top, 0.17, A, B, 0.09);
        this.drips(b, w, d, top, A, rnd, 0.5);
        flatOn(() => {
          some(Math.round(area / 14), (x, z) => blot(x, z, 0.5 + rnd() * 0.7, tone(A, 1.05), 0.005, 12, 0.3));
          some(Math.round(area / 2.2), (x, z, i) => paint(x, z, 0.2, 0.06, PARTY[i % 5], 0.011, rnd() * 3));
        });
        return;
      }
      if (theme.ground === 'paper') {
        this.slab(b, w + 0.12, d + 0.12, top - 0.02, 0.5, tone(A, 0.9));
        this.slab(b, w, d, top, 0.1, A);
        flatOn(() => {
          const n = Math.max(2, Math.round(w / 1.5));
          for (let i = 0; i < n; i++) if (i % 2) paint(-w / 2 + (i + 0.5) * w / n, 0, w / n, d - 0.16, tone(A, 1.12), 0.005);
          some(Math.round(area / 4), (x, z, i) => { // little stars
            for (let k = 0; k < 5; k++) { const a = k / 5 * TAU; paint(x + Math.sin(a) * 0.07, z + Math.cos(a) * 0.07, 0.05, 0.17, B, 0.008, a); }
          });
          paint(0, 0, 0.62, d, GOLD, 0.012); paint(0, 0, w, 0.62, GOLD, 0.013);
          [-0.24, 0.24].forEach((s) => { paint(s, 0, 0.04, d, tone(GOLD, 0.8), 0.015); paint(0, s, w, 0.04, tone(GOLD, 0.8), 0.016); });
        });
        return;
      }
      // metal
      this.slab(b, w + 0.2, d + 0.2, top - 0.08, 0.45, theme.trim);
      this.slab(b, w, d, top, 0.14, tone(B, 0.72));
      const nx = Math.max(1, Math.round(w / 2.3)), nz = Math.max(1, Math.round(d / 2.3)), tw = w / nx, td = d / nz;
      flatOn(() => {
        for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
          const x = -w / 2 + (i + 0.5) * tw, z = -d / 2 + (j + 0.5) * td, kind = rnd();
          paint(x, z, tw - 0.1, td - 0.1, tone(kind < 0.5 ? A : B, 0.96 + rnd() * 0.06));
          if (kind > 0.82) for (let k = -2; k <= 2; k++) paint(x, z + k * 0.24, tw * 0.6, 0.09, tone(B, 0.7), 0.009); // grating
          [-1, 1].forEach((s) => [-1, 1].forEach((t) => blot(x + s * (tw / 2 - 0.2), z + t * (td / 2 - 0.2), 0.045, tone(B, 0.72), 0.009, 6)));
        }
      });
      b.glow = 0.9;
      [[w * 0.94, 0.05, 0, d / 2 + 0.11], [w * 0.94, 0.05, 0, -d / 2 - 0.11], [0.05, d * 0.94, w / 2 + 0.11, 0], [0.05, d * 0.94, -w / 2 - 0.11, 0]].forEach((k) => b.box(k[2], top - 0.3, k[3], k[0], 0.07, k[1], CYAN));
      b.glow = 0;
    },

    mazefloor(b, w, h, d, theme, rnd, def) { this.island(b, w, h, d, theme, rnd, def); },

    mazewall(b, w, h, d, base, rnd, def) {
      const theme = base.mix ? base.mix[((def && def.floor) || 0) % base.mix.length] : base;
      const g = theme.ground, along = w > d, long = along ? w : d;
      b.box(0, -0.08, 0, w, h - 0.16, d, theme.wall);
      if (g === 'grass' || g === 'earth' || g === 'snow' || g === 'candy') {
        // Soft lumps on top: leaves, snow or icing.
        const n = Math.max(1, Math.round(long / 0.75));
        for (let i = 0; i < n; i++) {
          const t = ((i + 0.5) / n - 0.5) * (long - 0.1), r = long / n * 0.64;
          b.orb(along ? t : 0, h / 2 - 0.14, along ? 0 : t, along ? r : 0.29, 0.14 + rnd() * 0.07, along ? 0.29 : r, tone(theme.wallTop, 0.95 + rnd() * 0.08), 9, 6);
        }
        if (g === 'grass') for (let i = 0; i < n * 2; i++) {
          const t = (rnd() - 0.5) * (long - 0.5), y = (rnd() - 0.5) * (h - 0.8), s = i % 2 ? 1 : -1;
          b.outline = 0;
          b.orb(along ? t : s * w / 2, y, along ? s * d / 2 : t, along ? 0.3 : 0.07, 0.2, along ? 0.07 : 0.3, tone(theme.wall, 0.9 + rnd() * 0.35), 7, 4);
          b.outline = 1;
        }
      } else {
        this.slab(b, w + 0.1, d + 0.1, h / 2, 0.22, theme.wallTop);
        b.outline = 0;
        const n = Math.max(1, Math.round(long / 1.1));
        for (let i = 0; i < n; i++) {
          const t = ((i + 0.5) / n - 0.5) * long;
          [-1, 1].forEach((s) => {
            const at = (u, y, su, sy, c, push) => (along ? b.box(t + u, y, s * (d / 2 + push), su, sy, 0.02, c) : b.box(s * (w / 2 + push), y, t + u, 0.02, sy, su, c));
            if (g === 'street') { // windows
              at(0, 0.35, 0.56, 0.78, PAGE, 0.006); at(0, 0.35, 0.44, 0.66, hex('#7fb4cf'), 0.014); at(0, 0.35, 0.04, 0.66, PAGE, 0.02);
              at(0, -0.85, 0.7, 0.04, tone(theme.wall, 0.8), 0.006);
            } else if (g === 'metal') { at(0, 0.1, 0.8, 1.5, tone(theme.wall, 0.86), 0.006); b.glow = 0.8; at(0, 0.98, 0.8, 0.06, CYAN, 0.012); b.glow = 0; }
            else if (g === 'paper') { at(-0.28, -0.1, 0.3, h - 0.6, tone(theme.wall, 1.14), 0.006); }
            else { at(0, 0.45, 0.94, 0.05, tone(theme.wall, 0.84), 0.006); at(0.25, -0.3, 0.94, 0.05, tone(theme.wall, 0.84), 0.006); }
          });
        }
        b.outline = 1;
      }
      b.box(0, -h / 2 + 0.1, 0, w + 0.08, 0.2, d + 0.08, tone(theme.wall, 0.78));
    },

    tile(b, w, h, d, theme) {
      const top = h / 2, c = theme.crumb, line = tone(c, 0.62);
      this.slab(b, w, d, top, h, c, tone(c, 0.72), 0.09);
      [[[-0.42, 0.1], [-0.15, 0.02], [0, 0.2], [0.14, 0.46]], [[-0.15, 0.02], [0.06, -0.14], [0.02, -0.44]], [[0.06, -0.14], [0.42, -0.2]]].forEach((crack) => {
        for (let i = 0; i + 1 < crack.length; i++) {
          const p = crack[i], q = crack[i + 1], dx = (q[0] - p[0]) * w, dz = (q[1] - p[1]) * d;
          b.at((p[0] + q[0]) / 2 * w, top + 0.004, (p[1] + q[1]) / 2 * d, Math.atan2(-dz, dx));
          b.box(0, 0, 0, Math.hypot(dx, dz) + 0.03, 0.012, 0.055, line);
        }
      });
      b.origin();
    },

    // --------------------------------------------------------------- obstacles

    desk(b, w, h, d) {
      const top = h / 2;
      b.soft(0, top - 0.11, 0, w, 0.22, d, 0.06, WOOD);
      b.box(0, top - 0.36, 0, w * 0.86, 0.28, d * 0.8, STEEL);
      [-1, 1].forEach((i) => [-1, 1].forEach((j) => b.rod(i * (w / 2 - 0.18), j * (d / 2 - 0.18), -h / 2 + 0.06, top - 0.24, 0.06, 0.06, STEEL, 8)));
      b.box(-w * 0.2, top + 0.006, 0.1, w * 0.26, 0.012, d * 0.42, PAGE);
      b.bone3([w * 0.1, top + 0.04, 0.2], [w * 0.3, top + 0.04, 0.05], 0.035, 0.035, GOLD, 6);
    },

    crate(b, w, h, d) {
      b.box(0, 0, 0, w * 0.93, h * 0.93, d * 0.93, hex('#e3a262'));
      const t = 0.16, edge = hex('#b97840');
      [-1, 1].forEach((i) => [-1, 1].forEach((j) => {
        b.soft(i * (w - t) / 2, 0, j * (d - t) / 2, t, h, t, 0.04, edge, 2);
        b.soft(0, i * (h - t) / 2, j * (d - t) / 2, w, t, t, 0.04, edge, 2);
        b.soft(i * (w - t) / 2, j * (h - t) / 2, 0, t, t, d, 0.04, edge, 2);
      }));
      b.outline = 0;
      [0, 1, 2, 3].forEach((i) => {
        b.at(0, 0, 0, i * Math.PI / 2);
        [-0.18, 0.18].forEach((y) => b.box(0, y * h, w * 0.466, w * 0.7, 0.025, 0.01, tone(edge, 0.95)));
      });
      b.origin(); b.outline = 1;
    },

    cracked(b, w, h, d) {
      const rows = 5, rowH = h / rows;
      for (let r = 0; r < rows; r++) {
        const cuts = r % 2 ? [-0.5, -0.25, 0.25, 0.5] : [-0.5, 0, 0.5];
        for (let i = 0; i + 1 < cuts.length; i++) {
          const x0 = cuts[i] * w, x1 = cuts[i + 1] * w;
          b.soft((x0 + x1) / 2, -h / 2 + (r + 0.5) * rowH, 0, x1 - x0 - 0.04, rowH - 0.04, d, 0.07, tone(BRICK, 0.92 + ((r * 7 + i * 5) % 4) * 0.04), 2);
        }
      }
      const line = [[-0.35, 1.2], [0.05, 0.6], [-0.2, 0.15], [0.3, -0.4], [0.05, -1.0]];
      b.outline = 0;
      [-1, 1].forEach((side) => {
        for (let i = 0; i + 1 < line.length; i++) {
          const p = line[i], q = line[i + 1];
          b.at((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, side * (d / 2 + 0.01), 0, 0, Math.atan2(q[1] - p[1], q[0] - p[0]));
          b.box(0, 0, 0, Math.hypot(q[0] - p[0], q[1] - p[1]) + 0.08, 0.11 - i * 0.015, 0.03, CRACK);
        }
      });
      b.origin(); b.outline = 1;
    },

    lift(b, w, h, d) {
      b.soft(0, 0, 0, w, h, d, 0.14, hex('#4fa79c'));
      b.outline = 0;
      b.box(0, h / 2 + 0.004, 0, w * 0.82, 0.012, d * 0.8, hex('#d6f5ee'));
      [-1, 1].forEach((s) => {
        b.tri([-0.45, h / 2 + 0.02, s * 0.45], s > 0 ? [0, h / 2 + 0.02, 1.0] : [0.45, h / 2 + 0.02, -0.45],
          s > 0 ? [0.45, h / 2 + 0.02, 0.45] : [0, h / 2 + 0.02, -1.0], hex('#4fa79c'));
      });
      b.outline = 1;
      [-1, 1].forEach((s) => {
        b.lathe(s * w * 0.28, 0, [[0.16, -h / 2 - 0.34], [0.34, -h / 2 - 0.1], [0.36, -h / 2 + 0.05]], 12, DARK_STEEL);
        b.glow = 1; b.lathe(s * w * 0.28, 0, [[0, -h / 2 - 0.4], [0.16, -h / 2 - 0.33]], 10, CYAN); b.glow = 0;
      });
    },

    gear(b, w, h, d) {
      const c = hex('#dba63f'), k = hex('#a87428');
      b.soft(0, 0, 0, w, h, d, 0.12, c);
      b.lathe(0, 0, [[0.4, -h / 2 - 1.2], [0.75, -h / 2 - 0.9], [0.85, -h / 2 + 0.05]], 14, k);
      b.outline = 0;
      [-1, 1].forEach((s) => { b.box(s * (w / 2 - 0.55), h / 2 + 0.005, 0, 0.16, 0.012, d * 0.72, k); b.box(s * (w / 2 - 0.9), h / 2 + 0.005, 0, 0.08, 0.012, d * 0.72, k); });
      b.lathe(0, 0, [[0.7, h / 2 + 0.004], [0.7, h / 2 + 0.02], [0, h / 2 + 0.022]], 18, k);
      b.outline = 1;
    },

    // Sinking stone: dark block with glowing seams.
    basalt(b, w, h, d) {
      const top = h / 2;
      b.soft(0, -0.05, 0, w, h - 0.1, d, 0.16, hex('#4a3d4a'));
      b.lathe(0, 0, [[0.2, -h / 2 - 1.3], [0.9, -h / 2 - 0.6], [1.3, -h / 2 + 0.1]], 9, hex('#3a2f3c'));
      b.glow = 0.9; b.box(0, top - 0.06, 0, w * 0.93, 0.08, d * 0.93, hex('#ff8a3a')); b.glow = 0;
      b.outline = 0;
      const cuts = [[-0.5, 0.02, -0.5, 0.1], [0.04, 0.5, -0.5, -0.12], [-0.5, -0.1, 0.12, 0.5], [-0.08, 0.5, -0.1, 0.5]];
      cuts.forEach((c, i) => b.box((c[0] + c[1]) / 2 * w * 0.94, top - 0.03, (c[2] + c[3]) / 2 * d * 0.94,
        (c[1] - c[0]) * w * 0.94 - 0.1, 0.06, (c[3] - c[2]) * d * 0.94 - 0.1, tone(hex('#665462'), 0.94 + (i % 3) * 0.07), [0.96, 0.96]));
      b.outline = 1;
    },

    gate(b, w, h, d) {
      b.soft(0, h / 2 - 0.14, 0, w, 0.28, d + 0.1, 0.1, RED);
      b.soft(0, -h / 2 + 0.2, 0, w, 0.26, d, 0.1, RED);
      const n = Math.max(3, Math.round(w / 0.6));
      for (let i = 0; i <= n; i++) b.rod(-w / 2 + 0.1 + i * (w - 0.2) / n, 0, -h / 2 + 0.1, h / 2 - 0.1, 0.06, 0.06, STEEL, 8);
      b.soft(0, 0.25, 0, 0.9, 0.9, d + 0.08, 0.16, GOLD);
      b.outline = 0;
      [-1, 1].forEach((s) => {
        const z = s * ((d + 0.08) / 2 + 0.006);
        b.at(0, 0.3, z, s < 0 ? Math.PI : 0);
        b.disc(0, 0.06, 0, 0.13, 0.13, INKY, 16);
        b.quad([-0.09, -0.24, 0], [0.09, -0.24, 0], [0.05, 0.04, 0], [-0.05, 0.04, 0], INKY);
      });
      b.origin(); b.outline = 1;
    },

    // What the scissors cut. Hangs across the way out.
    barrier(b, w, h, d, theme) {
      const kind = theme.barrier, n = 4;
      [-1, 1].forEach((s) => {
        b.rod(s * (w / 2 - 0.16), 0, -h / 2, h / 2 - 0.1, 0.16, 0.13, kind === 'vine' ? BARK : kind === 'laser' ? DARK_STEEL : WOOD_DARK, 10);
        b.orb(s * (w / 2 - 0.16), h / 2, 0, 0.2, 0.2, 0.2, kind === 'laser' ? CYAN : kind === 'vine' ? LEAF : GOLD, 10, 7);
      });
      for (let i = 0; i < n; i++) {
        const y = -h / 2 + 0.45 + i * (h - 0.75) / (n - 1), pts = [], half = w / 2 - 0.2;
        for (let k = 0; k <= 12; k++) { const t = k / 12 * 2 - 1; pts.push([t * half, y - (1 - t * t) * 0.16 + (kind === 'vine' ? Math.sin(k * 1.7 + i) * 0.07 : 0), Math.sin(k * 1.3 + i * 2) * 0.05]); }
        if (kind === 'laser') b.glow = 1;
        const color = kind === 'vine' ? tone(LEAF, 0.85) : kind === 'tape' ? GOLD : kind === 'chain' ? STEEL : kind === 'laser' ? hex('#ff6a5a') : RED;
        b.sweep(pts, pts.map(() => (kind === 'vine' ? 0.06 : kind === 'laser' ? 0.035 : 0.1)), color, { around: 7, flat: kind === 'ribbon' || kind === 'tape' ? 0.2 : 1, from: [0, y, -9] });
        b.glow = 0;
        if (kind === 'vine') pts.forEach((p, k) => { if (k % 2) b.orb(p[0], p[1] - 0.09, p[2] + 0.04, 0.1, 0.13, 0.03, LEAF, 7, 5); });
        if (kind === 'tape') pts.forEach((p, k) => { if (k % 2 && k < 12) { b.outline = 0; b.box(p[0], p[1], p[2] + 0.03, 0.14, 0.16, 0.03, INKY); b.outline = 1; } });
      }
      if (kind === 'ribbon') { // bow
        [-1, 1].forEach((s) => b.sweep([[0, 0, 0.1], [s * 0.3, 0.22, 0.14], [s * 0.52, 0.02, 0.14], [s * 0.28, -0.12, 0.14], [0, 0, 0.1]], [0.05, 0.14, 0.16, 0.12, 0.05], RED, { around: 7, flat: 0.35, from: [0, 0, -5] }));
        b.orb(0, 0, 0.16, 0.12, 0.12, 0.1, tone(RED, 0.85), 9, 6);
      }
    },

    // The ladder once it lies across a gap.
    ladderbridge(b, w, h, d) {
      [-1, 1].forEach((s) => b.soft(s * (w / 2 - 0.12), 0, 0, 0.24, h, d, 0.08, WOOD));
      const n = Math.round(d / 0.55);
      for (let i = 0; i < n; i++) b.soft(0, h / 2 - 0.09, -d / 2 + (i + 0.5) * d / n, w - 0.3, 0.13, 0.3, 0.05, tone(WOOD, i % 2 ? 1.08 : 1), 2);
    },

    // ------------------------------------------------------- items to bring along

    battery(b, w) {
      b.lathe(0, 0, [[w * 0.42, -w * 0.48], [w * 0.47, -w * 0.44], [w * 0.47, w * 0.36], [w * 0.42, w * 0.42], [w * 0.2, w * 0.43], [w * 0.2, w * 0.52], [0, w * 0.53]], 18, hex('#3f8fc8'));
      [-0.4, 0.28].forEach((y) => b.lathe(0, 0, [[w * 0.475, w * y], [w * 0.49, w * (y + 0.02)], [w * 0.49, w * (y + 0.12)], [w * 0.475, w * (y + 0.14)]], 18, GOLD));
      b.glow = 1; b.outline = 0;
      [0, 1, 2].forEach((i) => {
        b.at(0, 0, 0, i * TAU / 3);
        b.tri([-0.02, 0.2, w * 0.5], [-0.15, -0.04, w * 0.5], [0.03, -0.04, w * 0.5], hex('#fff6a0'));
        b.tri([0.02, -0.22, w * 0.5], [0.15, 0.02, w * 0.5], [-0.03, 0.02, w * 0.5], hex('#fff6a0'));
      });
      b.origin(); b.glow = 0; b.outline = 1;
    },

    ladder(b, w, h, d) {
      [-1, 1].forEach((s) => b.soft(s * w * 0.42, 0, 0, 0.13, 0.16, 1.7, 0.05, WOOD));
      for (let i = 0; i < 5; i++) b.bone3([-w * 0.42, 0, -0.68 + i * 0.34], [w * 0.42, 0, -0.68 + i * 0.34], 0.05, 0.05, tone(WOOD, 1.1), 7);
    },

    scissors(b) {
      const blade = hex('#d5deec');
      [-1, 1].forEach((s) => {
        b.at(0, 0.02 * s, 0.05, s * 0.32);
        b.sweep([[0, 0, -0.1], [s * 0.04, 0, 0.35], [0, 0, 0.75]], [0.08, 0.09, 0.01], blade, { around: 7, flat: 0.3, from: [0, 5, 0] });
        b.round(() => { b.at(s * 0.02, 0.02 * s, -0.4, s * 0.32, Math.PI / 2, 0); b.torus(s * 0.1, 0, 0, 0.17, 0.05, 16, 8, RED); });
      });
      b.origin();
      b.lathe(0, 0.05, [[0.07, -0.06], [0.07, 0.07], [0, 0.09]], 10, GOLD);
    },

    // Coloured box for the sorting challenge. def.color: index into KEYS.
    sortbox(b, w, h, d, theme, rnd, def) {
      const c = KEYS[def.color];
      b.soft(0, 0, 0, w, h, d, 0.12, c, 4);
      b.outline = 0;
      [0, 1, 2, 3].forEach((i) => { b.at(0, 0, 0, i * Math.PI / 2); this.sign(b, def.color, 0, 0, w / 2 + 0.004, 0.2, PAGE); });
      b.at(0, h / 2 + 0.004, 0, 0, -Math.PI / 2, 0); this.sign(b, def.color, 0, 0, 0, 0.2, PAGE);
      b.origin(); b.outline = 1;
    },

    // Shape that goes with a colour, so the puzzle also works without seeing colours.
    sign(b, n, x, y, z, r, color) {
      if (n === 0) b.disc(x, y, z, r, r, color, 20);
      if (n === 1) b.quad([x - r * 0.85, y - r * 0.85, z], [x + r * 0.85, y - r * 0.85, z], [x + r * 0.85, y + r * 0.85, z], [x - r * 0.85, y + r * 0.85, z], color);
      if (n === 2) b.disc(x, y - r * 0.15, z, r * 1.15, r * 1.15, color, 3, Math.PI / 2, Math.PI / 2 + TAU);
      if (n === 3) for (let i = 0; i < 5; i++) {
        const a = Math.PI / 2 + i / 5 * TAU, k = r * 1.15;
        b.tri([x, y, z], [x + Math.cos(a - 0.63) * k * 0.42, y + Math.sin(a - 0.63) * k * 0.42, z], [x + Math.cos(a) * k, y + Math.sin(a) * k, z], color);
        b.tri([x, y, z], [x + Math.cos(a) * k, y + Math.sin(a) * k, z], [x + Math.cos(a + 0.63) * k * 0.42, y + Math.sin(a + 0.63) * k * 0.42, z], color);
      }
    },

    // The spot an item belongs on. kind: battery, ladder, scissors, sort
    plate(b, p) {
      const c = p.kind === 'sort' ? KEYS[p.color] : GOLD;
      b.lathe(0, 0, [[1.0, 0.005], [1.0, 0.04], [0.93, 0.08], [0.76, 0.085]], 28, c);
      b.outline = 0;
      b.at(0, 0.086, 0, 0, -Math.PI / 2, 0);
      b.disc(0, 0, 0, 0.78, 0.78, INKY, 28);
      b.glow = 0.7;
      if (p.kind === 'sort') this.sign(b, p.color, 0, 0, 0.006, 0.42, c);
      else if (p.kind === 'ladder') {
        [-0.2, 0.2].forEach((x) => b.quad([x - 0.05, -0.5, 0.006], [x + 0.05, -0.5, 0.006], [x + 0.05, 0.5, 0.006], [x - 0.05, 0.5, 0.006], CYAN));
        [-0.3, 0, 0.3].forEach((y) => b.quad([-0.2, y - 0.04, 0.006], [0.2, y - 0.04, 0.006], [0.2, y + 0.04, 0.006], [-0.2, y + 0.04, 0.006], CYAN));
      } else if (p.kind === 'scissors') {
        [-1, 1].forEach((s) => {
          b.tri([s * 0.02 - 0.05, -0.1, 0.006], [s * 0.02 + 0.05, -0.1, 0.006], [s * 0.26, 0.52, 0.006], CYAN);
          b.tri([s * 0.02 + 0.05, -0.1, 0.006], [s * 0.02 - 0.05, -0.1, 0.006], [s * 0.26, 0.52, 0.006], CYAN);
          b.disc(s * 0.18, -0.32, 0.006, 0.17, 0.17, CYAN, 14); b.disc(s * 0.18, -0.32, 0.01, 0.09, 0.09, INKY, 12);
        });
      } else {
        b.tri([-0.04, 0.48, 0.006], [-0.32, -0.08, 0.006], [0.06, -0.08, 0.006], CYAN);
        b.tri([0.04, -0.48, 0.006], [0.32, 0.08, 0.006], [-0.06, 0.08, 0.006], CYAN);
      }
      b.origin(); b.glow = 0; b.outline = 1;
    },

    // Round pad of the memory and together puzzles.
    pad(b, n, plain) {
      const c = plain ? hex('#e9dcc0') : KEYS[n];
      b.lathe(0, 0, [[0.98, 0.005], [0.98, 0.05], [0.9, 0.1], [0, 0.1]], 28, tone(c, 0.72));
      b.outline = 0;
      b.at(0, 0.104, 0, 0, -Math.PI / 2, 0);
      b.disc(0, 0, 0, 0.82, 0.82, c, 28);
      if (plain) [-1, 1].forEach((s) => { b.disc(s * 0.2, -0.1, 0.005, 0.12, 0.26, INKY, 14); b.disc(s * 0.2, 0.26, 0.005, 0.09, 0.09, INKY, 10); });
      else this.sign(b, n, 0, 0, 0.005, 0.4, PAGE);
      b.origin(); b.outline = 1;
    },

    // ------------------------------------------------------------- jump pads

    spring(b, w, h, d, theme) {
      const y = -h / 2, kind = theme.spring;
      if (kind === 'mushroom') {
        b.lathe(0, 0, [[0.4, y - 0.02], [0.34, y + 0.1]], 12, PAGE);
        b.lathe(0, 0, [[0.5, y + 0.03], [1.0, y + 0.06], [1.02, y + 0.14], [0.8, y + 0.28], [0.4, y + 0.36], [0, y + 0.38]], 22, RED);
        [[0, 0], [0.55, 0.3], [-0.5, 0.35], [0.15, -0.6], [-0.55, -0.3]].forEach((p) => { const r = Math.hypot(p[0], p[1]); b.orb(p[0], y + 0.37 - r * r * 0.23, p[1], 0.15, 0.04, 0.15, PAGE, 10, 5); });
      } else if (kind === 'jellypad') {
        b.lathe(0, 0, [[1.05, y], [1.08, y + 0.06], [0.95, y + 0.1]], 22, PAGE);
        b.glow = 0.25; b.lathe(0, 0, [[0.95, y + 0.06], [0.92, y + 0.25], [0.7, y + 0.36], [0, y + 0.38]], 22, hex('#f08a4b')); b.glow = 0;
      } else if (kind === 'jack') { // lid of a toy box. The jack itself is a second mesh.
        b.soft(0, y + 0.09, 0, 2.0, 0.2, 2.0, 0.06, hex('#3f9fd8'));
        b.soft(0, y + 0.21, 0, 1.7, 0.08, 1.7, 0.04, GOLD);
        b.outline = 0; b.at(0, y + 0.256, 0, 0, -Math.PI / 2, 0); this.sign(b, 3, 0, 0, 0, 0.62, RED); b.origin(); b.outline = 1;
      } else if (kind === 'geyser') {
        b.lathe(0, 0, [[1.1, y], [0.95, y + 0.16], [0.7, y + 0.24], [0.6, y + 0.1]], 12, hex('#6b5a66'));
        b.glow = 1; b.lathe(0, 0, [[0.62, y + 0.12], [0.4, y + 0.17], [0, y + 0.18]], 12, hex('#ffb03c')); b.glow = 0;
      } else { // trampoline or sci-fi pad
        const tech = kind === 'pad';
        b.round(() => { b.at(0, y + 0.14, 0, 0, Math.PI / 2, 0); b.torus(0, 0, 0, 0.95, 0.1, 24, 8, tech ? DARK_STEEL : hex('#3f9fd8')); }); b.origin();
        for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; b.rod(Math.sin(a) * 0.95, Math.cos(a) * 0.95, y - 0.02, y + 0.12, 0.05, 0.05, STEEL, 6); }
        if (tech) b.glow = 0.9;
        b.lathe(0, 0, [[0.88, y + 0.13], [0.4, y + 0.15], [0, y + 0.15]], 24, tech ? CYAN : INKY);
        b.glow = 0; b.outline = 0;
        b.at(0, y + 0.162, 0, 0, -Math.PI / 2, 0); this.sign(b, 3, 0, 0, 0, 0.42, tech ? PAGE : GOLD); b.origin(); b.outline = 1;
      }
    },

    // The toy that jumps out of a jack box.
    jack(b) {
      const pts = [];
      for (let i = 0; i <= 36; i++) { const a = i / 36 * TAU * 4; pts.push([Math.cos(a) * 0.26, i / 36 * 1.1, Math.sin(a) * 0.26]); }
      b.sweep(pts, pts.map(() => 0.04), STEEL, { around: 6 });
      b.lathe(0, 0, [[0.5, 1.02], [0.42, 1.12], [0.2, 1.2]], 14, GOLD);
      b.orb(0, 1.5, 0, 0.36, 0.36, 0.36, hex('#ffe0c4'), 16, 10);
      b.lathe(0, 0, [[0.36, 1.66], [0.22, 1.95], [0.02, 2.2]], 14, RED);
      b.orb(0, 2.24, 0, 0.1, 0.1, 0.1, GOLD, 10, 6);
      b.orb(0, 1.46, 0.36, 0.09, 0.09, 0.09, RED, 10, 6);
      b.outline = 0;
      [-1, 1].forEach((s) => { b.orb(s * 0.14, 1.58, 0.32, 0.05, 0.08, 0.03, INKY, 8, 6); b.orb(s * 0.22, 1.42, 0.28, 0.06, 0.04, 0.02, hex('#ff9d94'), 8, 5); });
      b.sweep([[-0.14, 1.36, 0.32], [0, 1.28, 0.34], [0.14, 1.36, 0.32]], [0.015, 0.025, 0.015], RED, { around: 5 });
      b.outline = 1;
    },

    // ------------------------------------------------------ loose things to carry

    chair(b, w, h) {
      const y = -h / 2;
      b.soft(0, y + 0.46, 0, 0.74, 0.09, 0.72, 0.04, WOOD);
      b.soft(0, y + 0.86, -0.31, 0.72, 0.3, 0.07, 0.035, WOOD);
      [-1, 1].forEach((i) => {
        b.bone3([i * 0.31, y + 0.03, 0.31], [i * 0.29, y + 0.44, 0.27], 0.035, 0.035, STEEL, 7);
        b.bone3([i * 0.31, y + 0.03, -0.36], [i * 0.29, y + 0.95, -0.33], 0.035, 0.035, STEEL, 7);
      });
    },
    books(b, w, h) {
      [['#d9574b', 0], ['#3f9fb8', 0.25], ['#8fb34f', -0.2]].forEach((k, i) => {
        b.at(0.03 * i, -h / 2 + 0.1 + i * 0.2, 0, k[1]);
        b.soft(0, 0, 0, 0.82 - i * 0.07, 0.18, 0.6, 0.03, hex(k[0]), 2);
        b.box(0.03, 0, 0.01, 0.8 - i * 0.07, 0.12, 0.6, PAGE);
      });
      b.origin();
    },
    rock(b, w, h, d, theme) { this.boulder(b, w, h, d, theme ? mixColor(theme.rock, hex('#9a9aa4'), 0.45) : hex('#9a9aa4'), 5); },
    meteor(b, w, h, d) {
      this.boulder(b, w, h, d, hex('#6a6480'), 9);
      b.glow = 0.9; [[0.3, 0.15, 0.28], [-0.32, -0.05, 0.22], [0.05, 0.3, -0.28]].forEach((p) => b.orb(p[0], p[1], p[2], 0.1, 0.08, 0.1, CYAN, 8, 5)); b.glow = 0;
    },
    boulder(b, w, h, d, color, seed) {
      const rnd = dice(seed), bumps = {};
      const at = (i, j) => {
        const key = j === 0 || j === 6 ? 'p' + j : (i % 9) + ',' + j;
        if (!bumps[key]) bumps[key] = 0.86 + rnd() * 0.2;
        const a = i / 9 * TAU, e = j / 6 * Math.PI, k = bumps[key];
        return [Math.sin(e) * Math.sin(a) * w / 2 * k, Math.cos(e) * h / 2 * k, Math.sin(e) * Math.cos(a) * d / 2 * k];
      };
      for (let j = 0; j < 6; j++) for (let i = 0; i < 9; i++) b.quad(at(i, j + 1), at(i + 1, j + 1), at(i + 1, j), at(i, j), tone(color, 0.96 + ((i * 3 + j * 5) % 4) * 0.025));
    },
    log(b, w, h) {
      b.at(0, 0, 0, 0, 0, Math.PI / 2);
      b.lathe(0, 0, [[0, -w / 2 - 0.005], [h * 0.4, -w / 2], [h * 0.48, -w / 2 + 0.05], [h * 0.46, w / 2 - 0.05], [h * 0.4, w / 2], [0, w / 2 + 0.005]], 12, BARK);
      b.outline = 0;
      [-1, 1].forEach((s) => [[0.38, '#e6c08a'], [0.27, '#c99a62'], [0.19, '#e6c08a'], [0.09, '#c99a62']].forEach((k, i) => {
        const r = h * k[0]; b.lathe(0, 0, s > 0 ? [[r, w / 2 + 0.006 + i * 0.004], [0, w / 2 + 0.007 + i * 0.004]] : [[0, -w / 2 - 0.007 - i * 0.004], [r, -w / 2 - 0.006 - i * 0.004]], 14, hex(k[1]));
      }));
      b.origin(); b.outline = 1;
      b.orb(0.25, h * 0.42, 0.1, 0.1, 0.06, 0.1, LEAF, 7, 5);
    },
    snowball(b, w) { b.orb(0, 0, 0, w / 2, w / 2, w / 2, hex('#f7fbff'), 16, 10); b.orb(0.16, 0.2, 0.24, 0.16, 0.12, 0.12, hex('#e3eef9'), 8, 6); },
    cone(b, w, h) {
      const y = -h / 2;
      b.soft(0, y + 0.05, 0, w, 0.1, w, 0.04, INKY);
      b.lathe(0, 0, [[0.25, y + 0.08], [0.055, y + h - 0.02], [0, y + h]], 14, hex('#ee7a35'));
      b.lathe(0, 0, [[0.185, y + 0.34], [0.145, y + 0.52]], 14, PAGE);
    },
    tyre(b, w, h) {
      b.lathe(0, 0, [[w * 0.28, -h / 2 + 0.05], [w * 0.42, -h / 2], [w * 0.5, -h * 0.22], [w * 0.5, h * 0.22], [w * 0.42, h / 2], [w * 0.28, h / 2 - 0.05], [w * 0.26, 0], [w * 0.28, -h / 2 + 0.05]], 20, hex('#3a3a48'));
      b.lathe(0, 0, [[w * 0.27, -0.04], [w * 0.27, 0.05], [0, 0.07]], 14, STEEL);
    },
    gumdrop(b, w, h) {
      b.glow = 0.15;
      b.lathe(0, 0, [[w * 0.46, -h / 2], [w * 0.5, -h * 0.4], [w * 0.42, h * 0.05], [w * 0.28, h * 0.36], [0, h * 0.5]], 18, hex('#8fc25a'));
      b.glow = 0; b.outline = 0;
      const rnd = dice(4);
      for (let i = 0; i < 22; i++) { const a = rnd() * TAU, y = -0.4 + rnd() * 0.65, r = w * (0.475 - Math.max(0, y + 0.1) * 0.5); b.box(Math.sin(a) * r, y * h, Math.cos(a) * r, 0.04, 0.04, 0.04, PAGE); }
      b.outline = 1;
    },
    toyblock(b, w) {
      b.soft(0, 0, 0, w, w, w, 0.09, hex('#4fa3c9'), 4);
      b.outline = 0;
      [0, 1, 2, 3].forEach((i) => { b.at(0, 0, 0, i * Math.PI / 2); b.disc(0, 0, w / 2 + 0.004, w * 0.36, w * 0.36, PAGE, 20); this.sign(b, i, 0, 0, w / 2 + 0.009, 0.15, PARTY[i]); });
      b.origin(); b.outline = 1;
    },
    teddy(b, w, h) {
      const c = hex('#b57a48'), l = hex('#e6c096'), y = -h / 2;
      b.orb(0, y + 0.3, 0, 0.26, 0.3, 0.22, c); b.orb(0, y + 0.28, 0.1, 0.17, 0.2, 0.14, l, 12, 8);
      b.orb(0, y + 0.68, 0.02, 0.23, 0.21, 0.2, c); b.orb(0, y + 0.63, 0.18, 0.1, 0.08, 0.08, l, 10, 6); b.orb(0, y + 0.66, 0.26, 0.035, 0.028, 0.02, INKY, 8, 5);
      [-1, 1].forEach((s) => {
        b.orb(s * 0.18, y + 0.85, 0, 0.08, 0.08, 0.05, c, 10, 6); b.orb(s * 0.28, y + 0.42, 0.06, 0.09, 0.15, 0.09, c, 10, 6);
        b.orb(s * 0.16, y + 0.08, 0.14, 0.1, 0.09, 0.15, c, 10, 6); b.orb(s * 0.09, y + 0.73, 0.2, 0.028, 0.034, 0.02, INKY, 8, 5);
      });
    },
    egg(b, w, h) {
      b.lathe(0, 0, [[0, -h / 2], [w * 0.3, -h * 0.44], [w * 0.48, -h * 0.2], [w * 0.5, -h * 0.02], [w * 0.4, h * 0.25], [w * 0.2, h * 0.44], [0, h / 2]], 18, hex('#f4ead0'));
      b.outline = 0;
      [[0.3, 0.1, 1], [2, -0.1, 1.2], [4, 0.14, 0.9], [5.2, -0.2, 1]].forEach((k) => b.orb(Math.sin(k[0]) * w * 0.45, k[1] * h, Math.cos(k[0]) * w * 0.45, 0.1 * k[2], 0.12 * k[2], 0.1 * k[2], hex('#7fae8a'), 8, 6));
      b.outline = 1;
    },

    // ------------------------------------------------------------------- decor

    flags(b, item) {
      const w = item.width, n = Math.round(w / 0.75);
      [-1, 1].forEach((s) => { b.rod(s * w / 2, 0, 0, 3.6, 0.08, 0.07, WOOD_DARK, 8); b.orb(s * w / 2, 3.7, 0, 0.13, 0.13, 0.13, GOLD, 10, 7); });
      const sag = (t) => 3.5 - Math.sin(t * Math.PI) * 0.55, rope = [];
      for (let i = 0; i <= 14; i++) rope.push([(i / 14 - 0.5) * w, sag(i / 14), 0]);
      b.sweep(rope, rope.map(() => 0.02), PAGE, { around: 5 });
      b.outline = 0;
      for (let i = 0; i < n; i++) {
        const t0 = i / n, t1 = (i + 1) / n, x0 = (t0 - 0.5) * w, x1 = (t1 - 0.5) * w, c = PARTY[i % 5];
        const p = [x0 + 0.06, sag(t0), 0], q = [x1 - 0.06, sag(t1), 0], tip = [(x0 + x1) / 2, sag((t0 + t1) / 2) - 0.6, 0];
        b.tri(p, tip, q, c).tri(q, tip, p, c);
      }
      b.outline = 1;
    },
    planter(b) {
      b.lathe(0, 0, [[0.3, 0], [0.42, 0.42], [0.47, 0.44], [0.47, 0.54], [0.4, 0.54]], 16, hex('#c9745a'));
      b.lathe(0, 0, [[0.4, 0.48], [0, 0.5]], 14, hex('#5f4436'));
      [[0, 0.85, 0, 0.34], [0.2, 0.7, 0.12, 0.24], [-0.2, 0.72, -0.08, 0.25]].forEach((k) => b.orb(k[0], k[1], k[2], k[3], k[3] * 0.95, k[3], tone(LEAF, 0.95 + k[3] * 0.3), 12, 8));
      [[0.12, 1.1, 0.2], [-0.15, 0.98, 0.2], [0.25, 0.9, 0.25]].forEach((k, i) => b.orb(k[0], k[1], k[2], 0.07, 0.07, 0.07, PARTY[(i * 2 + 1) % 5], 8, 6));
    },
    sakura(b) {
      b.sweep([[0, 0, 0], [0.06, 0.6, 0], [-0.04, 1.15, 0.04], [0, 1.6, 0]], [0.2, 0.14, 0.12, 0.1], BARK, { around: 9 });
      b.bone3([0, 1, 0], [0.5, 1.6, 0.1], 0.07, 0.05, BARK); b.bone3([0, 1.1, 0], [-0.5, 1.65, -0.1], 0.07, 0.05, BARK);
      [[0, 2.15, 0, 0.75], [0.6, 1.85, 0.15, 0.5], [-0.6, 1.9, -0.1, 0.52], [0.1, 1.85, 0.55, 0.42], [-0.1, 1.95, -0.5, 0.45]].forEach((k, i) => b.orb(k[0], k[1], k[2], k[3], k[3] * 0.85, k[3], hex(i % 2 ? '#f6b7c6' : '#f9c9d3'), 12, 8));
    },
    globe(b) {
      b.lathe(0, 0, [[0.36, 0], [0.34, 0.08], [0.08, 0.14], [0.06, 0.35]], 14, WOOD_DARK);
      b.orb(0, 0.78, 0, 0.42, 0.42, 0.42, hex('#5aa9cf'), 18, 12);
      b.outline = 0; [[0.22, 0.95, 0.27], [-0.28, 0.75, 0.24], [0.05, 0.55, 0.32], [0.3, 0.75, -0.2], [-0.2, 0.95, -0.28]].forEach((k) => b.orb(k[0], k[1], k[2], 0.15, 0.13, 0.12, hex('#8fbf6a'), 8, 6)); b.outline = 1;
    },
    spire(b) {
      const rock = hex('#6b5563');
      [[0, 0, 0.42, 1.3], [0.36, 0.2, 0.28, 0.75], [-0.3, 0.22, 0.24, 0.55]].forEach((k, i) => b.tube(k[0], k[1], -0.05, k[3], k[2], k[2] * 0.22, 6, tone(rock, 1 - i * 0.08)));
      b.glow = 0.9; b.sweep([[-0.1, 0.1, 0.4], [-0.02, 0.35, 0.36], [-0.1, 0.62, 0.28]], [0.03, 0.04, 0.01], hex('#ff8a3a'), { around: 6 }); b.glow = 0;
    },
    brazier(b) {
      b.rod(0, 0, 0, 0.72, 0.1, 0.07, DARK_STEEL, 8); b.lathe(0, 0, [[0.3, 0], [0.26, 0.06], [0.1, 0.09]], 12, DARK_STEEL);
      b.lathe(0, 0, [[0.1, 0.68], [0.34, 0.8], [0.4, 0.98], [0.34, 0.96]], 14, DARK_STEEL);
      b.glow = 1; b.lathe(0, 0, [[0.3, 0.92], [0.3, 1.08], [0.14, 1.34], [0, 1.56]], 10, hex('#ff8a2e')); b.lathe(0, 0, [[0.18, 1], [0.2, 1.1], [0.08, 1.34], [0, 1.45]], 8, hex('#ffd45a')); b.glow = 0;
    },
    pine(b) {
      b.rod(0, 0, 0, 0.5, 0.13, 0.11, BARK, 8);
      const g = hex('#3f7f62');
      [[0.85, 0.4, 1.15], [0.66, 0.95, 1.65], [0.44, 1.5, 2.2]].forEach((k, i) => {
        b.lathe(0, 0, [[k[0] * 0.6, k[1] + 0.06], [k[0], k[1]], [k[0] * 0.45, (k[1] + k[2]) / 2], [0, k[2]]], 12, tone(g, 1 + i * 0.07));
        b.lathe(0, 0, [[k[0] * 0.62, (k[1] + k[2]) / 2 - 0.14], [k[0] * 0.42, (k[1] + k[2]) / 2 + 0.05], [0, k[2] + 0.05]], 12, hex('#f7fbff'));
      });
    },
    snowman(b) {
      const s = hex('#f9fcff');
      b.orb(0, 0.36, 0, 0.44, 0.4, 0.44, s); b.orb(0, 0.92, 0, 0.32, 0.3, 0.32, s); b.orb(0, 1.36, 0, 0.23, 0.22, 0.23, s);
      b.lathe(0, 0, [[0.34, 1.5], [0.34, 1.54], [0.2, 1.55], [0.2, 1.82], [0, 1.83]], 14, INKY);
      b.bone3([0, 1.34, 0.2], [0, 1.33, 0.46], 0.045, 0.01, hex('#ee7a35'), 7);
      b.lathe(0, 0, [[0.25, 1.12], [0.28, 1.17], [0.24, 1.22]], 14, RED);
      [-1, 1].forEach((k) => { b.bone3([k * 0.28, 0.98, 0], [k * 0.7, 1.25, 0.05], 0.03, 0.02, BARK, 6); b.orb(k * 0.08, 1.42, 0.2, 0.03, 0.035, 0.02, INKY, 6, 5); });
      [0.8, 0.96].forEach((y) => b.orb(0, y, 0.31, 0.03, 0.03, 0.02, INKY, 6, 5));
    },
    crystal(b) {
      [[0, 0, 0.24, 1.15, 0], [0.26, 0.1, 0.16, 0.7, 0.35], [-0.24, 0.06, 0.15, 0.6, -0.4], [0.04, 0.26, 0.12, 0.45, 0.1]].forEach((k) => {
        b.at(k[0], -0.02, k[1], k[4] * 3, 0, -k[4]); b.glow = 0.22;
        b.tube(0, 0, 0, k[3] * 0.75, k[2] * 0.8, k[2], 6, hex('#8fd3ea')); b.tube(0, 0, k[3] * 0.75, k[3], k[2], 0.01, 6, hex('#c4eefa')); b.glow = 0;
      });
      b.origin();
    },
    tree(b) {
      b.sweep([[0, -0.05, 0], [0.04, 0.7, 0], [0, 1.4, 0]], [0.26, 0.18, 0.14], BARK, { around: 9 });
      [0, 2, 4].forEach((a) => b.bone3([0, 0.2, 0], [Math.sin(a) * 0.42, -0.02, Math.cos(a) * 0.42], 0.1, 0.05, BARK, 6));
      [[0, 2.15, 0, 0.82], [0.55, 1.75, 0.2, 0.55], [-0.55, 1.8, -0.1, 0.56], [0, 1.7, 0.5, 0.5], [0.1, 1.75, -0.5, 0.5]].forEach((k, i) => b.orb(k[0], k[1], k[2], k[3], k[3] * 0.85, k[3], hex(['#6fae4d', '#5f9f48', '#79b956'][i % 3]), 12, 8));
    },
    bush(b) { [[0, 0.32, 0, 0.42], [0.36, 0.24, 0.1, 0.3], [-0.36, 0.25, 0.04, 0.32]].forEach((k, i) => b.orb(k[0], k[1], k[2], k[3], k[3] * 0.85, k[3], hex(i ? '#5f9f48' : '#6fae4d'), 12, 8)); [[0.1, 0.5, 0.33], [-0.3, 0.4, 0.28], [0.4, 0.4, 0.3]].forEach((k) => b.orb(k[0], k[1], k[2], 0.055, 0.055, 0.055, RED, 7, 5)); },
    fern(b) {
      for (let i = 0; i < 8; i++) {
        const a = i / 8 * TAU, s = Math.sin(a), c = Math.cos(a), l = 0.7 + (i % 3) * 0.12;
        b.sweep([[0, 0, 0], [s * l * 0.4, 0.45, c * l * 0.4], [s * l * 0.8, 0.5, c * l * 0.8], [s * l * 1.1, 0.26, c * l * 1.1]], [0.04, 0.12, 0.1, 0.01], tone(hex('#5fa24e'), 0.9 + (i % 3) * 0.12), { around: 6, flat: 0.2, from: [s * l * 0.5, -3, c * l * 0.5] });
      }
    },
    toadstool(b) { [[0, 0, 1], [0.42, 0.2, 0.62], [-0.3, 0.3, 0.5]].forEach((k) => { b.at(k[0], 0, k[1], 0, 0, k[0] * -0.3, k[2]); b.rod(0, 0, 0.02, 0.45, 0.15, 0.1, PAGE, 9); b.lathe(0, 0, [[0.14, 0.42], [0.46, 0.44], [0.4, 0.62], [0.2, 0.76], [0, 0.8]], 14, RED); [[0, 0.79, 0], [0.24, 0.68, 0.1], [-0.2, 0.69, 0.16], [0, 0.66, -0.3]].forEach((p) => b.orb(p[0], p[1], p[2], 0.075, 0.03, 0.075, PAGE, 7, 5)); }); b.origin(); },
    lamppost(b) {
      b.lathe(0, 0, [[0.2, 0], [0.18, 0.2], [0.07, 0.26]], 12, hex('#3f5560')); b.rod(0, 0, 0.2, 2.5, 0.06, 0.05, hex('#3f5560'), 8);
      b.lathe(0, 0, [[0.12, 2.48], [0.26, 2.56], [0.3, 2.95]], 10, hex('#3f5560')); b.glow = 1; b.orb(0, 2.76, 0, 0.19, 0.22, 0.19, hex('#ffe8a8'), 12, 8); b.glow = 0; b.lathe(0, 0, [[0.36, 2.95], [0.2, 3.1], [0, 3.16]], 10, hex('#3f5560'));
    },
    hydrant(b) { b.lathe(0, 0, [[0.24, 0], [0.24, 0.08], [0.17, 0.1], [0.17, 0.52], [0.22, 0.54], [0.2, 0.68], [0.06, 0.78], [0, 0.8]], 14, RED); [-1, 1].forEach((s) => { b.at(s * 0.16, 0.4, 0, 0, 0, -s * Math.PI / 2); b.lathe(0, 0, [[0.09, 0], [0.09, 0.1], [0, 0.11]], 10, GOLD); }); b.origin(); },
    mailbox(b) { b.rod(0, 0, 0, 0.7, 0.07, 0.07, WOOD_DARK, 8); b.soft(0, 0.98, 0, 0.5, 0.56, 0.4, 0.2, hex('#3f78b0')); b.box(0, 1.06, 0.2, 0.3, 0.05, 0.02, INKY); b.soft(0.29, 1.12, 0, 0.05, 0.3, 0.14, 0.02, RED, 2); },
    lollipop(b, item) {
      b.rod(0, 0, 0, 1.6, 0.06, 0.06, PAGE, 8); b.at(0, 2.05, 0, 0, Math.PI / 2, 0); b.lathe(0, 0, [[0, -0.15], [0.42, -0.13], [0.62, 0], [0.42, 0.13], [0, 0.15]], 22, hex('#ef6f8f')); b.origin();
      b.outline = 0; [-1, 1].forEach((s) => { const p = []; for (let i = 0; i < 34; i++) { const a = i * 0.42, r = 0.03 + i * 0.0155; p.push([Math.cos(a) * r, 2.05 + Math.sin(a) * r, s * (0.155 - r * r * 0.22)]); } b.sweep(p, p.map(() => 0.035), PAGE, { around: 5 }); }); b.outline = 1;
    },
    candycane(b) {
      const p = []; for (let i = 0; i <= 10; i++) p.push([0, i * 0.15, 0]); for (let i = 1; i <= 9; i++) { const a = i / 9 * Math.PI; p.push([0.32 - Math.cos(a) * 0.32, 1.5 + Math.sin(a) * 0.36, 0]); } p.push([0.64, 1.3, 0]);
      for (let i = 0; i + 1 < p.length; i++) b.sweep([p[i], p[i + 1]], [0.12, 0.12], i % 2 ? PAGE : RED, { around: 9, from: [9, 0, 0] });
    },
    cupcake(b) {
      for (let i = 0; i < 16; i++) { const a = i / 16 * TAU, e = (i + 1) / 16 * TAU; b.quad([Math.sin(a) * 0.36, 0, Math.cos(a) * 0.36], [Math.sin(e) * 0.36, 0, Math.cos(e) * 0.36], [Math.sin(e) * 0.5, 0.45, Math.cos(e) * 0.5], [Math.sin(a) * 0.5, 0.45, Math.cos(a) * 0.5], hex(i % 2 ? '#4fb3c9' : '#8fd6e2')); }
      [[0.56, 0.5, 0.17], [0.42, 0.7, 0.16], [0.27, 0.9, 0.15]].forEach((k) => b.lathe(0, 0, [[k[0] * 0.7, k[1] - k[2]], [k[0], k[1]], [k[0] * 0.7, k[1] + k[2]], [0, k[1] + k[2]]], 16, hex('#fff0dc'))); b.orb(0, 1.1, 0, 0.12, 0.12, 0.12, RED, 10, 7);
    },
    balloon(b) { [[0, 2.3, 0, 0], [0.34, 1.95, 0.1, 1], [-0.32, 2, -0.06, 2]].forEach((k) => { b.lathe(k[0], k[2], [[0.02, k[1] - 0.38], [0.15, k[1] - 0.28], [0.27, k[1]], [0.2, k[1] + 0.24], [0, k[1] + 0.33]], 14, PARTY[k[3]]); b.sweep([[k[0], k[1] - 0.36, k[2]], [k[0] * 0.6, 1.1, k[2]], [0, 0.35, 0]], [0.012, 0.012, 0.012], PAGE, { around: 4 }); }); b.soft(0, 0.2, 0, 0.5, 0.4, 0.5, 0.06, RED); b.box(0, 0.2, 0, 0.52, 0.42, 0.1, GOLD); b.box(0, 0.2, 0, 0.1, 0.42, 0.52, GOLD); },
    antenna(b) { b.lathe(0, 0, [[0.36, 0], [0.32, 0.16], [0.1, 0.22]], 12, DARK_STEEL); b.rod(0, 0, 0.2, 1.5, 0.06, 0.04, STEEL, 8); b.at(0, 1.5, 0, 0, 0.9, 0); b.lathe(0, 0, [[0, 0], [0.3, 0.08], [0.5, 0.3], [0.46, 0.3], [0.26, 0.12], [0, 0.06]], 16, hex('#d5deec')); b.rod(0, 0, 0.05, 0.42, 0.025, 0.02, STEEL, 6); b.glow = 1; b.orb(0, 0.46, 0, 0.06, 0.06, 0.06, hex('#ff7a5a'), 8, 6); b.glow = 0; b.origin(); },
    console(b) { b.soft(0, 0.4, 0, 0.9, 0.8, 0.5, 0.08, DARK_STEEL); b.at(0, 0.86, 0.05, 0, -0.7, 0); b.soft(0, 0, 0, 0.9, 0.5, 0.1, 0.04, STEEL); b.glow = 0.9; b.box(0, 0, 0.056, 0.76, 0.36, 0.01, hex('#2f8fa8')); [-0.2, 0, 0.2].forEach((x, i) => b.box(x, -0.08 + i * 0.05, 0.064, 0.1, 0.12 + i * 0.1, 0.01, CYAN)); b.glow = 0; b.origin(); },
    palm(b) {
      b.sweep([[0, -0.05, 0], [0.14, 0.8, 0], [0.12, 1.6, 0], [0, 2.3, 0]], [0.2, 0.15, 0.13, 0.11], hex('#a87a4c'), { around: 8 });
      for (let i = 0; i < 8; i++) { const a = i / 8 * TAU + 0.2, s = Math.sin(a), c = Math.cos(a); b.sweep([[0, 2.3, 0], [s * 0.5, 2.62, c * 0.5], [s * 1, 2.45, c * 1], [s * 1.35, 1.95, c * 1.35]], [0.05, 0.2, 0.17, 0.01], tone(hex('#5fa24e'), 0.92 + (i % 3) * 0.1), { around: 6, flat: 0.16, from: [s * 0.6, -4, c * 0.6] }); }
      [0, 2.1, 4.2].forEach((a) => b.orb(Math.sin(a) * 0.15, 2.2, Math.cos(a) * 0.15, 0.1, 0.1, 0.1, hex('#7a5236'), 8, 6));
    },
    bones(b) { const c = hex('#f1e6cf'); [-0.5, -0.17, 0.17, 0.5].forEach((x, i) => { const r = 0.5 - Math.abs(x) * 0.3, p = []; for (let k = 0; k <= 8; k++) { const a = k / 8 * Math.PI; p.push([x, Math.sin(a) * r * 1.3, Math.cos(a) * r]); } b.sweep(p, [0.02, 0.05, 0.06, 0.06, 0.06, 0.06, 0.06, 0.05, 0.02], c, { around: 7 }); }); b.bone3([-0.8, 0.6, 0], [0.8, 0.5, 0], 0.07, 0.05, c); },

    skull(b, w, h) {
      const c = hex('#ece3cc'); b.orb(0, 0.05, -0.02, w * 0.46, h * 0.42, w * 0.48, c, 14, 10); b.soft(0, -h * 0.34, 0.1, w * 0.5, h * 0.26, w * 0.5, 0.06, tone(c, 0.93)); [-1, 1].forEach((s) => b.orb(s * w * 0.19, 0.06, w * 0.37, 0.11, 0.12, 0.09, INKY, 10, 7)); b.orb(0, -0.1, w * 0.43, 0.04, 0.06, 0.04, INKY, 6, 5);
    },
    pumpkin(b, w, h) {
      for (let i = 0; i < 7; i++) { const a = i / 7 * TAU; b.orb(Math.sin(a) * w * 0.2, -0.03, Math.cos(a) * w * 0.2, w * 0.3, h * 0.44, w * 0.3, tone(hex('#e8822e'), 0.94 + (i % 2) * 0.1), 10, 7); } b.sweep([[0, h * 0.36, 0], [0.03, h * 0.5, 0], [0.12, h * 0.56, 0]], [0.07, 0.05, 0.04], LEAF, { around: 6 });
    },
    tombstone(b, item) {
      const k = (item && item.yaw) || 0, c = hex(k > 3 ? '#8d8a99' : '#a09ca8'), cross = k % 2 < 0.8;
      b.soft(0, 0.06, 0, 1.0, 0.14, 0.55, 0.04, tone(c, 0.8)); b.at(0, 0, 0, 0, -0.06, Math.sin(k * 9) * 0.1);
      if (cross) { b.soft(0, 0.65, 0, 0.22, 1.2, 0.18, 0.05, c); b.soft(0, 0.88, 0, 0.74, 0.22, 0.18, 0.05, c); }
      else { b.soft(0, 0.52, 0, 0.74, 0.95, 0.2, 0.06, c); b.at(0, 0.98, 0, 0, Math.PI / 2, 0); b.lathe(0, 0, [[0, -0.1], [0.36, -0.1], [0.36, 0.1], [0, 0.1]], 20, c); b.at(0, 0, 0, 0, -0.06, Math.sin(k * 9) * 0.1); b.outline = 0; [0.82, 0.66, 0.52].forEach((y, i) => b.box(0, y, 0.105, 0.44 - i * 0.08, 0.05, 0.02, tone(c, 0.66))); b.outline = 1; }
      b.origin(); [-0.4, 0.36].forEach((x) => b.orb(x, 0.1, 0.24, 0.16, 0.09, 0.12, hex('#5d7a46'), 8, 5));
    },
    deadtree(b) {
      const c = hex('#5a4a52');
      b.sweep([[0, -0.05, 0], [0.1, 0.7, 0], [-0.04, 1.4, 0.04], [0.06, 2.1, 0]], [0.24, 0.16, 0.12, 0.07], c, { around: 8 }); [0.4, 2.5, 4.4].forEach((a) => b.bone3([0, 0.16, 0], [Math.sin(a) * 0.44, -0.02, Math.cos(a) * 0.44], 0.09, 0.03, c, 6));
      [[0.5, 1.1, 1.5], [3.4, 1.4, 1.2], [1.9, 1.7, 1], [5, 1.95, 0.85]].forEach((k) => { const s = Math.sin(k[0]), q = Math.cos(k[0]), l = k[2]; b.sweep([[0, k[1], 0], [s * l * 0.5, k[1] + 0.18, q * l * 0.5], [s * l * 0.75, k[1] + 0.6, q * l * 0.75]], [0.08, 0.05, 0.012], c, { around: 6 }); b.sweep([[s * l * 0.5, k[1] + 0.18, q * l * 0.5], [s * l * 0.9, k[1] + 0.2, q * l * 0.9], [s * l * 1.1, k[1] + 0.02, q * l * 1.1]], [0.045, 0.03, 0.008], c, { around: 5 }); });
    },
    // Marks the end of a chase.
    lantern(b) {
      const d = hex('#3a3348'); b.lathe(0, 0, [[0.24, 0], [0.2, 0.14], [0.06, 0.2]], 10, d); b.rod(0, 0, 0.1, 1.5, 0.05, 0.045, d, 8); b.lathe(0, 0, [[0.1, 1.46], [0.22, 1.54], [0.24, 1.58]], 8, d); b.glow = 1; b.orb(0, 1.78, 0, 0.17, 0.2, 0.17, hex('#ffe6a0'), 12, 8); b.glow = 0;
      [0, 1, 2, 3].forEach((i) => { const a = i / 4 * TAU + 0.78; b.rod(Math.sin(a) * 0.2, Math.cos(a) * 0.2, 1.56, 2, 0.018, 0.018, d, 5); }); b.lathe(0, 0, [[0.29, 1.98], [0.14, 2.14], [0, 2.22]], 8, d);
    },

    // -------------------------------------------------------------- background

    // A random place outside the path, "clear" metres away from every floor.
    outside(level, rnd, clear) {
      const b = level.bounds;
      for (let i = 0; i < 40; i++) {
        const x = b.x0 - 45 + rnd() * (b.x1 - b.x0 + 90), z = b.z0 - 45 + rnd() * (b.z1 - b.z0 + 90);
        if (level.floors.every((f) => Math.hypot(f.x - x, f.z - z) > clear + Math.max(f.w, f.length) / 2)) return [x, z];
      }
      return null;
    },

    clouds(b, level) {
      const rnd = dice(11), T = level.theme, B = level.bounds, smoke = T.far === 'volcano';
      if (T.clouds === false) return;
      const count = Math.min(54, 14 + Math.round((B.x1 - B.x0 + B.z1 - B.z0) / 7));
      b.outline = 0;
      b.glow = smoke ? 0.3 : 0.5;
      for (let i = 0; i < count; i++) {
        const low = !smoke && i % 3 === 0, p = this.outside(level, rnd, low ? -99 : 15);
        if (!p) continue;
        const x = p[0], z = p[1], y = low ? B.low - 17 - rnd() * 8 : B.low - 4 + rnd() * (18 + B.top - B.low), s = 1.6 + rnd() * 2.2;
        const c = mixColor(T.cloud, T.skyLow, rnd() * 0.4);
        [[0, 0, 0, 1], [1.3, -0.15, 0.2, 0.72], [-1.25, -0.2, -0.1, 0.66], [0.5, 0.45, -0.3, 0.6], [-0.5, 0.3, 0.3, 0.55]].forEach((q) =>
          b.orb(x + q[0] * s, y + q[1] * s, z + q[2] * s, s * q[3] * 1.15, s * q[3] * 0.72, s * q[3], c, 8, 6));
      }
      b.glow = 0;
      b.outline = 1;
    },

    // Wide glowing sheet. Moves up and down with the lava level.
    lava(b) {
      const rnd = dice(23), step = 7, span = 14, points = {};
      const flow = ['#d9541f', '#d24c1d', '#de5c22', '#cf481c'].map(hex);
      const at = (i, j) => {
        const key = i + ',' + j;
        if (!points[key]) {
          const loose = Math.abs(j) < span && Math.abs(i) < span ? 1 : 0;
          points[key] = [(i + (rnd() - 0.5) * 0.7 * loose) * step, (rnd() - 0.5) * 0.4 * loose - 0.25, (j + (rnd() - 0.5) * 0.7 * loose) * step];
        }
        return points[key];
      };
      b.glow = 0.85;
      b.outline = 0;
      for (let i = -span; i < span; i++) {
        for (let j = -span; j < span; j++) {
          const p = at(i, j + 1), q = at(i + 1, j + 1), r = at(i + 1, j), t = at(i, j), c = flow[Math.floor(rnd() * 4)];
          b.quad(p, q, r, t, c);
          const kind = rnd(), x = (p[0] + r[0]) / 2, z = (p[2] + r[2]) / 2, size = 0.7 + rnd() * 1.5;
          const pool = (y, k, color) => {
            const rr = []; for (let n = 0; n < 12; n++) rr.push(size * k * (0.75 + rnd() * 0.35));
            for (let n = 0; n < 12; n++) { const a = n / 12 * TAU, e = (n + 1) / 12 * TAU, u = rr[(n + 1) % 12]; b.tri([x, y, z], [x + Math.sin(a) * rr[n] * 1.4, y, z + Math.cos(a) * rr[n]], [x + Math.sin(e) * u * 1.4, y, z + Math.cos(e) * u], color); }
          };
          if (kind < 0.2) { pool(0.02, 1.3, hex('#ec7429')); pool(0.04, 0.8, hex('#ffae45')); }
          else if (kind > 0.78) { pool(0.04, 1.25, hex('#8a2d22')); pool(0.07, 1.05, hex('#6e2a28')); }
        }
      }
      b.glow = 0;
      b.outline = 1;
    },

    // Big far-off things. Each world has its own list.
    backdrop(b, level) {
      const T = level.theme, B = level.bounds, rnd = dice(7), low = B.low;
      const far = (n, clear, make) => { for (let i = 0; i < n; i++) { const p = this.outside(level, rnd, clear); if (p) make(p[0], p[1], i); } b.origin(); b.glow = 0; b.outline = 1; };
      const height = () => low - 8 + rnd() * (12 + B.top - low);
      const islet = (x, z, w, theme, deco) => {
        b.at(x, height(), z, rnd() * 6);
        const keep = b.base; b.base = b.matrix;
        this.island(b, w, 1.1, w * 0.85, theme, rnd, {});
        if (deco) { b.at(0, 0.55, 0, 0, 0, 0, 1.3); const k2 = b.base; b.base = b.matrix; this[deco](b, { width: 3 }); b.base = k2; }
        b.base = keep; b.origin();
      };
      const pick = (list) => list[Math.floor(rnd() * list.length)];
      const kinds = {
        campus: () => {
          far(9, 12, (x, z) => islet(x, z, 3 + rnd() * 3, T, pick(T.decor)));
          far(6, 16, (x, z, i) => { // clock tower school
            b.at(x, height() - 2, z, rnd() * 6); b.lathe(0, 0, [[0, -5], [2.4, -2.5], [4.2, 0]], 10, T.rock);
            this.slab(b, 7, 5, 0.3, 0.4, hex('#9cc27a')); b.soft(0, 1.9, 0, 5.4, 3.2, 3, 0.12, hex('#f6ead2')); b.soft(0, 3.7, 0, 5.8, 0.5, 3.4, 0.15, hex(i % 2 ? '#c9604f' : '#4f8fa8'));
            b.soft(0, 4.6, 0, 1.7, 2.4, 1.7, 0.1, hex('#f6ead2')); b.tube(0, 0, 5.8, 7.2, 1.3, 0.05, 4, hex(i % 2 ? '#c9604f' : '#4f8fa8'));
            b.outline = 0; b.disc(0, 5, 0.86, 0.5, 0.5, PAGE, 18); b.box(0, 5.15, 0.87, 0.06, 0.36, 0.02, INKY); b.box(0.12, 5, 0.87, 0.28, 0.06, 0.02, INKY);
            for (let k = 0; k < 8; k++) b.box((k % 4 - 1.5) * 1.25, 1.3 + Math.floor(k / 4) * 1.3, 1.51, 0.6, 0.75, 0.02, hex('#7fb4cf')); b.outline = 1;
          });
        },
        volcano: () => far(17, 14, (x, z, i) => {
          const s = 5 + rnd() * 8, y = low - 9;
          b.lathe(x, z, [[s * 1.25, y], [s * 0.8, y + s * 0.55], [s * 0.42, y + s * 1.2], [s * 0.3, y + s * 1.5], [s * 0.2, y + s * 1.4]], 11, tone(T.rock, 0.9 + rnd() * 0.3));
          if (i % 3) return;
          b.glow = 1; b.lathe(x, z, [[s * 0.22, y + s * 1.42], [0, y + s * 1.46]], 10, hex('#ffb03c'));
          [0, 2, 4].forEach((a) => b.sweep([[x + Math.sin(a) * s * 0.28, y + s * 1.5, z + Math.cos(a) * s * 0.28], [x + Math.sin(a) * s * 0.46, y + s * 1.15, z + Math.cos(a) * s * 0.46], [x + Math.sin(a + 0.2) * s * 0.7, y + s * 0.75, z + Math.cos(a + 0.2) * s * 0.7]], [s * 0.04, s * 0.05, 0.02], hex('#ff8a2e'), { around: 6, from: [x, y, z] })); b.glow = 0;
        }),
        peaks: () => {
          far(15, 16, (x, z) => { const s = 6 + rnd() * 9, y = low - 13; b.tube(x, z, y, y + s * 1.7, s, s * 0.05, 8, tone(T.rock, 0.95 + rnd() * 0.15)); b.tube(x, z, y + s * 1.05, y + s * 1.72, s * 0.42, 0.02, 8, hex('#f7fbff')); });
          far(9, 11, (x, z) => islet(x, z, 3 + rnd() * 2.5, T, pick(['pine', 'pine', 'snowman'])));
        },
        woods: () => {
          far(26, 11, (x, z) => { // giant trees from the valley
            const s = 1 + rnd() * 1.2, y = low - 16, t = low - 1 + rnd() * 10;
            b.sweep([[x, y, z], [x + 0.6, (y + t) / 2, z], [x, t, z]], [1.5 * s, 0.9 * s, 0.7 * s], tone(BARK, 0.9 + rnd() * 0.2), { around: 9 });
            [[0, 1, 0, 3.4], [2.3, 0, 0.6, 2.4], [-2.2, 0.2, -0.5, 2.5], [0.3, -0.2, 2.2, 2.2]].forEach((k) => b.orb(x + k[0] * s, t + k[1] * s, z + k[2] * s, k[3] * s, k[3] * s * 0.75, k[3] * s, tone(hex('#5f9f58'), 0.85 + rnd() * 0.35), 11, 7));
          });
        },
        city: () => far(30, 12, (x, z, i) => {
          const w = 3.5 + rnd() * 3, d = 3.5 + rnd() * 3, y0 = low - 22, h = 14 + rnd() * 20, c = hex(pick(['#d98a6a', '#e6c48f', '#7fa6b8', '#c7b4a0', '#a3b18a'])), yaw = Math.round(rnd() * 4) * 0.4;
          b.at(x, y0, z, yaw); this.slab(b, w, d, h, h, tone(c, 1.05), c, 0.15); b.box(0, h + 0.25, 0, w * 0.9, 0.5, d * 0.9, tone(c, 0.8)); b.outline = 0;
          for (let r = 0; r < Math.floor(h / 2) - 4; r++) for (let k = 0; k < 4; k++) { // windows on every side
            const wide = k % 2 ? d : w, off = k % 2 ? w : d, n = Math.floor(wide / 1.25);
            b.at(x, y0, z, yaw + k * Math.PI / 2);
            for (let q = 0; q < n; q++) { const lit = rnd() < 0.3; b.glow = lit ? 0.7 : 0.1; b.quad(...[[-1, -1], [1, -1], [1, 1], [-1, 1]].map((v) => [(q - (n - 1) / 2) * 1.2 + v[0] * 0.32, h - 1.5 - r * 2 + v[1] * 0.55, off / 2 + 0.02]), lit ? hex('#ffe6a8') : hex('#6f93ab')); }
          }
          b.glow = 0; b.outline = 1;
        }),
        sweets: () => {
          far(10, 13, (x, z) => { const s = 2 + rnd() * 2, y = height(); b.at(x, y, z, rnd() * 6, 0, (rnd() - 0.5) * 0.5, s); const k = b.base; b.base = b.matrix; this[pick(['lollipop', 'candycane', 'cupcake'])](b, {}); b.base = k; });
          far(8, 15, (x, z) => { const s = 1.6 + rnd() * 1.4, y = height(); b.at(x, y, z, 0, 0, (rnd() - 0.5) * 0.4, s); b.lathe(0, 0, [[0, -3], [1.05, 0.1]], 14, hex('#d9a066')); b.orb(0, 0.5, 0, 1.15, 0.95, 1.15, hex('#f9b4c8')); b.orb(0.1, 1.5, 0, 0.95, 0.85, 0.95, hex('#fff3e0')); b.orb(0, 2.4, 0, 0.2, 0.2, 0.2, RED); });
        },
        presents: () => {
          far(14, 13, (x, z, i) => { const s = 2.4 + rnd() * 3.4, c = PARTY[i % 5]; b.at(x, height(), z, rnd() * 6, (rnd() - 0.5) * 0.3, (rnd() - 0.5) * 0.3); b.soft(0, 0, 0, s, s * 0.8, s, 0.15, c); b.soft(0, s * 0.43, 0, s * 1.08, s * 0.18, s * 1.08, 0.1, tone(c, 0.92)); const r = i % 5 === 1 ? RED : GOLD; b.box(0, 0.05, 0, s * 0.18, s * 1.02, s * 1.09, r); b.box(0, 0.05, 0, s * 1.09, s * 1.02, s * 0.18, r); [-1, 1].forEach((k) => b.round(() => { b.sweep([[0, s * 0.52, 0], [k * s * 0.24, s * 0.82, 0], [k * s * 0.42, s * 0.62, 0], [0, s * 0.52, 0]], [0.05, s * 0.1, s * 0.09, 0.05], r, { around: 7, flat: 0.5 }); })); });
          far(12, 10, (x, z) => { const s = 1.6 + rnd() * 1.6; b.at(x, height() + 3, z, 0, 0, 0, s); const k = b.base; b.base = b.matrix; this.balloon(b); b.base = k; });
        },
        planets: () => {
          b.glow = 0.12;
          far(7, 26, (x, z, i) => { const s = 3.5 + rnd() * 6, y = low - 6 + rnd() * 24, c = hex(['#d98f5a', '#6fa8c4', '#c96f6a', '#9ab87a', '#d9c08a'][i % 5]); b.orb(x, y, z, s, s, s, c, 24, 16); b.outline = 0; [0.35, -0.1, -0.5].forEach((k) => { const r = s * Math.sqrt(1 - k * k); b.lathe(x, z, [[r * 1.005, y + (k - 0.06) * s], [r * 1.012, y + k * s], [r * 1.002, y + (k + 0.05) * s]], 24, tone(c, 0.86)); }); b.outline = 1; if (i % 2 === 0) { b.at(x, y, z, 0.4, 0.35, 0.2); b.lathe(0, 0, [[s * 1.35, 0], [s * 1.9, 0.02], [s * 1.35, 0.05]], 36, hex('#e6d6b4')); b.lathe(0, 0, [[s * 1.9, 0], [s * 1.35, -0.03]], 36, hex('#c9b48c')); b.origin(); } });
          b.glow = 0;
          far(22, 10, (x, z, i) => { const s = 0.8 + rnd() * 2; b.at(x, height(), z, rnd() * 6, rnd() * 3, 0); this.boulder(b, s * 2, s * 1.6, s * 1.8, hex('#6a6f8c'), 3 + i); });
        },
        graveyard: () => {
          far(1, 40, (x, z) => { b.glow = 0.85; b.outline = 0; b.orb(x, low + 34, z, 9, 9, 9, hex('#f2f0c9'), 26, 18); b.glow = 0.7; [[0.3, 0.4, 2], [-0.4, 0.1, 1.5], [0.1, -0.45, 1.8]].forEach((k) => b.orb(x + k[0] * 8, low + 34 + k[1] * 8, z + 5.4, k[2], k[2], 2.6, hex('#dcd9ab'), 12, 8)); });
          far(13, 11, (x, z) => islet(x, z, 3 + rnd() * 3, T, pick(['deadtree', 'deadtree', 'tombstone'])));
          far(6, 17, (x, z) => { // crooked houses with a light on
            b.at(x, height() - 2, z, rnd() * 6, 0, (rnd() - 0.5) * 0.14); b.lathe(0, 0, [[0, -5], [2.2, -2.5], [3.8, 0]], 10, T.rock); const c = hex('#3d3850'), roof = hex('#2a2440');
            b.soft(0, 2, 0, 4, 4, 3.4, 0.1, c); b.tube(0, 0, 4, 6.6, 3.2, 0.05, 4, roof); b.soft(1.9, 3.4, 0.6, 1.5, 6.6, 1.5, 0.1, tone(c, 1.12)); b.at(0, 0, 0); b.outline = 0;
            b.origin(); b.outline = 1;
          });
          far(5, 15, (x, z) => { const y = height(), s = 2 + rnd() * 1.6; b.at(x, y, z, rnd() * 6, 0, 0.2, s); const k = b.base; b.base = b.matrix; this.skull(b, 1.6, 1.5); b.base = k; });
        },
        jungle: () => {
          far(4, 30, (x, z) => { const s = 9 + rnd() * 5, y = low - 14; b.lathe(x, z, [[s * 1.2, y], [s * 0.7, y + s * 0.7], [s * 0.35, y + s * 1.5], [s * 0.2, y + s * 1.42]], 12, hex('#8a6a5a')); b.glow = 1; b.lathe(x, z, [[s * 0.22, y + s * 1.44], [0, y + s * 1.47]], 10, hex('#ff9a3c')); b.glow = 0; });
          far(20, 12, (x, z) => { const s = 2.2 + rnd() * 2; b.at(x, low - 9 + rnd() * 5, z, rnd() * 6, 0, 0, s); b.sweep([[0.3, -5, 0], [0.2, -2, 0], [0, 0.1, 0]], [0.3, 0.2, 0.2], hex('#a87a4c'), { around: 8 }); const k = b.base; b.base = b.matrix; this.palm(b); b.base = k; });
          far(8, 12, (x, z) => islet(x, z, 3 + rnd() * 3, T, pick(['fern', 'bones', 'palm'])));
        },
        dreams: () => {
          far(16, 12, (x, z, i) => islet(x, z, 3 + rnd() * 2, T.mix[i % T.mix.length], pick(T.mix[i % T.mix.length].decor)));
          far(6, 16, (x, z) => { const s = 1.6 + rnd(); b.at(x, height(), z, rnd() * 6, 0, (rnd() - 0.5) * 0.3, s); b.soft(0, 1.6, 0, 1.9, 3.4, 0.2, 0.05, WOOD_DARK); b.glow = 0.7; b.box(0, 1.5, 0, 1.4, 2.9, 0.24, hex('#ffe3b0')); b.glow = 0; b.at(x, b.matrix[13], z); });
          far(1, 34, (x, z) => { b.glow = 0.75; const p = []; for (let i = 0; i <= 14; i++) { const a = 0.5 + i / 14 * (TAU - 2.2); p.push([x + Math.cos(a) * 9, low + 16 + Math.sin(a) * 9, z]); } b.sweep(p, p.map((v, i) => 0.1 + Math.sin(i / 14 * Math.PI) * 3), hex('#ffe9b8'), { around: 12, flat: 0.8, from: [x, low + 16, z] }); });
        }
      };
      kinds[T.far]();
    }
  };

  TH.scenery = Scenery;
  TH.paints = { KEYS: KEYS, PARTY: PARTY, GOLD: GOLD, RED: RED, PAGE: PAGE, INKY: INKY, BRICK: BRICK, CRACK: CRACK };
  TH.dice = dice;
})();
