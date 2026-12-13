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
      hole('Kiln Gate', 4, 1101, [[0, 0, 4, 20], [0, 120, 3, 22], [10, 240, 3, 22], [20, 345, 5, 18]], [14, 10], [3, 2], 4,
        'The crust lies right where a driver wants to land. Lay up, or carry it.', { crust: [{ at: [2, 222], rx: 16, rz: 26 }], sand: [{ at: [-4, 345], rx: 5, rz: 8 }],
          props: [{ kind: 'monolith', at: [-40, 160], size: [8, 40, 6] }, { kind: 'monolith', at: [52, 280], size: [10, 56, 6] }] }),
      hole('Ember Lip', 3, 1127, [[0, 0, 6, 16], [0, 70, 3, 16], [2, 145, 5, 16]], [11, 10], [-2, 1], 3,
        'A lake of slow fire, then a lip of crust in front of the green. Fly it, softly.', { basins: [{ at: [0, 72], rx: 40, rz: 18, depth: 3, edge: 6 }], crust: [{ at: [2, 116], rx: 18, rz: 9 }], wind: [3, -60] }),
      hole('Obsidian Run', 5, 1153, [[0, 0, 4, 20], [-10, 130, 3, 22], [-20, 260, 2.5, 22], [10, 390, 3, 20], [30, 500, 5, 16]], [12, 14, 10], [2, -3], 5,
        'Two crust shelves and a seam of magma on the right. Pick your spots.', { crust: [{ at: [-16, 232], rx: 18, rz: 26 }, { at: [16, 428], rx: 14, rz: 18 }],
          basins: [{ at: [52, 300], rx: 20, rz: 46, depth: 3 }], sand: [{ at: [48, 505], rx: 5, rz: 8 }], wind: [5, 80],
          props: [{ kind: 'monolith', at: [-60, 400], size: [10, 70, 8] }] }),
    ],
  },
  {
    id: 'glassworks', planet: 'hearth', name: 'The Glassworks', pin: { lat: -18, lon: 55 },
    twist: 'Thin shelves', twistDetail: 'Older crust, thinner and quicker to break. Low punches and soft pitches are the way across.',
    host: host('Blower Sev', 'Breathes glass out of rock', 'lantern', '#221a18', '#ffb35c', [
      'Clear all the way through.', 'Cracked. We melt it down again.', 'That came out of the furnace finished.', 'Good gather.', 'A bubble in it.', 'I will blow you a cup.', 'Back in the furnace.', 'A matched pair.']),
    holes: [
      hole('Annealing', 3, 1201, [[0, 0, 5, 16], [0, 80, 4, 18], [4, 160, 6, 18]], [12, 11], [1, 2], 3,
        'Thin crust in front of the green. Land past it, or land on it like a feather.', { crust: [{ at: [4, 130], rx: 16, rz: 10, limit: 13 }], sand: [{ at: [-16, 162], rx: 5, rz: 7 }], wind: [3, 20] }),
      hole('Slag Chute', 4, 1227, [[0, 0, 4, 18], [-6, 110, 3, 20], [0, 220, 2.5, 22], [24, 330, 5, 17]], [13, 10, -15], [-3, 2], 4,
        'A long shelf of crust in the driving zone and slag on the left.', { crust: [{ at: [-4, 196], rx: 18, rz: 24 }, { at: [16, 292], rx: 10, rz: 12 }], basins: [{ at: [-42, 240], rx: 18, rz: 40, depth: 3 }], wind: [4, 100] }),
      hole('Furnace Mouth', 5, 1253, [[0, 0, 5, 20], [10, 140, 4, 22], [0, 280, 3, 22], [-30, 400, 3, 20], [-40, 520, 6, 16]], [13, 12], [2, 2], 5,
        'Walk into the furnace. Mind the floor.', { crust: [{ at: [6, 250], rx: 18, rz: 26 }, { at: [-30, 462], rx: 14, rz: 16 }], basins: [{ at: [34, 360], rx: 22, rz: 40, depth: 3 }], sand: [{ at: [-58, 520], rx: 5, rz: 8 }],
          props: [{ kind: 'monolith', at: [40, 200], size: [10, 50, 8] }, { kind: 'monolith', at: [-80, 480], size: [12, 64, 8] }] }),
    ],
  },
  {
    id: 'ashfall', planet: 'hearth', name: 'Ashfall Terrace', pin: { lat: 48, lon: 150 },
    twist: 'Thermal plumes', twistDetail: 'Heat columns rise through the crust on a slow count. Ride one up, and come down gently.',
    host: host('The Ashen Choir', 'Sings under the vents', 'pipes', '#231c1c', '#ff6a3c', [
      'A clean hot note.', 'Swallowed by the seam.', 'You rose with the heat.', 'In key.', 'A little smoky.', 'Stay. Sing with us.', 'The ash covers everyone.', 'Unison in the fire.']),
    holes: [
      hole('First Ash', 4, 1301, [[0, 0, 6, 20], [6, 120, 4, 22], [0, 240, 3, 22], [-14, 340, 5, 18]], [12, 12], [1, -2], 4,
        'The plume by the green lifts anything that passes through on the exhale.', { crust: [{ at: [2, 224], rx: 16, rz: 22 }], vents: [{ at: [-6, 290], r: 12, height: 40, lift: 14, period: 8, phase: 0 }], sand: [{ at: [8, 352], rx: 5, rz: 8 }] }),
      hole('Pumice Pond', 3, 1327, [[0, 0, 6, 16], [0, 60, 3, 16], [-4, 135, 4, 16]], [10, 12], [0, 2], 3,
        'A pond of fire and a soft crust shoulder. Short is not safe here.', { basins: [{ at: [0, 70], rx: 30, rz: 20, depth: 3, edge: 6 }], crust: [{ at: [-4, 110], rx: 12, rz: 7 }], wind: [4, -30] }),
      hole('Long Cooling', 5, 1353, [[0, 0, 5, 20], [-12, 140, 4, 22], [-6, 280, 3, 22], [20, 400, 3, 20], [24, 510, 6, 16]], [12, 13], [-2, 3], 5,
        'The terrace cools from the top down. The crust is thickest by the green.', { crust: [{ at: [-8, 252], rx: 18, rz: 28 }, { at: [22, 452], rx: 12, rz: 14, limit: 18 }], vents: [{ at: [10, 340], r: 12, height: 40, lift: 14, period: 9, phase: 2 }] }),
    ],
  },
  // Orchard: luminous canopy pads that throw the ball back up.
  {
    id: 'canopy', planet: 'orchard', name: 'Canopy Walk', pin: { lat: 12, lon: -70 },
    twist: 'Bounce caps', twistDetail: 'Glowing canopy pads hold the ball for an instant and throw it back up and on. Use them to cross what you cannot carry.',
    host: host('Grafter Oyel', 'Grows the pads by hand', 'petal', '#12302a', '#ffb070', [
      'It bloomed on contact.', 'Into the nectar. It will grow something.', 'You found the pad. The pad found you.', 'In season.', 'A late bloom.', 'Take a cutting home.', 'Rest in the shade a while.', 'Two flowers on one stem.']),
    holes: [
      hole('Seedbed', 4, 1401, [[0, 0, 4, 22], [0, 140, 3, 24], [12, 280, 3, 24], [24, 400, 5, 20]], [14, 11], [2, 2], 4,
        'One cap in the fairway. Hit it and the ball goes on again.', { caps: [{ at: [6, 200], r: 8, y: 3 }], basins: [{ at: [56, 260], rx: 22, rz: 46, depth: 3 }] }),
      hole('Over the Ravine', 3, 1427, [[0, 0, 5, 18], [0, 80, 2.5, 18], [2, 165, 5, 18]], [12, 11], [0, 1], 3,
        'A cap hangs over the nectar. Land on it and it lifts you across.', { basins: [{ at: [0, 85], rx: 50, rz: 26, depth: 3, edge: 7 }], caps: [{ at: [0, 85], r: 9, y: 4 }], wind: [3, 70] }),
      hole('Trellis Line', 5, 1453, [[0, 0, 4, 22], [14, 150, 3, 24], [0, 300, 2.6, 24], [-26, 450, 3, 22], [-30, 590, 5, 18]], [13, 13], [2, -2], 5,
        'Two caps along the trellis. Each one adds a little distance, if you are straight.', { caps: [{ at: [8, 240], r: 8, y: 3 }, { at: [-20, 420], r: 8, y: 3 }], basins: [{ at: [-56, 340], rx: 22, rz: 46, depth: 3 }] }),
    ],
  },
  {
    id: 'terraces', planet: 'orchard', name: 'Hanging Terraces', pin: { lat: -26, lon: 20 },
    twist: 'Stepped canopy', twistDetail: 'Terraces climb toward each green with pads along the steps. A cap off line throws you off line.',
    host: host('Mother Lattice', 'The orchard, speaking', 'halo', '#173a30', '#7ff0c8', [
      'The whole canopy felt that.', 'The roots will keep it.', 'Grown, not hit.', 'Seasonal.', 'Overripe.', 'Plant yourself here.', 'Fall, and feed the soil.', 'Two seeds, one fruit.']),
    holes: [
      hole('Step One', 3, 1501, [[0, 0, 6, 18], [0, 90, 4, 18], [4, 175, 7, 18]], [12, 12], [1, 2], 3,
        'A pad on the left will kick a pulled shot back toward the step.', { caps: [{ at: [-14, 120], r: 7, y: 3 }], sand: [{ at: [18, 176], rx: 5, rz: 8 }] }),
      hole('Pollen Drift', 4, 1527, [[0, 0, 4, 22], [-10, 140, 3, 24], [0, 280, 3, 24], [20, 400, 5, 20]], [14, 10, 10], [-2, 2], 4,
        'Pollen hangs in the air. The pad in the fairway shakes it loose.', { caps: [{ at: [-4, 230], r: 8, y: 3 }], basins: [{ at: [-50, 300], rx: 20, rz: 44, depth: 3 }], wind: [5, 60] }),
      hole('The Long Arbor', 5, 1553, [[0, 0, 4, 22], [0, 150, 3, 24], [24, 300, 3, 24], [40, 450, 3, 22], [30, 590, 6, 18]], [13, 12], [0, 2], 5,
        'Under the arbor and over two pads. The green sits on the highest step.', { caps: [{ at: [14, 260], r: 8, y: 3 }, { at: [40, 470], r: 8, y: 3 }], basins: [{ at: [-16, 380], rx: 24, rz: 46, depth: 3 }] }),
    ],
  },
  {
    id: 'bloomvault', planet: 'orchard', name: 'Bloom Vault', pin: { lat: 40, lon: 110 },
    twist: 'Night blooms', twistDetail: 'The vault opens at dusk. Caps guard the greens and the ravines, and every one of them is lit.',
    host: host('Keeper Ansa', 'Locks the vault each dawn', 'antenna', '#1d2b2c', '#ffd27a', [
      'Catalogued and kept.', 'Lost to the nectar.', 'A rare specimen.', 'Kept.', 'Bruised.', 'The vault is yours tonight.', 'Locked out till dusk.', 'Twin blooms.']),
    holes: [
      hole('Sporefall', 4, 1601, [[0, 0, 4, 22], [8, 140, 3, 24], [0, 280, 3, 24], [-16, 400, 5, 20]], [13, 12], [2, 1], 4,
        'A cap short of the green. Hit it and you are putting.', { caps: [{ at: [4, 330], r: 7, y: 3 }], basins: [{ at: [46, 220], rx: 20, rz: 44, depth: 3 }] }),
      hole('Petal Drop', 3, 1627, [[0, 0, 5, 18], [0, 90, 3, 18], [-4, 170, 5, 18]], [11, 12], [-1, 2], 3,
        'Over the nectar, with a pad on the left for the brave.', { basins: [{ at: [0, 110], rx: 40, rz: 22, depth: 3, edge: 6 }], caps: [{ at: [-14, 110], r: 7, y: 3 }], wind: [3, -40] }),
      hole('Root Cathedral', 5, 1653, [[0, 0, 4, 22], [-14, 150, 3, 24], [0, 300, 3, 24], [28, 450, 3, 22], [34, 590, 5, 18]], [13, 13], [2, 2], 5,
        'Roots for columns, caps for windows. It goes on longer than it looks.', { caps: [{ at: [-6, 250], r: 8, y: 3 }, { at: [24, 430], r: 8, y: 3 }], basins: [{ at: [66, 350], rx: 22, rz: 46, depth: 3 }] }),
    ],
  },
  // Tether: magnetic flux ribbons that pull the ball along their length.
  {
    id: 'drydock', planet: 'tether', name: 'Drydock Nine', pin: { lat: 18, lon: -100 },
    twist: 'Flux ribbons', twistDetail: 'Glowing corridors of field hang over the course. Fly through one and it drags the ball along its length, round corners if it bends that way.',
    host: host('Dockmaster Rhee', 'Runs the ninth berth', 'antenna', '#2a3038', '#5fe6ff', [
      'Locked on the beam.', 'Overboard. Into the coolant.', 'Faster than the tugs.', 'Berthed.', 'Drifted off station.', 'Take the berth. It is yours.', 'Dry dock, then. For you.', 'Matched velocity.']),
    holes: [
      hole('Berth', 4, 1701, [[0, 0, 5, 28], [0, 170, 4, 32], [16, 340, 3, 32], [30, 500, 5, 26]], [16, 12], [2, 2], 4,
        'The ribbon runs down the first half of the berth. Fly into it.', { ribbons: [{ from: [0, 60], to: [14, 300], y: 16, r: 9, accel: 6 }], sand: [{ at: [56, 500], rx: 7, rz: 11 }] }),
      hole('Gantry Gap', 3, 1727, [[0, 0, 8, 24], [0, 100, 4, 24], [4, 210, 7, 24]], [14, 13], [0, 1], 3,
        'A gap in the dock and a ribbon across it.', { basins: [{ at: [0, 110], rx: 60, rz: 34, depth: 8, edge: 8 }], ribbons: [{ from: [-20, 40], to: [2, 180], y: 18, r: 8, accel: 5 }] }),
      hole('Slingshot', 5, 1753, [[0, 0, 5, 28], [20, 180, 4, 32], [70, 340, 3, 32], [140, 470, 3, 30], [200, 580, 6, 24]], [15, 14], [2, -2], 5,
        'The ribbon bends right with the dock. Ride it round the corner.', { ribbons: [{ from: [30, 200], to: [150, 460], y: 16, r: 10, accel: 7 }], basins: [{ at: [40, 480], rx: 40, rz: 56, depth: 8 }] }),
    ],
  },
  {
    id: 'relay', planet: 'tether', name: 'Relay Spires', pin: { lat: -30, lon: -10 },
    twist: 'Relay chain', twistDetail: 'Spires pass the field between them in a chain. Each ribbon hands the ball to the next stretch of fairway.',
    host: host('Operator Vell', 'Keeps the relay in phase', 'halo', '#262c3a', '#a98bff', [
      'Signal clean.', 'Dropped packet.', 'Faster than light. Nearly.', 'Received.', 'Some noise on the line.', 'You are the relay now.', 'Lost signal.', 'In phase.']),
    holes: [
      hole('Carrier Wave', 3, 1801, [[0, 0, 6, 24], [0, 110, 4, 24], [-6, 220, 6, 24]], [14, 13], [1, 2], 3,
        'A gentle ribbon toward the green. Let it carry you.', { ribbons: [{ from: [10, 40], to: [-6, 190], y: 14, r: 8, accel: 4 }], sand: [{ at: [-30, 224], rx: 7, rz: 10 }] }),
      hole('Induction', 4, 1827, [[0, 0, 5, 28], [-10, 170, 4, 32], [-40, 330, 3, 30], [-80, 480, 5, 26]], [15, 12], [-2, 2], 4,
        'The ribbon leans left with the hole.', { ribbons: [{ from: [-5, 100], to: [-50, 360], y: 15, r: 9, accel: 6 }], basins: [{ at: [36, 350], rx: 34, rz: 48, depth: 8 }] }),
      hole('Long Haul', 5, 1853, [[0, 0, 5, 28], [0, 190, 4, 32], [-20, 370, 3, 32], [0, 550, 3, 30], [30, 720, 6, 24]], [15, 14], [0, 2], 5,
        'Two ribbons, end to end. Catch both and the green is close.', { ribbons: [{ from: [0, 80], to: [-18, 340], y: 16, r: 9, accel: 6 }, { from: [-10, 420], to: [24, 660], y: 16, r: 9, accel: 6 }] }),
    ],
  },
  {
    id: 'ringyard', planet: 'tether', name: 'The Ring Yard', pin: { lat: 50, lon: 80 },
    twist: 'Coil fields', twistDetail: 'Where the station rings are built. The ribbons are stronger here, and the gaps are deeper.',
    host: host('Foreman Ost', 'Builds rings that never close', 'crown', '#30353d', '#7fdcff', [
      'Torqued to spec.', 'Lost through the gap.', 'Ahead of schedule.', 'To spec.', 'Behind schedule.', 'Weld your name on ring nine.', 'Back to the yard.', 'Twin welds.']),
    holes: [
      hole('Spin Up', 4, 1901, [[0, 0, 5, 28], [10, 170, 4, 32], [0, 340, 3, 30], [-20, 490, 5, 26]], [15, 13], [-2, 1], 4,
        'A long ribbon down the middle. Fly high enough to catch it.', { ribbons: [{ from: [8, 120], to: [-4, 380], y: 15, r: 9, accel: 6 }], sand: [{ at: [6, 500], rx: 7, rz: 10 }] }),
      hole('Coil', 3, 1927, [[0, 0, 6, 24], [0, 100, 4, 24], [10, 210, 7, 24]], [13, 14], [1, 2], 3,
        'Coolant on the right and a short ribbon up the middle.', { basins: [{ at: [44, 120], rx: 36, rz: 40, depth: 8 }], ribbons: [{ from: [-10, 60], to: [10, 190], y: 16, r: 8, accel: 4 }] }),
      hole('Escape Velocity', 5, 1953, [[0, 0, 6, 28], [-20, 190, 4, 32], [-10, 370, 3, 32], [30, 540, 3, 30], [50, 700, 6, 24]], [15, 14], [2, 2], 5,
        'The longest ribbon in the yard. Fly into it at the start and hold on.', { ribbons: [{ from: [-15, 100], to: [-8, 380], y: 16, r: 9, accel: 7 }], basins: [{ at: [-56, 520], rx: 34, rz: 56, depth: 8 }] }),
    ],
  },
  // Lull: slow-time domes that make the ball float and drop softly.
  {
    id: 'sanctum', planet: 'lull', name: 'The Quiet Sanctum', pin: { lat: 20, lon: -30 },
    twist: 'Slow-time domes', twistDetail: 'Inside the pale domes the ball forgets how to fall. It floats, slows and lands soft enough to stop on a raised green.',
    host: host('Abbess Wren-of-Glass', 'Keeps the silence', 'halo', '#d8d4e4', '#b7a6ff', [
      'Silent and perfect.', 'The mist keeps it now.', 'You moved slower than time.', 'At peace.', 'A little loud.', 'Stay. Take a vow.', 'Go quietly.', 'Two silences.']),
    holes: [
      hole('Vigil', 4, 2001, [[0, 0, 5, 26], [0, 150, 4, 28], [10, 300, 3, 28], [16, 430, 6, 22]], [14, 12], [1, 2], 4,
        'A dome over the green. Approaches float in and stop.', { green: { rx: 14, rz: 12, lift: 2 } as never, domes: [{ at: [16, 425], r: 34 }], sand: [{ at: [-6, 430], rx: 6, rz: 9 }] }),
      hole('Held Breath', 3, 2027, [[0, 0, 6, 22], [0, 90, 3, 22], [2, 180, 8, 22]], [12, 12], [0, 1], 3,
        'Mist below, a raised green inside a dome above.', { green: { rx: 12, rz: 12, lift: 2.5 } as never, domes: [{ at: [2, 176], r: 36 }], basins: [{ at: [0, 95], rx: 44, rz: 28, depth: 6, edge: 8 }] }),
      hole('Pilgrim Road', 5, 2053, [[0, 0, 5, 26], [-16, 160, 4, 28], [-8, 320, 3, 28], [20, 480, 3, 26], [24, 630, 7, 22]], [13, 13], [2, -2], 5,
        'Two domes on the road: one to rest in, one at the end.', { green: { rx: 13, rz: 13, lift: 2 } as never, domes: [{ at: [-6, 320], r: 36, grav: 0.5 }, { at: [24, 625], r: 34 }] }),
    ],
  },
  {
    id: 'monoliths', planet: 'lull', name: 'Hanging Monoliths', pin: { lat: -22, lon: 60 },
    twist: 'Floating stones', twistDetail: 'Monoliths hang in the air and domes cup the greens. Everything here is in less of a hurry.',
    host: host('The Plinth', 'A stone that learned to listen', 'fin', '#c9c6d6', '#9ff0d0', [
      'Weightless.', 'Gone into the mist.', 'You floated past us.', 'Level.', 'Heavy-handed.', 'Rest here a thousand years.', 'Sink, then.', 'Two stones, one height.']),
    holes: [
      hole('Plinth', 3, 2101, [[0, 0, 6, 22], [0, 100, 4, 22], [-4, 195, 7, 22]], [12, 12], [1, 2], 3,
        'A dome over a raised plinth. Pitch in high.', { green: { rx: 12, rz: 12, lift: 2 } as never, domes: [{ at: [-4, 192], r: 32 }], sand: [{ at: [-26, 196], rx: 6, rz: 8 }] }),
      hole('Suspended', 4, 2127, [[0, 0, 5, 26], [8, 150, 4, 28], [0, 300, 3, 28], [-20, 430, 6, 22]], [13, 12], [-1, 2], 4,
        'Mist on the right, a domed green on the left.', { green: { rx: 13, rz: 12, lift: 2 } as never, domes: [{ at: [-20, 425], r: 34 }], basins: [{ at: [44, 310], rx: 28, rz: 42, depth: 6 }] }),
      hole('Long Stillness', 5, 2153, [[0, 0, 5, 26], [0, 160, 4, 28], [24, 320, 3, 28], [40, 480, 3, 26], [30, 630, 7, 22]], [13, 13], [0, 2], 5,
        'The longest walk in the sanctuary. Nothing here will hurry you.', { green: { rx: 13, rz: 13, lift: 2 } as never, domes: [{ at: [30, 625], r: 34 }, { at: [20, 300], r: 36, grav: 0.5 }] }),
    ],
  },
  {
    id: 'mistgarden', planet: 'lull', name: 'Mist Garden', pin: { lat: 45, lon: 160 },
    twist: 'Mist pools', twistDetail: 'Pools of mist sit low between the stones. The domes stand over the greens like lanterns.',
    host: host('Gardener Iwa', 'Rakes the mist into lines', 'petal', '#cfd0dc', '#c6b8ff', [
      'Raked smooth.', 'The mist accepts it.', 'Not a ripple.', 'Tidy.', 'A footprint in the gravel.', 'Take the rake.', 'Leave by the low gate.', 'Mirror images.']),
    holes: [
      hole('Low Bell', 4, 2201, [[0, 0, 5, 26], [-8, 150, 4, 28], [0, 300, 3, 28], [14, 430, 6, 22]], [14, 12], [2, 1], 4,
        'A mist pool left of the landing area and a dome over the green.', { green: { rx: 14, rz: 12, lift: 2 } as never, domes: [{ at: [14, 425], r: 32 }], basins: [{ at: [-44, 330], rx: 24, rz: 42, depth: 6 }] }),
      hole('Lantern Float', 3, 2227, [[0, 0, 6, 22], [0, 90, 3, 22], [4, 185, 8, 22]], [12, 12], [-1, 1], 3,
        'Over the mist to a lit green.', { green: { rx: 12, rz: 12, lift: 2.5 } as never, domes: [{ at: [4, 182], r: 34 }], basins: [{ at: [0, 100], rx: 44, rz: 30, depth: 6, edge: 8 }] }),
      hole('Slow Procession', 5, 2253, [[0, 0, 5, 26], [14, 160, 4, 28], [0, 320, 3, 28], [-24, 480, 3, 26], [-30, 630, 7, 22]], [13, 13], [2, 2], 5,
        'A long procession past the pools.', { green: { rx: 13, rz: 13, lift: 2 } as never, domes: [{ at: [-30, 625], r: 34 }], basins: [{ at: [44, 450], rx: 28, rz: 46, depth: 6 }] }),
    ],
  },
  // Aloft: calm near the ground, a jetstream above.
  {
    id: 'spireline', planet: 'aloft', name: 'Spireline', pin: { lat: 25, lon: -60 },
    twist: 'Altitude winds', twistDetail: 'Calm air near the ground, a jetstream above the marked line. Punch under it or launch into it.',
    host: host('Pilot Sora', 'Flies the spire mail', 'fin', '#c7d3e0', '#ffcf5c', [
      'Riding the jet.', 'Into the cloud sea.', 'Tailwind all the way.', 'On course.', 'Headwind, huh.', 'Take the wings.', 'Grounded. For now.', 'Formation flying.']),
    holes: [
      hole('Windward', 4, 2301, [[0, 0, 6, 22], [0, 150, 5, 26], [12, 300, 5, 26], [20, 420, 7, 22]], [14, 12], [1, 2], 4,
        'The jet blows toward the green today. Get the ball up into it.', { jet: { height: 20, speed: 12, dir: 0 }, wind: [3, 30] }),
      hole('Cloud Gap', 3, 2327, [[0, 0, 8, 20], [0, 90, 5, 20], [2, 175, 8, 20]], [12, 12], [0, 1], 3,
        'A crosswind aloft over the cloud gap. Stay low.', { basins: [{ at: [0, 90], rx: 44, rz: 26, depth: 3, edge: 7 }], jet: { height: 18, speed: 14, dir: 90 }, wind: [2, 0] }),
      hole('High Road', 5, 2353, [[0, 0, 6, 22], [16, 160, 5, 26], [0, 320, 5, 26], [-24, 470, 5, 24], [-28, 610, 8, 20]], [13, 13], [2, -2], 5,
        'The jet follows the road most of the way.', { jet: { height: 22, speed: 14, dir: -20 }, basins: [{ at: [46, 330], rx: 24, rz: 46, depth: 3 }] }),
    ],
  },
  {
    id: 'clouddeck', planet: 'aloft', name: 'The Cloud Deck', pin: { lat: -28, lon: 30 },
    twist: 'Crosswind shelves', twistDetail: 'Shelves of rock over the cloud sea, with the jet blowing across them. Low and straight wins here.',
    host: host('Captain Hale', 'Moors the cloud barges', 'visor', '#d4dbe6', '#5fb8ff', [
      'Smooth sailing.', 'Lost in the clouds.', 'Ahead of the weather.', 'Steady.', 'Choppy.', 'Take the helm.', 'Back to port.', 'Side by side.']),
    holes: [
      hole('Gust Front', 3, 2401, [[0, 0, 8, 20], [0, 95, 6, 20], [-4, 185, 8, 20]], [12, 12], [1, 2], 3,
        'The jet blows right to left above.', { jet: { height: 16, speed: 12, dir: -90 }, sand: [{ at: [-26, 186], rx: 5, rz: 8 }] }),
      hole('Crosswind Shelf', 4, 2427, [[0, 0, 6, 22], [-10, 150, 5, 26], [0, 300, 5, 26], [20, 420, 7, 22]], [14, 11], [-2, 2], 4,
        'A shelf with cloud on the left and the jet pushing right.', { jet: { height: 20, speed: 14, dir: 80 }, basins: [{ at: [-50, 300], rx: 22, rz: 44, depth: 3 }] }),
      hole('Jetstream', 5, 2453, [[0, 0, 6, 22], [0, 160, 5, 26], [24, 320, 5, 26], [40, 470, 5, 24], [30, 610, 8, 20]], [13, 12], [0, 2], 5,
        'The strongest jet on Aloft, almost straight downwind.', { jet: { height: 20, speed: 16, dir: 10 }, basins: [{ at: [-20, 390], rx: 24, rz: 46, depth: 3 }] }),
    ],
  },
  {
    id: 'zenith', planet: 'aloft', name: 'Zenith Archipelago', pin: { lat: 52, lon: 120 },
    twist: 'Headwinds aloft', twistDetail: 'The jet turns against you up here. Keep it under the line, or watch it come back.',
    host: host('The Kite', 'Has not landed in years', 'antenna', '#cfd9e4', '#ffd88a', [
      'Up and away.', 'The clouds caught it.', 'Higher than me.', 'Holding altitude.', 'Lost some lift.', 'Fly with me.', 'Come down slowly.', 'Same thermal.']),
    holes: [
      hole('Thermal', 4, 2501, [[0, 0, 6, 22], [8, 150, 5, 26], [0, 300, 5, 26], [-16, 420, 7, 22]], [13, 12], [2, 1], 4,
        'A headwind above. Punch it.', { jet: { height: 22, speed: 12, dir: 180 } }),
      hole('Kite String', 3, 2527, [[0, 0, 8, 20], [0, 90, 5, 20], [-4, 180, 8, 20]], [11, 12], [-1, 2], 3,
        'Over the cloud, into the wind aloft.', { basins: [{ at: [0, 95], rx: 40, rz: 24, depth: 3, edge: 6 }], jet: { height: 18, speed: 10, dir: 150 } }),
      hole('Top of the Sky', 5, 2553, [[0, 0, 6, 22], [-14, 160, 5, 26], [0, 320, 5, 26], [28, 470, 5, 24], [34, 610, 8, 20]], [13, 13], [2, 2], 5,
        'The last island, and a tailwind to get there.', { jet: { height: 22, speed: 15, dir: 0 }, basins: [{ at: [66, 360], rx: 22, rz: 46, depth: 3 }] }),
    ],
  },
];
