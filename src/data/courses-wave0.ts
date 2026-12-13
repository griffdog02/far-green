import type { CourseDef, HoleDef, HostDef, HeadShape } from '../sim/types';

/** A host in one line: eight remarks, one per kind of moment. */
export const host = (name: string, role: string, head: HeadShape, coat: string, accent: string, l: string[]): HostDef => ({
  name, role, head, coat, accent,
  lines: { pure: [l[0]], hazard: [l[1]], under: [l[2]], par: [l[3]], over: [l[4]], win: [l[5]], lose: [l[6]], tie: [l[7]] },
});
type Line = [number, number, number, number][];
export const hole = (name: string, par: number, seed: number, line: Line, g: [number, number, number?], pin: [number, number], rival: number, intro: string, more: Partial<HoleDef> = {}): HoleDef => {
  const { green, ...rest } = more;
  return { name, par, seed, line, pin, rival, intro, wind: [4, 30], ...rest, green: { rx: g[0], rz: g[1], rot: g[2] ?? 0, tilt: [0.008, 0.012], bumps: 0.35, wobble: 0.5, lift: green?.lift } };
};

/** The third course on each of the first two planets. */
export const WAVE0: CourseDef[] = [
  {
    id: 'annex', planet: 'vitrine', name: 'The Annex', pin: { lat: -30, lon: 150 },
    twist: 'Reliquary wells', twistDetail: 'The overflow rooms: mirrors, one pale well that refuses visitors and a dark one that collects them.',
    host: host('The Registrar', 'Catalogues what the gallery refused', 'frame', '#24222a', '#bfe9ff', [
      'Accessioned. Immediately.', 'Deaccessioned. Into the glass.', 'That predates the catalogue.', 'Logged.', 'A minor work.', 'You will need a new wing.', 'Return it to storage.', 'Two copies. I must file both.']),
    holes: [
      hole('Cloakroom', 4, 2601, [[0, 0, 6, 32], [0, 200, 4, 38], [-20, 420, 3, 42], [-30, 620, 6, 30]], [20, 13], [2, 3], 4,
        'Leave your coat. The mirror halfway will not hold it for you.', { mirrors: [{ at: [-10, 330], hw: 22, hl: 40, h: 2.4 }], sand: [{ at: [-56, 610], rx: 9, rz: 14, depth: 1.8 }], wind: [5, 60],
          props: [{ kind: 'frame', at: [0, 110], size: [90, 64, 3] }, { kind: 'bench', at: [-9, 8], rot: 70 }] }),
      hole('Reliquary', 3, 2627, [[0, 0, 10, 24], [0, 100, 4, 24], [-4, 240, 7, 26]], [13, 12], [1, 2], 3,
        'The pale sphere on the right keeps the relics safe by pushing everything away. Including you.', { green: { rx: 13, rz: 12, lift: 1 } as HoleDef['green'],
          wells: [{ at: [44, 160], y: 30, r: 6, reach: 80, strength: -8 }], basins: [{ at: [0, 130], rx: 90, rz: 50, depth: 8, edge: 9 }], wind: [6, -70],
          props: [{ kind: 'monolith', at: [-60, 250], size: [14, 60, 3] }] }),
      hole('Long Vitrine', 5, 2653, [[0, 0, 8, 32], [30, 240, 4, 38], [20, 480, 3, 40], [-40, 700, 3, 36], [-60, 900, 8, 28]], [14, 20, -10], [2, -4], 5,
        'The longest case in the building. Something dark hangs over the left, and it is hungry.', {
          wells: [{ at: [-110, 560], y: 40, r: 7, reach: 120, strength: 8 }], mirrors: [{ at: [24, 560], hw: 20, hl: 50, h: 2.2, rot: 10 }],
          sand: [{ at: [-90, 890], rx: 9, rz: 15, depth: 1.8 }], wind: [7, 20], props: [{ kind: 'door', at: [-100, 880], rot: 40 }, { kind: 'frame', at: [28, 260], size: [96, 70, 3] }] }),
    ],
  },
  {
    id: 'floodgate', planet: 'undertow', name: 'Floodgate', pin: { lat: 34, lon: -120 },
    twist: 'Tide and breath', twistDetail: 'The old pumping station still breathes, and the water still climbs. Both at once.',
    host: host('Keeper Mott', 'Last engineer at the pumping station', 'lantern', '#2a2f33', '#7df0d8', [
      'Clean as a fresh valve.', 'Down the sluice. It always finds the sluice.', 'You beat the pumps.', 'Holding pressure.', 'Leaking a little.', 'Take the keys. I am tired.', 'The station keeps you now.', 'Equal pressure both sides.']),
    holes: [
      hole('Sluice', 4, 2701, [[0, 0, 4, 16], [0, 90, 2, 18], [10, 190, 2, 19], [20, 290, 4, 15]], [12, 8], [2, 1], 4,
        'The channel on the left fills a little more with every stroke.', { green: { rx: 12, rz: 8, lift: 0.5 } as HoleDef['green'], basins: [{ at: [-40, 170], rx: 20, rz: 50, depth: 3 }], tide: 0.15, wind: [4, 50],
          props: [{ kind: 'lamp', at: [-20, 60], rot: 90 }, { kind: 'lamp', at: [22, 60], rot: -90 }, { kind: 'house', at: [46, 160], rot: 90, y: 1.5 }] }),
      hole('Weir', 3, 2727, [[0, 0, 5, 14], [0, 50, 2, 13], [-2, 125, 4.2, 14]], [9, 8.5], [0, 1], 3,
        'The weir breathes. Time the carry over the water with the exhale.', { green: { rx: 9, rz: 8.5, lift: 0.5 } as HoleDef['green'],
          basins: [{ at: [0, 62], rx: 60, rz: 24, depth: 3.2, edge: 6 }], vents: [{ at: [0, 62], r: 14, height: 55, lift: 20, period: 9, phase: 0 }], wind: [3, -90],
          props: [{ kind: 'lung', at: [28, 62], size: [7, 12, 7], y: 0.5 }] }),
      hole('Overflow', 5, 2753, [[0, 0, 5, 16], [-10, 100, 2.4, 19], [0, 200, 2.2, 20], [30, 300, 2.6, 18], [34, 420, 5, 15]], [12, 10], [-2, 2], 5,
        'Everything that floods the town comes through here first.', { green: { rx: 12, rz: 10, lift: 0.7 } as HoleDef['green'],
          basins: [{ at: [56, 190], rx: 26, rz: 50, depth: 3 }], vents: [{ at: [6, 250], r: 15, height: 60, lift: 22, period: 9, phase: 3 }], tide: 0.14, wind: [5, 30],
          props: [{ kind: 'lung', at: [-20, 250], size: [8, 14, 8] }, { kind: 'booth', at: [-8, 5], rot: 60 }] }),
    ],
  },
];
