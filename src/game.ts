import * as THREE from 'three';
import { Audio } from './audio/audio';
import { bossFor, course, COURSES } from './data/courses';
import { golfer } from './data/golfers';
import { planet } from './data/planets';
import { World } from './render/world';
import { LOOKS } from './render/atmo';
import { flatCarry, FULL_SIM, simulate, type SimEvent } from './sim/ball';
import { clamp, DEG, lerp, smooth } from './sim/math';
import { GIMME, Round, scoreName, toPar, type StrokeOutcome } from './sim/round';
import {
  availableTypes, buildLaunch, caddie, club, CLUBS, errorScale, powerFor, PUTT_RANGES, puttRangeFor, shotType, stockCarry,
  type ClubId, type ShotInput, type ShotTypeId,
} from './sim/shots';
import type { LineKind } from './sim/types';
import { dist, distAuto, persist, save } from './store';
import { Swing, type Strike } from './swing';
import { UI } from './ui/ui';
import { dailyChallenge, dateKey, replayDaily } from './sim/daily';
import { touch } from './device';
import { leaderboard } from './net/leaderboard';
import { TUTORIAL_COURSE, TUTORIAL_HOLE, TUTORIAL_STEPS, tutIndex, type TutGoal } from './data/tutorial';
import { holeLength } from './ui/scorecard';

type State = 'menu' | 'loading' | 'intro' | 'aim' | 'swing' | 'flight' | 'settle' | 'done';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const ease = (dt: number, k: number) => 1 - Math.exp(-dt * k);
/** A keyboard hint. Touch screens have no keyboard, so they get none. */
const key = (k: string, t: string) => (touch ? '' : `<span><kbd>${k}</kbd>${t}</span>`);
/** A hint for touch screens only. */
const tap = (t: string) => (touch ? `<span>${t}</span>` : '');
const UP = new THREE.Vector3(0, 1, 0);
/** The softest swing that still counts as each shot type. Sets the short end of a club's range. */
const MIN_POWER: Record<ShotTypeId, number> = { full: 0.45, punch: 0.45, pitch: 0.25, spinner: 0.35, chip: 0.15, flop: 0.3, splash: 0.25, putt: 0.04 };

/** Connects input, rules, view, sound and interface. The rules live in sim/round.ts. */
export class Game {
  readonly world: World;
  readonly swing = new Swing();
  readonly audio = new Audio();
  readonly ui: UI;
  state: State = 'menu';
  round: Round | null = null;
  /** Seconds since the hole began. Vents breathe on this clock. */
  clock = 0;
  paused = false;
  /** daily: today's official attempt. practice: today's hole again, unscored. tutorial: the fixed teaching hole, unscored. course and boss: free play on an unlocked planet. */
  mode: 'daily' | 'practice' | 'tutorial' | 'course' | 'boss' = 'course';
  dailyKey = '';

  shot: ShotInput = { club: 'D', type: 'full', aim: 0, spin: 0, shape: 0, power: 1, face: 0, tempo: 0, shapeMode: 'execution', puttRange: 12, clock: 0 };
  private plan = 1;
  /** Where the player wants the ball to land, as a flat carry distance. Power is solved from it. */
  private planDist = 0;
  private zoom = 1;
  private orbit = { yaw: 0, pitch: 0, zoom: 1 };
  private surveyAnchor: THREE.Vector3 | null = null;
  /** One Glimpse per hole. */
  private glimpse = { free: 1, on: false };
  /** Glimpses used on the official daily run so far. */
  private dailyGlimpses = 0;
  private mullUsed = false;
  /** The setup behind each stroke played, newest last, so a mulligan can put the aim back as it was. */
  private setups: { shot: ShotInput; planDist: number }[] = [];
  /** Boss core state as shown while a shot plays: a core breaks on screen when the ball reaches it. */
  private shownHp: number[] | null = null;
  private landing = V();
  private types: ShotTypeId[] = [];
  private dirty = false;
  private previewAge = 0;

  private keys = new Set<string>();
  private survey = 0;
  private pitch = 0;
  private drag: { x: number; y: number } | null = null;
  private t = 0;
  private outcome: StrokeOutcome | null = null;
  private playT = 0;
  private events: SimEvent[] = [];
  private strokeBall = V();
  private follow = V();
  private camAim = V();
  private camDir = V(0, 0, -1);
  private lastCam = V();
  private swingAngle = 0;
  private impact = 0;
  private lineIx: Partial<Record<LineKind, number>> = {};
  private slowFrames = 0;

  // Hold to fast-forward
  /** Space went down while the ball was flying. */
  private ffKey = false;
  /** A finger or mouse button pressed on the view during flight. It becomes a fast-forward once held still. */
  private ffPtr: { id: number; x: number; y: number; at: number } | null = null;
  /** The press moved: it is a look-around drag, not a hold. */
  private ffLook = false;
  /** 0 to 1, eased, how far into fast-forward the view is. */
  private ffK = 0;
  private static readonly FF = 3;

  // Tutorial
  private tut = { step: 0, base: { aim: 0, dist: 0, club: '', type: '' }, doneAt: 0, ff: false };

  constructor(canvas: HTMLCanvasElement) {
    this.world = new World(canvas, save.settings.quality);
    this.ui = new UI({
      galaxy: (on) => { this.world.map.show(on ? 'galaxy' : this.ui.selectedPlanet); },
      planet: (id) => { this.world.map.show(id); this.audio.ambience(LOOKS[COURSES.find((c) => c.planet === id)!.id].tone, planet(id).terrain.kind === 'fen'); },
      coursePin: (id) => { const c = COURSES.find((k) => k.id === id); if (c) this.world.map.focusCourse(c.planet, c.id); },
      golferView: (id, x) => this.world.map.showGolfer(id, x),
      home: () => this.world.map.show('title'),
      start: (c, g, b) => void this.start(c, g, b), faceBoss: () => void this.faceBoss(),
      club: (s) => this.stepClub(s), type: (id) => this.setType(id),
      strike: (s, h) => { this.shot.spin = s; this.shot.shape = h; this.dirty = true; },
      address: () => this.address(), survey: () => this.cycleSurvey(),
      glimpse: () => this.useGlimpse(), mulligan: () => this.mulligan(), restart: () => this.restartHole(),
      resume: () => this.setPaused(false), quit: () => this.quit(), next: () => void this.next(),
      settings: () => this.applySettings(), sound: () => { this.audio.unlock(); this.audio.tick(); },
      daily: () => void this.startDaily(), practice: () => void this.startPractice(), tutorial: (c) => this.tutorialCmd(c),
      pause: () => { if (!this.paused && ['aim', 'swing', 'flight', 'intro', 'settle'].includes(this.state)) { if (this.state === 'swing') this.backOff(); this.setPaused(true); } },
      back: () => { if (this.state === 'swing') this.backOff(); },
    });
    this.swing.onStrike = (s) => this.strike(s);
    this.swing.onBack = () => this.audio.whoosh();
    this.applySettings();
    this.bindInput(canvas);
    this.ui.title();
  }

  private quality = save.settings.quality;
  private applySettings() {
    const s = save.settings;
    this.swing.mode = s.swing;
    this.swing.sensitivity = s.sensitivity;
    document.querySelector<HTMLElement>('#hud')!.dataset.swing = s.swing;
    this.world.reduceFx = s.reduceFx;
    this.audio.volumes(s.music, s.sfx);
    if (s.quality !== this.quality) { this.quality = s.quality; this.world.setQuality(s.quality); }
    if (this.round) this.round.gimme = s.gimmes || this.mode === 'daily' ? GIMME : 0;
    this.dirty = true;
    if (this.mode === 'tutorial' && this.round) this.tutRender();
  }

  // Input

