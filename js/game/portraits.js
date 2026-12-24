/*
 * Tethered High - portraits
 *
 * Pictures of the students taken from their 3D models: the select screen, the name
 * cards, the story pages and the phone. Each lands in a small canvas on the page, so
 * a student looks the same everywhere.
 *
 * The TV uses the game's own renderer. A phone makes a small one for itself, with
 * TetheredHigh.phonePortrait(). It falls back to the drawing in characters.js when the
 * phone has no WebGL.
 */
(function () {
  'use strict';

  const TH = window.TetheredHigh;
  const hex = (h) => [1, 3, 5].map((i) => parseInt(h.substr(i, 2), 16) / 255);

  class Portraits {
    constructor(renderer) {
      this.renderer = renderer;
      this.bodies = new Map();     // "id colour" -> mesh. Only the most recent are kept
      this.faces = new Map();
      this.jobs = [];
      this.pose = new TH.student.Pose();
      this.tick = 0;
    }

    keep(map, key, most, make) {
      let m = map.get(key);
      if (m) { map.delete(key); map.set(key, m); return m; }
      m = make();
      map.set(key, m);
      if (map.size > most) { const old = map.keys().next().value; this.renderer.freeMesh(map.get(old)); map.delete(old); }
      return m;
    }

    // o: { character, color, back, mood, body: head to toe, turn: keeps moving, cheer, phase }
    show(canvas, o) {
      const job = this.jobs.find((j) => j.canvas === canvas);
      if (job) Object.assign(job, o, { fresh: true });
      else this.jobs.push(Object.assign({ canvas: canvas, fresh: true, age: 0 }, o));
    }

    // Before every frame. Still pictures are drawn once, four per frame at most.
    update(time) {
      this.tick++;
      let stills = 0;
      this.jobs = this.jobs.filter((j) => (j.turn || j.fresh) && (j.canvas.isConnected || j.age++ < 30));
      this.jobs.forEach((j, i) => {
        if (j.turn ? !j.fresh && (this.tick + i) % 3 !== 0 : stills++ >= 4) return;
        if (!this.draw(j, time)) return;
        j.fresh = false;
        j.canvas.hidden = false;
      });
    }

    draw(j, time) {
      const r = this.renderer, c = j.character, p = this.pose;
      const body = this.keep(this.bodies, c.id + j.color, 20, () => r.mesh(TH.student.build(c, j.color)));
      const face = this.keep(this.faces, c.id + j.mood, 48, () => r.mesh(TH.student.face(c, j.mood)));
      p.pitch.fill(0); p.roll.fill(0);
      p.roll[2] = 0.13; p.roll[3] = -0.13; p.pitch[6] = p.pitch[7] = -0.18;
      p.lift = 0; p.punch = 0; p.squash = 0; p.yaw = j.yaw === undefined ? 0.4 : j.yaw;
      if (j.turn) {
        const t = time + (j.phase || 0) * 1.7;
        p.yaw = Math.sin(t * 0.8) * 0.6;
        p.lift = Math.sin(t * 2.4) * 0.008;
        p.roll[1] = Math.sin(t * 0.7) * 0.06;
        if (j.cheer) {
          const hop = Math.abs(Math.sin(t * 7));
          p.lift = hop * 0.14; p.pitch[2] = p.pitch[3] = -2.7; p.roll[2] = 0.35 - hop * 0.2; p.roll[3] = -0.35 + hop * 0.2;
          p.pitch[6] = p.pitch[7] = -0.3 - hop * 0.4; p.pitch[8] = p.pitch[9] = (1 - hop) * 0.5; p.pitch[4] = p.pitch[5] = -(1 - hop) * 0.25;
        }
      }
      const bones = p.matrices(0, 0, 0);
      const cam = j.body ? { y: 0.92, d: 3.7, down: 0.1, fov: 0.52 } : { y: 1.37, d: 1.86, down: 0.05, fov: 0.5 };
      const l = Math.hypot(cam.d, cam.down * cam.d);
      return r.shot(j.canvas, [{ mesh: body, bones: bones }, { mesh: face, bones: bones, outline: false }],
        { eye: [0, cam.y + cam.down * cam.d, cam.d], forward: [0, -cam.down * cam.d / l, -cam.d / l], fov: cam.fov }, hex(j.back));
    }
  }
  TH.Portraits = Portraits;

  let own;                       // the phone's portrait maker. null: no WebGL here

  TH.phonePortrait = (canvas, character, color, mood) => {
    if (own === undefined) {
      try {
        own = new Portraits(new TH.render.Renderer(document.createElement('canvas'), { size: 128, only: ['lit', 'outline'] }));
      } catch (err) { own = null; }
    }
    try {
      return own !== null && own.draw({ canvas: canvas, character: character, color: color, back: color, mood: mood }, 0);
    } catch (err) { own = null; return false; }
  };
})();
