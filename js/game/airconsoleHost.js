/*
 * Tethered High - screen-side input host
 *
 * Sections
 *   1. Settings
 *   2. Player            one slot: stick, buttons, HP, cooldown
 *   3. Host              slots, phone messages, events for the game
 *   4. AirConsoleLink    real phones
 *   5. KeyboardInput     local test mode, two players
 *   6. PhonePreview      local test mode, controller.html in an iframe
 *   7. InputMonitor      on-screen debug view
 *   8. Start-up         AirConsole, local test mode or the mobile app
 *
 * What later phases use:
 *   TetheredHigh.host.players            array of Player or null, index = slot
 *   player.x, player.y                   smoothed stick, right +1, forward +1
 *   player.held.jump / grab / punch / special
 *   TetheredHigh.host.on('press', (player, action) => {})
 *   TetheredHigh.host.on('release', (player, action) => {})
 *   TetheredHigh.host.on('join' | 'leave', (player) => {})
 *   TetheredHigh.host.setHp(player, hp), startCooldown(player, ms), buzz(player, ms)
 *   TetheredHigh.host.setCharacter(player, character), note(player, text, fill)
 *   TetheredHigh.host.on('emote', (player, id) => {}), on('pause', (player) => {})
 *   TetheredHigh.host.power(player, name, ms), paused(on)
 */
