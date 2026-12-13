/** Hole data is authored as [right, forward] metres from the tee. World space is x = right, z = -forward. */
export type Pt = [right: number, forward: number];

export type SurfaceId = 'tee' | 'fairway' | 'rough' | 'wild' | 'green' | 'sand' | 'mirror' | 'liquid';

export interface SurfaceProps {
  label: string;
  /** Bounce restitution at low speed. */
  e: number;
  /** Friction while the ball is slipping or landing. Higher means spin bites harder. */
  mu: number;
  /** Rolling resistance. */
  roll: number;
  /** Share of the ball's speed along the ground taken away on each landing. Soft ground holds the ball. */
  grip: number;
  /** Multipliers applied to a full swing played from this lie. */
  speed: number;
  spin: number;
  err: number;
}

export interface PlanetDef {
  id: string;
  name: string;
  tagline: string;
  blurb: string;
  /** A short line of what makes the planet play differently, shown as a badge. */
  quirk: string;
  gravity: number;
  /** Air density relative to Earth. */
  density: number;
  /** How far a stock driver carries here, in metres. The rest of the bag is spaced from this. */
  driverCarry: number;
  /** Size multiplier for corridors, blends and cameras. */
  scale: number;
  liquidName: string;
  liquidLevel: number;
  surfaces: Record<SurfaceId, SurfaceProps>;
  terrain: { kind: 'dunes' | 'fen'; wildAmp: number; wildFreq: number; gentleAmp: number; gentleFreq: number };
}

export interface Ellipse { at: Pt; rx: number; rz: number; rot?: number }
export interface SandDef extends Ellipse { depth?: number }
export interface BasinDef extends Ellipse { depth: number; edge?: number }
export interface MirrorDef { at: Pt; hw: number; hl: number; rot?: number; h: number; tilt?: Pt }

/** strength > 0 pulls the ball in, strength < 0 pushes it away. */
export interface WellDef { at: Pt; y: number; r: number; reach: number; strength: number }
/** A column of air that breathes: up for the first half of its period, down for the second. */
export interface VentDef { at: Pt; r: number; height: number; lift: number; period: number; phase: number }

export type PropKind =
  | 'monolith' | 'frame' | 'stairs' | 'lamp' | 'door' | 'house' | 'booth' | 'lung' | 'stalk' | 'bench' | 'tripod';
/** rot is degrees clockwise seen from above. size is [width, height, depth]. */
export interface PropDef { kind: PropKind; at: Pt; rot?: number; size?: [number, number, number]; y?: number }

/** A boss core: a sphere hanging over the hole, circling its station on the hole clock. */
export interface CoreDef { at: Pt; y: number; r: number; orbit: number; period: number; phase: number }
/** How the hole is set while a given number of cores are broken. Terrain never changes between phases. */
export interface PhaseDef { wells?: WellDef[]; vents?: VentDef[]; /** Lowers the liquid by this much. */ drain?: number; line: string }
export interface BossRig {
  /** Gun hits that break one core. A golf ball breaks it outright. */
  hp: number;
  cores: CoreDef[];
  /** Radius of the dome sealing the green until every core is broken. */
  shield: number;
  /** One per number of cores broken, from none to all. */
  phases: PhaseDef[];
}

export interface HoleDef {
  name: string;
  par: number;
  seed: number;
  /** [right, forward, elevation, fairway half-width] */
  line: [number, number, number, number][];
  green: {
    rx: number; rz: number; rot?: number; tilt: Pt; bumps: number; lift?: number;
    /** Extra ellipses blended into the main one, offset [right, forward] from its centre: kidneys, peanuts, tiers. */
    lobes?: { at: Pt; rx: number; rz: number; rot?: number }[];
    /** How ragged the outline is. Default 1. */
    wobble?: number;
  };
  /** Pin offset from the green centre. */
  pin: Pt;
  sand?: SandDef[];
  basins?: BasinDef[];
  mirrors?: MirrorDef[];
  wells?: WellDef[];
  vents?: VentDef[];
  props?: PropDef[];
  /** Speed in m/s and the direction the wind blows towards, degrees clockwise from straight ahead at the tee. */
  wind: [number, number];
  /** Liquid rises this much with every stroke played. */
  tide?: number;
  /** The host's score on this hole. */
  rival: number;
  /** Key into LOOKS, when the hole does not use its course's look. */
  look?: string;
  boss?: BossRig;
  intro: string;
}

export interface CourseDef {
  id: string;
  planet: string;
  name: string;
  twist: string;
  twistDetail: string;
  host: HostDef;
  holes: HoleDef[];
}

export interface BossDef {
  id: string;
  planet: string;
  name: string;
  title: string;
  blurb: string;
  /** What one core is called, singular and plural. */
  core: [string, string];
  coreCol: string;
  hole: HoleDef;
  lines: { crack: string[]; broken: string[]; open: string; hit: string[]; win: string; lose: string };
}

export type HeadShape = 'visor' | 'slit' | 'orb' | 'mono' | 'frame' | 'lantern' | 'pipes' | 'plumb';
export type LineKind = 'pure' | 'hazard' | 'under' | 'par' | 'over' | 'win' | 'lose' | 'tie';

export interface HostDef {
  name: string;
  role: string;
  head: HeadShape;
  coat: string;
  accent: string;
  lines: Record<LineKind, string[]>;
}

export interface GolferDef {
  id: string;
  name: string;
  role: string;
  bio: string;
  trait: string;
  traitDetail: string;
  /** 1 to 10, shown in the menu and used by the shot model. */
  stats: { power: number; control: number; spin: number; touch: number };
  head: HeadShape;
  suit: string;
  accent: string;
}
