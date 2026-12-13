import * as THREE from 'three';
import { Audio } from './audio/audio';
import { bossFor, course } from './data/courses';
import { golfer } from './data/golfers';
import { planet } from './data/planets';
import { World } from './render/world';
import { LOOKS } from './render/atmo';
import { flatCarry, FULL_SIM, simulate, type SimEvent } from './sim/ball';
import { RUNS, type Leg } from './data/runs';
import { Gunnery, Motes, Race, type RaceEvent } from './transit';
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

type State = 'menu' | 'loading' | 'race' | 'intro' | 'aim' | 'swing' | 'flight' | 'settle' | 'fly' | 'done';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const ease = (dt: number, k: number) => 1 - Math.exp(-dt * k);
/** A keyboard hint. Touch screens have no keyboard, so they get none. */
const key = (k: string, t: string) => (touch ? '' : `<span><kbd>${k}</kbd>${t}</span>`);
/** A hint for touch screens only. */
const tap = (t: string) => (touch ? `<span>${t}</span>` : '');
const UP = new THREE.Vector3(0, 1, 0);
/** The softest swing that still counts as each shot type. Sets the short end of a club's range. */
const MIN_POWER: Record<ShotTypeId, number> = { full: 0.45, punch: 0.45, pitch: 0.25, spinner: 0.35, chip: 0.15, flop: 0.3, splash: 0.25, putt: 0.04 };
/** Motes collected in flight per Glimpse. */
const SIGNAL = 6;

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
  /** daily: today's official attempt. practice: today's hole again, unscored. course and boss: free play on an unlocked planet. */
  mode: 'daily' | 'practice' | 'course' | 'boss' = 'course';
  dailyKey = '';

  shot: ShotInput = { club: 'D', type: 'full', aim: 0, spin: 0, shape: 0, power: 1, face: 0, tempo: 0, shapeMode: 'execution', puttRange: 12, clock: 0 };
  private plan = 1;
  /** Where the player wants the ball to land, as a flat carry distance. Power is solved from it. */
  private planDist = 0;
  private zoom = 1;
  private orbit = { yaw: 0, pitch: 0, zoom: 1 };
  private surveyAnchor: THREE.Vector3 | null = null;
  private glimpse = { free: 1, bank: 0, on: false };
  /** Glimpses used on the official daily run so far. */
  private dailyGlimpses = 0;
  private signal = 0;
  private mullUsed = false;
  private lastSetup: { shot: ShotInput; planDist: number } | null = null;
  private motes: Motes | null = null;
  private race: Race | null = null;
  private gun: Gunnery | null = null;
  /** Boss core state as shown while a shot plays: a core breaks on screen when the ball reaches it. */
  private shownHp: number[] | null = null;
  private leg: Leg | null = null;
  private raceOver = 0;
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

  constructor(canvas: HTMLCanvasElement) {
    this.world = new World(canvas, save.settings.quality);
    this.ui = new UI({
      planet: (id) => { this.world.map.show(id); this.audio.ambience(LOOKS[id === 'vitrine' ? 'gallery' : 'lowtide'].tone, id === 'undertow'); },
      golferView: (id, x) => this.world.map.showGolfer(id, x),
      home: () => this.world.map.show('title'),
      start: (c, g, b) => void this.start(c, g, b), faceBoss: () => void this.faceBoss(),
      club: (s) => this.stepClub(s), type: (id) => this.setType(id),
      strike: (s, h) => { this.shot.spin = s; this.shot.shape = h; this.dirty = true; },
      address: () => this.address(), survey: () => this.cycleSurvey(), board: () => this.board(),
      glimpse: () => this.useGlimpse(), mulligan: () => this.mulligan(),
      resume: () => this.setPaused(false), quit: () => this.quit(), next: () => void this.next(),
      settings: () => this.applySettings(), sound: () => { this.audio.unlock(); this.audio.tick(); },
      daily: () => void this.startDaily(), practice: () => void this.startPractice(),
      pause: () => { if (!this.paused && ['aim', 'swing', 'fly', 'flight', 'intro', 'race', 'settle'].includes(this.state)) { if (this.state === 'swing') this.backOff(); this.setPaused(true); } },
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
    document.querySelector<HTMLElement>('#hud')!.dataset.flight = this.autoFly ? 'auto' : 'manual';
    this.dirty = true;
  }

  // Input

  private planetAt(canvas: HTMLCanvasElement, e: PointerEvent) {
    const r = canvas.getBoundingClientRect();
    return this.world.map.pick(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  }

  private mapDrag: { id: number; x: number; y: number; x0: number; y0: number; moved: boolean; t: number } | null = null;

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
    canvas.addEventListener('pointerdown', (e) => {
      if (e.cancelable && e.pointerType !== 'touch') e.preventDefault();
      this.audio.unlock();
      if (this.world.showMap && e.button === 0 && this.mapSpinAllowed()) {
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
      if (this.state === 'race') { this.fire(); return; }
      if (this.state === 'fly' && this.gun) { this.fireGun(); return; }
      if (this.state === 'swing') this.swing.down(e.clientX, e.clientY, e.timeStamp);
      else {
        this.drag = { x: e.clientX, y: e.clientY };
        // The survey camera holds still while the target is being placed, so the ring stays under the pointer.
        if (this.state === 'aim' && this.survey) { this.surveyAnchor ??= this.camAim.clone(); this.dragTo(e.clientX, e.clientY); }
      }
    });
    canvas.addEventListener('pointermove', (e) => {
      if (this.mapDrag && e.pointerId === this.mapDrag.id && this.world.showMap) { this.dragMap(e); return; }
      if (this.ui.choosingPlanet) {
        const id = this.planetAt(canvas, e);
        canvas.style.cursor = id && id !== this.ui.choosingPlanet ? 'pointer' : '';
        return;
      }
      if (canvas.style.cursor) canvas.style.cursor = '';
      if (this.paused) return;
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
      if (this.survey) { this.dragTo(e.clientX, e.clientY); return; }
      // Sideways turns the aim; up and down moves the target further or closer within the club's range.
      const fine = e.shiftKey ? 0.2 : 1;
      this.shot.aim += dx * 0.0022 * fine * (this.shot.type === 'putt' ? 0.55 : 1);
      this.planDist *= Math.exp(-dy * 0.004 * fine);
      this.replan();
    });
    const end = (e: PointerEvent) => {
      if (this.mapDrag && e.pointerId === this.mapDrag.id) {
        const d = this.mapDrag; this.mapDrag = null;
        if (!d.moved && this.ui.choosingPlanet && e.type === 'pointerup') {
          const id = this.planetAt(canvas, e);
          if (id) this.ui.pickPlanet(id);
        }
        this.world.map.releaseSpin();
        return;
      }
      this.drag = null; if (this.state === 'swing') this.swing.up();
    };
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      if (this.paused) return;
      const z = Math.exp(clamp(e.deltaY, -120, 120) * 0.0015);
      if (this.state === 'aim' && (e.ctrlKey || this.survey)) this.zoom = clamp(this.zoom * z, 0.3, 3);
      else if (this.state === 'aim') this.stepClub(e.deltaY > 0 ? 1 : -1);
      else if (this.state === 'flight' || this.state === 'settle') this.orbit.zoom = clamp(this.orbit.zoom * z, 0.35, 3);
    }, { passive: false });
    addEventListener('keydown', (e) => this.keyDown(e));
    addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
      if (e.code === 'Space' && this.state === 'swing') this.swing.up();
    });
    addEventListener('blur', () => { this.keys.clear(); this.drag = null; if (this.state === 'swing') this.swing.up(); });
  }

  private keyDown(e: KeyboardEvent) {
    this.audio.unlock();
    if (e.code === 'Escape') {
      if (this.ui.modalOpen) this.ui.closeModal();
      else if (this.paused) this.setPaused(false);
      else if (this.state === 'swing') this.backOff();
      else if (this.state === 'aim' && this.survey) this.survey = 0;
      else if (['aim', 'fly', 'flight', 'intro', 'race', 'settle'].includes(this.state)) this.setPaused(true);
      return;
    }
    // Menus use normal keyboard navigation.
    if (this.ui.open || this.ui.modalOpen) return;
    if (['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
    if (e.repeat) return;
    this.keys.add(e.code);
    if (this.state === 'intro' && (e.code === 'Space' || e.code === 'Enter')) { this.toAim(); return; }
    if (this.state === 'swing' && e.code === 'Space') { this.swing.press(); return; }
    if (this.state === 'race') {
      if (e.code === 'KeyT') this.skipRace();
      else if (e.code === 'KeyF') this.fire();
      return;
    }
    if (e.code === 'KeyM') { this.mulligan(); return; }
    if (this.state === 'fly') {
      if (e.code === 'KeyF' && this.gun) { this.fireGun(); return; }
      if (e.code === 'KeyT' || (e.code === 'KeyE' && this.atBall())) this.toAim();
      return;
    }
    if (this.state !== 'aim') return;
    switch (e.code) {
      case 'Space': case 'Enter': this.address(); break;
      case 'KeyQ': this.stepClub(-1); break;
      case 'KeyE': this.stepClub(1); break;
      case 'Tab': { const i = this.types.indexOf(this.shot.type); this.setType(this.types[(i + (e.shiftKey ? this.types.length - 1 : 1)) % this.types.length]); break; }
      case 'KeyR': this.shot.spin = this.shot.shape = 0; this.dirty = true; break;
      case 'KeyV': this.cycleSurvey(); break;
      case 'KeyB': this.board(); break;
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
  /** After a shot, jump straight to the ball instead of flying the ship there. Always on touch screens. */
  private get autoFly() { return touch || save.settings.flight !== 'manual'; }

  private async start(courseId: string, golferId: string, boss = false) {
    this.mode = boss ? 'boss' : 'course';
    const c = course(courseId);
    this.round = new Round(c, planet(c.planet), [golfer(golferId)], boss ? [bossFor(c.planet).hole] : undefined);
    this.round.gimme = save.settings.gimmes ? GIMME : 0;
    this.glimpse.bank = 0;
    this.signal = 0;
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
    this.glimpse.bank = 0;
    this.signal = 0;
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
    this.glimpse.bank = 0;
    this.signal = 0;
    await this.load(true);
  }

  private get dailyLabel() { return this.mode === 'daily' ? `Daily #${dailyChallenge(this.dailyKey).dayNumber}` : 'Practice'; }

  private async load(far: boolean) {
    const r = this.round!, w = this.world;
    this.state = 'loading';
    this.ui.clear();
    this.ui.mode('none');
    this.ui.prompt('');
    this.ui.hush();
    this.audio.warp();
    this.ui.transit(r.def.name, r.boss ? `${r.planet.name}. Boss battle, par ${r.def.par}` : this.mode === 'daily' || this.mode === 'practice' ? `${this.dailyLabel}. ${r.planet.name} · ${r.course.name}, hole ${r.course.holes.indexOf(r.def) + 1}` : `${r.planet.name}. ${r.course.name}, hole ${r.hole + 1} of ${r.holes.length}`);
    this.gun?.dispose();
    this.gun = null;
    const t0 = performance.now(), span = far ? 900 : 500;
    await this.tween(span, (k) => { w.warp = k; });
    try {
      await w.loadHole(r.field, r.def.look ?? r.course.id, r.player.golfer, r.course.host, r.boss ? bossFor(r.planet.id) : undefined);
      if (r.boss) {
        this.gun = new Gunnery(r.planet.scale, 30 + 16 * r.planet.scale, bossFor(r.planet.id).coreCol, (x, z) => w.surface(x, z));
        w.scene.add(this.gun.group);
      }
    } catch (e) {
      console.error(e);
      this.ui.toast('This hole failed to load', 'Try a lower graphics setting', 6000);
      w.warp = 0; this.ui.transit('', '');
      this.quit();
      return;
    }
    const left = (far ? 3600 : 2400) - (performance.now() - t0);
    if (left > 0) await this.tween(left, () => {});
    w.showMap = false;
    this.audio.ambience(w.look.tone, r.planet.id === 'undertow');
    this.clock = 0;
    this.outcome = null;
    this.swing.wide = r.player.golfer.id === 'wren' ? 1.25 : 1;
    const b = r.field.tee;
    w.setBall(b.x, b.y + 0.0213, b.z);
    w.ship.park(-7, w.surface(-7, 6) + 1.6, 6, -0.5);
    w.trail.clear();
    w.setRead(0);
    w.setTarget(0, 0, 1, 0);
    this.glimpse.free = 1;
    this.glimpse.on = false;
    this.mullUsed = false;
    this.lastSetup = null;
    this.setup();
    this.ui.transit('', '');
    const leg = RUNS[r.course.id]?.legs[r.hole - 1];
    if (this.mode === 'daily' || this.mode === 'practice') {
      // Straight to the ball: no flyover, no race. A resumed daily picks up where its log left off.
      const p = r.player.pos;
      if (r.player.strokes) w.setBall(p.x, r.field.height(p.x, p.z) + 0.0213, p.z);
      const last = r.log[r.log.length - 1];
      if (last) this.clock = last.input.clock + 1;
      this.toAim();
      if (!this.ui.modalOpen) this.ui.say(r.course.host.name, r.def.intro, 6000);
    } else if (!far && leg && save.settings.transit === 'race' && !touch) this.beginRace(leg);
    else {
      this.state = 'intro';
      this.t = 0;
      this.introCam(0);
      this.ui.say(r.course.host.name, r.def.intro, 0);
      this.ui.prompt(key('Space', 'Skip to the tee') + tap('Tap to skip to the tee'));
    }
    void this.tween(700, (k) => { w.warp = 1 - k; });
  }

  // The run between holes

  private beginRace(leg: Leg) {
    const r = this.round!, w = this.world, h = r.course.host;
    this.race = new Race(r.field, (x, z) => w.surface(x, z), h.accent, h.coat, w.look.glow);
    w.scene.add(this.race.group);
    const st = this.race.start;
    w.ship.park(st.p.x, st.p.y, st.p.z, st.yaw);
    this.camDir.set(-Math.sin(st.yaw), 0, -Math.cos(st.yaw));
    if (w.host) w.host.root.visible = false;
    if (w.golfer) w.golfer.root.visible = false;
    this.leg = leg;
    this.raceOver = 0;
    this.state = 'race';
    this.t = 0;
    this.ui.mode('race');
    this.ui.prompt('');
    this.ui.say(h.name, leg.before, 9000);
  }

  private fire() {
    if (this.state === 'race' && this.race?.fire(this.world.ship)) this.audio.zap(true);
  }

  private raceStep(dt: number) {
    const race = this.race!, w = this.world, s = w.ship, r = this.round!, run = RUNS[r.course.id];
    const k = (c: string) => (this.keys.has(c) ? 1 : 0);
    const inp = race.input({
      fwd: Math.max(k('KeyW'), k('ArrowUp')) - Math.max(k('KeyS'), k('ArrowDown')), turn: Math.max(k('KeyD'), k('ArrowRight')) - Math.max(k('KeyA'), k('ArrowLeft')),
      lift: k('Space') - k('KeyC'), boost: !!(k('ShiftLeft') || k('ShiftRight')),
    }, dt);
    s.fly(dt, inp, race.top, (x, z) => w.surface(x, z));
    for (const e of race.update(dt, this.clock, s) as RaceEvent[]) {
      switch (e) {
        case 'count': this.audio.tick(); this.ui.toast(String(Math.ceil(-race.time)), '', 700); break;
        case 'go': this.audio.tick(true); this.ui.toast('Go', '', 700); break;
        case 'gate': this.audio.chime(); break;
        case 'miss': this.ui.toast('Missed gate', 'Two seconds added', 1000); break;
        case 'crash': this.audio.clang(40); this.ui.toast('Hit', 'Speed lost', 700); break;
        case 'shatter': this.audio.splash(true); break;
        case 'enemyFire': this.audio.zap(false); break;
        case 'stunRival': this.audio.well(); this.ui.toast(`${r.course.host.name} stunned`, '', 900); break;
        case 'stunned': this.audio.clang(25); this.ui.toast('Stunned', '', 800); break;
        case 'finish': this.endRace(); break;
      }
    }
    this.chaseCam(dt, race.top);
    const st = race.standing;
    const gap = st.gap < 3 ? 'Level' : `${st.ahead ? 'Leading' : 'Behind'} by ${dist(st.gap)}`;
    this.ui.race(race.finished ? (race.finished.won ? 'You win' : `${r.course.host.name} wins`) : race.time < 0 ? (race.time < -3 ? 'Get ready' : String(Math.ceil(-race.time))) : gap,
      `Gate ${st.gate} of ${st.gates}${race.penalty ? `, +${race.penalty} s` : ''}`, race.energy,
      `${run.weapon}: F or click. Boost: Shift. Climb: Space. Break the ${run.obstacle}. T skips the run`);
    if (race.finished) {
      this.raceOver += dt;
      if (this.raceOver > 2.6) this.toTee();
    }
  }

  private endRace() {
    const race = this.race!, f = race.finished!, h = this.round!.course.host;
    const times = `${f.mine.toFixed(1)} s against ${f.theirs.toFixed(1)} s`;
    if (f.won) { this.glimpse.bank++; this.audio.holed(); this.ui.toast('You win the run', `${times}. One Glimpse banked`, 3400); }
    else this.ui.toast(`${h.name} wins the run`, times, 3000);
    this.ui.say(h.name, f.won ? this.leg!.win : this.leg!.lose, 6500);
  }

  private skipRace() {
    if (this.state !== 'race') return;
    this.ui.hush();
    this.toTee();
  }

  // The boss

  private get bossDef() { return this.round?.boss ? bossFor(this.round.planet.id) : null; }
  private bossLine(kind: 'crack' | 'broken' | 'hit') { const l = this.bossDef!.lines[kind]; return l[Math.floor(Math.random() * l.length)]; }

  private fireGun() {
    const r = this.round, w = this.world;
    if (!r || !this.gun || !w.boss || this.state !== 'fly') return;
    if (this.gun.fire(w.ship, w.boss.targets(this.clock, r.hp))) this.audio.zap(true);
  }

  /** The gun reached a core: the rules decide whether it counts. */
  private gunHit(core: number) {
    const r = this.round!, b = this.bossDef!, res = r.crack(core);
    if (res === null) { this.ui.toast('It reseals', `The gun can crack each ${b.core[0]} once per stroke`, 1500); this.audio.clang(10); return; }
    this.audio.well();
    if (res === 'cracked') {
      this.ui.toast(`${b.core[0][0].toUpperCase()}${b.core[0].slice(1)} cracked`, `${r.hp[core]} more ${r.hp[core] === 1 ? 'hit' : 'hits'}, or one ball`, 1600);
      if (Math.random() < 0.5) this.ui.say(b.name, this.bossLine('crack'), 2600);
    } else this.bossBroke([core]);
  }

  /** Cores broke, by ball or gun: the hole moves on a phase. */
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

  /** Ends the run: the host is waiting at the tee, as on an ordinary arrival. */
  private toTee() {
    const w = this.world, r = this.round!, hole = r.hole;
    this.race?.dispose();
    this.race = null;
    w.ship.park(-7, w.surface(-7, 6) + 1.6, 6, -0.5);
    if (w.host) w.host.root.visible = true;
    this.state = 'intro';
    this.t = 8.5;
    this.ui.mode('none');
    this.ui.prompt(key('Space', 'Step up to the ball') + tap('Tap to step up to the ball'));
    const said = !!this.leg && this.raceOver > 0;
    setTimeout(() => { if (this.round === r && r.hole === hole && this.state === 'intro') this.ui.say(r.course.host.name, r.def.intro, 0); }, said ? 5200 : 300);
    this.leg = null;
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

  private toAim(keep = false) {
    if (!this.round) return;
    this.motes?.dispose();
    this.motes = null;
    this.state = 'aim';
    this.t = 0;
    this.survey = 0;
    this.pitch = 0;
    this.zoom = 1;
    this.drag = null;
    if (!keep) this.ui.hush();
    this.ui.prompt('');
    if (keep && this.lastSetup) { this.shot = { ...this.lastSetup.shot }; this.planDist = this.lastSetup.planDist; this.replan(); } else this.setup();
    this.placeGolfer();
    const p = this.round.player.pos, r = V(Math.cos(this.shot.aim), 0, Math.sin(this.shot.aim));
    const sx = p.x - r.x * 7 - Math.sin(this.shot.aim) * 5, sz = p.z - r.z * 7 + Math.cos(this.shot.aim) * 5;
    this.world.ship.park(sx, this.world.surface(sx, sz) + 1.6, sz, -this.shot.aim + 0.35);
    this.aimCam(1, true);
    this.ui.mode('aim');
    if (!save.seenHelp) { save.seenHelp = true; persist(); this.ui.controls(); }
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

  private get glimpses() { return this.glimpse.free + this.glimpse.bank; }

  /** Shows where a perfect strike with this setup comes to rest, for this stroke only. */
  private useGlimpse() {
    if (this.state !== 'aim' || this.glimpse.on) return;
    if (save.settings.assist === 'full') { this.ui.toast('Full preview is on', 'Every shot already shows where it stops', 1800); return; }
    if (this.glimpse.free) this.glimpse.free--;
    else if (this.glimpse.bank) this.glimpse.bank--;
    else { this.ui.toast('No Glimpse left', 'Collect signal in flight or win a run between holes', 2200); return; }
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

  private canMulligan() {
    const m = save.settings.mulligans, r = this.round;
    if (this.mode === 'daily') return false;
    if (!r || m === 'off' || (m === 'hole' && this.mullUsed) || !r.canUndo || !this.lastSetup) return false;
    if (this.outcome?.finished && this.state !== 'aim') return false;
    return ['aim', 'flight', 'settle', 'fly'].includes(this.state);
  }

  /** Takes the last stroke back, setup and all. */
  private mulligan() {
    if (!this.canMulligan()) return;
    const r = this.round!, w = this.world;
    const phase = r.field.phase;
    this.shownHp = null;
    r.undo();
    if (r.field.phase !== phase) this.world.rebuildHazards();
    this.mullUsed = true;
    this.outcome = null;
    this.events = [];
    w.trail.clear();
    const p = r.player.pos;
    w.setBall(p.x, r.field.height(p.x, p.z) + 0.0213, p.z);
    this.audio.warp();
    this.ui.toast('Mulligan', save.settings.mulligans === 'hole' ? 'That one never happened. No more on this hole' : 'That one never happened', 1800);
    this.toAim(true);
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

  private board() {
    if (this.state !== 'aim') return;
    this.startFlight(false);
  }

  private startFlight(signal: boolean) {
    this.state = 'fly';
    this.t = 0;
    this.ui.mode('fly');
    this.world.preview.clear();
    this.world.setTarget(0, 0, 1, 0);
    // Reading the green from the air is part of the point of flying.
    this.world.setRead(1);
    if (this.world.golfer) this.world.golfer.root.visible = false;
    const s = this.world.ship, r = this.round!, p = r.player.pos;
    s.yaw = Math.atan2(-(p.x - s.root.position.x), -(p.z - s.root.position.z));
    this.camDir.set(-Math.sin(s.yaw), 0, -Math.cos(s.yaw));
    this.motes?.dispose();
    this.motes = null;
    if (signal) {
      const w = this.world;
      this.motes = new Motes(s.root.position, p, (x, z) => w.surface(x, z), r.planet.scale, w.look.lamp, r.def.seed + r.player.strokes * 13);
      w.scene.add(this.motes.group);
    }
  }
  private atBall() { const p = this.round!.player.pos, s = this.world.ship.root.position; return Math.hypot(p.x - s.x, p.z - s.z) < 13; }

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
    this.lastSetup = { shot: { ...this.shot }, planDist: this.planDist };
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
    else if (o.washed) this.ui.toast('The tide took your lie', 'Moved to dry ground, no penalty');
    else this.ui.toast(distAuto(res.total), this.shot.type === 'putt' ? `${distAuto(r.distance())} to the cup` : `${r.planet.surfaces[r.player.lie].label}. ${distAuto(r.distance())} to the pin`, 2200);
  }

  private afterSettle() {
    const o = this.outcome!, r = this.round!, p = r.player;
    if (o.finished) { this.finishHole(); return; }
    const y = r.field.height(p.pos.x, p.pos.z) + 0.0213;
    this.world.setBall(p.pos.x, y, p.pos.z);
    const moved = Math.hypot(p.pos.x - this.strokeBall.x, p.pos.z - this.strokeBall.z);
    const far = moved > 42 * r.planet.scale;
    if (far && !this.autoFly) { this.startFlight(true); return; }
    if (far) {
      // Auto flight: a short warp straight to the ball, so a hole can be finished without the keyboard.
      this.audio.warp();
      void this.tween(520, (k) => { this.world.warp = Math.sin(k * Math.PI) * 0.45; });
    }
    this.toAim();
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
      const b = bossFor(planetId), me = r.players[0].card[r.hole], won = this.outcome?.pickedUp === false;
      const record = won && (!seen?.score || me < seen.score);
      save.boss[planetId] = { open: true, via: seen?.via ?? r.course.id, score: record ? me : seen?.score };
      persist();
      this.ui.bossSummary(r, won ? `${b.name} is beaten` : `${b.name} holds`, won ? b.lines.win : b.lines.lose, record);
      return;
    }
    save.boss[planetId] = { ...seen, open: true, via: r.course.id };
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
    r.addHole(bossFor(r.planet.id).hole);
    r.nextHole();
    await this.load(false);
  }

  private quit() {
    const id = this.round?.course.planet ?? 'vitrine', daily = this.mode === 'daily' || this.mode === 'practice' || !this.round;
    this.mode = 'course';
    this.paused = false;
    this.swing.disarm();
    this.race?.dispose(); this.race = null;
    this.motes?.dispose(); this.motes = null;
    this.gun?.dispose(); this.gun = null;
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
    if (v) this.ui.pause(this.mode); else this.ui.clear();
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
    const look = this.state === 'fly' ? -this.world.ship.yaw : s.aim;
    this.ui.hud({
      hole: r.boss ? r.def.name : `${r.course.holes.indexOf(r.def) + 1}. ${r.def.name}`, course: r.boss ? 'Boss battle' : this.mode === 'daily' || this.mode === 'practice' ? this.dailyLabel : r.course.name, par: r.def.par, stroke: p.strokes + 1, score: played.length ? `Round ${toPar(done)}` : '',
      pin: distAuto(d), rise: Math.abs(rise) < 0.05 ? 'Level' : `${dist(Math.abs(rise), Math.abs(rise) < 10 ? 1 : 0)} ${rise > 0 ? 'up' : 'down'}`,
      windSpeed: `${f.wind.speed} m/s`, windAngle: r.def.wind[1] - look / DEG, gravity: `${(r.planet.gravity / 9.81).toFixed(2)} g`,
      lie: r.planet.surfaces[p.lie].label, club: s.club, clubName: putt ? 'Putter' : club(s.club).name,
      carry: this.rangeText(), types: this.types, type: s.type, spin: s.spin, shape: s.shape,
      plan: this.plan, putting: putt, note: shotType(s.type).note,
      glimpses: save.settings.assist === 'full' ? null : this.glimpses, glimpseOn: this.glimpse.on, mulligan: this.canMulligan(),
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
    const rate = this.keys.has('KeyF') ? 5 : lerp(1, long, smooth(1.2, 3, this.t));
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

  private flyShip(dt: number) {
    const k = (c: string) => (this.keys.has(c) ? 1 : 0), w = this.world, s = w.ship, r = this.round!, p = r.player.pos;
    const shaken = this.gun && this.gun.stunned > 0 ? 0.35 : 1;
    s.fly(dt, {
      fwd: (Math.max(k('KeyW'), k('ArrowUp')) - Math.max(k('KeyS'), k('ArrowDown'))) * shaken, turn: (Math.max(k('KeyD'), k('ArrowRight')) - Math.max(k('KeyA'), k('ArrowLeft'))) * shaken,
      lift: k('Space') - k('KeyC'), boost: shaken === 1 && !!(k('ShiftLeft') || k('ShiftRight')),
    }, 30 + 16 * r.planet.scale, (x, z) => w.surface(x, z));
    if (this.gun && w.boss) {
      for (const e of this.gun.update(dt, s, w.boss.targets(this.clock, r.hp))) {
        if (e.kind === 'core') this.gunHit(e.core);
        else if (e.kind === 'enemyFire') this.audio.zap(false);
        else if (e.kind === 'stunned') { this.audio.clang(25); this.ui.toast('Hit', 'Controls shaken', 800); if (Math.random() < 0.4) this.ui.say(this.bossDef!.name, this.bossLine('hit'), 2400); }
      }
    }
    const q = s.root.position, limit = r.field.oob * 2.2, bd = r.field.bounds;
    q.x = clamp(q.x, bd.x0 - limit, bd.x1 + limit); q.z = clamp(q.z, bd.z0 - limit, bd.z1 + limit);
    q.y = Math.min(q.y, 130 * r.planet.scale);
    this.chaseCam(dt, 30 + 16 * r.planet.scale);
    if (this.motes) {
      const got = this.motes.update(dt, this.world.time, q);
      if (got) {
        this.signal += got;
        this.audio.chime();
        if (this.signal >= SIGNAL) { this.signal -= SIGNAL; this.glimpse.bank++; this.ui.toast('Glimpse charged', 'Use it with G when aiming', 2000); }
      }
    }
    // The ball marks itself with the landing ring so it can be found from the air.
    w.setTarget(p.x, p.z, 3 + Math.sin(this.t * 3) * 0.4, 1.6);
    const away = Math.hypot(p.x - q.x, p.z - q.z);
    const rel = Math.atan2(p.x - q.x, -(p.z - q.z)) + s.yaw, side = Math.sin(rel), ahead = Math.cos(rel) > 0.94;
    const sig = this.motes ? `<span>Signal ${this.signal} of ${SIGNAL}</span>` : '';
    this.ui.prompt(sig + (this.gun && !r.field.cupOpen ? key('F', 'Fire') : '') + (this.atBall() ? key('E', 'Step out') : `<span>Ball ${dist(away)} ${ahead ? 'ahead' : side > 0 ? 'to the right' : 'to the left'}</span>${key('W A S D', 'Fly')}${key('Shift', 'Boost')}`) + (this.atBall() ? '' : key('T', 'Skip to ball')) + (this.canMulligan() ? key('M', 'Mulligan') : ''));
  }

  /** Behind and above the ship, widening with speed. */
  private chaseCam(dt: number, top: number) {
    const w = this.world, s = w.ship, q = s.root.position;
    const f = V(-Math.sin(s.yaw), 0, -Math.cos(s.yaw)), v = s.vel.length();
    this.camDir.lerp(f, ease(dt, 3.2)).normalize();
    const pos = q.clone().addScaledVector(this.camDir, -(7.6 + v * 0.035)).add(V(0, 2.7, 0));
    pos.y = Math.max(pos.y, w.surface(pos.x, pos.z) + 1);
    w.camera.position.lerp(pos, this.t < 0.05 ? 1 : ease(dt, 11));
    this.camAim.copy(q).addScaledVector(f, 9).add(V(0, 0.9, 0));
    w.camera.lookAt(this.camAim);
    const fov = this.baseFov + clamp((v / top) * 7, 0, 16);
    w.camera.fov = lerp(w.camera.fov, fov, ease(dt, 3));
    w.camera.updateProjectionMatrix();
    w.setFocus(q.x, q.y, q.z);
  }

  update(dt: number) {
    const w = this.world, r = this.round;
    if (this.paused) dt = 0;
    this.t += dt;
    if (this.state !== 'loading') this.clock += dt;
    w.closeUp = this.state === 'aim' || this.state === 'swing' || (this.state === 'intro' && this.t > 8);
    if (r && this.state !== 'loading' && dt > 0) {
      // The tide moves once the ball has stopped, so the player sees it come in.
      if (this.state !== 'flight') w.setLiquid(r.field.liquid, dt);
      if (this.state !== 'flight') w.trip = lerp(w.trip, 0, ease(dt, 1));
      const base = this.baseFov;
      if (this.state !== 'fly' && this.state !== 'race' && w.camera.fov !== base) { w.camera.fov = Math.abs(w.camera.fov - base) < 0.05 ? base : lerp(w.camera.fov, base, ease(dt, 6)); w.camera.updateProjectionMatrix(); }
      switch (this.state) {
        case 'race': this.raceStep(dt); break;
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
          this.ui.prompt((this.t > 2.5 && this.outcome!.result.duration > 6 ? key('F', 'Hold to speed up') : '') + (this.t > 1 && !this.orbit.yaw ? '<span>Drag to look around</span>' : '') + (this.canMulligan() ? key('M', 'Mulligan') : ''));
          const putt = this.shot.type === 'putt', reach = putt ? 0.5 * this.shot.power + 0.1 : 0.8 + 1.7 * Math.min(1, this.shot.power) * (shotType(this.shot.type).short ? 0.65 : 1);
          this.impact += dt;
          const done = 1 - Math.exp(-this.impact * (putt ? 4 : 8));
          w.golfer?.pose(lerp(0, -reach, done), smooth(0.25, 0.8, this.impact) * (putt ? 0.4 : 1));
          this.playFlight(dt);
          this.flightCam(dt);
          break;
        }
        case 'settle':
          this.ui.prompt(this.canMulligan() ? key('M', 'Mulligan') : '');
          this.flightCam(dt);
          w.trail.mat.uniforms.uOpacity.value *= 1 - ease(dt, 0.9);
          if (this.t > (this.outcome!.result.outcome === 'holed' ? 2.6 : this.outcome!.penalty ? 2.4 : 1.7)) this.afterSettle();
          break;
        case 'fly': this.refreshWhileFlying(dt); this.flyShip(dt); break;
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
      this.ui.bossBar(['aim', 'swing', 'flight', 'settle', 'fly'].includes(this.state) ? b.name : null, hp, r.boss.hp,
        broken === hp.length ? 'The green is open. Hole out' : `${broken} of 3 ${b.core[1]} broken. A ball breaks one; the gun cracks one per stroke`);
    } else this.ui.bossBar(null);
    const sp = dt > 0 ? Math.min(120, this.lastCam.distanceTo(w.camera.position) / dt) : 0;
    this.lastCam.copy(w.camera.position);
    this.audio.update(r && !w.showMap ? r.field.wind.speed : 0, w.showMap ? 0 : sp, w.ship.thrust, (this.state === 'fly' || this.state === 'race') && !this.paused);
    w.render(dt, this.clock);
    this.watchSpeed(dt);
  }

  /** 48° on wide screens. Tall phone screens open the vertical angle so the golfer, ball and target still fit across. */
  private get baseFov() {
    const a = innerWidth / innerHeight;
    return a >= 1 ? 48 : Math.min(72, (2 * Math.atan(Math.tan(24 * DEG) * 0.62 / a)) / DEG);
  }

  private hudAge = 0;
  private refreshWhileFlying(dt: number) { this.hudAge += dt; if (this.hudAge > 0.15) { this.hudAge = 0; this.refreshHud(); } }

  /** Suggest a lower setting once if the machine is clearly struggling. */
  private watchSpeed(dt: number) {
    if (this.slowFrames < 0 || dt === 0 || document.hidden || !['aim', 'fly', 'race'].includes(this.state)) return;
    this.slowFrames = dt > 1 / 28 ? this.slowFrames + 1 : Math.max(0, this.slowFrames - 2);
    if (this.slowFrames > 150 && save.settings.quality !== 'low') { this.slowFrames = -1; this.ui.toast('Running slowly', 'Lower Graphics in Settings for smoother play', 5000); }
  }
}
