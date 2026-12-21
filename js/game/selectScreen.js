/*
 * Tethered High - student select
 *
 * Works the same on phones and keyboards: the stick moves your cursor, JUMP picks,
 * PUNCH takes it back. Play starts once everyone has picked. SPECIAL and USE change
 * the stage to start from.
 *
 * Every card shows the student in 3D, their role in the team, the four stats and the
 * Mini Special. The pictures come from TH.portraits (gameLoop.js). Until the first
 * one is drawn, the flat portrait from characters.js stands in.
 */
(function () {
  'use strict';

  const TH = window.TetheredHigh;
  const COLUMNS = 7;
  const START_DELAY = 1.2;
  const TILE_BACK = '#dfe6f5';

  // What a stat level means, in words a player can use.
  const worth = (c, name) => {
    const v = TH.statOf(c, name);
    return name === 'damage' ? v + ' dmg' : name === 'health' ? v + ' HP' : v === 1 ? 'base' : '+' + Math.round((v - 1) * 100) + '%';
  };

  class SelectScreen {
    constructor(host, onDone) {
      this.host = host;
      this.onDone = onDone;
      this.root = document.getElementById('select');
      this.grid = document.getElementById('selectGrid');
      this.cards = document.getElementById('selectCards');
      this.open = false;
      this.picks = new Map();    // player -> { at, ready, moved }
      this.made = new Map();     // player -> { card, key }: cards are only rebuilt when they change
      this.countdown = 0;
      this.startAt = 0;
      this.tiles = TH.characters.map((c) => {
        const el = document.createElement('div');
        el.className = 'tile';
        el.innerHTML = '<div class="face">' + TH.portrait(c, TILE_BACK) + '<canvas width="128" height="128" hidden></canvas></div><b></b><u></u><span class="marks"></span>';
        el.querySelector('b').textContent = c.name;
        const kind = el.querySelector('u');
        kind.textContent = TH.kinds[c.kind].name;
        kind.style.background = TH.kinds[c.kind].color;
        this.grid.appendChild(el);
        return el;
      });
      host.on('press', (p, action) => { if (this.open && !this.busy) this.press(p, action); });
      host.on('join', () => { if (this.open) this.render(); });
      host.on('leave', (p) => { this.picks.delete(p); if (this.open) this.render(); });
    }

    // The pause menu or the story has the buttons right now.
    get busy() { const g = TH.game; return Boolean(g && (g.menu.isOpen || g.story.isOpen)); }

    show() {
      this.open = true;
      this.root.hidden = false;
      this.picks.clear();
      this.startAt = TH.game ? TH.game.unlocked : 0;
      this.tiles.forEach((el, i) => TH.portraits.show(el.querySelector('canvas'), { character: TH.characters[i], color: TILE_BACK, back: TILE_BACK, mood: 'calm' }));
      this.render();
    }

    hide() {
      this.open = false;
      this.root.hidden = true;
      this.host.players.forEach((p) => { if (p) this.host.note(p, ''); });
    }

    people() { return this.host.players.filter((p) => p && !p.isBot); }

    pick(player) {
      let pick = this.picks.get(player);
      if (!pick) {
        const start = player.character ? TH.characters.indexOf(player.character) : (player.slot * 2 + 1) % TH.characters.length;
        pick = { at: start, ready: false, moved: true };
        this.picks.set(player, pick);
      }
      return pick;
    }

    takenBy(index, except) {
      return this.people().some((p) => p !== except && this.pick(p).ready && this.pick(p).at === index);
    }

    press(player, action) {
      const pick = this.pick(player), open = TH.game.unlocked + 1;
      if (action === 'jump' && !pick.ready && !this.takenBy(pick.at, player)) {
        pick.ready = true;
        this.host.setCharacter(player, TH.characters[pick.at]);
        this.host.buzz(player, 40);
        TH.audio.play('pick', { slot: player.slot });
      } else if (action === 'jump' && !pick.ready) TH.audio.play('deny');
      else if (action === 'punch') pick.ready = false;
      else if ((action === 'special' || action === 'use') && !this.host.captainOnly(player)) {
        this.startAt = (this.startAt + (action === 'special' ? 1 : open - 1)) % open;
        TH.audio.play('move', { slot: player.slot });
      }
      this.render();
    }

    update(dt) {
      if (!this.open || this.busy) return;
      let changed = false;
      const people = this.people();
      people.forEach((p) => {
        const pick = this.pick(p);
        const big = Math.abs(p.x) > 0.55 || Math.abs(p.y) > 0.55;
        if (!big) { if (Math.hypot(p.x, p.y) < 0.35) pick.moved = false; return; }
        if (pick.moved || pick.ready) return;
        pick.moved = true;
        const n = TH.characters.length;
        if (Math.abs(p.x) > Math.abs(p.y)) pick.at = (pick.at + (p.x > 0 ? 1 : n - 1)) % n;
        else pick.at = (pick.at + COLUMNS) % n;
        changed = true;
        TH.audio.play('move', { slot: p.slot });
      });
      if (changed) this.render();

      const all = people.length > 0 && people.every((p) => this.pick(p).ready);
      this.countdown = all ? this.countdown + dt : 0;
      if (this.countdown > START_DELAY) {
        this.countdown = 0;
        this.hide();
        this.onDone(this.startAt);
      }
    }

    // The card of one player. Built once for each student they look at.
    card(p, c) {
      const kind = TH.kinds[c.kind], card = document.createElement('div');
      card.className = 'pick';
      card.style.setProperty('--player', p.color);
      card.innerHTML = '<div class="face tall">' + TH.portrait(c, p.color) + '<canvas width="220" height="330" hidden></canvas></div>' +
        '<div class="about"><strong></strong><em></em><u></u><table></table><b></b><p></p><p class="perk"></p><small></small></div>';
      const set = (tag, text) => { card.querySelector(tag).textContent = text; };
      set('strong', p.tag + '  ' + c.name);
      set('em', c.role);
      set('u', kind.name);
      card.querySelector('u').style.background = kind.color;
      card.querySelector('table').innerHTML = TH.statNames.map((s) => '<tr><th>' + s[1] + '</th><td>' +
        [1, 2, 3, 4, 5].map((n) => '<i class="' + (n <= c.stats[s[0]] ? 'on' : '') + '"></i>').join('') + '</td><td>' + worth(c, s[0]) + '</td></tr>').join('');
      set('b', c.skillName + ', every ' + c.cooldown + ' s');
      set('p', c.about);
      set('.perk', kind.name + ': ' + kind.perk);
      return card;
    }

    render() {
      const people = this.people(), game = TH.game, unlocked = game ? game.unlocked : 0;
      const stars = TH.save.starsOf(this.startAt);
      document.getElementById('selectStage').textContent = 'Stage ' + (this.startAt + 1) + ': ' + TH.levels[this.startAt].name + '  ' +
        '\u2605'.repeat(stars) + '\u2606'.repeat(3 - stars) + (unlocked > 0 ? '   (SPECIAL and USE change it)' : '');
      document.getElementById('selectTotal').textContent = TH.save.rules.name + '   \u2605 ' + TH.save.totalStars + ' of ' + TH.campaignLength * 3;
      this.tiles.forEach((tile, i) => {
        const here = people.filter((p) => this.pick(p).at === i);
        tile.classList.toggle('taken', people.some((p) => this.pick(p).ready && this.pick(p).at === i));
        tile.querySelector('.marks').innerHTML = here.map((p) =>
          '<i style="background:' + p.color + '">P' + (p.slot + 1) + '</i>').join('');
        tile.style.boxShadow = here.map((p, k) => '0 0 0 ' + (k + 1) * 4 + 'px ' + p.color).join(',');
      });

      this.made.forEach((m, p) => { if (people.indexOf(p) < 0) { if (m.card.parentNode) m.card.parentNode.removeChild(m.card); this.made.delete(p); } });
      people.forEach((p) => {
        const pick = this.pick(p), c = TH.characters[pick.at], kind = TH.kinds[c.kind];
        let m = this.made.get(p);
        if (!m || m.key !== c.id) {
          const card = this.card(p, c);
          if (m && m.card.parentNode) this.cards.replaceChild(card, m.card); else this.cards.appendChild(card);
          m = { card: card, key: c.id };
          this.made.set(p, m);
        }
        m.card.classList.toggle('ready', pick.ready);
        m.card.querySelector('small').textContent = pick.ready ? 'Ready' : this.takenBy(pick.at, p) ? 'Already picked' : 'JUMP to pick';
        TH.portraits.show(m.card.querySelector('canvas'), { character: c, color: p.color, back: p.color, mood: pick.ready ? 'happy' : 'calm', body: true, turn: true, cheer: pick.ready, phase: p.slot });
        const s = c.stats;
        this.host.note(p, pick.ready ? c.name + ' is ready. PUNCH to change.'
          : c.name + ', ' + kind.name + '. Damage ' + s.damage + ', Speed ' + s.speed + ', Jump ' + s.jump + ', Health ' + s.health + '. JUMP to pick.');
      });
      // Cards in player order.
      people.forEach((p) => this.cards.appendChild(this.made.get(p).card));
      document.getElementById('selectHelp').textContent = !people.length
        ? 'Join with your phone using the code on this screen.'
        : people.length === 1 ? 'Playing alone? An AI partner joins you on the tether.' : 'Move the stick to look around. JUMP picks, PUNCH goes back.';
    }
  }

  TH.SelectScreen = SelectScreen;
})();
