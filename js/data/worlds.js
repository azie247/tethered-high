/*
 * Tethered High - the eleven worlds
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

  // The last world is made of pieces of all the others, under a night sky.
  W.dream = Object.assign({}, W.space, {
    name: 'Dream Core', music: 'dream', far: 'dreams', gravity: 1, clouds: true, boss: 'dragon', barrier: 'ribbon', spring: 'jack',
    skyTop: c('#101a44'), skyLow: c('#f2a38a'), skyBelow: c('#2a2c5c'), sun: c('#fff0dc'), shade: c('#6f74ae'), stars: 0.9,
    cloud: c('#e8a79a'), crumb: c('#f2d9a8'),
    mix: [W.courtyard, W.snow, W.forest, W.zombie, W.candy, W.town, W.dino, W.gift, W.space]
  });
})();
