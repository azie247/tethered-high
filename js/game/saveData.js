/*
 * Tethered High - saved progress and settings
 *
 * One small record: the furthest stage, stars and best time per stage, the
 * difficulty, and whether the intro has been shown. It is kept in the browser, and
 * on AirConsole also in the player's AirConsole storage (see airconsoleHost.js), so
 * it follows the screen to another device. When two records meet, the better result
 * of each stage wins.
 *
 * TH.save.rules is the difficulty that applies right now.
 */
(function () {
  'use strict';

  const TH = window.TetheredHigh = window.TetheredHigh || {};
  const KEY = 'th-save';

  // hurt: share of every hit that students take. bossHp: share of boss health.
  // slow: how much slower enemies and traps run. reviveHp: health after a revive.
  // power: seconds a power-up from a chest lasts.
  const DIFFICULTY = {
    easy: { name: 'Easy', about: 'Hits hurt less, bosses have less health, traps run slower.', hurt: 0.7, bossHp: 0.75, slow: 0.12, reviveHp: 50, power: 26 },
    normal: { name: 'Normal', about: 'The way the stages were built.', hurt: 1, bossHp: 1, slow: 0, reviveHp: 30, power: 20 },
    hard: { name: 'Hard', about: 'Hits hurt more, bosses have more health, power-ups run out sooner.', hurt: 1.35, bossHp: 1.3, slow: 0, reviveHp: 20, power: 14 }
  };

  const BOARD_SIZE = 5;             // best team runs kept per stage
  // A stored run: { t: seconds, s: stars, who: the students' names }. Checked, sorted, no repeats.
  const topRuns = (list) => {
    const seen = {}, out = [];
    list.forEach((r) => {
      if (!r || typeof r !== 'object' || typeof r.who !== 'string') return;
      const run = { t: whole(r.t, 1, 86400), s: whole(r.s, 1, 3), who: r.who.replace(/[\u0000-\u001f]/g, '').slice(0, 80) };
      const key = run.t + '|' + run.s + '|' + run.who;
      if (!seen[key]) { seen[key] = true; out.push(run); }
    });
    return out.sort((a, b) => a.t - b.t || b.s - a.s).slice(0, BOARD_SIZE);
  };
  const whole = (v, lo, hi) => (typeof v === 'number' && isFinite(v) ? Math.max(lo, Math.min(hi, Math.round(v))) : lo);

  class Save {
    constructor() {
      this.data = { v: 1, stage: 0, stars: [], best: [], boards: [], seenIntro: false, finished: false, difficulty: 'normal', camera: 'auto' };
      this.cloud = null;           // function (data), set on AirConsole
      this.onChange = null;        // called when a record from elsewhere arrives
      let old = null;
      try {
        old = JSON.parse(localStorage.getItem(KEY) || 'null');
        // The first versions only kept the stage number.
        if (!old) old = { stage: Number(localStorage.getItem('th-stage')) || 0 };
      } catch (err) { /* storage blocked or damaged */ }
      this.merge(old, true);
    }

    // Stored records are checked like any other input. quiet: do not write back.
    merge(other, quiet) {
      if (!other || typeof other !== 'object') return;
      const d = this.data, count = TH.campaignLength || 55;
      d.stage = Math.max(d.stage, whole(other.stage, 0, count - 1));
      for (let i = 0; i < count; i++) {
        const stars = Array.isArray(other.stars) ? whole(other.stars[i], 0, 3) : 0;
        const best = Array.isArray(other.best) ? whole(other.best[i], 0, 86400) : 0;
        d.stars[i] = Math.max(d.stars[i] || 0, stars);
        d.best[i] = best && d.best[i] ? Math.min(best, d.best[i]) : best || d.best[i] || 0;
        const theirs = Array.isArray(other.boards) && Array.isArray(other.boards[i]) ? other.boards[i] : [];
        d.boards[i] = topRuns((d.boards[i] || []).concat(theirs));
      }
      d.seenIntro = d.seenIntro || other.seenIntro === true;
      d.finished = d.finished || other.finished === true;
      if (quiet && DIFFICULTY[other.difficulty]) d.difficulty = other.difficulty;
      if (quiet && (other.camera === 'auto' || other.camera === 'manual')) d.camera = other.camera;
      if (!quiet) { this.store(); if (this.onChange) this.onChange(); }
    }

    store() {
      try { localStorage.setItem(KEY, JSON.stringify(this.data)); } catch (err) { /* storage blocked */ }
      if (this.cloud) this.cloud(this.data);
    }

    get rules() { return DIFFICULTY[this.data.difficulty]; }
    setDifficulty(id) { if (DIFFICULTY[id]) { this.data.difficulty = id; this.store(); } }
    // auto: the view turns to the way ahead of player 1. manual: only the captain turns it.
    setCamera(id) { if (id === 'auto' || id === 'manual') { this.data.camera = id; this.store(); } }

    // A stage was cleared. who: the students' names, for the leaderboard.
    // Returns true when it beat the stored result.
    record(stage, stars, seconds, who) {
      if (who) this.data.boards[stage] = topRuns((this.data.boards[stage] || []).concat([{ t: Math.round(seconds), s: stars, who: who }]));
      const d = this.data, better = stars > (d.stars[stage] || 0) || !d.best[stage] || seconds < d.best[stage];
      d.stars[stage] = Math.max(d.stars[stage] || 0, stars);
      d.best[stage] = d.best[stage] ? Math.min(d.best[stage], Math.round(seconds)) : Math.round(seconds);
      d.stage = Math.max(d.stage, Math.min(stage + 1, (TH.campaignLength || 55) - 1));
      if (stage === (TH.campaignLength || 55) - 1) d.finished = true;
      this.store();
      return better;
    }

    set(key, value) { this.data[key] = value; this.store(); }
    get totalStars() { return this.data.stars.reduce((sum, n) => sum + (n || 0), 0); }
    boardOf(stage) { return this.data.boards[stage] || []; }
    starsOf(stage) { return this.data.stars[stage] || 0; }
  }

  TH.difficulty = DIFFICULTY;
  TH.save = new Save();
})();
