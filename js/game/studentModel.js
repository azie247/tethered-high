/*
 * Tethered High - student model
 *
 * One student made of eleven parts (bones), posed in code every frame:
 *   0 body, 1 head, 2 left arm, 3 right arm, 4 left leg, 5 right leg,
 *   6 left forearm, 7 right forearm, 8 left shin, 9 right shin, 10 loose hair
 * The model faces +Z with its feet at y = 0 and stands 1.65 m tall.
 * Hair, skin and accessories come from js/data/characters.js. The vest and shoes
 * take the player's colour, so players stay easy to tell apart.
 *
 * Faces are separate small meshes, one per mood (see TetheredHigh.moods), laid over
 * the head. The game swaps them, so feelings show from the couch.
 */
(function () {
  'use strict';

  const TH = window.TetheredHigh;
  const Mat4 = TH.render.Mat4;
  const MeshBuilder = TH.render.MeshBuilder;
  const MAX_BONES = TH.render.MAX_BONES;

  const hex = (h) => [1, 3, 5].map((i) => parseInt(h.substr(i, 2), 16) / 255);
  const darker = (c, k) => c.map((v) => v * k);
  const lighter = (c, k) => c.map((v) => v + (1 - v) * k);

  const WHITE = hex('#fffaf0');
  const NAVY = hex('#33416e');
  const INK = hex('#2a2238');

  const HIP = 0.5, SHOULDER = 0.91, NECK = 1.0, ELBOW = -0.19, KNEE = -0.215;
  const JOINTS = [[0, 0, 0], [0, NECK, 0], [0.215, SHOULDER, 0], [-0.215, SHOULDER, 0], [0.095, HIP, 0], [-0.095, HIP, 0],
    [0, ELBOW, 0], [0, ELBOW, 0], [0, KNEE, 0], [0, KNEE, 0], [0, 0.42, -0.2]];
  const PARENT = [-1, 0, 0, 0, 0, 0, 2, 3, 4, 5, 1];

  // ---- head shape ----

  const CY = 0.365, R = 0.3;       // middle of the head above the neck, and its radius
  const CHIN = 1.08;               // the face reaches this many radii below the middle
  // Radius of the head at a height: round on top, a jaw that narrows to the chin below.
  const headRadius = (y) => {
    const t = y / R;
    if (t >= 0) return R * Math.sqrt(Math.max(0, 1 - t * t));
    return R * Math.pow(1 - Math.pow(Math.min(1, -t / CHIN), 2.1), 0.72);
  };
  // The lower face leans forward, so the chin stands out in front of the neck.
  const headLean = (y) => (y >= 0 ? 0 : 0.38 * R * Math.pow(Math.min(1, -y / (R * CHIN)), 1.5));
  const DEEP = 0.95;
  const faceZ = (x, y) => headLean(y) + Math.sqrt(Math.max(0, Math.pow(headRadius(y), 2) - x * x)) * DEEP;

  // Accessories. Head ones use the neck as origin, body ones the feet.
  function addWear(b, wear, id, main) {
    const cy = CY;
    const band = (color, y, thick) => {
      const pts = [];
      for (let i = 0; i <= 36; i++) {
        const a = i / 36 * Math.PI * 2;
        pts.push([Math.sin(a) * 0.335, cy + y - Math.cos(a) * 0.02, Math.cos(a) * 0.33 - 0.012]);
      }
      b.sweep(pts, pts.map(() => thick || 0.042), color, { around: 10, flat: 0.5, from: [0, cy + y, 0], closed: true });
    };
    const body = (make) => { b.bone = 0; make(); b.bone = 1; };
    if (wear === 'headband') {
      const color = id === 'kenji' ? WHITE : hex('#ffc93c');
      band(color, 0.12);
      if (id === 'kenji') [-1, 1].forEach((s) =>
        b.sweep([[0, cy + 0.12, -0.34], [s * 0.07, cy + 0.04, -0.42], [s * 0.11, cy - 0.12, -0.44]], [0.03, 0.035, 0.03], color, { flat: 0.35 }));
    }
    if (wear === 'sweatband') band(WHITE, 0.12);
    if (wear === 'glasses') {
      [-1, 1].forEach((s) => b.round(() => b.at(s * 0.112, cy - 0.035, 0.292, s * 0.22).torus(0, 0, 0, 0.083, 0.011, 18, 6, INK)).origin());
      b.sweep([[-0.035, cy - 0.02, 0.305], [0, cy - 0.012, 0.31], [0.035, cy - 0.02, 0.305]], [0.01, 0.01, 0.01], INK, { around: 5 });
      [-1, 1].forEach((s) => b.sweep([[s * 0.19, cy - 0.02, 0.27], [s * 0.3, cy, 0.1]], [0.009, 0.009], INK, { around: 5 }));
    }
    if (wear === 'goggles') {
      band(hex('#8a5a2e'), 0.14, 0.032);
      [-1, 1].forEach((s) => {
        b.at(s * 0.105, cy + 0.17, 0.25, s * 0.3, Math.PI / 2 - 0.35, 0);
        b.lathe(0, 0, [[0.085, 0], [0.095, 0.03], [0.085, 0.065], [0.07, 0.07]], 24, hex('#f0b840'));
        b.glow = 0.4;
        b.lathe(0, 0, [[0.07, 0.066], [0.045, 0.08], [0, 0.086]], 24, hex('#8ff0ff'));
        b.glow = 0;
        b.origin();
      });
    }
    if (wear === 'headphones') {
      const pts = [];
      for (let i = 0; i <= 12; i++) { const a = -0.15 + i / 12 * (Math.PI + 0.3); pts.push([Math.cos(a) * 0.365, cy + 0.01 + Math.sin(a) * 0.37, -0.02]); }
      b.sweep(pts, pts.map(() => 0.026), hex('#ff7a6b'), { from: [0, cy, -0.02] });
      [-1, 1].forEach((s) => {
        b.at(s * 0.33, cy - 0.03, -0.01, 0, 0, -s * Math.PI / 2);
        b.lathe(0, 0, [[0.095, -0.03], [0.11, 0.01], [0.1, 0.05], [0.06, 0.07], [0, 0.072]], 14, hex('#ff7a6b'));
        b.lathe(0, 0, [[0.055, 0.07], [0.04, 0.085], [0, 0.088]], 12, WHITE);
        b.origin();
      });
    }
    if (wear === 'beret') {
      b.at(0.05, cy + 0.25, -0.04, 0, -0.08, -0.2);
      b.lathe(0, 0, [[0.27, -0.02], [0.35, 0.03], [0.34, 0.09], [0.22, 0.14], [0, 0.155]], 30, hex('#c9455b'));
      b.rod(0, 0, 0.15, 0.19, 0.016, 0.016, darker(hex('#c9455b'), 0.8), 6);
      b.origin();
    }
    if (wear === 'cap') {
      b.orb(0, cy + 0.07, -0.02, 0.355, 0.305, 0.35, hex('#3f78c9'), 30, 12, 0, 0.5);
      b.sweep([[0, cy + 0.1, 0.28], [0, cy + 0.11, 0.4], [0, cy + 0.085, 0.5]], [0.21, 0.2, 0.12], hex('#2c5796'), { around: 16, flat: 0.1, from: [0, -3, 0.4], fine: 4 });
      b.orb(0, cy + 0.37, -0.02, 0.03, 0.02, 0.03, hex('#2c5796'), 8, 4);
      b.at(0, cy + 0.205, 0.302, 0, -0.42, 0).disc(0, 0, 0.006, 0.058, 0.058, WHITE, 24).origin();
    }
    if (wear === 'chefhat') {
      b.lathe(0, -0.02, [[0.285, cy + 0.17], [0.29, cy + 0.3], [0.28, cy + 0.36]], 28, WHITE);
      [[0, 0, 0.21], [0.15, 0.06, 0.17], [-0.15, 0.06, 0.17], [0.1, -0.15, 0.17], [-0.1, -0.15, 0.17]].forEach((k) =>
        b.orb(k[0], cy + 0.45, k[1] - 0.02, k[2], 0.145, k[2], WHITE, 18, 10));
    }
    if (wear === 'beanie') {
      b.orb(0, cy + 0.05, -0.025, 0.358, 0.355, 0.352, hex('#4f7f74'), 30, 12, 0, 0.5);
      b.lathe(0, -0.02, [[0.345, cy + 0.04], [0.372, cy + 0.07], [0.372, cy + 0.12], [0.345, cy + 0.15]], 30, hex('#3b625a'));
      b.orb(0, cy + 0.42, -0.02, 0.075, 0.075, 0.075, hex('#dfe9e2'), 10, 6);
    }
    if (wear === 'cross') {
      b.at(0.21, cy + 0.2, 0.2, 0.7, -0.3, 0);
      b.soft(0, 0, 0, 0.13, 0.13, 0.04, 0.02, WHITE);
      b.outline = 0;
      b.box(0, 0, 0.022, 0.03, 0.09, 0.008, hex('#e0485a'));
      b.box(0, 0, 0.022, 0.09, 0.03, 0.008, hex('#e0485a'));
      b.outline = 1;
      b.origin();
      body(() => {
        b.soft(0.225, 0.56, 0.05, 0.12, 0.15, 0.2, 0.035, WHITE);
        b.box(0.287, 0.57, 0.05, 0.006, 0.025, 0.08, hex('#e0485a'));
        b.box(0.287, 0.57, 0.05, 0.006, 0.08, 0.025, hex('#e0485a'));
      });
    }
    if (wear === 'camera') body(() => {
      b.soft(0, 0.7, 0.185, 0.2, 0.125, 0.09, 0.025, INK);
      b.at(0, 0.7, 0.22, 0, Math.PI / 2, 0).lathe(0, 0, [[0.05, 0], [0.052, 0.05], [0.04, 0.055]], 14, hex('#5a6384'));
      b.lathe(0, 0, [[0.04, 0.05], [0, 0.058]], 12, hex('#8ff0ff')).origin();
      [-1, 1].forEach((s) => b.sweep([[s * 0.09, 0.74, 0.18], [s * 0.1, 0.9, 0.11], [s * 0.05, 0.99, 0]], [0.012, 0.012, 0.012], INK, { around: 5 }));
    });
    if (wear === 'armband') { b.bone = 2; b.lathe(0, 0, [[0.075, -0.15], [0.084, -0.13], [0.084, -0.07], [0.075, -0.05]], 12, hex('#e0485a')); b.bone = 1; }
    if (wear === 'kneepads') {
      [8, 9].forEach((bone) => { b.bone = bone; b.orb(0, 0, 0.045, 0.07, 0.075, 0.05, WHITE, 10, 6); });
      b.bone = 1;
    }
  }

  // ---- hair ----

  // A strand that follows the head from one angle and height to another.
  // a: angle around the head (0 = face), y: height above the middle, out: distance from the skin
  const onHead = (a, y, out) => {
    const r = headRadius(Math.max(-0.27, Math.min(0.285, y))) + out;
    return [Math.sin(a) * r, CY + y, Math.cos(a) * r * 0.97 - 0.012];
  };
  function lock(b, color, list, width, flat) {
    const pts = list.map((k) => onHead(k[0], k[1], k[2]));
    const n = pts.length - 1;
    const radii = pts.map((p, i) => width * (i === n ? 0.06 : i === 0 ? 0.6 : 1 - 0.3 * (i / n)));
    // The line is thin at the root, so strands grow out of the hair without a seam.
    b.sweep(pts, radii, color, { around: 10, flat: flat || 0.45, from: [0, CY, 0], fine: 5, ink: 0.05 });
  }

  function addHair(b, info, main) {
    const hair = hex(info.hair), tone = darker(hair, 0.95), light = lighter(hair, 0.06), style = info.style;
    const covered = info.wear === 'cap' || info.wear === 'beanie' || info.wear === 'chefhat' || info.wear === 'beret';
    const banded = info.wear === 'headband' || info.wear === 'sweatband' || info.wear === 'goggles';
    // Cap of hair, then the back of the head.
    b.orb(0, CY + 0.02, -0.03, 0.328, 0.325, 0.32, hair, 32, 12, 0, 0.4);
    b.orb(0, CY - 0.01, -0.085, 0.322, info.skirt ? 0.335 : 0.315, 0.262, hair, 32, 18);

    // Fringe: strands from the crown over the forehead.
    const part = style === 'swept' ? 0.55 : 0;
    const fringe = style === 'swept'
      ? [[-1.0, 0.2], [-0.62, 0.35], [-0.25, 0.4], [0.12, 0.4], [0.5, 0.3], [0.95, 0.12]]
      : style === 'spiky' ? [[-0.95, -0.1], [-0.5, -0.14], [-0.08, 0.1], [0.4, 0.14], [0.9, 0.1]]
        : [[-0.98, -0.05], [-0.62, -0.03], [-0.25, 0.04], [0.12, -0.05], [0.48, 0.03], [0.95, 0.05]];
    fringe.forEach((f, i) => {
      const end = style === 'short' ? 0.1 : style === 'spiky' ? 0.06 : Math.abs(f[0]) > 0.8 ? -0.1 : 0.035 + (i % 2) * 0.03;
      // Under a hat the strands lie flat, so they never come through it.
      const under = banded ? 0.034 : 0; // a band holds the hair down
      const lie = info.wear === 'cap' || info.wear === 'beanie';
      if (lie) lock(b, i % 2 ? tone : hair, [[f[0] * 0.85, 0.14, -0.03], [f[0], 0.1, 0.0], [f[0] + f[1] * 0.6, 0.06, 0.02], [f[0] + f[1], Math.min(end, 0.02), 0.012]], 0.08);
      // Every other strand lies on top, so they overlap cleanly.
      else lock(b, i % 2 ? tone : hair,
        [[f[0] * 0.5 + part * 0.4, 0.28, -0.012], [f[0] * 0.85, 0.2, (i % 2 ? 0.014 : 0.034) - under], [f[0] + f[1] * 0.4, (end + 0.2) / 2, (i % 2 ? 0.026 : 0.044) - under], [f[0] + f[1], end, 0.012]], 0.098);
    });
    // In front of the ears.
    if (info.skirt || style === 'swept') [-1, 1].forEach((s) =>
      lock(b, tone, [banded ? [s * 1.2, 0.07, -0.01] : [s * 1.1, 0.16, 0.012], [s * 1.24, 0, 0.03], [s * 1.25, info.skirt ? -0.2 : -0.1, 0.014]], 0.085));

    if (style === 'spiky' && !covered) {
      [[0, 0.1, 0.02, 0.3], [0.6, 0.2, 0.3, 0.2], [-0.6, 0.2, -0.3, 0.2], [1.6, 0.16, 0.34, 0.04], [-1.6, 0.16, -0.34, 0.04], [2.5, 0.2, 0.2, -0.28], [-2.5, 0.2, -0.2, -0.28], [3.14, 0.1, 0, -0.36]].forEach((k, i) => {
        const base = onHead(k[0], k[1] + 0.03, -0.06);
        b.sweep([base, [base[0] * 1.15 + k[2] * 0.12, base[1] + 0.12, base[2] * 1.1 + k[3] * 0.12], [k[2] * 1.05, CY + 0.46 - Math.abs(k[2]) * 0.35, k[3] * 1.15]],
          [0.14, 0.1, 0.008], i % 2 ? tone : hair, { around: 12, flat: 0.75, from: [0, CY, 0], fine: 4, ink: 0.05 });
      });
    }
    if (style === 'swept' && !covered) {
      b.sweep([[-0.16, CY + 0.27, 0.12], [0.02, CY + 0.36, 0.08], [0.2, CY + 0.3, 0.02], [0.33, CY + 0.14, -0.02]], [0.06, 0.12, 0.1, 0.02], light, { around: 12, flat: 0.5, from: [0, CY, 0], fine: 4, ink: 0.05 });
    }
    if (style === 'short' && !covered) lock(b, light, [[-0.4, 0.3, 0.02], [0.5, 0.31, 0.04], [1.2, 0.2, 0.02]], 0.09);
    if (style === 'bob') [-1, 1].forEach((s) => {
      [1.5, 2.1, 2.7].forEach((a, i) => lock(b, i % 2 ? tone : hair, [[s * a, 0.12, 0.02], [s * a, -0.08, 0.05], [s * a * 0.98, -0.26, 0.07], [s * (a - 0.12), -0.33, 0.02]], 0.13));
    });
    if (style === 'bun') {
      b.orb(0, CY + 0.38, -0.1, 0.135, 0.125, 0.135, hair, 22, 14);
      b.sweep([[-0.1, CY + 0.35, -0.02], [0.02, CY + 0.46, -0.03], [0.12, CY + 0.38, -0.08]], [0.02, 0.035, 0.02], light, { from: [0, CY + 0.38, -0.1] });
      b.lathe(0, -0.09, [[0.1, CY + 0.27], [0.115, CY + 0.29], [0.1, CY + 0.31]], 14, main);
    }

    // Loose hair hangs from its own bone and swings. Positions are relative to it.
    b.bone = 10;
    const j = JOINTS[10], off = (p) => [p[0] - j[0], p[1] - j[1], p[2] - j[2]];
    if (style === 'long') {
      [-0.24, -0.08, 0.08, 0.24].forEach((x, i) => b.sweep([off([x * 0.7, 0.42, -0.24]), off([x, 0.2, -0.31]), off([x * 1.1, -0.02, -0.29]), off([x * 1.06, -0.24, -0.27]), off([x, -0.34, -0.24])],
        [0.1, 0.125, 0.12, 0.085, 0.01], i % 2 ? tone : hair, { around: 12, flat: 0.55, from: off([0, 0.1, 0]), fine: 4, ink: 0.05 }));
    }
    if (style === 'ponytail') {
      b.orb(0, 0.04, -0.16, 0.065, 0.065, 0.05, main, 12, 6);
      b.sweep([[0, 0.05, -0.16], [0, 0.07, -0.29], [0, -0.1, -0.38], [0, -0.32, -0.34], [0.02, -0.47, -0.25]], [0.045, 0.1, 0.12, 0.085, 0.006], hair, { around: 14, flat: 0.8, from: [0, -0.2, 0], fine: 4 });
      b.sweep([[0.03, 0.03, -0.25], [0.06, -0.12, -0.35], [0.07, -0.34, -0.31]], [0.04, 0.07, 0.006], tone, { around: 10, from: [0, -0.2, 0], fine: 4, ink: 0.05 });
    }
    if (style === 'twintails') [-1, 1].forEach((s) => {
      b.orb(s * 0.33, 0, 0.1, 0.055, 0.055, 0.055, main, 10, 6);
      b.sweep([[s * 0.34, 0, 0.1], [s * 0.45, 0.01, 0.07], [s * 0.52, -0.16, 0.04], [s * 0.5, -0.36, 0.05], [s * 0.42, -0.52, 0.09]], [0.04, 0.085, 0.1, 0.075, 0.006], s > 0 ? hair : tone, { around: 14, flat: 0.8, from: [0, -0.2, 0.1], fine: 4 });
    });
    b.bone = 1;
  }

  function buildStudent(character, colorHex) {
    const info = character.look, skin = hex(info.skin), main = hex(colorHex), deep = darker(main, 0.78);
    const b = new MeshBuilder();

    // Body: vest in the player's colour over a white shirt.
    b.bone = 0;
    const vest = [[0.12, 0.5], [0.175, 0.53], [0.17, 0.64], [0.178, 0.76], [0.19, 0.86], [0.165, 0.93], [0.1, 0.965]];
    b.lathe(0, 0, vest, 28, main, 0.72);
    b.lathe(0, 0, [[0.105, 0.94], [0.1, 0.975], [0.075, 0.99]], 22, WHITE, 0.85);
    b.lathe(0, 0, [[0.06, 0.95], [0.058, 1.13]], 10, darker(skin, 0.94));
    b.outline = 0;
    // Shirt front with a tie, laid on the curve of the chest.
    const chest = (x, y) => {
      let r = 0.17;
      for (let i = 0; i + 1 < vest.length; i++) if (y >= vest[i][1] && y <= vest[i + 1][1]) r = vest[i][0] + (vest[i + 1][0] - vest[i][0]) * (y - vest[i][1]) / (vest[i + 1][1] - vest[i][1]);
      return [x, y, Math.sqrt(Math.max(0, r * r - x * x)) * 0.72 + 0.006];
    };
    const strip = (list, color, push) => {
      for (let i = 0; i + 1 < list.length; i++) {
        const lo = list[i], hi = list[i + 1];
        const p = [chest(-lo[0], lo[1]), chest(0, lo[1]), chest(lo[0], lo[1]), chest(hi[0], hi[1]), chest(0, hi[1]), chest(-hi[0], hi[1])];
        p.forEach((v) => { v[2] += push; });
        b.round(() => b.quad(p[0], p[1], p[4], p[5], color).quad(p[1], p[2], p[3], p[4], color));
      }
    };
    strip([[0.002, 0.76], [0.03, 0.83], [0.062, 0.9], [0.085, 0.95]], WHITE, 0);
    strip([[0.002, 0.72], [0.03, 0.75], [0.022, 0.86], [0.016, 0.9], [0.026, 0.935]], info.skirt ? hex('#e0485a') : INK, 0.006);
    strip([[0.155, 0.555], [0.158, 0.575]], deep, 0.002);
    b.outline = 1;
    if (info.skirt) {
      // Pleated skirt: every other fold stands out.
      const n = 28, fold = (i, r, y) => { const a = i / n * Math.PI * 2, k = r * (i % 2 ? 0.93 : 1.03); return [Math.sin(a) * k, y, Math.cos(a) * k * 0.86]; };
      for (let i = 0; i < n; i++) {
        const c = i % 2 ? NAVY : darker(NAVY, 0.86);
        b.quad(fold(i, 0.285, 0.37), fold(i + 1, 0.285, 0.37), fold(i + 1, 0.172, 0.57), fold(i, 0.172, 0.57), c);
        b.quad(fold(i + 1, 0.285, 0.37), fold(i, 0.285, 0.37), fold(i, 0.16, 0.5), fold(i + 1, 0.16, 0.5), darker(NAVY, 0.6));
        b.quad(fold(i, 0.287, 0.385), fold(i + 1, 0.287, 0.385), fold(i + 1, 0.278, 0.4), fold(i, 0.278, 0.4), WHITE);
      }
    } else b.lathe(0, 0, [[0.1, 0.43], [0.17, 0.47], [0.182, 0.53], [0.175, 0.57]], 26, NAVY, 0.78);
    // Glowing tether clip at the back of the belt.
    b.soft(0, 0.74, -0.14, 0.13, 0.13, 0.05, 0.025, hex('#5a6384'));
    b.glow = 1;
    b.orb(0, 0.74, -0.165, 0.04, 0.04, 0.025, hex('#8ff0ff'), 10, 6);
    b.glow = 0;

    // Head, relative to the neck.
    b.bone = 1;
    // Rings from the chin to the crown. Below the middle each one sits a little further forward.
    const rings = [];
    for (let i = 0; i <= 14; i++) rings.push(-Math.cos(i / 14 * Math.PI / 2) * R * CHIN);
    for (let i = 1; i <= 9; i++) rings.push(Math.sin(i / 9 * Math.PI / 2) * R);
    const skull = (y, i) => {
      const a = i / 32 * Math.PI * 2, w = headRadius(y);
      return [Math.sin(a) * w, CY + y, headLean(y) + Math.cos(a) * w * DEEP];
    };
    b.glow = 0.5; // faces stay readable under a fringe or in the shade
    b.round(() => {
      for (let j = 0; j + 1 < rings.length; j++) {
        for (let i = 0; i < 32; i++) b.quad(skull(rings[j], i), skull(rings[j], i + 1), skull(rings[j + 1], i + 1), skull(rings[j + 1], i), skin);
      }
    });
    if (!info.skirt || info.style !== 'long') [-1, 1].forEach((s) => b.orb(s * 0.292, CY - 0.035, -0.01, 0.035, 0.06, 0.05, darker(skin, 0.96), 10, 6));
    b.glow = 0;
    addHair(b, info, main);
    addWear(b, info.wear, character.id, main);

    // Arms: short white sleeve, bare forearm, hand with a thumb.
    [2, 3].forEach((bone, i) => {
      const s = i ? -1 : 1;
      b.bone = bone;
      b.rod(0, 0, -0.1, 0, 0.074, 0.078, WHITE, 12);
      b.glow = 0.3;
      b.rod(0, 0, ELBOW, -0.1, 0.05, 0.055, skin, 10);
      b.glow = 0;
      b.lathe(0, 0, [[0.062, -0.145], [0.084, -0.14], [0.08, -0.1]], 12, WHITE);
      b.bone = 6 + i;
      b.glow = 0.3; // skin glows a little everywhere, like the face
      b.rod(0, 0, -0.15, 0, 0.043, 0.05, skin, 10);
      b.orb(0, -0.205, 0.005, 0.052, 0.062, 0.058, skin, 10, 7);
      b.orb(-s * 0.035, -0.18, 0.04, 0.022, 0.034, 0.022, skin, 7, 5);
      b.glow = 0;
      if (i === 0) b.lathe(0, 0, [[0.045, -0.15], [0.056, -0.14], [0.056, -0.12], [0.045, -0.11]], 12, main);
    });

    // Legs: skirt students wear knee socks, the others long trousers.
    [4, 5].forEach((bone, i) => {
      b.bone = bone;
      b.rod(0, 0, KNEE, -0.02, 0.064, 0.078, info.skirt ? skin : NAVY, 12);
      b.bone = 8 + i;
      b.rod(0, 0, -0.18, 0, info.skirt ? 0.054 : 0.062, 0.064, info.skirt ? WHITE : NAVY, 12);
      if (!info.skirt) b.lathe(0, 0, [[0.066, -0.2], [0.074, -0.19], [0.07, -0.15]], 12, darker(NAVY, 0.85));
      // Trainer: coloured upper on a white sole.
      b.soft(0, -0.265, 0.035, 0.125, 0.04, 0.245, 0.02, WHITE);
      b.soft(0, -0.225, 0.015, 0.112, 0.075, 0.19, 0.037, main);
      b.orb(0, -0.232, 0.095, 0.054, 0.038, 0.058, main, 10, 6);
      b.soft(0, -0.2, 0.08, 0.05, 0.02, 0.07, 0.01, WHITE, 2);
    });
    return b.build();
  }

  // ---- faces ----

  // Draws one mood as thin shapes lying on the front of the head.
  function buildFace(character, mood) {
    const f = TH.moods[mood], info = character.look;
    const b = new MeshBuilder();
    const iris = hex(info.eyes), brow = darker(hex(info.hair), 0.62), lip = hex('#8c3b3f'), blush = hex('#ff9d94');
    b.bone = 1;
    b.outline = 0;
    const put = (x, y, layer) => [x, CY + y, faceZ(x, y) + 0.004 + layer * 0.0022];

    // Filled ellipse in three rings, so it follows the curve of the face.
    const spot = (cx, cy, rx, ry, color, layer, turn, rim) => {
      const n = rx < 0.03 ? 18 : 28, c = Math.cos(turn || 0), s = Math.sin(turn || 0);
      const at = (i, k) => {
        const a = i / n * Math.PI * 2, u = Math.cos(a) * rx * k, v = Math.sin(a) * ry * k;
        return put(cx + u * c - v * s, cy + u * s + v * c, layer);
      };
      for (let i = 0; i < n; i++) {
        b.tri(at(0, 0), at(i, 0.5), at(i + 1, 0.5), color);
        const c0 = rim || color; // rim: fades to this colour at the edge
        b.tri(at(i, 0.5), at(i, 1), at(i + 1, 1), color, c0, c0).tri(at(i, 0.5), at(i + 1, 1), at(i + 1, 0.5), color, c0, color);
      }
    };
    // Brush stroke through points. The ends are thinner.
    const stroke = (list, width, color, layer, even) => {
      const n = list.length;
      const edge = list.map((p, i) => {
        const q = list[Math.min(i + 1, n - 1)], o = list[Math.max(i - 1, 0)];
        const dx = q[0] - o[0], dy = q[1] - o[1], l = Math.hypot(dx, dy) || 1;
        const w = width / 2 * (even ? 1 : 0.45 + 0.55 * Math.sin((i + 0.35) / (n - 0.3) * Math.PI));
        return [[p[0] - dy / l * w, p[1] + dx / l * w], [p[0] + dy / l * w, p[1] - dx / l * w]];
      });
      for (let i = 0; i + 1 < n; i++) {
        b.quad(put(edge[i][1][0], edge[i][1][1], layer), put(edge[i + 1][1][0], edge[i + 1][1][1], layer),
          put(edge[i + 1][0][0], edge[i + 1][0][1], layer), put(edge[i][0][0], edge[i][0][1], layer), color);
      }
    };
    const arc = (cx, cy, rx, ry, from, to, n) => {
      const out = [];
      for (let i = 0; i <= n; i++) { const a = from + (to - from) * i / n; out.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]); }
      return out;
    };

    [-1, 1].forEach((s) => {
      const x = s * 0.112, y = -0.035;
      b.glow = 0.55;
      if (f.eyes === 'open' || f.eyes === 'half' || f.eyes === 'wide') {
        const tall = f.eyes === 'wide' ? 0.086 : f.eyes === 'half' ? 0.05 : 0.076, low = f.eyes === 'half' ? y - 0.018 : y;
        spot(x, low, 0.054, tall, WHITE, 1);
        const k = f.eyes === 'wide' ? 0.6 : 1;
        spot(x - s * 0.004, low - 0.002, 0.043 * k, (tall - 0.006) * k, darker(iris, 0.55), 2);
        spot(x - s * 0.004, low - tall * 0.3 * k, 0.034 * k, tall * 0.52 * k, lighter(iris, 0.25), 3);
        spot(x - s * 0.004, low + 0.004, 0.018 * k, 0.026 * k, INK, 4);
        b.glow = 0.9;
        spot(x - 0.015 * k, low + tall * 0.42 * k, 0.015 * k, 0.019 * k, [1, 1, 1], 5);
        spot(x + 0.014 * k, low - tall * 0.4 * k, 0.008 * k, 0.009 * k, [1, 1, 1], 5);
        b.glow = 0.5;
        // Upper lash line with a small flick.
        const lash = arc(x, low, 0.058, tall + 0.004, 0.25, Math.PI - 0.25, 8);
        if (s > 0) lash.unshift([x + 0.07, low + tall * 0.42]); else lash.push([x - 0.07, low + tall * 0.42]);
        stroke(lash, 0.022, INK, 5);
      } else if (f.eyes === 'smile') stroke(arc(x, y - 0.02, 0.055, 0.05, 0.1, Math.PI - 0.1, 8), 0.024, INK, 3);
      else if (f.eyes === 'shut') stroke(arc(x, y + 0.02, 0.055, 0.035, Math.PI + 0.1, Math.PI * 2 - 0.1, 8), 0.021, INK, 3);
      else if (f.eyes === 'squeeze') stroke([[x + s * 0.052, y + 0.045], [x + s * 0.01, y + 0.02], [x - s * 0.04, y], [x + s * 0.01, y - 0.02], [x + s * 0.052, y - 0.045]], 0.023, INK, 3, true);
      else if (f.eyes === 'cross') {
        stroke([[x - 0.042, y + 0.042], [x, y], [x + 0.042, y - 0.042]], 0.024, INK, 3, true);
        stroke([[x - 0.042, y - 0.042], [x, y], [x + 0.042, y + 0.042]], 0.024, INK, 4, true);
      } else if (f.eyes === 'spiral') {
        spot(x, y, 0.06, 0.066, WHITE, 1);
        const line = [];
        for (let i = 0; i <= 26; i++) { const a = i * 0.5 * s, r = 0.004 + i * 0.002; line.push([x + Math.cos(a) * r, y + Math.sin(a) * r * 1.1]); }
        stroke(line, 0.012, INK, 3, true);
      }
      b.glow = 0;
      // Brow: slant > 0 looks cross, < 0 looks worried.
      const by = 0.088 + (f.lift || 0), slant = (f.slant || 0) * 0.03;
      stroke([[x - s * 0.05, by - slant], [x, by + 0.011], [x + s * 0.052, by + slant - 0.004]].sort((p, q) => p[0] - q[0]), 0.017, brow, 4);
      b.glow = 0.5;
      spot(s * 0.185, -0.115, 0.05, f.blush ? 0.036 : 0.027, f.blush ? hex('#ff8580') : blush, 1, 0, hex(info.skin));
    });

    const my = -0.165;
    b.glow = 0.5;
    if (f.mouth === 'smile') stroke(arc(0, my + 0.018, 0.042, 0.026, Math.PI + 0.15, Math.PI * 2 - 0.15, 8), 0.015, lip, 2);
    if (f.mouth === 'flat') stroke([[-0.025, my], [0, my + 0.003], [0.025, my]], 0.014, lip, 2);
    if (f.mouth === 'wave') stroke([[-0.052, my], [-0.03, my + 0.013], [-0.01, my - 0.008], [0.012, my + 0.012], [0.034, my - 0.006], [0.052, my + 0.008]], 0.015, lip, 2, true);
    if (f.mouth === 'oh') { spot(0, my - 0.012, 0.033, 0.042, lip, 2); spot(0, my - 0.032, 0.02, 0.016, hex('#ff8f8a'), 3); }
    if (f.mouth === 'grin') {
      // Half disc with a row of teeth.
      const rim = arc(0, my + 0.024, 0.068, 0.066, Math.PI, Math.PI * 2, 12);
      for (let i = 0; i < 12; i++) b.tri(put(0, my + 0.024, 2), put(rim[i][0], rim[i][1], 2), put(rim[i + 1][0], rim[i + 1][1], 2), lip);
      stroke([[-0.056, my + 0.014], [0, my + 0.014], [0.056, my + 0.014]], 0.02, WHITE, 3, true);
      spot(0, my - 0.026, 0.03, 0.013, hex('#ff8f8a'), 3);
    }
    if (f.mouth === 'teeth') {
      spot(0, my, 0.06, 0.03, lip, 2);
      stroke([[-0.046, my], [0, my], [0.046, my]], 0.036, WHITE, 3, true);
      stroke([[-0.05, my], [0, my], [0.05, my]], 0.006, lip, 4, true);
      [-0.022, 0, 0.022].forEach((x) => stroke([[x, my - 0.018], [x, my + 0.018]], 0.005, lip, 4, true));
    }
    if (f.mouth === 'cry') { spot(0, my - 0.006, 0.05, 0.036, lip, 2); spot(0, my - 0.026, 0.03, 0.014, hex('#ff8f8a'), 3); }
    b.glow = 0;
    if (f.sweat) {
      b.glow = 0.5;
      spot(0.215, 0.07, 0.02, 0.026, hex('#8fdcff'), 5);
      b.tri(put(0.197, 0.078, 5), put(0.233, 0.078, 5), put(0.217, 0.125, 5), hex('#8fdcff'));
      b.glow = 0;
    }
    if (f.tears) {
      b.glow = 0.5;
      [-1, 1].forEach((s) => spot(s * 0.168, -0.1, 0.018, 0.028, hex('#8fdcff'), 5, s * 0.3));
      b.glow = 0;
    }
    return b.build();
  }

  // ---- pose ----

  // Blends joint angles towards a pose picked from what the physics says.
  class StudentPose {
    constructor() {
      // pitch and roll of body, head, arms, legs; bend of elbows and knees; loose hair
      this.pitch = new Array(11).fill(0);
      this.roll = new Array(11).fill(0);
      this.lift = 0;
      this.yaw = Math.PI;
      this.stride = 0;
      this.punch = 0;
      this.squash = 0;
      this.sway = 0;
      this.swayV = 0;
      this.sideSway = 0;
      this.bones = new Float32Array(16 * MAX_BONES);
      for (let i = 0; i < MAX_BONES; i++) this.bones.set(Mat4.identity(), i * 16);
    }

    // o: { hanging, cheer, dizzy }
    update(s, dt, time, o) {
      const k0 = o || {}, hanging = k0.hanging;
      const speed = Math.sqrt(s.vx * s.vx + s.vz * s.vz);
      const p = new Array(11).fill(0), r = [0, 0, 0.13, -0.13, 0.02, -0.02, 0, 0, 0, 0, 0];
      let lift = 0;
      this.stride += speed * dt * 2.1;
      const run = Math.min(1, speed / 6.5), swing = Math.sin(this.stride), wave = Math.cos(this.stride);
      p[6] = p[7] = -0.18;

      if (s.ko) {
        lift = 0.2;
        p[0] = -1.45; r[2] = 1.2; r[3] = -1.2; p[4] = 0.15; p[5] = -0.1; r[4] = 0.2; r[5] = -0.2; p[6] = -0.5; p[8] = 0.3;
        if (!s.grounded) { lift = 0; p[0] = 0.2; p[2] = p[3] = -0.3; r[2] = 0.3; r[3] = -0.3; p[1] = 0.6; }
      } else if (s.ledge) {
        p[2] = p[3] = -2.95; r[2] = -0.12; r[3] = 0.12; p[6] = p[7] = -0.1;
        p[4] = -0.25 + Math.sin(time * 4) * 0.3; p[5] = -0.25 - Math.sin(time * 4) * 0.3;
        p[8] = 0.8 - Math.sin(time * 4) * 0.4; p[9] = 0.8 + Math.sin(time * 4) * 0.4;
        p[1] = -0.3;
      } else if (s.anchored) {
        // Leaning back with both hands on the rope. Hauling works the arms in turns.
        const pull = s.pulling ? Math.sin(time * 9) * 0.45 : 0;
        lift = -0.09;
        p[0] = s.pulling ? -0.3 : -0.2;
        p[2] = -1.1 + pull; p[3] = -1.1 - pull; r[2] = -0.3; r[3] = 0.3; p[6] = p[7] = -0.65;
        r[4] = 0.4; r[5] = -0.4; p[4] = -0.35; p[5] = 0.2; p[8] = 0.6; p[9] = 0.35;
      } else if (!s.grounded && hanging) {
        p[2] = p[3] = -2.75; r[2] = -0.22; r[3] = 0.22; p[6] = p[7] = -0.35;
        p[4] = -0.2 + Math.sin(time * 6) * 0.5; p[5] = -0.2 - Math.sin(time * 6) * 0.5;
        p[8] = 0.6 + Math.cos(time * 6) * 0.4; p[9] = 0.6 - Math.cos(time * 6) * 0.4;
        p[1] = -0.35;
      } else if (!s.grounded) {
        const up = s.vy > 0, flap = s.vy < -8 ? Math.sin(time * 26) * 0.35 : 0; // a long fall: arms flail
        r[2] = (up ? 2.2 : 1.75) + flap; r[3] = -(up ? 2.2 : 1.75) - flap;
        p[4] = up ? -0.95 : -0.35; p[5] = up ? 0.35 : 0.3; p[8] = up ? 1.25 : 0.5; p[9] = up ? 0.5 : 0.3;
        p[0] = up ? 0.06 : 0.12; p[6] = p[7] = -0.35;
      } else {
        p[0] = run * 0.2;
        p[4] = swing * 0.95 * run; p[5] = -swing * 0.95 * run;
        p[8] = Math.max(0, -wave) * 1.35 * run + 0.06; p[9] = Math.max(0, wave) * 1.35 * run + 0.06;
        p[2] = -swing * 0.95 * run; p[3] = swing * 0.95 * run;
        p[6] = p[7] = -0.18 - run * 1.15;
        r[0] = wave * 0.035 * run;
        lift = Math.abs(wave) * 0.05 * run + Math.sin(time * 2.4) * 0.008 * (1 - run);
        p[1] = -run * 0.12 + Math.sin(time * 0.9) * 0.05 * (1 - run);
        r[1] = Math.sin(time * 0.7) * 0.06 * (1 - run);
        r[2] += Math.sin(time * 2.4) * 0.025 * (1 - run); r[3] -= Math.sin(time * 2.4) * 0.025 * (1 - run);
      }
      if (s.carry && !s.ko) {
        const heavy = s.carry.def.heavy || 0;
        p[2] = p[3] = -1.0 - heavy * 0.1; r[2] = 0.02; r[3] = -0.02; p[6] = p[7] = -0.55;
        p[0] -= 0.12 + heavy * 0.2;
        lift -= heavy * 0.03;
      }
      if (k0.cheer && s.grounded && !s.ko) {
        const hop = Math.abs(Math.sin(time * 7));
        lift += hop * 0.16; p[2] = p[3] = -2.7; r[2] = 0.35 - hop * 0.2; r[3] = -0.35 + hop * 0.2; p[6] = p[7] = -0.3 - hop * 0.4;
        p[8] = p[9] = (1 - hop) * 0.5; p[4] = p[5] = -(1 - hop) * 0.25;
      }
      if (k0.dizzy && s.grounded) { r[0] += Math.sin(time * 5) * 0.14; r[1] += Math.cos(time * 5) * 0.25; }
      if (s.stagger > 0) { p[0] = -0.35; r[2] = 1.6; r[3] = -1.6; p[6] = p[7] = -0.8; p[1] = 0.25; }

      const k = 1 - Math.exp(-18 * dt);
      for (let i = 0; i < 10; i++) {
        this.pitch[i] += (p[i] - this.pitch[i]) * k;
        this.roll[i] += (r[i] - this.roll[i]) * k;
      }
      this.lift += (lift - this.lift) * k;
      this.punch = Math.max(0, this.punch - dt * 4.5);
      this.squash *= Math.exp(-12 * dt);

      const want = Math.atan2(s.faceX, s.faceZ);
      let turn = want - this.yaw;
      turn = Math.atan2(Math.sin(turn), Math.cos(turn));
      this.yaw += turn * k;

      // Loose hair trails behind on a soft spring.
      const pull = Math.max(-0.5, Math.min(1.5, run * 0.75 - s.vy * 0.07 + wave * 0.1 * run)) - this.pitch[0];
      const step = Math.min(dt, 0.05);
      this.swayV += ((pull - this.sway) * 90 - this.swayV * 11) * step;
      this.sway += this.swayV * step;
      this.sideSway += (turn * 0.5 + Math.sin(this.stride) * 0.08 * run - this.sideSway) * k * 0.5;
      this.pitch[10] = Math.max(-0.45, Math.min(1.6, this.sway));
      this.roll[10] = this.sideSway;
    }

    // Writes the bone matrices for feet at (x, y, z).
    matrices(x, y, z) {
      const jab = Math.sin(Math.min(1, this.punch * 1.4) * Math.PI);
      const root = Mat4.place(x, y + this.lift, z, this.yaw + jab * 0.35, this.pitch[0] + jab * 0.12, this.roll[0]);
      // Landing squash: wider and shorter for a moment.
      const tall = 1 - this.squash * 0.22, wide = 1 + this.squash * 0.12;
      for (let i = 0; i < 3; i++) { root[i] *= wide; root[4 + i] *= tall; root[8 + i] *= wide; }
      const all = [root];
      this.bones.set(root, 0);
      for (let i = 1; i < 11; i++) {
        const j = JOINTS[i];
        let pitch = this.pitch[i], reach = 0;
        if (i === 3) { pitch = pitch * (1 - jab) - 1.6 * jab; reach = jab * 0.16; }
        if (i === 7) pitch *= 1 - jab;
        all[i] = Mat4.multiply(all[PARENT[i]], Mat4.place(j[0], j[1], j[2] + reach, 0, pitch, this.roll[i]));
        this.bones.set(all[i], i * 16);
      }
      return this.bones;
    }
  }

  TH.student = { build: buildStudent, face: buildFace, Pose: StudentPose, hex: hex };
})();
