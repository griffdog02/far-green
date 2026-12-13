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
  {
    id: 'cinder', name: 'Cinder Vale', role: 'Seam walker, Hearth',
    bio: 'Grew up mapping where the crust was thin. Walks on embers the way other people walk on carpet.',
    trait: 'Tempered', traitDetail: 'Brittle crust takes 50% harder landings, and splash shots keep all their spin.',
    stats: { power: 7, control: 5, spin: 5, touch: 5 },
    head: 'crown', suit: '#2a1d1b', accent: '#ff8a3c',
  },
  {
    id: 'tamsin', name: 'Tamsin Reed', role: 'Canopy grafter, Orchard',
    bio: 'Grafts the bounce pads onto the terraces by hand. Knows exactly how hard each one throws.',
    trait: 'Springback', traitDetail: 'Bounce caps throw 12% harder, and chips and pitches miss 25% less.',
    stats: { power: 5, control: 5, spin: 5, touch: 8 },
    head: 'petal', suit: '#1f4a3c', accent: '#ffb070',
  },
  {
    id: 'kestrel', name: 'Kestrel Vance', role: 'Relay rigger, Tether',
    bio: 'Strung the flux ribbons between the spires, one tether at a time, without a line.',
    trait: 'Lodestone', traitDetail: 'Flux ribbons pull 30% harder, and the driver and 3 wood carry 3% further.',
    stats: { power: 8, control: 5, spin: 4, touch: 5 },
    head: 'antenna', suit: '#39414c', accent: '#5fe6ff',
  },
  {
    id: 'sumi', name: 'Sumi Hale', role: 'Monolith keeper, Lull',
    bio: 'Swept the sanctuary for twenty years. Has never once been in a hurry.',
    trait: 'Stillness', traitDetail: 'Wind moves the ball 30% less.',
    stats: { power: 4, control: 8, spin: 5, touch: 6 },
    head: 'halo', suit: '#cfcbe0', accent: '#b7a6ff',
  },
  {
    id: 'pell', name: 'Pell Aris', role: 'Spire courier, Aloft',
    bio: 'Carries mail between the cloud islands on a kite. Reads the jet like a timetable.',
    trait: 'Jet rider', traitDetail: 'Altitude winds help 30% more and hurt 30% less.',
    stats: { power: 6, control: 6, spin: 6, touch: 4 },
    head: 'fin', suit: '#c3d0de', accent: '#ffcf5c',
  },
];
export const golfer = (id: string) => GOLFERS.find((g) => g.id === id) ?? GOLFERS[0];
