import type { CourseDef } from '../sim/types';
import { hole, host } from './courses-wave0';

/** Courses for the five planets of the first expansion: Hearth, Orchard, Tether, Lull and Aloft. */
export const EXPANSION: CourseDef[] = [
  // Hearth: brittle crust over glowing seams. Land soft or fall through.
  {
    id: 'cinderfall', planet: 'hearth', name: 'Cinder Steps', pin: { lat: 22, lon: -40 },
    twist: 'Brittle crust', twistDetail: 'The glowing crust holds a soft landing. Drop a full swing on it from height and it breaks: one stroke, and a drop behind it.',
    host: host('Forgewarden Ute', 'Tends the seams at night', 'crown', '#1a1414', '#ff8a3c', [
      'Tempered. That one will hold forever.', 'The crust took it. It takes everything eventually.', 'You walked on embers and did not notice.', 'Even heat.', 'A little overworked.', 'Keep the hammer. You earned the heat.', 'Cool off. Come back when you glow.', 'Same temperature. Same metal.']),
    holes: [
      hole('Kiln Gate', 4, 1101, [[0, 0, 4, 20], [0, 140, 3, 22], [45, 215, 3, 20], [135, 248, 5, 18]], [14, 10, 70], [2, 1], 4,
        'A hard right turn round a pool of magma. The crust sits right on the corner, waiting for a heavy landing.', { basins: [{ at: [72, 160], rx: 34, rz: 30, depth: 3 }], crust: [{ at: [18, 190], rx: 16, rz: 20 }], sand: [{ at: [118, 268], rx: 5, rz: 8 }],
          props: [{ kind: 'monolith', at: [-40, 160], size: [8, 40, 6] }, { kind: 'monolith', at: [80, 300], size: [10, 56, 6] }] }),
      hole('Ember Lip', 3, 1127, [[0, 0, 6, 16], [0, 70, 3, 14], [0, 150, 5, 16]], [11, 10], [-2, 1], 3,
        'An island of rock in a lake of slow fire, with a lip of crust at the front. Fly it, softly.', { basins: [{ at: [0, 148], rx: 44, rz: 40, depth: 3, edge: 6 }], crust: [{ at: [0, 132], rx: 12, rz: 5 }], wind: [3, -60] }),
      hole('Obsidian Run', 5, 1153, [[0, 0, 4, 20], [-30, 130, 3, 22], [-50, 250, 2.5, 20], [20, 350, 3, 20], [100, 420, 3, 18], [130, 510, 5, 16]], [12, 14, 15], [2, -3], 5,
        'Left, then right, then right again, with magma waiting inside every bend.', { crust: [{ at: [-42, 215], rx: 16, rz: 22 }, { at: [112, 462], rx: 12, rz: 14 }],
          basins: [{ at: [30, 240], rx: 30, rz: 50, depth: 3 }, { at: [55, 470], rx: 24, rz: 30, depth: 3 }], sand: [{ at: [150, 525], rx: 5, rz: 8 }], wind: [5, 80],
          props: [{ kind: 'monolith', at: [-110, 300], size: [10, 70, 8] }] }),
    ],
  },
  {
    id: 'glassworks', planet: 'hearth', name: 'The Glassworks', pin: { lat: -18, lon: 55 },
    twist: 'Thin shelves', twistDetail: 'Older crust, thinner and quicker to break. Low punches and soft pitches are the way across.',
    host: host('Blower Sev', 'Breathes glass out of rock', 'lantern', '#221a18', '#ffb35c', [
      'Clear all the way through.', 'Cracked. We melt it down again.', 'That came out of the furnace finished.', 'Good gather.', 'A bubble in it.', 'I will blow you a cup.', 'Back in the furnace.', 'A matched pair.']),
    holes: [
      hole('Annealing', 3, 1201, [[0, 0, 16, 16], [0, 80, 8, 16], [-20, 165, 4, 18]], [12, 11, -20], [1, 2], 3,
        'Straight down off the furnace roof. Thin crust in front, slag on the left.', { basins: [{ at: [-52, 150], rx: 20, rz: 30, depth: 3 }], crust: [{ at: [-14, 143], rx: 14, rz: 6, limit: 13 }], sand: [{ at: [4, 176], rx: 5, rz: 7 }], wind: [3, 20] }),
      hole('Slag Chute', 4, 1227, [[0, 0, 4, 18], [0, 150, 3, 20], [-50, 220, 3, 20], [-150, 240, 5, 17]], [13, 10, -80], [-3, 2], 4,
        'A hard left round the slag pit. Thin crust where the driver lands, and a straight line across the fire if you dare.', { crust: [{ at: [-10, 195], rx: 16, rz: 20, limit: 13 }], basins: [{ at: [-62, 140], rx: 34, rz: 34, depth: 3 }], wind: [4, 100] }),
      hole('Furnace Mouth', 5, 1253, [[0, 0, 5, 20], [30, 140, 4, 22], [20, 280, 3, 22], [-40, 390, 3, 20], [-60, 500, 6, 16]], [13, 12], [2, 2], 5,
        'Walk into the furnace. The green floats on its own island of rock at the back.', { crust: [{ at: [26, 250], rx: 18, rz: 26, limit: 13 }], basins: [{ at: [-60, 495], rx: 46, rz: 40, depth: 3 }], sand: [{ at: [10, 300], rx: 5, rz: 8 }],
          props: [{ kind: 'monolith', at: [70, 200], size: [10, 50, 8] }, { kind: 'monolith', at: [-130, 480], size: [12, 64, 8] }] }),
    ],
  },
  {
    id: 'ashfall', planet: 'hearth', name: 'Ashfall Terrace', pin: { lat: 48, lon: 150 },
    twist: 'Thermal plumes', twistDetail: 'Heat columns rise through the crust on a slow count. Ride one up, and come down gently.',
    host: host('The Ashen Choir', 'Sings under the vents', 'pipes', '#231c1c', '#ff6a3c', [
      'A clean hot note.', 'Swallowed by the seam.', 'You rose with the heat.', 'In key.', 'A little smoky.', 'Stay. Sing with us.', 'The ash covers everyone.', 'Unison in the fire.']),
    holes: [
      hole('First Ash', 4, 1301, [[0, 0, 6, 20], [20, 120, 5, 18], [60, 230, 6, 16], [70, 330, 8, 18]], [12, 12], [1, -2], 4,
        'A ridge of cooled rock with fire on both sides. The plume by the green lifts anything that passes on the exhale.', { basins: [{ at: [-8, 235], rx: 30, rz: 50, depth: 3 }, { at: [118, 200], rx: 26, rz: 50, depth: 3 }], crust: [{ at: [48, 205], rx: 14, rz: 20 }], vents: [{ at: [62, 290], r: 12, height: 40, lift: 14, period: 8, phase: 0 }], sand: [{ at: [90, 340], rx: 5, rz: 8 }] }),
      hole('Pumice Pond', 3, 1327, [[0, 0, 6, 16], [0, 60, 3, 16], [30, 140, 4, 16]], [10, 12, 30], [0, 2], 3,
        'The pond runs on the diagonal. Carry the corner, or play safe left and chip across.', { basins: [{ at: [8, 88], rx: 42, rz: 20, rot: -20, depth: 3, edge: 6 }], crust: [{ at: [24, 118], rx: 12, rz: 6 }], wind: [4, -30] }),
      hole('Long Cooling', 5, 1353, [[0, 0, 5, 20], [0, 150, 4, 22], [-90, 230, 3, 22], [-120, 350, 3, 20], [-50, 450, 3, 20], [20, 500, 6, 16]], [12, 13, 40], [-2, 3], 5,
        'A long double bend down the cooling terrace. Magma in the elbow of each turn.', { basins: [{ at: [-70, 135], rx: 28, rz: 28, depth: 3 }, { at: [-40, 330], rx: 28, rz: 38, depth: 3 }], crust: [{ at: [-100, 300], rx: 16, rz: 24 }, { at: [-10, 478], rx: 12, rz: 12, limit: 18 }], vents: [{ at: [-110, 390], r: 12, height: 40, lift: 14, period: 9, phase: 2 }] }),
    ],
  },
  // Orchard: luminous canopy pads that throw the ball back up.
  {
    id: 'canopy', planet: 'orchard', name: 'Canopy Walk', pin: { lat: 12, lon: -70 },
    twist: 'Bounce caps', twistDetail: 'Glowing canopy pads hold the ball for an instant and throw it back up and on. Use them to cross what you cannot carry.',
    host: host('Grafter Oyel', 'Grows the pads by hand', 'petal', '#12302a', '#ffb070', [
      'It bloomed on contact.', 'Into the nectar. It will grow something.', 'You found the pad. The pad found you.', 'In season.', 'A late bloom.', 'Take a cutting home.', 'Rest in the shade a while.', 'Two flowers on one stem.']),
    holes: [
      hole('Seedbed', 4, 1401, [[0, 0, 4, 22], [0, 150, 3, 24], [-20, 260, 3, 22], [-90, 370, 5, 20]], [14, 11, -40], [2, 2], 4,
        'A nectar channel across the landing zone and a bend left behind it. The cap in the channel throws you on.', { basins: [{ at: [-5, 205], rx: 70, rz: 24, rot: -10, depth: 3 }, { at: [-95, 255], rx: 30, rz: 40, depth: 3 }], caps: [{ at: [-5, 205], r: 9, y: 3 }] }),
      hole('Over the Ravine', 3, 1427, [[0, 0, 5, 18], [0, 80, 2.5, 16], [0, 165, 5, 18]], [12, 11], [0, 1], 3,
        'An island green in a pool of nectar. A cap hangs short of it for anyone who comes up shy.', { basins: [{ at: [0, 155], rx: 46, rz: 48, depth: 3, edge: 7 }], caps: [{ at: [0, 112], r: 8, y: 4 }], wind: [3, 70] }),
      hole('Trellis Line', 5, 1453, [[0, 0, 4, 22], [20, 160, 3, 24], [40, 320, 3, 22], [10, 460, 3, 22], [-30, 600, 5, 18]], [13, 13], [2, -2], 5,
        'Island to island along the trellis. Each channel has a cap in it, if you are straight.', { caps: [{ at: [30, 240], r: 8, y: 3 }, { at: [25, 395], r: 8, y: 3 }],
          basins: [{ at: [30, 240], rx: 80, rz: 24, rot: 10, depth: 3 }, { at: [25, 395], rx: 80, rz: 24, rot: -15, depth: 3 }, { at: [-70, 590], rx: 28, rz: 40, depth: 3 }] }),
    ],
  },
  {
    id: 'terraces', planet: 'orchard', name: 'Hanging Terraces', pin: { lat: -26, lon: 20 },
    twist: 'Stepped canopy', twistDetail: 'Terraces climb toward each green with pads along the steps. A cap off line throws you off line.',
    host: host('Mother Lattice', 'The orchard, speaking', 'halo', '#173a30', '#7ff0c8', [
      'The whole canopy felt that.', 'The roots will keep it.', 'Grown, not hit.', 'Seasonal.', 'Overripe.', 'Plant yourself here.', 'Fall, and feed the soil.', 'Two seeds, one fruit.']),
    holes: [
      hole('Step One', 3, 1501, [[0, 0, 4, 18], [0, 90, 8, 18], [20, 175, 14, 18]], [12, 12], [1, 2], 3,
        'Straight up the terrace to a green on the top step. A pad on the left kicks a pulled shot back.', { caps: [{ at: [-14, 120], r: 7, y: 3 }], basins: [{ at: [4, 118], rx: 30, rz: 12, depth: 3 }], sand: [{ at: [40, 178], rx: 5, rz: 8 }] }),
      hole('Pollen Drift', 4, 1527, [[0, 0, 4, 22], [0, 150, 6, 24], [60, 240, 9, 22], [150, 270, 12, 20]], [14, 10, 75], [-2, 2], 4,
        'Up the terraces and hard right round a nectar pool. The pad on the corner shakes the pollen loose.', { caps: [{ at: [28, 200], r: 8, y: 3 }], basins: [{ at: [72, 150], rx: 34, rz: 34, depth: 3 }], wind: [5, 60] }),
      hole('The Long Arbor', 5, 1553, [[0, 0, 4, 22], [-50, 160, 6, 24], [-40, 300, 9, 24], [50, 420, 12, 22], [60, 560, 16, 18]], [13, 12], [0, 2], 5,
        'An S of terraces under the arbor. The green sits on the highest step.', { caps: [{ at: [-30, 250], r: 8, y: 3 }, { at: [55, 470], r: 8, y: 3 }], basins: [{ at: [30, 270], rx: 30, rz: 46, depth: 3 }, { at: [-30, 450], rx: 30, rz: 40, depth: 3 }] }),
    ],
  },
  {
    id: 'bloomvault', planet: 'orchard', name: 'Bloom Vault', pin: { lat: 40, lon: 110 },
    twist: 'Night blooms', twistDetail: 'The vault opens at dusk. Caps guard the greens and the ravines, and every one of them is lit.',
    host: host('Keeper Ansa', 'Locks the vault each dawn', 'antenna', '#1d2b2c', '#ffd27a', [
      'Catalogued and kept.', 'Lost to the nectar.', 'A rare specimen.', 'Kept.', 'Bruised.', 'The vault is yours tonight.', 'Locked out till dusk.', 'Twin blooms.']),
    holes: [
      hole('Sporefall', 4, 1601, [[0, 0, 4, 22], [0, 140, 3, 28], [-20, 270, 3, 24], [-90, 380, 5, 20]], [13, 12, -30], [2, 1], 4,
        'A nectar seam splits the fairway in two. Left is shorter, right is safer. A cap waits short of the green.', { caps: [{ at: [-60, 335], r: 7, y: 3 }], basins: [{ at: [-6, 205], rx: 10, rz: 46, rot: 6, depth: 3 }] }),
      hole('Petal Drop', 3, 1627, [[0, 0, 5, 18], [0, 90, 3, 18], [-30, 170, 5, 18]], [11, 12, -30], [-1, 2], 3,
        'A peninsula of green with nectar in front and to the left. A pad on the left for the brave.', { basins: [{ at: [0, 132], rx: 36, rz: 22, depth: 3, edge: 6 }, { at: [-70, 175], rx: 20, rz: 32, depth: 3 }], caps: [{ at: [-24, 128], r: 7, y: 3 }], wind: [3, -40] }),
      hole('Root Cathedral', 5, 1653, [[0, 0, 4, 22], [-20, 180, 3, 24], [30, 330, 3, 24], [150, 400, 3, 22], [260, 380, 5, 18]], [13, 13, 80], [2, 2], 5,
        'A great sweep to the right round the nave pool. Cut as much of it as you can stand.', { caps: [{ at: [-10, 250], r: 8, y: 3 }, { at: [200, 392], r: 8, y: 3 }], basins: [{ at: [130, 268], rx: 58, rz: 58, depth: 3 }] }),
    ],
  },
  // Tether: magnetic flux ribbons that pull the ball along their length.
  {
    id: 'drydock', planet: 'tether', name: 'Drydock Nine', pin: { lat: 18, lon: -100 },
    twist: 'Flux ribbons', twistDetail: 'Glowing corridors of field hang over the course. Fly through one and it drags the ball along its length, round corners if it bends that way.',
    host: host('Dockmaster Rhee', 'Runs the ninth berth', 'antenna', '#2a3038', '#5fe6ff', [
      'Locked on the beam.', 'Overboard. Into the coolant.', 'Faster than the tugs.', 'Berthed.', 'Drifted off station.', 'Take the berth. It is yours.', 'Dry dock, then. For you.', 'Matched velocity.']),
    holes: [
      hole('Berth', 4, 1701, [[0, 0, 5, 28], [0, 200, 4, 32], [-80, 320, 3, 30], [-180, 380, 5, 26]], [16, 12, -60], [2, 2], 4,
        'The berth bends left over open void. The ribbon bends with it. Fly into it.', { ribbons: [{ from: [0, 120], to: [-90, 330], y: 16, r: 10, accel: 6 }], basins: [{ at: [-95, 205], rx: 40, rz: 50, depth: 8 }], sand: [{ at: [-170, 410], rx: 7, rz: 11 }] }),
      hole('Gantry Gap', 3, 1727, [[0, 0, 8, 24], [0, 100, 4, 22], [10, 220, 7, 24]], [14, 13], [0, 1], 3,
        'A green bolted to a single platform, void all round it, and a ribbon to get there.', { basins: [{ at: [10, 210], rx: 62, rz: 58, depth: 8, edge: 8 }], ribbons: [{ from: [-20, 40], to: [8, 190], y: 18, r: 8, accel: 5 }] }),
      hole('Slingshot', 5, 1753, [[0, 0, 5, 28], [0, 220, 4, 32], [60, 360, 3, 30], [200, 420, 3, 30], [330, 430, 6, 24]], [15, 14, 90], [2, -2], 5,
        'A right-angle round the dry dock. Two ribbons sling you round the corner, or carry the void if you trust them.', { ribbons: [{ from: [0, 150], to: [60, 350], y: 16, r: 10, accel: 7 }, { from: [80, 380], to: [260, 430], y: 16, r: 10, accel: 7 }], basins: [{ at: [150, 270], rx: 62, rz: 62, depth: 8 }] }),
    ],
  },
  {
    id: 'relay', planet: 'tether', name: 'Relay Spires', pin: { lat: -30, lon: -10 },
    twist: 'Relay chain', twistDetail: 'Spires pass the field between them in a chain. Each ribbon hands the ball to the next stretch of fairway.',
    host: host('Operator Vell', 'Keeps the relay in phase', 'halo', '#262c3a', '#a98bff', [
      'Signal clean.', 'Dropped packet.', 'Faster than light. Nearly.', 'Received.', 'Some noise on the line.', 'You are the relay now.', 'Lost signal.', 'In phase.']),
    holes: [
      hole('Carrier Wave', 3, 1801, [[0, 0, 30, 24], [0, 100, 16, 22], [-20, 230, 6, 24]], [14, 13, -10], [1, 2], 3,
        'Off the top of the spire, across a gap in the platforms. The ribbon carries you down.', { basins: [{ at: [-10, 150], rx: 70, rz: 28, depth: 8 }], ribbons: [{ from: [10, 40], to: [-18, 200], y: 14, r: 8, accel: 4 }], sand: [{ at: [-48, 238], rx: 7, rz: 10 }] }),
      hole('Induction', 4, 1827, [[0, 0, 5, 28], [0, 220, 4, 32], [-120, 300, 3, 30], [-240, 310, 5, 26]], [15, 12, -85], [-2, 2], 4,
        'A ninety-degree turn left. The ribbon cuts straight across the void at the corner. Ride it, or walk round.', { ribbons: [{ from: [-5, 100], to: [-140, 300], y: 15, r: 9, accel: 6 }], basins: [{ at: [-115, 160], rx: 60, rz: 60, depth: 8 }] }),
      hole('Long Haul', 5, 1853, [[0, 0, 5, 28], [10, 200, 4, 30], [-30, 400, 3, 30], [20, 580, 3, 28], [0, 760, 6, 24]], [15, 14], [0, 2], 5,
        'Three platforms, two gaps and two ribbons, end to end. Catch both and the green is close.', { ribbons: [{ from: [0, 80], to: [-18, 340], y: 16, r: 9, accel: 6 }, { from: [-20, 420], to: [24, 660], y: 16, r: 9, accel: 6 }],
          basins: [{ at: [-10, 300], rx: 90, rz: 28, rot: 10, depth: 8 }, { at: [0, 495], rx: 90, rz: 28, rot: -12, depth: 8 }] }),
    ],
  },
  {
    id: 'ringyard', planet: 'tether', name: 'The Ring Yard', pin: { lat: 50, lon: 80 },
    twist: 'Coil fields', twistDetail: 'Where the station rings are built. The ribbons are stronger here, and the gaps are deeper.',
    host: host('Foreman Ost', 'Builds rings that never close', 'crown', '#30353d', '#7fdcff', [
      'Torqued to spec.', 'Lost through the gap.', 'Ahead of schedule.', 'To spec.', 'Behind schedule.', 'Weld your name on ring nine.', 'Back to the yard.', 'Twin welds.']),
    holes: [
      hole('Spin Up', 4, 1901, [[0, 0, 5, 28], [20, 160, 4, 32], [80, 300, 3, 30], [180, 390, 5, 26]], [15, 13, 60], [-2, 1], 4,
        'The hole curls right like an unfinished ring, with nothing inside it but void.', { ribbons: [{ from: [8, 120], to: [100, 320], y: 15, r: 9, accel: 6 }], basins: [{ at: [150, 225], rx: 56, rz: 66, depth: 8 }], sand: [{ at: [190, 420], rx: 7, rz: 10 }] }),
      hole('Coil', 3, 1927, [[0, 0, 6, 24], [0, 100, 4, 22], [30, 215, 7, 24]], [13, 14], [1, 2], 3,
        'A green on the end of a pier. Coolant to the right and behind, a short ribbon up the middle.', { basins: [{ at: [85, 205], rx: 40, rz: 50, depth: 8 }, { at: [30, 275], rx: 60, rz: 24, depth: 8 }], ribbons: [{ from: [-10, 60], to: [24, 190], y: 16, r: 8, accel: 4 }] }),
      hole('Escape Velocity', 5, 1953, [[0, 0, 6, 28], [-60, 200, 4, 32], [-40, 400, 3, 32], [60, 560, 3, 30], [80, 720, 6, 24]], [15, 14], [2, 2], 5,
        'An S through the yard with a void in each bend. The longest ribbon in the yard runs down the first.', { ribbons: [{ from: [-15, 100], to: [-48, 380], y: 16, r: 9, accel: 7 }], basins: [{ at: [40, 310], rx: 50, rz: 60, depth: 8 }, { at: [-40, 600], rx: 40, rz: 50, depth: 8 }] }),
    ],
  },
  // Lull: slow-time domes that make the ball float and drop softly.
  {
    id: 'sanctum', planet: 'lull', name: 'The Quiet Sanctum', pin: { lat: 20, lon: -30 },
    twist: 'Slow-time domes', twistDetail: 'Inside the pale domes the ball forgets how to fall. It floats, slows and lands soft enough to stop on a raised green.',
    host: host('Abbess Wren-of-Glass', 'Keeps the silence', 'halo', '#d8d4e4', '#b7a6ff', [
      'Silent and perfect.', 'The mist keeps it now.', 'You moved slower than time.', 'At peace.', 'A little loud.', 'Stay. Take a vow.', 'Go quietly.', 'Two silences.']),
    holes: [
      hole('Vigil', 4, 2001, [[0, 0, 5, 26], [-20, 160, 4, 28], [20, 300, 3, 28], [110, 380, 6, 22]], [14, 12], [1, 2], 4,
        'A crescent round a pool of mist. A dome over the green: approaches float in and stop.', { green: { rx: 14, rz: 12, lift: 2 } as never, domes: [{ at: [110, 375], r: 34 }], basins: [{ at: [85, 250], rx: 40, rz: 50, depth: 6 }], sand: [{ at: [90, 405], rx: 6, rz: 9 }] }),
      hole('Held Breath', 3, 2027, [[0, 0, 6, 22], [0, 90, 3, 20], [2, 180, 8, 22]], [12, 12], [0, 1], 3,
        'A raised green on an island in the mist, inside a dome.', { green: { rx: 12, rz: 12, lift: 2.5 } as never, domes: [{ at: [2, 176], r: 36 }], basins: [{ at: [2, 172], rx: 52, rz: 52, depth: 6, edge: 8 }] }),
      hole('Pilgrim Road', 5, 2053, [[0, 0, 5, 26], [60, 160, 4, 28], [20, 320, 3, 28], [-60, 460, 3, 26], [-40, 620, 7, 22]], [13, 13], [2, -2], 5,
        'The road winds between the stones: one dome to rest in, one at the end.', { green: { rx: 13, rz: 13, lift: 2 } as never, domes: [{ at: [20, 320], r: 36, grav: 0.5 }, { at: [-40, 615], r: 34 }],
          basins: [{ at: [-20, 185], rx: 30, rz: 50, depth: 6 }, { at: [45, 470], rx: 30, rz: 40, depth: 6 }],
          props: [{ kind: 'monolith', at: [100, 260], size: [12, 60, 4], y: 8 }, { kind: 'monolith', at: [-100, 380], size: [12, 70, 4], y: 10 }] }),
    ],
  },
  {
    id: 'monoliths', planet: 'lull', name: 'Hanging Monoliths', pin: { lat: -22, lon: 60 },
    twist: 'Floating stones', twistDetail: 'Monoliths hang in the air and domes cup the greens. Everything here is in less of a hurry.',
    host: host('The Plinth', 'A stone that learned to listen', 'fin', '#c9c6d6', '#9ff0d0', [
      'Weightless.', 'Gone into the mist.', 'You floated past us.', 'Level.', 'Heavy-handed.', 'Rest here a thousand years.', 'Sink, then.', 'Two stones, one height.']),
    holes: [
      hole('Plinth', 3, 2101, [[0, 0, 20, 22], [0, 100, 6, 22], [-20, 200, 9, 22]], [12, 12], [1, 2], 3,
        'Off the cliff and down over the mist to a raised plinth under a dome. Pitch in high.', { green: { rx: 12, rz: 12, lift: 2 } as never, domes: [{ at: [-20, 197], r: 32 }], basins: [{ at: [-10, 125], rx: 60, rz: 26, depth: 6 }], sand: [{ at: [-44, 200], rx: 6, rz: 8 }] }),
      hole('Suspended', 4, 2127, [[0, 0, 5, 26], [0, 180, 4, 28], [-60, 270, 3, 28], [-160, 300, 6, 22]], [13, 12, -75], [-1, 2], 4,
        'A dogleg left round a mist pool under the hanging stones. The domed green sits at the end of the turn.', { green: { rx: 13, rz: 12, lift: 2 } as never, domes: [{ at: [-160, 296], r: 34 }], basins: [{ at: [-75, 170], rx: 40, rz: 40, depth: 6 }],
          props: [{ kind: 'monolith', at: [-75, 170], size: [10, 50, 4], y: 20 }] }),
      hole('Long Stillness', 5, 2153, [[0, 0, 5, 26], [20, 170, 4, 28], [0, 340, 3, 28], [40, 500, 3, 26], [30, 650, 7, 22]], [13, 13], [0, 2], 5,
        'Island to island across the mist, and a domed green floating on the last one.', { green: { rx: 13, rz: 13, lift: 2 } as never, domes: [{ at: [30, 645], r: 34 }, { at: [0, 340], r: 36, grav: 0.5 }],
          basins: [{ at: [10, 255], rx: 80, rz: 26, rot: 8, depth: 6 }, { at: [20, 420], rx: 80, rz: 26, rot: -10, depth: 6 }, { at: [30, 642], rx: 48, rz: 46, depth: 6 }] }),
    ],
  },
  {
    id: 'mistgarden', planet: 'lull', name: 'Mist Garden', pin: { lat: 45, lon: 160 },
    twist: 'Mist pools', twistDetail: 'Pools of mist sit low between the stones. The domes stand over the greens like lanterns.',
    host: host('Gardener Iwa', 'Rakes the mist into lines', 'petal', '#cfd0dc', '#c6b8ff', [
      'Raked smooth.', 'The mist accepts it.', 'Not a ripple.', 'Tidy.', 'A footprint in the gravel.', 'Take the rake.', 'Leave by the low gate.', 'Mirror images.']),
    holes: [
      hole('Low Bell', 4, 2201, [[0, 0, 5, 26], [0, 150, 4, 32], [30, 300, 3, 28], [40, 420, 6, 22]], [14, 12], [2, 1], 4,
        'A raked mist pool splits the fairway. Left or right, and a dome over the green.', { green: { rx: 14, rz: 12, lift: 2 } as never, domes: [{ at: [40, 415], r: 32 }], basins: [{ at: [10, 225], rx: 12, rz: 50, rot: 8, depth: 6 }] }),
      hole('Lantern Float', 3, 2227, [[0, 0, 6, 22], [10, 90, 3, 20], [40, 185, 8, 22]], [12, 12], [-1, 1], 3,
        'Across the mist on the diagonal to a lit green.', { green: { rx: 12, rz: 12, lift: 2.5 } as never, domes: [{ at: [40, 182], r: 34 }], basins: [{ at: [18, 122], rx: 50, rz: 30, rot: 20, depth: 6, edge: 8 }] }),
      hole('Slow Procession', 5, 2253, [[0, 0, 5, 26], [0, 200, 4, 28], [90, 310, 3, 28], [190, 280, 3, 26], [240, 160, 7, 22]], [13, 13], [2, 2], 5,
        'A hairpin round the long mist pool. The procession comes back on itself.', { green: { rx: 13, rz: 13, lift: 2 } as never, domes: [{ at: [240, 165], r: 34 }], basins: [{ at: [115, 175], rx: 44, rz: 70, depth: 6 }] }),
    ],
  },
  // Aloft: calm near the ground, a jetstream above.
  {
    id: 'spireline', planet: 'aloft', name: 'Spireline', pin: { lat: 25, lon: -60 },
    twist: 'Altitude winds', twistDetail: 'Calm air near the ground, a jetstream above the marked line. Punch under it or launch into it.',
    host: host('Pilot Sora', 'Flies the spire mail', 'fin', '#c7d3e0', '#ffcf5c', [
      'Riding the jet.', 'Into the cloud sea.', 'Tailwind all the way.', 'On course.', 'Headwind, huh.', 'Take the wings.', 'Grounded. For now.', 'Formation flying.']),
    holes: [
      hole('Windward', 4, 2301, [[0, 0, 6, 22], [0, 150, 5, 26], [40, 290, 5, 24], [60, 410, 7, 22]], [14, 12], [1, 2], 4,
        'A gap of open cloud across the fairway. The jet blows toward the green: get the ball up into it.', { basins: [{ at: [20, 222], rx: 70, rz: 26, depth: 3 }], jet: { height: 20, speed: 12, dir: 0 }, wind: [3, 30] }),
      hole('Cloud Gap', 3, 2327, [[0, 0, 8, 20], [0, 90, 5, 18], [2, 190, 8, 20]], [12, 12], [0, 1], 3,
        'An island green over the cloud sea, with a crosswind aloft. Stay low.', { basins: [{ at: [2, 180], rx: 48, rz: 46, depth: 3, edge: 7 }], jet: { height: 18, speed: 14, dir: 90 }, wind: [2, 0] }),
      hole('High Road', 5, 2353, [[0, 0, 6, 22], [0, 180, 5, 26], [80, 320, 5, 24], [200, 400, 5, 24], [300, 420, 8, 20]], [13, 13, 80], [2, -2], 5,
        'Round the valley to the right. Launch into the jet and it bends you across the gap toward the green.', { jet: { height: 22, speed: 14, dir: 60 }, basins: [{ at: [160, 270], rx: 60, rz: 60, depth: 3 }] }),
    ],
  },
  {
    id: 'clouddeck', planet: 'aloft', name: 'The Cloud Deck', pin: { lat: -28, lon: 30 },
    twist: 'Crosswind shelves', twistDetail: 'Shelves of rock over the cloud sea, with the jet blowing across them. Low and straight wins here.',
    host: host('Captain Hale', 'Moors the cloud barges', 'visor', '#d4dbe6', '#5fb8ff', [
      'Smooth sailing.', 'Lost in the clouds.', 'Ahead of the weather.', 'Steady.', 'Choppy.', 'Take the helm.', 'Back to port.', 'Side by side.']),
    holes: [
      hole('Gust Front', 3, 2401, [[0, 0, 8, 20], [0, 95, 6, 18], [-40, 185, 8, 20]], [12, 12, -30], [1, 2], 3,
        'A green out on the left over the cloud, and the jet blowing right to left above.', { basins: [{ at: [-10, 140], rx: 40, rz: 26, depth: 3 }, { at: [-85, 185], rx: 24, rz: 40, depth: 3 }], jet: { height: 16, speed: 12, dir: -90 }, sand: [{ at: [-20, 205], rx: 5, rz: 8 }] }),
      hole('Crosswind Shelf', 4, 2427, [[0, 0, 6, 22], [-10, 160, 5, 26], [50, 280, 5, 24], [150, 330, 7, 22]], [14, 11, 70], [-2, 2], 4,
        'A shelf that bends right round open cloud, with the jet pushing you over the edge.', { jet: { height: 20, speed: 14, dir: 80 }, basins: [{ at: [85, 180], rx: 46, rz: 50, depth: 3 }] }),
      hole('Jetstream', 5, 2453, [[0, 0, 6, 22], [-30, 170, 5, 26], [0, 340, 5, 26], [60, 490, 5, 24], [40, 640, 8, 20]], [13, 12], [0, 2], 5,
        'Three shelves and two gaps, with the strongest jet on Aloft almost straight downwind.', { jet: { height: 20, speed: 16, dir: 10 }, basins: [{ at: [-15, 255], rx: 80, rz: 26, depth: 3 }, { at: [30, 415], rx: 80, rz: 26, rot: -20, depth: 3 }] }),
    ],
  },
  {
    id: 'zenith', planet: 'aloft', name: 'Zenith Archipelago', pin: { lat: 52, lon: 120 },
    twist: 'Headwinds aloft', twistDetail: 'The jet turns against you up here. Keep it under the line, or watch it come back.',
    host: host('The Kite', 'Has not landed in years', 'antenna', '#cfd9e4', '#ffd88a', [
      'Up and away.', 'The clouds caught it.', 'Higher than me.', 'Holding altitude.', 'Lost some lift.', 'Fly with me.', 'Come down slowly.', 'Same thermal.']),
    holes: [
      hole('Thermal', 4, 2501, [[0, 0, 6, 22], [0, 170, 5, 26], [-60, 270, 5, 24], [-150, 320, 7, 22]], [13, 12, -70], [2, 1], 4,
        'A dogleg left round a hole in the sky, with a headwind above. Punch it.', { jet: { height: 22, speed: 12, dir: 180 }, basins: [{ at: [-85, 170], rx: 40, rz: 40, depth: 3 }] }),
      hole('Kite String', 3, 2527, [[0, 0, 8, 20], [0, 90, 5, 14], [-4, 180, 8, 20]], [11, 12], [-1, 2], 3,
        'A thread of rock between two holes in the cloud, and the wind aloft against you.', { basins: [{ at: [-42, 115], rx: 28, rz: 50, depth: 3 }, { at: [40, 110], rx: 28, rz: 50, depth: 3 }], jet: { height: 18, speed: 10, dir: 150 } }),
      hole('Top of the Sky', 5, 2553, [[0, 0, 6, 22], [-30, 170, 5, 26], [10, 340, 5, 26], [60, 480, 5, 24], [50, 620, 8, 20]], [13, 13], [2, 2], 5,
        'Island to island to the last island of all, with a tailwind to get there.', { jet: { height: 22, speed: 15, dir: 0 }, basins: [{ at: [-10, 252], rx: 80, rz: 26, depth: 3 }, { at: [40, 412], rx: 80, rz: 26, rot: -15, depth: 3 }, { at: [50, 615], rx: 48, rz: 46, depth: 3 }] }),
    ],
  },
];
