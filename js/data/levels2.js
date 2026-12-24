/*
 * Tethered High - stages 56 to 125
 *
 * The Escape Rift did not lead home. It led deeper into the game, through fourteen
 * more worlds (worlds.js), to the Last Bell.
 *
 * Same rules as levels.js, and the same builder. New here are the pad puzzles from
 * puzzles.js: lanterns, catch, offbeat, and memory played backwards or by ear. Each
 * world mixes them with the older challenges in its own way, so no two stages play
 * alike. Stages 60, 65, 70 and so on end with a super boss.
 */
(function () {
  'use strict';

  const TH = window.TetheredHigh;
  const W = TH.worlds, stage = TH.addStage;
  const CALM = { y: -4.2, rise: 0, max: -4.2 }, RISING = { y: -5, rise: 0.07, max: 0.6 };

  // More rooms for b.rooms(), only in these later stages.
  TH.rooms.push(
    { from: 0.52, build: (b) => b.gap().floor(13, { w: 12 }).lanterns().gap().floor(8) },
    { from: 0.52, build: (b) => b.gap().floor(13, { w: 12 }).catch(3 + Math.round(b.hard * 3)).gap().floor(8) },
    { from: 0.55, build: (b) => b.gap().floor(13, { w: 12 }).offbeat(2 + Math.round(b.hard * 2)).gap().floor(8) },
    { from: 0.6, build: (b) => b.gap().floor(13, { w: 12 }).memory(3 + Math.round(b.hard * 2), { reverse: true }).gap().floor(8) },
    { from: 0.65, build: (b) => b.gap().floor(13, { w: 12 }).memory(3 + Math.round(b.hard), { quiet: true }).gap().floor(8) },
    { from: 0.6, build: (b) => b.gap().floor(12, { w: 10 }).mirror(4, { count: 5 }).turret(10).gap().floor(8) },
    { from: 0.7, build: (b) => b.slabs(3).floor(12, { w: 10 }).crowd(4, 9).gap().floor(8) }
  );

  // ------------------------------------------- 56 to 60: Campus After Dark

  stage('Night Shift', W.nightcampus, (b) => {
    b.floor(10, { w: 11, hint: 'The rift did not lead home. It led back to school, at night. Something is different here.' });
    b.gap().floor(13, { w: 12, hint: 'Lantern pads. Each step switches the pad and the two beside it. Light all four.' }).lanterns();
    b.turn().gap().floor(11, { w: 10 }).bot(4).chaser(8);
    b.gap().floor(9).spring().floor(8);
    b.rooms();
    b.turn().gap().maze(4, 4, { item: true, bots: 1 });
    b.gap().floor(13, { w: 12 }).lanterns();
    b.gap().floor(8).wall().floor(8);
    b.turn().tiles(4, 6).floor(8);
    b.gap().finish({ hint: 'Into the ring.' });
  }, { par: 200 });

  stage('Hall Monitor', W.nightcampus, (b) => {
    b.floor(10, { w: 11 });
    b.gap().floor(13, { w: 12, hint: 'One pad lights at a time. Catch it before it moves on.' }).catch(4);
    b.turn().gap().floor(12, { w: 10 }).turret(4).flyer(8);
    b.gap().floor(13).boost().floor(9);
    b.rooms();
    b.turn().gap().floor(11, { w: 10 }).turn().cut().gap().floor(8);
    b.gap().floor(13, { w: 12 }).catch(5);
    b.turn().ferry().floor(9).errand(true);
    b.gap().floor(12, { w: 10 }).mirror(5.5, { band: true });
    b.gap().finish({ hint: 'Into the ring.' });
  }, { par: 150 });

  stage('Music Room', W.nightcampus, (b) => {
    b.floor(10, { w: 11, hint: 'Listen. The piano in the dark plays the pads in order.' });
    b.gap().floor(13, { w: 12, hint: 'Three pads blink to the beat. One is late. Step on the late one, once for each round.' }).offbeat(3);
    b.turn().gap().floor(11, { w: 10 }).hopper(4).hopper(8);
    b.tiles(3, 6).floor(8);
    b.rooms();
    b.turn().gap().floor(13, { w: 12 }).memory(4);
    b.gap().floor(14, { w: 10 });
    b.sling().floor(8);
    b.turn().gap().floor(12, { w: 10 }).wind();
    b.gap().finish({ hint: 'Into the ring.' });
  }, { par: 150 });

  stage('Backwards Exam', W.nightcampus, (b) => {
    b.floor(10, { w: 11 });
    b.gap().floor(13, { w: 12, hint: 'Watch the order, then step on the pads backwards: the last one first.' }).memory(3, { reverse: true });
    b.turn().gap().floor(12, { w: 10, hint: 'Pink tiles turn your stick around.' }).mirror(5, { band: true }).bot(9);
    b.gap().floor(11, { w: 10 }).turn().bridge().floor(8);
    b.rooms();
    b.turn().gap().maze(4, 5, { item: true, bots: 2 });
    b.gap().floor(13, { w: 12 }).memory(4, { reverse: true });
    b.gap().floor(9).hunt(1).gap().floor(7, { w: 6.5 }).turn().gap().floor(8).gap().floor(8).safe();
    b.gap().finish({ hint: 'Into the ring.' });
  }, { par: 250 });

  stage('The Night Janitor', W.nightcampus, (b) => {
    b.floor(10, { w: 11, hint: 'Someone is still working late. Someone very big.' });
    b.gap().floor(13, { w: 12 }).lanterns();
    b.turn().gap().floor(11, { w: 10 }).chaser(4).charger(8);
    b.rooms();
    b.gap().floor(13, { w: 12 }).catch(5);
    b.turn().gap().floor(8).wall().floor(8);
    b.tiles(4, 7).floor(8);
    b.gap().boss('robot', { hp: 5, hint: 'The night robot. It charges, sweeps and slams. Dodge, then {PUNCH} while it rests.' });
    b.gap().finish({ hint: 'Into the ring. The halls are quiet again.' });
  }, { par: 300 });

  // ----------------------------------------------- 61 to 65: Obsidian Forge

  stage('Cold Iron', W.obsidian, (b) => {
    b.floor(10, { w: 11, hint: 'A forge of black glass. The lava is calm for now.' });
    b.slabs(4).floor(8);
    b.turn().gap().floor(13, { w: 12 }).lanterns();
    b.gap().floor(14, { w: 4.6 }).vent(4).vent(9.6);
    b.rooms();
    b.turn().gap().floor(11, { w: 10 }).charger(4).turret(8);
    b.gap().floor(13).boost().floor(9);
    b.slabs(3).floor(8).turn().gear().floor(8);
    b.slabs(2).finish({ hint: 'Into the ring.' });
  }, { lava: CALM, par: 190 });

  stage('Bellows', W.obsidian, (b) => {
    b.floor(10, { w: 11, hint: 'The lava rises. Every checkpoint pushes it back down.' });
    b.gap().floor(11, { w: 10 }).chaser(4).hopper(8);
    b.gap().floor(8).turn().wall().floor(8, { hint: 'High ground stays safe for longer.' });
    b.gap().floor(13, { w: 12 }).catch(4);
    b.rooms();
    b.turn().lift(3).floor(14, { w: 4.6 }).vent(3.8).vent(9.4);
    b.gap().floor(11, { w: 10 }).turn().bridge().floor(8);
    b.slabs(4).floor(8);
    b.gap().finish({ hint: 'Into the ring.' });
  }, { lava: RISING, par: 150 });

  stage('Anvil Drums', W.obsidian, (b) => {
    b.floor(10, { w: 11 });
    b.gap().floor(13, { w: 12, hint: 'The anvils beat in time. One of them is late.' }).offbeat(3);
    b.turn().slabs(4).floor(11, { w: 10 }).flyer(4).flyer(8);
    b.gap().floor(14, { w: 13.5 }).sweeper(7);
    b.rooms();
    b.shuffle([
      (c) => c.gap().maze(5, 5, { item: true, bots: 2 }).gap().floor(8),
      (c) => c.gap().floor(13, { w: 12 }).lanterns().turn(),
      (c) => c.ferry().floor(14, { w: 4.6 }).vent(3.8).vent(9.4).gap().floor(8).turn()
    ]);
    b.gap().floor(14, { w: 10 });
    b.sling().floor(8);
    b.slabs(3).finish({ hint: 'Into the ring.' });
  }, { lava: CALM, par: 340 });

  stage('Molten Mirror', W.obsidian, (b) => {
    b.floor(10, { w: 11 });
    b.gap().floor(12, { w: 10, hint: 'Left is right on the pink tiles. Jump over them.' }).mirror(5.5, { band: true });
    b.turn().gap().floor(13, { w: 12 }).memory(4, { reverse: true });
    b.gap().floor(13, { w: 9 }).beam(4, 9.4);
    b.rooms();
    b.turn().gap().floor(9).hunt(1).tiles(3, 6).floor(8).turn().gap().floor(8).safe();
    b.gap().floor(13, { w: 12 }).sorter(3);
    b.turn().gear().floor(8);
    b.slabs(3).finish({ hint: 'Into the ring.' });
  }, { lava: RISING, par: 160 });

  stage('Heart of the Forge', W.obsidian, (b) => {
    b.floor(10, { w: 11, hint: 'The forge has a keeper. It breathes fire.' });
    b.slabs(4).floor(11, { w: 10 }).chaser(4).charger(8);
    b.gap().floor(13, { w: 12 }).lanterns();
    b.rooms();
    b.turn().gap().floor(14, { w: 4.8 }).vent(3.8).vent(9.4);
    b.gap().floor(13, { w: 12 }).catch(5);
    b.gap().floor(8).wall().floor(8);
    b.slabs(3).boss('dragon', { hp: 5, hint: 'The forge dragon. The cone on the floor shows the fire. Go round to the side.' });
    b.gap().finish({ hint: 'Into the ring.' });
  }, { lava: CALM, par: 240 });

  // ---------------------------------------------- 66 to 70: Crystal Caverns

  stage('Glow Stones', W.crystal, (b) => {
    b.floor(10, { w: 11, hint: 'Deep under the ground the crystals hum. Each one has its own note.' });
    b.gap().floor(13, { w: 12, hint: 'These pads barely glow. Listen to the notes and step on them in the same order.' }).memory(3, { quiet: true });
    b.turn().gap().floor(12, { w: 9 }).laser(4.2).laser(8.2);
    b.tiles(3, 6).floor(8);
    b.rooms();
    b.turn().gap().maze(4, 5, { item: true, bots: 2 });
    b.gap().floor(13, { w: 12 }).offbeat(3);
    b.gap().floor(9).spring().floor(8);
    b.gap().finish({ hint: 'Into the ring.' });
  }, { par: 230 });

  stage('Prism Hall', W.crystal, (b) => {
    b.floor(10, { w: 11 });
    b.gap().floor(13, { w: 10 }).mirror(4, { count: 5 }).bot(8).turret(11);
    b.turn().gap().floor(13, { w: 12 }).lanterns();
    b.gap().floor(15, { w: 9 }).laser(4).beam(6, 10.6);
    b.rooms();
    b.turn().gap().floor(11, { w: 10 }).turn().cut().gap().floor(8);
    b.gap().floor(13, { w: 12 }).catch(5);
    b.gap().floor(14, { w: 10 });
    b.sling().floor(8);
    b.gap().finish({ hint: 'Into the ring.' });
  }, { par: 150 });

  stage('Echo Chamber', W.crystal, (b) => {
    b.floor(10, { w: 11, hint: 'Every sound comes back twice in here.' });
    b.gap().floor(13, { w: 12 }).memory(4, { quiet: true });
    b.turn().gap().floor(11, { w: 10 }).hopper(4).flyer(8);
    b.gap().floor(13, { w: 12 }).memory(3, { reverse: true });
    b.rooms();
    b.turn().lift(3).floor(12, { w: 10 }).crowd(4, 9);
    b.gap().floor(13, { w: 12 }).offbeat(4);
    b.gap().floor(8).wall().floor(8);
    b.gap().finish({ hint: 'Into the ring.' });
  }, { par: 150 });

  stage('Fault Line', W.crystal, (b) => {
    b.floor(10, { w: 11 });
    b.slabs(4).floor(8);
    b.turn().gap().floor(14, { w: 13.5 }).sweeper(7);
    b.tiles(4, 7).floor(8);
    b.rooms();
    b.turn().gap().floor(9).hunt(2).gap().floor(7, { w: 6.5 }).turn().gap().floor(8).gap().floor(8).safe();
    b.gap().floor(13, { w: 12 }).lanterns();
    b.gap().floor(13).boost().floor(9);
    b.turn().gear().floor(8);
    b.gap().finish({ hint: 'Into the ring.' });
  }, { par: 200 });

  stage('The Crystal Yeti', W.crystal, (b) => {
    b.floor(10, { w: 11, hint: 'Something white and enormous lives at the bottom of the cave.' });
    b.gap().floor(13, { w: 12 }).memory(4, { quiet: true });
    b.turn().gap().floor(12, { w: 9 }).laser(4.2).laser(8.2);
    b.rooms();
    b.gap().floor(13, { w: 12 }).offbeat(4);
    b.turn().tiles(4, 7).floor(8);
    b.gap().floor(11, { w: 10 }).turn().bridge().floor(8);
    b.gap().boss('yeti', { hp: 5, hint: 'It blows ice in a cone and slams the floor. Jump over the ring.' });
    b.gap().finish({ hint: 'Into the ring.' });
  }, { par: 270 });

  // ---------------------------------------------- 71 to 75: Autumn Hollow

  stage('Falling Leaves', W.autumn, (b) => {
    b.floor(10, { w: 11, hint: 'Autumn. The wind picks up the leaves, and anyone who stands too tall.' });
    b.gap().floor(12, { w: 10 }).wind();
    b.turn().gap().floor(13, { w: 12 }).catch(4);
    b.gap().floor(11, { w: 10 }).chaser(4).bot(8);
    b.rooms();
    b.turn().gap().floor(13, { w: 12 }).sorter(3);
    b.gap().floor(9).spring().floor(8);
    b.gap().floor(13, { w: 9 }).wind().laser(6.5);
    b.gap().finish({ hint: 'Into the ring.' });
  }, { par: 150 });

  stage('Pumpkin Patch', W.autumn, (b) => {
    b.floor(10, { w: 11 });
    b.gap().floor(9, { w: 10, hint: 'Pumpkins are heavy. Throw them at what gets in the way.' }).props(3);
    b.turn().gap().floor(13, { w: 12 }).lanterns();
    b.gap().floor(11, { w: 10 }).hopper(4).turret(8);
    b.rooms();
    b.turn().gap().maze(5, 5, { item: true, bots: 2 });
    b.gap().floor(13, { w: 12 }).offbeat(3);
    b.turn().ferry().floor(8);
    b.gap().finish({ hint: 'Into the ring.' });
  }, { par: 150 });

  stage('Crow Field', W.autumn, (b) => {
    b.floor(10, { w: 11, hint: 'The crows dive at you. Step out of the red ring.' });
    b.gap().floor(12, { w: 10 }).flyer(4).flyer(8);
    b.turn().gap().floor(13, { w: 12 }).catch(5);
    b.gap().floor(9).hunt(1).gap().floor(7, { w: 6.5 }).turn().gap().floor(8).gap().floor(8).safe();
    b.rooms();
    b.turn().gap().floor(13, { w: 12 }).memory(4, { reverse: true });
    b.gap().floor(14, { w: 10 });
    b.sling().floor(8);
    b.gap().finish({ hint: 'Into the ring.' });
  }, { par: 540 });

  stage('Harvest Moon', W.autumn, (b) => {
    b.floor(10, { w: 11 });
    b.gap().floor(13, { w: 12 }).together();
    b.turn().gap().floor(12, { w: 9 }).wind().laser(6.5);
    b.gap().floor(13, { w: 12 }).lanterns();
    b.rooms();
    b.turn().gap().floor(11, { w: 10 }).turn().cut().gap().floor(8);
    b.gap().floor(13, { w: 12 }).sorter(3);
    b.gap().floor(13).boost().floor(9);
    b.gap().finish({ hint: 'Into the ring.' });
  }, { par: 230 });

  stage('The Hollow King', W.autumn, (b) => {
    b.floor(10, { w: 11, hint: 'The trees here have been knocked flat. Something heavy walks this way.' });
    b.gap().floor(12, { w: 10 }).wind();
    b.turn().gap().floor(13, { w: 12 }).catch(5);
    b.rooms();
    b.gap().floor(13, { w: 12 }).offbeat(4);
    b.turn().gap().floor(8).wall().floor(8);
    b.tiles(4, 7).floor(8);
    b.slabs(3).boss('gorilla', { hp: 5, hint: 'It throws logs where you stand. Keep moving, and throw some back.' });
    b.gap().finish({ hint: 'Into the ring.' });
  }, { par: 340 });

  // -------------------------------------------- 76 to 80: Haunted Hallways

  stage('Lights Out', W.haunted, (b) => {
    b.floor(10, { w: 11, hint: 'The old wing of the school. The lights went out long ago. Light them again.' });
    b.gap().floor(13, { w: 12 }).lanterns();
    b.turn().gap().floor(11, { w: 10 }).chaser(4).chaser(8);
    b.gap().floor(13, { w: 12 }).lanterns();
    b.rooms();
    b.turn().gap().maze(5, 5, { item: true, bots: 2 });
    b.gap().floor(9).hunt(1).tiles(3, 6).floor(8).turn().gap().floor(8).safe();
    b.gap().finish({ hint: 'Into the ring.' });
  }, { par: 160 });

  stage('Whispering Lockers', W.haunted, (b) => {
    b.floor(10, { w: 11, hint: 'The lockers whisper the order. The pads stay dark.' });
    b.gap().floor(13, { w: 12 }).memory(4, { quiet: true });
    b.turn().gap().floor(12, { w: 10 }).mirror(5.5, { band: true }).bot(9);
    b.gap().floor(11, { w: 10 }).turn().bridge().floor(8);
    b.rooms();
    b.turn().gap().floor(13, { w: 12 }).catch(5);
    b.gap().floor(8).wall().floor(8);
    b.turn().tiles(4, 6).floor(8);
    b.gap().finish({ hint: 'Into the ring.' });
  }, { par: 150 });

  stage('Roll Call', W.haunted, (b) => {
    b.floor(10, { w: 11, hint: 'Roll call. Everyone has to answer at the same time.' });
    b.gap().floor(13, { w: 12 }).together();
    b.turn().gap().floor(12, { w: 10 }).crowd(4, 9);
    b.gap().floor(13, { w: 12 }).offbeat(4);
    b.rooms();
    b.turn().gap().floor(9).hunt(2).gap().floor(7, { w: 6.5 }).turn().gap().floor(8).gap().floor(8).safe();
    b.gap().floor(13, { w: 12 }).memory(4, { reverse: true });
    b.gap().floor(14, { w: 10 });
    b.sling().floor(8);
    b.gap().finish({ hint: 'Into the ring.' });
  }, { par: 240 });

  stage('The Basement', W.haunted, (b) => {
    b.floor(10, { w: 11 });
    b.turn().gap().maze(5, 6, { item: true, bots: 3, hint: 'The basement goes on and on. Find the battery.' });
    b.gap().floor(13, { w: 12 }).lanterns();
    b.rooms();
    b.turn().gap().floor(11, { w: 10 }).turn().cut().gap().floor(8);
    b.gap().floor(13, { w: 12 }).catch(5);
    b.turn().lift(3).floor(12, { w: 10 }).crowd(4, 9);
    b.gap().finish({ hint: 'Into the ring.' });
  }, { par: 180 });

  stage('The Headmaster', W.haunted, (b) => {
    b.floor(10, { w: 11, hint: 'The headmaster has been waiting. He does not like late students.' });
    b.gap().floor(13, { w: 12 }).memory(4, { quiet: true });
    b.turn().gap().floor(11, { w: 10 }).chaser(4).hopper(8);
    b.rooms();
    b.gap().floor(13, { w: 12 }).lanterns();
    b.gap().floor(9).hunt(2).tiles(3, 6).floor(8).turn().gap().floor(8).safe();
    b.gap().boss('zombie', { hp: 5, hint: 'He slams, throws and runs. Wait until he is out of breath, then {PUNCH}.' });
    b.gap().finish({ hint: 'Into the ring. School is out.' });
  }, { par: 270 });

  // ---------------------------------------------- 81 to 85: Neon Night Town

  stage('Late Bus', W.neon, (b) => {
    b.floor(10, { w: 11, hint: 'A town that never sleeps. Every sign blinks to the same beat. Almost every sign.' });
    b.gap().floor(13, { w: 12 }).offbeat(3);
    b.turn().ferry().floor(12, { w: 10 }).charger(4).charger(9);
    b.gap().floor(12, { w: 9 }).laser(4.2).laser(8.2);
    b.rooms();
    b.turn().gap().floor(13, { w: 12 }).catch(5);
    b.gap().floor(13).boost().floor(9);
    b.turn().gap().floor(11, { w: 10 }).turn().cut().gap().floor(8);
    b.gap().finish({ hint: 'Into the ring.' });
  }, { par: 170 });

  stage('Arcade Alley', W.neon, (b) => {
    b.floor(10, { w: 11, hint: 'Arcade games everywhere. Win them to get through.' });
    b.gap().floor(13, { w: 12 }).catch(5);
    b.turn().gap().floor(12, { w: 10 }).mirror(5.5, { band: true }).turret(9);
    b.gap().floor(13, { w: 12 }).lanterns();
    b.rooms();
    b.turn().gap().floor(15, { w: 9 }).laser(4).beam(6, 10.6);
    b.gap().floor(13, { w: 12 }).offbeat(4);
    b.gap().floor(8).wall().floor(8);
    b.gap().finish({ hint: 'Into the ring.' });
  }, { par: 150 });

  stage('Rooftop Signs', W.neon, (b) => {
    b.floor(10, { w: 11 });
    b.gap().floor(9).spring().floor(8);
    b.turn().lift(4).floor(13, { w: 12 }).memory(4, { reverse: true });
    b.gap().floor(14, { w: 10 });
    b.sling().floor(8);
    b.rooms();
    b.turn().gap().floor(13, { w: 9 }).wind().laser(6.5);
    b.gap().floor(13, { w: 12 }).sorter(3);
    b.turn().gear().floor(8);
    b.gap().finish({ hint: 'Into the ring.' });
  }, { par: 160 });

  stage('Traffic Lights', W.neon, (b) => {
    b.floor(10, { w: 11, hint: 'Red, amber, green. Catch the green one.' });
    b.gap().floor(13, { w: 12 }).catch(6);
    b.turn().gap().floor(12, { w: 10 }).charger(4).charger(8);
    b.tiles(4, 7).floor(8);
    b.rooms();
    b.turn().gap().floor(13, { w: 12 }).lanterns();
    b.gap().floor(9).hunt(2).gap().floor(7, { w: 6.5 }).turn().gap().floor(8).gap().floor(8).safe();
    b.gap().floor(13).boost().floor(9);
    b.gap().finish({ hint: 'Into the ring.' });
  }, { par: 240 });

  stage('The Neon Titan', W.neon, (b) => {
    b.floor(10, { w: 11, hint: 'The biggest sign in town is not a sign at all.' });
    b.gap().floor(13, { w: 12 }).offbeat(4);
    b.turn().gap().floor(15, { w: 9 }).laser(4).beam(6, 10.6);
    b.rooms();
    b.gap().floor(13, { w: 12 }).catch(6);
    b.turn().ferry().floor(8);
    b.gap().floor(8).wall().floor(8);
    b.gap().boss('robot', { hp: 6, hint: 'It charges in a straight line and sweeps the floor. Stay out of the red lanes.' });
    b.gap().finish({ hint: 'Into the ring.' });
  }, { par: 350 });

  // ------------------------------------------------- 86 to 90: Cocoa Canyon

  stage('Hot Chocolate', W.cocoa, (b) => {
    b.floor(10, { w: 11, hint: 'Thick cocoa slows your feet. Jumping helps.' });
    b.gap().floor(11, { w: 10 }).mud(3, 4.5).bot(9);
    b.turn().gap().floor(13, { w: 12 }).lanterns();
    b.gear().floor(8);
    b.rooms();
    b.turn().gap().floor(13, { w: 12 }).sorter(3);
    b.gap().floor(11, { w: 10 }).mud(3, 4.5).hopper(8);
    b.gap().floor(9).spring().floor(8);
    b.gap().finish({ hint: 'Into the ring.' });
  }, { par: 150 });

  stage('Wafer Bridge', W.cocoa, (b) => {
    b.floor(10, { w: 11 });
    b.tiles(4, 6).floor(8);
    b.turn().gap().floor(11, { w: 10 }).turn().bridge().floor(8);
    b.gap().floor(13, { w: 12 }).catch(5);
    b.rooms();
    b.turn().gap().floor(13, { w: 10 }).mirror(4, { count: 5 }).bot(8).turret(11);
    b.gap().floor(13, { w: 12 }).memory(4, { reverse: true });
    b.gap().floor(14, { w: 10 });
    b.sling().floor(8);
    b.gap().finish({ hint: 'Into the ring.' });
  }, { par: 210 });

  stage('Truffle Mine', W.cocoa, (b) => {
    b.floor(10, { w: 11, hint: 'The mine carts run on their own. So do the truffles.' });
    b.turn().gap().maze(5, 5, { item: true, bots: 3 });
    b.gap().floor(13, { w: 12 }).offbeat(4);
    b.gear().floor(8).gear().floor(8);
    b.rooms();
    b.turn().gap().floor(11, { w: 10 }).mud(3, 4.5).charger(8);
    b.gap().floor(13, { w: 12 }).lanterns();
    b.turn().ferry(7).floor(8);
    b.gap().finish({ hint: 'Into the ring.' });
  }, { par: 170 });

  stage('Sweet Tooth', W.cocoa, (b) => {
    b.floor(10, { w: 11 });
    b.gap().floor(13, { w: 12 }).sorter(4);
    b.turn().gap().floor(12, { w: 10 }).crowd(4, 9);
    b.gap().floor(13, { w: 12 }).catch(6);
    b.rooms();
    b.turn().gap().floor(9).hunt(2).tiles(3, 6).floor(8).turn().gap().floor(8).safe();
    b.gap().floor(13, { w: 12 }).memory(4, { quiet: true });
    b.gap().floor(13).boost().floor(9);
    b.gap().finish({ hint: 'Into the ring.' });
  }, { par: 220 });

  stage('The Cocoa Giant', W.cocoa, (b) => {
    b.floor(10, { w: 11, hint: 'Something big and wobbly guards the bottom of the canyon.' });
    b.gap().floor(11, { w: 10 }).mud(3, 4.5).hopper(8);
    b.turn().gap().floor(13, { w: 12 }).lanterns();
    b.rooms();
    b.gap().floor(13, { w: 12 }).sorter(3);
    b.turn().gear().floor(8);
    b.gap().floor(8).wall().floor(8);
    b.gap().boss('gummy', { hp: 6, hint: 'He jumps far and lands heavily. Leave the big red circle.' });
    b.gap().finish({ hint: 'Into the ring.' });
  }, { par: 260 });

  // ------------------------------------------- 91 to 95: Winter Festival

  stage('Snow Lanterns', W.festival, (b) => {
    b.floor(10, { w: 11, hint: 'A winter festival. Light the lanterns so the parade can start.' });
    b.gap().floor(13, { w: 12 }).lanterns();
    b.turn().gap().floor(12, { w: 10, ice: true }).bot(4).bot(8);
    b.gap().floor(13, { w: 12 }).lanterns();
    b.rooms();
    b.turn().gap().floor(12, { w: 10 }).wind();
    b.gap().floor(13, { w: 12 }).together();
    b.gap().floor(9).spring().floor(8);
    b.gap().finish({ hint: 'Into the ring.' });
  }, { par: 150 });

  stage('Sleigh Bells', W.festival, (b) => {
    b.floor(10, { w: 11, hint: 'The sleigh bells ring in time. One of them does not.' });
    b.gap().floor(13, { w: 12 }).offbeat(4);
    b.turn().gap().floor(14, { w: 13.5, ice: true }).sweeper(7);
    b.gap().floor(13).boost().floor(9);
    b.rooms();
    b.turn().gap().floor(13, { w: 12 }).memory(4, { quiet: true });
    b.gap().floor(11, { w: 10 }).turn().cut().gap().floor(8);
    b.tiles(4, 7).floor(8);
    b.gap().finish({ hint: 'Into the ring.' });
  }, { par: 210 });

  stage('Gift Exchange', W.festival, (b) => {
    b.floor(10, { w: 11, hint: 'Every gift goes under the right tree.' });
    b.gap().floor(13, { w: 12 }).sorter(4);
    b.turn().gap().floor(12, { w: 10, ice: true }).chaser(4).chaser(8);
    b.gap().floor(13, { w: 12 }).catch(6);
    b.rooms();
    b.turn().gap().maze(5, 5, { item: true, bots: 3 });
    b.gap().floor(14, { w: 10 });
    b.sling().floor(8);
    b.gap().finish({ hint: 'Into the ring.' });
  }, { par: 240 });

  stage('Ice Parade', W.festival, (b) => {
    b.floor(10, { w: 11 });
    b.gap().floor(13, { w: 12 }).together();
    b.turn().gap().floor(13, { w: 9 }).wind().laser(6.5);
    b.gap().floor(13, { w: 12 }).memory(5, { reverse: true });
    b.rooms();
    b.turn().gap().floor(9).hunt(2).gap().floor(7, { w: 6.5 }).turn().gap().floor(8).gap().floor(8).safe();
    b.gap().floor(13, { w: 12 }).lanterns();
    b.gap().floor(8).wall().floor(8);
    b.gap().finish({ hint: 'Into the ring.' });
  }, { par: 210 });

  stage('The Festival Yeti', W.festival, (b) => {
    b.floor(10, { w: 11, hint: 'Someone was not invited to the festival. He came anyway.' });
    b.gap().floor(13, { w: 12 }).offbeat(4);
    b.turn().gap().floor(12, { w: 10, ice: true }).crowd(4, 9);
    b.rooms();
    b.gap().floor(13, { w: 12 }).lanterns();
    b.turn().gap().floor(12, { w: 10 }).wind();
    b.gap().floor(11, { w: 10 }).turn().bridge().floor(8);
    b.gap().boss('yeti', { hp: 6, hint: 'Ice in a cone, a slam in a ring. Jump the ring, step aside from the cone.' });
    b.gap().finish({ hint: 'Into the ring.' });
  }, { par: 280 });

  // ---------------------------------------------------- 96 to 100: Moon Base

  stage('Moonwalk', W.moon, (b) => {
    b.floor(10, { w: 11, hint: 'Even less gravity than the station. Every jump lasts and lasts.' });
    b.gap(4).floor(9);
    b.turn().gap().floor(13, { w: 12 }).catch(5);
    b.gap().floor(14, { w: 10 });
    b.sling().floor(8);
    b.rooms();
    b.turn().gap().floor(12, { w: 9 }).laser(4.2).laser(8.2);
    b.gap().floor(13, { w: 12 }).memory(4, { reverse: true });
    b.gap().floor(13).boost().floor(9);
    b.gap().finish({ hint: 'Into the ring.' });
  }, { par: 250 });

  stage('Crater Hop', W.moon, (b) => {
    b.floor(10, { w: 11 });
    b.tiles(4, 7).floor(8);
    b.turn().gap().floor(13, { w: 12 }).lanterns();
    b.gap().floor(9).spring().floor(8);
    b.rooms();
    b.turn().ferry().floor(12, { w: 10 }).crowd(4, 9);
    b.gap().floor(13, { w: 12 }).offbeat(4);
    b.gap().floor(15, { w: 9 }).laser(4).beam(6, 10.6);
    b.gap().finish({ hint: 'Into the ring.' });
  }, { par: 220 });

  stage('Signal Tower', W.moon, (b) => {
    b.floor(10, { w: 11, hint: 'The tower sends a signal home. Repeat it, note by note.' });
    b.gap().floor(13, { w: 12 }).memory(5, { quiet: true });
    b.turn().lift(4).floor(12, { w: 10 }).flyer(4).flyer(8);
    b.gap().floor(13, { w: 12 }).catch(6);
    b.rooms();
    b.turn().gap().floor(11, { w: 10 }).turn().cut().gap().floor(8);
    b.gap().floor(13, { w: 12 }).sorter(4);
    b.turn().gear().floor(8);
    b.gap().finish({ hint: 'Into the ring.' });
  }, { par: 220 });

  stage('Dark Side', W.moon, (b) => {
    b.floor(10, { w: 11 });
    b.gap().floor(9).hunt(2).gap().floor(7, { w: 6.5 }).turn().gap().floor(8).gap().floor(8).safe();
    b.gap().floor(13, { w: 12 }).lanterns();
    b.turn().gap().floor(13, { w: 9 }).wind().laser(6.5);
    b.rooms();
    b.turn().gap().maze(5, 6, { item: true, bots: 3 });
    b.gap().floor(13, { w: 12 }).offbeat(4);
    b.gap().floor(14, { w: 10 });
    b.sling().floor(8);
    b.gap().finish({ hint: 'Into the ring.' });
  }, { par: 320 });

  stage('The Moon Emperor', W.moon, (b) => {
    b.floor(10, { w: 11, hint: 'The emperor has a new palace, and a new crown.' });
    b.gap().floor(13, { w: 12 }).catch(6);
    b.turn().gap().floor(15, { w: 9 }).laser(4).beam(6, 10.6);
    b.rooms();
    b.gap().floor(13, { w: 12 }).memory(5, { reverse: true });
    b.turn().tiles(4, 7).floor(8);
    b.gap().floor(8).wall().floor(8);
    b.gap().boss('alienking', { hp: 6, hint: 'Meteors land where you stand. Pick up what is left of them and throw it back.' });
    b.gap().finish({ hint: 'Into the ring.' });
  }, { par: 460 });

  // ----------------------------------------------- 101 to 105: Jungle Ruins

  stage('Overgrown', W.ruins, (b) => {
    b.floor(10, { w: 11, hint: 'Old stones under the vines. The ruins still remember their puzzles.' });
    b.gap().floor(13, { w: 12 }).lanterns();
    b.turn().gap().floor(11, { w: 10 }).turn().cut().gap().floor(8);
    b.gap().floor(11, { w: 10 }).chaser(4).charger(8);
    b.rooms();
    b.turn().gap().maze(5, 6, { item: true, bots: 3 });
    b.gap().floor(13, { w: 12 }).memory(5, { reverse: true });
    b.gap().floor(9).spring().floor(8);
    b.gap().finish({ hint: 'Into the ring.' });
  }, { par: 180 });

  stage('Temple Steps', W.ruins, (b) => {
    b.floor(10, { w: 11 });
    b.gap().floor(8).wall().floor(8);
    b.gap().floor(13, { w: 12 }).offbeat(4);
    b.turn().gap().floor(8).wall().floor(8);
    b.rooms();
    b.turn().gap().floor(13, { w: 12 }).together();
    b.slabs(4).floor(8);
    b.gap().floor(13, { w: 12 }).catch(6);
    b.gap().finish({ hint: 'Into the ring.' });
  }, { par: 190 });

  stage('Idol Swap', W.ruins, (b) => {
    b.floor(10, { w: 11, hint: 'Each idol belongs on its own stone. Shapes help if the colours do not.' });
    b.gap().floor(13, { w: 12 }).sorter(4);
    b.turn().gap().floor(11, { w: 10 }).turn().bridge().floor(8);
    b.gap().floor(14, { w: 13.5 }).sweeper(7);
    b.rooms();
    b.turn().gap().floor(13, { w: 12 }).lanterns();
    b.gap().floor(9).hunt(2).tiles(3, 6).floor(8).turn().gap().floor(8).safe();
    b.gap().floor(13).boost().floor(9);
    b.gap().finish({ hint: 'Into the ring.' });
  }, { par: 190 });

  stage('Drum Chamber', W.ruins, (b) => {
    b.floor(10, { w: 11, hint: 'Stone drums, played by nobody. Listen for the one that is late.' });
    b.gap().floor(13, { w: 12 }).offbeat(5);
    b.turn().gap().floor(12, { w: 10 }).crowd(4, 9);
    b.gap().floor(13, { w: 12 }).memory(5, { quiet: true });
    b.rooms();
    b.turn().ferry(7).floor(8);
    b.gap().floor(15, { w: 9 }).laser(4).beam(6, 10.6);
    b.gap().floor(14, { w: 10 });
    b.sling().floor(8);
    b.gap().finish({ hint: 'Into the ring.' });
  }, { par: 270 });

  stage('Guardian of the Ruins', W.ruins, (b) => {
    b.floor(10, { w: 11, hint: 'The ground shakes. The ruins have a guardian with very big teeth.' });
    b.gap().floor(13, { w: 12 }).lanterns();
    b.turn().gap().floor(11, { w: 10 }).charger(4).charger(8);
    b.rooms();
    b.gap().floor(13, { w: 12 }).catch(6);
    b.turn().gap().floor(8).wall().floor(8);
    b.slabs(4).floor(8);
    b.gap().boss('trex', { hp: 6, hint: 'It runs, roars and stomps. Stand beside the lane, not in it.' });
    b.gap().finish({ hint: 'Into the ring.' });
  }, { par: 290 });

  // ----------------------------------------------- 106 to 110: Toy Attic

  stage('Dusty Boxes', W.attic, (b) => {
    b.floor(10, { w: 11, hint: 'An attic full of old toys. Some of them still move.' });
    b.gap().floor(9, { w: 10 }).props(4).crate(4, 0);
    b.turn().gap().floor(13, { w: 12 }).catch(6);
    b.gap().floor(11, { w: 10 }).bot(4).hopper(8);
    b.rooms();
    b.turn().gap().floor(13, { w: 12 }).sorter(4);
    b.tiles(4, 7).floor(8);
    b.gap().floor(9).spring().floor(8);
    b.gap().finish({ hint: 'Into the ring.' });
  }, { par: 150 });

  stage('Music Box', W.attic, (b) => {
    b.floor(10, { w: 11, hint: 'An old music box plays the tune. Play it back, backwards.' });
    b.gap().floor(13, { w: 12 }).memory(5, { reverse: true });
    b.turn().gap().floor(12, { w: 10 }).mirror(5.5, { band: true }).turret(9);
    b.gap().floor(13, { w: 12 }).offbeat(4);
    b.rooms();
    b.turn().gear().floor(8).gear().floor(8);
    b.gap().floor(13, { w: 12 }).memory(4, { quiet: true });
    b.gap().floor(14, { w: 10 });
    b.sling().floor(8);
    b.gap().finish({ hint: 'Into the ring.' });
  }, { par: 150 });

  stage('Train Set', W.attic, (b) => {
    b.floor(10, { w: 11 });
    b.turn().ferry().floor(12, { w: 10 }).charger(4).charger(9);
    b.gap().floor(13, { w: 12 }).lanterns();
    b.turn().ferry(7).floor(8);
    b.rooms();
    b.turn().gap().floor(15, { w: 9 }).laser(4).beam(6, 10.6);
    b.gap().floor(13, { w: 12 }).catch(6);
    b.gap().floor(11, { w: 10 }).turn().bridge().floor(8);
    b.gap().finish({ hint: 'Into the ring.' });
  }, { par: 210 });

  stage('Hide and Seek', W.attic, (b) => {
    b.floor(10, { w: 11 });
    b.turn().gap().maze(6, 5, { item: true, bots: 3, hint: 'Somewhere in the boxes is the battery. Somewhere in the boxes are the toys.' });
    b.gap().floor(9).hunt(2).gap().floor(7, { w: 6.5 }).turn().gap().floor(8).gap().floor(8).safe();
    b.gap().floor(13, { w: 12 }).together();
    b.rooms();
    b.turn().gap().floor(13, { w: 12 }).lanterns();
    b.gap().floor(13).boost().floor(9);
    b.gap().floor(13, { w: 12 }).offbeat(5);
    b.gap().finish({ hint: 'Into the ring.' });
  }, { par: 300 });

  stage('The Toy General', W.attic, (b) => {
    b.floor(10, { w: 11, hint: 'The toys have a general. He is made of wood and very angry.' });
    b.gap().floor(13, { w: 12 }).catch(6);
    b.turn().gap().floor(12, { w: 10 }).crowd(4, 9);
    b.rooms();
    b.gap().floor(13, { w: 12 }).sorter(4);
    b.turn().tiles(4, 7).floor(8);
    b.gap().floor(8).wall().floor(8);
    b.gap().boss('nutcracker', { hp: 6, hint: 'He charges twice as often as the others. Wait beside the red lane.' });
    b.gap().finish({ hint: 'Into the ring.' });
  }, { par: 280 });

  // ---------------------------------------------- 111 to 115: Glacier Lake

  stage('Thin Ice', W.glacier, (b) => {
    b.floor(10, { w: 11, hint: 'A frozen lake. Everything slides here. Let go of the stick early.' });
    b.gap().floor(12, { w: 10, ice: true }).bot(4).bot(8);
    b.turn().gap().floor(13, { w: 12 }).lanterns();
    b.gap().floor(14, { w: 13.5, ice: true }).sweeper(7);
    b.rooms();
    b.turn().tiles(4, 7).floor(8);
    b.gap().floor(13, { w: 12 }).offbeat(5);
    b.gap().floor(9).spring().floor(8);
    b.gap().finish({ hint: 'Into the ring.' });
  }, { par: 150 });

  stage('Frozen Falls', W.glacier, (b) => {
    b.floor(10, { w: 11 });
    b.gap().floor(8).wall().floor(8);
    b.turn().gap().floor(12, { w: 10, ice: true }).chaser(4).chaser(8);
    b.gap().floor(13, { w: 12 }).catch(6);
    b.rooms();
    b.turn().lift(4).floor(13, { w: 12 }).memory(5, { reverse: true });
    b.gap().floor(12, { w: 10 }).wind();
    b.gap().floor(13).boost().floor(9);
    b.gap().finish({ hint: 'Into the ring.' });
  }, { par: 180 });

  stage('Ice Organ', W.glacier, (b) => {
    b.floor(10, { w: 11, hint: 'Icicles ring like an organ. Remember the tune, then play it.' });
    b.gap().floor(13, { w: 12 }).memory(5, { quiet: true });
    b.turn().gap().floor(13, { w: 9, ice: true }).beam(4, 9.4);
    b.gap().floor(13, { w: 12 }).offbeat(5);
    b.rooms();
    b.turn().gap().floor(11, { w: 10 }).turn().cut().gap().floor(8);
    b.gap().floor(13, { w: 12 }).lanterns();
    b.gap().floor(14, { w: 10 });
    b.sling().floor(8);
    b.gap().finish({ hint: 'Into the ring.' });
  }, { par: 220 });

  stage('Avalanche', W.glacier, (b) => {
    b.floor(10, { w: 11 });
    b.gap().floor(9).hunt(3).gap().floor(7, { w: 6.5 }).turn().gap().floor(8).gap().floor(8).safe();
    b.gap().floor(13, { w: 12 }).catch(6);
    b.turn().gap().floor(12, { w: 10, ice: true }).crowd(4, 9);
    b.rooms();
    b.turn().gap().maze(6, 5, { item: true, bots: 3 });
    b.gap().floor(13, { w: 12 }).together();
    b.gap().floor(11, { w: 10 }).turn().bridge().floor(8);
    b.gap().finish({ hint: 'Into the ring.' });
  }, { par: 220 });

  stage('The Frost Dragon', W.glacier, (b) => {
    b.floor(10, { w: 11, hint: 'The lake is frozen because something breathes on it. Something with wings.' });
    b.gap().floor(13, { w: 12 }).lanterns();
    b.turn().gap().floor(14, { w: 13.5, ice: true }).sweeper(7);
    b.rooms();
    b.gap().floor(13, { w: 12 }).offbeat(5);
    b.turn().gap().floor(12, { w: 10 }).wind();
    b.gap().floor(8).wall().floor(8);
    b.gap().boss('dragon', { hp: 6, hint: 'The cone on the floor shows the breath. Go round to the side, then strike.' });
    b.gap().finish({ hint: 'Into the ring.' });
  }, { par: 250 });

  // ---------------------------------------------- 116 to 120: Cloud Kingdom

  stage('Above the Clouds', W.clouds, (b) => {
    b.floor(10, { w: 11, hint: 'A kingdom on the clouds. Almost home, the sky seems to say.' });
    b.gap().floor(9).spring().floor(8);
    b.turn().ferry().floor(13, { w: 12 }).lanterns();
    b.gap().floor(9).spring().floor(8);
    b.rooms();
    b.turn().tiles(4, 7).floor(8);
    b.gap().floor(13, { w: 12 }).catch(6);
    b.turn().lift(4).floor(8);
    b.gap().finish({ hint: 'Into the ring.' });
  }, { par: 150 });

  stage('Rainbow Road', W.clouds, (b) => {
    b.floor(10, { w: 11 });
    b.gap().floor(13).boost().floor(9);
    b.turn().gap().floor(13, { w: 12 }).offbeat(5);
    b.gap().floor(12, { w: 10 }).mirror(5.5, { band: true }).flyer(9);
    b.rooms();
    b.turn().gap().floor(13, { w: 12 }).memory(5, { reverse: true });
    b.gap().floor(14, { w: 10 });
    b.sling().floor(8);
    b.turn().ferry(7).floor(8);
    b.gap().finish({ hint: 'Into the ring.' });
  }, { par: 190 });

  stage('Sky Palace', W.clouds, (b) => {
    b.floor(10, { w: 11, hint: 'The palace guards want everyone at once. No one is left behind.' });
    b.gap().floor(13, { w: 12 }).together();
    b.turn().gap().floor(8).wall().floor(8);
    b.gap().floor(13, { w: 12 }).lanterns();
    b.rooms();
    b.turn().gap().floor(12, { w: 10 }).crowd(4, 9);
    b.gap().floor(13, { w: 12 }).sorter(4);
    b.gap().floor(11, { w: 10 }).turn().bridge().floor(8);
    b.gap().finish({ hint: 'Into the ring.' });
  }, { par: 150 });

  stage('Storm Front', W.clouds, (b) => {
    b.floor(10, { w: 11, hint: 'A storm rolls over the kingdom. Hold on to each other.' });
    b.gap().floor(12, { w: 10 }).wind();
    b.turn().gap().floor(13, { w: 12 }).catch(6);
    b.gap().floor(13, { w: 9 }).wind().laser(6.5);
    b.rooms();
    b.turn().gap().floor(9).hunt(3).tiles(3, 6).floor(8).turn().gap().floor(8).safe();
    b.gap().floor(13, { w: 12 }).memory(5, { quiet: true });
    b.gap().floor(13).boost().floor(9);
    b.gap().finish({ hint: 'Into the ring.' });
  }, { par: 230 });

  stage('The Cloud Giant', W.clouds, (b) => {
    b.floor(10, { w: 11, hint: 'The king of the clouds is a giant ape. Of course he is.' });
    b.gap().floor(13, { w: 12 }).offbeat(5);
    b.turn().ferry().floor(12, { w: 10 }).flyer(4).flyer(8);
    b.rooms();
    b.gap().floor(13, { w: 12 }).lanterns();
    b.turn().gap().floor(9).spring().floor(8);
    b.gap().floor(8).wall().floor(8);
    b.gap().boss('gorilla', { hp: 7, hint: 'He throws rocks where you stand. Keep moving, and throw some back.' });
    b.gap().finish({ hint: 'Into the ring.' });
  }, { par: 240 });

  // -------------------------------------------- 121 to 125: Nightmare Core

  stage('Bad Dream', W.nightmare, (b) => {
    b.floor(10, { w: 11, hint: 'The game knows you are close to leaving. It does not want you to.' });
    b.gap().floor(13, { w: 12 }).lanterns();
    b.turn().gap().floor(12, { w: 10 }).mirror(5, { band: true }).chaser(9);
    b.gap().floor(13, { w: 12 }).catch(6);
    b.rooms();
    b.turn().slabs(4).floor(12, { w: 10 }).crowd(4, 9);
    b.gap().floor(13, { w: 12 }).offbeat(5);
    b.gap().floor(14, { w: 10 });
    b.sling().floor(8);
    b.gap().finish({ hint: 'Into the ring.' });
  }, { par: 190 });

  stage('Every Puzzle at Once', W.nightmare, (b) => {
    b.floor(10, { w: 11, hint: 'Everything you solved so far, one after the other.' });
    b.gap().floor(13, { w: 12 }).memory(5);
    b.gap().floor(13, { w: 12 }).lanterns();
    b.turn().gap().floor(13, { w: 12 }).catch(6);
    b.gap().floor(13, { w: 12 }).offbeat(5);
    b.rooms();
    b.turn().gap().floor(13, { w: 12 }).memory(5, { reverse: true });
    b.gap().floor(13, { w: 12 }).memory(5, { quiet: true });
    b.gap().floor(13, { w: 12 }).sorter(4);
    b.gap().finish({ hint: 'Into the ring.' });
  }, { par: 200 });

  stage('Upside Down', W.nightmare, (b) => {
    b.floor(10, { w: 11 });
    b.gap().floor(13, { w: 10 }).mirror(4, { count: 5 }).bot(8).turret(11);
    b.turn().gap().floor(14, { w: 13.5, ice: true }).sweeper(7);
    b.gap().floor(13, { w: 12 }).memory(5, { reverse: true });
    b.rooms();
    b.turn().gap().floor(9).hunt(3).gap().floor(7, { w: 6.5 }).turn().gap().floor(8).gap().floor(8).safe();
    b.gap().floor(15, { w: 9 }).laser(4).beam(6, 10.6);
    b.gap().floor(11, { w: 10 }).turn().cut().gap().floor(8);
    b.gap().finish({ hint: 'Into the ring.' });
  }, { par: 220 });

  stage('Wake Up', W.nightmare, (b) => {
    b.floor(10, { w: 11, hint: 'Somewhere far away, an alarm clock is ringing.' });
    b.gap().floor(13, { w: 12 }).catch(7);
    b.turn().gap().floor(13, { w: 9 }).wind().laser(6.5);
    b.gap().floor(13, { w: 12 }).lanterns();
    b.rooms();
    b.turn().gap().maze(6, 6, { item: true, bots: 4 });
    b.gap().floor(13, { w: 12 }).offbeat(5);
    b.gap().floor(8).wall().floor(8);
    b.gap().floor(14, { w: 10 });
    b.sling().floor(8);
    b.gap().finish({ hint: 'Into the ring.' });
  }, { par: 240 });

  stage('The Last Bell', W.nightmare, (b) => {
    b.floor(10, { w: 11, hint: 'The last bell. Everything that guarded the way stands here one more time.' });
    b.gap().boss('robot', { hp: 3, hint: 'The first one you ever met. Bigger now.' });
    b.turn().gap().floor(13, { w: 12 }).lanterns();
    b.gap().boss('yeti', { hp: 3, hint: 'Jump the ring, step aside from the cone.' });
    b.turn().gap().floor(13, { w: 12 }).together();
    b.gap().floor(9, { hint: 'They are back. All of them.' }).hunt(3).gap().floor(13, { w: 9 }).wind().laser(6.5).gap().floor(8).safe();
    b.rooms();
    b.gap().floor(13, { w: 12 }).offbeat(5);
    b.gap().boss('dragon', { hp: 6, hint: 'The very last one. Dodge, breathe, strike.' });
    b.gap().floor(14, { w: 10, hint: 'One last slingshot. Home is on the other side.' });
    b.sling().finish({ hint: 'All of you, together. Go home.' });
  }, { par: 440 });

  TH.campaignLength = TH.levels.length;
})();
