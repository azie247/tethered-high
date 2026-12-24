/*
 * Tethered High - pause menu and story
 *
 * PauseMenu   opened by the pause button on any phone, or Esc on a keyboard. During
 *             play it stops the game. On the select screen it is the settings page.
 *             Stick up and down moves, left and right changes a value, JUMP chooses,
 *             PUNCH goes back.
 * Story       a few pages of text over the moving scene: the intro before the first
 *             stage and the ending after the last. JUMP turns the page, PUNCH skips.
 */
(function () {
  'use strict';

  const TH = window.TetheredHigh;
  const byId = (id) => document.getElementById(id);
  const ORDER = ['easy', 'normal', 'hard'];
  const PAGE_SECONDS = 11;

  // One step per push of the captain's stick.
  class StickSteps {
    constructor(host) { this.host = host; this.moved = new Map(); }

    // Calls back with (dx, dy) of -1, 0 or 1.
    read(step) {
      this.host.players.forEach((p) => {
        if (!p || p.isBot || p !== this.host.captain) return;
        const big = Math.abs(p.x) > 0.55 || Math.abs(p.y) > 0.55;
        if (!big) { if (Math.hypot(p.x, p.y) < 0.35) this.moved.set(p, false); return; }
        if (this.moved.get(p)) return;
        this.moved.set(p, true);
        if (Math.abs(p.x) > Math.abs(p.y)) step(p.x > 0 ? 1 : -1, 0, p); else step(0, p.y > 0 ? -1 : 1, p);
      });
    }

    // Sticks that are held when a page opens do not count until they are let go.
    hold() { this.host.players.forEach((p) => { if (p) this.moved.set(p, true); }); }
  }

  class PauseMenu {
    constructor(game, host) {
      this.game = game;
      this.host = host;
      this.root = byId('menu');
      this.list = byId('menuList');
      this.isOpen = false;
      this.system = false;         // opened by AirConsole itself: only AirConsole closes it
      this.at = 0;
      this.steps = new StickSteps(host);
      host.on('pause', (p) => { if (!host.captainOnly(p)) this.toggle(); });
      host.on('systemPause', (p, on) => { if (on) { if (!this.system) this.open(true); } else if (this.system) this.close(); });
      host.on('press', (p, action) => { if (this.isOpen && !p.isBot && !host.captainOnly(p)) this.press(action); });
      host.on('leave', () => { if (this.isOpen && !host.players.some((p) => p && !p.isBot)) this.close(); });
    }

    get playing() { return this.game.phase === 'play'; }

    rows() {
      const audio = TH.audio, rules = TH.save.rules, percent = (v) => Math.round(v * 100) + '%';
      const rows = [{ id: 'resume', label: this.playing ? 'Resume' : 'Close' }];
      if (this.playing) rows.push({ id: 'restart', label: 'Restart the stage' });
      rows.push(
        { id: 'difficulty', label: 'Difficulty', value: rules.name, note: rules.about },
        TH.save.data.camera === 'auto'
          ? { id: 'camera', label: 'Camera', value: 'Auto', note: 'Turns to the way ahead of player 1.' }
          : { id: 'camera', label: 'Camera', value: 'Manual', note: 'Only the captain turns it.' },
        { id: 'music', label: 'Music', value: percent(audio.levels.music) },
        { id: 'effects', label: 'Sound effects', value: percent(audio.levels.effects) });
      if (this.playing && TH.host.testing) {
        const mode = TH.partnerModes[this.game.partnerMode];
        rows.push({ id: 'partner', label: 'Test: AI partner', value: mode.name, note: mode.about });
      }
      // Rows that only one version has, such as the ad-free week in the mobile app.
      if (TH.app && TH.app.menuRows) TH.app.menuRows().forEach((row) => rows.push(row));
      if (this.playing) rows.push({ id: 'students', label: 'Change students' });
      else rows.push({ id: 'intro', label: 'Watch the intro' });
      return rows;
    }

    toggle() { if (this.isOpen) { if (!this.system) this.close(); } else this.open(false); }

    // system: AirConsole stops the game (weak connection, ad break). That one always goes
    // through, also during the story, and it silences the game.
    open(system) {
      if (!system && (this.game.autoplay || this.game.story.isOpen || this.isOpen)) return;
      this.isOpen = true;
      this.system = Boolean(system);
      this.at = 0;
      this.steps.hold();
      this.root.hidden = false;
      this.host.paused(true);
      if (!system) TH.audio.play('pause');
      TH.audio.hush(true, system);
      this.render();
    }

    close() {
      if (!this.isOpen) return;
      this.isOpen = false;
      this.system = false;
      this.root.hidden = true;
      this.host.paused(false);
      this.host.players.forEach((p) => { if (p) this.host.release(p); });
      TH.audio.hush(false);
      TH.audio.play('resume');
    }

    press(action) {
      if (this.system) return;
      if (action === 'punch') { this.close(); return; }
      if (action === 'jump') this.choose(this.rows()[this.at], 1);
    }

    // way: 1 or -1 for rows with a value.
    choose(row, way) {
      const audio = TH.audio, game = this.game;
      if (row.id === 'resume') { this.close(); return; }
      if (row.id === 'restart') { this.close(); game.loadStage(game.stage, game.level.seed); return; }
      if (row.id === 'students') { this.close(); game.openSelect(); return; }
      if (row.id === 'intro') { this.close(); game.playIntro(); return; }
      if (row.app) { row.app(); this.render(); return; }
      if (row.id === 'difficulty') {
        const i = ORDER.indexOf(TH.save.data.difficulty);
        TH.save.setDifficulty(ORDER[(i + way + ORDER.length) % ORDER.length]);
      }
      if (row.id === 'partner') {
        const ids = Object.keys(TH.partnerModes), i = ids.indexOf(game.partnerMode);
        game.setPartnerMode(ids[(i + way + ids.length) % ids.length]);
      }
      if (row.id === 'camera') TH.save.setCamera(TH.save.data.camera === 'auto' ? 'manual' : 'auto');
      if (row.id === 'music' || row.id === 'effects') {
        const v = Math.round(audio.levels[row.id] * 10) + way;
        audio.setLevel(row.id, (v > 10 ? 0 : v < 0 ? 10 : v) / 10);
      }
      audio.play('move');
      this.render();
    }

    update() {
      if (!this.isOpen || this.system) return;
      this.steps.read((dx, dy) => {
        const rows = this.rows();
        if (dy) { this.at = (this.at + dy + rows.length) % rows.length; TH.audio.play('move'); this.render(); }
        else if (rows[this.at].value !== undefined) this.choose(rows[this.at], dx);
      });
    }

    render() {
      const rows = this.rows();
      byId('menuTitle').textContent = this.system ? 'One moment' : this.playing ? 'Paused' : 'Settings';
      byId('menuHelp').textContent = this.system ? 'The game goes on by itself.' : 'Stick: move and change.  JUMP: choose.  PUNCH: back.';
      this.list.textContent = '';
      if (this.system) return;
      rows.forEach((row, i) => {
        const li = document.createElement('li');
        if (i === this.at) li.className = 'on';
        const label = document.createElement('span');
        label.textContent = row.label;
        li.appendChild(label);
        if (row.value !== undefined) {
          const value = document.createElement('b');
          value.textContent = '\u2039 ' + row.value + ' \u203a';
          li.appendChild(value);
        }
        if (row.note && i === this.at) {
          const note = document.createElement('small');
          note.textContent = row.note;
          li.appendChild(note);
        }
        this.list.appendChild(li);
      });
      byId('menuStars').textContent = 'Stars: ' + TH.save.totalStars + ' of ' + TH.campaignLength * 3;
    }
  }

  const PAGES = {
    intro: [
      'Festival day at Tethered High. Fourteen students queue at an arcade booth that nobody remembers ordering.',
      'The screen flickers. One after the other, it pulls them in.',
      'They wake on floating islands, tied to each other by ropes of light. The ropes do not come off.',
      'A hundred and twenty-five stages lie between them and the way home. Something guards every one of them.',
      'Nobody gets out alone. Jump together, anchor for each other, and do not let go.'
    ],
    ending: [
      'The last guardian falls. Behind it, the school bell rings, far away, like the end of a long lesson.',
      'One more jump, all together. The ropes glow, stretch, and let go.',
      'They land in the school yard. The festival is still on. Nobody noticed that they were gone.',
      'The arcade booth is gone too. Only a coil of rope lies where it stood.',
      'Thank you for playing Tethered High.'
    ]
  };

  class Story {
    constructor(game, host) {
      this.game = game;
      this.host = host;
      this.root = byId('story');
      this.isOpen = false;
      this.page = 0;
      this.age = 0;
      this.done = null;
      host.on('press', (p, action) => {
        if (!this.isOpen || p.isBot || game.menu.isOpen || (action !== 'jump' && action !== 'punch')) return;
        if (host.captainOnly(p)) return;
        if (action === 'jump') this.next();
        if (action === 'punch') this.finish();
      });
    }

    start(kind, done) {
      this.kind = kind;
      this.pages = PAGES[kind];
      this.done = done || null;
      this.isOpen = true;
      this.page = -1;
      this.root.hidden = false;
      this.root.className = 'story ' + kind;
      // The whole class looks on from the first page.
      byId('storyFaces').innerHTML = TH.characters.map(() => '<i><canvas width="128" height="128" hidden></canvas></i>').join('');
      byId('storyFaces').querySelectorAll('canvas').forEach((el, i) => TH.portraits.show(el,
        { character: TH.characters[i], color: '#dfe6f5', back: '#dfe6f5', mood: kind === 'ending' ? 'happy' : 'calm' }));
      this.next();
    }

    next() {
      if (++this.page >= this.pages.length) { this.finish(); return; }
      this.age = 0;
      TH.audio.play('page');
      const last = this.page === this.pages.length - 1;
      byId('storyText').textContent = this.pages[this.page];
      byId('storyFaces').hidden = !(this.page === 0 || last);
      byId('storyMore').textContent = this.kind === 'ending' && last ? 'Stars: ' + TH.save.totalStars + ' of ' + TH.campaignLength * 3 : '';
      byId('storyHelp').textContent = 'JUMP: ' + (last ? 'done' : 'next') + '     PUNCH: skip';
      byId('storyDots').innerHTML = this.pages.map((p, i) => '<i class="' + (i === this.page ? 'on' : '') + '"></i>').join('');
      // Restart the fade-in.
      const text = byId('storyText');
      text.style.animation = 'none';
      void text.offsetWidth;
      text.style.animation = '';
      this.host.players.forEach((p) => { if (p) this.host.note(p, 'JUMP: next page. PUNCH: skip the story.'); });
    }

    finish() {
      if (!this.isOpen) return;
      this.isOpen = false;
      this.root.hidden = true;
      this.host.players.forEach((p) => { if (p) this.host.note(p, ''); });
      const done = this.done;
      this.done = null;
      if (done) done();
    }

    update(dt) {
      if (!this.isOpen) return;
      this.age += dt;
      if (this.age > PAGE_SECONDS) this.next();
    }
  }

  TH.PauseMenu = PauseMenu;
  TH.Story = Story;
  TH.StickSteps = StickSteps;
})();
