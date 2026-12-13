import type { HoleDef } from '../sim/types';

/**
 * The tutorial hole. Always this one: a gentle Vitrine par 3 with a fairway, a bunker either side of the green and a
 * light breeze. It belongs to no course and is never picked for the daily, so it can never change from day to day.
 */
export const TUTORIAL_HOLE: HoleDef = {
  name: 'First Light', par: 3, seed: 7001,
  line: [[0, 0, 6, 30], [0, 90, 4, 30], [3, 180, 4, 32], [4, 250, 5, 32]],
  green: { rx: 18, rz: 12, tilt: [0.008, 0.012], bumps: 0.35, wobble: 0.5 },
  pin: [3, 2],
  sand: [{ at: [-27, 236], rx: 8, rz: 13, depth: 1.7 }, { at: [32, 246], rx: 8, rz: 12, depth: 1.6 }, { at: [-26, 150], rx: 7, rz: 12, depth: 1.5 }],
  props: [{ kind: 'frame', at: [6, 95], size: [70, 52, 3] }, { kind: 'bench', at: [-9, 8], rot: 70 }],
  wind: [3, 40], rival: 3,
  intro: 'One hole, the same every time.',
};

export const TUTORIAL_COURSE = 'gallery';

/** What the player has to do for a step to tick itself off. Steps with no goal wait for Next. */
export type TutGoal = 'aim' | 'club' | 'survey' | 'pad' | 'glimpse' | 'address' | 'strike' | 'flight';

export interface TutContext { touch: boolean; swing: 'mouse' | 'timing'; assist: 'full' | 'partial' | 'minimal' }

export interface TutStep {
  id: string;
  title: string;
  /** Plain text for this device and these settings. */
  text: (c: TutContext) => string;
  goal?: TutGoal;
  /** The mechanic settings drawer is shown under the text. */
  settings?: boolean;
  /** Hide Next: only doing the thing moves on. */
  gated?: boolean;
}

export const TUTORIAL_STEPS: TutStep[] = [
  {
    id: 'welcome', title: 'Welcome to Far Green',
    text: () => 'One hole, the same every time. Nothing here is scored, you can take shots back, and you can restart the hole whenever you like.',
  },
  {
    id: 'aim', title: 'Aim', goal: 'aim',
    text: (c) => c.touch
      ? 'Drag on the screen. Sideways turns your aim, up and down moves the target nearer or further.'
      : 'Drag on the screen: sideways turns your aim, up and down moves the target. Or use the arrow keys and Z X. Hold Shift for fine steps.',
  },
  {
    id: 'club', title: 'Club and shot type', goal: 'club',
    text: (c) => c.touch
      ? 'The caddie picked a club. Tap − or + to change it, or tap a shot type above it. Each shows its carry range.'
      : 'The caddie picked a club. Change it with Q and E or the wheel, or pick a shot type with Tab or 1–8. Each shows its carry range.',
  },
  {
    id: 'survey', title: 'Survey', goal: 'survey',
    text: (c) => c.touch
      ? 'Tap Survey to look down on the landing area. Drag to place the target anywhere, and the camera follows it. Pinch to zoom. Tap Survey again for the pin.'
      : 'Press V or click Survey to look down on the landing area. Drag to place the target anywhere, and the camera follows it. The wheel zooms. Press V again for the pin.',
  },
  {
    id: 'pad', title: 'Spin and shape', goal: 'pad',
    text: (c) => `Drag the dot on the strike pad. Up is topspin, down is backspin, left bends the ball one way and right the other. ${c.touch ? 'Double-tap' : 'Double-click, or press R,'} to centre it.`,
  },
  {
    id: 'glimpse', title: 'Glimpse', goal: 'glimpse',
    text: (c) => c.assist === 'full'
      ? 'Glimpse shows where a perfect strike would come to rest, one per hole. Your preview is set to Full, so every shot already shows it. Change that in the next step.'
      : `${c.touch ? 'Tap' : 'Press G or click'} Glimpse to see where a perfect strike with this setup would come to rest. You get one per hole, and it never touches a score here.`,
  },
  {
    id: 'settings', title: 'Mechanic settings', settings: true,
    text: () => 'These are the real game settings. Change them here and they save. You can change them any time from Settings.',
  },
  {
    id: 'address', title: 'Address the ball', goal: 'address', gated: true,
    text: (c) => `${c.touch ? 'Tap Address ball' : 'Press Space or click Address ball'} to step up to the ball. ${c.touch ? 'Back' : 'Esc'} steps away again.`,
  },
  {
    id: 'swing', title: 'Swing', goal: 'strike', gated: true,
    text: (c) => c.swing === 'timing'
      ? `${c.touch ? 'Touch and hold' : 'Hold Space or the left button'} to charge power, release to set it, then press again as the ring closes on the ball.`
      : `${c.touch ? 'Touch and hold anywhere' : 'Hold the left button'}, pull down for the backswing (further is more power), then push up through the line, quick and straight. Let go early to back off.`,
  },
  {
    id: 'flight', title: 'Watch it fly', goal: 'flight',
    text: (c) => `${c.touch ? 'Hold the screen still' : 'Hold Space, or hold the mouse still,'} to fast-forward about 3×. Let go to slow down. Drag to look around the ball.`,
  },
  {
    id: 'play', title: 'Hole out',
    text: (c) => `Keep going until it drops. ${c.touch ? 'Mulligan' : 'Mulligan (M)'} takes a shot back, Restart hole starts again, and the pause button lets you replay this tutorial or leave.`,
  },
];

export const tutIndex = (id: string) => TUTORIAL_STEPS.findIndex((s) => s.id === id);
