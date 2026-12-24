/*
 * Tethered High - the worlds
 *
 * Eleven worlds for stages 1 to 55, then fourteen more for stages 56 to 125. The later
 * ones are new places built from the same shapes: new skies and colours, other mixes of
 * props and creatures.
 *
 * Looks only: colours, ground style, which props and enemies appear. The stages that
 * use them are in levels.js, the shapes in js/game/scenery.js and creatures.js.
 *
 *   ground   surface style: tiles, rock, snow, grass, street, candy, paper, metal, earth
 *   decor    fixed things at the edge of floors
 *   props    loose things students can pick up, carry and throw (see TH.props)
 *   skins    which creature plays the part of each enemy type
 *   spring   look of the jump pads
 *   barrier  what the scissors cut
 *   boss     the big one at the end of the world
 *   The mini-boss of each stage is a giant one of the skins, see mini() in stageBuilder.js.
 *   mix      list of worlds: every floor borrows its look from one of them
 */
(function () {
  'use strict';

  const TH = window.TetheredHigh = window.TetheredHigh || {};
  const c = (h) => [1, 3, 5].map((i) => parseInt(h.substr(i, 2), 16) / 255);

  // Things to carry. heavy: 0 to 1, slows the student who carries it.
  TH.props = {
    chair: { size: [0.8, 1.0, 0.8], heavy: 0.25 },
    books: { size: [0.85, 0.6, 0.65], heavy: 0.1 },
    rock: { size: [0.95, 0.8, 0.9], heavy: 1 },
    log: { size: [1.2, 0.6, 0.6], heavy: 0.8 },
    snowball: { size: [0.85, 0.85, 0.85], heavy: 0.5 },
    cone: { size: [0.65, 0.85, 0.65], heavy: 0.05 },
    tyre: { size: [0.95, 0.45, 0.95], heavy: 0.6 },
    gumdrop: { size: [0.8, 0.75, 0.8], heavy: 0.35 },
    toyblock: { size: [0.75, 0.75, 0.75], heavy: 0.2 },
    teddy: { size: [0.7, 0.9, 0.6], heavy: 0.1 },
    meteor: { size: [0.95, 0.85, 0.9], heavy: 1 },
    egg: { size: [0.75, 0.95, 0.75], heavy: 0.45 },
    skull: { size: [0.75, 0.7, 0.75], heavy: 0.1 },
    pumpkin: { size: [0.9, 0.75, 0.9], heavy: 0.6 }
  };

  const W = TH.worlds = {
    courtyard: {
      name: 'Floating Campus', music: 'courtyard', ground: 'tiles', far: 'campus', banner: 'flags',
      decor: ['planter', 'sakura', 'globe'], props: ['chair', 'books', 'books'], spring: 'trampoline', barrier: 'ribbon',
      skins: { bot: 'eraser', chaser: 'clock', hopper: 'jelly', turret: 'stapler', flyer: 'paperplane', charger: 'trolley' }, boss: 'robot',
      skyTop: c('#5aa6ee'), skyLow: c('#fde3d2'), skyBelow: c('#b7cdf0'), sun: c('#fff3d8'), shade: c('#858cc4'),
      tileA: c('#f3e6c8'), tileB: c('#e6d2ac'), trim: c('#5c8f9c'), rock: c('#a391b4'),
      wall: c('#639b7e'), wallTop: c('#8fc79a'), crumb: c('#f5c28f'), cloud: c('#ffffff')
    },
    magma: {
      name: 'Magma Caldera', music: 'magma', ground: 'rock', far: 'volcano', banner: null,
      decor: ['spire', 'brazier', 'spire'], props: ['rock', 'rock'], spring: 'geyser', barrier: 'chain',
      skins: { bot: 'beetle', chaser: 'imp', hopper: 'magmablob', turret: 'cannon', flyer: 'bat', charger: 'rhino' }, boss: 'dragon',
      skyTop: c('#35203f'), skyLow: c('#e8733f'), skyBelow: c('#992c20'), sun: c('#ffdcb8'), shade: c('#8c5f78'),
      tileA: c('#7c6a73'), tileB: c('#6b5a66'), trim: c('#c9602f'), rock: c('#584450'),
      wall: c('#5b4856'), wallTop: c('#c2643a'), crumb: c('#a5796a'), cloud: c('#6f4654')
    },
    snow: {
      name: 'Snow Land', music: 'snow', ground: 'snow', far: 'peaks', banner: null, snowfall: true,
      decor: ['pine', 'snowman', 'crystal'], props: ['snowball', 'log', 'snowball'], spring: 'jack', barrier: 'ribbon',
      skins: { bot: 'penguin', chaser: 'wolf', hopper: 'snowbunny', turret: 'snowcannon', flyer: 'owl', charger: 'boar' }, boss: 'yeti',
      skyTop: c('#6fa3d8'), skyLow: c('#e9f1fa'), skyBelow: c('#a9c4e2'), sun: c('#fffaf0'), shade: c('#8fa3d2'),
      tileA: c('#f7fbff'), tileB: c('#dfeaf7'), trim: c('#7d9cc4'), rock: c('#8ea0c0'),
      wall: c('#a9c4e6'), wallTop: c('#ffffff'), crumb: c('#bfe3f5'), cloud: c('#ffffff')
    },
    forest: {
      name: 'Whisper Forest', music: 'forest', ground: 'grass', far: 'woods', banner: null,
      decor: ['tree', 'bush', 'fern', 'toadstool'], props: ['rock', 'log', 'rock'], spring: 'mushroom', barrier: 'vine',
      skins: { bot: 'hedgehog', chaser: 'wolf', hopper: 'frog', turret: 'plant', flyer: 'bee', charger: 'boar' }, boss: 'gorilla',
      skyTop: c('#3f8fa0'), skyLow: c('#dcebc0'), skyBelow: c('#5f9a7a'), sun: c('#fff2c8'), shade: c('#5f86a0'),
      tileA: c('#82b062'), tileB: c('#719f58'), trim: c('#8a6040'), rock: c('#7a5c48'),
      wall: c('#4f8a45'), wallTop: c('#7cba52'), crumb: c('#c29a62'), cloud: c('#eef6dd')
    },
    zombie: {
      name: 'Zombie Land', music: 'zombie', ground: 'earth', far: 'graveyard', banner: null,
      decor: ['tombstone', 'tombstone', 'deadtree', 'bones'], props: ['skull', 'pumpkin', 'skull'], spring: 'jack', barrier: 'chain',
      skins: { bot: 'zombie', chaser: 'zombie', hopper: 'skull', turret: 'pumpkin', flyer: 'crow', charger: 'hound', stalker: 'zombie' }, boss: 'zombie',
      skyTop: c('#151a3a'), skyLow: c('#6f8f6a'), skyBelow: c('#1d2338'), sun: c('#dfeccb'), shade: c('#5a6a98'), stars: 0.7,
      tileA: c('#8b8a72'), tileB: c('#7a7a66'), trim: c('#5d7a46'), rock: c('#574a5e'),
      wall: c('#5e586c'), wallTop: c('#5d7a46'), crumb: c('#a39a80'), cloud: c('#4c5f62')
    },
    town: {
      name: 'Toy Town', music: 'town', ground: 'street', far: 'city', banner: null,
      decor: ['lamppost', 'hydrant', 'mailbox', 'planter'], props: ['cone', 'tyre', 'cone'], spring: 'trampoline', barrier: 'tape',
      skins: { bot: 'toycar', chaser: 'windup', hopper: 'springdog', turret: 'cannon', flyer: 'drone', charger: 'bus' }, boss: 'robot',
      skyTop: c('#4c8fd0'), skyLow: c('#fbe6bd'), skyBelow: c('#9fb7cc'), sun: c('#fff0cf'), shade: c('#7c86b4'),
      tileA: c('#8f97a5'), tileB: c('#c9c5ba'), trim: c('#b8604a'), rock: c('#8a7f86'),
      wall: c('#c97a5c'), wallTop: c('#efe0c2'), crumb: c('#d8c7a4'), cloud: c('#ffffff')
    },
    candy: {
      name: 'Candy Land', music: 'candy', ground: 'candy', far: 'sweets', banner: null,
      decor: ['lollipop', 'candycane', 'cupcake'], props: ['gumdrop', 'gumdrop'], spring: 'jellypad', barrier: 'ribbon',
      skins: { bot: 'gingerbread', chaser: 'gummybear', hopper: 'jelly', turret: 'gumball', flyer: 'bee', charger: 'jawbreaker' }, boss: 'gummy',
      skyTop: c('#7cc6e8'), skyLow: c('#ffe4e4'), skyBelow: c('#f7bccb'), sun: c('#fff6e4'), shade: c('#b08cb8'),
      tileA: c('#f9b4c8'), tileB: c('#f4a1ba'), trim: c('#c98a52'), rock: c('#a86a42'),
      wall: c('#d9a066'), wallTop: c('#fff3e0'), crumb: c('#e9b978'), cloud: c('#fff1f4')
    },
    gift: {
      name: 'Gift Land', music: 'gift', ground: 'paper', far: 'presents', banner: 'flags',
      decor: ['pine', 'balloon', 'candycane'], props: ['toyblock', 'teddy', 'toyblock'], spring: 'jack', barrier: 'ribbon',
      skins: { bot: 'windup', chaser: 'soldier', hopper: 'jackbox', turret: 'drum', flyer: 'paperplane', charger: 'rocker' }, boss: 'nutcracker',
      skyTop: c('#24507a'), skyLow: c('#f6c9a0'), skyBelow: c('#7d5a7a'), sun: c('#ffe8c4'), shade: c('#7a74a8'), stars: 0.5,
      tileA: c('#cf4b4b'), tileB: c('#e7dcc4'), trim: c('#2f7f62'), rock: c('#8a5a52'),
      wall: c('#3d8f70'), wallTop: c('#f3c74f'), crumb: c('#f2cf8e'), cloud: c('#f7dcc8')
    },
    space: {
      name: 'Star Station', music: 'space', ground: 'metal', far: 'planets', banner: null, gravity: 0.72, clouds: false,
      decor: ['antenna', 'crystal', 'console'], props: ['meteor', 'meteor'], spring: 'pad', barrier: 'laser',
      skins: { bot: 'rover', chaser: 'alien', hopper: 'slime', turret: 'raygun', flyer: 'ufo', charger: 'crab' }, boss: 'alienking',
      skyTop: c('#0b1230'), skyLow: c('#2b3f6b'), skyBelow: c('#0a0e24'), sun: c('#eef4ff'), shade: c('#5f6fa8'), stars: 1,
      tileA: c('#aab4c6'), tileB: c('#8d99b0'), trim: c('#3b4868'), rock: c('#566080'),
      wall: c('#5c6c92'), wallTop: c('#7fe0e8'), crumb: c('#9fb0c8'), cloud: c('#33446e')
    },
    dino: {
      name: 'Dino Valley', music: 'dino', ground: 'earth', far: 'jungle', banner: null,
      decor: ['palm', 'fern', 'bones', 'bush'], props: ['egg', 'rock', 'log'], spring: 'mushroom', barrier: 'vine',
      skins: { bot: 'trilobite', chaser: 'raptor', hopper: 'frog', turret: 'plant', flyer: 'ptero', charger: 'trike' }, boss: 'trex',
      skyTop: c('#4d97b8'), skyLow: c('#ffe0a6'), skyBelow: c('#c08a5c'), sun: c('#ffeec4'), shade: c('#8a7a98'),
      tileA: c('#d9b277'), tileB: c('#cba268'), trim: c('#6f9a4a'), rock: c('#a0694a'),
      wall: c('#9c7350'), wallTop: c('#7fae4f'), crumb: c('#d8b88a'), cloud: c('#fff3d8')
    }
  };

  // Role of each super boss. The rules of the roles are in js/game/bosses.js.
  TH.bossRoles = { robot: 'tank', dragon: 'damage', yeti: 'tank', gorilla: 'damage', zombie: 'support', gummy: 'support', nutcracker: 'slayer', alienking: 'support', trex: 'slayer' };

  // ---- stages 56 to 125 ----
  // Each one starts from a world above and changes its looks.
  const from = (base, changes) => Object.assign({}, W[base], changes);

  W.nightcampus = from('courtyard', {
    name: 'Campus After Dark', music: 'courtyard', boss: 'robot', stars: 0.8, banner: 'flags',
    decor: ['lamppost', 'planter', 'globe'], props: ['books', 'chair', 'books'],
    skyTop: c('#0f1a3d'), skyLow: c('#5d4f8f'), skyBelow: c('#1c2350'), sun: c('#d6e2ff'), shade: c('#4a5490'),
    tileA: c('#b9b2cf'), tileB: c('#a39cbd'), trim: c('#e0a84a'), rock: c('#4f4a6e'),
    wall: c('#3f5f7a'), wallTop: c('#7ea6c8'), crumb: c('#d8b98a'), cloud: c('#3a4372')
  });
  W.obsidian = from('magma', {
    name: 'Obsidian Forge', music: 'magma', boss: 'dragon', stars: 0.3,
    skyTop: c('#1a0f1f'), skyLow: c('#b2442c'), skyBelow: c('#5c1712'), sun: c('#ffc29a'), shade: c('#6a3c56'),
    tileA: c('#4a3f4c'), tileB: c('#3c3240'), trim: c('#ff8a3c'), rock: c('#2f2633'),
    wall: c('#3a2e3c'), wallTop: c('#e0763e'), crumb: c('#7d5a58'), cloud: c('#4a2a36')
  });
  W.crystal = from('magma', {
    name: 'Crystal Caverns', music: 'snow', boss: 'yeti', ground: 'rock', far: 'peaks', stars: 0.6, spring: 'geyser', barrier: 'chain',
    decor: ['crystal', 'spire', 'crystal'], props: ['rock', 'snowball'],
    skins: { bot: 'beetle', chaser: 'wolf', hopper: 'slime', turret: 'snowcannon', flyer: 'bat', charger: 'boar' },
    skyTop: c('#140f33'), skyLow: c('#6c5ab8'), skyBelow: c('#231a4d'), sun: c('#e6e0ff'), shade: c('#5a4a96'),
    tileA: c('#8c86b8'), tileB: c('#7a73a8'), trim: c('#6fe0e8'), rock: c('#4c4378'),
    wall: c('#5a4f8c'), wallTop: c('#a6f0f4'), crumb: c('#c0b6e8'), cloud: c('#3c3270')
  });
  W.autumn = from('forest', {
    name: 'Autumn Hollow', music: 'forest', boss: 'gorilla',
    decor: ['tree', 'toadstool', 'bush', 'fern'], props: ['log', 'pumpkin', 'rock'],
    skins: { bot: 'hedgehog', chaser: 'hound', hopper: 'frog', turret: 'pumpkin', flyer: 'crow', charger: 'boar' },
    skyTop: c('#4f7fae'), skyLow: c('#ffd3a0'), skyBelow: c('#a8643c'), sun: c('#ffe6bc'), shade: c('#8a6a8c'),
    tileA: c('#c98a45'), tileB: c('#b8773a'), trim: c('#7a4a2c'), rock: c('#6f4c3a'),
    wall: c('#8f5a32'), wallTop: c('#e09a3e'), crumb: c('#d8a066'), cloud: c('#fde8cc')
  });
  W.haunted = from('zombie', {
    name: 'Haunted Hallways', music: 'zombie', boss: 'zombie', ground: 'tiles', banner: 'flags',
    decor: ['tombstone', 'globe', 'deadtree', 'planter'], props: ['books', 'skull', 'chair'],
    skyTop: c('#1a1430'), skyLow: c('#7c5a8f'), skyBelow: c('#241a3a'), sun: c('#e8d8ff'), shade: c('#5c4a80'), stars: 0.6,
    tileA: c('#9d95a8'), tileB: c('#8a8296'), trim: c('#6f9a5a'), rock: c('#4f4458'),
    wall: c('#5a4c66'), wallTop: c('#8fb070'), crumb: c('#b4a88c'), cloud: c('#4f4466')
  });
  W.neon = from('town', {
    name: 'Neon Night Town', music: 'town', boss: 'robot', stars: 0.5,
    decor: ['lamppost', 'hydrant', 'antenna', 'mailbox'],
    skyTop: c('#0d0f2e'), skyLow: c('#a8459a'), skyBelow: c('#1f1442'), sun: c('#ffe0f4'), shade: c('#5a4a9c'),
    tileA: c('#5a5f78'), tileB: c('#7a7f96'), trim: c('#ff5fb4'), rock: c('#3f3a5c'),
    wall: c('#4a3f7a'), wallTop: c('#5fe8f0'), crumb: c('#a89cc8'), cloud: c('#3a2a5c')
  });
  W.cocoa = from('candy', {
    name: 'Cocoa Canyon', music: 'candy', boss: 'gummy',
    decor: ['cupcake', 'candycane', 'lollipop'], props: ['gumdrop', 'rock'],
    skyTop: c('#5aa0d0'), skyLow: c('#ffe2c4'), skyBelow: c('#a86a48'), sun: c('#fff0dc'), shade: c('#9a7a8c'),
    tileA: c('#9a5f3c'), tileB: c('#874f30'), trim: c('#f4d6a8'), rock: c('#6a3c26'),
    wall: c('#7a4528'), wallTop: c('#f7c9d6'), crumb: c('#c08a5c'), cloud: c('#ffeede')
  });
  W.festival = from('gift', {
    name: 'Winter Festival', music: 'gift', boss: 'yeti', ground: 'snow', snowfall: true, stars: 0.7,
    decor: ['pine', 'snowman', 'balloon'], props: ['snowball', 'teddy', 'toyblock'],
    skyTop: c('#1d3a6a'), skyLow: c('#f0d0d8'), skyBelow: c('#5a6a96'), sun: c('#fff4e8'), shade: c('#7a86b8'),
    tileA: c('#f7f9ff'), tileB: c('#e2e8f6'), trim: c('#c94b4b'), rock: c('#8a90b0'),
    wall: c('#3d8f70'), wallTop: c('#ffffff'), crumb: c('#f2cf8e'), cloud: c('#e8eef8')
  });
  W.moon = from('space', {
    name: 'Moon Base', music: 'space', boss: 'alienking', gravity: 0.62,
    decor: ['antenna', 'console', 'crystal'],
    skyTop: c('#05060f'), skyLow: c('#1c2440'), skyBelow: c('#04050c'), sun: c('#ffffff'), shade: c('#5a6280'), stars: 1,
    tileA: c('#c9c9cf'), tileB: c('#b0b0ba'), trim: c('#f0a040'), rock: c('#6c6c78'),
    wall: c('#7c7c8a'), wallTop: c('#f0c060'), crumb: c('#d0d0d6'), cloud: c('#222838')
  });
  W.ruins = from('dino', {
    name: 'Jungle Ruins', music: 'dino', boss: 'trex', ground: 'rock',
    decor: ['palm', 'spire', 'fern', 'bush'], props: ['rock', 'egg', 'log'],
    skins: { bot: 'trilobite', chaser: 'raptor', hopper: 'frog', turret: 'plant', flyer: 'bee', charger: 'rhino' },
    skyTop: c('#3f8f8a'), skyLow: c('#f0e6b0'), skyBelow: c('#5f7f52'), sun: c('#fff2cc'), shade: c('#6a8494'),
    tileA: c('#a8a088'), tileB: c('#968e78'), trim: c('#5f9a4a'), rock: c('#6f6a58'),
    wall: c('#7f7a62'), wallTop: c('#86b85a'), crumb: c('#c8bc98'), cloud: c('#f4f6e2')
  });
  W.attic = from('gift', {
    name: 'Toy Attic', music: 'town', boss: 'nutcracker', banner: null, stars: 0,
    decor: ['lamppost', 'balloon', 'planter'], props: ['toyblock', 'teddy', 'books'],
    skins: { bot: 'toycar', chaser: 'windup', hopper: 'jackbox', turret: 'drum', flyer: 'drone', charger: 'rocker' },
    skyTop: c('#4a3a46'), skyLow: c('#e8b88a'), skyBelow: c('#5c4440'), sun: c('#ffe2b4'), shade: c('#7a6474'),
    tileA: c('#c49a6c'), tileB: c('#b08858'), trim: c('#5c7fa8'), rock: c('#6a5244'),
    wall: c('#8a6448'), wallTop: c('#e8c88c'), crumb: c('#d8b48a'), cloud: c('#f2d8b8')
  });
  W.glacier = from('snow', {
    name: 'Glacier Lake', music: 'snow', boss: 'dragon', snowfall: false,
    decor: ['crystal', 'pine', 'snowman'],
    skyTop: c('#3a7fc0'), skyLow: c('#d6f0fa'), skyBelow: c('#5aa0c8'), sun: c('#ffffff'), shade: c('#7aa0d0'),
    tileA: c('#dff2fa'), tileB: c('#c4e4f4'), trim: c('#4a7fb0'), rock: c('#7a9cc0'),
    wall: c('#8ac0e0'), wallTop: c('#f4fcff'), crumb: c('#b0e0f4'), cloud: c('#ffffff')
  });
  W.clouds = from('courtyard', {
    name: 'Cloud Kingdom', music: 'dream', boss: 'gorilla', far: 'dreams', spring: 'trampoline',
    decor: ['balloon', 'sakura', 'planter'], props: ['teddy', 'books', 'chair'],
    skins: { bot: 'eraser', chaser: 'clock', hopper: 'jelly', turret: 'stapler', flyer: 'owl', charger: 'trolley' },
    skyTop: c('#7ab8f0'), skyLow: c('#fff4e0'), skyBelow: c('#f0e6ff'), sun: c('#fffaf0'), shade: c('#a0a8d8'),
    tileA: c('#ffffff'), tileB: c('#f2ecdc'), trim: c('#e8b84a'), rock: c('#c8c0e0'),
    wall: c('#e8e0f8'), wallTop: c('#ffe28a'), crumb: c('#f8e8c0'), cloud: c('#ffffff')
  });

  // The dream backdrop draws islands from a mix of worlds. Here the mix is itself.
  W.clouds.mix = [W.clouds];

  // The last world is made of pieces of all the others, under a night sky.
  W.dream = Object.assign({}, W.space, {
    name: 'Dream Core', music: 'dream', far: 'dreams', gravity: 1, clouds: true, boss: 'dragon', barrier: 'ribbon', spring: 'jack',
    skyTop: c('#101a44'), skyLow: c('#f2a38a'), skyBelow: c('#2a2c5c'), sun: c('#fff0dc'), shade: c('#6f74ae'), stars: 0.9,
    cloud: c('#e8a79a'), crumb: c('#f2d9a8'),
    mix: [W.courtyard, W.snow, W.forest, W.zombie, W.candy, W.town, W.dino, W.gift, W.space]
  });

  // The very last world: the dream turned bad, with pieces of every place so far.
  W.nightmare = Object.assign({}, W.dream, {
    name: 'Nightmare Core', music: 'dream', boss: 'dragon',
    skyTop: c('#07040f'), skyLow: c('#8c2f4a'), skyBelow: c('#1a0a1f'), sun: c('#ffd6e0'), shade: c('#5a3a6e'), stars: 1,
    cloud: c('#5a2236'), crumb: c('#c89aa8'),
    mix: [W.nightcampus, W.obsidian, W.crystal, W.autumn, W.haunted, W.neon, W.cocoa, W.festival, W.moon, W.ruins, W.attic, W.glacier, W.clouds]
  });
})();
