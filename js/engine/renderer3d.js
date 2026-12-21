/*
 * Tethered High - native WebGL renderer
 *
 * Sections
 *   1. Mat4              the few matrix operations the game needs
 *   2. MeshBuilder       low-poly shapes made in code (no model files)
 *   3. Shaders
 *   4. Renderer          shadow pass, lit pass, outlines, sky, glow layer
 *
 * Vertex layout, 15 floats:
 *   position 3, flat normal 3, colour 3, glow 1, outline normal 3, bone 1, outline 1
 * The outline normal is averaged over vertices that share a position, so outlines
 * stay closed around hard-edged shapes. Shapes built while "smooth" is on use the
 * averaged normal for lighting too, which makes them look round.
 */
(function () {
  'use strict';

  const FLOATS = 15;
  const MAX_BONES = 12;
  const GLOW_FLOATS = 9, GLOW_MAX = 15000;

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

    // Counter-clockwise when seen from outside.
    tri(a, b, c, color) {
      a = this.point(a); b = this.point(b); c = this.point(c);
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
      const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const l = Math.sqrt(nx * nx + ny * ny + nz * nz);
      if (l < 1e-9) return this;
      [a, b, c].forEach((p) => this.data.push(
        p[0], p[1], p[2], nx / l, ny / l, nz / l,
        color[0], color[1], color[2], this.glow, 0, 0, 0, this.bone, this.outline));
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
      return this.round(() => this.ball(cx, cy, cz, rx, ry, rz, around || 16, down || 10, color, from, to));
    }

    // Turns a profile [[radius, y], ...] (from bottom to top) around an upright axis.
    // squash flattens it front to back.
    lathe(cx, cz, profile, around, color, squash) {
      const q = squash === undefined ? 1 : squash;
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

    // Tapered strand through points: hair, tails, vines. o: { around, flat, from }.
    // flat squeezes it towards "from", the point it wraps around.
    sweep(points, radii, color, o) {
      const k = o || {}, n = k.around || 8, flat = k.flat || 1, hub = k.from || [0, 0, 0];
      const unit = (v) => { const l = Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
      const cross = (u, v) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      const rings = points.map((p, i) => {
        const q = points[Math.min(i + 1, points.length - 1)], w = points[Math.max(i - 1, 0)];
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
        for (let i = 0; i + 1 < rings.length; i++) {
          for (let j = 0; j < n; j++) this.quad(rings[i][j], rings[i][(j + 1) % n], rings[i + 1][(j + 1) % n], rings[i + 1][j], color);
        }
        const last = rings.length - 1;
        for (let j = 0; j < n; j++) {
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
      const d = this.data, sums = new Map(), shapes = this.shapes;
      // Vertices at the same place, in the same bone and shape, share one number.
      const key = (i) => {
        let h = Math.imul(Math.round(d[i] * 500), 73856093) ^ Math.imul(Math.round(d[i + 1] * 500), 19349663) ^ Math.imul(Math.round(d[i + 2] * 500), 83492791);
        h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) ^ Math.imul(shapes[i / FLOATS] * 16 + d[i + 13], 0x297a2d39);
        return h;
      };
      for (let i = 0; i < d.length; i += FLOATS) {
        const k = key(i);
        let s = sums.get(k);
        if (!s) sums.set(k, s = { x: 0, y: 0, z: 0, seen: [] });
        // Count each facing once, or triangle splits would skew the average.
        const f = (Math.round(d[i + 3] * 20) + 20) * 1681 + (Math.round(d[i + 4] * 20) + 20) * 41 + Math.round(d[i + 5] * 20) + 20;
        if (s.seen.indexOf(f) >= 0) continue;
        s.seen.push(f);
        s.x += d[i + 3]; s.y += d[i + 4]; s.z += d[i + 5];
      }
      for (let i = 0; i < d.length; i += FLOATS) {
        const n = sums.get(key(i)), l = Math.sqrt(n.x * n.x + n.y * n.y + n.z * n.z);
        if (l > 0.01) { d[i + 10] = n.x / l; d[i + 11] = n.y / l; d[i + 12] = n.z / l; }
        else { d[i + 10] = d[i + 3]; d[i + 11] = d[i + 4]; d[i + 12] = d[i + 5]; }
      }
      for (let i = 0; i < d.length; i += FLOATS) {
        if (shapes[i / FLOATS]) for (let c = 0; c < 3; c++) d[i + 3 + c] = d[i + 10 + c];
      }
      return new Float32Array(d);
    }
  }

  // ----------------------------------------------------------------- 3. Shaders

  const VERTEX_HEAD = `
    attribute vec3 a_pos;
    attribute vec3 a_normal;
    attribute vec4 a_color;
    attribute vec3 a_smooth;
    attribute vec2 a_extra;
    uniform mat4 u_bones[${MAX_BONES}];
    mat4 boneMatrix() { return u_bones[int(a_extra.x + 0.5)]; }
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
      uniform vec3 u_sunDir;
      varying vec3 v_normal;
      varying vec4 v_color;
      varying vec3 v_shadow;
      varying float v_distance;
      varying vec3 v_toEye;
      uniform vec3 u_eye;
      void main() {
        mat4 m = boneMatrix();
        vec4 world = m * vec4(a_pos, 1.0);
        v_toEye = u_eye - world.xyz;
        vec3 n = normalize(mat3(m[0].xyz, m[1].xyz, m[2].xyz) * a_normal);
        vec4 view = u_view * world;
        // Shift along the normal to keep surfaces from shadowing themselves.
        vec4 l = u_light * vec4(world.xyz + n * 0.05, 1.0);
        v_shadow = l.xyz * 0.5 + 0.5;
        v_normal = n;
        v_color = a_color;
        v_distance = -view.z;
        gl_Position = u_proj * view;
      }`, `
      precision highp float;
      uniform vec3 u_sunDir;
      uniform vec3 u_sun;
      uniform vec3 u_shade;
      uniform vec3 u_fog;
      uniform vec4 u_tint;
      uniform sampler2D u_shadowMap;
      uniform float u_texel;
      varying vec3 v_normal;
      varying vec4 v_color;
      varying vec3 v_shadow;
      varying float v_distance;
      varying vec3 v_toEye;
      float lit(vec2 uv) {
        float d = dot(texture2D(u_shadowMap, uv), vec4(1.0, 1.0 / 255.0, 1.0 / 65025.0, 1.0 / 16581375.0));
        return step(v_shadow.z - 0.0012, d);
      }
      // Four neighbours blended by position, so shadow edges are smooth and not stepped.
      float soft(vec2 uv) {
        vec2 at = uv / u_texel - 0.5, f = fract(at), b = (floor(at) + 0.5) * u_texel;
        return mix(mix(lit(b), lit(b + vec2(u_texel, 0.0)), f.x),
          mix(lit(b + vec2(0.0, u_texel)), lit(b + vec2(u_texel)), f.x), f.y);
      }
      void main() {
        vec3 n = normalize(v_normal);
        float facing = dot(n, u_sunDir);
        float sun = 1.0;
        vec2 edge = abs(v_shadow.xy - 0.5);
        if (max(edge.x, edge.y) < 0.495) {
          vec2 o = vec2(u_texel * 1.1, -u_texel * 1.1);
          sun = (soft(v_shadow.xy + o.xx) + soft(v_shadow.xy + o.yy) + soft(v_shadow.xy + o.xy) + soft(v_shadow.xy + o.yx)) * 0.25;
        }
        // Two anime-style bands with a soft step between them, plus a light edge.
        float band = smoothstep(-0.02, 0.26, facing) * sun;
        float high = smoothstep(0.5, 0.95, facing) * sun;
        vec3 sky = u_shade * (0.84 + 0.20 * n.y);
        vec3 light = mix(sky, u_sun * (0.87 + 0.16 * high), band);
        float rim = 1.0 - max(0.0, dot(n, normalize(v_toEye)));
        light += u_fog * rim * rim * rim * (0.10 + 0.16 * band);
        vec3 base = mix(v_color.rgb, u_tint.rgb, u_tint.a);
        vec3 color = mix(base * light, base, v_color.a);
        color = mix(color, u_fog, smoothstep(45.0, 130.0, v_distance) * 0.8);
        gl_FragColor = vec4(color, 1.0);
      }`],

    outline: [VERTEX_HEAD + `
      uniform mat4 u_view;
      uniform mat4 u_proj;
      uniform float u_width;
      void main() {
        mat4 m = boneMatrix();
        vec4 view = u_view * m * vec4(a_pos, 1.0);
        vec3 n = mat3(u_view) * (mat3(m[0].xyz, m[1].xyz, m[2].xyz) * a_smooth);
        // Grows with distance so the line keeps its weight on a TV.
        view.xyz += normalize(n) * u_width * a_extra.y * clamp(-view.z, 4.0, 34.0);
        // Parts marked as outline-free are moved out of view.
        gl_Position = a_extra.y < 0.01 && u_width > 0.0 ? vec4(2.0, 2.0, 2.0, 1.0) : u_proj * view;
      }`, `
      precision mediump float;
      uniform vec3 u_ink;
      void main() { gl_FragColor = vec4(u_ink, 1.0); }`],

    glow: [`
      attribute vec3 a_pos;
      attribute vec4 a_color;
      attribute vec2 a_extra;
      uniform mat4 u_view;
      uniform mat4 u_proj;
      varying vec4 v_color;
      varying vec2 v_disc;
      void main() {
        v_color = a_color;
        v_disc = a_extra;
        gl_Position = u_proj * u_view * vec4(a_pos, 1.0);
      }`, `
      precision mediump float;
      varying vec4 v_color;
      varying vec2 v_disc;
      void main() {
        // Sparks are round: the corner coordinates fade out towards the rim.
        gl_FragColor = vec4(v_color.rgb, v_color.a * (1.0 - smoothstep(0.55, 1.0, length(v_disc))));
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
      uniform vec3 u_top;
      uniform vec3 u_low;
      uniform vec3 u_below;
      uniform float u_stars;
      varying vec3 v_ray;
      varying float v_up;
      float chance(vec3 p) { return fract(sin(dot(p, vec3(12.99, 78.23, 37.72))) * 43758.55); }
      void main() {
        vec3 c = mix(u_low, u_top, smoothstep(0.0, 0.5, v_up));
        c = mix(c, u_below, smoothstep(0.0, -0.75, v_up));
        if (u_stars > 0.0) {
          vec3 p = normalize(v_ray) * 46.0, cell = floor(p), at = fract(p) - 0.5;
          float pick = chance(cell);
          float size = 0.05 + 0.13 * fract(pick * 91.7);
          c += u_stars * step(0.86, pick) * (1.0 - smoothstep(size * 0.3, size, length(at))) * vec3(0.95, 0.95, 1.0);
        }
        // A little grain hides the colour steps of long gradients on a TV.
        c += (fract(sin(dot(gl_FragCoord.xy, vec2(12.99, 78.23))) * 43758.55) - 0.5) / 255.0;
        gl_FragColor = vec4(c, 1.0);
      }`]
  };

  const ATTRIBUTES = [
    // name, size, offset in floats
    ['a_pos', 3, 0], ['a_normal', 3, 3], ['a_color', 4, 6], ['a_smooth', 3, 10], ['a_extra', 2, 13]
  ];

  // ---------------------------------------------------------------- 4. Renderer

  class Renderer {
    constructor(canvas) {
      this.canvas = canvas;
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
      Object.keys(SHADERS).forEach((name) => { this.programs[name] = this.compile(name, SHADERS[name]); });
      this.glowBuffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.glowBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, this.glowData.byteLength, gl.DYNAMIC_DRAW);
      this.skyBuffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.skyBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);

      this.shadowSize = Math.min(2048, gl.getParameter(gl.MAX_RENDERBUFFER_SIZE));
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
      const mesh = { data: data, count: data.length / FLOATS, buffer: null };
      this.meshes.add(mesh);
      this.upload(mesh);
      return mesh;
    }

    upload(mesh) {
      const gl = this.gl;
      mesh.buffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, mesh.buffer);
      gl.bufferData(gl.ARRAY_BUFFER, mesh.data, gl.STATIC_DRAW);
    }

    freeMesh(mesh) {
      this.gl.deleteBuffer(mesh.buffer);
      this.meshes.delete(mesh);
    }

    resize() {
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
    //            through: [r, g, b] colour to show when hidden behind scenery }
    draw(mesh, bones, options) { this.queue.push({ mesh: mesh, bones: bones, o: options || {} }); }

    // --- unlit, see-through layer: tether glow, sparks, floor markers ---

    glowVertex(x, y, z, c, alpha, u, v) {
      if (this.glowCount >= GLOW_MAX) return;
      const d = this.glowData, i = this.glowCount * GLOW_FLOATS;
      d[i] = x; d[i + 1] = y; d[i + 2] = z;
      d[i + 3] = c[0]; d[i + 4] = c[1]; d[i + 5] = c[2]; d[i + 6] = alpha;
      d[i + 7] = u || 0; d[i + 8] = v || 0;
      this.glowCount++;
    }

    glowQuad(a, b, c, d, color, alpha) {
      if (this.glowCount + 6 > GLOW_MAX) return;
      [a, b, c, a, c, d].forEach((p) => this.glowVertex(p[0], p[1], p[2], color, alpha));
    }

    // Small round dot that faces the camera.
    spark(x, y, z, size, color, alpha) {
      if (this.glowCount + 6 > GLOW_MAX) return;
      const r = this.right, u = this.up, s = size / 2;
      [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]].forEach((c) => this.glowVertex(
        x + (r[0] * c[0] + u[0] * c[1]) * s, y + (r[1] * c[0] + u[1] * c[1]) * s, z + (r[2] * c[0] + u[2] * c[1]) * s, color, alpha, c[0], c[1]));
    }

    // Flat ring on the floor. part (0-1) draws only a slice, for progress rings.
    floorRing(x, y, z, inner, outer, color, alpha, part) {
      const n = outer > 2.5 ? 48 : 28, turn = Math.PI * 2 * (part === undefined ? 1 : part);
      for (let i = 0; i < n; i++) {
        const a = (i / n) * turn, b = ((i + 1) / n) * turn;
        this.glowQuad(
          [x + Math.sin(a) * inner, y, z + Math.cos(a) * inner], [x + Math.sin(a) * outer, y, z + Math.cos(a) * outer],
          [x + Math.sin(b) * outer, y, z + Math.cos(b) * outer], [x + Math.sin(b) * inner, y, z + Math.cos(b) * inner],
          color, alpha);
      }
    }

    // Ribbon through points, turned towards the camera.
    ribbon(points, width, color, alpha) {
      const e = this.eye;
      let last = null;
      for (let i = 0; i < points.length; i++) {
        const p = points[i], q = points[Math.min(i + 1, points.length - 1)], o = points[Math.max(i - 1, 0)];
        const tx = q.x - o.x, ty = q.y - o.y, tz = q.z - o.z;
        const vx = e[0] - p.x, vy = e[1] - p.y, vz = e[2] - p.z;
        let sx = ty * vz - tz * vy, sy = tz * vx - tx * vz, sz = tx * vy - ty * vx;
        const l = Math.sqrt(sx * sx + sy * sy + sz * sz) || 1;
        sx *= width / 2 / l; sy *= width / 2 / l; sz *= width / 2 / l;
        const now = [[p.x + sx, p.y + sy, p.z + sz], [p.x - sx, p.y - sy, p.z - sz]];
        if (last) this.glowQuad(last[0], last[1], now[1], now[0], color, alpha);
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
      const gl = this.gl;
      gl.bindBuffer(gl.ARRAY_BUFFER, item.mesh.buffer);
      ATTRIBUTES.forEach((a, i) => gl.vertexAttribPointer(i, a[1], gl.FLOAT, false, FLOATS * 4, a[2] * 4));
      gl.uniformMatrix4fv(this.current.u.u_bones, false, item.bones);
      gl.drawArrays(gl.TRIANGLES, 0, item.mesh.count);
      this.drawCalls++;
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
      for (let i = 0; i < ATTRIBUTES.length; i++) gl.enableVertexAttribArray(i);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LESS);
      gl.enable(gl.CULL_FACE);
      gl.cullFace(gl.BACK);
      gl.disable(gl.BLEND);
      const view = Mat4.look(camera.eye, camera.forward), proj = Mat4.perspective(camera.fov, w / h, 0.1, 30);
      // A light matrix that puts everything outside the shadow map: no shadows here.
      const none = new Float32Array(16);
      none[12] = 9; none[15] = 1;
      let u = this.use(this.programs.lit);
      gl.uniformMatrix4fv(u.u_view, false, view);
      gl.uniformMatrix4fv(u.u_proj, false, proj);
      gl.uniformMatrix4fv(u.u_light, false, none);
      gl.uniform3fv(u.u_sunDir, this.sunDir);
      gl.uniform3fv(u.u_sun, [1, 0.97, 0.9]);
      gl.uniform3fv(u.u_shade, [0.62, 0.62, 0.82]);
      gl.uniform3fv(u.u_fog, back);
      gl.uniform3fv(u.u_eye, camera.eye);
      gl.uniform1f(u.u_texel, 1 / this.shadowSize);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.shadowMap);
      gl.uniform1i(u.u_shadowMap, 0);
      gl.uniform4fv(u.u_tint, [0, 0, 0, 0]);
      items.forEach((q) => this.drawQueued(q));
      gl.cullFace(gl.FRONT);
      u = this.use(this.programs.outline);
      gl.uniformMatrix4fv(u.u_view, false, view);
      gl.uniformMatrix4fv(u.u_proj, false, proj);
      gl.uniform3fv(u.u_ink, [0.10, 0.11, 0.22]);
      gl.uniform1f(u.u_width, 0.0034);
      items.forEach((q) => { if (q.outline !== false) this.drawQueued(q); });
      gl.cullFace(gl.BACK);
      gl.disable(gl.SCISSOR_TEST);
      const ctx = target.getContext('2d');
      ctx.drawImage(c, 0, c.height - h, w, h, 0, 0, target.width, target.height);
      return true;
    }

    // focus: centre of the shadowed area. theme: colours from the stage.
    end(focus, theme, shadowHalf) {
      if (this.lost) return;
      const gl = this.gl, half = shadowHalf || 24;
      this.drawCalls = 0;
      for (let i = 0; i < ATTRIBUTES.length; i++) gl.enableVertexAttribArray(i);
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

      gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowTarget);
      gl.viewport(0, 0, this.shadowSize, this.shadowSize);
      gl.clearColor(1, 1, 1, 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      let u = this.use(this.programs.shadow);
      gl.uniformMatrix4fv(u.u_light, false, light);
      this.queue.forEach((q) => { if (q.o.shadow !== false) this.drawQueued(q); });

      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, this.canvas.width, this.canvas.height);
      gl.clear(gl.DEPTH_BUFFER_BIT);

      const solid = this.queue.filter((q) => !q.o.through), behind = this.queue.filter((q) => q.o.through);
      const litPass = (items) => {
        u = this.use(this.programs.lit);
        items.forEach((q) => { gl.uniform4fv(u.u_tint, q.o.tint || [0, 0, 0, 0]); this.drawQueued(q); });
      };
      u = this.use(this.programs.lit);
      gl.uniformMatrix4fv(u.u_view, false, this.view);
      gl.uniformMatrix4fv(u.u_proj, false, this.proj);
      gl.uniformMatrix4fv(u.u_light, false, light);
      gl.uniform3fv(u.u_sunDir, d);
      gl.uniform3fv(u.u_sun, theme.sun);
      gl.uniform3fv(u.u_shade, theme.shade);
      gl.uniform3fv(u.u_fog, theme.skyLow);
      gl.uniform3fv(u.u_eye, this.eye);
      gl.uniform1f(u.u_texel, 1 / this.shadowSize);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.shadowMap);
      gl.uniform1i(u.u_shadowMap, 0);
      litPass(solid);

      // Students hidden behind scenery show as a flat shape in their own colour.
      if (behind.length) {
        gl.depthFunc(gl.GREATER);
        gl.depthMask(false);
        u = this.use(this.programs.outline);
        gl.uniformMatrix4fv(u.u_view, false, this.view);
        gl.uniformMatrix4fv(u.u_proj, false, this.proj);
        gl.uniform1f(u.u_width, 0);
        behind.forEach((q) => { gl.uniform3fv(u.u_ink, q.o.through); this.drawQueued(q); });
        gl.depthFunc(gl.LESS);
        gl.depthMask(true);
        litPass(behind);
      }

      // Outlines: the back faces of a slightly inflated copy.
      gl.cullFace(gl.FRONT);
      u = this.use(this.programs.outline);
      gl.uniformMatrix4fv(u.u_view, false, this.view);
      gl.uniformMatrix4fv(u.u_proj, false, this.proj);
      gl.uniform3fv(u.u_ink, [0.10, 0.11, 0.22]);
      this.queue.forEach((q) => {
        if (q.o.outline === false) return;
        gl.uniform1f(u.u_width, q.o.outline || 0.0022);
        this.drawQueued(q);
      });
      gl.cullFace(gl.BACK);

      for (let i = 1; i < ATTRIBUTES.length; i++) gl.disableVertexAttribArray(i);
      gl.disable(gl.CULL_FACE);

      // Sky last, only where nothing else was drawn.
      gl.depthFunc(gl.LEQUAL);
      gl.depthMask(false);
      u = this.use(this.programs.sky);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.skyBuffer);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      gl.uniform4f(u.u_lens, this.forward[1], this.up[1], Math.tan(this.fov / 2), this.aspect);
      gl.uniform3fv(u.u_forward, this.forward);
      gl.uniform3fv(u.u_right, this.right);
      gl.uniform3fv(u.u_upward, this.up);
      gl.uniform1f(u.u_stars, theme.stars || 0);
      gl.uniform3fv(u.u_top, theme.skyTop);
      gl.uniform3fv(u.u_low, theme.skyLow);
      gl.uniform3fv(u.u_below, theme.skyBelow);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      this.drawCalls++;

      if (this.glowCount) {
        const colorAt = 2, discAt = 4; // the same slots in every program
        gl.enableVertexAttribArray(colorAt);
        gl.enableVertexAttribArray(discAt);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        u = this.use(this.programs.glow);
        gl.uniformMatrix4fv(u.u_view, false, this.view);
        gl.uniformMatrix4fv(u.u_proj, false, this.proj);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.glowBuffer);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.glowData.subarray(0, this.glowCount * GLOW_FLOATS));
        gl.vertexAttribPointer(0, 3, gl.FLOAT, false, GLOW_FLOATS * 4, 0);
        gl.vertexAttribPointer(colorAt, 4, gl.FLOAT, false, GLOW_FLOATS * 4, 12);
        gl.vertexAttribPointer(discAt, 2, gl.FLOAT, false, GLOW_FLOATS * 4, 28);
        gl.drawArrays(gl.TRIANGLES, 0, this.glowCount);
        this.drawCalls++;
      }
      gl.depthMask(true);
    }
  }

  window.TetheredHigh = window.TetheredHigh || {};
  window.TetheredHigh.render = { Renderer: Renderer, MeshBuilder: MeshBuilder, Mat4: Mat4, MAX_BONES: MAX_BONES };
})();