(function () {
  'use strict';

  // ---------------------------------------------------------------- 1. Settings

  const ACTIONS = ['jump', 'grab', 'punch', 'special', 'use'];
  const MAX_PLAYERS = 4;
  const MAX_HP = 100;
  const COLORS = ['#ff9f43', '#5cc8ff', '#ff8fc7', '#a5e65a'];
  const SMOOTH_MS = 30;           // eases the steps between phone packets
  const SILENT_MS = 3000;         // a phone this quiet has its input released
  const AIRCONSOLE_WAIT_MS = 8000;

  const KEYS = [
    {
      up: ['KeyW'], down: ['KeyS'], left: ['KeyA'], right: ['KeyD'],
      jump: ['Space'], grab: ['KeyE'], punch: ['KeyF'], special: ['KeyQ'], use: ['KeyR']
    },
    {
      up: ['ArrowUp'], down: ['ArrowDown'], left: ['ArrowLeft'], right: ['ArrowRight'],
      jump: ['ShiftLeft', 'ShiftRight'], grab: ['Enter', 'NumpadEnter'], punch: ['KeyK'], special: ['KeyL'], use: ['KeyJ']
    }
  ];

  const VIEW_KEYS = { KeyZ: 1, KeyC: -1 }; // captain only
  const PAUSE_KEYS = ['Escape', 'KeyP'];
  // Emotes on the keyboard: [player, emote]
  const EMOTE_KEYS = {
    Digit1: [0, 'laugh'], Digit2: [0, 'angry'], Digit3: [0, 'thanks'], Digit4: [0, 'what'], Digit5: [0, 'help'], Digit6: [0, 'cheer'],
    Digit7: [1, 'laugh'], Digit8: [1, 'angry'], Digit9: [1, 'thanks'], Digit0: [1, 'what']
  };

  const now = () => performance.now();
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const axis = (v) => (typeof v === 'number' && isFinite(v) ? clamp(v, -1, 1) : 0);

  // ------------------------------------------------------------------ 2. Player

  class Player {
    constructor(slot, source, name) {
      this.slot = slot;
      this.source = source;       // 'key:0', 'bot:0', 'preview' or 'device:<id>'
      this.name = name;
      // Label on the screen: the AirConsole nickname of a phone, otherwise P1 to P4.
      const nick = source.indexOf('device:') === 0 ? String(name || '').replace(/\s+/g, ' ').trim() : '';
      this.tag = nick ? (nick.length > 12 ? nick.slice(0, 11) + '\u2026' : nick) : 'P' + (slot + 1);
      this.color = COLORS[slot];
      this.isBot = source.indexOf('bot:') === 0;
      this.isRemote = !this.isBot && source.indexOf('key:') !== 0;
      this.character = null;
      this.noteText = '';

      this.rawX = 0;              // latest value received
      this.rawY = 0;
      this.x = 0;                 // smoothed value for the game
      this.y = 0;
      this.held = {};
      this.heldSince = {};
      this.presses = {};
      ACTIONS.forEach((a) => { this.held[a] = false; this.heldSince[a] = 0; this.presses[a] = 0; });

      this.hp = MAX_HP;
      this.maxHp = MAX_HP;
      this.cooldownEnd = 0;
      this.cooldownTotal = 0;

      this.lastSeq = null;
      this.lastCounts = ACTIONS.map(() => 0);
      this.lastPacketAt = now();
      this.packetTimes = [];
    }

    get cooldownLeft() { return Math.max(0, this.cooldownEnd - now()); }

    get packetsPerSecond() {
      const limit = now() - 1000;
      while (this.packetTimes.length && this.packetTimes[0] < limit) this.packetTimes.shift();
      return this.packetTimes.length;
    }
  }

  // -------------------------------------------------------------------- 3. Host

  class Host {
    constructor() {
      this.players = [null, null, null, null];
      this.listeners = {};
      this.links = {};            // source prefix -> function (source, message)
      this.keyboard = null;
    }

    on(name, fn) { (this.listeners[name] = this.listeners[name] || []).push(fn); }
    emit(name, player, detail) {
      (this.listeners[name] || []).forEach((fn) => fn(player, detail));
    }

    // The captain turns the camera and works the menus. On AirConsole that is its master
    // controller, anywhere else the first person in the player order.
    get captain() {
      const master = this.master ? this.find(this.master()) : null;
      return (master && !master.isBot ? master : null) || this.players.find((p) => p && !p.isBot) || null;
    }

    // A word for somebody who pressed something only the captain may do.
    captainOnly(player) {
      const captain = this.captain;
      if (!player || player === captain || player.isBot) return false;
      const text = 'Only ' + (captain ? captain.name : 'the captain') + ' works the menus.';
      this.buzz(player, 15);
      this.note(player, text);
      setTimeout(() => { if (player.noteText === text) this.note(player, ''); }, 2200);
      return true;
    }

    view(player, way) {
      if (player === this.captain && (way === 1 || way === -1)) this.emit('view', player, way);
    }

    showCaptain() {
      const c = this.captain;
      this.players.forEach((p) => {
        if (!p || p.isCaptain === (p === c)) return;
        p.isCaptain = p === c;
        this.send(p.source, { t: 'state', captain: p.isCaptain });
      });
    }

    // Short label on the USE button that says what it does right now.
    useLabel(player, text) {
      if (player.useText === text) return;
      player.useText = text;
      this.send(player.source, { t: 'state', use: text });
    }

    // The portrait on the phone shows the same face as the student.
    mood(player, name) {
      player.moodName = name;
      this.send(player.source, { t: 'state', mood: name });
    }

    // AI players think in world directions.
    stickToWorld(player, x, z) { this.setStick(player, x, -z); }

    find(source) { return this.players.find((p) => p && p.source === source) || null; }

    // Slots are stable: when player 1 leaves, player 2 stays player 2.
    join(source, name) {
      const existing = this.find(source);
      if (existing) return existing;
      let slot = this.players.indexOf(null);
      if (slot < 0 && source.indexOf('bot:') !== 0) {
        // People come before AI players.
        const bot = this.players.find((p) => p.isBot);
        if (bot) { this.leave(bot.source); slot = bot.slot; }
      }
      if (slot < 0) {
        this.send(source, { t: 'full' });
        return null;
      }
      const player = new Player(slot, source, name || 'Player ' + (slot + 1));
      this.players[slot] = player;
      this.emit('join', player);
      this.sendState(player);
      this.showCaptain();
      return player;
    }

    leave(source) {
      const player = this.find(source);
      if (!player) return;
      this.release(player);
      this.players[player.slot] = null;
      this.emit('leave', player);
      this.showCaptain();
    }

    send(source, message) {
      const link = this.links[source.split(':')[0]];
      if (link) link(source, message);
    }

    sendState(player) {
      this.send(player.source, {
        t: 'state',
        slot: player.slot,
        name: player.name,
        color: player.color,
        hp: player.hp,
        max: player.maxHp,
        char: player.character ? player.character.id : '',
        skill: player.character ? player.character.skillName : 'Special',
        note: player.noteText,
        captain: player === this.captain,
        use: player.useText || 'Use',
        mood: player.moodName || 'calm',
        cd: [Math.round(player.cooldownLeft), player.cooldownTotal],
        pw: [player.powerName || '', Math.max(0, Math.round((player.powerEnd || 0) - now()))],
        paused: this.isPaused === true,
        tries: typeof this.triesLeft === 'number' ? this.triesLeft : -1
      });
    }

    // Phones are untrusted input: every field is checked before use.
    receive(source, msg) {
      if (!msg || typeof msg !== 'object') return;
      const player = this.find(source);
      if (!player) return;
      const counts = Array.isArray(msg.c) && msg.c.length === ACTIONS.length ? msg.c.map((n) => n & 255) : null;

      if (msg.t === 'hello') {
        this.release(player);
        player.lastSeq = msg.q & 65535;
        player.lastCounts = counts || ACTIONS.map(() => 0);
        player.lastPacketAt = now();
        this.sendState(player);
        return;
      }
      if (msg.t === 'view') { this.view(player, msg.d); return; }
      if (msg.t === 'pause') { this.emit('pause', player); return; }
      if (msg.t === 'emote') { this.emote(player, msg.e); return; }
      if (msg.t !== 'in' || !counts) return;

      const seq = msg.q & 65535;
      if (player.lastSeq !== null) {
        const ahead = (seq - player.lastSeq) & 65535;
        if (ahead === 0 || ahead > 32768) return; // late or repeated packet
      }
      const first = player.lastSeq === null;
      player.lastSeq = seq;
      player.lastPacketAt = now();
      player.packetTimes.push(player.lastPacketAt);

      this.setStick(player, axis(msg.x), axis(msg.y));
      ACTIONS.forEach((action, i) => {
        const down = (msg.b & (1 << i)) !== 0;
        const taps = first ? (down ? 1 : 0) : Math.min(3, (counts[i] - player.lastCounts[i]) & 255);
        player.lastCounts[i] = counts[i];
        for (let n = 0; n < taps; n++) {
          this.setButton(player, action, false);
          this.setButton(player, action, true);
        }
        this.setButton(player, action, down); // also restores a hold after a dropout
      });
    }

    setStick(player, x, y) {
      const length = Math.sqrt(x * x + y * y);
      if (length > 1) { x /= length; y /= length; }
      player.rawX = x;
      player.rawY = y;
      if (!player.isRemote) { player.x = x; player.y = y; }
    }

    setButton(player, action, down) {
      if (player.held[action] === down) return;
      if (down && !player.isBot && window.TetheredHigh.audio) window.TetheredHigh.audio.wake();
      player.held[action] = down;
      if (down) {
        player.heldSince[action] = now();
        player.presses[action]++;
      }
      this.emit(down ? 'press' : 'release', player, action);
    }

    release(player) {
      this.setStick(player, 0, 0);
      ACTIONS.forEach((action) => this.setButton(player, action, false));
    }

    // Call once per frame.
    update(dtMs) {
      const ease = 1 - Math.exp(-dtMs / SMOOTH_MS);
      this.players.forEach((p) => {
        if (!p || !p.isRemote) return;
        if (now() - p.lastPacketAt > SILENT_MS) this.release(p);
        p.x += (p.rawX - p.x) * ease;
        p.y += (p.rawY - p.y) * ease;
        if (Math.abs(p.x - p.rawX) < 0.002) p.x = p.rawX;
        if (Math.abs(p.y - p.rawY) < 0.002) p.y = p.rawY;
      });
    }

    setHp(player, hp) {
      const next = clamp(Math.round(hp), 0, player.maxHp);
      if (next === player.hp) return;
      const hurt = next < player.hp;
      player.hp = next;
      this.send(player.source, { t: 'state', hp: next, max: player.maxHp });
      if (hurt) this.buzz(player, 60);
    }

    startCooldown(player, ms) {
      player.cooldownTotal = ms;
      player.cooldownEnd = now() + ms;
      this.send(player.source, { t: 'state', cd: [ms, ms] });
    }

    // Only names from our own list get through.
    emote(player, id) {
      const list = window.TetheredHigh.emotes;
      if (typeof id === 'string' && Object.prototype.hasOwnProperty.call(list, id)) this.emit('emote', player, id);
    }

    // Power-up shown on the phone. Empty name: it has run out.
    power(player, name, ms) {
      player.powerName = name;
      player.powerEnd = now() + ms;
      this.send(player.source, { t: 'state', pw: [name, Math.round(ms)] });
    }

    // Every phone shows that the game stands still.
    paused(on) {
      this.isPaused = on;
      this.players.forEach((p) => { if (p) this.send(p.source, { t: 'state', paused: on }); });
    }

    setCharacter(player, character) {
      player.character = character;
      player.maxHp = character ? window.TetheredHigh.statOf(character, 'health') : MAX_HP;
      player.hp = player.maxHp;
      player.cooldownEnd = 0;
      player.cooldownTotal = 0;
      this.sendState(player);
    }

    // One line shown on the player's phone. fill (0-1) draws a progress bar behind it.
    note(player, text, fill) {
      const part = fill === undefined ? 0 : Math.round(fill * 10) / 10;
      if (player.noteText === text && player.noteFill === part) return;
      player.noteText = text;
      player.noteFill = part;
      this.send(player.source, { t: 'state', note: text, fill: part });
    }

    buzz(player, ms) { this.send(player.source, { t: 'buzz', ms: ms }); }

    // Tries the team has left on this stage, on every phone. -1: no limit (hidden).
    setTries(n) {
      if (n === this.triesLeft) return;
      this.triesLeft = n;
      this.players.forEach((p) => { if (p) this.send(p.source, { t: 'state', tries: n }); });
    }
  }

  // ---------------------------------------------------------- 4. AirConsoleLink

  function startAirConsole(host, onReady) {
    const ac = new AirConsole({ silence_inactive_players: false });
    const sourceOf = (id) => 'device:' + id;
    const join = (id) => host.join(sourceOf(id), ac.getNickname(id));

    // Progress is kept on AirConsole under this screen and under the captain's phone,
    // so it follows the captain to another TV. A screen has to name the accounts itself.
    const save = window.TetheredHigh.save;
    const uidOf = (id) => { try { return ac.getUID(id); } catch (err) { return undefined; } };
    const owners = () => {
      const ids = [AirConsole.SCREEN], captain = host.captain;
      if (captain && captain.source.indexOf('device:') === 0) ids.push(Number(captain.source.slice(7)));
      return ids.map(uidOf).filter((uid, i, all) => uid && all.indexOf(uid) === i);
    };
    let asked = '';
    const loadSave = () => {
      const uids = owners();
      if (!uids.length || uids.join() === asked) return;
      asked = uids.join();
      try { ac.requestPersistentData(uids); } catch (err) { /* an older AirConsole */ }
    };
    ac.onPersistentDataLoaded = (data) => {
      const upload = save.cloud;
      save.cloud = null;           // one upload after every record is in
      Object.keys(data || {}).forEach((uid) => { if (data[uid] && data[uid].save) save.merge(data[uid].save); });
      save.cloud = upload;
      save.store();
    };
    save.cloud = (data) => owners().forEach((uid) => {
      try { ac.storePersistentData('save', data, uid); } catch (err) { /* an older AirConsole */ }
    });
    const admit = (id) => { join(id); loadSave(); };
    host.master = () => {
      let id;
      try { id = ac.getMasterControllerDeviceId(); } catch (err) { /* an older AirConsole */ }
      return id === undefined ? '' : sourceOf(id);
    };
    // The master controller can change without anybody joining or leaving, for example
    // when a player's subscription changes.
    ac.onDeviceStateChange = () => { host.showCaptain(); loadSave(); };
    // AirConsole asks for an ad break after every level and decides itself how often one runs.
    host.adBreak = () => { try { ac.showAd(); } catch (err) { /* an older AirConsole */ } };

    host.links.device = (source, message) => ac.message(Number(source.slice(7)), message);

    ac.onReady = () => {
      onReady();
      ac.getControllerDeviceIds().forEach(admit);
      loadSave();
    };
    // AirConsole pauses games for adverts and when the screen loses its connection.
    const stops = { link: false, ad: false };
    const stop = (why, on) => { stops[why] = on; host.emit('systemPause', null, stops.link || stops.ad); };
    ac.onPause = () => stop('link', true);
    ac.onResume = () => stop('link', false);
    ac.onAdShow = () => stop('ad', true);
    ac.onAdComplete = () => stop('ad', false);
    ac.onConnect = (id) => { if (id !== AirConsole.SCREEN) admit(id); };
    ac.onDisconnect = (id) => {
      host.leave(sourceOf(id));
      // Give the free spot to anyone who was waiting.
      ac.getControllerDeviceIds().forEach((other) => {
        if (other !== id && host.players.indexOf(null) >= 0) admit(other);
      });
      loadSave();
    };
    ac.onMessage = (id, data) => {
      if (data && data.t === 'hello') admit(id);
      host.receive(sourceOf(id), data);
    };
  }

  // ----------------------------------------------------------- 5. KeyboardInput

  class KeyboardInput {
    constructor(host) {
      this.host = host;
      this.down = new Set();
      this.count = 0;
      this.paused = false;        // true while the AI plays
      this.setPlayers(KEYS.length);
      this.used = new Set();
      KEYS.forEach((map) => Object.keys(map).forEach((k) => map[k].forEach((code) => this.used.add(code))));

      window.addEventListener('keydown', (e) => this.onKey(e, true));
      window.addEventListener('keyup', (e) => this.onKey(e, false));
      window.addEventListener('blur', () => { this.down.clear(); this.apply(); });
    }

    // One or two people on this keyboard.
    setPlayers(count) {
      this.count = count;
      KEYS.forEach((_, i) => {
        if (i < count) this.host.join('key:' + i, 'Keyboard ' + (i + 1));
        else this.host.leave('key:' + i);
      });
    }

    onKey(e, isDown) {
      if (PAUSE_KEYS.indexOf(e.code) >= 0 || EMOTE_KEYS[e.code]) {
        const tag = document.activeElement ? document.activeElement.tagName : '';
        if (!isDown || e.repeat || e.ctrlKey || e.altKey || e.metaKey || tag === 'SELECT' || tag === 'INPUT') return;
        const key = EMOTE_KEYS[e.code], player = this.host.find('key:' + (key ? key[0] : 0)) || this.host.captain;
        if (!player) return;
        if (key) this.host.emote(player, key[1]); else this.host.emit('pause', player);
        return;
      }
      if (VIEW_KEYS[e.code]) {
        const captain = this.host.captain;
        if (isDown && !e.repeat && !e.ctrlKey && !e.metaKey && captain) this.host.view(captain, VIEW_KEYS[e.code]);
        return;
      }
      if (!this.used.has(e.code) || this.paused) return;
      if (isDown) {
        if (e.ctrlKey || e.altKey || e.metaKey) return; // leave browser shortcuts alone
        const tag = document.activeElement ? document.activeElement.tagName : '';
        if (tag === 'SELECT' || (tag === 'BUTTON' && (e.code === 'Space' || e.code === 'Enter'))) return;
        e.preventDefault();
        if (e.repeat) return;
        this.down.add(e.code);
      } else {
        this.down.delete(e.code);
      }
      this.apply();
    }

    apply() {
      KEYS.forEach((map, i) => {
        const player = this.host.find('key:' + i);
        if (!player) return;
        const on = (name) => map[name].some((code) => this.down.has(code));
        this.host.setStick(player, on('right') - on('left'), on('up') - on('down'));
        ACTIONS.forEach((action) => this.host.setButton(player, action, on(action)));
      });
    }
  }

  // ------------------------------------------------------------ 6. PhonePreview

  function startPhonePreview(host) {
    const toggle = document.getElementById('previewToggle');
    const panel = document.getElementById('phone');
    const frame = document.getElementById('phoneFrame');
    let open = false;

    host.links.preview = (source, message) => {
      if (frame.contentWindow) frame.contentWindow.postMessage({ tetheredHigh: message }, '*');
    };

    window.addEventListener('message', (e) => {
      if (!open || e.source !== frame.contentWindow || !e.data || !e.data.tetheredHigh) return;
      const msg = e.data.tetheredHigh;
      if (msg.t === 'hello') host.join('preview', 'Phone preview');
      host.receive('preview', msg);
      // Clicking the phone moves keyboard focus into it, so take it back when idle.
      if (msg.t === 'in' && !msg.b && !msg.x && !msg.y && document.activeElement === frame) {
        frame.blur();
        window.focus();
      }
    });

    toggle.addEventListener('click', () => {
      open = !open;
      panel.hidden = !open;
      toggle.textContent = open ? 'Hide phone preview' : 'Show phone preview';
      if (open) {
        frame.src = 'controller.html?preview=1';
      } else {
        frame.src = 'about:blank';
        host.leave('preview');
      }
    });
  }

  // ------------------------------------------------------------ 7. InputMonitor

  class InputMonitor {
    constructor(host) {
      this.host = host;
      this.root = document.getElementById('cards');
      this.cards = [null, null, null, null];
      host.on('join', (p) => this.add(p));
      host.on('leave', (p) => this.remove(p));
    }

    add(player) {
      const el = document.createElement('article');
      el.className = 'card';
      el.style.setProperty('--player', player.color);
      // Static markup only. Names are written with textContent below.
      el.innerHTML =
        '<div class="card-head"><strong></strong><span class="who"></span><span class="rate"></span></div>' +
        '<div class="card-body">' +
          '<div class="stick-row"><canvas></canvas><dl class="readout">' +
            '<div><dt>X</dt><dd></dd></div><div><dt>Y</dt><dd></dd></div>' +
            '<div><dt>Tilt</dt><dd></dd></div><div><dt>Angle</dt><dd></dd></div>' +
          '</dl></div>' +
          '<div class="lamps">' + ACTIONS.map((a) =>
            '<div class="lamp lamp-' + a + '"><b>' + a[0].toUpperCase() + a.slice(1) +
            '</b><span class="count">0</span><span class="held"></span></div>').join('') + '</div>' +
          '<div class="vitals"><span class="hp"></span><span class="bar"><i></i></span>' +
            '<button type="button" aria-label="Take 10 damage">-10</button>' +
            '<button type="button" aria-label="Heal 10">+10</button></div>' +
          '<p class="cooldown-text"></p>' +
        '</div>';

      el.querySelector('strong').textContent = 'P' + (player.slot + 1);
      el.querySelector('.who').textContent = player.name;
      const hpButtons = el.querySelectorAll('.vitals button');
      [-10, 10].forEach((amount, i) => {
        hpButtons[i].addEventListener('click', () => this.host.setHp(player, player.hp + amount));
      });

      const canvas = el.querySelector('canvas');
      const card = {
        el: el,
        canvas: canvas,
        ctx: canvas.getContext('2d'),
        rate: el.querySelector('.rate'),
        values: el.querySelectorAll('.readout dd'),
        lamps: ACTIONS.map((a) => {
          const lamp = el.querySelector('.lamp-' + a);
          return { el: lamp, count: lamp.querySelector('.count'), held: lamp.querySelector('.held') };
        }),
        hp: el.querySelector('.hp'),
        bar: el.querySelector('.bar i'),
        cooldown: el.querySelector('.cooldown-text'),
        trail: []
      };
      this.cards[player.slot] = card;
      const after = this.cards.slice(player.slot + 1).find(Boolean);
      this.root.insertBefore(el, after ? after.el : null);
    }

    remove(player) {
      const card = this.cards[player.slot];
      if (card) this.root.removeChild(card.el);
      this.cards[player.slot] = null;
    }

    draw() {
      if (this.root.hidden) return;
      this.host.players.forEach((player, i) => {
        if (player && this.cards[i]) this.drawCard(player, this.cards[i]);
      });
    }

    drawCard(p, card) {
      const text = (el, value) => { if (el.textContent !== value) el.textContent = value; };
      const tilt = Math.min(1, Math.sqrt(p.x * p.x + p.y * p.y));
      const fixed = (v) => (v < -0.005 ? '-' : '+') + Math.abs(v).toFixed(2);

      text(card.rate, p.isRemote ? p.packetsPerSecond + ' msg/s' : p.isBot ? 'AI' : 'keys');
      text(card.values[0], fixed(p.x));
      text(card.values[1], fixed(p.y));
      text(card.values[2], Math.round(tilt * 100) + '%');
      text(card.values[3], tilt > 0.01
        ? Math.round((Math.atan2(p.x, p.y) * 180 / Math.PI + 360) % 360) + '\u00b0' : '--');

      ACTIONS.forEach((action, i) => {
        const lamp = card.lamps[i];
        // Keep very short taps visible for a moment.
        const lit = p.held[action] || (p.presses[action] > 0 && now() - p.heldSince[action] < 90);
        lamp.el.classList.toggle('on', lit);
        text(lamp.count, String(p.presses[action]));
        text(lamp.held, p.held[action] ? ((now() - p.heldSince[action]) / 1000).toFixed(1) + 's' : '');
      });

      text(card.hp, p.hp + ' HP');
      card.bar.style.transform = 'scaleX(' + p.hp / p.maxHp + ')';
      const left = p.cooldownLeft;
      text(card.cooldown, left > 0 ? 'Special ready in ' + (left / 1000).toFixed(1) + 's' : 'Special ready');

      this.drawStick(p, card, tilt);
    }

    drawStick(p, card, tilt) {
      const canvas = card.canvas;
      const ctx = card.ctx;
      const ratio = window.devicePixelRatio || 1;
      const size = canvas.clientWidth;
      const pixels = Math.round(size * ratio);
      if (canvas.width !== pixels) canvas.width = canvas.height = pixels;
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.clearRect(0, 0, size, size);

      const mid = size / 2;
      const r = mid - size * 0.09;
      const px = mid + p.x * r;
      const py = mid - p.y * r;

      ctx.lineWidth = 2;
      ctx.strokeStyle = '#2f4373';
      ctx.beginPath();
      ctx.moveTo(mid - r, mid); ctx.lineTo(mid + r, mid);
      ctx.moveTo(mid, mid - r); ctx.lineTo(mid, mid + r);
      ctx.moveTo(mid + r / 2, mid); ctx.arc(mid, mid, r / 2, 0, Math.PI * 2);
      ctx.stroke();
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(mid, mid, r, 0, Math.PI * 2);
      ctx.stroke();

      card.trail.push([p.x, p.y]);
      if (card.trail.length > 30) card.trail.shift();
      ctx.fillStyle = p.color;
      card.trail.forEach((pt, i) => {
        ctx.globalAlpha = (i / card.trail.length) * 0.35;
        ctx.beginPath();
        ctx.arc(mid + pt[0] * r, mid - pt[1] * r, 4, 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.globalAlpha = 1;

      ctx.lineCap = 'round';
      ctx.lineWidth = 6;
      ctx.strokeStyle = tilt < 0.6 ? '#4fe0f5' : tilt < 0.95 ? '#ffc93c' : '#ff7a6b';
      ctx.beginPath();
      ctx.moveTo(mid, mid);
      ctx.lineTo(px, py);
      ctx.stroke();

      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(px, py, size * 0.075, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // ---------------------------------------------------------------- 8. Start-up

  const host = new Host();
  const monitor = new InputMonitor(host);
  const modeText = document.getElementById('modeText');
  let mode = 'starting';

  window.TetheredHigh = window.TetheredHigh || {};
  window.TetheredHigh.host = host;

  function wireToggle(buttonId, panelId, label) {
    const button = document.getElementById(buttonId);
    const panel = document.getElementById(panelId);
    button.addEventListener('click', () => {
      panel.hidden = !panel.hidden;
      button.textContent = (panel.hidden ? 'Show ' : 'Hide ') + label;
    });
  }

  function startLocalMode() {
    if (mode !== 'starting') return;
    mode = 'local';
    host.testing = true;
    modeText.textContent = 'Local test mode';
    document.getElementById('tools').hidden = false;
    document.getElementById('keys').innerHTML =
      '<p><b>Player 1</b><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> move' +
      '<kbd>Space</kbd> jump<kbd>E</kbd> grab<kbd>F</kbd> punch<kbd>Q</kbd> special<kbd>R</kbd> use<kbd>Z</kbd><kbd>C</kbd> view<kbd>1</kbd>-<kbd>6</kbd> emotes</p>' +
      '<p><b>Player 2</b><kbd>Arrows</kbd> move' +
      '<kbd>Shift</kbd> jump<kbd>Enter</kbd> grab<kbd>K</kbd> punch<kbd>L</kbd> special<kbd>J</kbd> use<kbd>7</kbd>-<kbd>0</kbd> emotes</p>' +
      '<p><kbd>Esc</kbd> or <kbd>P</kbd> pause and settings</p>';
    wireToggle('monitorToggle', 'cards', 'input monitor');
    host.keyboard = new KeyboardInput(host);
    startPhonePreview(host);
  }

  // Mouse clicks should not leave focus on a button, where Space would trigger it.
  document.addEventListener('click', (e) => {
    if (e.detail > 0 && e.target.tagName === 'BUTTON') e.target.blur();
  });
  document.addEventListener('change', (e) => { if (e.target.tagName === 'SELECT') e.target.blur(); });

  // Mobile app: one phone is screen and controller. The touch controls are
  // controller.html in a see-through layer over the game (see mobile/web-src).
  function startMobile() {
    mode = 'mobile';
    modeText.textContent = '';
    const app = window.TetheredHigh.app;
    const layer = document.getElementById('touchLayer');
    host.links.touch = (source, message) => {
      if (layer.contentWindow) layer.contentWindow.postMessage({ tetheredHigh: message }, '*');
    };
    window.addEventListener('message', (e) => {
      if (e.source !== layer.contentWindow || !e.data || !e.data.tetheredHigh) return;
      const msg = e.data.tetheredHigh;
      if (msg.t === 'hello') host.join('touch', 'You');
      host.receive('touch', msg);
    });
    host.adBreak = () => app.adBreak();
    app.onSystemPause = (on) => host.emit('systemPause', null, on);
    layer.src = 'controller.html?overlay=1';
  }

  // AirConsole always runs games inside its own page. Add ?local=1 to skip it.
  const framed = window.parent !== window;
  const forceLocal = new URLSearchParams(window.location.search).has('local');
  if (window.TetheredHigh.platform === 'mobile') {
    startMobile();
  } else if (framed && !forceLocal && typeof AirConsole !== 'undefined') {
    modeText.textContent = 'Connecting to AirConsole';
    // The Phone Test app's stand-in for the SDK says so. The real AirConsole never does.
    host.testing = AirConsole.LOCAL_TEST === true;
    startAirConsole(host, () => {
      mode = 'airconsole';
      modeText.textContent = '';
    });
    // A slow connection only gets a message. The test tools never open on the real AirConsole.
    setTimeout(() => {
      if (mode === 'starting') modeText.textContent = 'Still connecting to AirConsole. Please wait.';
    }, AIRCONSOLE_WAIT_MS);
  } else {
    startLocalMode();
  }

  let last = now();
  function frame(time) {
    const dt = clamp(time - last, 0, 100);
    last = time;
    host.update(dt);
    monitor.draw();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
