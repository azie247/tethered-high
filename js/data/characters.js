/*
 * Tethered High - the 14 students
 *
 * Shared by the TV and the phone: both draw the same portrait from "look".
 *
 * Every student has four stats from 1 to 5: damage, speed, jump and health. They add
 * up to 12 for everybody, so nobody is simply better. TH.stats turns a level into the
 * real number. Level 1 in speed and jump is the pace the stages were measured with,
 * so no student is ever too slow or jumps too short for a stage.
 *
 * "kind" is the part a student plays in the team, with one perk each (TH.kinds).
 * cooldown is in seconds. The behaviour of each skill lives in js/game/skills.js.
 */
(function () {
  'use strict';

  const TH = window.TetheredHigh = window.TetheredHigh || {};

  const look = (hair, style, skin, eyes, extra) =>
    Object.assign({ hair: hair, style: style, skin: skin, eyes: eyes, skirt: false, wear: '' }, extra);

  const SKIRT = { skirt: true };
  const girl = (wear) => Object.assign({ wear: wear }, SKIRT);

  // What a stat level means in play. Index 0 is level 1.
  TH.stats = {
    damage: [7, 9, 11, 13, 16],              // points per punch on the big ones
    speed: [1, 1.03, 1.06, 1.09, 1.12],      // share of the base run speed
    jump: [1, 1.03, 1.06, 1.09, 1.12],       // share of the base take-off speed
    health: [80, 90, 100, 115, 130]          // HP
  };
  TH.statNames = [['damage', 'Damage'], ['speed', 'Speed'], ['jump', 'Jump'], ['health', 'Health']];
  TH.statOf = (character, name) => TH.stats[name][character.stats[name] - 1];

  TH.kinds = {
    tank: { name: 'Tank', color: '#5c8fe0', perk: 'Hard to push around: half the knockback.' },
    support: { name: 'Support', color: '#4fbf7a', perk: 'Revives a teammate in 2 seconds, back at 50 HP.' },
    damage: { name: 'Damage Dealer', color: '#e0574f', perk: 'Combo: every third punch in a row hits twice as hard.' },
    slayer: { name: 'Task Slayer', color: '#e0a23c', perk: 'Heavy things do not slow them, and they haul the rope faster.' }
  };

  const stats = (damage, speed, jump, health) => ({ damage: damage, speed: speed, jump: jump, health: health });

  TH.characters = [
    {
      kind: 'support', stats: stats(2, 3, 3, 4),
      id: 'aika', name: 'Aika', role: 'Student Council President', skill: 'sync_pulse', skillName: 'Sync Pulse', cooldown: 12,
      about: 'Teammates who jump inside her ring go 25% higher.',
      how: 'Teammates: jump inside the ring.',
      story: 'She only came to check the festival budget and was pulled in first.',
      look: look('#2b2f4f', 'long', '#ffdcc0', '#6b3fa0', girl('armband'))
    },
    {
      kind: 'support', stats: stats(1, 4, 3, 4),
      id: 'mina', name: 'Mina', role: 'Nurse Assistant', skill: 'first_aid', skillName: 'First-Aid Aura', cooldown: 18,
      about: 'Restores 20 HP to the nearest injured teammate, or herself.',
      how: 'Best when someone is hurt.',
      story: 'Her first-aid pouch goes everywhere she does, lava included.',
      look: look('#e58fa8', 'bob', '#ffe0cc', '#b0476a', girl('cross'))
    },
    {
      kind: 'slayer', stats: stats(2, 5, 3, 2),
      id: 'rika', name: 'Rika', role: 'Track & Field Ace', skill: 'dash', skillName: 'Dash Burst', cooldown: 10,
      about: 'A quick burst of speed in the stick direction.',
      how: 'Point the stick first.',
      story: 'She was one sprint away from the school record when the portal opened.',
      look: look('#d9572b', 'ponytail', '#f3c096', '#8a3b12', girl('headband'))
    },
    {
      kind: 'slayer', stats: stats(3, 4, 3, 2),
      id: 'sora', name: 'Sora', role: 'Robotics Club', skill: 'elastic_lock', skillName: 'Elastic Lock', cooldown: 14,
      about: 'Turns her tethers into rigid beams for 3 seconds.',
      how: 'Good for steady swings over a gap.',
      story: 'The first to work out how the tether bends to a circuit.',
      look: look('#3fa7a0', 'bob', '#ffd9b8', '#1f6f8f', girl('goggles'))
    },
    {
      kind: 'slayer', stats: stats(1, 4, 5, 2),
      id: 'hana', name: 'Hana', role: 'Art Club', skill: 'chalk_step', skillName: 'Chalk Step', cooldown: 15,
      about: 'In the air, draws a platform under her feet for 3 seconds.',
      how: 'Use it in the air.',
      story: 'She carries a worn paintbrush and notices every safe landing.',
      look: look('#a78bd6', 'twintails', '#ffe3cf', '#5d4a9c', girl('beret'))
    },
    {
      kind: 'tank', stats: stats(3, 2, 3, 4),
      id: 'yuki', name: 'Yuki', role: 'Volleyball Captain', skill: 'mega_toss', skillName: 'Mega Toss', cooldown: 12,
      about: 'Hold GRAB beside a teammate, then throw them far and high.',
      how: 'Hold GRAB beside a teammate first.',
      story: 'No classmate hits the floor while she can still dive.',
      look: look('#f2d06b', 'bun', '#f6c9a0', '#2f7f5f', girl('kneepads'))
    },
    {
      kind: 'support', stats: stats(2, 3, 4, 3),
      id: 'chloe', name: 'Chloe', role: 'Music Club Guitarist', skill: 'tempo_wave', skillName: 'Tempo Wave', cooldown: 15,
      about: 'Slows nearby hazards and patrol bots by 30% for 3 seconds.',
      how: 'Use it near bots and traps.',
      story: 'She hears moving traps as drum beats.',
      look: look('#7a3f8f', 'long', '#e0ac82', '#3b2a63', girl('headphones'))
    },
    {
      kind: 'tank', stats: stats(4, 1, 2, 5),
      id: 'kenji', name: 'Kenji', role: 'Kendo Club Captain', skill: 'iron_anchor', skillName: 'Iron Anchor', cooldown: 10,
      about: 'For 4 seconds, nothing can move him while he holds GRAB.',
      how: 'Then hold GRAB.',
      story: 'He insists on crossing every shaky platform first.',
      look: look('#22242f', 'swept', '#eebb8e', '#3a2a20', { wear: 'headband' })
    },
    {
      kind: 'damage', stats: stats(4, 2, 5, 1),
      id: 'leo', name: 'Leo', role: 'Basketball Varsity', skill: 'double_hop', skillName: 'Double Hop', cooldown: 12,
      about: 'One extra jump in mid-air.',
      how: 'Use it in the air.',
      story: 'Loud, playful, and always there for the last-second jump.',
      look: look('#e8b23c', 'spiky', '#c98b5e', '#5a3517', { wear: 'sweatband' })
    },
    {
      kind: 'damage', stats: stats(5, 3, 2, 2),
      id: 'toby', name: 'Toby', role: 'Class Clown', skill: 'power_shove', skillName: 'Power Shove', cooldown: 10,
      about: 'A punch with twice the force. Great on crates and bots.',
      how: 'Face a crate or a bot.',
      story: 'He thought it was the best game ever, until he looked for the pause button.',
      look: look('#b8402f', 'spiky', '#ffd3ad', '#3d7a3a', { wear: 'cap' })
    },
    {
      kind: 'support', stats: stats(1, 3, 4, 4),
      id: 'ren', name: 'Ren', role: 'Science Club', skill: 'low_g', skillName: 'Low-G Bubble', cooldown: 16,
      about: 'Low gravity around him for 3 seconds.',
      how: 'Then jump together.',
      story: 'He is still correcting the gravity constant in his notebook.',
      look: look('#4a5d3a', 'swept', '#ffddbf', '#34507a', { wear: 'glasses' })
    },
    {
      kind: 'tank', stats: stats(3, 1, 3, 5),
      id: 'marco', name: 'Marco', role: 'Cooking Club Chef', skill: 'snack_drop', skillName: 'Snack Drop', cooldown: 20,
      about: 'Drops a bento that heals 15 HP for the first hurt student to reach it.',
      how: 'Walk over the bento when hurt.',
      story: 'He packed snacks for the festival. All of them.',
      look: look('#6b4226', 'short', '#d9a074', '#4a2c17', { wear: 'chefhat' })
    },
    {
      kind: 'slayer', stats: stats(2, 4, 4, 2),
      id: 'jiro', name: 'Jiro', role: 'Quiet Skater', skill: 'magnetic_grip', skillName: 'Magnetic Grip', cooldown: 12,
      about: 'For 3 seconds, catches nearby ledges by himself.',
      how: 'Use it near a ledge in the air.',
      story: 'He learned balance behind the gym and rarely mentions it.',
      look: look('#5a6072', 'short', '#f0c6a0', '#46586e', { wear: 'beanie' })
    },
    {
      kind: 'damage', stats: stats(4, 3, 3, 2),
      id: 'ethan', name: 'Ethan', role: 'Photography Club', skill: 'flash_stun', skillName: 'Flash Stun', cooldown: 14,
      about: 'A camera flash that freezes nearby bots and traps for 3 seconds.',
      how: 'Use it near bots and traps.',
      story: 'He takes pictures because nobody back home will believe this.',
      look: look('#8a5a34', 'swept', '#ffd8b4', '#2e6b8f', { wear: 'camera' })
    }
  ];

  TH.characterById = (id) => TH.characters.find((c) => c.id === id) || null;

  // Moods. The 3D faces (studentModel.js) and the portraits below read the same list.
  //   eyes: open, half, wide, smile, shut, squeeze, cross, spiral
  //   mouth: smile, grin, flat, wave, oh, teeth, cry
  //   slant: brows, above 0 cross, below 0 worried. lift moves them up.
  TH.moods = {
    calm: { eyes: 'open', mouth: 'smile' },
    blink: { eyes: 'shut', mouth: 'smile' },
    happy: { eyes: 'smile', mouth: 'grin', lift: 0.012, blush: true },
    effort: { eyes: 'half', mouth: 'teeth', slant: 1.1, lift: -0.028, sweat: true },
    hurt: { eyes: 'squeeze', mouth: 'cry', slant: -0.9, tears: true },
    scared: { eyes: 'wide', mouth: 'oh', slant: -1.1, lift: 0.02, sweat: true },
    tired: { eyes: 'half', mouth: 'wave', slant: -1, sweat: true },
    dizzy: { eyes: 'spiral', mouth: 'wave', slant: -0.5 },
    ko: { eyes: 'cross', mouth: 'wave', slant: -0.6 },
    laugh: { eyes: 'squeeze', mouth: 'grin', lift: 0.014, blush: true },
    angry: { eyes: 'half', mouth: 'teeth', slant: 1.5, lift: -0.03 },
    puzzled: { eyes: 'wide', mouth: 'flat', slant: -0.5, lift: 0.022 }
  };

  // Emotes: a bubble over the head, a face and a sound. Sent from the phone by name.
  TH.emotes = {
    laugh: { name: 'Laugh', mood: 'laugh' },
    angry: { name: 'Angry', mood: 'angry' },
    thanks: { name: 'Thanks', mood: 'happy' },
    what: { name: 'Question', mood: 'puzzled' },
    help: { name: 'Help', mood: 'scared' },
    cheer: { name: 'Nice', mood: 'happy' }
  };

  // Icon of an emote as SVG. Drawn here so the TV and the phone show the same one.
  TH.emoteIcon = (id) => {
    const ink = '#2a2238', face = (fill) => '<circle cx="24" cy="24" r="20" fill="' + fill + '" stroke="' + ink + '" stroke-width="2.6"/>';
    const line = (d, w, c) => '<path d="' + d + '" fill="none" stroke="' + (c || ink) + '" stroke-width="' + (w || 3) + '" stroke-linecap="round" stroke-linejoin="round"/>';
    const art = {
      laugh: face('#ffd23c') + line('M11 19l7 3-7 3M37 19l-7 3 7 3') + '<path d="M13 29h22q-2 11-11 11t-11-11z" fill="' + ink + '"/><path d="M17 36q7-4 14 0-3 4-7 4t-7-4z" fill="#ff7a7a"/>' +
        '<path d="M6 27q-4 6 0 8 4-2 0-8zM42 27q4 6 0 8-4-2 0-8z" fill="#7fd4ff" stroke="#fff" stroke-width="1"/>',
      angry: face('#ff6a4f') + line('M11 15l9 5M37 15l-9 5', 3.4) + '<circle cx="16" cy="23" r="2.6" fill="' + ink + '"/><circle cx="32" cy="23" r="2.6" fill="' + ink + '"/>' +
        '<rect x="14" y="30" width="20" height="8" rx="3" fill="#fff" stroke="' + ink + '" stroke-width="2.4"/>' + line('M19 30v8M24 30v8M29 30v8', 1.6) + line('M38 5l4 3-4 3M42 4l3 5', 2.2, '#b3261e'),
      thanks: face('#ffd23c') + line('M11 21q4-5 8 0M29 21q4-5 8 0') + line('M15 30q9 8 18 0') +
        '<path d="M36 33c-3-5 3-8 5-4 2-4 8-1 5 4q-2 3-5 5-3-2-5-5z" fill="#ff5d7a" stroke="' + ink + '" stroke-width="2"/><ellipse cx="13" cy="28" rx="3.4" ry="2" fill="#ff8580" opacity=".7"/>',
      what: face('#8fd0ff') + line('M17 19q1-8 8-7 6 1 5 7-1 3-4 5-2 1-2 5', 4.2) + '<circle cx="24" cy="36" r="2.8" fill="' + ink + '"/>',
      help: face('#ffffff') + line('M24 10v17', 5.5, '#e0362f') + '<circle cx="24" cy="35" r="3.4" fill="#e0362f"/>' + line('M3 14l5 4M45 14l-5 4M2 26h5M46 26h-5', 2.4, '#e0362f'),
      cheer: face('#a5e65a') + '<path d="M17 23v13h4V23zM21 24c4-2 4-8 6-11 3 0 4 3 3 7l-1 3h6q3 1 2 4l-2 8q-1 2-4 2H21z" fill="#fff" stroke="' + ink + '" stroke-width="2.4" stroke-linejoin="round"/>'
    };
    return '<svg viewBox="0 0 48 48" aria-hidden="true">' + (art[id] || '') + '</svg>';
  };

  const shade = (color, k) => '#' + [1, 3, 5].map((i) => {
    const v = parseInt(color.substr(i, 2), 16);
    return Math.round(k < 1 ? v * k : v + (255 - v) * (k - 1)).toString(16).padStart(2, '0');
  }).join('');

  let count = 0; // keeps gradient names apart when many portraits share a page

  // Portrait as SVG, sharp at any size. mood: a name from TH.moods.
  // Light comes from the upper left: skin, hair and clothes are shaded to look round.
  // The TV replaces these with pictures of the 3D models where it can (gameLoop.js).
  TH.portrait = (character, background, mood) => {
    const k = character.look, h = k.hair, w = k.wear, m = TH.moods[mood] || TH.moods.calm;
    const id = 'p' + (++count), dark = shade(h, 0.74), light = shade(h, 1.28), ink = '#2a2238';
    const p = [];
    const add = (s) => p.push(s);
    const path = (d, fill, more) => add('<path d="' + d + '" fill="' + fill + '"' + (more || '') + '/>');
    const line = (d, color, width, more) => add('<path d="' + d + '" fill="none" stroke="' + color + '" stroke-width="' + width + '" stroke-linecap="round" stroke-linejoin="round"' + (more || '') + '/>');
    const dot = (x, y, rx, ry, fill, more) => add('<ellipse cx="' + x + '" cy="' + y + '" rx="' + rx + '" ry="' + ry + '" fill="' + fill + '"' + (more || '') + '/>');

    add('<svg viewBox="0 0 96 96" aria-hidden="true"><defs>' +
      '<linearGradient id="' + id + 'h" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + shade(h, 1.14) + '"/><stop offset="1" stop-color="' + shade(h, 0.86) + '"/></linearGradient>' +
      '<linearGradient id="' + id + 'e" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + shade(k.eyes, 0.5) + '"/><stop offset="1" stop-color="' + shade(k.eyes, 1.45) + '"/></linearGradient>' +
      '<radialGradient id="' + id + 's" cx=".36" cy=".3" r=".8"><stop offset="0" stop-color="' + shade(k.skin, 1.16) + '"/><stop offset=".55" stop-color="' + k.skin + '"/><stop offset="1" stop-color="' + shade(k.skin, 0.78) + '"/></radialGradient>' +
      '<radialGradient id="' + id + 'b" cx=".4" cy=".34" r=".8"><stop offset="0" stop-color="' + shade(background, 1.5) + '"/><stop offset=".6" stop-color="' + background + '"/><stop offset="1" stop-color="' + shade(background, 0.66) + '"/></radialGradient>' +
      '<linearGradient id="' + id + 'v" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="' + shade(background, 1.2) + '"/><stop offset="1" stop-color="' + shade(background, 0.7) + '"/></linearGradient>' +
      '<clipPath id="' + id + 'c"><rect width="96" height="96"/></clipPath></defs><g clip-path="url(#' + id + 'c)">' +
      '<rect width="96" height="96" fill="url(#' + id + 'b)"/>');
    dot(53, 54, 31, 34, '#10182c', ' opacity=".16"'); // the head throws a shadow on the wall behind
    const hair = 'url(#' + id + 'h)';

    // Hair behind the head
    if (k.style === 'long') path('M16 46Q13 10 48 10T80 46Q80 72 84 92Q74 96 66 92H30Q20 96 12 92Q17 70 16 46z', hair);
    if (k.style === 'bob') path('M17 44Q15 11 48 11T79 44Q80 62 77 70Q70 77 62 71H34Q26 77 19 70Q16 62 17 44z', hair);
    if (k.style === 'ponytail') { path('M66 18Q94 14 90 48Q88 66 78 76Q82 54 70 38z', hair); line('M76 26Q86 40 81 62', dark, 1.6); }
    if (k.style === 'twintails') [-1, 1].forEach((s) => {
      add('<g transform="translate(48 0) scale(' + s + ' 1)">');
      path('M27 32Q50 28 45 60Q43 76 33 84Q38 66 28 46z', hair); line('M36 38Q42 52 37 70', dark, 1.6);
      dot(28, 35, 4, 5, background, ' stroke="#fff" stroke-width="1"');
      add('</g>');
    });
    if (k.style === 'bun') { dot(48, 11, 13, 11.5, hair); line('M41 8Q48 2 55 9', light, 2.2); }
    if (k.style === 'swept' || k.style === 'short' || k.style === 'spiky') path('M20 46Q18 14 48 14T76 46Q75 60 70 62H26Q21 60 20 46z', dark);

    // Neck, shirt and vest
    path('M41 68h14v14q-7 6-14 0z', shade(k.skin, 0.8));
    path('M14 98Q16 81 38 78L48 88L58 78Q80 81 82 98z', 'url(#' + id + 'v)', ' stroke="' + shade(background, 0.6) + '" stroke-width="1.6"');
    path('M41 72q7 5 14 0v6q-7 6-14 0z', '#10182c', ' opacity=".2"'); // under the chin
    path('M37 78L48 90L59 78L62 83L51 96H45L34 83z', '#fffaf0');
    path('M45.5 88h5l2.2 10h-9.4z', k.skirt ? '#e0485a' : ink);

    // Head with ears
    [-1, 1].forEach((s) => { dot(48 + s * 25, 52, 4.5, 6.5, s < 0 ? k.skin : shade(k.skin, 0.86)); line('M' + (48 + s * 26) + ' 49.5q' + s * -2.5 + ' 2 ' + s * -1 + ' 5', shade(k.skin, 0.74), 1.2); });
    path('M23.5 44Q22 63 36 73Q43 78.5 48 78.5T60 73Q74 63 72.5 44Q71 20 48 20T23.5 44z', 'url(#' + id + 's)');
    path('M25 58Q29 68 38 73.5Q44 77.5 48 77.5T58 73.5Q67 68 71 58Q70 65 60 73Q53 78.5 48 78.5T36 73Q26 65 25 58z', shade(k.skin, 0.8), ' opacity=".7"');
    path('M24 47Q30 39 48 38T72 47V34H24z', '#10182c', ' opacity=".13"'); // shadow of the fringe
    line('M25.5 50Q25 60 32 68', '#fff', 1.6, ' opacity=".4"');           // light on the edge of the cheek

    // Face
    const X = 11.2, Y = 53;
    const brow = shade(h, 0.6), lip = '#8c3b3f';
    [-1, 1].forEach((s) => {
      const x = 48 + s * X;
      if (m.eyes === 'open' || m.eyes === 'wide' || m.eyes === 'half') {
        const tall = m.eyes === 'wide' ? 8.6 : m.eyes === 'half' ? 5.2 : 7.6, y = m.eyes === 'half' ? Y + 1.8 : Y, i = m.eyes === 'wide' ? 0.58 : 1;
        dot(x, y, 5.8, tall, '#fff');
        dot(x - s * 0.4, y + 0.2, 4.6 * i, (tall - 0.6) * i, 'url(#' + id + 'e)');
        dot(x - s * 0.4, y, 2 * i, 2.8 * i, ink);
        dot(x - 1.6 * i, y - tall * 0.42 * i, 1.6 * i, 2 * i, '#fff');
        dot(x + 1.5 * i, y + tall * 0.42 * i, 0.9 * i, 1 * i, '#fff');
        line('M' + (x - s * 5.6) + ' ' + (y - tall * 0.55) + 'Q' + (x - s) + ' ' + (y - tall * 1.25) + ' ' + (x + s * 7.2) + ' ' + (y - tall * 0.42), ink, 2.1);
      } else if (m.eyes === 'smile') line('M' + (x - 5.5) + ' ' + (Y + 2.5) + 'q5.5 -8 11 0', ink, 2.4);
      else if (m.eyes === 'shut') line('M' + (x - 5.5) + ' ' + Y + 'q5.5 5 11 0', ink, 2.2);
      else if (m.eyes === 'squeeze') line('M' + (x + s * 5.2) + ' ' + (Y - 5) + 'L' + (x - s * 4) + ' ' + Y + 'L' + (x + s * 5.2) + ' ' + (Y + 5), ink, 2.4);
      else if (m.eyes === 'cross') line('M' + (x - 4.5) + ' ' + (Y - 4.5) + 'l9 9m0 -9l-9 9', ink, 2.5);
      else if (m.eyes === 'spiral') {
        dot(x, Y, 6.4, 7, '#fff');
        let d = 'M' + x + ' ' + Y;
        for (let i = 1; i < 24; i++) d += 'L' + (x + Math.cos(i * 0.55) * i * 0.24).toFixed(1) + ' ' + (Y + Math.sin(i * 0.55) * i * 0.26).toFixed(1);
        line(d, ink, 1.4);
      }
      const b = Y - 13.5 - (m.lift || 0) * 90, t = (m.slant || 0) * 2.6;
      line('M' + (x - s * 5) + ' ' + (b + t) + 'Q' + x + ' ' + (b - 1.8) + ' ' + (x + s * 6) + ' ' + (b - t + 0.6), brow, 2);
      dot(48 + s * 18.2, 62, 3.8, m.blush ? 2.6 : 1.9, '#ff8580', ' opacity="' + (m.blush ? 0.75 : 0.45) + '"');
      if (m.tears) path('M' + (48 + s * 18) + ' 57q' + s * 4.5 + ' 5 ' + s * 1 + ' 7q' + s * -4 + ' -1 ' + s * -1 + ' -7z', '#7fd4ff', ' stroke="#fff" stroke-width=".8"');
    });
    path('M48.4 55q2.2 3.4 1 5.6h-2z', shade(k.skin, 0.8), ' opacity=".6"');
    line('M47.3 60.2q1 .9 1.8 .1', shade(k.skin, 0.64), 1.3);
    const my = 67;
    if (m.mouth === 'smile') line('M43.8 ' + (my - 0.6) + 'q4.2 3.8 8.4 0', lip, 1.7);
    if (m.mouth === 'flat') line('M45 ' + my + 'h6', lip, 1.7);
    if (m.mouth === 'wave') line('M42.5 ' + my + 'q1.9 -2.4 3.7 0t3.7 0t3.7 0', lip, 1.7);
    if (m.mouth === 'oh') { dot(48, my + 0.8, 3.1, 4, lip); dot(48, my + 2.8, 1.9, 1.6, '#ff8f8a'); }
    if (m.mouth === 'grin') { path('M40.8 ' + (my - 2.6) + 'h14.4q-.8 8.6 -7.2 8.6t-7.2 -8.6z', lip); path('M42 ' + (my - 2.6) + 'h12v2q-6 .8 -12 0z', '#fff'); dot(48, my + 4, 3, 1.5, '#ff8f8a'); }
    if (m.mouth === 'teeth') { add('<rect x="41.5" y="' + (my - 2.6) + '" width="13" height="5.8" rx="2.6" fill="#fff" stroke="' + lip + '" stroke-width="1.5"/>'); line('M42 ' + (my + 0.3) + 'h12M45.5 ' + (my - 2) + 'v4.6M50.5 ' + (my - 2) + 'v4.6', lip, 0.8); }
    if (m.mouth === 'cry') { path('M42.5 ' + (my + 3) + 'q0 -5.6 5.5 -5.6t5.5 5.6q-5.5 -2 -11 0z', lip); }

    // Hair in front
    if (k.style === 'spiky') {
      path('M20 47L15 30L26 32L24 15L38 22L46 6L55 20L69 10L68 26L82 24L75 47Q73 36 66 33L62 41L54 31L46 41L38 31L32 41L28 35Q22 38 20 47z', hair);
      line('M34 22L41 27M56 18L58 27M69 27L66 31', light, 2);
    } else if (k.style === 'swept') {
      path('M20 49Q15 12 50 12T76 49Q74 37 66 30Q64 36 58 37Q60 32 59 29Q46 41 29 40Q33 36 34 32Q24 38 20 49z', hair);
      line('M33 22Q44 15 58 19M28 30Q33 23 41 22', light, 2.2);
    } else if (k.style === 'short') {
      path('M21 46Q16 12 48 12T75 46Q73 34 66 31L60 35L55 30L48 35L41 30L35 35L30 31Q23 35 21 46z', hair);
      line('M34 21Q46 15 60 21', light, 2.2);
    } else {
      path('M19 56Q14 12 48 12T77 56Q77 44 70 34Q69 42 63 44Q65 37 62 32Q57 42 48 43Q50 37 48 32Q42 42 33 43Q35 38 34 33Q25 39 24 46Q22 50 19 56z', hair);
      line('M31 24Q40 17 50 18M56 19Q62 21 66 26', light, 2.4);
      line('M34 33Q35 27 39 23M62 32Q61 26 57 22', dark, 1.3);
      [-1, 1].forEach((s) => path('M' + (48 + s * 24) + ' 40q' + s * 5 + ' 14 ' + s * 1 + ' 27q' + s * -5 + ' -8 ' + s * -5 + ' -18z', hair));
    }

    // Shine on the hair
    add('<ellipse cx="39" cy="21" rx="13" ry="3.4" fill="#fff" opacity=".26" transform="rotate(-16 39 21)"/>');
    add('<ellipse cx="61" cy="30" rx="9" ry="5" fill="#10182c" opacity=".12" transform="rotate(24 61 30)"/>');

    // What they wear
    const ring = (c) => { path('M20 37Q48 20 76 37V44Q48 27 20 44z', c); line('M21 43Q48 27 75 43', 'rgba(42,34,56,.25)', 1.2); };
    const wear = {
      headband: () => ring(character.id === 'kenji' ? '#fffaf0' : '#ffc93c'),
      sweatband: () => ring('#fffaf0'),
      glasses: () => {
        [-1, 1].forEach((s) => add('<circle cx="' + (48 + s * X) + '" cy="54" r="9.4" fill="#fff" fill-opacity=".14" stroke="' + ink + '" stroke-width="2"/>'));
        line('M46.2 53q1.8 -1.4 3.6 0M27.4 52L22 50M68.6 52L74 50', ink, 2);
      },
      goggles: () => {
        path('M19 34Q48 18 77 34V41Q48 25 19 41z', '#8a5a2e');
        [-1, 1].forEach((s) => { add('<circle cx="' + (48 + s * 11) + '" cy="28" r="9" fill="#8ff0ff" stroke="#f0b840" stroke-width="3.6"/>'); line('M' + (44 + s * 11) + ' 26q2 -4 5 -4', '#fff', 2); });
      },
      headphones: () => {
        line('M18 50Q15 7 48 7T78 50', '#ff7a6b', 5);
        [17, 79].forEach((x) => { add('<rect x="' + (x - 6) + '" y="44" width="12" height="19" rx="6" fill="#ff7a6b"/><rect x="' + (x - 2.5) + '" y="48" width="5" height="11" rx="2.5" fill="#fffaf0"/>'); });
      },
      beret: () => { path('M15 29Q18 5 54 4Q84 6 83 25Q80 32 72 29Q46 17 22 33Q16 34 15 29z', '#c9455b'); line('M53 5q1 -4 4 -4', '#9c3145', 3); line('M28 17Q40 10 54 10', '#df6d80', 2.4); },
      cap: () => { path('M18 34Q16 6 48 6T78 34z', '#3f78c9'); path('M10 34Q36 22 70 33Q72 40 62 39Q36 34 16 41Q9 40 10 34z', '#2c5796'); dot(48, 21, 6, 6, '#fffaf0'); line('M28 15Q36 9 46 9', '#6b9be0', 2.4); },
      chefhat: () => { path('M27 32V21Q12 17 18 7Q26 -2 36 4Q48 -6 60 4Q71 -2 78 7Q84 17 69 21V32Q48 24 27 32z', '#fffaf0'); line('M36 22V14M48 20V11M60 22V14', '#d9d2c4', 1.6); line('M27 29Q48 21 69 29', '#d9d2c4', 1.6); },
      beanie: () => { path('M18 36Q15 5 48 5T78 36z', '#4f7f74'); path('M16 33Q48 20 80 33V42Q48 29 16 42z', '#3b625a'); dot(48, 5, 7, 6, '#dfe9e2'); },
      cross: () => { dot(70, 25, 8, 8, '#fffaf0', ' stroke="#e6d6cf" stroke-width="1"'); line('M70 20.5v9M65.5 25h9', '#e0485a', 3.2); },
      camera: () => { line('M35 78L40 88M61 78L56 88', ink, 2); add('<rect x="35" y="84" width="26" height="14" rx="3" fill="' + ink + '"/><circle cx="48" cy="91" r="5" fill="#8ff0ff" stroke="#5a6384" stroke-width="2"/>'); },
      armband: () => path('M70 81l10 4v12h-11z', '#e0485a'),
      kneepads: () => path('M35 20Q48 13 61 20V25Q48 18 35 25z', background, ' stroke="#fff" stroke-width="1.2"')
    };
    if (wear[w]) wear[w]();
    if (m.sweat) path('M75 33q5 7 0 9.5q-5.5 -2 0 -9.5z', '#7fd4ff', ' stroke="#fff" stroke-width="1"');
    add('</g></svg>');
    return p.join('');
  };
})();
