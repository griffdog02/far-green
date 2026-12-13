import { bossFor, COURSES } from '../data/courses';
import { GOLFERS } from '../data/golfers';
import { PLANETS, planet } from '../data/planets';
import type { Round } from '../sim/round';
import { toPar } from '../sim/round';
import type { ShotTypeId } from '../sim/shots';
import { shotType } from '../sim/shots';
import { bossCard, scorecard } from './scorecard';
import type { CourseDef } from '../sim/types';
import { dist, persist, save, type Settings } from '../store';
import { touch } from '../device';
import { dailyChallenge, dateKey, formatScorecard, MARK_GLYPH, MARK_LABEL, msUntilNextDaily, scoreLine, streakFrom } from '../sim/daily';
import { canPlayCourse, grantFullPass, grantPlanet, ownsFullPass, ownsPlanet, PREVIEW_STORE, PRICES, revokeAll } from '../entitlements';
import { leaderboard } from '../net/leaderboard';

/** What the tutorial card shows. The steps themselves live in data/tutorial.ts. */
export interface TutInfo { n: number; total: number; title: string; text: string; done: boolean; settings: boolean; canNext: boolean; canBack: boolean }

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const clockText = (ms: number) => { const s = Math.floor(ms / 1000); return `${Math.floor(s / 3600)}h ${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}m ${String(s % 60).padStart(2, '0')}s`; };
const hms = (ms: number) => { const s = Math.floor(ms / 1000); return [Math.floor(s / 3600), Math.floor((s % 3600) / 60), s % 60].map((n) => String(n).padStart(2, '0')).join(':'); };
/** Average of every finished daily against its par: E, minus 0.5, +1.3, or a dash before the first one. */
const dailyAvg = () => {
  const done = Object.values(save.daily).filter((r) => r.status === 'done' && r.strokes !== undefined && r.par !== undefined);
  if (!done.length) return '—';
  const avg = done.reduce((a, r) => a + (r.strokes! - r.par!), 0) / done.length, x = Math.round(avg * 10) / 10;
  return x === 0 ? 'E' : x > 0 ? `+${x.toFixed(1)}` : `−${(-x).toFixed(1)}`;
};
const doneDays = () => Object.entries(save.daily).filter(([, r]) => r.status === 'done').map(([k]) => k);
const streakNow = () => streakFrom(doneDays(), dateKey());
const gravity = (g: number) => `${(g / 9.81).toFixed(2)} g`;

/** Shown on the title screen, so it is easy to tell which build is live. Keep in step with package.json. */
const VERSION = '0.4.0';
const ARROW = '<svg class="arw" viewBox="0 0 16 16" aria-hidden="true"><path d="M2 8h11M9 4l4 4-4 4"/></svg>';
const ICON = {
  planets: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4.5"/><ellipse cx="12" cy="12" rx="10" ry="3.6" transform="rotate(-20 12 12)"/></svg>',
  help: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9.2 9.3a2.9 2.9 0 1 1 4 2.7c-.8.4-1.2 1-1.2 1.9v.6M12 17.6v.2"/><rect x="3" y="3" width="18" height="18" rx="1"/></svg>',
  settings: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/></svg>',
  account: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8.5" r="3.7"/><path d="M4.5 20c1.2-3.6 4-5.3 7.5-5.3s6.3 1.7 7.5 5.3"/></svg>',
};
/** Shared orbit top bar: wordmark (or a back control), optional chips, icon triggers. */
const topBar = (chips: string, lead = '') => `<header class="fg-top">
  ${lead || '<span class="fg-mark" aria-label="Far Green"><svg viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="5.2"/><ellipse cx="16" cy="16" rx="14" ry="5" transform="rotate(-24 16 16)"/><path d="M27.5 6.5v3M26 8h3"/></svg><span>FAR GREEN</span></span>'}
  <div class="fg-chips">${chips}</div>
  <nav class="fg-icons"><button class="ico" data-do="planets" aria-label="Planets" title="Planets">${ICON.planets}</button><button class="ico" data-do="controls" aria-label="Controls" title="Controls">${ICON.help}</button><button class="ico" data-do="settings" aria-label="Settings" title="Settings">${ICON.settings}</button><button class="ico" data-do="account" aria-label="Account" title="Account">${ICON.account}</button></nav>
</header>`;
const $ = <T extends HTMLElement>(s: string) => document.querySelector(s) as T;
const total = (a: number[]) => a.reduce((x, y) => x + y, 0);
const coursePar = (c: CourseDef) => total(c.holes.map((h) => h.par));
const hostScore = (c: CourseDef) => total(c.holes.map((h) => h.rival));

export interface HudState {
  hole: string; par: number; stroke: number; score: string; course: string;
  pin: string; rise: string; windSpeed: string; windAngle: number; gravity: string;
  lie: string; club: string; clubName: string; carry: string;
  types: ShotTypeId[]; type: ShotTypeId; spin: number; shape: number; plan: number | null; putting: boolean;
  note: string;
  /** Glimpses left, or null when the full preview makes them pointless. */
  glimpses: number | null; glimpseOn: boolean; mulligan: boolean;
  /** Practice only: back to the tee. */
  restart: boolean;
}

export interface Actions {
  planet(id: string): void; galaxy(on: boolean): void; coursePin(id: string): void; golferView(id: string, x: number): void; home(): void;
  start(course: string, golfer: string, boss: boolean): void; faceBoss(): void;
  club(step: number): void; type(id: ShotTypeId): void; strike(spin: number, shape: number): void; address(): void; survey(): void; glimpse(): void; mulligan(): void; restart(): void;
  resume(): void; quit(): void; next(): void; settings(): void; sound(): void;
  daily(): void; practice(): void; pause(): void; back(): void;
  tutorial(cmd: 'start' | 'next' | 'back' | 'exit'): void;
}

const SETTINGS: { key: keyof Settings; label: string; note: string; options?: [string, string][]; range?: [number, number, number] }[] = [
  { key: 'swing', label: 'Swing', note: 'Pull back and push through with the mouse, or hold to charge and time the strike.', options: [['mouse', 'Mouse swing'], ['timing', 'Hold and release']] },
  { key: 'shape', label: 'Shot shape', note: 'With execution, a poor strike adds curve and big shapes are harder to hit. Dial only bends exactly as set.', options: [['execution', 'Dial and execution'], ['dial', 'Dial only']] },
  { key: 'assist', label: 'Shot preview', note: 'Partial leaves out wind, vents, bounce and roll. Full shows the finished shot.', options: [['minimal', 'Minimal'], ['partial', 'Partial'], ['full', 'Full']] },
  { key: 'mulligans', label: 'Mulligans', note: 'Take a shot back as if it never happened.', options: [['off', 'Off'], ['hole', 'One per hole'], ['on', 'Unlimited']] },
  { key: 'gimmes', label: 'Gimmes', note: 'Balls left within 3 feet of the cup are holed for one more stroke.', options: [['true', 'On'], ['false', 'Off']] },
  { key: 'quality', label: 'Graphics', note: 'Terrain detail changes on the next hole.', options: [['low', 'Low'], ['medium', 'Medium'], ['high', 'High']] },
  { key: 'units', label: 'Distance', note: '', options: [['m', 'Metres'], ['yd', 'Yards']] },
  { key: 'reduceFx', label: 'Visual distortion', note: 'Reduced removes screen warping and colour shifts.', options: [['false', 'On'], ['true', 'Reduced']] },
  { key: 'sensitivity', label: 'Mouse swing sensitivity', note: '', range: [0.5, 2, 0.05] },
  { key: 'music', label: 'Ambience volume', note: '', range: [0, 1, 0.05] },
  { key: 'sfx', label: 'Effects volume', note: '', range: [0, 1, 0.05] },
];

