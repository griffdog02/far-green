/**
 * The flights between holes. Each course host races you to the next tee, and each planet has a small story that runs
 * through its legs. Leg n is flown before hole n + 2. The last leg leads to the planet's boss.
 */
export interface Leg { before: string; win: string; lose: string }
export interface RunDef {
  /** What the player's gun is called here, and what gets in the way. */
  weapon: string;
  obstacle: string;
  legs: Leg[];
}

export const RUNS: Record<string, RunDef> = {
  gallery: {
    weapon: 'Tuning pulse', obstacle: 'drifting panes',
    legs: [
      {
        before: 'A piece left the east wing overnight. The frame is still warm. Race me to the next tee, and whoever arrives first decides whether it was ever hung.',
        win: 'Then it was never here. I will amend the catalogue. Nobody reads the old one.',
        lose: 'It was here. I watched it go. You will have to take my word, which is now the only record.',
      },
      {
        before: 'The panes are drifting again. They follow whoever moves fastest. Break anything in your way. I will sweep it into the inventory as a new acquisition.',
        win: 'You outran the collection. It will remember that, the way glass remembers anything.',
        lose: 'The glass prefers me. It always has. I think it knows I am the one who dusts it.',
      },
      {
        before: 'Above the last room there is something that was never acquired. It has been appraising the collection longer than I have. Race me to it. Whoever arrives first is the one it looks at.',
        win: 'It is looking at you now. Do not look back for too long.',
        lose: 'It saw me first. It always does. Go on. It will get to you.',
      },
    ],
  },
  plumbline: {
    weapon: 'Tuning pulse', obstacle: 'drifting panes',
    legs: [
      {
        before: 'My datum stakes were moved in the night. Someone else is surveying this planet. Fly my line, beat me to the tee, and we will see whose numbers it keeps.',
        win: 'Your numbers, then. I will check them twice, and then once more when you are not looking.',
        lose: 'Mine still. Whoever moved the stakes will have to move me as well.',
      },
      {
        before: 'The second body is closer than it was yesterday. Through the markers, quickly, before it notices we are measuring it.',
        win: 'It noticed you. Good. Now I know it can.',
        lose: 'It watched me pass and did nothing. That is worse, somehow.',
      },
      {
        before: 'There is a mass over the far green that bends every instrument I own. Fly my line to it. I want one honest reading before it breaks something else.',
        win: 'You arrived first and the needles held. Strange. Hold your nerve down there.',
        lose: 'It pulled me in ahead of you. I could not have stopped if I tried.',
      },
    ],
  },
  lowtide: {
    weapon: 'Flare', obstacle: 'drifters',
    legs: [
      {
        before: 'Something is putting out my streetlights, one a night. The drifters gather where it has been. Burn through them. The flare will not hurt anything still alive.',
        win: 'Three lamps still lit. Tomorrow we look under the water.',
        lose: 'One more street gone dark. Keep up next time. I cannot hold all of them.',
      },
      {
        before: 'The tide brought a front door up the hill last night, still on its hinges. Fly the old road with me before it closes again.',
        win: 'You got there first. Did you see who was standing in the doorway? Do not tell me.',
        lose: 'It closed before you arrived. It does that for strangers. Stay longer and it will open for you.',
      },
      {
        before: 'Every light it put out is under that last green. I can hear it humming through the floorboards. Fly with me. Fast, before the water rises over the road.',
        win: 'First there. Bring them back up. I will keep a lamp lit to guide them.',
        lose: 'It heard my engine before yours. It knows me. It will want to meet you.',
      },
    ],
  },
  breathing: {
    weapon: 'Flare', obstacle: 'drifters',
    legs: [
      {
        before: 'The vents are breathing out of time. Something underneath is learning the rhythm. Race me down the exhale before it gets it right.',
        win: 'You flew on the beat. Whatever is down there lost count.',
        lose: 'I was on the beat and you were not. It heard you. Do not worry. Probably.',
      },
      {
        before: 'It has learned to hold its breath. So will we. Fly low through the reeds. It listens for engines.',
        win: 'Quiet and quick. It is still holding. So, I notice, am I.',
        lose: 'It breathed out as you passed. I felt it in my teeth. Play gently from here.',
      },
      {
        before: 'The thing that learned our rhythm is singing on its own now, under the last green. Race me to it, and keep your engine quiet.',
        win: 'You beat the breath. It noticed. Now take back what it swallowed.',
        lose: 'It breathed in as I passed and I went with it. Mind the vents. They are its now.',
      },
    ],
  },
};
