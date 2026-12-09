import type { GolferDef } from '../sim/types';

export const GOLFERS: GolferDef[] = [
  {
    id: 'wren', name: 'Wren Okafor', role: 'Night courier',
    bio: 'Eleven years alone on the long freight lanes. Learned to swing in a cargo hold, to the rhythm of the engine.',
    trait: 'Metronome', traitDetail: 'Tempo mistakes cost half as much.',
    stats: { power: 5, control: 7, spin: 5, touch: 6 },
    head: 'visor', suit: '#8d9794', accent: '#e8b45a',
  },
  {
    id: 'rook', name: 'Halden Rook', role: 'Demolition diver',
    bio: 'Took down stations for a living. Has never once looked for the clean lie.',
    trait: 'Blunt force', traitDetail: 'No distance lost from rough or open ground.',
    stats: { power: 9, control: 4, spin: 4, touch: 4 },
    head: 'slit', suit: '#6b3f33', accent: '#f06a3c',
  },
  {
    id: 'sable', name: 'Sable Ito', role: 'Orbit forger',
    bio: 'Drew false trajectories for ships that did not want to be followed. Still prefers the long way round.',
    trait: 'Bent light', traitDetail: 'Spin and shot shape reach 35% further.',
    stats: { power: 4, control: 5, spin: 9, touch: 5 },
    head: 'orb', suit: '#2c2f45', accent: '#a98bff',
  },
  {
    id: 'null', name: 'Null', role: 'Occupant unknown',
    bio: 'The suit was found walking. It signs the scorecard with a small, neat circle.',
    trait: 'Dead centre', traitDetail: 'The cup accepts putts hit 40% harder.',
    stats: { power: 4, control: 6, spin: 4, touch: 9 },
    head: 'mono', suit: '#d6d4cc', accent: '#7fd6c2',
  },
];
export const golfer = (id: string) => GOLFERS.find((g) => g.id === id) ?? GOLFERS[0];