/** The settings that shape how a shot plays, offered inside the tutorial. They are the real ones and they save. */
const TUT_SETTINGS: { key: keyof Settings; label: string; note: string; options: [string, string][] }[] = [
  { key: 'swing', label: 'Swing style', note: 'Drag: pull back and push through. Timing ring: hold to charge, strike as the ring closes.', options: [['mouse', 'Mouse drag'], ['timing', 'Timing ring']] },
  { key: 'shape', label: 'Shot shape', note: 'Execution: a poor strike adds curve. Dial only: it bends exactly as set.', options: [['execution', 'Execution'], ['dial', 'Dial only']] },
  { key: 'assist', label: 'Aim assist', note: 'How much of the shot the preview shows: a short line, most of it, or the finished shot.', options: [['minimal', 'Minimal'], ['partial', 'Partial'], ['full', 'Full']] },
  { key: 'gimmes', label: 'Gimmes', note: 'Balls left within 3 feet of the cup are holed for one more stroke.', options: [['true', 'On'], ['false', 'Off']] },
];

const CONTROLS: [string, [string, string][]][] = [
  ['Aim', [['Drag', 'Move the target: sideways to aim, up and down for distance. In survey, drag it anywhere'], ['← →', 'Turn your aim. Hold Shift for fine steps'], ['↑ ↓', 'Tilt the camera'], ['Wheel, Q E', 'Change club, or putt length'], ['Ctrl + wheel', 'Zoom. In survey, the wheel alone zooms'], ['Tab, 1–8', 'Change shot type'], ['W S', 'Topspin or backspin'], ['A D', 'Draw and hook, or fade and slice'], ['Z X', 'Target distance, within the club’s range. The meter marks the power it needs'], ['R', 'Centre the strike'], ['V', 'Survey the landing area, then the pin'], ['G', 'Glimpse: see where a perfect strike comes to rest. One per hole'], ['M', 'Mulligan, if allowed in Settings. Unlimited in practice and the tutorial'], ['Space', 'Address the ball']]],
  ['Mouse swing', [['Hold left button', 'Start the swing'], ['Pull down', 'Backswing. Further is more power'], ['Push up', 'Swing through the line, quick and straight'], ['Release early', 'Back off without hitting']]],
  ['Hold and release', [['Hold Space or left button', 'Charge power'], ['Release', 'Set power'], ['Press again', 'Strike as the ring meets the ball']]],
  ['Any time', [['Hold Space', 'Fast-forward the ball in flight, about 3×. Holding the mouse still does the same'], ['Drag, wheel', 'Turn and zoom the camera while the ball flies'], ['Esc', 'Back, or pause']]],
];

const CONTROLS_TOUCH: [string, [string, string][]][] = [
  ['Aim', [['Drag', 'Sideways to aim, up and down to move the target closer or further'], ['− and +', 'Change club, or putt length'], ['Shot types', 'Tap one above the club'], ['Strike pad', 'Drag the dot for topspin, backspin, draw or fade. Double-tap to centre'], ['Survey', 'See the landing area, then the pin. Drag to place the target anywhere, then pinch to zoom'], ['Glimpse', 'See where a perfect strike comes to rest. One per hole']]],
  ['Swing', [['Address ball', 'Step up and get set'], ['Touch and hold', 'Anywhere on the screen to start the swing'], ['Pull down', 'Backswing. Further is more power'], ['Push up', 'Swing through the line, quick and straight'], ['Back', 'Step away without hitting']]],
  ['Between shots', [['Straight on', 'Once the ball stops you are at it, ready for the next shot'], ['Hold', 'Hold the screen still while the ball flies to fast-forward about 3×'], ['Drag', 'Look around while the ball flies'], ['Pause', 'The button at the top right']]],
];

export class UI {
  private countdown = 0;
  private screen = '';
  private padDrag = false;
  private lineTimer = 0;
  private toastTimer = 0;
  /** The course whose pin the planet chart is showing. */
  private pinCourse = '';
  private pick = { course: 'gallery', golfer: save.golfer, planet: 'vitrine', boss: false };

