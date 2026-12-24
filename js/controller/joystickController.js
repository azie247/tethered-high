/*
 * Tethered High - phone controller
 *
 * Sections
 *   1. Settings
 *   2. VirtualJoystick   floating analog stick (native touch events)
 *   3. ActionButtons     five radial buttons with multi-touch hit testing
 *   4. InputSender       delta check + rate limit in front of the connection
 *   5. Links             AirConsole / phone preview or mobile overlay / solo
 *   6. Hud               badge, HP bar, cooldown ring
 *   7. Start-up
 *
 * Message sent to the screen ("in"):
 *   q  packet number (0-65535), lets the screen drop late packets
 *   x  right is +1, left is -1
 *   y  up / forward is +1, down / back is -1
 *   b  bitmask of held buttons: jump 1, grab 2, punch 4, special 8, use 16
 *   c  press counters [jump, grab, punch, special, use] (0-255). A tap that starts
 *      and ends between two packets still raises its counter, so no tap is lost.
 * The captain's phone also sends { t: 'view', d: 1 or -1 } to turn the camera.
 * Any phone sends { t: 'emote', e: name } and { t: 'pause' }.
 */
(function () {
  'use strict';

  // ---------------------------------------------------------------- 1. Settings

  const ACTIONS = ['jump', 'grab', 'punch', 'special', 'use'];

  const STICK = {
    engageZone: 0.16,   // tilt needed before a resting thumb counts as movement
    holdZone: 0.07,     // smaller deadzone once moving, so fine control stays smooth
    followAt: 1.3       // the base trails the thumb past this many radii
  };

  // AirConsole allows 25 messages per second between two devices and queues the
  // excess, which players feel as growing lag. 23 is the hard cap here: the stick
  // uses up to 20, the rest is headroom so button presses leave immediately.
  const NET = {
    maxPerSecond: 23,
    stickIntervalMs: 50,
    minDelta: 0.02,
    heartbeatMs: 1000
  };

  const BUZZ = { jump: 14, grab: 22, punch: 18, special: 34, use: 20 };

  const params = new URLSearchParams(window.location.search);
  const framed = window.parent !== window;
  const isPreview = framed && params.has('preview');
  // Mobile app: the same controls lie over the game on the same phone.
  const isOverlay = framed && params.has('overlay');
  if (isOverlay) document.documentElement.classList.add('overlay');

  const byId = (id) => document.getElementById(id);
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const round3 = (v) => Math.round(v * 1000) / 1000 || 0; // "|| 0" also removes -0

  // --------------------------------------------------------- 2. VirtualJoystick

  class VirtualJoystick {
    constructor(zone, onChange) {
      this.zone = zone;
      this.onChange = onChange;
      this.stick = byId('stick');
      this.nub = byId('stickNub');
      this.tether = byId('stickTether');

      this.x = 0;
      this.y = 0;
      this.radius = 65;
      this.touchId = null;
      this.moving = false;
      this.baseX = 0;
      this.baseY = 0;
      this.rect = zone.getBoundingClientRect();

      const passive = { passive: false };
      zone.addEventListener('touchstart', (e) => this.onTouchStart(e), passive);
      zone.addEventListener('touchmove', (e) => this.onTouchMove(e), passive);
      zone.addEventListener('touchend', (e) => this.onTouchEnd(e), passive);
      zone.addEventListener('touchcancel', (e) => this.onTouchEnd(e), passive);

      // Mouse support so the controller can be tried on a desktop.
      zone.addEventListener('mousedown', (e) => {
        if (e.button !== 0 || this.touchId !== null) return;
        e.preventDefault();
        this.begin('mouse', e.clientX, e.clientY);
      });
      window.addEventListener('mousemove', (e) => {
        if (this.touchId === 'mouse') this.move(e.clientX, e.clientY);
      });
      window.addEventListener('mouseup', () => {
        if (this.touchId === 'mouse') this.release();
      });
    }

    resize() {
      this.rect = this.zone.getBoundingClientRect();
      this.radius = clamp(Math.min(this.rect.width, this.rect.height) * 0.24, 42, 92);
      document.documentElement.style.setProperty('--stick', this.radius * 2 + 'px');
    }

    onTouchStart(e) {
      e.preventDefault();
      if (this.touchId !== null) return;
      const t = e.changedTouches[0];
      this.begin(t.identifier, t.clientX, t.clientY);
    }

    onTouchMove(e) {
      e.preventDefault();
      const t = this.findTouch(e.changedTouches);
      if (t) this.move(t.clientX, t.clientY);
    }

    onTouchEnd(e) {
      e.preventDefault();
      if (this.findTouch(e.changedTouches)) this.release();
    }

    findTouch(list) {
      for (let i = 0; i < list.length; i++) {
        if (list[i].identifier === this.touchId) return list[i];
      }
      return null;
    }

    begin(id, clientX, clientY) {
      this.touchId = id;
      this.moving = false;
      this.baseX = clientX - this.rect.left;
      this.baseY = clientY - this.rect.top;
      this.zone.classList.add('active');
      this.move(clientX, clientY);
    }

    move(clientX, clientY) {
      const px = clientX - this.rect.left;
      const py = clientY - this.rect.top;
      let dx = px - this.baseX;
      let dy = py - this.baseY;
      let dist = Math.sqrt(dx * dx + dy * dy);

      // Let the base trail a thumb that has wandered off, so reversing direction
      // responds at once.
      const leash = this.radius * STICK.followAt;
      if (dist > leash) {
        const pull = (dist - leash) / dist;
        this.baseX += dx * pull;
        this.baseY += dy * pull;
        dx = px - this.baseX;
        dy = py - this.baseY;
        dist = leash;
      }

      const tilt = Math.min(1, dist / this.radius);
      const zone = this.moving ? STICK.holdZone : STICK.engageZone;
      this.moving = tilt > zone;

      let x = 0;
      let y = 0;
      if (this.moving) {
        // Rescale so output starts near 0 at the deadzone edge and reaches 1 at the rim.
        const strength = (tilt - STICK.holdZone) / (1 - STICK.holdZone);
        x = (dx / dist) * strength;
        y = (-dy / dist) * strength; // screen pixels grow downward; forward is +1
      }

      this.draw(dx, dy, dist, tilt);
      this.set(x, y);
    }

    release() {
      this.touchId = null;
      this.moving = false;
      this.zone.classList.remove('active');
      this.set(0, 0);
    }

    set(x, y) {
      x = round3(clamp(x, -1, 1));
      y = round3(clamp(y, -1, 1));
      if (x === this.x && y === this.y) return;
      this.x = x;
      this.y = y;
      this.onChange();
    }

    draw(dx, dy, dist, tilt) {
      const reach = Math.min(dist, this.radius);
      const k = dist > 0 ? reach / dist : 0;
      const angle = Math.atan2(dy, dx);
      const color = tilt < 0.6 ? '#4fe0f5' : tilt < 0.95 ? '#ffc93c' : '#ff7a6b';
      this.stick.style.transform = 'translate(' + this.baseX + 'px,' + this.baseY + 'px)';
      this.nub.style.transform = 'translate(' + dx * k + 'px,' + dy * k + 'px)';
      this.tether.style.transform = 'rotate(' + angle + 'rad) scaleX(' + reach / 100 + ')';
      this.stick.style.setProperty('--tension', color);
    }
  }

  // ----------------------------------------------------------- 3. ActionButtons

  class ActionButtons {
    constructor(zone, onChange, onPress) {
      this.zone = zone;
      this.onChange = onChange;
      this.onPress = onPress;
      this.counts = ACTIONS.map(() => 0);
      this.mask = 0;
      this.touches = new Map(); // touch identifier -> button index
      this.buttons = ACTIONS.map((name) => ({
        el: zone.querySelector('[data-action="' + name + '"]'),
        cx: 0,
        cy: 0
      }));
      this.size = 110;

      const passive = { passive: false };
      zone.addEventListener('touchstart', (e) => {
        e.preventDefault();
        for (let i = 0; i < e.changedTouches.length; i++) {
          const t = e.changedTouches[i];
          this.down(t.identifier, t.clientX, t.clientY);
        }
      }, passive);
      zone.addEventListener('touchmove', (e) => {
        e.preventDefault();
        for (let i = 0; i < e.changedTouches.length; i++) {
          const t = e.changedTouches[i];
          this.slide(t.identifier, t.clientX, t.clientY);
        }
      }, passive);
      const end = (e) => {
        e.preventDefault();
        for (let i = 0; i < e.changedTouches.length; i++) this.up(e.changedTouches[i].identifier);
      };
      zone.addEventListener('touchend', end, passive);
      zone.addEventListener('touchcancel', end, passive);

      zone.addEventListener('mousedown', (e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        this.down('mouse', e.clientX, e.clientY);
      });
      window.addEventListener('mousemove', (e) => {
        if (this.touches.has('mouse')) this.slide('mouse', e.clientX, e.clientY);
      });
      window.addEventListener('mouseup', () => this.up('mouse'));
    }

    // Ring of five, sized from the space available, so the buttons stay as large
    // as possible on every phone.
    resize() {
      const rect = this.zone.getBoundingClientRect();
      const span = Math.min(rect.width, rect.height, 380);
      const offset = span * 0.325;
      this.size = span * 0.35;
      document.documentElement.style.setProperty('--btn', this.size + 'px');
      // Jump and grab sit where the thumb rests, special at the top.
      const spots = {};
      ['special', 'punch', 'jump', 'grab', 'use'].forEach((name, i) => {
        const a = i / 5 * Math.PI * 2;
        spots[name] = [Math.sin(a), -Math.cos(a) + 0.095];
      });
      const midX = rect.left + rect.width / 2;
      const midY = rect.top + rect.height / 2 - 3; // 3px balances the button's lower edge
      this.buttons.forEach((b, i) => {
        const spot = spots[ACTIONS[i]];
        const ox = spot[0] * offset;
        const oy = spot[1] * offset;
        b.el.style.left = ox + 'px';
        b.el.style.top = oy - 3 + 'px';
        b.cx = midX + ox;
        b.cy = midY + oy;
      });
    }

    // Closest button whose centre lies within "reach" button radii, or -1.
    hit(clientX, clientY, reach) {
      let best = -1;
      let bestDist = (this.size / 2) * reach;
      this.buttons.forEach((b, i) => {
        const d = Math.hypot(clientX - b.cx, clientY - b.cy);
        if (d <= bestDist) { best = i; bestDist = d; }
      });
      return best;
    }

    down(id, clientX, clientY) {
      const index = this.hit(clientX, clientY, 1.4); // forgiving when not looking
      if (index < 0) return;
      this.touches.set(id, index);
      this.press(index);
      this.refresh();
    }

    // A thumb can roll onto a neighbouring button. Drifting off into empty space
    // keeps the current one held, so GRAB is never dropped by accident.
    slide(id, clientX, clientY) {
      const current = this.touches.get(id);
      if (current === undefined) return;
      const next = this.hit(clientX, clientY, 0.9);
      if (next < 0 || next === current) return;
      this.touches.set(id, next);
      this.press(next);
      this.refresh();
    }

    up(id) {
      if (this.touches.delete(id)) this.refresh();
    }

    releaseAll() {
      this.touches.clear();
      this.refresh();
    }

    press(index) {
      this.counts[index] = (this.counts[index] + 1) & 255;
      this.onPress(ACTIONS[index]);
    }

    refresh() {
      let mask = 0;
      this.touches.forEach((index) => { mask |= 1 << index; });
      this.mask = mask;
      this.buttons.forEach((b, i) => b.el.classList.toggle('pressed', (mask & (1 << i)) !== 0));
      this.onChange();
    }
  }

  // ------------------------------------------------------------- 4. InputSender

  class InputSender {
    constructor(read, transmit) {
      this.read = read;           // returns { x, y, b, c }
      this.transmit = transmit;   // sends one object to the screen
      this.last = { x: 0, y: 0, b: 0, c: ACTIONS.map(() => 0) };
      this.lastAt = -Infinity;
      this.sentAt = [];           // send times inside the last second
      this.seq = 0;
      this.timer = null;
      this.enabled = false;
      setInterval(() => {
        if (performance.now() - this.lastAt >= NET.heartbeatMs * 0.9) this.pump(true);
      }, NET.heartbeatMs);
    }

    // Introduces this phone. Tells the screen where the counters start.
    hello() {
      const now = performance.now();
      this.enabled = true;
      this.last = this.read();
      this.sentAt.push(now);
      this.transmit({ t: 'hello', q: this.seq, c: this.last.c });
    }

    // Anything that is not stick or buttons. Counts towards the same limit.
    extra(msg) {
      if (!this.enabled || this.sentAt.length >= NET.maxPerSecond) return;
      this.sentAt.push(performance.now());
      this.transmit(msg);
    }

    pump(force) {
      if (!this.enabled) return;
      const now = performance.now();
      const next = this.read();
      const last = this.last;

      const buttonsChanged = next.b !== last.b || next.c.some((n, i) => n !== last.c[i]);
      const stopped = next.x === 0 && next.y === 0 && (last.x !== 0 || last.y !== 0);
      const moved = stopped ||
        Math.abs(next.x - last.x) >= NET.minDelta ||
        Math.abs(next.y - last.y) >= NET.minDelta;
      if (!buttonsChanged && !moved && !force) return;

      while (this.sentAt.length && now - this.sentAt[0] >= 1000) this.sentAt.shift();

      // Button changes and stick releases skip the stick pacing but never the cap.
      let wait = buttonsChanged || stopped ? 0 : this.lastAt + NET.stickIntervalMs - now;
      if (this.sentAt.length >= NET.maxPerSecond) {
        wait = Math.max(wait, this.sentAt[0] + 1000 - now);
      }
      if (wait > 0) {
        clearTimeout(this.timer);
        this.timer = setTimeout(() => this.pump(false), Math.ceil(wait));
        return;
      }

      clearTimeout(this.timer);
      this.seq = (this.seq + 1) & 65535;
      this.last = next;
      this.lastAt = now;
      this.sentAt.push(now);
      this.transmit({ t: 'in', q: this.seq, x: next.x, y: next.y, b: next.b, c: next.c });
    }
  }

  // ------------------------------------------------------------------- 5. Links
  // Every link offers send(message) and calls onOpen / onMessage.

  // Real play: the phone is inside the AirConsole page.
  function createAirConsoleLink(handlers) {
    const ac = new AirConsole({ orientation: AirConsole.ORIENTATION_LANDSCAPE });
    ac.onReady = () => handlers.onOpen();
    ac.onMessage = (from, data) => {
      if (from === AirConsole.SCREEN) handlers.onMessage(data);
    };
    return {
      send: (msg) => ac.message(AirConsole.SCREEN, msg),
      vibrate: (ms) => ac.vibrate(ms)
    };
  }

  // Local test mode: screen.html shows this page in an iframe.
  function createPreviewLink(handlers) {
    window.addEventListener('message', (e) => {
      if (e.source !== window.parent || !e.data || !e.data.tetheredHigh) return;
      handlers.onMessage(e.data.tetheredHigh);
    });
    setTimeout(handlers.onOpen, 0);
    return { send: (msg) => window.parent.postMessage({ tetheredHigh: msg }, '*') };
  }

  // controller.html opened on its own: answer locally so every part can be tried.
  function createSoloLink(handlers) {
    let special = 0;
    let readyAt = 0;
    setTimeout(() => {
      handlers.onOpen();
      handlers.onMessage({
        t: 'state', slot: 0, name: 'Solo preview', color: '#ff9f43',
        hp: 100, max: 100, skill: 'Dash Burst', char: 'rika', captain: true, cd: [0, 0]
      });
    }, 0);
    return {
      send: (msg) => {
        if (!msg.c || msg.c[3] === special) return;
        special = msg.c[3];
        if (msg.t !== 'in' || performance.now() < readyAt) return;
        readyAt = performance.now() + 10000;
        handlers.onMessage({ t: 'state', cd: [10000, 10000] });
      }
    };
  }

  // --------------------------------------------------------------------- 6. Hud

  class Hud {
    constructor() {
      this.special = document.querySelector('[data-action="special"]');
      this.ring = byId('cooldownFill');
      this.time = byId('cooldownTime');
      this.ringLength = 2 * Math.PI * 45;
      this.ring.style.strokeDasharray = this.ringLength;
      this.cooldownEnd = 0;
      this.cooldownTotal = 0;
      this.ticking = false;
      this.tick = this.tick.bind(this);
      this.hp = 100;
      this.max = 100;
      this.character = '';
      this.mood = 'calm';
    }

    // Applies whichever fields the screen included.
    apply(s) {
      if (typeof s.slot === 'number') byId('badge').textContent = 'P' + (s.slot + 1);
      if (typeof s.name === 'string') byId('playerName').textContent = s.name;
      if (typeof s.color === 'string') document.documentElement.style.setProperty('--player', s.color);
      if (typeof s.skill === 'string') byId('specialLabel').textContent = s.skill;
      if (typeof s.use === 'string') byId('useLabel').textContent = s.use;
      if (typeof s.captain === 'boolean') byId('viewButtons').hidden = !s.captain;
      if (typeof s.mood === 'string') this.mood = s.mood;
      if (typeof s.char === 'string') this.character = s.char;
      if (typeof s.char === 'string' || typeof s.mood === 'string') this.setCharacter(this.character);
      if (typeof s.note === 'string') this.notice(s.note, s.fill);
      if (typeof s.max === 'number' && s.max > 0) this.max = s.max;
      if (typeof s.hp === 'number') this.setHp(s.hp);
      if (Array.isArray(s.cd)) this.setCooldown(s.cd[0], s.cd[1]);
      if (Array.isArray(s.pw)) this.setPower(String(s.pw[0] || ''), Number(s.pw[1]) || 0);
      if (typeof s.paused === 'boolean') byId('paused').hidden = !s.paused;
      if (typeof s.tries === 'number') this.setTries(s.tries);
    }

    // Hearts for the team's tries on this stage. Below 0: no limit, nothing shown.
    setTries(n) {
      const el = byId('tries'), left = clamp(Math.round(n), -1, 3);
      el.hidden = left < 0;
      el.textContent = left < 0 ? '' : '\u2665'.repeat(left) + '\u2661'.repeat(3 - left);
      el.setAttribute('aria-label', left < 0 ? '' : left + ' tries left');
      el.classList.toggle('last', left === 1);
    }

    // Power-up from a chest, with the seconds it still lasts.
    setPower(name, ms) {
      const el = byId('powerUp');
      clearInterval(this.powerTimer);
      this.powerEnd = performance.now() + ms;
      el.hidden = !name || ms <= 0;
      if (el.hidden) return;
      const show = () => {
        const left = Math.ceil((this.powerEnd - performance.now()) / 1000);
        if (left <= 0) { el.hidden = true; clearInterval(this.powerTimer); return; }
        el.textContent = name + ' ' + left + 's';
      };
      show();
      this.powerTimer = setInterval(show, 500);
    }

    setCharacter(id) {
      const who = TetheredHigh.characterById(id);
      const box = byId('portrait');
      box.hidden = !who;
      if (!who) { this.pictured = ''; return; }
      byId('playerName').textContent = who.name;
      if (isOverlay) return;                       // the game behind the buttons shows it
      const said = getComputedStyle(document.documentElement).getPropertyValue('--player').trim();
      const color = /^#[0-9a-f]{6}$/i.test(said) ? said : '#a9b4d0', key = who.id + color + this.mood;
      if (key === this.pictured) return;
      this.pictured = key;
      // The 3D picture, or the drawing on a phone without WebGL. Both come from our own
      // character list, never from the message.
      let canvas = box.querySelector('canvas');
      if (!canvas) {
        box.innerHTML = '<canvas width="96" height="96"></canvas>';
        canvas = box.firstChild;
      }
      if (!TetheredHigh.phonePortrait(canvas, who, color, this.mood)) box.innerHTML = TetheredHigh.portrait(who, color, this.mood);
    }

    setHp(hp) {
      this.hp = clamp(hp, 0, this.max);
      const part = this.hp / this.max;
      const fill = byId('hpFill');
      fill.style.transform = byId('hpLag').style.transform = 'scaleX(' + part + ')';
      fill.classList.toggle('mid', part <= 0.6 && part > 0.3);
      fill.classList.toggle('low', part <= 0.3);
      byId('hpValue').textContent = Math.round(this.hp);
      byId('hpMax').textContent = this.max;
      byId('hpBar').setAttribute('aria-valuenow', Math.round(part * 100));
    }

    setCooldown(remaining, total) {
      this.cooldownTotal = total;
      this.cooldownEnd = performance.now() + remaining;
      if (remaining > 0 && !this.ticking) {
        this.ticking = true;
        this.special.classList.remove('ready');
        this.special.classList.add('cooling');
        this.tick();
      }
    }

    tick() {
      const left = this.cooldownEnd - performance.now();
      if (left <= 0) {
        this.ticking = false;
        this.special.classList.remove('cooling');
        this.special.classList.add('ready');
        return;
      }
      // The ring fills up as the skill recharges.
      this.ring.style.strokeDashoffset = this.ringLength * (left / this.cooldownTotal);
      const text = String(Math.ceil(left / 1000));
      if (this.time.textContent !== text) this.time.textContent = text;
      requestAnimationFrame(this.tick);
    }

    notice(text, fill) {
      const el = byId('notice');
      byId('noticeText').textContent = text || '';
      byId('noticeFill').style.transform = 'scaleX(' + clamp(Number(fill) || 0, 0, 1) + ')';
      el.hidden = !text;
    }
  }

  // ---------------------------------------------------------------- 7. Start-up

  const hud = new Hud();
  let sender = null;
  let link = null;

  // Haptics: remembered per phone, silently ignored where unsupported (iOS Safari).
  const haptics = {
    on: true,
    buzz(ms) {
      if (!this.on) return;
      if (link && link.vibrate) link.vibrate(ms);
      else if (navigator.vibrate) navigator.vibrate(ms);
    },
    show() {
      byId('hapticToggle').setAttribute('aria-pressed', String(this.on));
    }
  };
  try { haptics.on = localStorage.getItem('th-haptics') !== 'off'; } catch (err) { /* storage blocked */ }
  haptics.show();

  const changed = () => { if (sender) sender.pump(false); };
  const joystick = new VirtualJoystick(byId('stickZone'), changed);
  const buttons = new ActionButtons(byId('buttonZone'), changed, (name) => haptics.buzz(BUZZ[name]));

  byId('hapticToggle').addEventListener('click', () => {
    haptics.on = !haptics.on;
    haptics.show();
    haptics.buzz(30);
    try { localStorage.setItem('th-haptics', haptics.on ? 'on' : 'off'); } catch (err) { /* storage blocked */ }
  });

  document.querySelectorAll('[data-view]').forEach((b) => b.addEventListener('click', () => {
    haptics.buzz(12);
    sender.extra({ t: 'view', d: Number(b.dataset.view) });
  }));

  // Emotes: the face button opens six of them over the play area. One tap sends.
  const emotes = byId('emotes'), emoteToggle = byId('emoteToggle');
  let emoteTimer = 0;
  function showEmotes(on) {
    emotes.hidden = !on;
    emoteToggle.setAttribute('aria-expanded', String(on));
    clearTimeout(emoteTimer);
    if (on) emoteTimer = setTimeout(() => showEmotes(false), 5000);
  }
  Object.keys(TetheredHigh.emotes).forEach((id) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.setAttribute('aria-label', TetheredHigh.emotes[id].name);
    b.innerHTML = TetheredHigh.emoteIcon(id) + '<span></span>';
    b.lastChild.textContent = TetheredHigh.emotes[id].name;
    b.addEventListener('click', () => {
      haptics.buzz(16);
      sender.extra({ t: 'emote', e: id });
      showEmotes(false);
    });
    emotes.appendChild(b);
  });
  emoteToggle.addEventListener('click', () => { haptics.buzz(12); showEmotes(emotes.hidden); });
  byId('pauseButton').addEventListener('click', () => { haptics.buzz(20); showEmotes(false); sender.extra({ t: 'pause' }); });

  function releaseEverything() {
    joystick.release();
    buttons.releaseAll();
  }

  // Positions are cached so that touch handling never forces a layout.
  function layout() {
    joystick.resize();
    buttons.resize();
  }
  function relayout() {
    releaseEverything();
    layout();
  }

  const handlers = {
    onOpen: () => sender.hello(),
    onMessage: (msg) => {
      if (!msg || typeof msg !== 'object') return;
      if (msg.t === 'state') {
        if (typeof msg.slot === 'number') hud.notice(''); // a full state replaces old notes
        hud.apply(msg);
      }
      else if (msg.t === 'buzz') haptics.buzz(clamp(Number(msg.ms) || 0, 0, 1000));
      else if (msg.t === 'full') hud.notice('This room already has 4 players. You will join when a spot opens.');
    }
  };

  sender = new InputSender(
    () => ({ x: joystick.x, y: joystick.y, b: buttons.mask, c: buttons.counts.slice() }),
    (msg) => link.send(msg)
  );

  if (isPreview || isOverlay) link = createPreviewLink(handlers);
  else if (framed && typeof AirConsole !== 'undefined') link = createAirConsoleLink(handlers);
  else link = createSoloLink(handlers);

  layout();
  window.addEventListener('resize', relayout);
  window.addEventListener('load', layout);
  window.addEventListener('blur', releaseEverything);
  document.addEventListener('visibilitychange', () => { if (document.hidden) releaseEverything(); });
  document.addEventListener('contextmenu', (e) => e.preventDefault());
  // Stops iOS page bounce and pinch zoom. The HUD keeps its normal taps.
  document.addEventListener('touchmove', (e) => { if (e.cancelable) e.preventDefault(); }, { passive: false });
  document.addEventListener('gesturestart', (e) => e.preventDefault());
})();
