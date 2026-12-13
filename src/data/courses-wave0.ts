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
      hole('Cloakroom', 4, 2601, [[0, 0, 6, 32], [0, 250, 4, 38], [90, 400, 3, 40], [240, 470, 6, 30]], [20, 13, 70], [2, 3], 4,
        'Leave your coat and turn right. The glass fills the corner, and the mirror on the bend will not hold you.', { mirrors: [{ at: [40, 330], hw: 20, hl: 40, h: 2.4, rot: 30 }], basins: [{ at: [135, 285], rx: 60, rz: 60, depth: 9 }], sand: [{ at: [230, 500], rx: 9, rz: 14, depth: 1.8 }], wind: [5, 60],
          props: [{ kind: 'frame', at: [0, 110], size: [90, 64, 3] }, { kind: 'bench', at: [-9, 8], rot: 70 }, { kind: 'monolith', at: [140, 285], size: [14, 70, 3] }] }),
      hole('Reliquary', 3, 2627, [[0, 0, 10, 24], [0, 120, 4, 22], [-4, 250, 8, 26]], [13, 12], [1, 2], 3,
        'The relic sits on a podium in the middle of the glass. The pale sphere on the right pushes everything away. Including you.', { green: { rx: 13, rz: 12, lift: 1.5 } as HoleDef['green'],
          wells: [{ at: [60, 170], y: 30, r: 6, reach: 80, strength: -8 }], basins: [{ at: [-4, 238], rx: 72, rz: 68, depth: 8, edge: 9 }], wind: [6, -70],
          props: [{ kind: 'monolith', at: [-90, 250], size: [14, 60, 3] }] }),
      hole('Long Vitrine', 5, 2653, [[0, 0, 14, 32], [50, 240, 10, 38], [10, 480, 6, 40], [-90, 680, 3, 36], [-110, 900, 8, 28]], [14, 20, -10], [2, -4], 5,
        'The longest case in the building winds down three terraces. Something dark hangs over the left, and it is hungry.', {
          wells: [{ at: [-150, 560], y: 40, r: 7, reach: 120, strength: 8 }], mirrors: [{ at: [24, 400], hw: 20, hl: 50, h: 6.5, rot: 10 }], basins: [{ at: [100, 560], rx: 50, rz: 70, depth: 9 }, { at: [-20, 820], rx: 40, rz: 50, depth: 9 }],
          sand: [{ at: [-140, 890], rx: 9, rz: 15, depth: 1.8 }], wind: [7, 20], props: [{ kind: 'door', at: [-160, 880], rot: 40 }, { kind: 'frame', at: [48, 260], size: [96, 70, 3] }] }),
    ],
  },
  {
    id: 'floodgate', planet: 'undertow', name: 'Floodgate', pin: { lat: 34, lon: -120 },
    twist: 'Tide and breath', twistDetail: 'The old pumping station still breathes, and the water still climbs. Both at once.',
    host: host('Keeper Mott', 'Last engineer at the pumping station', 'lantern', '#2a2f33', '#7df0d8', [
      'Clean as a fresh valve.', 'Down the sluice. It always finds the sluice.', 'You beat the pumps.', 'Holding pressure.', 'Leaking a little.', 'Take the keys. I am tired.', 'The station keeps you now.', 'Equal pressure both sides.']),
    holes: [
      hole('Sluice', 4, 2701, [[0, 0, 4, 16], [0, 120, 2, 18], [-40, 190, 2, 18], [-110, 215, 4, 15]], [12, 8, -70], [2, 1], 4,
        'A hard left round the sluice. The channel in the corner fills a little more with every stroke.', { green: { rx: 12, rz: 8, lift: 0.5 } as HoleDef['green'], basins: [{ at: [-48, 112], rx: 22, rz: 30, depth: 3 }], tide: 0.15, wind: [4, 50],
          props: [{ kind: 'lamp', at: [-20, 60], rot: 90 }, { kind: 'lamp', at: [22, 60], rot: -90 }, { kind: 'house', at: [30, 190], rot: 90, y: 1.5 }] }),
      hole('Weir', 3, 2727, [[0, 0, 5, 14], [0, 50, 2, 12], [-2, 125, 4.2, 14]], [9, 8.5], [0, 1], 3,
        'The green is an island behind the weir. Time the carry with the exhale.', { green: { rx: 9, rz: 8.5, lift: 0.5 } as HoleDef['green'],
          basins: [{ at: [-2, 115], rx: 32, rz: 34, depth: 3.2, edge: 6 }], vents: [{ at: [0, 80], r: 14, height: 55, lift: 20, period: 9, phase: 0 }], wind: [3, -90],
          props: [{ kind: 'lung', at: [28, 80], size: [7, 12, 7], y: 0.5 }] }),
      hole('Overflow', 5, 2753, [[0, 0, 5, 16], [-30, 100, 2.4, 19], [-10, 200, 2.2, 20], [40, 290, 2.6, 18], [50, 410, 5, 15]], [12, 10], [-2, 2], 5,
        'Everything that floods the town comes through here first, winding left and right through the overflow.', { green: { rx: 12, rz: 10, lift: 0.7 } as HoleDef['green'],
          basins: [{ at: [30, 165], rx: 22, rz: 40, depth: 3 }, { at: [5, 330], rx: 20, rz: 30, depth: 3 }], vents: [{ at: [-30, 250], r: 15, height: 60, lift: 22, period: 9, phase: 3 }], tide: 0.14, wind: [5, 30],
          props: [{ kind: 'lung', at: [-55, 250], size: [8, 14, 8] }, { kind: 'booth', at: [-8, 5], rot: 60 }] }),
    ],
  },
];