  private pinchGap() {
    const [a, b] = [...this.pointers.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  }

  private planetAt(canvas: HTMLCanvasElement, e: PointerEvent) {
    const r = canvas.getBoundingClientRect();
    return this.world.map.pick(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  }

  /** Fingers and buttons down on the canvas, for two-finger pinch. */
  private pointers = new Map<number, { x: number; y: number }>();
  private pinch: { d0: number; z0: number } | null = null;
  /** From the second finger landing until every finger is up: nothing drags the target in between. */
  private multi = false;
  /** A touch in survey places the target once it moves, or on release, so a pinch never drags it. */
  private pending: { x: number; y: number } | null = null;
  private surveyPlaced = false;
  private mapDrag: { id: number; x: number; y: number; x0: number; y0: number; moved: boolean; t: number } | null = null;
  /** Fingers on the starmap, for the two-finger pinch that opens and closes the galaxy view. */
  private mapPts = new Map<number, { x: number; y: number }>();
  private mapPinch: { d0: number; done: boolean } | null = null;
  private mapGap() { const [a, b] = [...this.mapPts.values()]; return Math.hypot(a.x - b.x, a.y - b.y); }
  private galaxyZoom(out: boolean) {
    if (!this.ui.onPlanetSelect) return;
    if (out && !this.ui.galaxy) this.ui.setGalaxy(true);
    else if (!out && this.ui.galaxy) this.ui.setGalaxy(false);
  }

  /** The orbit view is showing its planets: the home screen or the planet chart. Not the golfer select, not menus. */
  private mapSpinAllowed() {
    const s = this.ui.screenName;
    return s === '' || s.includes('daily-screen') || s.includes('planet-screen');
  }

  private dragMap(e: PointerEvent) {
    const d = this.mapDrag!;
    if (!d.moved && Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < 6) return;
    d.moved = true;
    const dt = Math.max(1, e.timeStamp - d.t) / 1000;
    this.world.map.spinBy(e.clientX - d.x, e.clientY - d.y, dt);
    d.x = e.clientX; d.y = e.clientY; d.t = e.timeStamp;
  }

  private bindInput(canvas: HTMLCanvasElement) {
    // Belt and braces against selection and the long-press callout while a finger or mouse is held on the game.
    for (const t of ['selectstart', 'dragstart', 'gesturestart']) document.addEventListener(t, (e) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.closest?.('input, textarea, .share pre'))) return;
      e.preventDefault();
    });
    document.addEventListener('contextmenu', (e) => { const el = e.target as HTMLElement | null; if (!el?.closest?.('input, textarea, .share pre')) e.preventDefault(); });
    canvas.addEventListener('touchstart', (e) => { if (e.cancelable) e.preventDefault(); }, { passive: false });
    addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'touch' || !this.world.showMap || !this.ui.onPlanetSelect) return;
      this.mapPts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.mapPts.size === 2) { this.mapDrag = null; this.mapPinch = { d0: Math.max(10, this.mapGap()), done: false }; }
    }, true);
    addEventListener('pointermove', (e) => {
      if (!this.mapPts.has(e.pointerId)) return;
      this.mapPts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (!this.mapPinch || this.mapPts.size < 2) return;
      const k = this.mapGap() / this.mapPinch.d0;
      if (!this.mapPinch.done && k < 0.82) { this.mapPinch.done = true; this.galaxyZoom(true); }
      else if (!this.mapPinch.done && k > 1.18) { this.mapPinch.done = true; this.galaxyZoom(false); }
    }, true);
    const mapEnd = (e: PointerEvent) => { this.mapPts.delete(e.pointerId); if (this.mapPts.size < 2) this.mapPinch = this.mapPts.size === 0 ? null : this.mapPinch; if (this.mapPts.size === 0) this.mapPinch = null; };
    addEventListener('pointerup', mapEnd, true);
    addEventListener('pointercancel', mapEnd, true);
    canvas.addEventListener('pointerdown', (e) => {
      if (e.cancelable && e.pointerType !== 'touch') e.preventDefault();
      this.audio.unlock();
      if (this.world.showMap && e.button === 0 && this.mapSpinAllowed()) {
        if (this.mapPinch || this.mapPts.size >= 2) { this.mapDrag = null; return; }
        this.mapDrag = { id: e.pointerId, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, moved: false, t: e.timeStamp };
        canvas.setPointerCapture(e.pointerId);
        return;
      }
      if (this.ui.choosingPlanet && e.button === 0) {
        const id = this.planetAt(canvas, e);
        if (id) this.ui.pickPlanet(id);
        return;
      }
      if (this.paused) return;
      canvas.setPointerCapture(e.pointerId);
      if (e.button === 2 && this.state === 'swing') { this.backOff(); return; }
      if (e.button !== 0) return;
      if (this.state === 'intro') { this.toAim(); return; }
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.state === 'flight' || this.state === 'settle') {
        // A press that stays put fast-forwards; one that moves, or a second finger, is for looking around.
        if (this.pointers.size > 1) this.ffLook = true;
        else { this.ffPtr = { id: e.pointerId, x: e.clientX, y: e.clientY, at: performance.now() }; this.ffLook = false; }
      }
      const pinchable = (this.state === 'aim' && this.survey > 0) || this.state === 'flight' || this.state === 'settle';
      if (this.pointers.size === 2 && pinchable) {
        // A second finger: stop dragging and start zooming from where the zoom is now.
        this.drag = null; this.pending = null; this.multi = true;
        this.pinch = { d0: Math.max(10, this.pinchGap()), z0: this.state === 'aim' ? this.zoom : this.orbit.zoom };
        return;
      }
      if (this.multi) return;
      if (this.state === 'swing') this.swing.down(e.clientX, e.clientY, e.timeStamp);
      else {
        this.drag = { x: e.clientX, y: e.clientY };
        // The survey camera holds still while the target is being placed, so the ring stays under the pointer.
        if (this.state === 'aim' && this.survey) {
          this.surveyAnchor ??= this.camAim.clone();
          if (e.pointerType === 'touch') this.pending = { x: e.clientX, y: e.clientY };
          else { this.dragTo(e.clientX, e.clientY); this.surveyPlaced = true; }
        }
      }
    });
    canvas.addEventListener('pointermove', (e) => {
      if (this.mapPinch && this.mapPts.size >= 2) {
        const k = this.mapGap() / this.mapPinch.d0;
        if (!this.mapPinch.done && k < 0.82) { this.mapPinch.done = true; this.galaxyZoom(true); }
        else if (!this.mapPinch.done && k > 1.18) { this.mapPinch.done = true; this.galaxyZoom(false); }
        return;
      }
      if (this.ui.galaxy && this.mapDrag && e.pointerId === this.mapDrag.id) {
        if (Math.hypot(e.clientX - this.mapDrag.x0, e.clientY - this.mapDrag.y0) >= 6) this.mapDrag.moved = true;
        return;
      }
      if (this.mapDrag && e.pointerId === this.mapDrag.id && this.world.showMap) { this.dragMap(e); return; }
      if (this.ui.choosingPlanet) {
        const id = this.planetAt(canvas, e);
        canvas.style.cursor = id && id !== this.ui.choosingPlanet ? 'pointer' : '';
        return;
      }
      if (canvas.style.cursor) canvas.style.cursor = '';
      if (this.paused) return;
      if (this.pointers.has(e.pointerId)) this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.ffPtr && e.pointerId === this.ffPtr.id && Math.hypot(e.clientX - this.ffPtr.x, e.clientY - this.ffPtr.y) > 9) this.ffLook = true;
      if (this.pinch && this.pointers.size >= 2) {
        const k = this.pinch.d0 / Math.max(10, this.pinchGap());
        if (this.state === 'aim') this.zoom = clamp(this.pinch.z0 * k, 0.3, 3);
        else this.orbit.zoom = clamp(this.pinch.z0 * k, 0.35, 3);
        return;
      }
      if (this.multi) return;
      if (this.state === 'swing') { this.swing.move(e.clientX, e.clientY, e.timeStamp); return; }
      if (!this.drag) return;
      const dx = e.clientX - this.drag.x, dy = e.clientY - this.drag.y;
      this.drag = { x: e.clientX, y: e.clientY };
      if (this.state === 'flight' || this.state === 'settle') {
        // Look around the ball while it flies.
        this.orbit.yaw -= dx * 0.006;
        this.orbit.pitch = clamp(this.orbit.pitch + dy * 0.004, -0.25, 1.3);
        return;
      }
      if (this.state !== 'aim') return;
      if (this.survey) {
        if (this.pending) {
          if (Math.hypot(e.clientX - this.pending.x, e.clientY - this.pending.y) < 5) return;
          this.pending = null;
        }
        this.dragTo(e.clientX, e.clientY); this.surveyPlaced = true;
        return;
      }
      // Sideways turns the aim; up and down moves the target further or closer within the club's range.
      const fine = e.shiftKey ? 0.2 : 1;
      this.shot.aim += dx * 0.0022 * fine * (this.shot.type === 'putt' ? 0.55 : 1);
      this.planDist *= Math.exp(-dy * 0.004 * fine);
      this.replan();
    });
    const end = (e: PointerEvent) => {
      this.pointers.delete(e.pointerId);
      if (this.ffPtr?.id === e.pointerId) this.ffPtr = null;
      if (this.pointers.size === 0) this.ffLook = false;
      if (this.mapDrag && e.pointerId === this.mapDrag.id) {
        const d = this.mapDrag; this.mapDrag = null;
        if (!d.moved && (this.ui.choosingPlanet || this.ui.galaxy) && e.type === 'pointerup') {
          const id = this.planetAt(canvas, e);
          if (id) this.ui.pickPlanet(id);
        }
        this.world.map.releaseSpin();
        return;
      }
      this.drag = null;
      if (this.pointers.size < 2) this.pinch = null;
      if (this.pointers.size === 0) {
        if (this.state === 'aim' && this.survey && !this.multi && this.pending && e.type === 'pointerup') { this.dragTo(this.pending.x, this.pending.y); this.surveyPlaced = true; }
        this.pending = null;
        // The target has been moved: glide the survey camera over to it.
        if (this.surveyPlaced && this.state === 'aim' && this.survey) { this.surveyAnchor = null; this.survey = 1; }
        this.surveyPlaced = false;
        this.multi = false;
      }
      if (this.state === 'swing') this.swing.up();
    };
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    // Wheel over the UI (rails, docks) as well as the canvas: scroll out opens the system view, scroll in returns.
    addEventListener('wheel', (e) => {
      if (!this.world.showMap || !this.ui.onPlanetSelect) return;
      e.preventDefault();
      if (e.deltaY > 4) this.galaxyZoom(true);
      else if (e.deltaY < -4) this.galaxyZoom(false);
    }, { passive: false });
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      if (this.ui.onPlanetSelect) return;
      if (this.paused) return;
      const z = Math.exp(clamp(e.deltaY, -120, 120) * 0.0015);
      if (this.state === 'aim' && (e.ctrlKey || this.survey)) this.zoom = clamp(this.zoom * z, 0.3, 3);
      else if (this.state === 'aim') this.stepClub(e.deltaY > 0 ? 1 : -1);
      else if (this.state === 'flight' || this.state === 'settle') this.orbit.zoom = clamp(this.orbit.zoom * z, 0.35, 3);
    }, { passive: false });
    addEventListener('keydown', (e) => this.keyDown(e));
    addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
      if (e.code === 'Space') this.ffKey = false;
      if (e.code === 'Space' && this.state === 'swing') this.swing.up();
    });
    addEventListener('blur', () => { this.keys.clear(); this.ffKey = false; this.ffPtr = null; this.drag = null; if (this.state === 'swing') this.swing.up(); });
  }

  private keyDown(e: KeyboardEvent) {
    this.audio.unlock();
    if (e.code === 'Escape') {
      if (this.ui.modalOpen) this.ui.closeModal();
      else if (this.paused) this.setPaused(false);
      else if (this.state === 'swing') this.backOff();
      else if (this.state === 'aim' && this.survey) this.survey = 0;
      else if (['aim', 'flight', 'intro', 'settle'].includes(this.state)) this.setPaused(true);
      return;
    }
    // Menus use normal keyboard navigation.
    if (this.ui.open || this.ui.modalOpen) return;
    if (['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
    if (e.repeat) return;
    if (e.code === 'Space' && (this.state === 'flight' || this.state === 'settle')) this.ffKey = true;
    this.keys.add(e.code);
    if (this.state === 'intro' && (e.code === 'Space' || e.code === 'Enter')) { this.toAim(); return; }
    if (this.state === 'swing' && e.code === 'Space') { this.swing.press(); return; }
    if (e.code === 'KeyM') { this.mulligan(); return; }
    if (this.state !== 'aim') return;
    switch (e.code) {
      case 'Space': case 'Enter': this.address(); break;
      case 'KeyQ': this.stepClub(-1); break;
      case 'KeyE': this.stepClub(1); break;
      case 'Tab': { const i = this.types.indexOf(this.shot.type); this.setType(this.types[(i + (e.shiftKey ? this.types.length - 1 : 1)) % this.types.length]); break; }
      case 'KeyR': this.shot.spin = this.shot.shape = 0; this.dirty = true; break;
      case 'KeyV': this.cycleSurvey(); break;
      case 'KeyG': this.useGlimpse(); break;
      default: if (/^Digit[1-8]$/.test(e.code)) { const id = this.types[+e.code[5] - 1]; if (id) this.setType(id); }
    }
  }

  /** Held keys while aiming. */
  private aimKeys(dt: number) {
    const k = (c: string) => (this.keys.has(c) ? 1 : 0), s = this.shot;
    const fine = k('ShiftLeft') || k('ShiftRight') ? 0.15 : 1;
    const turn = k('ArrowRight') - k('ArrowLeft'), spin = k('KeyS') - k('KeyW'), shape = k('KeyD') - k('KeyA'), plan = k('KeyX') - k('KeyZ');
    const tilt = k('ArrowUp') - k('ArrowDown');
    if (turn) s.aim += turn * dt * 0.42 * fine * (s.type === 'putt' ? 0.5 : 1);
    if (tilt) this.pitch = clamp(this.pitch + tilt * dt * 0.3, -0.12, 0.5);
    if ((spin || shape) && s.type !== 'putt') {
      s.spin = clamp(s.spin + spin * dt * 0.9 * fine, -1, 1);
      s.shape = clamp(s.shape + shape * dt * 0.9 * fine, -1, 1);
    }
    if (plan) { this.planDist *= Math.exp(plan * dt * 0.45 * fine); this.replan(); }
    if (turn || spin || shape) this.dirty = true;
  }

  // Round flow

  /** boss: play the planet's boss on its own, with the course's host looking on. */
  private async start(courseId: string, golferId: string, boss = false) {
    this.mode = boss ? 'boss' : 'course';
    const c = course(courseId);
    this.round = new Round(c, planet(c.planet), [golfer(golferId)], boss && bossFor(c.planet) ? [bossFor(c.planet)!.hole] : undefined);
    this.round.gimme = save.settings.gimmes ? GIMME : 0;
    await this.load(true);
  }

  /** Today's hole. The first attempt is official: it resumes from its saved stroke log and cannot be restarted. */
  private async startDaily() {
    const k = dateKey(), ch = dailyChallenge(k), rec = save.daily[k];
    if (rec?.status === 'done') { this.ui.dailyComplete(k, false); return; }
    this.mode = 'daily';
    this.dailyKey = k;
    const r = new Round(ch.course, ch.planet, [golfer(rec?.golfer ?? save.golfer)], [ch.hole]);
    r.gimme = GIMME;
    if (rec?.status === 'playing') for (const i of rec.log) { if (r.player.done) break; r.play(i); }
    this.round = r;
    this.dailyGlimpses = rec?.glimpses ?? 0;
    await this.load(true);
  }

  /** Today's hole again, as often as you like. Nothing is recorded. */
  private async startPractice() {
    this.ui.closeModal();
    const k = this.dailyKey || dateKey(), ch = dailyChallenge(k);
    this.mode = 'practice';
    this.dailyKey = k;
    this.round = new Round(ch.course, ch.planet, [golfer(save.daily[k]?.golfer ?? save.golfer)], [ch.hole]);
    this.round.gimme = save.settings.gimmes ? GIMME : 0;
    await this.load(true);
  }

  /** The fixed teaching hole. Unscored, never recorded. */
  private async startTutorial() {
    this.ui.closeModal();
    this.paused = false;
    this.swing.disarm();
    save.seenHelp = true; persist();
    this.mode = 'tutorial';
    const c = course(TUTORIAL_COURSE);
    this.round = new Round(c, planet(c.planet), [golfer(save.golfer)], [TUTORIAL_HOLE]);
    this.round.gimme = save.settings.gimmes ? GIMME : 0;
    this.tut = { step: 0, base: { aim: 0, dist: 0, club: '', type: '' }, doneAt: 0, ff: false };
    await this.load(true);
  }

  /** Practice and the tutorial: unscored, with unlimited mulligans and a restart. */
  private get free() { return this.mode === 'practice' || this.mode === 'tutorial'; }

  private get dailyLabel() { return this.mode === 'daily' ? `Daily #${dailyChallenge(this.dailyKey).dayNumber}` : this.mode === 'tutorial' ? 'Tutorial' : 'Practice'; }

  private tutorialCmd(c: 'start' | 'next' | 'back' | 'exit') {
    if (c === 'start') void this.startTutorial();
    else if (c === 'exit') this.quit();
    else if (this.mode === 'tutorial') this.tutGo(this.tut.step + (c === 'next' ? 1 : -1));
  }

  private tutGo(to: number) {
    const t = this.tut, n = TUTORIAL_STEPS.length;
    to = clamp(to, 0, n - 1);
    if (TUTORIAL_STEPS[t.step].id === 'survey' && this.state === 'aim' && this.survey) { this.survey = 0; this.surveyAnchor = null; }
    t.step = to;
    t.doneAt = 0;
    t.base = { aim: this.shot.aim, dist: this.planDist, club: this.shot.club, type: this.shot.type };
    this.tutRender();
  }

  private tutGoal(): TutGoal | undefined {
    const st = TUTORIAL_STEPS[this.tut.step];
    return st.id === 'glimpse' && save.settings.assist === 'full' ? undefined : st.goal;
  }

  private tutRender() {
    const t = this.tut, st = TUTORIAL_STEPS[t.step];
    this.ui.tutorial({
      n: t.step + 1, total: TUTORIAL_STEPS.length, title: st.title,
      text: st.text({ touch, swing: save.settings.swing, assist: save.settings.assist }),
      done: !!t.doneAt, settings: !!st.settings, canNext: !st.gated && t.step < TUTORIAL_STEPS.length - 1, canBack: t.step > 0,
    });
  }

  /** Once a frame while the tutorial runs: follows what the player is doing and ticks steps off. */
  private tutSync() {
    const t = this.tut, s = this.state;
    const at = (id: string) => tutIndex(id), id = TUTORIAL_STEPS[t.step].id;
    let to = -1;
    if (s === 'swing' && t.step < at('swing')) to = at('swing');
    else if ((s === 'flight' || s === 'settle') && t.step < at('flight')) to = at('flight');
    else if (s === 'settle' && id === 'flight') to = at('play');
    else if (s === 'aim' && id === 'swing') to = at('address');
    else if (s === 'aim' && id === 'flight') to = at('play');
    if (to >= 0) { this.tutGo(to); return; }
    const goal = this.tutGoal(), b = t.base, sh = this.shot;
    let met = false;
    if (s === 'aim') {
      switch (goal) {
        case 'aim': met = Math.abs(sh.aim - b.aim) > 0.04 || Math.abs(this.planDist - b.dist) > Math.max(1, b.dist * 0.01); break;
        case 'club': met = sh.club !== b.club || sh.type !== b.type; break;
        case 'survey': met = this.survey > 0; break;
        case 'pad': met = Math.abs(sh.spin) > 0.12 || Math.abs(sh.shape) > 0.12; break;
        case 'glimpse': met = this.glimpse.on; break;
      }
    }
    if (goal === 'flight') met = t.ff;
    if (met && !t.doneAt) { t.doneAt = performance.now(); this.tutRender(); }
    else if (t.doneAt && (goal === 'glimpse' || goal === 'flight') && performance.now() - t.doneAt > 1100) this.tutGo(t.step + 1);
  }

  private async load(far: boolean) {
    const r = this.round!, w = this.world;
    this.state = 'loading';
    this.ffKey = false; this.ffPtr = null; this.ffK = 0;
    this.ui.tutorial(null);
    this.audio.tick();
    // A calm dark cover: where, how long, and a hairline that fills as the hole builds.
    const where = r.boss ? 'Boss battle' : this.mode === 'tutorial' ? 'Tutorial · the same hole every time'
      : this.mode === 'daily' || this.mode === 'practice' ? `${this.dailyLabel} · ${r.course.name} · Hole ${r.course.holes.indexOf(r.def) + 1}`
      : `${r.course.name} · Hole ${r.hole + 1} of ${r.holes.length}`;
    this.ui.transit(r.def.name, where, [r.planet.name, `Par ${r.def.par}`, dist(holeLength(r.def))]);
    const t0 = performance.now();
    await this.tween(300, () => {});
    this.ui.clear();
    this.ui.mode('none');
    this.ui.prompt('');
    this.ui.hush();
    try {
      await w.loadHole(r.field, r.def.look ?? r.course.id, r.player.golfer, r.course.host, r.boss ? bossFor(r.planet.id) : undefined);
    } catch (e) {
      console.error(e);
      this.ui.toast('This hole failed to load', 'Try a lower graphics setting', 6000);
      this.ui.transit('', '');
      this.quit();
      return;
    }
    const left = (far ? 1500 : 1000) - (performance.now() - t0);
    if (left > 0) await this.tween(left, () => {});
    this.ui.transitDone();
    await this.tween(200, () => {});
    w.showMap = false;
    this.audio.ambience(w.look.tone, r.planet.terrain.kind === 'fen');
    this.clock = 0;
    this.outcome = null;
    this.swing.wide = r.player.golfer.id === 'wren' ? 1.25 : 1;
    const b = r.field.tee;
    w.setBall(b.x, b.y + 0.0213, b.z);
    w.trail.clear();
    w.setRead(0);
    w.setTarget(0, 0, 1, 0);
    this.glimpse.free = 1;
    this.glimpse.on = false;
    this.mullUsed = false;
    this.setups = [];
    this.setup();
    this.ui.transit('', '');
    if (this.mode === 'daily' || this.mode === 'practice' || this.mode === 'tutorial') {
      // Straight to the ball: no flyover. A resumed daily picks up where its log left off.
      const p = r.player.pos;
      if (r.player.strokes) w.setBall(p.x, r.field.height(p.x, p.z) + 0.0213, p.z);
      const last = r.log[r.log.length - 1];
      if (last) this.clock = last.input.clock + 1;
      this.toAim();
      if (this.mode === 'tutorial') this.tutGo(0);
      else if (!this.ui.modalOpen) this.ui.say(r.course.host.name, r.def.intro, 6000);
    } else {
      this.state = 'intro';
      this.t = 0;
      this.introCam(0);
      this.ui.say(r.course.host.name, r.def.intro, 0);
      this.ui.prompt(key('Space', 'Skip to the tee') + tap('Tap to skip to the tee'));
    }
  }

  // The boss

  private get bossDef() { return this.round?.boss ? bossFor(this.round.planet.id) : null; }
  private bossLine(kind: 'broken') { const l = this.bossDef!.lines[kind]; return l[Math.floor(Math.random() * l.length)]; }

  /** Cores broke: the hole moves on a phase. */
  private bossBroke(cores: number[], at?: { x: number; z: number }) {
    const r = this.round!, b = this.bossDef!, w = this.world, f = r.field;
    for (const i of cores) { const p = at ?? f.coreAt(i, this.clock, { x: 0, y: 0, z: 0 }); w.pulse(p.x, p.z, 1.6); }
    this.audio.holed();
    w.rebuildHazards();
    this.dirty = true;
    const left = (this.shownHp ?? r.hp).filter((h) => h > 0).length;
    if (left === 0) {
      this.ui.toast('The green is open', `Every ${b.core[0]} is broken. Hole out`, 3400);
      this.ui.say(b.name, `${b.lines.open} ${f.phaseDef?.line ?? ''}`, 7000);
    } else {
      this.ui.toast(cores.length > 1 ? `${cores.length} ${b.core[1]} broken` : `${b.core[0][0].toUpperCase()}${b.core[0].slice(1)} broken`, `${left} left`, 2600);
      this.ui.say(b.name, `${this.bossLine('broken')} ${f.phaseDef?.line ?? ''}`, 6500);
    }
  }

  private tween(ms: number, f: (k: number) => void): Promise<void> {
    return new Promise((done) => {
      const t0 = performance.now();
      const step = () => {
        const k = clamp((performance.now() - t0) / ms, 0, 1);
        f(k);
        if (k < 1) setTimeout(step, 8); else done();
      };
      step();
    });
  }

  /** keep: take the aim back from the stroke before (a mulligan). glide: ease the camera in rather than cutting. */
  private toAim(keep = false, glide = false) {
    if (!this.round) return;
    this.state = 'aim';
    this.t = 0;
    this.survey = 0;
    this.pitch = 0;
    this.zoom = 1;
    this.drag = null;
    if (!keep) this.ui.hush();
    this.ui.prompt('');
    const back = keep ? this.setups[this.setups.length - 1] : undefined;
    if (back) { this.shot = { ...back.shot }; this.planDist = back.planDist; this.replan(); } else this.setup();
    this.placeGolfer();
    this.aimCam(1, !glide);
    this.ui.mode('aim');
    if (!save.seenHelp && this.mode !== 'tutorial') { save.seenHelp = true; persist(); this.ui.controls(); }
  }

  /** Fresh shot: the caddie picks a club, the aim points at the pin. */
  private setup() {
    const r = this.round!, p = r.player, d = r.distance(), near = r.nearGreen();
    this.types = availableTypes(d, p.lie, near, r.planet);
    let c = caddie(d, p.lie, near, r.planet);
    const { pin } = r.field;
    let tx = pin.x, tz = pin.z;
    this.glimpse.on = false;
    // Out of reach: aim along the fairway instead of through the corner.
    if (d > r.planet.driverCarry * 1.12) {
      const want = r.planet.driverCarry * 0.95;
      const ahead = r.field.nodes.filter((n) => Math.hypot(n.x - pin.x, n.z - pin.z) < d);
      const n = ahead.reduce((a, b) => (Math.abs(Math.hypot(b.x - p.pos.x, b.z - p.pos.z) - want) < Math.abs(Math.hypot(a.x - p.pos.x, a.z - p.pos.z) - want) ? b : a), ahead[0]);
      if (n) { tx = n.x; tz = n.z; }
    }
    // While the green is sealed, the caddie lines up the nearest core in reach instead.
    if (r.boss && !r.field.cupOpen) {
      const k = r.field.cores.map((_, i) => r.field.coreAt(i, this.clock, { x: 0, y: 0, z: 0 })).filter((_, i) => r.hp[i] > 0)
        .map((q) => ({ q, d: Math.hypot(q.x - p.pos.x, q.z - p.pos.z) })).filter((q) => q.d < r.planet.driverCarry * 1.05).sort((a, b) => a.d - b.d)[0];
      if (k) { tx = k.q.x; tz = k.q.z; c = caddie(k.d, p.lie, false, r.planet); }
    }
    this.shot = {
      ...this.shot, ...c, aim: Math.atan2(tx - p.pos.x, -(tz - p.pos.z)), spin: 0, shape: 0, power: 1, face: 0, tempo: 0,
      shapeMode: save.settings.shape, puttRange: puttRangeFor(d),
    };
    this.planDist = Math.hypot(tx - p.pos.x, tz - p.pos.z);
    this.replan();
  }

  /** Carry of the current club and shot, from its softest real swing to full power, on flat ground in still air. */
  private range(): [number, number] {
    const r = this.round!, p = r.player, s = this.shot;
    if (s.type === 'putt') return [s.puttRange * 0.04, s.puttRange];
    const min = flatCarry(r.planet, buildLaunch({ ...s, power: MIN_POWER[s.type], face: 0, tempo: 0 }, p.golfer, r.planet, p.lie)).carry;
    return [min, stockCarry(s, p.golfer, r.planet, p.lie)];
  }

  /** Keeps the target inside the club's range and finds the power that reaches it. */
  private replan() {
    const r = this.round!, p = r.player, [lo, hi] = this.range();
    this.planDist = clamp(this.planDist || hi, lo, hi);
    this.plan = this.shot.type === 'putt' ? clamp(this.planDist / this.shot.puttRange, 0.01, 1) : powerFor(this.planDist, this.shot, p.golfer, r.planet, p.lie) ?? 1;
    this.dirty = true;
    this.placeGolfer();
  }

  /**
   * In survey, the target follows the pointer over the ground. Power is solved on flat ground, so the predicted
   * landing is then nudged until it sits under the pointer, allowing for slopes, curve and the club's range.
   */
  private dragTo(cx: number, cy: number) {
    const g = this.pickGround(cx, cy), b = this.round?.player.pos;
    if (!g || !b) return;
    const want = Math.hypot(g.x - b.x, g.z - b.z), heading = Math.atan2(g.x - b.x, -(g.z - b.z));
    this.shot.aim = heading;
    this.planDist = want;
    this.replan();
    for (let i = 0; i < 3; i++) {
      this.refreshPreview();
      const l = this.landing, got = Math.hypot(l.x - b.x, l.z - b.z);
      const turn = Math.atan2(Math.sin(heading - Math.atan2(l.x - b.x, -(l.z - b.z))), Math.cos(heading - Math.atan2(l.x - b.x, -(l.z - b.z))));
      if (Math.abs(want - got) < 0.5 && Math.abs(turn) < 0.002) break;
      this.shot.aim += turn;
      this.planDist += want - got;
      this.replan();
    }
    const [lo, hi] = this.range();
    if (this.planDist >= hi - 0.01 || this.planDist <= lo + 0.01) {
      const name = this.shot.type === 'putt' ? 'this putt length' : `the ${club(this.shot.club).name.toLowerCase()}`;
      this.ui.toast(this.planDist >= hi - 0.01 ? 'Out of reach' : 'Too close', `${dist(lo)} to ${dist(hi)} with ${name}. Change club with Q and E`, 1600);
    }
  }

  private pickGround(cx: number, cy: number): THREE.Vector3 | null {
    const w = this.world, ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2((cx / innerWidth) * 2 - 1, -(cy / innerHeight) * 2 + 1), w.camera);
    const o = ray.ray.origin, d = ray.ray.direction, at = (t: number) => o.clone().addScaledVector(d, t);
    const below = (t: number) => { const p = at(t); return p.y < w.surface(p.x, p.z); };
    let prev = 0, step = 1.5;
    for (let t = step; t < 5000; prev = t, step *= 1.05, t += step) {
      if (!below(t)) continue;
      let a = prev, b = t;
      for (let i = 0; i < 14; i++) { const m = (a + b) / 2; if (below(m)) b = m; else a = m; }
      return at(b);
    }
    return null;
  }

  private get glimpses() { return this.glimpse.free; }

  /** Shows where a perfect strike with this setup comes to rest, for this stroke only. */
  private useGlimpse() {
    if (this.state !== 'aim' || this.glimpse.on) return;
    if (save.settings.assist === 'full') { this.ui.toast('Full preview is on', 'Every shot already shows where it stops', 1800); return; }
    if (this.glimpse.free) this.glimpse.free--;
    else { this.ui.toast('No Glimpse left', 'One per hole', 2200); return; }
    this.glimpse.on = true;
    this.audio.chime();
    if (this.mode === 'daily') {
      this.dailyGlimpses++;
      const rec = save.daily[this.dailyKey];
      if (!rec) save.daily[this.dailyKey] = { status: 'playing', golfer: this.round!.player.golfer.id, log: [], glimpses: this.dailyGlimpses };
      else if (rec.status === 'playing') rec.glimpses = this.dailyGlimpses;
      persist();
    }
    this.dirty = true;
  }

  /** Practice has unlimited mulligans; the daily has none; free play follows the setting. */
  private canMulligan() {
    const r = this.round;
    if (!r || this.mode === 'daily' || !r.canUndo || !this.setups.length) return false;
    if (!this.free) {
      const m = save.settings.mulligans;
      if (m === 'off' || (m === 'hole' && this.mullUsed)) return false;
    }
    if (this.outcome?.finished && this.state !== 'aim') return false;
    return ['aim', 'flight', 'settle'].includes(this.state);
  }

  /** Takes the last stroke back, setup and all. In practice it can be repeated back to the tee. */
  private mulligan() {
    if (!this.canMulligan()) return;
    const r = this.round!, w = this.world;
    const phase = r.field.phase;
    this.shownHp = null;
    this.rewind(r);
    if (r.field.phase !== phase) w.rebuildHazards();
    this.mullUsed = true;
    this.audio.warp();
    const practice = this.free;
    this.ui.toast('Mulligan', practice ? 'That one never happened' : save.settings.mulligans === 'hole' ? 'That one never happened. No more on this hole' : 'That one never happened', 1800);
    this.toAim(true);
    this.setups.pop();
  }

  /** Undoes one stroke in the rules and puts the ball back where it was. */
  private rewind(r: Round) {
    const w = this.world;
    r.undo();
    this.outcome = null;
    this.events = [];
    w.trail.clear();
    const p = r.player.pos;
    w.setBall(p.x, r.field.height(p.x, p.z) + 0.0213, p.z);
  }

  /** Practice only: back to stroke one on the tee, as if the hole had just loaded. */
  private restartHole() {
    const r = this.round;
    if (!r || !this.free || !['aim', 'flight', 'settle', 'done'].includes(this.state) || this.state === 'done' && !r.canUndo && !r.holeDone) return;
    if (this.paused) this.setPaused(false);
    this.ui.closeModal();
    const w = this.world, phase = r.field.phase;
    this.shownHp = null;
    while (r.canUndo) this.rewind(r);
    if (r.field.phase !== phase) w.rebuildHazards();
    this.setups = [];
    this.mullUsed = false;
    this.glimpse.free = 1;
    this.glimpse.on = false;
    this.clock = 0;
    w.setRead(0);
    w.setTarget(0, 0, 1, 0);
    this.ui.clear();
    this.audio.warp();
    this.ui.toast('Hole restarted', 'Back on the tee', 1600);
    this.toAim(false);
  }

  private stepClub(step: number) {
    if (this.state !== 'aim') return;
    const s = this.shot;
    if (s.type === 'putt') {
      const i = clamp(PUTT_RANGES.indexOf(s.puttRange) - step, 0, PUTT_RANGES.length - 1);
      s.puttRange = PUTT_RANGES[i];
    } else {
      const allowed = (shotType(s.type).clubs ?? CLUBS.filter((c) => c.id !== 'PT').map((c) => c.id)) as ClubId[];
      s.club = allowed[clamp(allowed.indexOf(s.club) + step, 0, allowed.length - 1)];
    }
    this.audio.tick(step < 0);
    this.replan();
  }

  private setType(id: ShotTypeId) {
    if (this.state !== 'aim' || !this.types.includes(id)) return;
    const t = shotType(id), s = this.shot;
    s.type = id;
    if (t.clubs && !t.clubs.includes(s.club)) s.club = t.best!;
    if (!t.clubs && s.club === 'PT') s.club = 'LW';
    if (id === 'putt') { s.spin = s.shape = 0; s.puttRange = puttRangeFor(this.round!.distance()); this.planDist = this.round!.distance(); }
    this.audio.tick();
    this.replan();
  }

  private cycleSurvey() { if (this.state === 'aim') { this.survey = (this.survey + 1) % 3; this.surveyAnchor = null; this.audio.tick(); } }

  private address() {
    if (this.state !== 'aim') return;
    this.survey = 0;
    this.state = 'swing';
    this.t = 0;
    this.swing.arm();
    this.drag = null;
    this.ui.mode('swing');
    this.audio.tick(true);
  }
  private backOff() {
    this.swing.disarm();
    this.state = 'aim';
    this.ui.mode('aim');
    this.dirty = true;
  }

  private strike(s: Strike) {
    const r = this.round!, p = r.player;
    this.setups.push({ shot: { ...this.shot }, planDist: this.planDist });
    this.ffKey = false; this.ffPtr = null; this.ffK = 0; this.tut.ff = false;
    this.glimpse.on = false;
    this.orbit = { yaw: 0, pitch: 0, zoom: 1 };
    Object.assign(this.shot, s, { clock: this.clock, shapeMode: save.settings.shape });
    const from = this.world.ballAt;
    this.strokeBall.copy(from);
    this.shownHp = r.boss ? [...r.hp] : null;
    this.outcome = r.play(this.shot);
    if (this.mode === 'daily') {
      save.daily[this.dailyKey] = { status: 'playing', golfer: p.golfer.id, log: r.log.map((s) => ({ ...s.input })), glimpses: this.dailyGlimpses };
      persist();
    }
    this.events = [...this.outcome.result.events];
    const pure = Math.abs(s.face) < 0.1 && Math.abs(s.tempo) < 0.13 && s.power <= 1.005;
    this.state = 'flight';
    this.t = this.playT = 0;
    this.swingAngle = 0;
    this.impact = 0;
    this.camDir.set(Math.sin(this.shot.aim), 0, -Math.cos(this.shot.aim));
    this.follow.copy(this.world.camera.position);
    this.camAim.copy(from).addScaledVector(this.camDir, 12);
    this.world.trail.clear();
    this.world.trail.mat.uniforms.uOpacity.value = 1;
    this.world.preview.clear();
    this.world.setTarget(0, 0, 1, 0);
    this.ui.mode('watch');
    this.audio.strike(s.power, this.shot.type === 'putt', pure);
    if (this.shot.type !== 'putt') this.world.pulse(from.x, from.z, 0.5 * s.power);
    const side = s.face < 0 ? 'left' : 'right';
    const words = pure ? 'Pure' : s.tempo < -0.4 ? 'Slow through the ball' : s.tempo > 0.4 ? 'Rushed' : Math.abs(s.face) < 0.3 ? `Slightly ${side}` : Math.abs(s.face) < 0.65 ? `Pushed ${side}`.replace('Pushed left', 'Pulled left') : `Wild ${side}`;
    this.ui.toast(words, `${Math.round(s.power * 100)}% power`, 1500);
    if (pure && !r.boss && p.strokes > 0 && this.shot.type !== 'putt' && Math.random() < 0.5) this.hostSays('pure', 1400);
  }

  private hostSays(kind: LineKind, delay = 0) {
    const h = this.round!.course.host, text = this.line(kind), hole = this.round!.hole;
    setTimeout(() => { if (this.round && this.round.hole === hole && !this.ui.open) this.ui.say(h.name, text); }, delay);
  }
  private line(kind: LineKind): string {
    const l = this.round!.course.host.lines[kind], i = this.lineIx[kind] ?? Math.floor(Math.random() * l.length);
    this.lineIx[kind] = i + 1;
    return l[i % l.length];
  }

  /** The ball has stopped: announce it and decide what comes next. */
  private settle() {
    const o = this.outcome!, r = this.round!, res = o.result;
    this.state = 'settle';
    this.t = 0;
    // The cores were drawn on the shot's own clock while it played; carry on from there.
    this.clock = Math.max(this.clock, this.shot.clock + this.playT);
    this.shownHp = null;
    if (res.outcome === 'holed') return;
    if (o.gimme) this.ui.toast('Gimme', `${distAuto(Math.hypot(res.end.x - r.field.pin.x, res.end.z - r.field.pin.z))} out, tapped in`, 2200);
    else if (o.pickedUp) this.ui.toast('Stroke limit', 'Ball picked up');
    else if (res.outcome === 'liquid') { this.ui.toast(r.planet.liquidName, 'One penalty stroke. Dropping on the near side'); this.hostSays('hazard', 500); }
    else if (res.outcome === 'oob') this.ui.toast('Out of bounds', 'One penalty stroke');
    else if (res.outcome === 'crust') { this.ui.toast('The crust gave way', 'Too hard a landing. One penalty stroke, dropping behind it'); this.hostSays('hazard', 500); }
    else if (o.washed) this.ui.toast('The tide took your lie', 'Moved to dry ground, no penalty');
    else this.ui.toast(distAuto(res.total), this.shot.type === 'putt' ? `${distAuto(r.distance())} to the cup` : `${r.planet.surfaces[r.player.lie].label}. ${distAuto(r.distance())} to the pin`, 2200);
  }

  private afterSettle() {
    const o = this.outcome!, r = this.round!, p = r.player;
    if (o.finished) { this.finishHole(); return; }
    const y = r.field.height(p.pos.x, p.pos.z) + 0.0213;
    this.world.setBall(p.pos.x, y, p.pos.z);
    // Straight on to the next shot at the new lie: the camera glides in from the follow view.
    this.toAim(false, true);
  }

  private finishHole() {
    const r = this.round!, d = r.player.strokes - r.def.par;
    this.state = 'done';
    this.t = 0;
    this.world.setRead(0);
    this.world.setTarget(0, 0, 1, 0);
    this.ui.mode('none');
    this.ui.hush();
    if (this.mode === 'daily') { this.recordDaily(); return; }
    if (this.mode === 'tutorial') { save.tutorialDone = true; persist(); this.ui.tutorial(null); this.ui.tutorialDone(r, this.outcome!.pickedUp ? 'Picked up' : scoreName(r.player.strokes, r.def.par)); return; }
    if (this.mode === 'practice') { this.ui.practiceDone(r, this.outcome!.pickedUp ? 'Picked up' : scoreName(r.player.strokes, r.def.par), this.dailyKey); return; }
    const b = this.bossDef;
    if (b) {
      const lost = this.outcome!.pickedUp;
      this.ui.holeDone(r, lost ? `${b.name} keeps the green` : `${b.name} falls. ${scoreName(r.player.strokes, r.def.par)}`, `${b.name}: “${lost ? b.lines.lose : b.lines.win}”`);
      return;
    }
    const name = this.outcome!.pickedUp ? 'Picked up' : scoreName(r.player.strokes, r.def.par);
    this.ui.holeDone(r, name, this.line(d < 0 ? 'under' : d === 0 ? 'par' : 'over'));
  }

  /** Locks in the official daily score. The log is replayed exactly as the server will replay it. */
  private recordDaily() {
    const r = this.round!, k = this.dailyKey, log = r.log.map((s) => ({ ...s.input })), g = r.player.golfer.id;
    const v = replayDaily({ dateKey: k, golfer: g, log });
    if (!v.ok) console.warn('Daily replay disagreed with the game:', v.reason);
    save.daily[k] = { status: 'done', golfer: g, log, strokes: v.ok ? v.strokes : r.player.strokes, par: r.def.par, marks: v.marks, pickedUp: v.pickedUp, glimpses: this.dailyGlimpses, at: Date.now() };
    persist();
    void leaderboard.submit({ dateKey: k, golfer: g, log }, save.profile.name);
    setTimeout(() => { if (this.state === 'done' && this.mode === 'daily') this.ui.dailyComplete(k, true); }, 700);
  }

  private async next() {
    const r = this.round!;
    if (!r.roundDone) { r.nextHole(); await this.load(false); return; }
    const planetId = r.planet.id, seen = save.boss[planetId];
    if (r.boss) {
      const b = bossFor(planetId)!, me = r.players[0].card[r.hole], won = this.outcome?.pickedUp === false;
      const record = won && (!seen?.score || me < seen.score);
      save.boss[planetId] = { open: true, via: seen?.via ?? r.course.id, score: record ? me : seen?.score };
      persist();
      this.ui.bossSummary(r, won ? `${b.name} is beaten` : `${b.name} holds`, won ? b.lines.win : b.lines.lose, record);
      return;
    }
    if (bossFor(planetId)) save.boss[planetId] = { ...seen, open: true, via: r.course.id };
    const mine = r.players[0].card.reduce((a, b) => a + b, 0), host = r.course.holes.reduce((a, h) => a + h.rival, 0);
    const old = save.best[r.course.id], beat = mine < host, record = !old || mine < old.score;
    save.best[r.course.id] = { score: record ? mine : old.score, beat: beat || !!old?.beat };
    persist();
    this.ui.summary(r, beat ? `You beat ${r.course.host.name}` : mine === host ? 'All square' : `${r.course.host.name} wins by ${mine - host}`, this.line(beat ? 'win' : mine === host ? 'tie' : 'lose'), record);
  }

  /** The optional fourth hole, after the course is done. */
  private async faceBoss() {
    const r = this.round;
    if (!r || !r.roundDone || r.boss) return;
    const b = bossFor(r.planet.id);
    if (!b) return;
    r.addHole(b.hole);
    r.nextHole();
    await this.load(false);
  }

  private quit() {
    const id = this.round?.course.planet ?? 'vitrine', daily = this.mode === 'daily' || this.free || !this.round;
    this.mode = 'course';
    this.ui.tutorial(null);
    this.ffKey = false; this.ffPtr = null; this.ffK = 0; this.ui.ff(false);
    this.paused = false;
    this.swing.disarm();
    this.ui.bossBar(null);
    this.round = null;
    this.state = 'menu';
    this.ui.mode('none'); this.ui.prompt(''); this.ui.hush();
    this.world.showMap = true;
    this.world.trip = 0;
    if (daily) { this.ui.title(); this.world.map.show('title'); } else this.ui.planets(id);
  }

  private setPaused(v: boolean) {
    this.paused = v;
    this.keys.clear();
    this.drag = null;
    if (v) { this.ui.pause(this.mode); this.ui.tutorial(null); } else { this.ui.clear(); if (this.mode === 'tutorial') this.tutRender(); }
  }

  // Presentation

  private placeGolfer() {
    const g = this.world.golfer, r = this.round;
    if (!g || !r) return;
    const p = r.player.pos, a = this.shot.aim, putt = this.shot.type === 'putt';
    const off = g.setClub(putt ? 0.35 : club(this.shot.club).length, putt);
    // The clubface sits just behind the ball.
    const gap = 0.085, x = p.x - Math.cos(a) * off - Math.sin(a) * gap, z = p.z - Math.sin(a) * off + Math.cos(a) * gap;
    g.root.visible = true;
    g.root.position.set(x, this.world.ground(x, z), z);
    g.root.rotation.y = -a;
  }

  private refreshHud() {
    const r = this.round!, p = r.player, f = r.field, s = this.shot, d = r.distance(), putt = s.type === 'putt';
    const rise = f.pin.y - f.height(p.pos.x, p.pos.z);
    const played = r.holes.slice(0, r.players[0].card.length).filter((h) => !h.boss);
    const done = played.reduce((a, _, i) => a + r.players[0].card[i], 0) - played.reduce((a, h) => a + h.par, 0);
    const look = s.aim;
    this.ui.hud({
      hole: r.boss ? r.def.name : this.mode === 'tutorial' ? r.def.name : `${r.course.holes.indexOf(r.def) + 1}. ${r.def.name}`, course: r.boss ? 'Boss battle' : this.mode === 'daily' || this.free ? this.dailyLabel : r.course.name, par: r.def.par, stroke: p.strokes + 1, score: played.length ? `Round ${toPar(done)}` : '',
      pin: distAuto(d), rise: Math.abs(rise) < 0.05 ? 'Level' : `${dist(Math.abs(rise), Math.abs(rise) < 10 ? 1 : 0)} ${rise > 0 ? 'up' : 'down'}`,
      windSpeed: `${f.wind.speed} m/s`, windAngle: r.def.wind[1] - look / DEG, gravity: `${(r.planet.gravity / 9.81).toFixed(2)} g`,
      lie: r.planet.surfaces[p.lie].label, club: s.club, clubName: putt ? 'Putter' : club(s.club).name,
      carry: this.rangeText(), types: this.types, type: s.type, spin: s.spin, shape: s.shape,
      plan: this.plan, putting: putt, note: shotType(s.type).note,
      glimpses: save.settings.assist === 'full' ? null : this.glimpses, glimpseOn: this.glimpse.on, mulligan: this.canMulligan(), restart: this.free,
    });
  }

  private rangeText() {
    const [lo, hi] = this.range(), d = (m: number) => dist(m, m < 3 ? 1 : 0).replace(/ (m|yd)$/, '');
    return `${d(lo)}–${dist(hi, hi < 3 ? 1 : 0)}. Target ${distAuto(this.planDist)}`;
  }

  private refreshPreview() {
    const r = this.round!, p = r.player, w = this.world, s = this.shot, a = save.settings.assist, putt = s.type === 'putt';
    const power = this.plan;
    const L = buildLaunch({ ...s, power, face: 0, tempo: 0, shapeMode: save.settings.shape }, p.golfer, r.planet, p.lie);
    const full = a === 'full' || this.glimpse.on;
    w.preview.mat.uniforms.uCol.value.set(this.glimpse.on ? '#cfa8ff' : '#7dffc0');
    if (a === 'minimal' || (putt && !full)) {
      // Just a line on the ground.
      const len = putt ? Math.min(r.distance() * 1.05, s.puttRange * power) : 14 * r.planet.scale, n = 40, pts = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { const t = (i / (n - 1)) * (a === 'minimal' ? Math.min(len, 5 * r.planet.scale) : len) + 0.15, x = p.pos.x + Math.sin(s.aim) * t, z = p.pos.z - Math.cos(s.aim) * t; pts.set([x, w.ground(x, z) + 0.04, z], i * 3); }
      w.preview.set(pts, n);
      const d = this.planDist;
      this.landing.set(p.pos.x + Math.sin(s.aim) * d, 0, p.pos.z - Math.cos(s.aim) * d);
      // The target itself is the player's own choice, so it shows even with the least help.
      w.setTarget(this.landing.x, this.landing.z, putt ? 0.25 : 1.2 * r.planet.scale, putt ? 0.4 : 0.7);
    } else {
      const res = simulate(r.field, p.pos, L, { ...FULL_SIM, dt: full ? 1 / 240 : 1 / 120, clock: this.clock, wind: full, vents: full, carryOnly: !full, cupBonus: 1 });
      const step = Math.max(1, Math.ceil(res.frames / 240)), n = Math.floor((res.frames - 1) / step) + 1, pts = new Float32Array((n + 1) * 3);
      for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) pts[i * 3 + k] = res.path[i * step * 3 + k];
      for (let k = 0; k < 3; k++) pts[n * 3 + k] = res.path[(res.frames - 1) * 3 + k];
      for (let i = 0; i <= n; i++) { const g = w.ground(pts[i * 3], pts[i * 3 + 2]) + 0.05; if (pts[i * 3 + 1] < g) pts[i * 3 + 1] = g; }
      w.preview.set(pts, n + 1);
      this.landing.set(res.end.x, 0, res.end.z);
      const e = errorScale({ ...s, shapeMode: save.settings.shape }, p.golfer, r.planet, p.lie);
      w.setTarget(res.end.x, res.end.z, putt ? 0.25 : full ? 1.2 * r.planet.scale : Math.max(0.6, res.total * 0.028 * e), putt ? 0.6 : this.glimpse.on ? 1.6 : 1);
    }
    this.landing.y = w.surface(this.landing.x, this.landing.z);
    w.setRead(putt && a !== 'minimal' ? 1 : 0);
  }

  private introCam(dt: number) {
    const r = this.round!, f = r.field, w = this.world, s = r.planet.scale, T = 8.5;
    const k = clamp(this.t / T, 0, 1), N = f.nodes;
    const cam = w.camera;
    if (k < 1) {
      // Glide from the green back towards the tee.
      const e = smooth(0, 1, k), i = (1 - e) * (N.length - 1), a = N[Math.floor(i)], b = N[Math.min(N.length - 1, Math.floor(i) + 1)], u = i % 1;
      const x = lerp(a.x, b.x, u), z = lerp(a.z, b.z, u);
      const high = lerp(11, 4, e) * s + Math.sin(e * Math.PI) * 15 * s;
      const back = lerp(26 * s, 10, e);
      const pos = V(x + lerp(14 * s, 1.5, e), w.surface(x, z + back) + high, z + back);
      if (dt === 0) cam.position.copy(pos); else cam.position.lerp(pos, ease(dt, 3));
      cam.position.y = Math.max(cam.position.y, w.surface(cam.position.x, cam.position.z) + 2);
      const look = V(f.pin.x, f.pin.y + 1, f.pin.z).lerp(V(x, w.surface(x, z - 40 * s) + 2, z - 40 * s), smooth(0.1, 0.45, k));
      if (dt === 0) this.camAim.copy(look); else this.camAim.lerp(look, ease(dt, 2.5));
    } else {
      const h = w.host!.root.position;
      cam.position.lerp(V(h.x - 3.6, h.y + 1.75, h.z + 4.2), ease(dt, 1.6));
      this.camAim.lerp(V(h.x - 0.3, h.y + 1.45, h.z), ease(dt, 2));
      if (this.t > T + 1.5) this.ui.prompt(key('Space', 'Step up to the ball') + tap('Tap to step up to the ball'));
    }
    cam.lookAt(this.camAim);
    w.setFocus(this.camAim.x, this.camAim.y, this.camAim.z);
  }

  private aimCam(dt: number, snap = false) {
    const w = this.world, b = w.ballAt, a = this.shot.aim, f = V(Math.sin(a), 0, -Math.cos(a)), rt = V(Math.cos(a), 0, Math.sin(a));
    const s = this.round!.planet.scale, putt = this.shot.type === 'putt';
    let pos: THREE.Vector3, aim: THREE.Vector3;
    if (this.survey) {
      if (this.surveyAnchor && !this.drag) {
        // Re-centre only if the target has been moved off screen some other way.
        const c = this.landing.clone().project(w.camera);
        if (Math.abs(c.x) > 1 || Math.abs(c.y) > 1 || c.z > 1) this.surveyAnchor = null;
      }
      const t = this.surveyAnchor ?? (this.survey === 1 ? this.landing : V(this.round!.field.pin.x, this.round!.field.pin.y, this.round!.field.pin.z));
      const h = clamp(b.distanceTo(t) * 0.16, 14, 60 * s) * this.zoom;
      pos = t.clone().addScaledVector(f, -h * 0.85).add(V(0, h, 0));
      aim = t.clone();
    } else {
      this.surveyAnchor = null;
      const back = (putt ? 3.9 : 5.7) * this.zoom, up = (putt ? 1.75 : 2.05) * Math.sqrt(this.zoom);
      pos = b.clone().addScaledVector(f, -back).addScaledVector(rt, putt ? 0.28 : 0.45).add(V(0, up + this.pitch * 5 * this.zoom, 0));
      pos.y = Math.max(pos.y, w.surface(pos.x, pos.z) + 0.7);
      aim = b.clone().addScaledVector(f, putt ? 3 : 14).add(V(0, putt ? -0.35 : -0.9 - this.pitch * 12, 0));
    }
    const k = snap ? 1 : ease(dt, this.survey ? 4 : 7);
    w.camera.position.lerp(pos, k);
    this.camAim.lerp(aim, k);
    w.camera.lookAt(this.camAim);
    const c = this.survey ? aim : b;
    w.setFocus(c.x, c.y, c.z);
  }

  private flightCam(dt: number) {
    const w = this.world, b = w.ballAt, s = this.round!.planet.scale, putt = this.shot.type === 'putt', o = this.orbit;
    // The player can swing the camera round the ball and pull it in or out.
    const dir = this.camDir.clone().applyAxisAngle(UP, o.yaw), moved = o.yaw !== 0 || o.pitch !== 0 || o.zoom !== 1;
    if (putt) {
      const gap = 3.1 * o.zoom;
      const to = b.clone().addScaledVector(dir, -gap * Math.cos(o.pitch * 0.8)).add(V(0, 1.5 * o.zoom + gap * Math.sin(o.pitch * 0.8), 0));
      if (this.t > 0.6 || moved) this.follow.lerp(to, ease(dt, moved ? 6 : 1.5));
      this.camAim.lerp(b.clone().addScaledVector(dir, 1), ease(dt, 4));
    } else if (this.t > 0.45 || moved) {
      const high = clamp(b.y - w.surface(b.x, b.z), 0, 60 * s);
      const gap = (5.5 + Math.min(high * 0.55, 16 * s)) * o.zoom;
      const to = b.clone().addScaledVector(dir, -gap * Math.cos(o.pitch)).add(V(0, 1.7 + high * 0.1 + gap * Math.sin(o.pitch), 0));
      this.follow.lerp(to, ease(dt, moved ? 6 : lerp(1.2, 4.2, smooth(0.45, 2, this.t))));
      this.camAim.lerp(b.clone().addScaledVector(dir, 2), ease(dt, 9));
    } else this.camAim.lerp(b, ease(dt, 5));
    this.follow.y = Math.max(this.follow.y, w.surface(this.follow.x, this.follow.z) + 1);
    w.camera.position.copy(this.follow);
    w.camera.lookAt(this.camAim);
    w.setFocus(b.x, b.y, b.z);
  }

  private playFlight(dt: number) {
    const o = this.outcome!.result, w = this.world, s = this.round!.planet.scale;
    const long = clamp(o.duration / 11, 1, 2.4);
    const rate = lerp(1, long, smooth(1.2, 3, this.t));
    const before = w.ballAt.clone();
    this.playT += dt * rate;
    const fr = Math.min(this.playT * 60, o.frames - 1), i = Math.floor(fr), j = Math.min(i + 1, o.frames - 1), u = fr - i, P = o.path;
    w.setBall(lerp(P[i * 3], P[j * 3], u), lerp(P[i * 3 + 1], P[j * 3 + 1], u), lerp(P[i * 3 + 2], P[j * 3 + 2], u));
    const b = w.ballAt;
    const mv = V(b.x - before.x, 0, b.z - before.z);
    if (mv.length() > 0.02 * dt * 60) this.camDir.lerp(mv.normalize(), ease(dt, 1.6)).normalize();
    if (before.distanceToSquared(b) > 0.0025) w.trail.push(b.x, b.y, b.z);
    const high = b.y - w.surface(b.x, b.z);
    w.trip = lerp(w.trip, clamp(high / (45 * s), 0, 1), ease(dt, 1.2));
    while (this.events.length && this.events[0].t <= this.playT) {
      const e = this.events.shift()!;
      switch (e.kind) {
        case 'bounce': this.audio.bounce(e.speed, e.surface); if (e.speed > 4) w.pulse(e.x, e.z, clamp(e.speed / 18, 0.25, 1)); break;
        case 'prop': this.audio.clang(e.speed); break;
        case 'well': this.audio.well(); break;
        case 'core': if (this.shownHp && e.core !== undefined && this.shownHp[e.core] > 0) { this.shownHp[e.core] = 0; this.bossBroke([e.core], e); } break;
        case 'shield': this.audio.clang(e.speed * 2); w.pulse(e.x, e.z, 0.6); break;
        case 'skip': this.audio.splash(true); w.pulse(e.x, e.z, 0.8); break;
        case 'splash': this.audio.splash(false); w.pulse(e.x, e.z, 1); break;
        case 'holed': {
          this.audio.holed(); w.pulse(e.x, e.z, 1.6);
          const r = this.round!;
          this.ui.toast(scoreName(r.player.strokes, r.def.par), `${r.player.strokes} on a par ${r.def.par}`, 3200);
          break;
        }
      }
    }
    this.ui.pin(distAuto(Math.hypot(b.x - this.round!.field.pin.x, b.z - this.round!.field.pin.z)));
    if (fr >= o.frames - 1) { w.setBall(o.end.x, o.end.y, o.end.z, o.outcome === 'rest'); this.settle(); }
  }

  update(dt: number) {
    const w = this.world, r = this.round;
    if (this.paused) dt = 0;
    this.t += dt;
    if (this.state !== 'loading') this.clock += dt;
    w.closeUp = this.state === 'aim' || this.state === 'swing' || (this.state === 'intro' && this.t > 8);
    // Hold to fast-forward: Space, or a press that stays still, while the ball is flying or settling.
    const flying = !this.paused && (this.state === 'flight' || this.state === 'settle');
    const held = flying && (this.ffKey || (!!this.ffPtr && !this.ffLook && performance.now() - this.ffPtr.at > 160));
    if (dt > 0 || !flying) this.ffK += ((held ? 1 : 0) - this.ffK) * (held ? ease(dt, 12) : flying ? ease(dt, 9) : 1);
    if (this.ffK < 0.005) this.ffK = 0;
    const sc = 1 + (Game.FF - 1) * this.ffK;
    this.ui.ff(flying && this.ffK > 0.3);
    if (held && this.ffK > 0.5) this.tut.ff = true;
    if (this.mode === 'tutorial' && r && !this.paused && this.state !== 'loading' && this.state !== 'menu' && this.state !== 'done') this.tutSync();
    if (r && this.state !== 'loading' && dt > 0) {
      // The tide moves once the ball has stopped, so the player sees it come in.
      if (this.state !== 'flight') w.setLiquid(r.field.liquid, dt);
      if (this.state !== 'flight') w.trip = lerp(w.trip, 0, ease(dt, 1));
      const base = this.baseFov;
      if (w.camera.fov !== base) { w.camera.fov = Math.abs(w.camera.fov - base) < 0.05 ? base : lerp(w.camera.fov, base, ease(dt, 6)); w.camera.updateProjectionMatrix(); }
      switch (this.state) {
        case 'intro': this.introCam(dt); w.golfer?.pose(0); break;
        case 'aim': {
          this.aimKeys(dt);
          this.previewAge += dt;
          // A full preview includes breathing vents, so it has to keep up with the clock.
          if (save.settings.assist === 'full' && r.field.vents.length && this.previewAge > 0.15) this.dirty = true;
          if (this.dirty) { this.dirty = false; this.previewAge = 0; this.shot.shapeMode = save.settings.shape; this.refreshHud(); this.refreshPreview(); this.placeGolfer(); }
          w.golfer?.pose(Math.sin(this.t * 1.4) * 0.04 * (this.shot.type === 'putt' ? 0.4 : 1));
          this.aimCam(dt);
          this.ui.meter(0, 0, null, 'ready');
          break;
        }
        case 'swing': {
          this.swing.update(dt);
          if (this.state !== 'swing') break;
          const g = this.shot.type === 'putt' ? 0.28 : shotType(this.shot.type).short ? 0.7 : 1;
          this.swingAngle = lerp(this.swingAngle, this.swing.angle * g, ease(dt, 26));
          w.golfer?.pose(this.swingAngle);
          this.aimCam(dt);
          this.ui.meter(this.swing.power, this.swing.drift, this.swing.phase === 'ring' ? this.swing.ring : null, this.swing.phase);
          const c = w.ballAt.clone().project(w.camera), ring = document.querySelector<HTMLElement>('#ring')!;
          ring.style.left = `${(c.x * 0.5 + 0.5) * 100}%`; ring.style.top = `${(-c.y * 0.5 + 0.5) * 100}%`;
          this.ui.prompt(this.swing.mode === 'mouse'
            ? (this.swing.phase === 'ready' ? `<span>${touch ? 'Touch and hold, pull down, then push up through the line' : 'Hold the left button, pull down, then push up through the line'}</span>${key('Esc', 'Back')}` : '')
            : this.swing.phase === 'ready' ? `${key('Space', 'Hold to charge')}${key('Esc', 'Back')}` : this.swing.phase === 'ring' ? key('Space', 'Strike as the ring closes') : '');
          break;
        }
        case 'flight': {
          this.t += dt * (sc - 1);
          this.ui.prompt((this.t > 0.8 && this.ffK < 0.3 ? key('Space', 'Hold to fast-forward') + tap('Hold the screen to fast-forward') : '') + (this.t > 1 && !this.orbit.yaw ? '<span>Drag to look around</span>' : '') + (this.canMulligan() ? key('M', 'Mulligan') : ''));
          const putt = this.shot.type === 'putt', reach = putt ? 0.5 * this.shot.power + 0.1 : 0.8 + 1.7 * Math.min(1, this.shot.power) * (shotType(this.shot.type).short ? 0.65 : 1);
          this.impact += dt * sc;
          const done = 1 - Math.exp(-this.impact * (putt ? 4 : 8));
          w.golfer?.pose(lerp(0, -reach, done), smooth(0.25, 0.8, this.impact) * (putt ? 0.4 : 1));
          this.playFlight(dt * sc);
          this.flightCam(dt * sc);
          break;
        }
        case 'settle':
          this.t += dt * (sc - 1);
          this.ui.prompt(this.canMulligan() ? key('M', 'Mulligan') : '');
          this.flightCam(dt * sc);
          w.trail.mat.uniforms.uOpacity.value *= 1 - ease(dt * sc, 0.9);
          if (this.t > (this.outcome!.result.outcome === 'holed' ? 2.6 : this.outcome!.penalty ? 2.4 : 1.7)) this.afterSettle();
          break;
        case 'done': {
          const pin = r.field.pin, a = this.t * 0.07, s = r.planet.scale;
          const to = V(pin.x + Math.sin(a) * 15 * s, 0, pin.z + Math.cos(a) * 15 * s);
          to.y = w.surface(to.x, to.z) + 4 * s;
          w.camera.position.lerp(to, ease(dt, 0.8));
          w.camera.position.y = Math.max(w.camera.position.y, w.surface(w.camera.position.x, w.camera.position.z) + 1.2);
          this.camAim.lerp(V(pin.x, pin.y + 2, pin.z), ease(dt, 1.5));
          w.camera.lookAt(this.camAim);
          break;
        }
      }
    }
    if (r?.boss && w.boss) {
      w.coreClock = this.state === 'flight' ? this.shot.clock + this.playT : this.clock;
      const hp = this.shownHp ?? r.hp;
      w.bossHp = hp;
      const b = this.bossDef!, broken = hp.filter((h) => h <= 0).length;
      this.ui.bossBar(['aim', 'swing', 'flight', 'settle'].includes(this.state) ? b.name : null, hp, r.boss.hp,
        broken === hp.length ? 'The green is open. Hole out' : `${broken} of 3 ${b.core[1]} broken. Hit a ball into each one`);
    } else this.ui.bossBar(null);
    const sp = dt > 0 ? Math.min(120, this.lastCam.distanceTo(w.camera.position) / dt) : 0;
    this.lastCam.copy(w.camera.position);
    this.audio.update(r && !w.showMap ? r.field.wind.speed : 0, w.showMap ? 0 : sp);
    w.render(dt, this.clock);
    if (w.showMap && this.ui.galaxy) this.ui.placeGalaxyLabels(w.map.galaxyLabels());
    if (w.showMap && this.ui.choosingPlanet) this.ui.placePinCard((pid, cid) => w.map.pinScreen(pid, cid));
    this.watchSpeed(dt);
  }

  /** 48° on wide screens. Tall phone screens open the vertical angle so the golfer, ball and target still fit across. */
  private get baseFov() {
    const a = innerWidth / innerHeight;
    return a >= 1 ? 48 : Math.min(72, (2 * Math.atan(Math.tan(24 * DEG) * 0.62 / a)) / DEG);
  }

  /** Suggest a lower setting once if the machine is clearly struggling. */
  private watchSpeed(dt: number) {
    if (this.slowFrames < 0 || dt === 0 || document.hidden || this.state !== 'aim') return;
    this.slowFrames = dt > 1 / 28 ? this.slowFrames + 1 : Math.max(0, this.slowFrames - 2);
    if (this.slowFrames > 150 && save.settings.quality !== 'low') { this.slowFrames = -1; this.ui.toast('Running slowly', 'Lower Graphics in Settings for smoother play', 5000); }
  }
}
