/*
 * Tethered High - stages
 *
 * Each stage is a recipe for StageBuilder (stageBuilder.js). Directions, mazes, item
 * spots, enemy positions and the order of some rooms change every time a stage loads.
 * The difficulty does not: it comes from "hard" and from the rooms themselves. "hard"
 * is set from the stage number, so it climbs evenly from 0 to 1.
 *
 * Keep a calm floor before every wall(): a Sync Jump needs a moment without enemies.
 * Keep the landing after a sling() calm too. No ice in front of a sling(): nobody gets up to speed there.
 * boost() needs a floor at least 13 long. Puzzles need about 12 x 12.
 * turn() comes before cut(), boost(), spring() and bridge(), because those belong to
 * the edge the path leaves from.
 *
 * b.rooms() adds a few random rooms, more of them in later stages.
 *
 * Every stage gets a mini-boss by itself: in front of the ring, or at the first
 * b.rooms() when the stage ends with a super boss. b.mini() places it by hand.
 *
 * Words in {braces} in a hint become the control's name, with the key on a keyboard.
 */
(function () {
  'use strict';

  const TH = window.TetheredHigh = window.TetheredHigh || {};
  const W = TH.worlds, COUNT = 125; // all stages, with the 70 in levels2.js

  // Seconds for the par star, stage 1 to 55, before the mini-boss and before the extra
  // length that TH.makeStage adds (the par grows with it). Stages 56 to 125 bring their
  // own (levels2.js).
  const MINI_SECONDS = 40;
  const PAR = [
    100, 120, 120, 160, 170, 180, 210, 210, 230, 210,
    200, 200, 180, 230, 190, 210, 220, 180, 240, 220,
    230, 240, 260, 270, 260,
    190, 200, 230, 230, 260, 230, 240, 240, 270, 240,
    280, 320, 200, 310, 260, 240, 280, 310, 260, 260,
    290, 260, 250, 290, 280, 230, 330, 240, 380, 290
  ];

  // Rooms that b.rooms() deals out between the fixed ones. from: earliest difficulty.
  TH.rooms = [
    { from: 0, build: (b) => b.gap().floor(12, { w: 10 }).crowd(4, 9).gap().floor(8) },
    { from: 0, build: (b) => b.gap().floor(9).spring().floor(8) },
    { from: 0, build: (b) => b.gap().floor(9).errand(true).gap().floor(8) },
    { from: 0, build: (b) => b.gap().floor(11, { w: 10 }).turn().bridge().floor(8) },
    { from: 0, build: (b) => b.gap().floor(11, { w: 10 }).turn().cut().gap().floor(8) },
    { from: 0, build: (b) => b.tiles(3 + b.whole(0, 1), 5 + Math.round(b.hard * 3)).floor(8) },
    { from: 0.1, build: (b) => b.gap().floor(13).boost().floor(8) },
    { from: 0.1, build: (b) => b.ferry().floor(8) },
    { from: 0.1, build: (b) => b.gap().floor(8).wall().floor(8) },
    { from: 0.2, build: (b) => b.gap().floor(12, { w: 10 }).mirror(5.5, { band: true }).gap().floor(8) },
    { from: 0.2, build: (b) => b.gear().floor(8) },
    { from: 0.2, build: (b) => b.gap().floor(13, { w: 11 }).crowd(4, 10).gap().floor(8) },
    { from: 0.3, build: (b) => b.gap().floor(12, { w: 12 }).memory(3 + Math.round(b.hard * 2)).gap().floor(8) },
    { from: 0.3, build: (b) => b.gap().floor(14, { w: 13.5 }).sweeper(7).gap().floor(8) },
    { from: 0.4, build: (b) => b.gap().floor(13, { w: 12 }).sorter(2 + Math.round(b.hard)).gap().floor(8) },
    { from: 0.08, build: (b) => b.gap().floor(12, { w: 9 }).wind().gap().floor(8) },
    { from: 0.12, build: (b) => b.gap().floor(12, { w: 9 }).laser(4.2).laser(8.2).gap().floor(8) },
    { from: 0.15, build: (b) => b.gap().floor(9).hunt(1).gap().floor(7, { w: 6.5 }).turn().gap().floor(8).gap().floor(8).safe() },
    { from: 0.2, build: (b) => b.gap().floor(13, { w: 9 }).beam(4, 9.4).gap().floor(8) },
    { from: 0.35, build: (b) => b.gap().floor(13, { w: 9 }).wind().laser(6.5).gap().floor(8) },
    { from: 0.4, build: (b) => b.gap().floor(9).hunt(2).tiles(3, 6).floor(8).turn().gap().floor(8).safe() },
    { from: 0.5, build: (b) => b.gap().floor(15, { w: 9 }).laser(4).beam(6, 10.6).gap().floor(8) },
    { from: 0.4, build: (b) => b.lift(4).floor(12, { w: 10 }).crowd(4, 9).gap().floor(8) }
  ];

  const campaign = [];
  // o.par: seconds as in PAR, for stages after the list.
  const stage = (name, theme, build, o) => {
    const n = campaign.length, base = PAR[n] || (o && o.par) || 260, extra = Object.assign({}, o);
    delete extra.par;
    campaign.push(Object.assign({ name: name, theme: theme, build: build, number: n, superStage: n % 5 === 4, par: Math.round(base * (1 + TH.stageStretch) / 10) * 10 + MINI_SECONDS, hard: Math.pow(n / (COUNT - 1), 0.85), saveEvery: n < 35 ? 1 : 2 }, extra));
  };
  TH.addStage = stage;

  // ------------------------------------------------- 1 to 5: Floating Campus

  stage('First Bell', W.courtyard, (b) => {
    b.floor(10, { w: 11, hint: 'Move with the stick. The camera turns to the way ahead of player 1, the captain. Turn it aside with {VIEW}.',
      manualHint: 'Move with the stick. Player 1 is the captain and turns the camera with {VIEW}.' });
    b.gap().floor(8, { hint: 'Everyone: press {JUMP}. Hold it longer to go higher.' }).lesson('jump', 'Jump once');
    b.turn().gap().floor(8).desk(4, -1.4);
    b.turn().gap().floor(9, { hint: 'Everyone: press {PUNCH}. It moves crates and breaks cracked walls.' }).crate(4.5, -1.2).crate(4.5, 1.2).lesson('punch', 'Punch once');
    b.gap().floor(9, { hint: 'Two punches bring this wall down.' }).bricks(4.5);
    b.turn().gap().floor(8, { hint: 'Everyone: hold {GRAB} on the ground. An anchored student cannot be pulled away.' }).lesson('grab', 'Anchor once');
    b.gap().floor(5, { w: 6, up: 0.8 });
    b.turn().gap(2).floor(6.5, { w: 6.5, up: 0.8 });
    b.gap().floor(9, { hint: 'Pick up the battery with {USE}, carry it to the plate, and press {USE} again.' }).errand(false);
    b.turn().gap().floor(9, { w: 10, hint: 'Chairs and books can be picked up too. {USE} lifts one, {PUNCH} throws it.' }).props(3);
    b.gap().floor(5, { w: 5 });
    b.gap().finish({ hint: 'Everyone into the ring together.' });
  });

  stage('Hallway Hop', W.courtyard, (b) => {
    b.floor(10, { w: 11, hint: 'Each student has one Mini Special. Everyone: try yours with {SPECIAL}.' }).lesson('special', 'Use your Mini Special');
    b.gap().floor(6.5, { w: 6.5 });
    b.turn().gap().floor(9, { hint: 'Step onto the trampoline. It throws you up to the next floor.' }).spring().floor(8);
    b.gap().floor(9, { hint: 'Eraser bots bump you. Turn to one and {PUNCH}.' }).bot(5);
    b.turn().gap().maze(3, 3, { hint: 'A small maze. {VIEW} turns the camera if you lose sight of a path.' });
    b.gap().floor(8).crate(4, 0);
    b.gap().floor(13, { hint: 'The blue lane makes you fast. Run together, then {JUMP} at the edge.' }).boost().floor(9);
    b.turn().ferry().floor(8, { hint: 'The battery is on the side island. Stay close, or the tether holds you back.' }).errand(true);
    b.gap().floor(6.5, { w: 6.5, up: 0.9 });
    b.turn().gap().floor(9).bot(3).bot(6.5);
    b.gap().finish({ hint: 'Into the ring.' });
  });

  stage('Sync Class', W.courtyard, (b) => {
    b.floor(10, { w: 11, hint: 'Too high for one jump. {JUMP} at the same moment for a Sync Boost, then hold {GRAB} to catch the ledge.' });
    b.wall().floor(8, { hint: 'Too high for one jump. Use the steps at the side: {JUMP} onto each one. Faster: {JUMP} together at the wall for a Sync Jump.',
      soloHint: 'Too high for one jump. Use the steps at the side: {JUMP} onto each one. Or {JUMP} at the wall and your partner jumps with you.' });
    b.turn().gap().floor(11, { w: 10, hint: 'Alarm clocks chase whoever is closest. {PUNCH} them back.' }).chaser(7);
    b.gap().maze(3, 4, { item: true, hint: 'Find the battery in the maze and bring it to the plate by the gate.' });
    b.gap().floor(11, { w: 10, hint: 'Too far to jump. Bring the ladder to the plate at the edge.' }).turn().bridge().floor(8, { hint: 'Good moment for a Mini Special: {SPECIAL}. Your card shows when it is ready.' }).lesson('special', 'Use your Mini Special');
    b.turn().gap().floor(10, { hint: 'Staplers shoot across the floor. Jump over the staples.' }).turret(5);
    b.gap().floor(8);
    b.wall().floor(8);
    b.turn().gap().floor(11, { w: 10 }).bot(3.5).chaser(8);
    b.ferry().floor(7);
    b.gap().finish({ hint: 'Into the ring.' });
  });

  stage('Slingshot Recess', W.courtyard, (b) => {
    b.floor(10, { w: 11, hint: 'These tiles fall after you step on them. Wait for each other here, then run.' });
    b.tiles(3, 4).floor(8);
    b.turn().gap().floor(15, { w: 10, hint: 'Slingshot: one holds {GRAB} at the edge. The other runs back until the tether is red, then runs at the gap. The jump comes by itself at the edge.',
      soloHint: 'Slingshot: your partner holds on at the edge. Run back until the tether is red, then run at the gap. The jump comes by itself at the edge.' }).bricks(3);
    b.sling().floor(8, { hint: 'A teammate hangs below? Stand still and hold {USE} to haul them up.' });
    b.turn().gap().floor(11, { w: 10, hint: 'Ribbons block the way. Find the scissors, bring them here and cut.' }).turn().cut();
    b.gap().maze(4, 4, { bots: 1 });
    b.gap().floor(10, { hint: 'Paper planes dive at you. Step out of the red ring.' }).flyer(5);
    b.turn().gap().floor(12, { w: 10, hint: 'Pink tiles turn your stick around for a few seconds. Jump over them, or think backwards.' }).mirror(5.5, { band: true });
    b.gap().floor(14, { w: 9 }).chaser(4);
    b.sling().floor(7);
    b.turn().gap().floor(12, { w: 10, hint: 'The windsock shows the next gust. Hold {GRAB} until it has passed, or it blows you over the edge.' }).wind();
    b.gap().floor(7).tiles(3, 5).floor(8);
    b.gap().finish({ hint: 'Into the ring.' });
  });

  stage('Festival Gate', W.courtyard, (b) => {
    b.floor(10, { w: 11, hint: 'Everything so far, in one festival. Jelly cups shake the floor when they land: jump over the ring.' });
    b.gap().floor(11, { w: 10 }).hopper(7);
    b.turn().lift(3).floor(8, { hint: 'Last lesson: use your Mini Special once more. {SPECIAL}' }).lesson('special', 'Use your Mini Special');
    b.gap().floor(13, { w: 12, hint: 'Each box belongs on the plate with its colour and shape.' }).sorter(2);
    b.turn().tiles(3, 6).floor(8);
    b.wall().floor(14, { w: 10, hint: 'Who holds, and who flies?' }).turret(4);
    b.sling().floor(8);
    b.gap().mini({ hint: 'A mini-boss guards every stage. Punch the chest first: what is inside helps in the fight.' });
    b.turn().gear().floor(8);
    b.gap().floor(12, { w: 9, hint: 'Lasers take 40 HP. The posts flicker before they fire. Wait, then run through.' }).laser(4.2).laser(8.2);
    b.gap().floor(8);
    b.ferry().floor(12, { w: 12, hint: 'Everyone takes a pad of their own. All at once.' }).together();
    b.gap().boss('robot', { hp: 2, hint: 'The festival robot! Dodge the red shapes. When it is out of breath, {PUNCH} it. Thrown chairs work at any time.' });
    b.gap().finish({ hint: 'Into the ring. The caldera is next.' });
  });

  // -------------------------------------------------- 6 to 10: Magma Caldera
  // lava: y = surface below the lowest floor near the checkpoint, rise = metres per
  // second, max = highest level above that floor.

  const CALM = { y: -4.2, rise: 0, max: -4.2 }, RISING = { y: -5, rise: 0.06, max: 0.5 };

  stage('Ember Steps', W.magma, (b) => {
    b.floor(10, { w: 11, hint: 'Lava burns, but it also throws you back up. Aim for a ledge and hold {GRAB}.' });
    b.slabs(3).floor(8, { hint: 'These stones sink while you stand on them. Keep moving.' });
    b.turn().gap().floor(11, { w: 4.6, hint: 'The grate glows before it bursts. Wait, then run.' }).vent(5.5);
    b.gap().floor(11, { w: 10, hint: 'Rhinos lower their head before they run. Step out of the red lane.' }).charger(7);
    b.turn().slabs(3).floor(9).spring().floor(8);
    b.rooms();
    b.gap().maze(4, 4, { item: true, bots: 1 });
    b.gap().floor(8);
    b.turn().tiles(3, 6).floor(9).turret(4.5);
    b.wall().floor(8);
    b.turn().gap().floor(13, { w: 4.6 }).vent(4).vent(9);
    b.rooms();
    b.gap().floor(10).chaser(4).chaser(7);
    b.slabs(2).finish({ hint: 'Into the ring.' });
  }, { lava: CALM });

  stage('Basalt Run', W.magma, (b) => {
    b.floor(10, { w: 11 });
    b.slabs(4).floor(8);
    b.turn().tiles(4, 6).floor(8, { hint: 'Speed helps here. Rest on solid ground only.' });
    b.gap().floor(14, { w: 4.6 }).vent(4).vent(9.6);
    b.rooms(1.8);
    b.turn().gap().floor(11, { w: 10 }).chaser(4).hopper(7);
    b.shuffle([
      (c) => c.gap().maze(4, 5, { item: true, bots: 1 }).gap().floor(8),
      (c) => c.slabs(3).floor(9).errand(true).turn(),
      (c) => c.gap().floor(13).boost().floor(9).flyer(5).turn()
    ]);
    b.gap().floor(8).wall().floor(14, { w: 10 });
    b.sling().floor(8);
    b.turn().gear().floor(8);
    b.slabs(3).finish({ hint: 'Into the ring.' });
  }, { lava: CALM });

  stage('Rising Heat', W.magma, (b) => {
    b.floor(10, { w: 11, hint: 'The lava is rising. Each checkpoint pushes it back down.' });
    b.gap().floor(11, { w: 10 }).chaser(4).bot(7.5);
    b.gap().floor(8).turn().wall().floor(8, { hint: 'High ground stays safe for longer.' });
    b.slabs(4).floor(8);
    b.rooms();
    b.turn().gap().maze(4, 5, { item: true, bots: 2 });
    b.gap().floor(8);
    b.turn().lift(3).floor(14, { w: 4.6 }).vent(3.8).vent(9.4);
    b.gap().floor(11, { w: 10 }).turn().bridge().floor(11, { w: 10 }).hopper(4).turret(8);
    b.rooms();
    b.gap().floor(8).wall().floor(14, { w: 10 }).bricks(3);
    b.sling().floor(8);
    b.turn().gap().floor(9, { hint: 'Something follows you now. You cannot beat it. A punch only buys a second. Run for the lanterns.' }).hunt(1);
    b.tiles(4, 6).floor(8).turn().gap().floor(7, { w: 6.5 });
    b.gap().floor(8).safe();
    b.gap().finish({ hint: 'Into the ring.' });
  }, { lava: RISING });

  stage('Caldera Crossing', W.magma, (b) => {
    b.floor(10, { w: 11 });
    b.gap().floor(14, { w: 13.5, hint: 'Jump over the sweeping bar, or stay outside its ring.' }).sweeper(7);
    b.turn().slabs(4).floor(8);
    b.gap().floor(13, { w: 9, hint: 'This beam travels along the floor. Jump over it.' }).beam(4, 9.4);
    b.tiles(4, 7).floor(8);
    b.rooms(1.8);
    b.turn().gap().floor(11, { w: 10 }).charger(4).flyer(7);
    b.shuffle([
      (c) => c.gap().maze(5, 5, { item: true, bots: 2 }).gap().floor(8),
      (c) => c.gap().floor(8).wall().floor(9).errand(true).turn(),
      (c) => c.ferry().floor(14, { w: 4.6 }).vent(3.8).vent(9.4).gap().floor(8).turn()
    ]);
    b.gap().floor(11, { w: 10 }).turn().cut().gap().floor(9).spring().floor(8);
    b.turn().gear().floor(8);
    b.slabs(4).finish({ hint: 'Into the ring.' });
  }, { lava: RISING });

  stage('Nest of the Dragon', W.magma, (b) => {
    b.floor(10, { w: 11, hint: 'Something large is breathing at the end of this path.' });
    b.slabs(4).floor(11, { w: 10 }).chaser(4).hopper(8);
    b.gap().floor(8).turn().wall().floor(8);
    b.tiles(4, 7).floor(8);
    b.turn().gap().floor(14, { w: 4.8 }).vent(3.8).vent(9.4);
    b.rooms(1.8);
    b.gap().maze(4, 5, { item: true, bots: 2 });
    b.gap().floor(13).boost().floor(10).charger(6);
    b.turn().ferry().floor(13, { w: 12 }).sorter(2);
    b.slabs(3).boss('dragon', { hp: 3, hint: 'The cone on the floor shows where the fire goes. Get out to the side.' });
    b.gap().finish({ hint: 'Everyone into the ring. You made it out of the caldera.' });
  }, { lava: CALM });

  // ------------------------------------------------------- 11 to 15: Snow Land

  stage('First Snow', W.snow, (b) => {
    b.floor(10, { w: 11, hint: 'Blue ice is slippery. Let go of the stick early.' });
    b.gap().floor(12, { w: 10, ice: true });
    b.gap().floor(12, { w: 9, hint: 'Cold wind. Drop anchor with {GRAB}.' }).wind();
    b.turn().gap().floor(11, { w: 10, hint: 'Deep snow slows you down. Jumping helps.' }).mud(3, 4.5).bot(9);
    b.gap().floor(9, { hint: 'Step on the toy box. Jack does the rest.' }).spring().floor(8);
    b.rooms();
    b.turn().gap().maze(4, 4, { item: true });
    b.gap().floor(11, { w: 10 }).hopper(4).hopper(8);
    b.turn().ferry().floor(11, { w: 10, ice: true }).turret(5.5);
    b.gap().floor(8).wall().floor(11, { w: 10 }).turn().bridge().floor(8);
    b.rooms();
    b.gap().floor(13).boost().floor(10).chaser(6);
    b.turn().gap().finish({ hint: 'Into the ring.' });
  });

  stage('Frozen Pond', W.snow, (b) => {
    b.floor(10, { w: 11 });
    b.tiles(4, 5).floor(8, { hint: 'Thin ice. Do not stop on it.' });
    b.turn().gap().floor(13, { w: 11, ice: true, hint: 'A boar on ice runs a long way. Let it.' }).charger(8);
    b.rooms(1.8);
    b.gap().floor(12, { w: 12, hint: 'Watch the pads light up, then step on them in the same order.' }).memory(3);
    b.turn().gear().floor(8);
    b.shuffle([
      (c) => c.gap().floor(11, { w: 10 }).turn().cut().gap().floor(8),
      (c) => c.gap().floor(9).spring().floor(9).flyer(5).turn(),
      (c) => c.gap().maze(4, 4, { item: true, bots: 1 }).gap().floor(8)
    ]);
    b.gap().floor(14, { w: 10 });
    b.sling().floor(8);
    b.turn().tiles(3, 6).finish({ hint: 'Into the ring.' });
  });

  stage('Toboggan Street', W.snow, (b) => {
    b.floor(13, { w: 11 }).boost().floor(13, { w: 9, hint: 'One lane after the other. Stay together.' }).boost().floor(10).bot(5);
    b.turn().gap().floor(12, { w: 10 }).mud(3, 3).mirror(8.5, { band: true });
    b.gap().floor(8).wall().floor(9).errand(true);
    b.turn().gap().floor(11, { w: 10 }).turret(3.5).turret(7.5);
    b.ferry().floor(13, { w: 12, hint: 'Boxes are heavy. Two carriers are faster than one.' }).sorter(2);
    b.rooms();
    b.turn().gap().floor(13, { w: 9, ice: true }).boost().floor(8);
    b.rooms();
    b.gap().maze(4, 5, { bots: 2 });
    b.gap().floor(9).spring().finish({ hint: 'Into the ring.' });
  });

  stage('Whiteout', W.snow, (b) => {
    b.floor(10, { w: 11 });
    b.gap().floor(11, { w: 10, ice: true }).chaser(4).chaser(8);
    b.turn().gap().floor(11, { w: 10 }).turn().bridge().floor(8);
    b.tiles(4, 7).floor(8);
    b.shuffle([
      (c) => c.gap().floor(12, { w: 12 }).memory(3).turn(),
      (c) => c.lift(3).floor(11, { w: 10, ice: true }).hopper(5).flyer(8).turn(),
      (c) => c.gap().maze(4, 5, { item: true, bots: 1 }).gap().floor(8)
    ]);
    b.gap().floor(14, { w: 13.5, ice: true }).sweeper(7);
    b.gap().floor(13, { w: 9, ice: true, hint: 'Ice and wind. Holding {GRAB} works on ice too.' }).wind();
    b.rooms();
    b.turn().gap().floor(8).wall().floor(14, { w: 10 });
    b.sling().floor(8).gap().floor(10).charger(6);
    b.rooms();
    b.turn().gap().floor(13).boost().finish({ hint: 'Into the ring.' });
  });

  stage('Cave of the Yeti', W.snow, (b) => {
    b.floor(10, { w: 11, hint: 'Big footprints. Very big.' });
    b.gap().floor(12, { w: 10, ice: true }).turret(4).hopper(8);
    b.turn().gap().floor(9).spring().floor(8);
    b.gap().maze(5, 4, { item: true, bots: 2 });
    b.gap().floor(8).turn().tiles(3, 7).floor(8);
    b.rooms();
    b.gap().floor(12, { w: 12 }).together();
    b.rooms();
    b.turn().gap().floor(11, { w: 10 }).turn().cut().gap().floor(8);
    b.gap().floor(12, { w: 9 }).wind().gap().floor(8);
    b.gap().boss('yeti', { hp: 3, hint: 'The yeti blows ice in a cone and slams the floor. Jump over the ring.' });
    b.gap().finish({ hint: 'Into the ring. Something green is waiting.' });
  });

  // -------------------------------------------------- 16 to 20: Whisper Forest

  stage('Edge of the Woods', W.forest, (b) => {
    b.floor(10, { w: 11, hint: 'Rocks and logs are heavy. They slow you down, but they hit hard when thrown.' }).props(2);
    b.gap().floor(11, { w: 10 }).chaser(6).props(2);
    b.turn().gap().floor(11, { w: 10, hint: 'Vines. There must be scissors somewhere.' }).turn().cut();
    b.gap().floor(9, { hint: 'Mushrooms bounce.' }).spring().floor(8);
    b.rooms();
    b.gap().maze(4, 5, { item: true, bots: 1 });
    b.gap().floor(11, { w: 10 }).turn().bridge().floor(10).flyer(4).flyer(7);
    b.turn().gap().floor(11, { w: 10 }).mud(3, 5).hopper(9);
    b.rooms();
    b.gap().floor(8).wall().floor(8);
    b.turn().tiles(3, 7).finish({ hint: 'Into the ring.' });
  });

  stage('Frog Pond', W.forest, (b) => {
    b.floor(10, { w: 11 });
    b.slabs(4).floor(11, { w: 10 }).hopper(4).hopper(7.5);
    b.turn().gap().floor(12, { w: 12 }).memory(4);
    b.gap().floor(13).boost().floor(10).turret(5);
    b.turn().gap().floor(9).spring().floor(9).spring().floor(8);
    b.rooms();
    b.gap().maze(5, 4, { item: true, bots: 2 });
    b.gap().floor(8).turn().ferry().floor(11, { w: 10 }).charger(4).bot(8);
    b.rooms();
    b.gap().floor(14, { w: 10 });
    b.sling().floor(8);
    b.turn().slabs(4).finish({ hint: 'Into the ring.' });
  });

  stage('Beehive Bridge', W.forest, (b) => {
    b.floor(11, { w: 10 }).bridge().floor(11, { w: 10, hint: 'Bees drop on the spot with the red ring.' }).flyer(4).flyer(8);
    b.turn().gap().floor(12, { w: 10 }).mirror(4, { count: 4 }).bot(9);
    b.gap().floor(8).wall().floor(13, { w: 12 }).sorter(3);
    b.turn().tiles(4, 6).floor(8);
    b.rooms();
    b.gap().floor(11, { w: 10 }).turn().cut().gap().floor(10).chaser(3).chaser(6);
    b.ferry().floor(9).errand(true);
    b.rooms();
    b.turn().gap().floor(9).spring().floor(11, { w: 10 }).turret(3).turret(8);
    b.gap().finish({ hint: 'Into the ring.' });
  });

  stage('Hunting Ground', W.forest, (b) => {
    b.floor(10, { w: 11 });
    b.gap().floor(12, { w: 11 }).charger(4).charger(8);
    b.turn().gap().maze(5, 5, { item: true, bots: 2 });
    b.gap().floor(13).boost().floor(8);
    b.shuffle([
      (c) => c.gap().floor(12, { w: 12 }).memory(4).turn(),
      (c) => c.slabs(4).floor(10).hopper(5).turn(),
      (c) => c.gap().floor(11, { w: 10 }).turn().bridge().floor(8)
    ]);
    b.gap().floor(14, { w: 13.5 }).sweeper(7);
    b.rooms(1.8);
    b.gap().floor(8).turn().wall().floor(14, { w: 10 });
    b.sling().floor(8).gap().floor(10).flyer(4).chaser(7);
    b.turn().tiles(3, 8).finish({ hint: 'Into the ring.' });
  });

  stage('King of the Canopy', W.forest, (b) => {
    b.floor(9, { w: 11 }).spring().floor(9, { hint: 'Up into the trees.' }).spring().floor(9);
    b.turn().gap().floor(12, { w: 10 }).turret(3.5).flyer(8);
    b.tiles(4, 7).floor(8);
    b.turn().gap().floor(11, { w: 10 }).turn().cut().gap().maze(5, 4, { item: true, bots: 2 });
    b.rooms(1.8);
    b.gap().floor(12, { w: 12 }).together();
    b.turn().ferry().floor(11, { w: 10 }).chaser(3.5).charger(8);
    b.slabs(3).boss('gorilla', { hp: 4, hint: 'The gorilla throws rocks where you stand. Keep moving, and throw some back.' });
    b.gap().finish({ hint: 'Into the ring. It is very quiet on the other side.' });
  });

  // ----------------------------------------------------- 21 to 25: Zombie Land
  // Zombies that come out of the ground cannot be beaten, only outrun.

  stage('Graveyard Shift', W.zombie, (b) => {
    b.floor(10, { w: 11, hint: 'It is quiet here. Too quiet.' }).props(2);
    b.gap().floor(11, { w: 10, hint: 'These zombies fall over when you {PUNCH} them.' }).chaser(4).chaser(8);
    b.turn().gap().floor(9, { hint: 'These do not. They come out of the ground and follow you. Run for the lanterns!' }).hunt(2);
    b.gap().floor(8).gap().floor(7, { w: 6.5 }).turn().gap().floor(9).gap().floor(8).safe();
    b.rooms();
    b.gap().floor(11, { w: 10, hint: 'Skulls hop. Pumpkins spit.' }).hopper(4).turret(8);
    b.turn().gap().maze(4, 5, { item: true, bots: 2 });
    b.gap().floor(9).spring().floor(8);
    b.gap().floor(12, { w: 9 }).wind();
    b.turn().gap().floor(9).hunt(2).tiles(3, 6).floor(8).gap().floor(8).safe();
    b.gap().finish({ hint: 'Into the ring.' });
  });

  stage('Fog Alley', W.zombie, (b) => {
    b.floor(10, { w: 11 });
    b.tiles(4, 6).floor(8);
    b.turn().gap().floor(12, { w: 10, hint: 'The dogs are dead too. It did not slow them down.' }).charger(4).flyer(8);
    b.gap().floor(12, { w: 12 }).memory(4);
    b.rooms();
    b.turn().gap().floor(9, { hint: 'Three this time.' }).hunt(3).gap().floor(13).boost().floor(8).turn().gap().floor(8).gap().floor(8).safe();
    b.gap().floor(8).wall().floor(11, { w: 10 }).turn().cut().gap().floor(10).chaser(3.5).chaser(6.5);
    b.rooms();
    b.gap().floor(12, { w: 9 }).laser(4.2).laser(8.2);
    b.turn().gap().floor(9).errand(true);
    b.gap().finish({ hint: 'Into the ring.' });
  });

  stage('Night Bus', W.zombie, (b) => {
    b.floor(13, { w: 11, hint: 'You have just missed it. They have not missed you.' }).boost().floor(9).hunt(2).gap().floor(8).gap().floor(8).safe();
    b.turn().gap().floor(13, { w: 12 }).sorter(3);
    b.ferry().floor(11, { w: 10 }).hopper(4).hopper(8);
    b.rooms();
    b.turn().gap().floor(9).hunt(3).slabs(3).floor(8).turn().gap().floor(8).safe();
    b.gap().maze(5, 5, { item: true, bots: 3 });
    b.gap().floor(14, { w: 10 });
    b.sling().floor(8);
    b.rooms();
    b.turn().gap().floor(12, { w: 10 }).turret(3.5).flyer(6).turret(8.5);
    b.gap().finish({ hint: 'Into the ring.' });
  });

  stage('No Way Back', W.zombie, (b) => {
    b.floor(10, { w: 11, hint: 'The longest chase so far. Nobody stops, nobody stays behind.' });
    b.gap().floor(9).hunt(4).gap().floor(8).turn().gap().floor(7, { w: 6.5 }).tiles(3, 5).floor(8).gap().floor(12, { w: 9 }).wind();
    b.turn().gap().floor(8).gap().floor(8).safe();
    b.gap().floor(12, { w: 12 }).together();
    b.rooms();
    b.gap().floor(11, { w: 10 }).turn().bridge().floor(11, { w: 10 }).charger(4).chaser(8);
    b.turn().gap().floor(9).spring().floor(13, { w: 9 }).beam(4, 9.4);
    b.rooms();
    b.gap().maze(5, 5, { item: true, bots: 3 });
    b.gap().floor(8).turn().gear().floor(9).hunt(3).gap().floor(8).gap().floor(8).safe();
    b.gap().finish({ hint: 'Into the ring.' });
  });

  stage('Detention', W.zombie, (b) => {
    b.floor(10, { w: 11, hint: 'You are late. The principal wants to see you.' });
    b.gap().floor(12, { w: 11 }).chaser(3.5).chaser(6).chaser(8.5).props(2);
    b.turn().tiles(4, 7).floor(8);
    b.gap().floor(9).hunt(3).gap().floor(13, { w: 9 }).laser(4).laser(8.5).turn().gap().floor(8).gap().floor(8).safe();
    b.rooms(1.8);
    b.gap().maze(5, 5, { item: true, bots: 3 });
    b.gap().floor(8).turn().wall().floor(11, { w: 10 }).flyer(4).hopper(8);
    b.gap().floor(12, { w: 9 }).wind().gap().floor(8);
    b.gap().boss('zombie', { hp: 4, hint: 'He slams, throws and runs. Wait until he is out of breath, then {PUNCH}. Skulls work at any time.' });
    b.gap().finish({ hint: 'Into the ring. Back to the city, sort of.' });
  });

  // -------------------------------------------------------- 26 to 30: Toy Town

  stage('Rush Hour', W.town, (b) => {
    b.floor(10, { w: 11, hint: 'Town. Everything here has wheels and a bad temper.' }).props(2);
    b.gap().floor(13, { w: 11 }).charger(4).bot(7).bot(10);
    b.turn().gap().floor(13).boost().floor(13).boost().floor(8);
    b.gap().floor(11, { w: 10 }).turn().cut().gap().floor(10).turret(5);
    b.lift(4).floor(12, { w: 12 }).memory(4);
    b.rooms(1.8);
    b.turn().gap().maze(5, 5, { item: true, bots: 2 });
    b.gap().floor(8).wall().floor(11, { w: 10 }).hopper(4).flyer(8);
    b.turn().gear().floor(8);
    b.gap().finish({ hint: 'Into the ring.' });
  });

  stage('Rooftop Relay', W.town, (b) => {
    b.floor(11, { w: 10 }).bridge().floor(9).spring().floor(10).flyer(5);
    b.turn().gap().floor(14, { w: 10 });
    b.sling().floor(8);
    b.gap().floor(13, { w: 12 }).sorter(3);
    b.turn().tiles(4, 7).floor(8);
    b.ferry().floor(12, { w: 10 }).mirror(4, { band: true }).mirror(8, { band: true });
    b.rooms();
    b.turn().gap().floor(8).wall().floor(8).wall().floor(10).chaser(4).chaser(7);
    b.rooms();
    b.gap().floor(9).errand(true);
    b.turn().gap().finish({ hint: 'Into the ring.' });
  });

  stage('Toy Factory', W.town, (b) => {
    b.floor(10, { w: 11 });
    b.gear().floor(8).gear().floor(8);
    b.turn().gap().floor(11, { w: 10 }).turret(3).turret(5.5).turret(8);
    b.gap().maze(5, 5, { item: true, bots: 3 });
    b.gap().floor(12, { w: 12 }).together();
    b.rooms(1.8);
    b.turn().gap().floor(14, { w: 13.5 }).sweeper(7);
    b.shuffle([
      (c) => c.gap().floor(11, { w: 10 }).turn().bridge().floor(8),
      (c) => c.gap().floor(13).boost().floor(10).charger(6).turn(),
      (c) => c.gap().floor(9).spring().floor(8).turn()
    ]);
    b.tiles(3, 8).floor(8);
    b.gap().finish({ hint: 'Into the ring.' });
  });

  stage('Roadworks', W.town, (b) => {
    b.floor(10, { w: 11, hint: 'Wet cement. Jump through it.' }).mud(5, 3.5);
    b.gap().floor(11, { w: 10 }).turn().cut().gap().floor(11, { w: 10 }).turn().cut().gap().floor(8);
    b.tiles(5, 6).floor(8);
    b.turn().gap().floor(12, { w: 11 }).charger(4).charger(9).bot(6.5);
    b.rooms();
    b.gap().floor(12, { w: 12 }).memory(5);
    b.ferry().floor(8).turn().wall().floor(14, { w: 10 }).bricks(3);
    b.sling().floor(8).gap().floor(10).hopper(5);
    b.rooms();
    b.turn().gap().maze(5, 5, { item: true, bots: 2 });
    b.gap().floor(13).boost().finish({ hint: 'Into the ring.' });
  });

  stage('The Metal Giant', W.town, (b) => {
    b.floor(10, { w: 11 });
    b.lift(4).floor(11, { w: 10 }).flyer(4).flyer(8);
    b.turn().gap().floor(13, { w: 12 }).sorter(3);
    b.gap().floor(11, { w: 10 }).turn().bridge().floor(9).spring().floor(8);
    b.turn().tiles(4, 8).floor(8);
    b.rooms(1.8);
    b.gap().maze(5, 5, { item: true, bots: 3 });
    b.gap().floor(11, { w: 10 }).chaser(3.5).chaser(6).turret(8.5);
    b.turn().gap().boss('robot', { hp: 4, hint: 'Bigger than the one at the festival. It charges in a straight line.' });
    b.gap().finish({ hint: 'Into the ring. It smells like sugar.' });
  });

  // ------------------------------------------------------ 31 to 35: Candy Land

  stage('Sugar Rush', W.candy, (b) => {
    b.floor(13, { w: 11, hint: 'Caramel sticks to your shoes. Icing does not.' }).boost().floor(12, { w: 10 }).mud(3, 4).hopper(9);
    b.turn().gap().floor(9).spring().floor(9).spring().floor(8);
    b.gap().maze(5, 5, { item: true, bots: 2 });
    b.gap().floor(8).turn().tiles(4, 7).floor(8);
    b.rooms();
    b.gap().floor(12, { w: 11 }).charger(4).charger(8);
    b.turn().gap().floor(12, { w: 12 }).memory(4);
    b.rooms();
    b.gap().floor(11, { w: 10 }).turn().cut().gap().floor(10).turret(4).flyer(7);
    b.slabs(4).finish({ hint: 'Into the ring.' });
  });

  stage('Jelly Elevator', W.candy, (b) => {
    b.floor(9, { w: 11 }).spring().floor(10).chaser(5).turn().spring().floor(10).chaser(5).turn(-1).spring().floor(9);
    b.gap().floor(12, { w: 10 }).mirror(5, { count: 5 }).bot(9);
    b.turn().gap().floor(13, { w: 12 }).sorter(3);
    b.ferry().floor(14, { w: 10 });
    b.sling().floor(8);
    b.turn().tiles(3, 8).floor(8);
    b.rooms();
    b.gap().floor(11, { w: 10 }).turn().bridge().floor(11, { w: 10 }).hopper(4).hopper(8);
    b.rooms();
    b.gap().floor(13).boost().finish({ hint: 'Into the ring.' });
  });

  stage('Gingerbread Alley', W.candy, (b) => {
    b.floor(10, { w: 11 });
    b.gap().maze(5, 6, { item: true, bots: 3 });
    b.gap().floor(11, { w: 10 }).turret(3.5).turret(7.5);
    b.rooms();
    b.turn().gap().floor(8).wall().floor(9).errand(true);
    b.shuffle([
      (c) => c.gap().floor(12, { w: 12 }).together().turn(),
      (c) => c.gear().floor(8).gear().floor(8).turn(),
      (c) => c.tiles(5, 6).floor(8).turn()
    ]);
    b.gap().floor(14, { w: 13.5 }).sweeper(7);
    b.rooms();
    b.turn().gap().floor(11, { w: 10 }).turn().cut().gap().floor(13).boost().floor(10).flyer(3.5).flyer(7);
    b.slabs(5).finish({ hint: 'Into the ring.' });
  });

  stage('Caramel Falls', W.candy, (b) => {
    b.floor(10, { w: 11 });
    b.slabs(5).floor(12, { w: 10 }).mud(2.5, 7).turret(10);
    b.turn().gap().floor(12, { w: 12 }).memory(5);
    b.lift(4).floor(11, { w: 10 }).charger(4).hopper(8);
    b.rooms();
    b.turn().gap().floor(11, { w: 10 }).turn().bridge().floor(11, { w: 10 }).turn().bridge().floor(8);
    b.tiles(4, 8).floor(8);
    b.rooms();
    b.gap().maze(5, 5, { item: true, bots: 3 });
    b.gap().floor(8).turn().wall().floor(14, { w: 10 }).chaser(4);
    b.sling().finish({ hint: 'Into the ring.' });
  });

  stage('The Gummy King', W.candy, (b) => {
    b.floor(13, { w: 11 }).boost().floor(11, { w: 10 }).hopper(4).hopper(8);
    b.turn().gap().floor(13, { w: 12 }).sorter(3);
    b.tiles(5, 7).floor(8);
    b.turn().gap().floor(9).spring().floor(11, { w: 10 }).flyer(4).charger(8);
    b.gap().maze(6, 5, { item: true, bots: 3 });
    b.gap().floor(12, { w: 10 }).mirror(4, { band: true }).mirror(8, { band: true });
    b.rooms(1.8);
    b.turn().gap().floor(11, { w: 10 }).turn().cut().ferry().floor(8);
    b.gap().boss('gummy', { hp: 4, hint: 'He jumps far and lands heavily. Leave the big red circle.' });
    b.gap().finish({ hint: 'Into the ring. Somebody has wrapped the next world.' });
  });

  // ------------------------------------------------------- 36 to 40: Gift Land

  stage('Unwrapped', W.gift, (b) => {
    b.floor(11, { w: 10 }).cut().gap().floor(11, { w: 10, hint: 'Toy soldiers do not give up easily.' }).chaser(4).chaser(7);
    b.turn().gap().floor(9).spring().floor(10).hopper(5);
    b.gap().maze(5, 6, { item: true, bots: 3 });
    b.gap().floor(8).turn().tiles(4, 8).floor(8);
    b.rooms();
    b.gap().floor(13, { w: 12 }).sorter(3);
    b.turn().gap().floor(13).boost().floor(13).boost().floor(10).turret(5);
    b.rooms();
    b.gap().floor(8).wall().floor(11, { w: 10 }).charger(4).flyer(8);
    b.turn().gear().finish({ hint: 'Into the ring.' });
  });

  stage('Balloon Ride', W.gift, (b) => {
    b.floor(10, { w: 11 });
    b.lift(5, 8).floor(10).flyer(4).flyer(7);
    b.turn().ferry(7, 8).floor(12, { w: 12 }).memory(5);
    b.rooms();
    b.gap().floor(11, { w: 10 }).turn().bridge().floor(9).errand(true);
    b.shuffle([
      (c) => c.tiles(5, 7).floor(8).turn(),
      (c) => c.gap().floor(14, { w: 13.5 }).sweeper(7).turn(),
      (c) => c.gap().floor(9).spring().floor(11, { w: 10 }).hopper(4).hopper(8).turn()
    ]);
    b.gap().floor(14, { w: 10 }).bricks(3);
    b.sling().floor(8).gap().floor(10).charger(5).chaser(8);
    b.rooms();
    b.turn().gap().maze(6, 5, { item: true, bots: 3 });
    b.gap().finish({ hint: 'Into the ring.' });
  });

  stage('Clockwork Parade', W.gift, (b) => {
    b.floor(10, { w: 11 });
    b.gap().floor(13, { w: 11 }).bot(3).bot(6).bot(9).turret(11);
    b.turn().gear().floor(8).gear().floor(8);
    b.gap().floor(12, { w: 12 }).together();
    b.turn().tiles(3, 8).floor(8);
    b.rooms();
    b.gap().floor(12, { w: 10 }).mirror(4, { count: 5 }).charger(9);
    b.gap().floor(8).turn().wall().floor(8).wall().floor(11, { w: 10 }).turret(3).hopper(8);
    b.rooms();
    b.gap().floor(11, { w: 10 }).turn().cut().gap().floor(13).boost().floor(8);
    b.slabs(5).finish({ hint: 'Into the ring.' });
  });

  stage('Wrong Address', W.gift, (b) => {
    b.floor(13, { w: 12, hint: 'Deliver first, then move on.' }).sorter(3);
    b.gap().maze(6, 6, { item: true, bots: 3 });
    b.gap().floor(11, { w: 10 }).turn().bridge().floor(10).flyer(3).flyer(7);
    b.turn().gap().floor(12, { w: 12 }).memory(5);
    b.tiles(5, 8).floor(8);
    b.turn().ferry().floor(12, { w: 11 }).charger(4).charger(9);
    b.rooms(1.8);
    b.gap().floor(9).spring().floor(14, { w: 10 });
    b.sling().floor(8).gap().floor(10).chaser(3).chaser(6).hopper(8.5);
    b.turn().gap().finish({ hint: 'Into the ring.' });
  });

  stage('March of the Nutcracker', W.gift, (b) => {
    b.floor(10, { w: 11 });
    b.gap().floor(12, { w: 11 }).chaser(4).chaser(8).turret(6);
    b.turn().tiles(4, 8).floor(8);
    b.gap().floor(11, { w: 10 }).turn().cut().gap().maze(6, 5, { item: true, bots: 3 });
    b.gap().floor(13).boost().floor(12, { w: 10 }).mirror(5, { band: true }).hopper(9);
    b.rooms(1.8);
    b.turn().gap().floor(8).wall().floor(13, { w: 12 }).sorter(3);
    b.turn().gear().floor(9).spring().floor(8);
    b.gap().boss('nutcracker', { hp: 4, hint: 'He charges twice as often as the others. Wait beside the red lane.' });
    b.gap().finish({ hint: 'Into the ring. Next stop: up.' });
  });

  // ---------------------------------------------------- 41 to 45: Star Station

  stage('Low Gravity', W.space, (b) => {
    b.floor(10, { w: 11, hint: 'Gravity is weak here. Jumps go higher and take longer.' });
    b.gap(3.6).floor(11, { w: 10 }).chaser(4).hopper(8);
    b.gap(3.6).floor(13, { w: 9, hint: 'Station security. Wait for the gap, then go together.' }).laser(4).laser(6.7).laser(9.4);
    b.turn().gap(3.6).floor(9).spring().floor(8);
    b.rooms(1.8);
    b.gap().maze(6, 5, { item: true, bots: 3 });
    b.gap().floor(11, { w: 10 }).turn().bridge().floor(11, { w: 10 }).turret(3).turret(6).turret(9);
    b.tiles(5, 8).floor(8);
    b.turn().gap(3.6).floor(12, { w: 12 }).memory(5);
    b.ferry().floor(12, { w: 11 }).charger(4).flyer(8);
    b.turn().gap(3.6).floor(13).boost(7).finish({ hint: 'Into the ring.' });
  });

  stage('Docking Bay', W.space, (b) => {
    b.floor(13, { w: 12 }).sorter(3);
    b.gear().floor(8).gear().floor(8);
    b.turn().gap().floor(11, { w: 10, hint: 'Laser gate. The scissors cut it. Nobody knows why.' }).turn().cut().gap().floor(10).flyer(4).flyer(7);
    b.gap().floor(14, { w: 13.5 }).sweeper(7);
    b.gap().floor(15, { w: 9 }).laser(4).beam(6, 10.8);
    b.turn().tiles(4, 8).floor(8);
    b.lift(5).floor(12, { w: 10 }).mirror(4, { band: true }).mirror(8, { band: true });
    b.rooms(1.8);
    b.gap().maze(6, 5, { item: true, bots: 4 });
    b.gap().floor(8).turn().wall().floor(11, { w: 10 }).hopper(4).hopper(8);
    b.gap().finish({ hint: 'Into the ring.' });
  });

  stage('Asteroid Belt', W.space, (b) => {
    b.floor(10, { w: 11 });
    b.slabs(6).floor(10).charger(6);
    b.turn().gap(3.6).floor(9).spring().floor(9).spring().floor(9).spring().floor(8);
    b.rooms();
    b.gap().floor(12, { w: 12 }).together();
    b.shuffle([
      (c) => c.tiles(3, 8).floor(8).turn(),
      (c) => c.gap().floor(11, { w: 10 }).turn().bridge().floor(10).turret(5),
      (c) => c.gap(3.6).floor(13).boost(7).floor(10).chaser(4).chaser(7).turn()
    ]);
    b.gap().floor(9).errand(true);
    b.rooms();
    b.turn().gap().maze(6, 5, { item: true, bots: 4 });
    b.gap().floor(14, { w: 10 });
    b.sling().finish({ hint: 'Into the ring.' });
  });

  stage('First Contact', W.space, (b) => {
    b.floor(10, { w: 11, hint: 'They do not come in peace.' });
    b.gap(3.6).floor(13, { w: 11 }).chaser(3).chaser(6).chaser(9).props(3);
    b.turn().gap().floor(12, { w: 12 }).memory(6);
    b.tiles(5, 8).floor(8);
    b.rooms();
    b.turn().gap().floor(11, { w: 10 }).turn().cut().ferry().floor(12, { w: 11 }).flyer(3).flyer(6).flyer(9);
    b.gap().floor(9, { hint: 'It walks through your footsteps. Do not stop.' }).hunt(2).gap(3.4).floor(8).laser(4.2).turn().gap().floor(8).gap().floor(8).safe();
    b.gear().floor(13, { w: 12 }).sorter(3);
    b.turn().gap().floor(8).wall().floor(12, { w: 10 }).turret(3).charger(7).turret(10);
    b.rooms();
    b.gap().maze(6, 5, { item: true, bots: 4 });
    b.gap().finish({ hint: 'Into the ring.' });
  });

  stage('The Alien Emperor', W.space, (b) => {
    b.floor(13, { w: 11 }).boost(7).floor(11, { w: 10 }).hopper(4).hopper(8);
    b.turn().gap().floor(11, { w: 10 }).turn().bridge().floor(9).spring().floor(8);
    b.tiles(4, 8).floor(8);
    b.turn().gap(3.6).floor(12, { w: 10 }).mirror(4, { count: 5 }).flyer(8);
    b.rooms(1.8);
    b.gap().maze(6, 5, { item: true, bots: 4 });
    b.gap().floor(12, { w: 12 }).together();
    b.turn().gear().floor(11, { w: 10 }).chaser(4).chaser(7);
    b.gap().floor(14, { w: 9 }).laser(4).laser(7).laser(10).gap().floor(8);
    b.gap().boss('alienking', { hp: 5, hint: 'Meteors land where you stand. Pick up what is left of them and throw it back.' });
    b.gap().finish({ hint: 'Into the ring. Back in time.' });
  });

  // ----------------------------------------------------- 46 to 50: Dino Valley

  stage('Footprints', W.dino, (b) => {
    b.floor(10, { w: 11 }).props(2);
    b.gap().floor(12, { w: 11, hint: 'Raptors are fast. Throw something.' }).chaser(4).chaser(7).chaser(10).props(2);
    b.turn().gap().floor(11, { w: 10 }).turn().cut().gap().maze(6, 5, { item: true, bots: 4 });
    b.gap().floor(9).spring().floor(11, { w: 10 }).charger(4).charger(8);
    b.turn().tiles(5, 8).floor(8);
    b.rooms();
    b.gap().floor(13, { w: 12 }).sorter(4);
    b.turn().slabs(5).floor(12, { w: 10 }).mud(3, 5).turret(10);
    b.rooms();
    b.gap().floor(8).wall().floor(13).boost().finish({ hint: 'Into the ring.' });
  });

  stage('Tar Pits', W.dino, (b) => {
    b.floor(12, { w: 10 }).mud(3, 7);
    b.gap().floor(13, { w: 11 }).mud(2.5, 4).charger(9).mud(8.5, 2.5);
    b.turn().gap().floor(12, { w: 12 }).memory(6);
    b.tiles(3, 8).floor(8);
    b.turn().ferry(7).floor(11, { w: 10 }).hopper(3.5).hopper(7.5).flyer(5.5);
    b.rooms();
    b.gap().floor(11, { w: 10 }).turn().bridge().floor(9).errand(true);
    b.gap().floor(14, { w: 13.5 }).sweeper(7);
    b.turn().gap().floor(14, { w: 10 }).bricks(3);
    b.sling().floor(8);
    b.rooms();
    b.gap().maze(6, 5, { item: true, bots: 4 });
    b.gap().finish({ hint: 'Into the ring.' });
  });

  stage('Egg Thieves', W.dino, (b) => {
    b.floor(10, { w: 11, hint: 'Their nest, your way through.' }).props(3);
    b.gear().floor(8).gear().floor(8);
    b.turn().gap().floor(13, { w: 11 }).chaser(3).charger(6).chaser(9).turret(11);
    b.gap().floor(9).spring().floor(9).spring().floor(10).flyer(3).flyer(7);
    b.rooms(1.8);
    b.turn().gap().floor(12, { w: 12 }).together();
    b.shuffle([
      (c) => c.tiles(5, 8).floor(8).turn(),
      (c) => c.gap().floor(13).boost().floor(13).boost().floor(8).turn(),
      (c) => c.gap().floor(8).wall().floor(8).wall().floor(8).turn()
    ]);
    b.gap().maze(6, 5, { item: true, bots: 4 });
    b.gap().floor(11, { w: 10 }).turn().cut().gap().finish({ hint: 'Into the ring.' });
  });

  stage('Stampede', W.dino, (b) => {
    b.floor(13, { w: 11 }).boost().floor(13, { w: 12 }).charger(3).charger(7).charger(11);
    b.turn().tiles(4, 8).floor(8);
    b.gap().floor(13, { w: 12 }).sorter(4);
    b.turn().slabs(6).floor(12, { w: 10 }).mirror(4, { band: true }).mirror(8, { band: true });
    b.rooms();
    b.gap().floor(8).wall().floor(14, { w: 10 }).chaser(4).chaser(8);
    b.sling().floor(8).gap().floor(11, { w: 10 }).turn().bridge().floor(10).hopper(5);
    b.rooms();
    b.gap().maze(6, 5, { item: true, bots: 4 });
    b.gap().floor(9).hunt(2).gap().floor(8).turn().gap().floor(13, { w: 9 }).wind().gap().floor(8).safe();
    b.gap().floor(8).turn().ferry(7).floor(11, { w: 10 }).turret(3).turret(8).flyer(5.5);
    b.gap().finish({ hint: 'Into the ring.' });
  });

  stage('Tyrant of the Valley', W.dino, (b) => {
    b.floor(10, { w: 11 });
    b.gap().floor(12, { w: 11 }).chaser(4).hopper(7).chaser(10);
    b.turn().tiles(5, 8).floor(8);
    b.gap().floor(12, { w: 12 }).memory(6);
    b.turn().gap().floor(9).spring().floor(11, { w: 10 }).turn().cut().gap().floor(13).boost().floor(8);
    b.rooms(1.8);
    b.gap().maze(6, 5, { item: true, bots: 4 });
    b.gap().floor(8).turn().wall().floor(11, { w: 10 }).flyer(3.5).charger(7);
    b.slabs(5).floor(8);
    b.gap().boss('trex', { hp: 5, hint: 'The T-Rex runs, roars and stomps. It tires like everybody else.' });
    b.gap().finish({ hint: 'Into the ring. One world left.' });
  });

  // ------------------------------------------------------ 51 to 55: Dream Core
  // Every floor comes from another world.

  stage('Falling Asleep', W.dream, (b) => {
    b.floor(10, { w: 11, hint: 'Pieces of every world, in no order at all.' });
    b.gap().floor(12, { w: 10 }).mirror(5.5, { band: true }).chaser(9);
    b.turn().gap().floor(9).spring().floor(11, { w: 10, ice: true }).hopper(4).turret(8);
    b.tiles(4, 8).floor(8);
    b.rooms();
    b.turn().gap().floor(11, { w: 10 }).turn().bridge().floor(13, { w: 12 }).sorter(4);
    b.gap().maze(6, 5, { item: true, bots: 4 });
    b.gap().floor(13).boost().floor(11, { w: 10 }).flyer(3.5).charger(7);
    b.rooms();
    b.turn().gap().floor(8).wall().finish({ hint: 'Into the ring.' });
  });

  stage('Staircase to Nowhere', W.dream, (b) => {
    b.floor(9, { w: 11 }).spring().floor(8).wall().floor(9).spring().floor(10).chaser(5);
    b.turn().lift(5).floor(12, { w: 12 }).memory(6);
    b.ferry(7).floor(12, { w: 11 }).charger(4).charger(9);
    b.turn().tiles(5, 8).floor(8);
    b.gear().floor(8).gear().floor(8);
    b.rooms();
    b.turn().gap().floor(11, { w: 10 }).turn().cut().gap().floor(14, { w: 10 });
    b.sling().floor(8).gap().floor(11, { w: 10 }).hopper(3.5).hopper(7.5);
    b.rooms();
    b.gap().maze(6, 5, { item: true, bots: 4 });
    b.gap().finish({ hint: 'Into the ring.' });
  });

  stage('Backwards Day', W.dream, (b) => {
    b.floor(12, { w: 10, hint: 'Left is right today.' }).mirror(5, { band: true });
    b.gap().floor(13, { w: 10 }).mirror(4, { count: 5 }).bot(8).turret(11);
    b.turn().tiles(3, 8).floor(8);
    b.gap().floor(12, { w: 12 }).together();
    b.turn().gap().floor(13).boost().floor(12, { w: 10 }).mirror(5, { band: true }).flyer(9);
    b.rooms();
    b.gap().floor(11, { w: 10 }).turn().bridge().floor(9).errand(true);
    b.gap().floor(14, { w: 13.5, ice: true }).sweeper(7);
    b.turn().gap().floor(8).wall().floor(12, { w: 11 }).chaser(3).chaser(6).charger(9.5);
    b.rooms();
    b.gap().maze(6, 5, { item: true, bots: 4 });
    b.gap().finish({ hint: 'Into the ring.' });
  });

  stage('Last Dream', W.dream, (b) => {
    b.floor(10, { w: 11 });
    b.slabs(6).floor(13, { w: 12 }).sorter(4);
    b.turn().gap().floor(13, { w: 11 }).turret(3).hopper(6).flyer(9).turret(11);
    b.gap().floor(9).spring().floor(8).turn().wall().floor(8);
    b.tiles(5, 8).floor(8);
    b.rooms();
    b.turn().gap().floor(12, { w: 12 }).memory(6);
    b.gap().floor(11, { w: 10 }).turn().cut().ferry(7).floor(13, { w: 12 }).charger(3).chaser(7).charger(11);
    b.rooms();
    b.gap().maze(6, 5, { item: true, bots: 4 });
    b.gap().floor(14, { w: 10 });
    b.sling().floor(13).boost().finish({ hint: 'Into the ring. Tomorrow there is school.' });
  });

  stage('The Escape Rift', W.dream, (b) => {
    b.floor(10, { w: 11, hint: 'Three of them stand between you and the rift.' });
    b.gap().boss('gorilla', { hp: 3, hint: 'You know this one. Keep moving.' });
    b.turn().tiles(5, 8).floor(8);
    b.gap().floor(9).spring().floor(11, { w: 10 }).turn().bridge().floor(8);
    b.gap().boss('trex', { hp: 4, hint: 'Beside the lane, not in it.' });
    b.turn().gap().floor(12, { w: 12 }).together();
    b.gap().floor(13).boost().floor(11, { w: 10, ice: true }).flyer(4).flyer(8);
    b.gap().floor(9, { hint: 'They are back. All of them.' }).hunt(3).gap().floor(13, { w: 9 }).wind().laser(6.5).gap().floor(8).safe();
    b.rooms(1.8);
    b.gap().floor(8).turn().wall().floor(8);
    b.gap().boss('dragon', { hp: 6, hint: 'The last one. Dodge, breathe, strike.' });
    b.gap().floor(14, { w: 10, hint: 'One last slingshot. The rift is on the other side.' });
    b.sling().finish({ hint: 'All of you, together. Jump through.' });
  });

  // levels2.js adds the rest to the same list and updates the length.
  TH.campaignLength = campaign.length;
  TH.levels = campaign;
})();
