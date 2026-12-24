/*
 * Tethered High - native WebGL renderer
 *
 * Sections
 *   1. Mat4              the few matrix operations the game needs
 *   2. MeshBuilder       low-poly shapes made in code (no model files)
 *   3. Shaders
 *   4. Noise             one small repeating texture, made in code
 *   5. Renderer          shadow pass, lit pass, outlines, lava, sky, glow layer
 *
 * MeshBuilder makes 15 floats per vertex:
 *   position 3, flat normal 3, colour 3, glow 1, outline normal 3, bone 1, outline 1
 * The outline normal is averaged over vertices that share a position, so outlines
 * stay closed around hard-edged shapes. Shapes built while "smooth" is on use the
 * averaged normal for lighting too, which makes them look round.
 * Before upload, equal vertices are merged and packed into 32 bytes each (see pack()).
 */
(function () {
  'use strict';

  const FLOATS = 15;
  const MAX_BONES = 12;
  const GLOW_FLOATS = 10, GLOW_MAX = 18000;
  const STRIDE = 32;             // bytes per packed vertex

  // -------------------------------------------------------------------- 1. Mat4
  // Column-major Float32Array(16), the order WebGL expects.

  const Mat4 = {
    identity() { const m = new Float32Array(16); m[0] = m[5] = m[10] = m[15] = 1; return m; },

    multiply(a, b, out) {
      const o = out || new Float32Array(16);
      for (let c = 0; c < 16; c += 4) {
        const x = b[c], y = b[c + 1], z = b[c + 2], w = b[c + 3];
        o[c] = a[0] * x + a[4] * y + a[8] * z + a[12] * w;
        o[c + 1] = a[1] * x + a[5] * y + a[9] * z + a[13] * w;
        o[c + 2] = a[2] * x + a[6] * y + a[10] * z + a[14] * w;
        o[c + 3] = a[3] * x + a[7] * y + a[11] * z + a[15] * w;
      }
      return o;
    },

    // Translation with rotation Ry * Rx * Rz and uniform scale.
    place(x, y, z, yaw, pitch, roll, scale) {
      const s = scale === undefined ? 1 : scale;
      const cy = Math.cos(yaw || 0), sy = Math.sin(yaw || 0);
      const cx = Math.cos(pitch || 0), sx = Math.sin(pitch || 0);
      const cz = Math.cos(roll || 0), sz = Math.sin(roll || 0);
      return new Float32Array([
        (cy * cz + sy * sx * sz) * s, cx * sz * s, (-sy * cz + cy * sx * sz) * s, 0,
        (-cy * sz + sy * sx * cz) * s, cx * cz * s, (sy * sz + cy * sx * cz) * s, 0,
        sy * cx * s, -sx * s, cy * cx * s, 0,
        x, y, z, 1
      ]);
    },

    perspective(fovY, aspect, near, far) {
      const f = 1 / Math.tan(fovY / 2), m = new Float32Array(16);
      m[0] = f / aspect; m[5] = f;
      m[10] = (far + near) / (near - far); m[11] = -1;
      m[14] = 2 * far * near / (near - far);
      return m;
    },

    ortho(half, near, far) {
      const m = new Float32Array(16);
      m[0] = m[5] = 1 / half;
      m[10] = -2 / (far - near); m[14] = -(far + near) / (far - near); m[15] = 1;
      return m;
    },

    // View matrix from a position and a unit forward direction.
    look(eye, f) {
      let rx = -f[2], rz = f[0];
      const rl = Math.sqrt(rx * rx + rz * rz) || 1;
      rx /= rl; rz /= rl;
      const ux = -rz * f[1], uy = rz * f[0] - rx * f[2], uz = rx * f[1];
      return new Float32Array([
        rx, ux, -f[0], 0,
        0, uy, -f[1], 0,
        rz, uz, -f[2], 0,
        -(rx * eye[0] + rz * eye[2]),
        -(ux * eye[0] + uy * eye[1] + uz * eye[2]),
        f[0] * eye[0] + f[1] * eye[1] + f[2] * eye[2], 1
      ]);
    }
  };

  // ------------------------------------------------------------- 2. MeshBuilder

  class MeshBuilder {
    constructor() {
      this.data = [];
      this.matrix = null;
      this.base = null;            // when set, at() and origin() work relative to it
      this.bone = 0;
      this.glow = 0;
      this.outline = 1;
      this.smooth = false;
      this.shape = 0;              // smooth shapes only blend with themselves
      this.shapes = [];            // shape number per vertex, 0 = flat
    }

    // Following shapes are placed with this transform.
    at(x, y, z, yaw, pitch, roll, scale) {
      const m = Mat4.place(x, y, z, yaw, pitch, roll, scale);
      this.matrix = this.base ? Mat4.multiply(this.base, m) : m;
      return this;
    }
    origin() { this.matrix = this.base; return this; }

    point(p) {
      const m = this.matrix;
      if (!m) return p;
      return [
        m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12],
        m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13],
        m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]
      ];
    }

    // Counter-clockwise when seen from outside. colorB and colorC are for soft blends.
    tri(a, b, c, color, colorB, colorC) {
      a = this.point(a); b = this.point(b); c = this.point(c);
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
      const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const l = Math.sqrt(nx * nx + ny * ny + nz * nz);
      if (l < 1e-9) return this;
      const add = (p, k) => this.data.push(
        p[0], p[1], p[2], nx / l, ny / l, nz / l, k[0], k[1], k[2], this.glow, 0, 0, 0, this.bone, this.outline);
      add(a, color); add(b, colorB || color); add(c, colorC || color);
      const n = this.smooth ? this.shape : 0;
      this.shapes.push(n, n, n);
      return this;
    }

    quad(a, b, c, d, color) { return this.tri(a, b, c, color).tri(a, c, d, color); }

    // Box around a centre. "top" scales the upper face in x and z for tapered shapes.
    box(cx, cy, cz, sx, sy, sz, color, top) {
      const t = top || [1, 1];
      const x = sx / 2, y = sy / 2, z = sz / 2, X = x * t[0], Z = z * t[1];
      const p = [
        [cx - x, cy - y, cz - z], [cx + x, cy - y, cz - z], [cx + x, cy - y, cz + z], [cx - x, cy - y, cz + z],
        [cx - X, cy + y, cz - Z], [cx + X, cy + y, cz - Z], [cx + X, cy + y, cz + Z], [cx - X, cy + y, cz + Z]
      ];
      this.quad(p[7], p[6], p[5], p[4], color); // top
      this.quad(p[0], p[1], p[2], p[3], color); // bottom
      this.quad(p[3], p[2], p[6], p[7], color); // +z
      this.quad(p[1], p[0], p[4], p[5], color); // -z
      this.quad(p[2], p[1], p[5], p[6], color); // +x
      this.quad(p[0], p[3], p[7], p[4], color); // -x
      return this;
    }

    // Upright cylinder, cone or prism from y0 to y1.
    tube(cx, cz, y0, y1, r0, r1, sides, color, caps) {
      const ring = (r, y, i) => {
        const a = (i / sides) * Math.PI * 2;
        return [cx + Math.sin(a) * r, y, cz + Math.cos(a) * r];
      };
      for (let i = 0; i < sides; i++) {
        const a = ring(r0, y0, i), b = ring(r0, y0, i + 1), c = ring(r1, y1, i + 1), d = ring(r1, y1, i);
        this.quad(a, b, c, d, color);
        if (caps !== false) {
          this.tri([cx, y1, cz], d, c, color);
          this.tri([cx, y0, cz], b, a, color);
        }
      }
      return this;
    }

    // Ellipsoid. from/to (0 top, 1 bottom) cut out a band, such as a cap of hair.
    ball(cx, cy, cz, rx, ry, rz, around, down, color, from, to) {
      const f = from || 0, t = to === undefined ? 1 : to;
      const at = (i, j) => {
        const a = (i / around) * Math.PI * 2, b = (f + (t - f) * j / down) * Math.PI;
        return [cx + Math.sin(b) * Math.sin(a) * rx, cy + Math.cos(b) * ry, cz + Math.sin(b) * Math.cos(a) * rz];
      };
      for (let j = 0; j < down; j++) {
        for (let i = 0; i < around; i++) {
          this.quad(at(i, j + 1), at(i + 1, j + 1), at(i + 1, j), at(i, j), color);
        }
      }
      return this;
    }

    // Ring in the XY plane.
    torus(cx, cy, cz, radius, thick, segments, sides, color) {
      const at = (i, j) => {
        const a = (i / segments) * Math.PI * 2, b = (j / sides) * Math.PI * 2;
        const r = radius + Math.cos(b) * thick;
        return [cx + Math.cos(a) * r, cy + Math.sin(a) * r, cz + Math.sin(b) * thick];
      };
      for (let i = 0; i < segments; i++) {
        for (let j = 0; j < sides; j++) this.quad(at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1), color);
      }
      return this;
    }

    // ---- round shapes ----

    round(make) {
      const before = this.smooth;
      this.smooth = true;
      this.shape++;
      make();
      this.smooth = before;
      return this;
    }

    // Smooth ellipsoid, same parameters as ball().
    orb(cx, cy, cz, rx, ry, rz, color, around, down, from, to) {
      const a = around || 16, d = down || 10;
      return this.round(() => this.ball(cx, cy, cz, rx, ry, rz, a < 12 ? a + 2 : a, d < 7 ? d + 1 : d, color, from, to));
    }

    // Turns a profile [[radius, y], ...] (from bottom to top) around an upright axis.
    // squash flattens it front to back.
    lathe(cx, cz, profile, sides, color, squash) {
      const q = squash === undefined ? 1 : squash, around = sides > 5 && sides < 12 ? sides + 2 : sides;
      const at = (p, i) => {
        const a = (i / around) * Math.PI * 2;
        return [cx + Math.sin(a) * p[0], p[1], cz + Math.cos(a) * p[0] * q];
      };
      return this.round(() => {
        for (let j = 0; j + 1 < profile.length; j++) {
          const lo = profile[j], hi = profile[j + 1];
          for (let i = 0; i < around; i++) this.quad(at(lo, i), at(lo, i + 1), at(hi, i + 1), at(hi, i), color);
        }
      });
    }

    // Rounded rod along Y from y0 to y1, with ball ends.
    rod(cx, cz, y0, y1, r0, r1, color, around) {
      const p = [], n = 4;
      for (let i = 0; i <= n; i++) { const a = -Math.PI / 2 + i / n * Math.PI / 2; p.push([Math.cos(a) * r0, y0 + Math.sin(a) * r0]); }
      for (let i = 0; i <= n; i++) { const a = i / n * Math.PI / 2; p.push([Math.cos(a) * r1, y1 + Math.sin(a) * r1]); }
      return this.lathe(cx, cz, p, around || 10, color);
    }

    // Rod between two points, for branches, horns, tails and wires.
    bone3(a, c, r0, r1, color, around) {
      const keep = this.matrix, dx = c[0] - a[0], dy = c[1] - a[1], dz = c[2] - a[2];
      const len = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6;
      const tilt = Math.acos(Math.max(-1, Math.min(1, dy / len))), yaw = Math.atan2(dx, dz);
      const m = Mat4.place(a[0], a[1], a[2], yaw, tilt, 0);
      this.matrix = keep ? Mat4.multiply(keep, m) : m;
      this.rod(0, 0, 0, len, r0, r1, color, around || 8);
      this.matrix = keep;
      return this;
    }

    // Tapered strand through points: hair, tails, vines. o: { around, flat, from, fine }.
    // flat squeezes it towards "from", the point it wraps around. fine: extra rings
    // between the points, on a smooth curve. ink: line weight at the start, rising to
    // full. closed: the last point meets the first, for bands.
    sweep(points, radii, color, o) {
      const k = o || {}, n = (k.around || 8) < 9 ? (k.around || 8) + 2 : k.around, flat = k.flat || 1, hub = k.from || [0, 0, 0];
      if (k.fine > 1) {
        const P = points, R = radii, more = [], wide = [], last = P.length - 1;
        const bend = (a, b, c, d, u) => 0.5 * (2 * b + (c - a) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (3 * b - a - 3 * c + d) * u * u * u);
        for (let i = 0; i < last; i++) {
          const a = Math.max(0, i - 1), d = Math.min(last, i + 2);
          for (let j = 0; j < k.fine; j++) {
            const u = j / k.fine;
            more.push([0, 1, 2].map((x) => bend(P[a][x], P[i][x], P[i + 1][x], P[d][x], u)));
            wide.push(Math.max(0.002, bend(R[a], R[i], R[i + 1], R[d], u)));
          }
        }
        more.push(P[last]); wide.push(R[last]);
        points = more; radii = wide;
      }
      const unit = (v) => { const l = Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
      const cross = (u, v) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      const loop = k.closed ? points.length - 1 : 0;
      const rings = points.map((p, i) => {
        const q = loop ? points[(i % loop) + 1] : points[Math.min(i + 1, points.length - 1)], w = loop ? points[(i + loop - 1) % loop] : points[Math.max(i - 1, 0)];
        const t = unit([q[0] - w[0], q[1] - w[1], q[2] - w[2]]);
        let side = cross(t, [p[0] - hub[0], p[1] - hub[1], p[2] - hub[2]]);
        if (Math.abs(side[0]) + Math.abs(side[1]) + Math.abs(side[2]) < 1e-4) side = cross(t, [0.3, 0.1, 1]);
        side = unit(side);
        const out = cross(side, t), ring = [];
        for (let j = 0; j < n; j++) {
          const a = j / n * Math.PI * 2, c = Math.cos(a) * radii[i] * flat, s = Math.sin(a) * radii[i];
          ring.push([p[0] + out[0] * c + side[0] * s, p[1] + out[1] * c + side[1] * s, p[2] + out[2] * c + side[2] * s]);
        }
        return ring;
      });
      return this.round(() => {
        const line = this.outline;
        for (let i = 0; i + 1 < rings.length; i++) {
          if (k.ink !== undefined) this.outline = line * Math.min(1, k.ink + (1 - k.ink) * i / rings.length * 2);
          for (let j = 0; j < n; j++) this.quad(rings[i][j], rings[i][(j + 1) % n], rings[i + 1][(j + 1) % n], rings[i + 1][j], color);
        }
        this.outline = line;
        const last = rings.length - 1;
        if (!loop) for (let j = 0; j < n; j++) {
          this.tri(points[0], rings[0][(j + 1) % n], rings[0][j], color);
          this.tri(points[last], rings[last][j], rings[last][(j + 1) % n], color);
        }
      });
    }

    // Box with rounded edges of radius r.
    soft(cx, cy, cz, sx, sy, sz, r, color, detail) {
      const around = (detail || 3) * 4, down = (detail || 3) * 2 - 1;
      const e = Math.min(r, sx / 2, sy / 2, sz / 2);
      const x = sx / 2 - e, y = sy / 2 - e, z = sz / 2 - e;
      const at = (i, j) => {
        const a = ((i + 0.5) / around) * Math.PI * 2, b = (j / down) * Math.PI;
        const sa = Math.sin(a), ca = Math.cos(a), sb = Math.sin(b), cb = Math.cos(b);
        return [cx + (sa < 0 ? -x : x) + sa * sb * e, cy + (cb < 0 ? -y : y) + cb * e, cz + (ca < 0 ? -z : z) + ca * sb * e];
      };
      return this.round(() => {
        const q = around / 4;
        const corner = (n, j) => at(Math.floor((n + 0.5) * q), j);
        this.quad(corner(3, 0), corner(0, 0), corner(1, 0), corner(2, 0), color);
        this.quad(corner(2, down), corner(1, down), corner(0, down), corner(3, down), color);
        for (let j = 0; j < down; j++) {
          for (let i = 0; i < around; i++) this.quad(at(i, j + 1), at(i + 1, j + 1), at(i + 1, j), at(i, j), color);
        }
      });
    }

    // Flat disc or ring piece facing +Z, for painted-on details.
    disc(cx, cy, cz, rx, ry, color, sides, from, to) {
      const n = sides || 16, f = from || 0, t = to === undefined ? Math.PI * 2 : to;
      for (let i = 0; i < n; i++) {
        const a = f + (t - f) * i / n, b = f + (t - f) * (i + 1) / n;
        this.tri([cx, cy, cz], [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry, cz], [cx + Math.cos(b) * rx, cy + Math.sin(b) * ry, cz], color);
      }
      return this;
    }

    build() {
      const d = new Float32Array(this.data), shapes = this.shapes, total = d.length / FLOATS;
      // Vertices at the same place, in the same bone and shape, share one group.
      let slots = 1024;
      while (slots < total * 2) slots *= 2;
      const table = new Int32Array(slots).fill(-1), group = new Int32Array(total);
      const spot = new Int32Array(total * 4), sum = new Float64Array(total * 3);
      let groups = 0;
      for (let v = 0; v < total; v++) {
        const i = v * FLOATS;
        const x = Math.round(d[i] * 500), y = Math.round(d[i + 1] * 500), z = Math.round(d[i + 2] * 500), s = shapes[v] * 16 + d[i + 13];
        // Mixed one after the other, so opposite corners do not land on the same number.
        let h = Math.imul(x ^ 17, 0x5bd1e995); h ^= h >>> 13;
        h = Math.imul(h ^ y, 0x5bd1e995); h ^= h >>> 13;
        h = Math.imul(h ^ z, 0x5bd1e995); h ^= h >>> 13;
        h = Math.imul(h ^ s, 0x5bd1e995); h ^= h >>> 15;
        let at = h & (slots - 1), g = table[at];
        while (g >= 0 && (spot[g * 4] !== x || spot[g * 4 + 1] !== y || spot[g * 4 + 2] !== z || spot[g * 4 + 3] !== s)) {
          at = (at + 1) & (slots - 1);
          g = table[at];
        }
        if (g < 0) { g = table[at] = groups++; spot[g * 4] = x; spot[g * 4 + 1] = y; spot[g * 4 + 2] = z; spot[g * 4 + 3] = s; }
        group[v] = g;
        // Weighted by the corner angle, so the way a face is cut into triangles
        // does not pull the average to one side.
        const t = i - (v % 3) * FLOATS, p = t + ((v + 1) % 3) * FLOATS, q = t + ((v + 2) % 3) * FLOATS;
        const ax = d[p] - d[i], ay = d[p + 1] - d[i + 1], az = d[p + 2] - d[i + 2], bx = d[q] - d[i], by = d[q + 1] - d[i + 1], bz = d[q + 2] - d[i + 2];
        const size = Math.sqrt((ax * ax + ay * ay + az * az) * (bx * bx + by * by + bz * bz)) || 1;
        const w = Math.acos(Math.max(-1, Math.min(1, (ax * bx + ay * by + az * bz) / size)));
        sum[g * 3] += d[i + 3] * w; sum[g * 3 + 1] += d[i + 4] * w; sum[g * 3 + 2] += d[i + 5] * w;
      }
      for (let v = 0; v < total; v++) {
        const i = v * FLOATS, g = group[v] * 3, x = sum[g], y = sum[g + 1], z = sum[g + 2], l = Math.sqrt(x * x + y * y + z * z);
        if (l > 0.01) { d[i + 10] = x / l; d[i + 11] = y / l; d[i + 12] = z / l; }
        else { d[i + 10] = d[i + 3]; d[i + 11] = d[i + 4]; d[i + 12] = d[i + 5]; }
        if (shapes[v]) { d[i + 3] = d[i + 10]; d[i + 4] = d[i + 11]; d[i + 5] = d[i + 12]; }
      }
      return d;
    }
  }

  // Merges equal vertices and packs them:
  //   position 3 floats, normal 3 shorts + 1 spare, colour and glow 4 bytes,
  //   outline normal 3 bytes + 1 spare, bone and outline 2 bytes + 2 spare
  // Also finds the ball around the mesh, for skipping what is out of view.
  function pack(d) {
    const total = d.length / FLOATS, bytes = new ArrayBuffer(total * STRIDE), index = new Uint32Array(total);
    const f = new Float32Array(bytes), n = new Int16Array(bytes), i8 = new Int8Array(bytes), u8 = new Uint8Array(bytes), w = new Uint32Array(bytes);
    let slots = 1024;
    while (slots < total * 2) slots *= 2;
    const table = new Int32Array(slots).fill(-1);
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    const unit = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));
    let count = 0, bones = 0;
    for (let v = 0; v < total; v++) {
      const s = v * FLOATS, b = count * STRIDE, k = count * 8;
      for (let c = 0; c < 3; c++) {
        f[k + c] = d[s + c];
        n[b / 2 + 6 + c] = Math.round(d[s + 3 + c] * 32767);
        u8[b + 20 + c] = unit(d[s + 6 + c]);
        i8[b + 24 + c] = Math.round(d[s + 10 + c] * 127);
        lo[c] = Math.min(lo[c], d[s + c]); hi[c] = Math.max(hi[c], d[s + c]);
      }
      n[b / 2 + 9] = 0; i8[b + 27] = 0; u8[b + 30] = u8[b + 31] = 0;
      u8[b + 23] = unit(d[s + 9]);
      u8[b + 28] = d[s + 13];
      u8[b + 29] = unit(d[s + 14]);
      bones = Math.max(bones, d[s + 13]);
      let h = 0;
      for (let c = 0; c < 8; c++) { h = Math.imul(h ^ w[k + c], 0x5bd1e995); h ^= h >>> 15; }
      let at = h & (slots - 1);
      for (;; at = (at + 1) & (slots - 1)) {
        const o = table[at];
        if (o < 0) { table[at] = count; index[v] = count++; break; }
        const j = o * 8;
        if (w[j] === w[k] && w[j + 1] === w[k + 1] && w[j + 2] === w[k + 2] && w[j + 3] === w[k + 3] &&
          w[j + 4] === w[k + 4] && w[j + 5] === w[k + 5] && w[j + 6] === w[k + 6] && w[j + 7] === w[k + 7]) { index[v] = o; break; }
      }
    }
    const mid = lo.map((v, i) => (v + hi[i]) / 2);
    return {
      vertices: bytes.slice(0, count * STRIDE), index: count < 65536 ? new Uint16Array(index) : index, wide: count >= 65536,
      count: total, size: count, mid: mid, radius: total ? Math.hypot(hi[0] - mid[0], hi[1] - mid[1], hi[2] - mid[2]) : 0, still: bones === 0
    };
  }

  // ----------------------------------------------------------------- 3. Shaders

  // Shared by everything solid and the sky: the sky colour in a direction, so far
  // things melt into what is really behind them, and the final colour touch.
  const SKY_COLOR = `
    uniform vec3 u_top;
    uniform vec3 u_low;
    uniform vec3 u_below;
    vec3 skyAt(float up) {
      vec3 c = mix(u_low, u_top, smoothstep(0.0, 0.5, up));
      return mix(c, u_below, smoothstep(0.0, -0.75, up));
    }`;
  const FINISH = `
    uniform vec3 u_frame; // 1 / width, 1 / height, strength
    vec3 finish(vec3 c) {
      c = clamp(c, 0.0, 1.0);
      c = mix(c, c * c * (3.0 - 2.0 * c), 0.15 * u_frame.z);
      vec2 q = gl_FragCoord.xy * u_frame.xy - 0.5;
      return c * (1.0 - dot(q, q) * 0.26 * u_frame.z);
    }`;

  const VERTEX_HEAD = `
    attribute vec3 a_pos;
    attribute vec3 a_normal;
    attribute vec4 a_color;
    attribute vec3 a_smooth;
    attribute vec2 a_bone;
    uniform mat4 u_bones[${MAX_BONES}];
    mat4 boneMatrix() { return u_bones[int(a_bone.x + 0.5)]; }
  `;

  const SHADERS = {
    shadow: [VERTEX_HEAD + `
      uniform mat4 u_light;
      varying float v_depth;
      void main() {
        gl_Position = u_light * boneMatrix() * vec4(a_pos, 1.0);
        v_depth = gl_Position.z * 0.5 + 0.5;
      }`, `
      precision highp float;
      varying float v_depth;
      void main() {
        vec4 e = fract(v_depth * vec4(1.0, 255.0, 65025.0, 16581375.0));
        gl_FragColor = e - e.yzww * vec4(1.0 / 255.0, 1.0 / 255.0, 1.0 / 255.0, 0.0);
      }`],

    lit: [VERTEX_HEAD + `
      uniform mat4 u_view;
      uniform mat4 u_proj;
      uniform mat4 u_light;
      uniform vec3 u_eye;
      varying vec3 v_normal;
      varying vec4 v_color;
      varying vec3 v_shadow;
      varying vec3 v_toEye;
      varying vec3 v_local;
      varying vec4 v_air;     // sky colour behind this point, and how much of it shows
      uniform float u_deep;   // height where the mist below begins
      ${SKY_COLOR}
      void main() {
        mat4 m = boneMatrix();
        vec4 world = m * vec4(a_pos, 1.0);
        v_toEye = u_eye - world.xyz;
        vec3 n = normalize(mat3(m[0].xyz, m[1].xyz, m[2].xyz) * a_normal);
        vec4 view = u_view * world;
        // Shift along the normal to keep surfaces from shadowing themselves.
        vec4 l = u_light * vec4(world.xyz + n * 0.06, 1.0);
        v_shadow = l.xyz * 0.5 + 0.5;
        v_normal = n;
        v_color = a_color;
        v_local = a_pos;
        // Far things fade into the sky behind them, deep ones into the mist.
        v_air = vec4(skyAt(-normalize(v_toEye).y), max(smoothstep(42.0, 130.0, -view.z) * 0.85, smoothstep(0.0, 15.0, u_deep - world.y) * 0.5));
        gl_Position = u_proj * view;
      }`, `
      precision highp float;
      uniform vec3 u_sunDir;
      uniform vec3 u_sun;
      uniform vec3 u_shade;
      uniform vec4 u_tint;
      uniform vec2 u_surface; // grain, shine
      uniform vec3 u_low;
      uniform vec3 u_below;
      uniform sampler2D u_shadowMap;
      uniform sampler2D u_noise;
      uniform float u_texel;
      varying vec3 v_normal;
      varying vec4 v_color;
      varying vec3 v_shadow;
      varying vec3 v_toEye;
      varying vec3 v_local;
      varying vec4 v_air;
      ${FINISH}
      float lit(vec2 uv) {
        float d = dot(texture2D(u_shadowMap, uv), vec4(1.0, 1.0 / 255.0, 1.0 / 65025.0, 1.0 / 16581375.0));
        return step(v_shadow.z - 0.0013, d);
      }
      // Nine neighbours, the outer ones blended by position: a soft edge without steps.
      float sunlight() {
        vec2 at = v_shadow.xy / u_texel, b = floor(at), f = at - b, t = vec2(u_texel, 0.0);
        vec2 c = (b + 0.5) * u_texel, w = 1.0 - f;
        // Corners first. Most of the picture is fully lit or fully in shade and is done here.
        float a = lit(c - t.xy - t.yx), d = lit(c + t.xy - t.yx), e = lit(c - t.xy + t.yx), g = lit(c + t.xy + t.yx);
        float all = a + d + e + g;
        if (all < 0.5) return 0.0;
        if (all > 3.5) return 1.0;
        float low = a * w.x + lit(c - t.yx) + d * f.x;
        float mid = lit(c - t.xy) * w.x + lit(c) + lit(c + t.xy) * f.x;
        float top = e * w.x + lit(c + t.yx) + g * f.x;
        return (low * w.y + mid + top * f.y) * 0.25;
      }
      void main() {
        vec3 n = normalize(v_normal), eye = normalize(v_toEye);
        float facing = dot(n, u_sunDir);
        float sun = 1.0;
        vec2 edge = abs(v_shadow.xy - 0.5);
        // Sides turned away from the sun need no shadow lookup.
        if (facing > -0.02 && max(edge.x, edge.y) < 0.495) sun = sunlight();
        // Two anime-style bands with a soft step between them, plus a light edge.
        float band = smoothstep(-0.02, 0.30, facing) * sun;
        float high = smoothstep(0.45, 1.0, facing) * sun;
        // Shade is cool from above and picks up the colour of the depths from below.
        vec3 sky = u_shade * (0.86 + 0.20 * n.y);
        sky = mix(sky, u_shade * 0.62 + u_below * 0.46 + 0.05, clamp(0.45 - 0.55 * n.y, 0.0, 1.0) * 0.8);
        vec3 light = mix(sky, u_sun * (0.87 + 0.16 * high), band);
        // A touch of warmth where light turns into shade.
        light += vec3(0.16, 0.03, -0.02) * band * (1.0 - band) * (0.4 + u_surface.y);
        float rim = 1.0 - max(0.0, dot(n, eye));
        rim *= rim * rim;
        light += u_low * rim * (0.10 + 0.16 * band + 0.22 * u_surface.y * max(0.0, n.y + 0.3));
        vec3 base = v_color.rgb;
        if (u_surface.x > 0.0) {
          // Hand-painted look: large warm and cool patches with a fine grain on top.
          vec3 a = abs(n);
          vec2 uv = a.y > 0.6 ? v_local.xz : a.x > a.z ? v_local.zy : v_local.xy;
          vec2 mark = texture2D(u_noise, uv * 0.085).rb - 0.5;
          float k = u_surface.x * (1.0 - v_color.a);
          base *= 1.0 + k * (mark.x * vec3(0.24, 0.18, 0.08) + mark.y * 0.07);
        }
        base = mix(base, u_tint.rgb, u_tint.a);
        vec3 color = mix(base * light, base, v_color.a);
        if (u_surface.y > 0.0) {
          float gloss = max(0.0, dot(n, normalize(u_sunDir + eye)));
          gloss = smoothstep(0.90, 1.0, gloss);
          color += (base * 1.1 + 0.20) * u_sun * gloss * gloss * u_surface.y * 0.34 * sun * (1.0 - v_color.a);
        }
        color = mix(color, v_air.rgb, v_air.a);
        gl_FragColor = vec4(finish(color), 1.0);
      }`],

    outline: [VERTEX_HEAD + `
      uniform mat4 u_view;
      uniform mat4 u_proj;
      uniform float u_width;
      uniform float u_own;  // 1: line in a deep shade of the surface colour, 0: plain ink
      uniform float u_deep;
      uniform vec3 u_ink;
      uniform vec3 u_eye;
      varying vec3 v_line;
      ${SKY_COLOR}
      void main() {
        mat4 m = boneMatrix();
        vec4 world = m * vec4(a_pos, 1.0);
        vec4 view = u_view * world;
        vec3 n = mat3(u_view) * (mat3(m[0].xyz, m[1].xyz, m[2].xyz) * a_smooth);
        // Grows with distance so the line keeps its weight on a TV.
        view.xyz += normalize(n) * u_width * a_bone.y / 255.0 * clamp(-view.z, 4.0, 30.0);
        float air = max(smoothstep(24.0, 110.0, -view.z) * 0.92, smoothstep(0.0, 15.0, u_deep - world.y) * 0.6);
        v_line = mix(u_ink, a_color.rgb * a_color.rgb * 0.30 + u_ink * 0.55, u_own);
        v_line = mix(v_line, skyAt(normalize(world.xyz - u_eye).y), air * u_own);
        // Parts marked as outline-free are moved out of view.
        gl_Position = a_bone.y < 2.5 && u_width > 0.0 ? vec4(2.0, 2.0, 2.0, 1.0) : u_proj * view;
      }`, `
      precision mediump float;
      varying vec3 v_line;
      void main() { gl_FragColor = vec4(v_line, 1.0); }`],

    // Molten rock: dark crust drifting on a bright flow, all from the noise texture.
    lava: [VERTEX_HEAD + `
      uniform mat4 u_view;
      uniform mat4 u_proj;
      uniform vec3 u_eye;
      varying vec3 v_toEye;
      varying vec2 v_at;
      void main() {
        vec4 world = boneMatrix() * vec4(a_pos, 1.0);
        v_at = world.xz;
        v_toEye = u_eye - world.xyz;
        gl_Position = u_proj * u_view * world;
      }`, `
      precision highp float;
      uniform sampler2D u_noise;
      uniform float u_time;
      varying vec3 v_toEye;
      varying vec2 v_at;
      ${SKY_COLOR}
      ${FINISH}
      void main() {
        vec2 bend = texture2D(u_noise, v_at * 0.011 + vec2(u_time * 0.004, -u_time * 0.003)).ra - 0.5;
        vec2 at = v_at * 0.028 + bend * 0.42 + vec2(u_time * 0.006, u_time * 0.002);
        vec4 a = texture2D(u_noise, at);
        float heat = texture2D(u_noise, v_at * 0.017 - bend * 0.3 - u_time * 0.005).r;
        float pulse = 0.5 + 0.5 * sin(u_time * 0.9 + heat * 9.0);
        // g is the distance to the nearest crack.
        float crust = smoothstep(0.10, 0.34, a.g) * smoothstep(0.62, 0.40, heat);
        vec3 c = mix(vec3(0.80, 0.27, 0.10), vec3(0.93, 0.42, 0.14), smoothstep(0.35, 0.65, heat));
        c = mix(c, vec3(1.0, 0.72, 0.30), smoothstep(0.60, 0.82, heat) * (0.75 + 0.25 * pulse));
        c = mix(c, vec3(1.0, 0.66, 0.25), smoothstep(0.16, 0.0, a.g) * (0.35 + 0.30 * pulse));
        c = mix(c, vec3(0.47, 0.16, 0.13) * (0.85 + 0.35 * a.b), crust * 0.88);
        float far = length(v_toEye);
        c = mix(c, skyAt(-v_toEye.y / far), smoothstep(45.0, 140.0, far) * 0.8);
        gl_FragColor = vec4(finish(c), 1.0);
      }`],

    // The third number of a_extra picks the kind of edge:
    //   0 crisp, 1 soft light, 2 round spark with a halo
    glow: [`
      attribute vec3 a_pos;
      attribute vec4 a_color;
      attribute vec3 a_smooth;
      uniform mat4 u_view;
      uniform mat4 u_proj;
      varying vec4 v_color;
      varying vec3 v_disc;
      void main() {
        v_color = a_color;
        v_disc = a_smooth;
        gl_Position = u_proj * u_view * vec4(a_pos, 1.0);
      }`, `
      precision mediump float;
      varying vec4 v_color;
      varying vec3 v_disc;
      void main() {
        float far = length(v_disc.xy), body, cover;
        if (v_disc.z < 0.5) {
          body = cover = 1.0 - smoothstep(0.78, 1.0, far);
        } else if (v_disc.z < 1.5) {
          float k = max(0.0, 1.0 - far);
          body = k * k * (3.0 - 2.0 * k);
          cover = body * 0.45;
        } else {
          float k = max(0.0, 1.0 - far), core = 1.0 - smoothstep(0.62, 1.0, far * 2.0);
          body = core + k * k * 0.5 * (1.0 - core);
          cover = core + k * k * 0.2 * (1.0 - core);
        }
        gl_FragColor = vec4(v_color.rgb * v_color.a * body, v_color.a * cover);
      }`],

    sky: [`
      attribute vec2 a_pos;
      uniform vec4 u_lens; // forward.y, up.y, tan(fov/2), aspect
      uniform vec3 u_forward;
      uniform vec3 u_right;
      uniform vec3 u_upward;
      varying vec3 v_ray;
      varying float v_up;
      void main() {
        v_up = u_lens.x + a_pos.y * u_lens.z * u_lens.y;
        v_ray = u_forward + u_right * a_pos.x * u_lens.z * u_lens.w + u_upward * a_pos.y * u_lens.z;
        gl_Position = vec4(a_pos, 0.9999, 1.0);
      }`, `
      precision highp float;
      uniform float u_stars;
      uniform vec3 u_eye;
      uniform vec4 u_cloud;  // colour, amount
      uniform float u_time;
      uniform sampler2D u_noise;
      varying vec3 v_ray;
      varying float v_up;
      ${SKY_COLOR}
      ${FINISH}
      float chance(vec3 p) { return fract(sin(dot(p, vec3(12.99, 78.23, 37.72))) * 43758.55); }
      void main() {
        vec3 ray = normalize(v_ray), c = skyAt(ray.y);
        if (u_stars > 0.0) {
          vec3 p = ray * 46.0, cell = floor(p), at = fract(p) - 0.5;
          float pick = chance(cell), size = 0.05 + 0.13 * fract(pick * 91.7);
          float blink = 0.75 + 0.25 * sin(u_time * (0.6 + pick * 2.0) + pick * 60.0);
          c += u_stars * blink * step(0.86, pick) * (1.0 - smoothstep(size * 0.3, size, length(at))) * vec3(0.95, 0.95, 1.0);
        }
        // Drifting cloud layers far below and above. They slide past as the camera moves.
        float slope = max(abs(ray.y), 0.05), low = step(ray.y, 0.0);
        vec2 at = (u_eye.xz + ray.xz / slope * mix(70.0, 46.0, low)) * 0.0052;
        float puff = texture2D(u_noise, at + vec2(u_time * 0.0016, 0.0)).a * 0.62
          + texture2D(u_noise, at * 2.6 - vec2(0.0, u_time * 0.0022)).a * 0.38;
        float veil = smoothstep(0.42, 0.78, puff) * smoothstep(0.06, 0.34, abs(ray.y)) * u_cloud.a;
        vec3 shade = mix(c, u_cloud.rgb, 0.55);
        c = mix(c, mix(shade, u_cloud.rgb, smoothstep(0.55, 0.85, puff)), veil);
        c = finish(c);
        // A little grain hides the colour steps of long gradients on a TV.
        c += (fract(sin(dot(gl_FragCoord.xy, vec2(12.99, 78.23))) * 43758.55) - 0.5) / 255.0;
        gl_FragColor = vec4(c, 1.0);
      }`]
  };

  // name, size, type, normalized, offset in bytes. Types: 5126 float, 5122 short, 5121 and 5120 bytes.
  const ATTRIBUTES = [
    ['a_pos', 3, 5126, false, 0], ['a_normal', 3, 5122, true, 12], ['a_color', 4, 5121, true, 20],
    ['a_smooth', 3, 5120, true, 24], ['a_bone', 2, 5121, false, 28]
  ];

  // ------------------------------------------------------------------- 4. Noise

  // Repeating 128 x 128 texture. Red and alpha: soft clouds. Green: distance to the
  // nearest crack between random cells. Blue: fine grain.
  function noisePixels(size) {
    let seed = 77;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const field = (first, octaves, keep) => {
      const out = new Float32Array(size * size);
      let gain = 1, all = 0;
      for (let o = 0, n = first; o < octaves; o++, n *= 2, gain *= keep) {
        const g = new Float32Array(n * n).map(rnd);
        all += gain;
        for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
          const u = x / size * n, v = y / size * n, i = Math.floor(u), j = Math.floor(v), i1 = (i + 1) % n, j1 = (j + 1) % n;
          const a = u - i, b = v - j, p = a * a * (3 - 2 * a), q = b * b * (3 - 2 * b);
          out[y * size + x] += gain * ((g[j * n + i] * (1 - p) + g[j * n + i1] * p) * (1 - q) + (g[j1 * n + i] * (1 - p) + g[j1 * n + i1] * p) * q);
        }
      }
      // Stretched to the full range, so every use can count on it.
      let lo = Infinity, hi = -Infinity;
      out.forEach((v) => { lo = Math.min(lo, v); hi = Math.max(hi, v); });
      return out.map((v) => (v - lo) / (hi - lo));
    };
    const wash = field(4, 4, 0.5), cloud = field(3, 5, 0.52), grain = field(64, 1, 1), cells = 5, spots = [];
    for (let i = 0; i < cells * cells; i++) spots.push([(i % cells + 0.15 + rnd() * 0.7) / cells, (Math.floor(i / cells) + 0.15 + rnd() * 0.7) / cells]);
    const px = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      let near = 9, next = 9;
      spots.forEach((s) => {
        let dx = Math.abs(s[0] - x / size), dy = Math.abs(s[1] - y / size);
        dx = Math.min(dx, 1 - dx); dy = Math.min(dy, 1 - dy);
        const l = Math.sqrt(dx * dx + dy * dy);
        if (l < near) { next = near; near = l; } else if (l < next) next = l;
      });
      const i = y * size + x;
      px[i * 4] = wash[i] * 255;
      px[i * 4 + 1] = Math.min(1, (next - near) * cells * 1.1) * 255;
      px[i * 4 + 2] = grain[i] * 255;
      px[i * 4 + 3] = cloud[i] * 255;
    }
    return px;
  }

  // ---------------------------------------------------------------- 5. Renderer

  const PLAIN = [0, 0, 0, 0];

  class Renderer {
    // small: { size, only } makes a portrait-only renderer with a fixed canvas, just the
    // named shaders and no shadow map to speak of.
    constructor(canvas, small) {
      this.canvas = canvas;
      this.small = small || null;
      if (small) canvas.width = canvas.height = small.size;
      const options = { antialias: true, alpha: false, powerPreference: 'high-performance' };
      this.gl = canvas.getContext('webgl', options) || canvas.getContext('experimental-webgl', options);
      if (!this.gl) throw new Error('WebGL is not available');

      this.meshes = new Set();
      this.queue = [];
      this.scale = this.finest;
      this.slow = 0;
      this.fast = 0;
      this.drawCalls = 0;
      this.lost = false;
      this.glowData = new Float32Array(GLOW_FLOATS * GLOW_MAX);
      this.glowCount = 0;

      this.sunDir = [0.36, 0.86, 0.36];
      const l = Math.sqrt(this.sunDir.reduce((s, v) => s + v * v, 0));
      this.sunDir = this.sunDir.map((v) => v / l);

      // TVs and consoles can drop the graphics context. Rebuild and carry on.
      canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true; });
      canvas.addEventListener('webglcontextrestored', () => { this.setUp(); this.lost = false; });
      this.setUp();
    }

    // Plain 1x displays get some extra resolution for cleaner edges.
    get finest() { return Math.min(2, Math.max(1.25, window.devicePixelRatio || 1)); }

    setUp() {
      const gl = this.gl;
      this.programs = {};
      Object.keys(SHADERS).filter((name) => !this.small || this.small.only.indexOf(name) >= 0).forEach((name) => { this.programs[name] = this.compile(name, SHADERS[name]); });
      this.glowBuffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.glowBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, this.glowData.byteLength, gl.DYNAMIC_DRAW);
      this.skyBuffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.skyBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);

      // Vertex array objects save most of the calls per mesh. Large index numbers
      // are only needed by the biggest stages.
      this.vao = gl.getExtension('OES_vertex_array_object');
      this.wideIndex = gl.getExtension('OES_element_index_uint');
      this.drawVao = null;

      this.noise = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, this.noise);
      this.noiseData = this.noiseData || noisePixels(128);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 128, 128, 0, gl.RGBA, gl.UNSIGNED_BYTE, this.noiseData);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_NEAREST);

      this.shadowSize = Math.min(this.small ? 16 : 1024, gl.getParameter(gl.MAX_RENDERBUFFER_SIZE));
      this.shadowMap = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, this.shadowMap);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, this.shadowSize, this.shadowSize, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST],
        [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]
        .forEach((p) => gl.texParameteri(gl.TEXTURE_2D, p[0], p[1]));
      const depth = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, this.shadowSize, this.shadowSize);
      this.shadowTarget = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowTarget);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.shadowMap, 0);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);

      this.meshes.forEach((mesh) => this.upload(mesh));
    }

    compile(name, source) {
      const gl = this.gl;
      const program = gl.createProgram();
      [gl.VERTEX_SHADER, gl.FRAGMENT_SHADER].forEach((type, i) => {
        const shader = gl.createShader(type);
        gl.shaderSource(shader, source[i]);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) {
          throw new Error('Shader ' + name + ': ' + gl.getShaderInfoLog(shader));
        }
        gl.attachShader(program, shader);
      });
      ATTRIBUTES.forEach((a, i) => gl.bindAttribLocation(program, i, a[0]));
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) {
        throw new Error('Program ' + name + ': ' + gl.getProgramInfoLog(program));
      }
      const uniforms = {};
      const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) || 0;
      for (let i = 0; i < count; i++) {
        const info = gl.getActiveUniform(program, i);
        uniforms[info.name.replace('[0]', '')] = gl.getUniformLocation(program, info.name);
      }
      return { program: program, u: uniforms, name: name };
    }

    // Takes the array made by MeshBuilder.build().
    mesh(data) {
      const mesh = pack(data);
      this.meshes.add(mesh);
      this.upload(mesh);
      return mesh;
    }

    upload(mesh) {
      const gl = this.gl;
      this.bindVao(null);
      mesh.buffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, mesh.buffer);
      gl.bufferData(gl.ARRAY_BUFFER, mesh.vertices, gl.STATIC_DRAW);
      mesh.parts = [];
      const list = mesh.index;
      if (!mesh.wide || this.wideIndex) mesh.parts.push(this.part(mesh, list, 0));
      else {
        // No large index numbers here: cut the mesh into runs that small ones can reach.
        const own = new Uint8Array(mesh.vertices);
        for (let from = 0; from < list.length; from += 65535) {
          const n = Math.min(65535, list.length - from), bytes = new Uint8Array(n * STRIDE), index = new Uint16Array(n);
          for (let i = 0; i < n; i++) { index[i] = i; bytes.set(own.subarray(list[from + i] * STRIDE, (list[from + i] + 1) * STRIDE), i * STRIDE); }
          const buffer = gl.createBuffer();
          gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
          gl.bufferData(gl.ARRAY_BUFFER, bytes, gl.STATIC_DRAW);
          mesh.parts.push(this.part({ buffer: buffer }, index, 1));
        }
      }
    }

    // One draw call: vertex buffer, index buffer and, where possible, their array object.
    part(mesh, list, own) {
      const gl = this.gl, part = { buffer: mesh.buffer, own: own, index: gl.createBuffer(), count: list.length, type: list instanceof Uint32Array ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT, vao: null };
      if (this.vao) {
        part.vao = this.vao.createVertexArrayOES();
        this.bindVao(part.vao);
        for (let i = 0; i < ATTRIBUTES.length; i++) gl.enableVertexAttribArray(i);
      }
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, part.index);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, list, gl.STATIC_DRAW);
      if (this.vao) { this.pointers(part); this.bindVao(null); }
      return part;
    }

    pointers(part) {
      const gl = this.gl;
      gl.bindBuffer(gl.ARRAY_BUFFER, part.buffer);
      for (let i = 0; i < ATTRIBUTES.length; i++) { const a = ATTRIBUTES[i]; gl.vertexAttribPointer(i, a[1], a[2], a[3], STRIDE, a[4]); }
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, part.index);
    }

    bindVao(vao) {
      if (this.vao && this.drawVao !== vao) { this.vao.bindVertexArrayOES(vao); this.drawVao = vao; }
    }

    freeMesh(mesh) {
      const gl = this.gl;
      this.bindVao(null);
      mesh.parts.forEach((p) => {
        if (p.vao) this.vao.deleteVertexArrayOES(p.vao);
        gl.deleteBuffer(p.index);
        if (p.own) gl.deleteBuffer(p.buffer);
      });
      gl.deleteBuffer(mesh.buffer);
      this.meshes.delete(mesh);
    }

    resize() {
      if (this.small) return;
      const c = this.canvas;
      const w = Math.max(1, Math.round(c.clientWidth * this.scale));
      const h = Math.max(1, Math.round(c.clientHeight * this.scale));
      if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    }

    // Lowers the resolution when frames run long, and raises it again when there is room.
    adapt(frameMs) {
      if (frameMs > 100) return; // tab switch or stall, not a slow GPU
      this.slow = frameMs > 22 ? this.slow + 1 : Math.max(0, this.slow - 2);
      this.fast = frameMs < 17.5 ? this.fast + 1 : 0;
      const full = this.finest;
      if (this.slow > 40 && this.scale > 0.75) { this.scale = Math.max(0.75, this.scale * 0.85); this.slow = 0; }
      if (this.fast > 900 && this.scale < full) { this.scale = Math.min(full, this.scale * 1.15); this.fast = 0; }
    }

    // options: { outline: false, shadow: false, tint: [r, g, b, amount],
    //            through: [r, g, b] colour to show when hidden behind scenery,
    //            grain: 0-1 painted surface, shine: 0-1 gloss, lava: true }
    draw(mesh, bones, options) { this.queue.push({ mesh: mesh, bones: bones, o: options || {} }); }

    // --- unlit, see-through layer: tether glow, sparks, floor markers ---

    glowVertex(x, y, z, c, alpha, u, v, kind) {
      if (this.glowCount >= GLOW_MAX) return;
      const d = this.glowData, i = this.glowCount * GLOW_FLOATS;
      d[i] = x; d[i + 1] = y; d[i + 2] = z;
      d[i + 3] = c[0]; d[i + 4] = c[1]; d[i + 5] = c[2]; d[i + 6] = alpha;
      d[i + 7] = u || 0; d[i + 8] = v || 0; d[i + 9] = kind || 0;
      this.glowCount++;
    }

    glowQuad(a, b, c, d, color, alpha) {
      if (this.glowCount + 6 > GLOW_MAX) return;
      [a, b, c, a, c, d].forEach((p) => this.glowVertex(p[0], p[1], p[2], color, alpha));
    }

    // Round dot that faces the camera. Small ones get a halo, large or soft ones are light only.
    spark(x, y, z, size, color, alpha, soft) {
      if (this.glowCount + 6 > GLOW_MAX) return;
      const r = this.right, u = this.up, large = soft || size > 2, s = size / 2 * (large ? 1.25 : 2), kind = large ? 1 : 2;
      const put = (a, b) => this.glowVertex(x + (r[0] * a + u[0] * b) * s, y + (r[1] * a + u[1] * b) * s, z + (r[2] * a + u[2] * b) * s, color, alpha, a, b, kind);
      put(-1, -1); put(1, -1); put(1, 1); put(-1, -1); put(1, 1); put(-1, 1);
    }

    // Flat ring on the floor. part (0-1) draws only a slice, for progress rings.
    floorRing(x, y, z, inner, outer, color, alpha, part) {
      const n = outer > 2.5 ? 64 : outer > 0.3 ? 36 : 16, turn = Math.PI * 2 * (part === undefined ? 1 : part);
      if (this.glowCount + n * 6 > GLOW_MAX) return;
      const from = inner > 0 ? -1 : 0; // a ring fades at both edges, a disc only at its rim
      let s0 = 0, c0 = 1;
      for (let i = 0; i < n; i++) {
        const b = ((i + 1) / n) * turn, s1 = Math.sin(b), c1 = Math.cos(b);
        this.glowVertex(x + s0 * inner, y, z + c0 * inner, color, alpha, from);
        this.glowVertex(x + s0 * outer, y, z + c0 * outer, color, alpha, 1);
        this.glowVertex(x + s1 * outer, y, z + c1 * outer, color, alpha, 1);
        this.glowVertex(x + s0 * inner, y, z + c0 * inner, color, alpha, from);
        this.glowVertex(x + s1 * outer, y, z + c1 * outer, color, alpha, 1);
        this.glowVertex(x + s1 * inner, y, z + c1 * inner, color, alpha, from);
        s0 = s1; c0 = c1;
      }
    }

    // Ribbon through points, turned towards the camera. soft: a band of light.
    ribbon(points, width, color, alpha, soft) {
      const e = this.eye, kind = soft ? 1 : 0;
      let last = null;
      for (let i = 0; i < points.length; i++) {
        const p = points[i], q = points[Math.min(i + 1, points.length - 1)], o = points[Math.max(i - 1, 0)];
        const tx = q.x - o.x, ty = q.y - o.y, tz = q.z - o.z;
        const vx = e[0] - p.x, vy = e[1] - p.y, vz = e[2] - p.z;
        let sx = ty * vz - tz * vy, sy = tz * vx - tx * vz, sz = tx * vy - ty * vx;
        const l = Math.sqrt(sx * sx + sy * sy + sz * sz) || 1;
        sx *= width / 2 / l; sy *= width / 2 / l; sz *= width / 2 / l;
        const now = [p.x + sx, p.y + sy, p.z + sz, p.x - sx, p.y - sy, p.z - sz];
        if (last && this.glowCount + 6 <= GLOW_MAX) {
          this.glowVertex(last[0], last[1], last[2], color, alpha, 1, 0, kind);
          this.glowVertex(last[3], last[4], last[5], color, alpha, -1, 0, kind);
          this.glowVertex(now[3], now[4], now[5], color, alpha, -1, 0, kind);
          this.glowVertex(last[0], last[1], last[2], color, alpha, 1, 0, kind);
          this.glowVertex(now[3], now[4], now[5], color, alpha, -1, 0, kind);
          this.glowVertex(now[0], now[1], now[2], color, alpha, 1, 0, kind);
        }
        last = now;
      }
    }

    // Call before queueing glow shapes. camera: { eye, forward, fov }
    begin(camera) {
      this.resize();
      const f = camera.forward;
      this.eye = camera.eye;
      this.view = Mat4.look(camera.eye, f);
      this.right = [this.view[0], this.view[4], this.view[8]];
      this.up = [this.view[1], this.view[5], this.view[9]];
      this.aspect = this.canvas.width / this.canvas.height;
      this.fov = camera.fov;
      this.forward = f;
      this.proj = Mat4.perspective(camera.fov, this.aspect, 0.3, 260);
      this.viewProj = Mat4.multiply(this.proj, this.view);
      this.queue.length = 0;
      this.glowCount = 0;
    }

    // World position to 0-1 screen coordinates, or null when behind the camera.
    project(x, y, z) {
      const m = this.viewProj;
      const w = m[3] * x + m[7] * y + m[11] * z + m[15];
      if (w <= 0.1) return null;
      return [
        ((m[0] * x + m[4] * y + m[8] * z + m[12]) / w + 1) / 2,
        (1 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / w) / 2
      ];
    }

    use(program) { this.gl.useProgram(program.program); this.current = program; return program.u; }

    drawQueued(item) {
      const gl = this.gl, parts = item.mesh.parts;
      gl.uniformMatrix4fv(this.current.u.u_bones, false, item.bones);
      for (let i = 0; i < parts.length; i++) {
        const p = parts[i];
        if (p.vao) this.bindVao(p.vao); else this.pointers(p);
        gl.drawElements(gl.TRIANGLES, p.count, p.type, 0);
        this.drawCalls++;
      }
    }

    // The ball around a mesh as placed in the world. Animated ones have none.
    ball(q) {
      const m = q.bones, c = q.mesh.mid;
      q.x = m[0] * c[0] + m[4] * c[1] + m[8] * c[2] + m[12];
      q.y = m[1] * c[0] + m[5] * c[1] + m[9] * c[2] + m[13];
      q.z = m[2] * c[0] + m[6] * c[1] + m[10] * c[2] + m[14];
      const size = Math.max(m[0] * m[0] + m[1] * m[1] + m[2] * m[2], m[4] * m[4] + m[5] * m[5] + m[6] * m[6], m[8] * m[8] + m[9] * m[9] + m[10] * m[10]);
      q.r = q.mesh.still ? q.mesh.radius * Math.sqrt(size) + 0.3 : Infinity;
      const e = this.eye, f = this.forward;
      q.depth = (q.x - e[0]) * f[0] + (q.y - e[1]) * f[1] + (q.z - e[2]) * f[2];
    }

    inView(q) {
      if (q.r === Infinity) return true;
      if (q.depth < -q.r) return false;
      const e = this.eye, r = this.right, u = this.up, x = q.x - e[0], y = q.y - e[1], z = q.z - e[2];
      const ty = Math.tan(this.fov / 2), tx = ty * this.aspect;
      return Math.abs(x * r[0] + y * r[1] + z * r[2]) <= q.depth * tx + q.r * Math.sqrt(1 + tx * tx) &&
        Math.abs(x * u[0] + y * u[1] + z * u[2]) <= q.depth * ty + q.r * Math.sqrt(1 + ty * ty);
    }

    inLight(q, light, half) {
      if (q.r === Infinity) return true;
      return Math.abs(light[0] * q.x + light[4] * q.y + light[8] * q.z + light[12]) <= 1 + q.r / half &&
        Math.abs(light[1] * q.x + light[5] * q.y + light[9] * q.z + light[13]) <= 1 + q.r / half;
    }

    textures(u) {
      const gl = this.gl;
      if (u.u_shadowMap) { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.shadowMap); gl.uniform1i(u.u_shadowMap, 0); }
      if (u.u_noise) { gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.noise); gl.uniform1i(u.u_noise, 1); gl.activeTexture(gl.TEXTURE0); }
    }

    // Camera, sky colours and picture size, the same for every program that asks.
    common(u, view, proj, eye, sky, frame, deep) {
      const gl = this.gl;
      if (u.u_view) gl.uniformMatrix4fv(u.u_view, false, view);
      if (u.u_proj) gl.uniformMatrix4fv(u.u_proj, false, proj);
      if (u.u_eye) gl.uniform3fv(u.u_eye, eye);
      if (u.u_top) gl.uniform3fv(u.u_top, sky[0]);
      if (u.u_low) gl.uniform3fv(u.u_low, sky[1]);
      if (u.u_below) gl.uniform3fv(u.u_below, sky[2]);
      if (u.u_frame) gl.uniform3fv(u.u_frame, frame);
      if (u.u_deep) gl.uniform1f(u.u_deep, deep);
      if (u.u_time) gl.uniform1f(u.u_time, this.time);
      this.textures(u);
    }

    // Small picture of a few models, for portraits. It is drawn into a corner of the
    // canvas and copied to "target" (a 2D canvas) at once, so call it before the frame
    // is drawn: the frame then paints over the corner.
    // items: [{ mesh, bones, outline }]. camera: { eye, forward, fov }. back: [r, g, b]
    shot(target, items, camera, back) {
      if (this.lost) return false;
      this.resize();
      const gl = this.gl, c = this.canvas, w = Math.min(target.width, c.width), h = Math.min(target.height, c.height);
      if (w < 8 || h < 8) return false;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, w, h);
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(0, 0, w, h);
      gl.clearColor(back[0], back[1], back[2], 1);
      gl.depthMask(true);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      this.slots();
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LESS);
      gl.enable(gl.CULL_FACE);
      gl.cullFace(gl.BACK);
      gl.disable(gl.BLEND);
      const view = Mat4.look(camera.eye, camera.forward), proj = Mat4.perspective(camera.fov, w / h, 0.1, 30);
      // A light matrix that puts everything outside the shadow map: no shadows here.
      const none = new Float32Array(16);
      none[12] = 9; none[15] = 1;
      const sky = [[0.92, 0.94, 1], [0.92, 0.94, 1], [0.92, 0.90, 0.92]], frame = [0, 0, 0];
      let u = this.use(this.programs.lit);
      this.common(u, view, proj, camera.eye, sky, frame, -99);
      gl.uniformMatrix4fv(u.u_light, false, none);
      gl.uniform3fv(u.u_sunDir, [0.42, 0.62, 0.66]);
      gl.uniform3fv(u.u_sun, [1.04, 1.01, 0.96]);
      gl.uniform3fv(u.u_shade, [0.74, 0.72, 0.90]);
      gl.uniform1f(u.u_texel, 1 / this.shadowSize);
      gl.uniform4fv(u.u_tint, PLAIN);
      gl.uniform2f(u.u_surface, 0, 1);
      items.forEach((q) => this.drawQueued(q));
      gl.cullFace(gl.FRONT);
      u = this.use(this.programs.outline);
      this.common(u, view, proj, camera.eye, sky, frame, -99);
      gl.uniform3fv(u.u_ink, [0.10, 0.11, 0.22]);
      gl.uniform1f(u.u_own, 1);
      gl.uniform1f(u.u_width, 0.0030);
      items.forEach((q) => { if (q.outline !== false) this.drawQueued(q); });
      gl.cullFace(gl.BACK);
      gl.disable(gl.SCISSOR_TEST);
      const ctx = target.getContext('2d');
      ctx.drawImage(c, 0, c.height - h, w, h, 0, 0, target.width, target.height);
      return true;
    }

    // Without array objects the five slots are switched on by hand.
    slots() {
      this.bindVao(null);
      for (let i = 0; i < ATTRIBUTES.length; i++) this.gl.enableVertexAttribArray(i);
    }

    // focus: centre of the shadowed area. theme: colours from the stage.
    end(focus, theme, shadowHalf) {
      if (this.lost) return;
      const gl = this.gl, half = shadowHalf || 24;
      this.drawCalls = 0;
      this.time = performance.now() / 1000 % 3600;
      this.slots();
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LESS);
      gl.enable(gl.CULL_FACE);
      gl.disable(gl.BLEND);
      gl.depthMask(true);

      // Sun view. Snapped to whole shadow pixels so edges do not crawl.
      const d = this.sunDir, back = 50;
      const sunForward = [-d[0], -d[1], -d[2]];
      const sunView = Mat4.look([focus[0] + d[0] * back, focus[1] + d[1] * back, focus[2] + d[2] * back], sunForward);
      const pixel = 2 * half / this.shadowSize;
      sunView[12] = Math.round(sunView[12] / pixel) * pixel;
      sunView[13] = Math.round(sunView[13] / pixel) * pixel;
      const light = Mat4.multiply(Mat4.ortho(half, 1, 110), sunView);

      this.queue.forEach((q) => this.ball(q));
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowTarget);
      gl.viewport(0, 0, this.shadowSize, this.shadowSize);
      gl.clearColor(1, 1, 1, 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      let u = this.use(this.programs.shadow);
      gl.uniformMatrix4fv(u.u_light, false, light);
      this.queue.forEach((q) => { if (q.o.shadow !== false && this.inLight(q, light, half)) this.drawQueued(q); });

      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, this.canvas.width, this.canvas.height);
      gl.clear(gl.DEPTH_BUFFER_BIT);

      // Only what the camera can see, near things first: hidden pixels are never shaded.
      const seen = this.queue.filter((q) => this.inView(q));
      const solid = seen.filter((q) => !q.o.through && !q.o.lava).sort((a, b) => (a.depth - Math.min(a.r, 40)) - (b.depth - Math.min(b.r, 40)));
      const behind = seen.filter((q) => q.o.through), lava = seen.filter((q) => q.o.lava);
      const sky = [theme.skyTop, theme.skyLow, theme.skyBelow], frame = [1 / this.canvas.width, 1 / this.canvas.height, 1], deep = focus[1] - 5;
      const litPass = (items) => {
        u = this.use(this.programs.lit);
        items.forEach((q) => {
          gl.uniform4fv(u.u_tint, q.o.tint || PLAIN);
          gl.uniform2f(u.u_surface, q.o.grain || 0, q.o.shine === undefined ? 0.3 : q.o.shine);
          this.drawQueued(q);
        });
      };
      u = this.use(this.programs.lit);
      this.common(u, this.view, this.proj, this.eye, sky, frame, deep);
      gl.uniformMatrix4fv(u.u_light, false, light);
      gl.uniform3fv(u.u_sunDir, d);
      gl.uniform3fv(u.u_sun, theme.sun);
      gl.uniform3fv(u.u_shade, theme.shade);
      gl.uniform1f(u.u_texel, 1 / this.shadowSize);
      litPass(solid);

      if (lava.length) {
        u = this.use(this.programs.lava);
        this.common(u, this.view, this.proj, this.eye, sky, frame, deep);
        lava.forEach((q) => this.drawQueued(q));
      }

      // Students hidden behind scenery show as a flat shape in their own colour.
      if (behind.length) {
        gl.depthFunc(gl.GREATER);
        gl.depthMask(false);
        u = this.use(this.programs.outline);
        this.common(u, this.view, this.proj, this.eye, sky, frame, deep);
        gl.uniform1f(u.u_own, 0);
        gl.uniform1f(u.u_width, 0);
        behind.forEach((q) => { gl.uniform3fv(u.u_ink, q.o.through); this.drawQueued(q); });
        gl.depthFunc(gl.LESS);
        gl.depthMask(true);
        litPass(behind);
      }

      // Outlines: the back faces of a slightly inflated copy.
      gl.cullFace(gl.FRONT);
      u = this.use(this.programs.outline);
      this.common(u, this.view, this.proj, this.eye, sky, frame, deep);
      gl.uniform3fv(u.u_ink, [0.10, 0.11, 0.22]);
      gl.uniform1f(u.u_own, 1);
      seen.forEach((q) => {
        if (q.o.outline === false) return;
        gl.uniform1f(u.u_width, q.o.outline || 0.0020);
        this.drawQueued(q);
      });
      gl.cullFace(gl.BACK);

      this.bindVao(null);
      for (let i = 1; i < ATTRIBUTES.length; i++) gl.disableVertexAttribArray(i);
      gl.enableVertexAttribArray(0);
      gl.disable(gl.CULL_FACE);

      // Sky last, only where nothing else was drawn.
      gl.depthFunc(gl.LEQUAL);
      gl.depthMask(false);
      u = this.use(this.programs.sky);
      this.common(u, this.view, this.proj, this.eye, sky, frame, deep);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.skyBuffer);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      gl.uniform4f(u.u_lens, this.forward[1], this.up[1], Math.tan(this.fov / 2), this.aspect);
      gl.uniform3fv(u.u_forward, this.forward);
      gl.uniform3fv(u.u_right, this.right);
      gl.uniform3fv(u.u_upward, this.up);
      gl.uniform1f(u.u_stars, theme.stars || 0);
      gl.uniform4f(u.u_cloud, theme.cloud[0], theme.cloud[1], theme.cloud[2], theme.haze === undefined ? 0.6 : theme.haze);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      this.drawCalls++;

      if (this.glowCount) {
        const colorAt = 2, discAt = 3; // the same slots in every program
        gl.enableVertexAttribArray(colorAt);
        gl.enableVertexAttribArray(discAt);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        u = this.use(this.programs.glow);
        gl.uniformMatrix4fv(u.u_view, false, this.view);
        gl.uniformMatrix4fv(u.u_proj, false, this.proj);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.glowBuffer);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.glowData.subarray(0, this.glowCount * GLOW_FLOATS));
        gl.vertexAttribPointer(0, 3, gl.FLOAT, false, GLOW_FLOATS * 4, 0);
        gl.vertexAttribPointer(colorAt, 4, gl.FLOAT, false, GLOW_FLOATS * 4, 12);
        gl.vertexAttribPointer(discAt, 3, gl.FLOAT, false, GLOW_FLOATS * 4, 28);
        gl.drawArrays(gl.TRIANGLES, 0, this.glowCount);
        this.drawCalls++;
      }
      gl.depthMask(true);
    }
  }

  window.TetheredHigh = window.TetheredHigh || {};
  window.TetheredHigh.render = { Renderer: Renderer, MeshBuilder: MeshBuilder, Mat4: Mat4, MAX_BONES: MAX_BONES };
})();