  constructor(private act: Actions) {
    $('#ui').addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-do]');
      if (!b) return;
      this.act.sound();
      this.handle(b.dataset.do!, b.dataset.v ?? '');
      // Keep Space and Enter free for the game after using a HUD button.
      if (b.closest('#hud, #tut')) b.blur();
    });
    const pad = $('#pad');
    const set = (e: PointerEvent) => {
      const r = pad.getBoundingClientRect();
      let x = ((e.clientX - r.left) / r.width) * 2 - 1, y = ((e.clientY - r.top) / r.height) * 2 - 1;
      x /= 0.78; y /= 0.78;
      const l = Math.hypot(x, y);
      if (l > 1) { x /= l; y /= l; }
      if (Math.abs(x) < 0.07) x = 0;
      if (Math.abs(y) < 0.07) y = 0;
      this.act.strike(y, x);
    };
    pad.addEventListener('pointerdown', (e) => { this.padDrag = true; pad.setPointerCapture(e.pointerId); set(e); });
    pad.addEventListener('pointermove', (e) => { if (this.padDrag) set(e); });
    pad.addEventListener('pointerup', () => { this.padDrag = false; });
    pad.addEventListener('dblclick', () => this.act.strike(0, 0));
    addEventListener('resize', () => { if (this.screen === 'golfer-screen') this.frameGolfer(); });
    // Hovering or focusing a course on the planet chart turns the globe to its pin.
    for (const t of ['pointerover', 'focusin']) $('#ui').addEventListener(t, (e) => { const b = (e.target as HTMLElement).closest<HTMLElement>('.fg-courses [data-do=course]'); if (b && b.dataset.v && b.dataset.v !== this.pinCourse) this.selectPin(b.dataset.v); });
  }

  private handle(what: string, v: string) {
    switch (what) {
      case 'planets': this.planets(v || this.pick.planet); break;
      case 'pin': this.selectPin(v); break;
      case 'galaxy': this.setGalaxy(!this.galaxy); break;
      case 'galaxy-pick': this.setGalaxy(false); this.planets(v); break;
      case 'planet-step': { const i = PLANETS.findIndex((q) => q.id === this.pick.planet); this.planets(PLANETS[(i + +v + PLANETS.length) % PLANETS.length].id); break; }
      case 'pin-step': { const cs = this.pinItems(this.pick.planet), i = cs.findIndex((c) => c.id === this.pinCourse); this.selectPin(cs[(i + +v + cs.length) % cs.length].id); break; }
      case 'title': this.title(); this.act.home(); break;
      case 'course': if (!canPlayCourse(v)) { this.offer(COURSES.find((c) => c.id === v)!.planet); break; } this.pick.course = v; this.pick.boss = false; this.closeModal(); this.golfers(); break;
      case 'daily': this.act.daily(); break;
      case 'daily-result': this.dailyComplete(dateKey(), false); break;
      case 'practice': this.act.practice(); break;
      case 'tutorial': this.closeModal(); this.act.tutorial('start'); break;
      case 'tut-next': this.act.tutorial('next'); break;
      case 'tut-back': this.act.tutorial('back'); break;
      case 'tut-exit': this.act.tutorial('exit'); break;
      case 'tset': {
        const [k, val] = v.split('=');
        (save.settings as unknown as Record<string, unknown>)[k] = val === 'true' ? true : val === 'false' ? false : val;
        persist(); this.act.settings();
        break;
      }
      case 'home': this.act.quit(); break;
      case 'pause': this.act.pause(); break;
      case 'back-off': this.act.back(); break;
      case 'account': this.account(); break;
      case 'offer': this.offer(v); break;
      case 'unlock': this.unlock(v); break;
      case 'revoke': revokeAll(); this.account(); this.refresh(); break;
      case 'copy-card': void this.copyCard(); break;
      case 'share-card': void this.shareCard(); break;
      case 'dc-tab': document.querySelectorAll<HTMLElement>('.dc [data-tab]').forEach((s) => { s.hidden = s.dataset.tab !== v; }); document.querySelectorAll<HTMLElement>('.dc .tabs button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === v))); break;
      case 'boss-pick': if (!ownsPlanet(v)) { this.offer(v); break; } this.pick.course = save.boss[v]?.via ?? COURSES.find((c) => c.planet === v)!.id; this.pick.boss = true; this.golfers(); break;
      case 'boss': this.act.faceBoss(); break;
      case 'golfer': this.pick.golfer = v; this.golfers(); break;
      case 'launch': save.golfer = this.pick.golfer; persist(); this.act.start(this.pick.course, this.pick.golfer, this.pick.boss); break;
      case 'settings': this.settings(); break;
      case 'controls': this.controls(); break;
      case 'close': this.closeModal(); break;
      case 'resume': this.act.resume(); break;
      case 'quit': this.act.quit(); break;
      case 'next': this.act.next(); break;
      case 'club': this.act.club(+v); break;
      case 'type': this.act.type(v as ShotTypeId); break;
      case 'address': this.act.address(); break;
      case 'survey': this.act.survey(); break;
      case 'restart': this.act.restart(); break;
      case 'glimpse': this.act.glimpse(); break;
      case 'mulligan': this.act.mulligan(); break;
      case 'set': {
        const [k, val] = v.split('=');
        (save.settings as unknown as Record<string, unknown>)[k] = val === 'true' ? true : val === 'false' ? false : val;
        persist(); this.act.settings(); this.settings();
        $(`[data-v="${v}"]`)?.focus();
        break;
      }
    }
  }

  private show(html: string, name: string) {
    const s = $('#screen');
    s.className = name;
    // Rebuilding the same screen (picking a planet or golfer) must not throw the sideways strips back to the start.
    const keep = this.screen === name ? this.stripScroll(s) : null;
    s.innerHTML = html;
    this.restoreStrips(s, keep);
    s.hidden = !html;
    this.screen = name;
    if (!name.includes('planet-screen')) this.galaxy = false;
    s.querySelector<HTMLElement>('.main')?.focus({ preventScroll: true });
    clearInterval(this.countdown);
    if (s.querySelector('[data-countdown]')) {
      const tick = () => s.querySelectorAll<HTMLElement>('[data-countdown]').forEach((e) => { e.textContent = e.dataset.countdown === 'clock' ? hms(msUntilNextDaily()) : clockText(msUntilNextDaily()); });
      tick();
      this.countdown = window.setInterval(tick, 1000);
    }
  }
  get open() { return this.screen !== ''; }
  private static STRIPS = '.fg-rail, .fg-roster, .fg-pins';
  private stripScroll(s: HTMLElement) { const m = new Map<string, number>(); s.querySelectorAll<HTMLElement>(UI.STRIPS).forEach((e) => m.set(e.classList[0], e.scrollLeft)); return m; }
  /** Puts each strip back where it was scrolled, then brings its selected item into view (centred) without moving the page. */
  private restoreStrips(s: HTMLElement, keep: Map<string, number> | null) {
    s.querySelectorAll<HTMLElement>(UI.STRIPS).forEach((e) => {
      const was = keep?.get(e.classList[0]);
      if (was != null) e.scrollLeft = was;
      const sel = e.querySelector<HTMLElement>('[aria-pressed=true]');
      if (!sel) return;
      const er = e.getBoundingClientRect(), sr = sel.getBoundingClientRect();
      const left = e.scrollLeft + sr.left - er.left - (e.clientWidth - sr.width) / 2;
      const target = Math.max(0, Math.min(e.scrollWidth - e.clientWidth, left));
      const smooth = !!was && !matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (Math.abs(target - e.scrollLeft) > 1) e.scrollTo({ left: target, behavior: smooth ? 'smooth' : 'auto' });
    });
  }
  get screenName() { return this.screen; }
  /** Planet select: float the active pin's card beside its 3D pin, joined by a leader line, every frame. */
  placePinCard(project: (planetId: string, courseId: string) => { x: number; y: number; facing: number; cx: number; cy: number; r: number } | null) {
    const layer = document.querySelector<HTMLElement>('.fg-pinlayer'), card = layer?.querySelector<HTMLElement>('.fg-pincard');
    if (!layer || !card) return;
    if (this.galaxy) { layer.style.opacity = '0'; layer.classList.add('off'); return; }
    const item = this.pinItems(this.pick.planet).find((k) => k.id === this.pinCourse);
    const pin = item ? project(this.pick.planet, item.course) : null;
    const svg = layer.querySelector<SVGSVGElement>('.fg-leader')!;
    if (!pin) { layer.style.opacity = '0'; return; }
    const W = innerWidth, H = innerHeight, cw = card.offsetWidth, ch = card.offsetHeight;
    const rail = document.querySelector('.fg-bodytag')?.getBoundingClientRect() ?? document.querySelector('.fg-railbar')!.getBoundingClientRect();
    const dock = document.querySelector('.fg-pindock')?.getBoundingClientRect();
    const top = rail.bottom + 10, bottom = (dock ? dock.top : H) - 10, m = 12;
    const gap = 34;
    // Prefer down-right of the pin, then the other three diagonals; take the first that fits, else clamp.
    const spots = [[pin.x + gap, pin.y + gap * 0.7], [pin.x - gap - cw, pin.y + gap * 0.7], [pin.x + gap, pin.y - gap * 0.7 - ch], [pin.x - gap - cw, pin.y - gap * 0.7 - ch]];
    const fits = (l: number, t: number) => l >= m && l + cw <= W - m && t >= top && t + ch <= bottom;
    let pick = spots.find(([l, t]) => fits(l, t));
    if (!pick) {
      // Slide outward from the planet centre so the card clears the globe where it can.
      const right = pin.x >= pin.cx;
      pick = [right ? pin.x + gap : pin.x - gap - cw, pin.y + gap * 0.7];
    }
    const left = Math.max(m, Math.min(W - m - cw, pick[0])), t0 = Math.max(top, Math.min(bottom - ch, pick[1]));
    card.style.transform = `translate(${Math.round(left)}px, ${Math.round(t0)}px)`;
    // Leader: pin dot to the nearest corner of the card, with a short elbow.
    const ax = left + cw / 2 > pin.x ? left : left + cw, ay = t0 + ch / 2 > pin.y ? t0 : t0 + ch;
    const ex = pin.x + (ax - pin.x) * 0.45, ey = ay;
    svg.querySelector('polyline')!.setAttribute('points', `${pin.x.toFixed(1)},${pin.y.toFixed(1)} ${ex.toFixed(1)},${ey.toFixed(1)} ${ax.toFixed(1)},${ay.toFixed(1)}`);
    const dot = svg.querySelector('circle')!;
    dot.setAttribute('cx', pin.x.toFixed(1)); dot.setAttribute('cy', pin.y.toFixed(1));
    const vis = Math.max(0, Math.min(1, (pin.facing - 0.08) / 0.14));
    layer.style.opacity = vis.toFixed(3);
    layer.classList.toggle('off', vis < 0.05);
  }
  get choosingPlanet() { return this.screen.includes('planet-screen') && !this.galaxy ? this.pick.planet : null; }
  /** Planet select is showing, either the close-up or the zoomed-out system view. */
  get onPlanetSelect() { return this.screen.includes('planet-screen'); }
  galaxy = false;
  get selectedPlanet() { return this.pick.planet; }
  setGalaxy(on: boolean) {
    if (!this.onPlanetSelect || on === this.galaxy) return;
    this.galaxy = on;
    this.act.galaxy(on);
    const scr = document.querySelector<HTMLElement>('#screen')!;
    scr.classList.toggle('galaxy-view', on);
    const layer = scr.querySelector<HTMLElement>('.fg-pinlayer');
    if (layer && on) { layer.style.opacity = '0'; layer.classList.add('off'); }
    const btn = scr.querySelector<HTMLElement>('.fg-system');
    if (btn) { btn.setAttribute('aria-pressed', String(on)); btn.querySelector('span')!.textContent = on ? 'PLANET' : 'SYSTEM'; }
  }
  /** Galaxy view: park each planet's label just under it, nudging overlaps apart. */
  placeGalaxyLabels(labels: { id: string; x: number; y: number; r: number }[]) {
    const box = document.querySelector<HTMLElement>('.fg-galaxy');
    if (!box || !this.galaxy) return;
    const placed: { l: number; t: number; r: number; b: number }[] = [];
    const W = innerWidth, H = innerHeight;
    for (const g of labels) {
      const el = box.querySelector<HTMLElement>('[data-v="' + g.id + '"]');
      if (!el) continue;
      const w = el.offsetWidth, h = el.offsetHeight;
      let l = Math.max(6, Math.min(W - w - 6, g.x - w / 2)), t = g.y + Math.max(g.r, 6) + 8;
      for (let k = 0; k < 8; k++) {
        const hit = placed.find((q) => l < q.r + 4 && l + w > q.l - 4 && t < q.b + 3 && t + h > q.t - 3);
        if (!hit) break;
        t = hit.b + 4;
      }
      if (t + h > H - 70) t = g.y - Math.max(g.r, 6) - 8 - h;
      placed.push({ l, t, r: l + w, b: t + h });
      el.style.transform = 'translate(' + Math.round(l) + 'px,' + Math.round(t) + 'px)';
    }
  }
  /** A planet clicked in the 3D view. */
  pickPlanet(id: string) { if (id !== this.pick.planet) { this.act.sound(); this.planets(id); } }
  clear() { this.show('', ''); }

  /** The landing screen: today's planet is the hero, the daily hole rides along the bottom as a telemetry strip. */
  title() {
    const k = dateKey(), ch = dailyChallenge(k), rec = save.daily[k], streak = streakNow();
    const date = new Date(k + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' }).replace(',', '').toUpperCase();
    const done = rec?.status === 'done', playing = rec?.status === 'playing' && rec.log.length > 0;
    const p = ch.planet, num = String(ch.dayNumber).padStart(3, '0');
    this.show(`
      ${topBar(`<span class="chip mono" title="Time until the next daily hole"><i class="pulse"></i>NEXT <b data-countdown="clock"></b> UTC</span>
        <span class="chip mono" title="Days in a row">STREAK <b>${streak}</b></span><span class="chip mono" title="Average daily score against par">DAILY AVG <b>${dailyAvg()}</b></span>`)}
      <section class="fg-daily" aria-label="Today's daily hole">
        <p class="tele mono"><span class="hot">DAILY #${num}</span><span>${date}</span><span>${gravity(p.gravity).replace(' ', '').toUpperCase()}</span><span>${esc(ch.course.twist.toUpperCase())}</span></p>
        <h1 class="fg-hole">${esc(ch.hole.name)}</h1>
        <p class="fg-where"><span>${p.name}</span><i>/</i><span>${ch.course.name}</span><i>/</i><span>Hole ${ch.holeIndex + 1}</span><b class="par mono">PAR ${ch.par}</b></p>
        <p class="fg-note">${esc(p.tagline)}.</p>
        ${done ? `<p class="fg-mine mono">TODAY <b>${scoreLine(rec.strokes!, rec.par!, rec.pickedUp)}</b> <span class="bar">${rec.marks?.map((m) => MARK_GLYPH[m]).join('') ?? ''}</span></p>` : playing ? `<p class="fg-mine mono">IN PROGRESS · STROKE ${rec.log.length + 1} · FIRST ATTEMPT COUNTS</p>` : ''}
        <div class="fg-ctas">
          <button class="main go fg-play" data-do="${done ? 'daily-result' : 'daily'}">${done ? 'Today’s result' : playing ? 'Resume daily' : 'Play daily'}${ARROW}</button>
          ${done ? '<button class="fg-ghost" data-do="practice">Practice</button>' : ''}
          <button class="fg-ghost" data-do="planets" data-v="${p.id}">Planets <span class="mono">${String(PLANETS.length).padStart(2, '0')}</span></button>
          <button class="fg-ghost fg-tutorial" data-do="tutorial">Tutorial${save.tutorialDone ? '' : ' <span class="mono new">NEW</span>'}</button>
        </div>
      </section>
      <aside class="fg-coords mono" aria-hidden="true"><span>FG-SYS / ${p.name.toUpperCase()}</span><span>${gravity(p.gravity).toUpperCase()} · ${p.density}× AIR · ${dist(p.driverCarry).toUpperCase()} CARRY</span><span>BUILD ${VERSION}</span></aside>`, 'title-screen daily-screen orbit-screen');
  }

  /** The pin wheel's items: the planet's courses, then its boss once that boss is open. */
  private pinItems(planetId: string) {
    const items = COURSES.filter((c) => c.planet === planetId).map((c) => ({ id: c.id, course: c.id }));
    const b = bossFor(planetId);
    if (b && save.boss[planetId]?.open) items.push({ id: 'boss:' + planetId, course: save.boss[planetId]?.via ?? items[0].course });
    return items;
  }

  /** Lights a pin on the globe and its pill, and shows that pin's single card. */
  private selectPin(id: string) {
    this.pinCourse = id;
    const item = this.pinItems(this.pick.planet).find((k) => k.id === id);
    if (item) this.act.coursePin(item.course);
    document.querySelectorAll<HTMLElement>('.fg-pins [data-do=pin]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === id)));
    const card = document.querySelector<HTMLElement>('.fg-pincard');
    if (card) card.innerHTML = this.pinCard(id);
    const strip = document.querySelector<HTMLElement>('.fg-pins'), pill = strip?.querySelector<HTMLElement>('[aria-pressed=true]');
    if (strip && pill) {
      const er = strip.getBoundingClientRect(), pr = pill.getBoundingClientRect();
      if (pr.left < er.left || pr.right > er.right) strip.scrollTo({ left: strip.scrollLeft + pr.left - er.left - (strip.clientWidth - pr.width) / 2, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    }
  }

  /** One card for the selected pin: a course, or the boss. Tapping it goes to character select. */
  private pinCard(id: string) {
    const lock = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4.5 7V5a3.5 3.5 0 0 1 7 0v2M3.5 7h9v7h-9z"/></svg>';
    if (id.startsWith('boss:')) {
      const pid = id.slice(5), b = bossFor(pid)!, s = save.boss[pid];
      return `<button class="fg-card boss" data-do="boss-pick" data-v="${pid}"><span class="idx mono">B</span>
        <span class="nm"><strong>${b.name}</strong><em>Boss battle</em></span><span class="cta mono">${ownsPlanet(pid) ? 'FACE' + ARROW : lock + 'LOCKED'}</span>
        <span class="stats mono">1 HOLE · PAR ${b.hole.par} · BEST ${s?.score ?? '—'}</span><span class="detail">${b.title}. Break three ${b.core[1]} to unseal the green.</span></button>`;
    }
    const c = COURSES.find((q) => q.id === id)!;
    const i = COURSES.filter((q) => q.planet === c.planet).findIndex((q) => q.id === id);
    const b = save.best[c.id], locked = !canPlayCourse(c.id);
    return `<button class="fg-card${locked ? ' locked' : ''}" data-do="course" data-v="${c.id}">
      <span class="idx mono">${String(i + 1).padStart(2, '0')}</span>
      <span class="nm"><strong>${c.name}</strong><em>${c.twist}</em></span>
      <span class="cta mono">${locked ? lock + 'LOCKED' : 'PLAY' + ARROW}</span>
      <span class="stats mono">${c.holes.length} HOLES · PAR ${coursePar(c)} · ${c.host.name.toUpperCase()} ${hostScore(c)} · BEST ${b ? b.score : '—'}</span>
      <span class="detail">${c.twistDetail}</span>
    </button>`;
  }

  /** Orbital chart: the planet framed in the live starmap, telemetry and courses beside it, a rail to switch bodies. */
  planets(id: string) {
    if (this.galaxy) { this.galaxy = false; this.act.galaxy(false); }
    this.pick.planet = id;
    this.act.planet(id);
    const p = planet(id), ix = PLANETS.findIndex((q) => q.id === id), owned = ownsPlanet(id);
        const courses = COURSES.filter((c) => c.planet === id);
    this.show(`
      ${topBar('', `<button class="fg-back mono" data-do="title"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M10 3 5 8l5 5"/></svg>DAILY</button>`)}
      <button class="fg-system mono" data-do="galaxy" aria-pressed="false" aria-label="Toggle system view"><svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="1.6"/><ellipse cx="8" cy="8" rx="6.6" ry="2.6" transform="rotate(-20 8 8)"/><circle cx="13.6" cy="5.6" r="1"/></svg><span>SYSTEM</span></button>
            <div class="fg-galaxy" aria-label="System map">${PLANETS.map((q, i) => '<button class="fg-glabel mono' + (q.id === id ? ' cur' : '') + '" data-do="galaxy-pick" data-v="' + q.id + '"><span>' + String(i + 1).padStart(2, '0') + '</span>' + q.name.toUpperCase() + (ownsPlanet(q.id) ? '' : '<svg viewBox="0 0 16 16" aria-label="Locked"><path d="M4.5 7V5a3.5 3.5 0 0 1 7 0v2M3.5 7h9v7h-9z"/></svg>') + '</button>').join('')}<p class="fg-ghint mono">PICK A PLANET · ZOOM IN TO RETURN</p></div>
      <div class="fg-railbar"><button class="fg-rail-step mono" data-do="planet-step" data-v="-1" aria-label="Previous planet">‹</button><nav class="fg-rail" aria-label="Planets">${PLANETS.map((q, i) => `<button data-do="planets" data-v="${q.id}" aria-pressed="${q.id === id}"><i></i><span class="mono">${String(i + 1).padStart(2, '0')}</span><strong>${q.name}</strong><span class="g mono">${gravity(q.gravity).replace(' ', '').toUpperCase()}</span>${ownsPlanet(q.id) ? '' : '<svg class="lk" viewBox="0 0 16 16" aria-label="Locked"><path d="M4.5 7V5a3.5 3.5 0 0 1 7 0v2M3.5 7h9v7h-9z"/></svg>'}</button>`).join('')}</nav><button class="fg-rail-step mono" data-do="planet-step" data-v="1" aria-label="Next planet">›</button></div>
      <p class="fg-bodytag mono" aria-label="${p.name}"><span class="hot">BODY ${String(ix + 1).padStart(2, '0')} / ${String(PLANETS.length).padStart(2, '0')}</span><strong>${p.name}</strong><span>${gravity(p.gravity).replace(' ', '').toUpperCase()} · ${p.density}× AIR · ${dist(p.driverCarry).toUpperCase()}</span><span class="pill ${owned ? 'own' : 'lock'}">${owned ? (ownsFullPass() ? 'FULL PASS' : 'UNLOCKED') : 'LOCKED'}</span></p>
      <div class="fg-pinlayer" aria-live="polite"><svg class="fg-leader" aria-hidden="true"><polyline points=""/><circle r="3.5"/></svg><div class="fg-pincard"></div></div>
      <div class="fg-pindock">
        <div class="fg-pinwheel"><button class="fg-rail-step mono" data-do="pin-step" data-v="-1" aria-label="Previous course">‹</button><div class="fg-pins mono" role="group" aria-label="Course pins">${courses.map((c, i) => `<button data-do="pin" data-v="${c.id}" aria-pressed="false"><i></i>PIN ${String(i + 1).padStart(2, '0')} · ${c.pin.lat >= 0 ? 'N' : 'S'}${Math.abs(c.pin.lat)} ${c.pin.lon >= 0 ? 'E' : 'W'}${Math.abs(c.pin.lon)}</button>`).join('')}${bossFor(id) && save.boss[id]?.open ? `<button class="boss" data-do="pin" data-v="boss:${id}" aria-pressed="false"><i></i>BOSS · ${bossFor(id)!.name.toUpperCase()}</button>` : ''}</div><button class="fg-rail-step mono" data-do="pin-step" data-v="1" aria-label="Next course">›</button></div>
        ${owned ? '' : `<div class="fg-unlock"><div><span class="mono">TODAY’S HOLE IS FREE</span><strong>Unlock all of ${p.name}</strong><em>Every course and the boss. Any device, progress saved.</em></div><button class="go" data-do="offer" data-v="${id}">${PRICES.planet}</button></div>`}
      </div>`, 'planet-screen orbit-screen');
    const items = this.pinItems(id);
    this.selectPin(items.some((k) => k.id === this.pick.course) ? this.pick.course : this.pick.boss && items.some((k) => k.id === 'boss:' + id) ? 'boss:' + id : courses[0].id);
  }

  golfers() {
    const g = GOLFERS.find((q) => q.id === this.pick.golfer) ?? GOLFERS[0], c = COURSES.find((q) => q.id === this.pick.course)!;
    const p = planet(c.planet), boss = this.pick.boss ? bossFor(c.planet) ?? null : null;
    const bar = (n: string, v: number) => `<div class="stat"><dt>${n}</dt><dd aria-label="${v} of 10"><i style="width:${v * 10}%"></i></dd><b>${String(v).padStart(2, '0')}</b></div>`;
    const what = boss ? `<span class="hot">BOSS</span><span>${boss.name.toUpperCase()}</span><span>PAR ${boss.hole.par}</span>`
      : `<span class="hot">${c.name.toUpperCase()}</span><span>${c.holes.length} HOLES</span><span>PAR ${coursePar(c)}</span>`;
    this.show(`
      ${topBar('', `<button class="fg-back mono" data-do="planets"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M10 3 5 8l5 5"/></svg>${p.name.toUpperCase()}</button>`)}
      <section class="fg-dock side" aria-label="Choose a golfer">
        <div class="fg-dock-scroll">
          <p class="tele mono">${what}</p>
          <div class="fg-roster" role="group" aria-label="Golfer">${GOLFERS.map((q, i) => `<button data-do="golfer" data-v="${q.id}" aria-pressed="${q.id === g.id}"><span class="mono">${String(i + 1).padStart(2, '0')}</span>${q.name.split(' ')[0]}</button>`).join('')}</div>
          <div class="fg-id"><h1 class="fg-gname">${g.name}</h1><p class="fg-role mono">${g.role.toUpperCase()}</p></div>
          <dl class="fg-stats mono">${bar('POWER', g.stats.power)}${bar('CONTROL', g.stats.control)}${bar('SPIN', g.stats.spin)}${bar('TOUCH', g.stats.touch)}</dl>
          <p class="fg-trait"><strong>${g.trait}</strong> ${g.traitDetail}</p>
          <p class="fg-bio">${g.bio}</p>
          ${boss ? bossCard(boss) : scorecard(c)}
        </div>
        <div class="fg-launch"><button class="main go fg-play" data-do="launch">${boss ? `Face ${boss.name}` : `Fly to ${c.name}`}${ARROW}</button></div>
      </section>`, 'golfer-screen orbit-screen');
    this.frameGolfer();
  }

  /** Stands the golfer in the open space: beside the dock on wide screens, centred above it on portrait phones. */
  private frameGolfer() {
    const side = $('.fg-dock')?.getBoundingClientRect(), card = $('.scorecard');
    if (!side) return;
    if (innerWidth / innerHeight < 0.9) { this.act.golferView(this.pick.golfer, 0); return; }
    const right = card && getComputedStyle(card).position === 'fixed' ? card.getBoundingClientRect().left : innerWidth;
    const x = ((side.right + right) / 2 / innerWidth) * 2 - 1;
    this.act.golferView(this.pick.golfer, Math.max(-0.3, Math.min(0.6, x)));
  }

  // Modals sit above whatever is showing.
  private modal(html: string) { const m = $('#modal'); m.innerHTML = `<div class="sheet" role="dialog" aria-modal="true">${html}</div>`; m.hidden = false; m.querySelector<HTMLElement>('.main')?.focus({ preventScroll: true }); }
  get modalOpen() { return !$('#modal').hidden; }
  closeModal() { $('#modal').hidden = true; $('#modal').innerHTML = ''; }

  settings() {
    const s = save.settings as unknown as Record<string, unknown>;
    const scroll = $('.sheet')?.scrollTop ?? 0;
    this.modal(`<h2>Settings</h2>${SETTINGS.filter((o) => !(touch && o.key === 'sensitivity')).map((o) => `
      <div class="row"><div><strong>${o.label}</strong>${o.note ? `<p>${o.note}</p>` : ''}</div>
      ${o.options
        ? `<div class="seg" role="group" aria-label="${o.label}">${o.options.map(([v, l]) => `<button data-do="set" data-v="${o.key}=${v}" aria-pressed="${String(s[o.key]) === v}">${l}</button>`).join('')}</div>`
        : `<input type="range" aria-label="${o.label}" data-range="${o.key}" min="${o.range![0]}" max="${o.range![1]}" step="${o.range![2]}" value="${s[o.key]}">`}
      </div>`).join('')}<button class="main go" data-do="close">Done</button>`);
    $('.sheet').scrollTop = scroll;
    document.querySelectorAll<HTMLInputElement>('[data-range]').forEach((i) => i.addEventListener('input', () => { s[i.dataset.range!] = +i.value; persist(); this.act.settings(); }));
  }

  controls() {
    this.modal(`<h2>Controls${touch ? ' · touch' : ''}</h2><div class="keys">${(touch ? CONTROLS_TOUCH : CONTROLS).map(([h, rows]) => `<section><h3>${h}</h3><dl>${rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl></section>`).join('')}</div><div class="row-btns"><button data-do="tutorial">Play the tutorial</button></div><button class="main go" data-do="close">Done</button>`);
  }

  pause(mode = 'course') {
    const leave = mode === 'daily' ? 'Leave. Progress is saved' : mode === 'practice' ? 'End practice' : mode === 'tutorial' ? 'Exit tutorial' : 'Abandon round';
    const free = mode === 'practice' || mode === 'tutorial';
    this.show(`<div class="center"><h2>Paused</h2><nav>
      <button class="main go" data-do="resume">Resume</button>${free ? '<button data-do="restart">Restart hole</button>' : ''}${mode === 'tutorial' ? '<button data-do="tutorial">Replay tutorial</button>' : ''}<button data-do="controls">Controls</button>
      <button data-do="settings">Settings</button><button data-do="quit">${leave}</button></nav></div>`, 'pause-screen');
  }

  /** The course's holes and their total, then the boss in a column of its own when it is part of the round. */
  private card(r: Round): string {
    const me = r.players[0], n = me.card.length;
    const idx = r.holes.map((h, i) => ({ h, i })), holes = idx.filter((x) => !x.h.boss), boss = idx.find((x) => x.h.boss);
    const cell = (v: number | undefined, par: number, cls = '') => v === undefined ? `<td class="none ${cls}">–</td>` : `<td class="${v < par ? 'under' : v > par ? 'over' : ''} ${cls}">${v}</td>`;
    const sum = (a: number[]) => holes.length ? `<td class="sum">${total(a)}</td>` : '';
    const bcol = (f: (x: { h: typeof r.holes[0]; i: number }) => string) => boss ? f(boss) : '';
    return `<table class="card"><thead><tr><th scope="col">Hole</th>${holes.map(({ i }) => `<th scope="col">${i + 1}</th>`).join('')}${holes.length ? '<th scope="col">Total</th>' : ''}${bcol(() => '<th scope="col" class="boss-col">Boss</th>')}</tr></thead><tbody>
      <tr><th scope="row">Par</th>${holes.map(({ h }) => `<td>${h.par}</td>`).join('')}${sum(holes.map(({ h }) => h.par))}${bcol(({ h }) => `<td class="boss-col">${h.par}</td>`)}</tr>
      <tr class="me"><th scope="row">${me.golfer.name}</th>${holes.map(({ h, i }) => cell(me.card[i], h.par)).join('')}${sum(holes.map(({ i }) => me.card[i] ?? 0))}${bcol(({ h, i }) => cell(me.card[i], h.par, 'boss-col'))}</tr>
      ${holes.length ? `<tr><th scope="row">${r.course.host.name}</th>${holes.map(({ h, i }) => cell(i < n ? h.rival : undefined, h.par)).join('')}${sum(holes.filter(({ i }) => i < n).map(({ h }) => h.rival))}${bcol(() => '<td class="none boss-col">–</td>')}</tr>` : ''}</tbody></table>`;
  }

  holeDone(r: Round, headline: string, line: string) {
    this.show(`<div class="lower"><h2>${headline}</h2><p class="quote">${line}</p>${this.card(r)}
      <button class="main go" data-do="next">${r.roundDone ? (r.def.boss ? 'Leave the field' : 'Finish round') : `Fly to hole ${r.hole + 2}`}</button></div>`, 'hole-screen');
  }

  /** End of the course's holes. The planet's boss is offered as an optional fourth. */
  summary(r: Round, verdict: string, line: string, record: boolean) {
    const me = total(r.players[0].card), b = bossFor(r.planet.id);
    this.show(`<div class="lower"><h2>${verdict}</h2><p class="lead">${me} strokes, ${toPar(me - coursePar(r.course))} to par${record ? '. New personal best' : ''}</p><p class="quote">${line}</p>${this.card(r)}
      ${b ? `<p class="boss-offer">Something is waiting over the last green. ${b.name}: one hole, par ${b.hole.par}, scored on its own.</p>` : ''}
      <nav class="row-btns">${b ? `<button class="main go" data-do="boss">Face ${b.name}</button>` : ''}<button class="${b ? '' : 'main go'}" data-do="quit">Return to orbit</button></nav></div>`, 'hole-screen');
  }

  /** End of a boss battle. */
  bossSummary(r: Round, verdict: string, line: string, record: boolean) {
    const b = r.def, me = r.players[0].card[r.hole];
    this.show(`<div class="lower"><h2>${verdict}</h2><p class="lead">${me} strokes on a par ${b.par}, ${toPar(me - b.par)}${record ? '. New best against it' : ''}</p><p class="quote">${line}</p>${this.card(r)}
      <button class="main go" data-do="quit">Return to orbit</button></div>`, 'hole-screen');
  }

  /** The boss's cores: hits left on each, as pips. null hides the bar. */
  bossBar(name: string | null, hp: number[] = [], max = 3, note = '') {
    const el = $('#bossbar');
    el.hidden = name === null;
    if (name === null) return;
    $('#b-name').textContent = name;
    const html = hp.map((h) => `<span class="${h <= 0 ? 'gone' : ''}">${Array.from({ length: max }, (_, k) => `<i class="${k < h ? '' : 'off'}"></i>`).join('')}</span>`).join('');
    const c = $('#b-cores');
    if (c.innerHTML !== html) c.innerHTML = html;
    $('#b-note').textContent = note;
  }

  /** The loading cover: dark, with the hole's name, a line of facts and a hairline that fills as it builds. */
  transit(to: string, sub: string, meta: string[] = []) {
    const t = $('#transit');
    if (to) {
      t.innerHTML = `<div class="tr-in"><p class="tr-meta mono">${meta.map((m) => `<span>${esc(m.toUpperCase())}</span>`).join('')}</p><strong>${esc(to)}</strong><span class="tr-sub">${esc(sub)}</span><i class="tr-line"><b></b></i></div>`;
      t.classList.remove('done');
    }
    t.classList.toggle('on', !!to);
  }
  /** The hairline runs out to its end. */
  transitDone() { $('#transit').classList.add('done'); }

  private ffOn = false;
  /** The fast-forward badge. */
  ff(on: boolean) { if (on !== this.ffOn) { this.ffOn = on; $('#ff').classList.toggle('on', on); } }

  /** The tutorial card, or nothing. */
  tutorial(info: TutInfo | null) {
    const el = $('#tut');
    if (!info) { el.hidden = true; el.innerHTML = ''; return; }
    const s = save.settings as unknown as Record<string, unknown>;
    const drawer = info.settings ? `<div class="tut-set">${TUT_SETTINGS.map((o) => `<div class="tr"><div><strong>${o.label}</strong><p>${o.note}</p></div>
      <div class="seg" role="group" aria-label="${o.label}">${o.options.map(([v, l]) => `<button data-do="tset" data-v="${o.key}=${v}" aria-pressed="${String(s[o.key]) === v}">${v === 'mouse' && touch ? 'Touch drag' : l}</button>`).join('')}</div></div>`).join('')}</div>` : '';
    el.hidden = false;
    el.classList.toggle('done', info.done);
    el.innerHTML = `<div class="tut-head mono"><span>TUTORIAL</span><span>${String(info.n).padStart(2, '0')} / ${String(info.total).padStart(2, '0')}</span>${info.done ? '<b>✓</b>' : ''}</div>
      <div class="tut-bar"><i style="width:${(info.n / info.total) * 100}%"></i></div>
      <h3>${info.title}</h3><p>${info.text}</p>${drawer}
      <div class="tut-nav"><button data-do="tut-exit" class="quiet">Exit</button><span></span>${info.canBack ? '<button data-do="tut-back">Back</button>' : ''}${info.canNext ? `<button data-do="tut-next" class="${info.done ? 'go' : ''}">Next</button>` : ''}</div>`;
  }

  tutorialDone(r: Round, name: string) {
    const me = r.players[0].strokes;
    this.show(`<div class="lower"><span class="kicker">Tutorial complete</span><h2>${name}</h2><p class="lead">${me} on a par ${r.def.par}, ${toPar(me - r.def.par)}. Nothing was scored.</p>
      <nav class="row-btns"><button class="main go" data-do="daily">Play today’s daily</button><button data-do="tutorial">Replay tutorial</button><button data-do="home">Home</button></nav></div>`, 'hole-screen');
  }

  say(who: string, text: string, ms = 5200) {
    const d = $('#line');
    d.innerHTML = `<strong>${who}</strong><p>${text}</p>`;
    d.classList.add('on');
    clearTimeout(this.lineTimer);
    if (ms) this.lineTimer = window.setTimeout(() => d.classList.remove('on'), ms);
  }
  hush() { clearTimeout(this.lineTimer); $('#line').classList.remove('on'); }

  toast(big: string, small = '', ms = 2600) {
    const t = $('#toast');
    t.innerHTML = `<strong>${big}</strong>${small ? `<span>${small}</span>` : ''}`;
    t.classList.add('on');
    clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => t.classList.remove('on'), ms);
  }

  prompt(html: string) { const p = $('#prompt'); if (p.innerHTML !== html) p.innerHTML = html; }

  /** Which parts of the HUD are showing. */
  mode(m: 'none' | 'aim' | 'swing' | 'watch') { $('#hud').dataset.mode = m; }

  hud(h: HudState) {
    $('#h-hole').textContent = h.hole;
    $('#h-info').textContent = `${h.course}. Par ${h.par}, stroke ${h.stroke}`;
    $('#h-score').textContent = h.score;
    $('#h-pin').textContent = h.pin;
    $('#h-rise').textContent = h.rise;
    $('#h-wind').textContent = h.windSpeed;
    $('#h-arrow').style.transform = `rotate(${h.windAngle}deg)`;
    $('#h-grav').textContent = h.gravity;
    $('#h-lie').textContent = h.lie;
    $('#h-club').textContent = h.clubName;
    $('#h-carry').textContent = h.carry;
    $('#h-note').textContent = h.note;
    const key = h.types.join() + h.type, t = $('#types');
    if (t.dataset.key !== key) {
      t.dataset.key = key;
      t.innerHTML = h.types.map((id) => `<button data-do="type" data-v="${id}" aria-pressed="${id === h.type}">${shotType(id).name}</button>`).join('');
    }
    $('#padwrap').classList.toggle('off', h.putting);
    $('#dot').style.transform = `translate(${h.shape * 39}px, ${h.spin * 39}px)`;
    const a = Math.abs(h.shape), side = h.shape < 0 ? ['Draw', 'Hook'] : ['Fade', 'Slice'];
    $('#s-shape').textContent = a < 0.05 ? 'Straight' : `${side[a > 0.55 ? 1 : 0]} ${Math.round(a * 100)}%`;
    const b = Math.abs(h.spin);
    $('#s-spin').textContent = b < 0.05 ? 'Stock spin' : `${h.spin < 0 ? 'Topspin' : 'Backspin'} ${Math.round(b * 100)}%`;
    this.plan(h.plan);
    const g = $('#b-glimpse');
    g.hidden = h.glimpses === null;
    g.toggleAttribute('disabled', !h.glimpseOn && !h.glimpses);
    g.setAttribute('aria-pressed', String(h.glimpseOn));
    $('#h-glimpse').textContent = h.glimpseOn ? 'on' : String(h.glimpses ?? 0);
    $('#b-mull').hidden = !h.mulligan;
    $('#b-restart').hidden = !h.restart;
  }
  plan(p: number | null) { const m = $('#plan'); m.hidden = p === null; if (p !== null) m.style.left = `${(p / 1.08) * 100}%`; }

  private lastDaily = '';
  private cardText = '';

  /** Redraws whatever screen is showing after something changed underneath it, such as an unlock. */
  private refresh() {
    if (this.screen.includes('daily-done')) this.dailyComplete(this.lastDaily, false);
    else if (this.screen === 'planet-screen') this.planets(this.pick.planet);
    else if (this.screen.includes('daily-screen')) this.title();
  }

  /** The end of the daily hole: the official score, the card for the group chat, the board and the planet offer. */
  dailyComplete(k: string, fresh: boolean) {
    const rec = save.daily[k];
    if (!rec || rec.status !== 'done') { this.title(); return; }
    this.lastDaily = k;
    const ch = dailyChallenge(k), strokes = rec.strokes!, par = rec.par!, marks = rec.marks ?? [], streak = streakFrom(doneDays(), k);
    this.cardText = formatScorecard({ dayNumber: ch.dayNumber, planet: ch.planet.name, hole: ch.hole.name, par, strokes, marks, streak, pickedUp: rec.pickedUp, glimpses: rec.glimpses });
    const [name, diff] = scoreLine(strokes, par, rec.pickedUp).split(' (');
    const p = ch.planet, courses = COURSES.filter((c) => c.planet === p.id), holes = courses.reduce((a, c) => a + c.holes.length, 0), boss = bossFor(p.id);
    const owned = ownsPlanet(p.id);
    const offer = owned ? `
      <section class="offer owned"><span class="kicker">${p.name} unlocked</span><h3>Play the rest of ${p.name}</h3>
        <div class="course-btns">${courses.map((c) => `<button data-do="course" data-v="${c.id}"><strong>${c.name}</strong><span>${c.twist}</span></button>`).join('')}</div></section>` : `
      <section class="offer"><span class="kicker">Planet unlock</span>
        <h3>Unlock all of ${p.name}</h3>
        <p>Every course on ${p.name}. Play any time, on any device, with your scores and progress saved.</p>
        <ul><li>${courses.length} courses · ${holes} holes${boss ? `, plus the boss, ${boss.name}` : ''}</li><li>Unlimited replays and practice</li><li>Progress and bests synced across devices</li></ul>
        <button class="go buy" data-do="offer" data-v="${p.id}">Unlock ${p.name} · ${PRICES.planet}</button>
        <p class="pass"><strong>Full Game Pass</strong> Every planet, now and later. ${PRICES.full}. <button class="link" data-do="offer" data-v="full">See the pass</button></p>
      </section>`;
    this.show(`<div class="dc"><div class="dc-panel">
      <header><span class="kicker">Daily #${ch.dayNumber} · ${fresh ? 'Complete' : 'Today’s result'}</span>
        <h2>${name}</h2><p class="lead">${rec.pickedUp ? 'Picked up' : `${strokes} ${strokes === 1 ? 'stroke' : 'strokes'}`} · ${diff.replace(')', '')} · par ${par}</p>
        <p class="where">${p.name} · ${ch.course.name} · ${ch.holeIndex + 1}. ${ch.hole.name}</p></header>
      <ol class="strokes">${marks.map((m) => `<li title="${MARK_LABEL[m]}"><i>${MARK_GLYPH[m]}</i><span>${MARK_LABEL[m]}</span></li>`).join('')}</ol>
      <dl class="dc-stats"><div><dt>Streak</dt><dd>${streak} ${streak === 1 ? 'day' : 'days'}</dd></div><div><dt>Next hole</dt><dd data-countdown></dd></div><div><dt>Days played</dt><dd>${doneDays().length}</dd></div></dl>
      <div class="tabs" role="group" aria-label="Result"><button data-do="dc-tab" data-v="card" aria-pressed="true">Scorecard</button><button data-do="dc-tab" data-v="board" aria-pressed="false">Leaderboard</button></div>
      <section data-tab="card" class="share">
        <pre aria-label="Scorecard text">${esc(this.cardText)}</pre>
        <div class="row-btns"><button class="main go" data-do="copy-card" id="copy-card">Copy scorecard</button>${typeof navigator.share === 'function' ? '<button data-do="share-card">Share</button>' : ''}</div>
        <p class="hint">Paste it in the group chat. Friends who play today land on the same hole.</p>
      </section>
      <section data-tab="board" class="board" hidden><ol id="dc-board"><li class="muted">Loading…</li></ol>
        <p class="hint"><strong>Friend leagues</strong> Start a league, drop its link in your group chat, and everyone who joins shows up here each day, ranked by strokes and verified by replaying every shot. Arrives with accounts.</p>
        <button disabled>Create a league · soon</button>
      </section>
      ${offer}
      <nav class="row-btns end"><button data-do="practice">Practice this hole</button><button data-do="home">Home</button></nav>
    </div></div>`, 'daily-done-screen');
    void leaderboard.board(k).then((b) => {
      const el = document.querySelector('#dc-board');
      if (!el) return;
      el.innerHTML = b.entries.length ? b.entries.map((e, i) => `<li class="${e.you ? 'you' : ''}"><b>${i + 1}</b><span>${esc(e.name)}${e.you ? ' · you' : ''}</span><span class="bar">${e.marks.map((m) => MARK_GLYPH[m]).join('')}</span>${e.glimpses ? '<span class="gl" title="Glimpse used">🔮</span>' : ''}<strong>${e.strokes}</strong></li>`).join('')
        + (leaderboard.online ? '' : '<li class="muted">Only your score so far. Global and friend boards go live with sync.</li>') : '<li class="muted">No scores yet</li>';
    });
  }

  private async copyCard() {
    const text = this.cardText, b = document.querySelector<HTMLButtonElement>('#copy-card');
    let ok = false;
    try { await navigator.clipboard.writeText(text); ok = true; } catch {
      // Older browsers and plain-http LAN testing have no async clipboard.
      const t = document.createElement('textarea');
      t.value = text; t.style.position = 'fixed'; t.style.opacity = '0';
      document.body.appendChild(t); t.select();
      try { ok = document.execCommand('copy'); } catch { ok = false; }
      t.remove();
    }
    if (b) { b.textContent = ok ? 'Copied!' : 'Select the text to copy'; setTimeout(() => { b.textContent = 'Copy scorecard'; }, 1800); }
  }

  private async shareCard() {
    try { await navigator.share({ text: this.cardText }); } catch { /* Dismissed. */ }
  }

  practiceDone(r: Round, name: string, k: string) {
    const rec = save.daily[k], me = r.players[0].strokes;
    this.show(`<div class="lower"><span class="kicker">Practice</span><h2>${name}</h2><p class="lead">${me} on a par ${r.def.par}, ${toPar(me - r.def.par)}.${rec?.status === 'done' ? ` Your official score stays ${scoreLine(rec.strokes!, rec.par!, rec.pickedUp)}.` : ''}</p>
      <nav class="row-btns"><button class="main go" data-do="practice">Again</button>${rec?.status === 'done' ? '<button data-do="daily-result">Today’s result</button>' : ''}<button data-do="home">Home</button></nav></div>`, 'hole-screen');
  }

  /** Guest profile now; the sign-in that syncs it arrives with the Worker. */
  account() {
    const days = doneDays().length, owned = ownsFullPass() ? 'Full Game Pass' : save.owned.planets.map((id) => planet(id).name).join(', ') || 'None yet';
    this.modal(`<h2>Account</h2>
      <p class="sub">Playing as a guest on this device. Your daily scores and streak are saved here.</p>
      <label class="field"><span>Display name</span><input id="acct-name" maxlength="24" value="${esc(save.profile.name)}" autocomplete="nickname"></label>
      <dl class="facts"><div><dt>Days played</dt><dd>${days}</dd></div><div><dt>Streak</dt><dd>${streakNow()}</dd></div><div><dt>Unlocked</dt><dd>${owned}</dd></div></dl>
      <section class="signin"><h3>Sign in to sync</h3>
        <ul class="perks"><li>Your streak, scores and unlocked planets on every device</li><li>Friend leagues for your group chats</li><li>Restore purchases anywhere</li></ul>
        <div class="row-btns"><button disabled>Continue with email</button><button disabled>Continue with Google</button><button disabled>Continue with Apple</button></div>
        <p class="sub">Coming soon. Guest progress carries over when you sign in.</p></section>
      ${PREVIEW_STORE ? `<section class="dev"><h3>Preview store <em>developer preview</em></h3><p class="sub">No payments yet. These simulate purchases on this device only.</p>
        <div class="row-btns">${PLANETS.map((q) => `<button data-do="unlock" data-v="${q.id}" ${ownsPlanet(q.id) ? 'disabled' : ''}>Unlock ${q.name}</button>`).join('')}<button data-do="unlock" data-v="full" ${ownsFullPass() ? 'disabled' : ''}>Full Game Pass</button><button data-do="revoke">Reset purchases</button></div></section>` : ''}
      <button class="main go" data-do="close">Done</button>`);
    const n = document.querySelector<HTMLInputElement>('#acct-name')!;
    n.addEventListener('change', () => { const v = n.value.trim().slice(0, 24); if (v) { save.profile.name = v; persist(); } });
  }

  /** The checkout step. Stripe Checkout opens here in Phase 2; the preview build unlocks locally instead. */
  offer(what: string) {
    const full = what === 'full', p = full ? null : planet(what);
    if (!full && !p) return;
    const title = full ? 'Full Game Pass' : `Unlock ${p!.name}`;
    const courses = full ? [] : COURSES.filter((c) => c.planet === p!.id);
    this.modal(`<span class="kicker">${full ? 'Every planet' : 'Planet unlock'}</span><h2>${title}</h2>
      <p class="sub">${full ? 'Every planet and course in Far Green, including every planet added later. One purchase, all devices.' : `All of ${p!.name}: ${courses.map((c) => c.name).join(', ')}${bossFor(p!.id) ? `, and ${bossFor(p!.id)!.name}` : ''}. Play any time, with progress saved across devices.`}</p>
      <p class="price">${full ? PRICES.full : PRICES.planet} <span>one time · preview price</span></p>
      <p class="sub">Secure checkout opens here once accounts and payments are live.${PREVIEW_STORE ? ' In this preview build you can unlock on this device to try the flow.' : ''}</p>
      <div class="row-btns">${PREVIEW_STORE ? `<button class="main go" data-do="unlock" data-v="${what}">Preview: unlock now</button>` : '<button class="main go" disabled>Checkout · soon</button>'}<button data-do="close">Not now</button></div>
      ${full ? '' : `<p class="sub pass">Or get the <button class="link" data-do="offer" data-v="full">Full Game Pass</button> for ${PRICES.full}.</p>`}`);
  }

  private unlock(what: string) {
    if (!PREVIEW_STORE) return;
    if (what === 'full') grantFullPass(); else grantPlanet(what);
    const wasAccount = !!document.querySelector('#acct-name');
    if (wasAccount) this.account(); else this.closeModal();
    this.toast(what === 'full' ? 'Full Game Pass unlocked' : `${planet(what).name} unlocked`, 'Preview purchase, saved on this device', 2400);
    this.refresh();
  }

  pin(text: string) { $('#h-pin').textContent = text; }

  meter(power: number, drift: number, ring: number | null, phase: string) {
    $('#fill').style.transform = `scaleX(${power / 1.08})`;
    $('#fill').classList.toggle('over', power > 1.001);
    $('#pct').textContent = phase === 'ready' ? '' : `${Math.round(power * 100)}%`;
    $('#drift').style.transform = `translateX(${drift * 60}px)`;
    const r = $('#ring');
    r.hidden = ring === null;
    if (ring !== null) { r.style.setProperty('--s', String(Math.max(0.35, 1 + ring * 3.4))); r.classList.toggle('near', Math.abs(ring) < 0.06); }
  }
}
