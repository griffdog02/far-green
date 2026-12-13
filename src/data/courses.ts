import type { BossDef, CourseDef, PropDef } from '../sim/types';
import { EXPANSION } from './courses-expansion';
import { WAVE0 } from './courses-wave0';

/** A run of lamps down both sides of a line. */
const lamps = (pairs: [number, number, number][]): PropDef[] =>
  pairs.flatMap(([x, f, half]) => [{ kind: 'lamp', at: [x - half, f], rot: 90 }, { kind: 'lamp', at: [x + half, f], rot: -90 }] as PropDef[]);

export const COURSES: CourseDef[] = [
  {
    id: 'gallery',
    pin: { lat: 24, lon: -30 },
    planet: 'vitrine',
    name: 'The Long Gallery',
    twist: 'Mirror floors',
    twistDetail: 'Polished slabs keep almost all of the ball’s speed. Land on one flat and it will skip for another hundred metres.',
    host: {
      name: 'The Curator', role: 'Keeper of empty frames', head: 'frame', coat: '#1d1c20', accent: '#e9d9b0',
      lines: {
        pure: ['Hold still. That one belongs on a wall.', 'I will have a small plaque made.', 'Yes. Exactly as it was in the catalogue.'],
        hazard: ['The glass keeps everything. We call that acquisition.', 'Another piece for the lower collection.'],
        under: ['I am rehanging the room around that.', 'Remarkable. Please do not touch it.'],
        par: ['A faithful reproduction.', 'Correct in every detail.'],
        over: ['An early work, perhaps.', 'We may keep this one in storage.'],
        win: ['You have left something here that I cannot explain. It will be exhibited.'],
        lose: ['The gallery is always open. You were here before you arrived.'],
        tie: ['Identical. I cannot tell which of us is the copy.'],
      },
    },
    holes: [
      {
        name: 'Vestibule', par: 4, seed: 411,
        line: [[0, 0, 4, 32], [0, 180, 3, 38], [15, 400, 2, 44], [50, 600, 4, 36], [64, 770, 7, 30]],
        green: { rx: 22, rz: 13, rot: 10, tilt: [0.012, 0.02], bumps: 0.5, lobes: [{ at: [-12, 8], rx: 11, rz: 10 }] },
        pin: [-9, 7],
        mirrors: [{ at: [14, 440], hw: 24, hl: 52, h: 2.2, rot: -6 }],
        sand: [{ at: [38, 754], rx: 9, rz: 15, depth: 1.8 }, { at: [90, 762], rx: 8, rz: 12, depth: 1.6 }],
        props: [
          { kind: 'frame', at: [0, 95], size: [84, 62, 3] }, { kind: 'frame', at: [2, 200], size: [96, 72, 3] },
          { kind: 'frame', at: [6, 305], size: [108, 82, 3] }, { kind: 'bench', at: [-9, 8], rot: 70 },
          { kind: 'stairs', at: [-78, 420], size: [10, 26, 34], rot: 90 }, { kind: 'door', at: [118, 740], rot: -60 },
        ],
        wind: [5, 70], rival: 4,
        intro: 'Every visitor begins here. Through the frames, please. The mirror beyond them will carry you further than you meant to go.',
      },
      {
        name: 'The Missing Work', par: 3, seed: 427,
        line: [[0, 0, 12, 22], [0, 90, 4, 22], [4, 190, 3, 24], [8, 268, 8, 26]],
        green: { rx: 11, rz: 12, tilt: [-0.018, 0.02], bumps: 0.6, lift: 1.2, wobble: 0.5 },
        pin: [-2, 1],
        basins: [{ at: [0, 130], rx: 130, rz: 66, depth: 9, edge: 9 }],
        sand: [{ at: [36, 268], rx: 8, rz: 14, depth: 1.7 }],
        props: [
          { kind: 'frame', at: [6, 222], size: [56, 44, 3] }, { kind: 'stairs', at: [-40, 130], size: [6, 22, 26], y: 4 },
          { kind: 'monolith', at: [62, 292], size: [16, 58, 3] },
        ],
        wind: [7, -80], rival: 3,
        intro: 'The painting was taken. We kept the frame, the lake, and the silence. Play through it or over it.',
      },
      {
        name: 'Hall of Still Water', par: 5, seed: 452,
        line: [[0, 0, 8, 32], [-40, 250, 4, 38], [-34, 470, 2, 36], [70, 690, 2, 36], [180, 870, 5, 34], [236, 1030, 10, 28]],
        green: { rx: 9, rz: 24, rot: 24, tilt: [0.02, 0.012], bumps: 0.7, lift: 1, lobes: [{ at: [6, -15], rx: 11, rz: 9 }] },
        pin: [6, -14],
        basins: [{ at: [104, 560], rx: 84, rz: 96, rot: 18, depth: 9, edge: 9 }, { at: [150, 1000], rx: 46, rz: 50, depth: 8 }],
        mirrors: [{ at: [-36, 385], hw: 26, hl: 48, h: 2.2 }, { at: [86, 590], hw: 15, hl: 74, rot: 28, h: 0.5 }],
        sand: [{ at: [268, 1018], rx: 10, rz: 16, depth: 1.8 }, { at: [128, 830], rx: 14, rz: 9, depth: 1.5 }],
        props: [
          { kind: 'frame', at: [-28, 170], size: [100, 80, 3], rot: -9 }, { kind: 'frame', at: [208, 950], size: [86, 64, 3], rot: 20 },
          { kind: 'door', at: [104, 500], y: 9 }, { kind: 'stairs', at: [-118, 440], size: [12, 40, 48], rot: 100 },
        ],
        wind: [8, 30], rival: 5,
        intro: 'The last room is the longest. A narrow slab crosses the water on the right. It has never been marked as a path.',
      },
    ],
  },
  {
    id: 'plumbline',
    pin: { lat: -12, lon: 60 },
    planet: 'vitrine',
    name: 'Plumbline',
    twist: 'Gravity anomalies',
    twistDetail: 'Dark spheres drag the ball towards them. Pale ones push it off. Aim where the shot should bend, not where it should go.',
    host: {
      name: 'Ansel Voss', role: 'Surveyor, forty years on one field', head: 'plumb', coat: '#6f5d45', accent: '#e07b39',
      lines: {
        pure: ['That agrees with the instruments. Nothing agrees with the instruments.', 'Do that again and I can finally go home.', 'Level. Dead level.'],
        hazard: ['Down there is where I lost the first theodolite.', 'I will mark it on the map. Again.'],
        under: ['That should not be possible from there. I measured there.', 'I will have to redraw the sheet.'],
        par: ['Within tolerance.', 'As surveyed.'],
        over: ['The field moved. I have been saying so.', 'Error accumulates. Believe me.'],
        win: ['You found the true vertical. I only ever found my own.'],
        lose: ['Stay a while. The first ten years are the hardest.'],
        tie: ['Same figure. Two methods. That is called proof.'],
      },
    },
    holes: [
      {
        name: 'First Datum', par: 3, seed: 503,
        line: [[0, 0, 8, 22], [4, 120, 4, 26], [10, 250, 6, 28]],
        green: { rx: 26, rz: 10, tilt: [-0.014, 0.018], bumps: 0.5 },
        pin: [12, 1],
        wells: [{ at: [-34, 165], y: 34, r: 6, reach: 95, strength: 8 }],
        sand: [{ at: [-16, 244], rx: 9, rz: 14, depth: 1.8 }, { at: [30, 222], rx: 10, rz: 7, depth: 1.4 }],
        props: [{ kind: 'tripod', at: [-8, 9] }, { kind: 'stairs', at: [70, 180], size: [8, 20, 24], rot: -70 }],
        wind: [4, 120], rival: 3,
        intro: 'That black thing is not on any chart. It pulls left, about a club’s width more than you would believe.',
      },
      {
        name: 'Two Bodies', par: 4, seed: 521,
        line: [[0, 0, 6, 32], [-10, 200, 4, 38], [20, 370, 3, 42], [130, 500, 4, 36], [220, 590, 8, 28]],
        green: { rx: 12, rz: 12, tilt: [0.01, -0.02], bumps: 0.6, lift: 1, lobes: [{ at: [14, 10], rx: 10, rz: 10 }] },
        pin: [13, 10],
        basins: [{ at: [155, 380], rx: 74, rz: 56, rot: 34, depth: 8 }],
        wells: [{ at: [116, 300], y: 42, r: 8, reach: 130, strength: 9 }, { at: [186, 628], y: 24, r: 5, reach: 62, strength: -11 }],
        sand: [{ at: [246, 578], rx: 8, rz: 14, depth: 1.8 }, { at: [-34, 390], rx: 12, rz: 18, depth: 1.6 }],
        props: [{ kind: 'monolith', at: [-70, 330], size: [14, 70, 4] }, { kind: 'tripod', at: [-52, 250] }, { kind: 'door', at: [262, 620], rot: 40 }],
        wind: [6, -40], rival: 4,
        intro: 'The dark one will throw you round the corner if you let it. The pale one by the green does not want visitors.',
      },
      {
        name: 'The Long Drop', par: 5, seed: 548,
        line: [[0, 0, 66, 30], [0, 190, 46, 36], [-50, 390, 24, 40], [-70, 610, 10, 38], [0, 820, 5, 36], [60, 990, 6, 28]],
        green: { rx: 20, rz: 8, rot: -18, tilt: [-0.02, 0.014], bumps: 0.7, lift: 1.2, lobes: [{ at: [-12, 12], rx: 8, rz: 14 }] },
        pin: [-11, 13],
        basins: [{ at: [34, 640], rx: 62, rz: 88, rot: -8, depth: 8 }, { at: [112, 960], rx: 42, rz: 60, depth: 8 }],
        wells: [
          { at: [-120, 330], y: 60, r: 8, reach: 130, strength: 9 }, { at: [40, 560], y: 46, r: 6, reach: 100, strength: -9 },
          { at: [2, 900], y: 34, r: 6, reach: 90, strength: 9 },
        ],
        sand: [{ at: [30, 988], rx: 9, rz: 15, depth: 1.8 }, { at: [-104, 590], rx: 12, rz: 20, depth: 1.6 }],
        props: [{ kind: 'tripod', at: [9, 8] }, { kind: 'monolith', at: [90, 250], size: [10, 120, 4] }, { kind: 'stairs', at: [-160, 600], size: [12, 44, 50], rot: 80 }],
        wind: [9, 150], rival: 5,
        intro: 'Sixty metres down and three errors on the way. I have dropped a weight from here every morning. It has never landed in the same place.',
      },
    ],
  },
  {
    id: 'lowtide',
    pin: { lat: 18, lon: 10 },
    planet: 'undertow',
    name: 'Low Tide',
    twist: 'Rising water',
    twistDetail: 'The water climbs with every stroke, penalties included. Ground you can play from now may be gone in three shots.',
    host: {
      name: 'Warden Ilse', role: 'Keeps the last streetlights on', head: 'lantern', coat: '#22303a', accent: '#ffb35c',
      lines: {
        pure: ['Clean. The water did not even hear it.', 'They would have come out on their porches for that.', 'Good. Dry feet a while longer.'],
        hazard: ['It goes down further than the houses do.', 'Leave it. Someone will find it in the kitchen.'],
        under: ['You beat the tide. Write down the date.', 'Quick as that. I had only just lit the lamps.'],
        par: ['Home before it reached the step.', 'Right on the water line.'],
        over: ['It is patient. You were, too.', 'Another street gone. Never mind.'],
        win: ['I will leave one on for you. The third lamp from the end.'],
        lose: ['Go on up the hill. I will watch it from here.'],
        tie: ['Level with the water. Nobody stays level for long.'],
      },
    },
    holes: [
      {
        name: 'Causeway', par: 4, seed: 611,
        line: [[0, 0, 3, 16], [0, 80, 2, 18], [-12, 170, 1.7, 19], [4, 240, 2.4, 16], [18, 292, 4, 15]],
        green: { rx: 16, rz: 7.5, tilt: [0.012, 0.018], bumps: 0.35, lift: 0.5 },
        pin: [6, 1],
        basins: [{ at: [-50, 120], rx: 26, rz: 70, depth: 3 }, { at: [44, 150], rx: 26, rz: 74, depth: 3 }],
        sand: [{ at: [2, 284], rx: 4.5, rz: 8, depth: 0.9 }, { at: [34, 296], rx: 4, rz: 7, depth: 0.9 }],
        props: [
          ...lamps([[0, 50, 21], [-6, 110, 23], [-12, 170, 24], [0, 226, 21]]),
          { kind: 'house', at: [-52, 80], rot: -90, y: 1.5 }, { kind: 'house', at: [-54, 112], rot: -90, y: 1.5 }, { kind: 'house', at: [-56, 144], rot: -90, y: 1.5 },
          { kind: 'house', at: [46, 112], rot: 90, y: 1.5 }, { kind: 'house', at: [46, 144], rot: 90, y: 1.5 }, { kind: 'house', at: [46, 176], rot: 90, y: 1.5 },
          { kind: 'booth', at: [-8, 5], rot: 60 },
        ],
        wind: [4, 60], tide: 0.17, rival: 4,
        intro: 'This was the main road. It is lowest by the bend, and every stroke you take lets the water in a little more.',
      },
      {
        name: 'Porchlight', par: 3, seed: 640,
        line: [[0, 0, 5, 14], [0, 40, 2, 12], [2, 80, 1.6, 13], [6, 122, 4.2, 14]],
        green: { rx: 8, rz: 8.5, tilt: [-0.016, 0.016], bumps: 0.35, lift: 0.5, wobble: 0.4 },
        pin: [-1, 1],
        basins: [{ at: [2, 62], rx: 70, rz: 34, depth: 3.4, edge: 7 }],
        sand: [{ at: [22, 124], rx: 4, rz: 8, depth: 0.9 }],
        props: [
          { kind: 'house', at: [-30, 66], rot: -50, y: 1.6 }, { kind: 'house', at: [34, 74], rot: 50, y: 1.4 }, { kind: 'house', at: [-27, 120], rot: -15 },
          { kind: 'lamp', at: [-12, 136], rot: 140 }, { kind: 'lamp', at: [20, 138], rot: -140 }, { kind: 'lamp', at: [-9, 10], rot: 45 },
          { kind: 'stairs', at: [12, 60], size: [2.4, 7, 8], rot: -30, y: 1 },
        ],
        wind: [5, -100], tide: 0.17, rival: 3,
        intro: 'Somebody always leaves that porch light on. Nobody has lived there since the second flood. Use it to judge the distance.',
      },
      {
        name: 'High Water Mark', par: 5, seed: 673,
        line: [[0, 0, 4, 16], [10, 100, 2, 19], [50, 190, 1.8, 19], [62, 280, 2, 18], [10, 360, 3, 17], [-26, 428, 5, 15]],
        green: { rx: 12, rz: 9, rot: -20, tilt: [0.014, 0.02], bumps: 0.4, lift: 0.6, lobes: [{ at: [8, 8], rx: 7, rz: 6 }] },
        pin: [7, 7],
        basins: [{ at: [-18, 220], rx: 38, rz: 62, rot: 8, depth: 3.4 }, { at: [104, 250], rx: 24, rz: 80, depth: 3 }, { at: [34, 404], rx: 22, rz: 22, depth: 3 }],
        sand: [{ at: [-44, 420], rx: 5, rz: 8, depth: 1 }, { at: [30, 130], rx: 7, rz: 5, depth: 0.9 }],
        props: [
          ...lamps([[5, 60, 22], [26, 130, 23], [56, 220, 23], [52, 310, 22]]),
          { kind: 'house', at: [-30, 180], rot: -60, y: 1.5 }, { kind: 'house', at: [-34, 214], rot: -80, y: 1.5 }, { kind: 'house', at: [-30, 248], rot: -95, y: 1.5 },
          { kind: 'house', at: [102, 200], rot: 80, y: 1.5 }, { kind: 'house', at: [104, 236], rot: 90, y: 1.5 }, { kind: 'door', at: [-52, 444], rot: 120 },
        ],
        wind: [6, 20], tide: 0.16, rival: 5,
        intro: 'The line on those walls is where it stopped last time. Stay long enough and you will see it stop there again.',
      },
    ],
  },
  {
    id: 'breathing',
    pin: { lat: -30, lon: 100 },
    planet: 'undertow',
    name: 'Breathing Room',
    twist: 'Living vents',
    twistDetail: 'The towers exhale and inhale on a steady count. An exhale lifts the ball and holds it up. An inhale takes it down early.',
    host: {
      name: 'Octave', role: 'A choir with one body', head: 'pipes', coat: '#2b2540', accent: '#6fe3d2',
      lines: {
        pure: ['We all heard that. We are all nodding.', 'In tune. In time. In.', 'Nine of us approve. One is asleep.'],
        hazard: ['The low voice has it now.', 'It went down singing. We harmonised.'],
        under: ['Hold that note. Hold it.', 'You breathed when we breathed.'],
        par: ['Resolved. As written.', 'A clean rest.'],
        over: ['Slightly flat. We were, once.', 'You came in late. So did the tenor.'],
        win: ['There is an empty place in the second row. We are only mentioning it.'],
        lose: ['Listen for a while first. It is easier from inside.'],
        tie: ['Unison. It happens more than you think.'],
      },
    },
    holes: [
      {
        name: 'Inhale', par: 3, seed: 709,
        line: [[0, 0, 4, 14], [0, 60, 2.4, 15], [-6, 128, 4, 15]],
        green: { rx: 7, rz: 16, tilt: [0.016, 0.014], bumps: 0.35 },
        pin: [1, 9],
        basins: [{ at: [-2, 76], rx: 60, rz: 26, depth: 3, edge: 7 }],
        vents: [{ at: [-3, 74], r: 15, height: 60, lift: 22, period: 9, phase: 0 }],
        sand: [{ at: [-22, 130], rx: 4.5, rz: 8, depth: 1 }, { at: [8, 112], rx: 6, rz: 3.5, depth: 0.8 }],
        props: [{ kind: 'lung', at: [-3, 74], size: [8, 9, 8], y: 0.5 }, { kind: 'bench', at: [-8, 6], rot: 70 }],
        wind: [3, 90], rival: 3,
        intro: 'Watch the tower. Four and a half counts out, four and a half counts in. Begin with us, or against us.',
      },
      {
        name: 'Second Breath', par: 4, seed: 733,
        line: [[0, 0, 4, 16], [8, 90, 2.6, 19], [-6, 180, 2.4, 20], [-46, 250, 3.4, 17], [-66, 304, 5.4, 15]],
        green: { rx: 8, rz: 8, tilt: [-0.014, 0.018], bumps: 0.4, lift: 0.7, lobes: [{ at: [9, 4], rx: 6, rz: 6 }, { at: [-7, 6], rx: 6, rz: 6 }] },
        pin: [-7, 6],
        basins: [{ at: [-58, 190], rx: 30, rz: 40, rot: 24, depth: 3 }, { at: [44, 210], rx: 26, rz: 44, depth: 3 }],
        vents: [{ at: [2, 128], r: 16, height: 64, lift: 24, period: 10, phase: 2 }],
        sand: [{ at: [-48, 306], rx: 4.5, rz: 8, depth: 1 }, { at: [-82, 296], rx: 4, rz: 7, depth: 1 }],
        props: [
          { kind: 'lung', at: [25, 128], size: [9, 15, 9] }, { kind: 'lung', at: [-25, 124], size: [7, 11, 7] },
          { kind: 'stairs', at: [-96, 280], size: [3, 10, 12], rot: 60 }, { kind: 'door', at: [-40, 322], rot: -140 },
        ],
        wind: [5, -60], rival: 4,
        intro: 'A drive that meets the exhale goes a long way. One that meets the inhale becomes part of the second verse.',
      },
      {
        name: 'The Held Note', par: 5, seed: 768,
        line: [[0, 0, 6, 16], [-14, 100, 3, 19], [-10, 190, 2.4, 20], [44, 280, 2.8, 18], [60, 360, 3.4, 17], [40, 440, 6, 15]],
        green: { rx: 14, rz: 10, rot: 14, tilt: [0.012, 0.022], bumps: 0.45, lift: 0.8, lobes: [{ at: [-10, -6], rx: 6, rz: 7 }] },
        pin: [-9, -6],
        basins: [{ at: [50, 190], rx: 34, rz: 44, rot: 20, depth: 3.2 }, { at: [48, 398], rx: 60, rz: 17, depth: 3, edge: 6 }],
        vents: [
          { at: [-12, 130], r: 15, height: 60, lift: 22, period: 9, phase: 0 }, { at: [40, 250], r: 14, height: 60, lift: 22, period: 9, phase: 3 },
          { at: [50, 396], r: 15, height: 60, lift: 24, period: 9, phase: 6 },
        ],
        sand: [{ at: [60, 438], rx: 4.5, rz: 8, depth: 1 }, { at: [-34, 200], rx: 5, rz: 9, depth: 1 }],
        props: [
          { kind: 'lung', at: [-36, 132], size: [8, 14, 8] }, { kind: 'lung', at: [64, 250], size: [9, 18, 9] },
          { kind: 'lung', at: [50, 396], size: [8, 8, 8], y: 0.5 }, { kind: 'lung', at: [84, 396], size: [7, 12, 7], y: 0.5 },
        ],
        wind: [5, 40], rival: 5,
        intro: 'Three towers, one breath, passed between them. We have been holding the last note since before you landed.',
      },
    ],
  },
];
COURSES.push(...WAVE0, ...EXPANSION);
export const course = (id: string) => COURSES.find((c) => c.id === id)!;

