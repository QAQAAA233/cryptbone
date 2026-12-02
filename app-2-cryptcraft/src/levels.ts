import type { StateMachineSpec } from '@cryptbone/core';

export interface CryptLevel {
  spec: StateMachineSpec;
  parMoves: number;
  subtitle: string;
  softlockShowcase?: {
    fixLabel: string;
    transitionId: string;
    newGuard: string;
  };
}

export const CRYPT_LEVELS: CryptLevel[] = [
  {
    subtitle: 'Light the brazier, claim the Bone Key, and unlock the Moonlit Exit.',
    parMoves: 5,
    spec: {
      id: 'level-1-foyer',
      name: 'I. The Whispering Foyer',
      domain: 'game',
      description: 'Darkness blocks the eastern crypt until the brazier burns bright.',
      initialNodeId: 'foyer',
      initialVars: { torchLit: false, boneKey: false, hp: 3 },
      nodes: [
        { id: 'foyer', label: 'Foyer', kind: 'normal', x: 100, y: 180 },
        { id: 'shrine', label: 'Torch Shrine', kind: 'normal', x: 260, y: 90 },
        { id: 'reliquary', label: 'Bone Reliquary', kind: 'normal', x: 260, y: 270 },
        { id: 'pit', label: 'Shadow Pit', kind: 'hazard', x: 430, y: 270 },
        { id: 'exit', label: 'Moonlit Gate', kind: 'goal', x: 540, y: 140 },
      ],
      transitions: [
        {
          id: 'c1_shrine',
          from: 'foyer',
          to: 'shrine',
          event: 'LIGHT_BRAZIER',
          guard: '',
          effects: 'torchLit = true',
        },
        {
          id: 'c1_back_foyer',
          from: 'shrine',
          to: 'foyer',
          event: 'RETURN_FOYER',
          guard: '',
          effects: '',
        },
        {
          id: 'c1_dark_pit',
          from: 'foyer',
          to: 'pit',
          event: 'STEP_IN_DARK',
          guard: '!torchLit',
          effects: 'hp -= 3',
        },
        {
          id: 'c1_reliquary',
          from: 'foyer',
          to: 'reliquary',
          event: 'ENTER_RELIQUARY',
          guard: 'torchLit',
          effects: 'boneKey = true',
        },
        {
          id: 'c1_reliquary_shrine',
          from: 'reliquary',
          to: 'shrine',
          event: 'CLIMB_STAIRS',
          guard: '',
          effects: '',
        },
        {
          id: 'c1_escape',
          from: 'shrine',
          to: 'exit',
          event: 'UNLOCK_GATE',
          guard: 'boneKey && torchLit',
          effects: '',
        },
      ],
      invariants: [
        {
          id: 'inv-alive',
          name: 'Explorer Survives',
          description: 'HP stays strictly positive',
          expr: 'hp > 0',
        },
      ],
    },
  },
  {
    subtitle: 'Two cursed levers control the floodgate. Pull them in the right causal order.',
    parMoves: 5,
    spec: {
      id: 'level-2-catacomb',
      name: 'II. Twin Lever Catacomb',
      domain: 'game',
      description: 'Pulling the Iron Lever early jams the bridge unless the Silver Sigil is active.',
      initialNodeId: 'landing',
      initialVars: { sigil: false, ironLever: false, bridgeOpen: false, hp: 3 },
      nodes: [
        { id: 'landing', label: 'West Landing', kind: 'normal', x: 95, y: 175 },
        { id: 'alcove', label: 'Sigil Alcove', kind: 'normal', x: 255, y: 80 },
        { id: 'gear_room', label: 'Gear Chamber', kind: 'normal', x: 255, y: 270 },
        { id: 'hall', label: 'Sunken Hall', kind: 'normal', x: 430, y: 175 },
        { id: 'sanctum', label: 'Sanctum Exit', kind: 'goal', x: 575, y: 175 },
      ],
      transitions: [
        {
          id: 'c2_alcove',
          from: 'landing',
          to: 'alcove',
          event: 'CLAIM_SIGIL',
          guard: '',
          effects: 'sigil = true',
        },
        {
          id: 'c2_back1',
          from: 'alcove',
          to: 'landing',
          event: 'BACK_WEST',
          guard: '',
          effects: '',
        },
        {
          id: 'c2_gears',
          from: 'landing',
          to: 'gear_room',
          event: 'ENTER_GEARS',
          guard: '',
          effects: '',
        },
        {
          id: 'c2_pull_iron',
          from: 'gear_room',
          to: 'hall',
          event: 'PULL_IRON_LEVER',
          guard: '',
          effects: 'ironLever = true; bridgeOpen = sigil',
        },
        {
          id: 'c2_retry_gears',
          from: 'hall',
          to: 'gear_room',
          event: 'RETREAT_GEARS',
          guard: '!bridgeOpen',
          effects: '',
        },
        {
          id: 'c2_gears_west',
          from: 'gear_room',
          to: 'landing',
          event: 'CLIMB_WEST',
          guard: '',
          effects: '',
        },
        {
          id: 'c2_escape',
          from: 'hall',
          to: 'sanctum',
          event: 'CROSS_BRIDGE',
          guard: 'bridgeOpen && ironLever',
          effects: '',
        },
      ],
      invariants: [
        {
          id: 'inv-alive-2',
          name: 'Explorer Survives',
          description: 'HP stays above zero',
          expr: 'hp > 0',
        },
      ],
    },
  },
  {
    subtitle: 'Manage finite Lantern Oil across haunted corridors before the flame dies.',
    parMoves: 4,
    spec: {
      id: 'level-3-lantern',
      name: "III. The Gargoyle's Toll",
      domain: 'game',
      description: 'Every corridor consumes lantern oil. Refill at the oil flask before facing the gargoyle.',
      initialNodeId: 'gatehouse',
      initialVars: { oil: 2, wardCharm: false },
      nodes: [
        { id: 'gatehouse', label: 'Gatehouse', kind: 'normal', x: 95, y: 175 },
        { id: 'cellar', label: 'Oil Cellar', kind: 'normal', x: 250, y: 90 },
        { id: 'chapel', label: 'Ward Chapel', kind: 'normal', x: 420, y: 90 },
        { id: 'gargoyle', label: 'Gargoyle Bridge', kind: 'normal', x: 350, y: 265 },
        { id: 'courtyard', label: 'Dawn Courtyard', kind: 'goal', x: 565, y: 205 },
      ],
      transitions: [
        {
          id: 'c3_cellar',
          from: 'gatehouse',
          to: 'cellar',
          event: 'DESCEND_CELLAR',
          guard: 'oil > 0',
          effects: 'oil += 2',
        },
        {
          id: 'c3_chapel',
          from: 'cellar',
          to: 'chapel',
          event: 'TAKE_CHARM',
          guard: 'oil >= 2',
          effects: 'oil -= 1; wardCharm = true',
        },
        {
          id: 'c3_gargoyle',
          from: 'chapel',
          to: 'gargoyle',
          event: 'FACE_GARGOYLE',
          guard: 'wardCharm && oil >= 1',
          effects: 'oil -= 1',
        },
        {
          id: 'c3_shortcut',
          from: 'gatehouse',
          to: 'gargoyle',
          event: 'RUSH_BRIDGE',
          guard: 'oil > 0',
          effects: 'oil -= 2',
        },
        {
          id: 'c3_retreat',
          from: 'gargoyle',
          to: 'gatehouse',
          event: 'FLEE_WEST',
          guard: 'oil > 0',
          effects: '',
        },
        {
          id: 'c3_escape',
          from: 'gargoyle',
          to: 'courtyard',
          event: 'BANISH_GARGOYLE',
          guard: 'wardCharm && oil >= 1',
          effects: '',
        },
      ],
      invariants: [
        {
          id: 'inv-oil',
          name: 'Lantern Never Goes Out',
          description: 'Oil must stay >= 0',
          expr: 'oil >= 0',
        },
      ],
    },
  },
  {
    subtitle: 'Broken Level Showcase: The Vault Key guard locks players out forever until you fix it!',
    parMoves: 3,
    softlockShowcase: {
      fixLabel: 'Purify Softlock (Unlock Vault Door Guard)',
      transitionId: 'c4_enter_vault',
      newGuard: '',
    },
    spec: {
      id: 'level-4-softlock',
      name: 'IV. Cursed Mirror (Softlock Demo)',
      domain: 'game',
      description:
        'A classic level-design softlock: entering the Vault requires silverKey, which is only granted INSIDE the Vault.',
      initialNodeId: 'atrium',
      initialVars: { silverKey: false, mirrorBroken: false },
      nodes: [
        { id: 'atrium', label: 'Mirror Atrium', kind: 'normal', x: 100, y: 175 },
        { id: 'vault', label: 'Sealed Vault', kind: 'normal', x: 330, y: 100 },
        { id: 'dead_end', label: 'Shattered Cell', kind: 'normal', x: 330, y: 265 },
        { id: 'exit', label: 'Freedom Arch', kind: 'goal', x: 560, y: 175 },
      ],
      transitions: [
        {
          id: 'c4_enter_vault',
          from: 'atrium',
          to: 'vault',
          event: 'OPEN_VAULT',
          guard: 'silverKey',
          effects: 'silverKey = true',
        },
        {
          id: 'c4_cell',
          from: 'atrium',
          to: 'dead_end',
          event: 'STEP_THROUGH_MIRROR',
          guard: '',
          effects: 'mirrorBroken = true',
        },
        {
          id: 'c4_escape',
          from: 'vault',
          to: 'exit',
          event: 'ESCAPE_ARCH',
          guard: 'silverKey',
          effects: '',
        },
      ],
      invariants: [],
    },
  },
  {
    subtitle: 'Every door costs candle. Find the Bone Compass before the Wax Seal — the obvious order traps you in darkness.',
    parMoves: 6,
    spec: {
      id: 'level-5-nave',
      name: 'V. The Guttering Nave',
      domain: 'game',
      description:
        'A ruined nave lit by a single candle with seven charges. Every door consumes one charge. The Bone Compass hides in the Undercroft; the Wax Seal waits in the Vestry. Players who collect the Seal first arrive at the Chancel without the Compass and cannot reach the Sanctuary.',
      initialNodeId: 'narthex',
      initialVars: { candle: 7, compass: false, seal: false },
      nodes: [
        { id: 'narthex',       label: 'Narthex',        kind: 'normal', x: 90,  y: 180 },
        { id: 'transept',      label: 'North Transept', kind: 'normal', x: 230, y: 90  },
        { id: 'crypt_passage', label: 'Crypt Passage',  kind: 'normal', x: 230, y: 270 },
        { id: 'bell_tower',    label: 'Bell Tower',     kind: 'normal', x: 370, y: 90  },
        { id: 'undercroft',    label: 'Undercroft',     kind: 'normal', x: 370, y: 270 },
        { id: 'vestry',        label: 'Vestry',         kind: 'normal', x: 590, y: 90  },
        { id: 'chancel',       label: 'Chancel',        kind: 'normal', x: 460, y: 180 },
        { id: 'sanctuary',     label: 'Sanctuary',      kind: 'goal',   x: 590, y: 270 },
      ],
      transitions: [
        // Narthex hub
        {
          id: 't_narthex_transept',
          from: 'narthex',
          to: 'transept',
          event: 'CLIMB_NORTH',
          guard: 'candle >= 2',
          effects: 'candle -= 1',
        },
        {
          id: 't_narthex_crypt',
          from: 'narthex',
          to: 'crypt_passage',
          event: 'DESCEND_CRYPT',
          guard: 'candle >= 2',
          effects: 'candle -= 1',
        },
        // Transept — tempting wrong turn north; also leads to Vestry
        {
          id: 't_transept_narthex',
          from: 'transept',
          to: 'narthex',
          event: 'RETURN_NARTHEX',
          guard: 'candle >= 2',
          effects: 'candle -= 1',
        },
        {
          id: 't_transept_tower',
          from: 'transept',
          to: 'bell_tower',
          event: 'ASCEND_TOWER',
          guard: 'candle >= 2',
          effects: 'candle -= 1',
        },
        {
          id: 't_transept_vestry',
          from: 'transept',
          to: 'vestry',
          event: 'ENTER_VESTRY',
          guard: 'candle >= 2',
          effects: 'candle -= 1; seal = true',
        },
        // Bell Tower — trap: costs 1 to enter, 1 to leave; arrive with candle=1 and you're stuck
        {
          id: 't_tower_transept',
          from: 'bell_tower',
          to: 'transept',
          event: 'FLEE_TOWER',
          guard: '',
          effects: 'candle -= 1',
        },
        // Crypt Passage → Undercroft (one-way drop; picks up Compass)
        {
          id: 't_crypt_undercroft',
          from: 'crypt_passage',
          to: 'undercroft',
          event: 'DROP_TO_UNDERCROFT',
          guard: 'candle >= 2',
          effects: 'candle -= 1; compass = true',
        },
        // Undercroft → Chancel (one-way crawl; trap if candle=1 when you arrive)
        {
          id: 't_undercroft_chancel',
          from: 'undercroft',
          to: 'chancel',
          event: 'CRAWL_EAST',
          guard: 'candle >= 2',
          effects: 'candle -= 1',
        },
        // Vestry ↔ Chancel (Seal is also collected coming back from Chancel)
        {
          id: 't_vestry_chancel',
          from: 'vestry',
          to: 'chancel',
          event: 'WALK_TO_CHANCEL',
          guard: 'candle >= 2',
          effects: 'candle -= 1',
        },
        {
          id: 't_chancel_vestry',
          from: 'chancel',
          to: 'vestry',
          event: 'BACK_TO_VESTRY',
          guard: 'candle >= 2',
          effects: 'candle -= 1; seal = true',
        },
        // Chancel → Sanctuary (needs both items and a live candle)
        {
          id: 't_chancel_sanctuary',
          from: 'chancel',
          to: 'sanctuary',
          event: 'OPEN_SANCTUARY',
          guard: 'compass && seal && candle >= 1',
          effects: '',
        },
      ],
      invariants: [
        {
          id: 'inv-candle',
          name: 'Candle Must Burn',
          description: 'The candle going out leaves the player lost in darkness',
          expr: 'candle > 0',
        },
      ],
    },
  },
];
