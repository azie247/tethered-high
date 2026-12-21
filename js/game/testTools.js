/*
 * Tethered High - stage test tools (local test mode only)
 *
 *   Auto play         the AI takes over every student
 *   Speed             runs the game 1 to 16 times as fast
 *   Fly through       camera ride from start to goal
 *   Sound test        plays every sound and song, with live sliders
 *   Test all stages   AI plays every stage and fills in a pass/fail table
 *   AI partner        plays, stands still, holds on, or no rope; each jump is measured
 */
(function () {
  'use strict';

  const TH = window.TetheredHigh;
  const game = TH.game, host = TH.host;
  if (!game) return;
  const byId = (id) => document.getElementById(id);

  const title = (i) => i + 1 + '. ' + TH.levels[i].name;
  const LIMIT = 420;       // game seconds before a stage counts as failed

  const tools = {
    testing: null,

    // Changes how many students the AI drives during Auto play.
    crew(count) {
      for (let i = 0; i < 4; i++) host.leave('bot:' + i);
      let have = host.players.filter(Boolean).length;
      for (let i = 0; have < count; i++, have++) host.join('bot:' + i, 'AI ' + (i + 1));
    },

    setAuto(on) {
      if (on === game.autoplay) return;
      host.keyboard.paused = on;
      host.players.forEach((p) => { if (p) host.release(p); });
      if (on) {
        host.leave('bot:partner');
        // The crew size decides how many play, so spare keyboard seats step out.
        const count = Number(byId('crewSize').value);
        host.keyboard.setPlayers(Math.min(host.keyboard.count, count));
        game.autoplay = true;
        this.crew(count);
        game.begin();
      } else {
        for (let i = 0; i < 4; i++) host.leave('bot:' + i);
        game.autoplay = false;
        this.stopTest();
        byId('speed').value = '1';
        game.speed = 1;
        game.openSelect(true);
      }
      byId('autoToggle').textContent = on ? 'Stop auto play' : 'Auto play';
    },

    // ---- test all stages ----

    startTest() {
      this.setAuto(true);
      game.speed = 4;
      byId('speed').value = '4';
      this.testing = { index: 0, rows: [] };
      byId('report').hidden = false;
      game.shuffle();
      game.loadStage(0);
      this.showReport();
    },

    stopTest() { this.testing = null; },

    watch() {
      const t = this.testing;
      if (!t) return;
      const cleared = game.clearedAt !== null;
      if (!cleared && game.runTime < LIMIT) {
        if (game.runTime > (t.shown || 0) + 1 || game.runTime < t.shown) { t.shown = game.runTime; this.showReport(); }
        return;
      }
      t.rows.push({
        pass: cleared, time: game.runTime, falls: game.falls, kos: game.kos,
        note: cleared ? '' : 'Stopped at floor ' + (1 + Math.min.apply(null, game.actors.map((a) => a.body.floor))) + ' of ' +
          game.level.floors.length + ', layout ' + game.level.seed
      });
      t.index++;
      t.shown = 0;
      if (t.index < TH.levels.length) {
        game.shuffle();
        game.loadStage(t.index);
      } else {
        this.testing = null;
        this.lastRows = t.rows;
        game.speed = 1;
        byId('speed').value = '1';
      }
      this.showReport(t);
    },

    showReport(finished) {
      const t = this.testing || finished;
      const body = byId('reportRows');
      body.textContent = '';
      TH.levels.forEach((level, i) => {
        const row = t.rows[i];
        const cells = row
          ? [title(i), row.pass ? 'Pass' : 'Fail', row.time.toFixed(1) + ' s', row.falls, row.kos, row.note]
          : [title(i), i === t.index ? 'Running' : 'Waiting',
            i === t.index ? game.runTime.toFixed(0) + ' s' : '', i === t.index ? game.falls : '', i === t.index ? game.kos : '', ''];
        const tr = document.createElement('tr');
        cells.forEach((c, k) => {
          const td = document.createElement('td');
          td.textContent = c;
          if (k === 1) td.className = String(c).toLowerCase();
          tr.appendChild(td);
        });
        body.appendChild(tr);
      });
    }
  };
  TH.testTools = tools;

  TH.levels.forEach((level, i) => {
    const o = document.createElement('option');
    o.value = i;
    o.textContent = title(i);
    byId('stagePick').appendChild(o);
  });
  byId('stagePick').addEventListener('change', (e) => { tools.stopTest(); game.loadStage(Number(e.target.value)); });
  byId('autoToggle').addEventListener('click', () => tools.setAuto(!game.autoplay));
  byId('speed').addEventListener('change', (e) => { game.speed = Number(e.target.value); });
  byId('crewSize').addEventListener('change', (e) => {
    if (!game.autoplay) return;
    const count = Number(e.target.value);
    host.keyboard.setPlayers(Math.min(2, count));
    tools.crew(count);
    game.restart();
  });
  byId('flyToggle').addEventListener('click', () => game.startFlight());
  Object.keys(TH.partnerModes).forEach((id) => {
    const o = document.createElement('option');
    o.value = id;
    o.textContent = TH.partnerModes[id].name;
    byId('partnerMode').appendChild(o);
  });
  byId('partnerMode').addEventListener('change', (e) => { tools.setAuto(false); game.setPartnerMode(e.target.value); });
  byId('testAll').addEventListener('click', () => { if (tools.testing) tools.stopTest(); else tools.startTest(); });
  byId('reportClose').addEventListener('click', () => { tools.stopTest(); byId('report').hidden = true; });
  byId('restartStage').addEventListener('click', () => { tools.stopTest(); game.restart(); });
  byId('newLayout').addEventListener('click', () => { tools.stopTest(); game.loadStage(game.stage); });
  byId('changeStudents').addEventListener('click', () => { tools.setAuto(false); game.openSelect(true); });
  byId('playersToggle').addEventListener('click', () => {
    const solo = host.keyboard.count === 2;
    tools.setAuto(false);
    host.keyboard.setPlayers(solo ? 1 : 2);
    byId('playersToggle').textContent = solo ? 'Two players' : 'Solo with AI partner';
    game.openSelect(true);
  });

  // ---- sound test ----

  const audio = TH.audio, sounds = TH.sounds;
  const pad = (parent, label, run) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.addEventListener('click', () => { audio.wake(); run(b); });
    byId(parent).appendChild(b);
    return b;
  };
  const songPads = {};
  const choose = (name) => {
    audio.tryout = name;
    Object.keys(songPads).forEach((k) => songPads[k].classList.toggle('on', k === name));
  };
  Object.keys(sounds.SONGS).forEach((name) => {
    songPads[name] = pad('songPads', sounds.SONGS[name].label, () => choose(audio.tryout === name ? '' : name));
  });
  Object.keys(sounds.EFFECTS).forEach((name) => {
    pad('effectPads', sounds.EFFECTS[name].label, () => {
      audio.lastPlayed[name] = undefined;
      audio.play(name, { speed: Number(byId('landLevel').value), slot: Math.floor(Math.random() * 4), part: Math.random() });
    });
  });
  TH.characters.forEach((c) => pad('skillPads', c.name + ': ' + c.skillName, () => audio.skill(c.skill)));

  byId('musicLevel').value = audio.levels.music * 100;
  byId('effectLevel').value = audio.levels.effects * 100;
  byId('muteAll').checked = audio.muted;
  byId('musicLevel').addEventListener('input', (e) => audio.setLevel('music', e.target.value / 100));
  byId('effectLevel').addEventListener('input', (e) => audio.setLevel('effects', e.target.value / 100));
  byId('muteAll').addEventListener('change', (e) => audio.setMuted(e.target.checked));
  byId('tensionLevel').addEventListener('input', (e) => {
    audio.wake();
    audio.tension = Number(e.target.value) > 0;
    audio.tethers([e.target.value / 100]);
  });
  byId('soundToggle').addEventListener('click', () => { byId('sound').hidden = !byId('sound').hidden; });
  byId('soundClose').addEventListener('click', () => {
    byId('sound').hidden = true;
    byId('tensionLevel').value = 0;
    byId('worryToggle').checked = false;
    audio.tension = false;
    audio.tethers([]);
    choose('');
  });
  // While a song is being tried out, the sliders decide how it plays.
  tools.soundTest = () => {
    if (!audio.tryout) return;
    audio.music.energy = byId('energyLevel').value / 100;
    audio.music.worry = byId('worryToggle').checked;
  };
})();