/**
 * One boss per planet: an optional fourth hole after a course, also playable on its own once reached. Three cores keep
 * the green sealed. A golf ball breaks a core outright.
 */
export const BOSSES: BossDef[] = [
  {
    id: 'appraiser', planet: 'vitrine', name: 'The Appraiser', title: 'Assessor of everything left behind',
    blurb: 'It hung over the last green before the gallery was built. Three lenses circle it, weighing whatever comes near. While any lens is whole, the green stays sealed under glass, and the wells change their minds each time one breaks.',
    core: ['lens', 'lenses'], coreCol: '#cfe8ff',
    lines: {
      broken: ['One lens fewer. The valuation stands.', 'I see less of you now. Not none.', 'You are breaking the only instruments that ever took you seriously.'],
      open: 'Then look at it yourself. The green is unsealed.',
      win: 'Final appraisal: beyond price. That is not praise. It means nobody can keep you.',
      lose: 'Kept, then. Every collection needs one piece it cannot explain.',
    },
    hole: {
      name: 'The Appraiser', par: 6, seed: 881, look: 'appraiser',
      line: [[0, 0, 6, 34], [0, 200, 4, 40], [-20, 380, 3, 44], [10, 560, 3, 44], [40, 740, 6, 38], [44, 820, 9, 30]],
      green: { rx: 26, rz: 22, tilt: [0.008, 0.012], bumps: 0.4, lift: 1, wobble: 0.6 },
      pin: [-4, 2],
      mirrors: [{ at: [0, 160], hw: 22, hl: 40, h: 4.6 }, { at: [8, 610], hw: 20, hl: 36, h: 3.2, rot: 8 }],
      sand: [{ at: [8, 790], rx: 9, rz: 14, depth: 1.8 }, { at: [82, 812], rx: 8, rz: 12, depth: 1.6 }],
      props: [
        { kind: 'frame', at: [0, 95], size: [84, 62, 3] }, { kind: 'bench', at: [-9, 8], rot: 70 },
        { kind: 'monolith', at: [-96, 520], size: [14, 90, 4] }, { kind: 'monolith', at: [130, 700], size: [12, 110, 4], rot: 90 },
      ],
      wells: [{ at: [-90, 420], y: 40, r: 7, reach: 130, strength: 9 }],
      boss: {
        hp: 1, shield: 44,
        cores: [
          { at: [-14, 300], y: 13, r: 8, orbit: 24, period: 28, phase: 0 },
          { at: [26, 500], y: 14, r: 8, orbit: 28, period: 34, phase: 2.1 },
          { at: [40, 680], y: 15, r: 8, orbit: 22, period: 22, phase: 4.2 },
        ],
        phases: [
          { line: 'Three lenses. Each one is looking at you.' },
          { wells: [{ at: [-90, 420], y: 40, r: 7, reach: 130, strength: -9 }, { at: [100, 600], y: 36, r: 6, reach: 110, strength: 9 }], line: 'The wells have turned over. Aim where they want you to go now.' },
          { wells: [{ at: [-90, 420], y: 40, r: 7, reach: 130, strength: 9 }, { at: [100, 600], y: 36, r: 6, reach: 110, strength: -9 }, { at: [-40, 700], y: 30, r: 5, reach: 90, strength: 8 }], line: 'A third well has opened by the green. It is getting desperate.' },
          { wells: [{ at: [44, 900], y: 24, r: 6, reach: 70, strength: 5 }], line: 'The glass is down. Behind the green its eye has opened, and it pulls.' },
        ],
      },
      wind: [4, 40], rival: 6,
      intro: 'It has been hanging there since before the frames. Break its three lenses, with the ball or the pulse, and the glass over the green comes down.',
    },
  },
  {
    id: 'lowvoice', planet: 'undertow', name: 'The Low Voice', title: 'What has been breathing under the town',
    blurb: 'It sang the streetlights down one at a time and keeps them in its throat. While it holds them the green stays under its breath and the water climbs with every stroke. Free a light and the water steps back, but the vents breathe faster.',
    core: ['light', 'lights'], coreCol: '#ffb35c',
    lines: {
      broken: ['That one was warm. Take it.', 'Fewer lights. I do not mind the dark.', 'You sound like the ones who left.'],
      open: 'Breathe, then. I will wait under the green.',
      win: 'The street is lit again. Someone will come home to it. Not me.',
      lose: 'Stay. The water is warm once it is over your ears.',
    },
    hole: {
      name: 'The Low Voice', par: 6, seed: 913, look: 'lowvoice',
      line: [[0, 0, 4, 17], [4, 100, 2.6, 20], [-16, 200, 2.4, 21], [10, 300, 2.6, 20], [-6, 390, 3.8, 18], [-10, 445, 5.4, 15]],
      green: { rx: 13, rz: 11, tilt: [0.01, 0.016], bumps: 0.35, lift: 0.7, wobble: 0.5 },
      pin: [2, 1],
      basins: [{ at: [-62, 150], rx: 28, rz: 60, depth: 3 }, { at: [58, 250], rx: 26, rz: 70, depth: 3 }, { at: [-56, 360], rx: 24, rz: 34, depth: 3 }],
      sand: [{ at: [-30, 440], rx: 4.5, rz: 8, depth: 1 }, { at: [12, 452], rx: 4, rz: 7, depth: 0.9 }],
      vents: [{ at: [30, 160], r: 13, height: 50, lift: 20, period: 9, phase: 0 }, { at: [-32, 300], r: 13, height: 50, lift: 20, period: 9, phase: 3 }],
      props: [
        ...lamps([[2, 50, 22], [-6, 200, 24], [6, 280, 23]]),
        { kind: 'lung', at: [30, 160], size: [7, 9, 7], y: 0.5 }, { kind: 'lung', at: [-32, 300], size: [7, 9, 7], y: 0.5 },
        { kind: 'house', at: [-44, 230], rot: -80, y: 1.5 }, { kind: 'house', at: [44, 330], rot: 90, y: 1.5 }, { kind: 'booth', at: [-8, 5], rot: 60 },
      ],
      wind: [4, -30], tide: 0.13, rival: 6,
      boss: {
        hp: 1, shield: 20,
        cores: [
          { at: [0, 130], y: 4.2, r: 3.4, orbit: 9, period: 16, phase: 0 },
          { at: [-8, 255], y: 4.5, r: 3.4, orbit: 10, period: 13, phase: 2 },
          { at: [-4, 360], y: 4.8, r: 3.4, orbit: 8, period: 11, phase: 4 },
        ],
        phases: [
          { line: 'Three lights in its throat. The water is listening for your strokes.' },
          { vents: [{ at: [30, 160], r: 13, height: 50, lift: 21, period: 7, phase: 0 }, { at: [-32, 300], r: 13, height: 50, lift: 21, period: 7, phase: 2.3 }], drain: 0.5, line: 'The water steps back. The vents have started to hurry.' },
          { vents: [{ at: [30, 160], r: 13, height: 50, lift: 22, period: 5.5, phase: 0 }, { at: [-32, 300], r: 13, height: 50, lift: 22, period: 5.5, phase: 1.8 }], drain: 1, line: 'Another step down. It is breathing fast and shallow now.' },
          { vents: [{ at: [30, 160], r: 13, height: 50, lift: 22, period: 4.5, phase: 0 }, { at: [-32, 300], r: 13, height: 50, lift: 22, period: 4.5, phase: 1.5 }], drain: 1.6, line: 'Every light is out of it. The green is open, and it is panting.' },
        ],
      },
      intro: 'It took the lights. It is underneath us, under the green. Shoot them loose, or hit them loose. Every stroke you take, it lets more water in.',
    },
  },
];
/** Only the first two planets have a boss so far. */
export const bossFor = (planetId: string): BossDef | undefined => BOSSES.find((b) => b.planet === planetId);
