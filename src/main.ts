import '@fontsource-variable/instrument-sans/standard.css';
import '@fontsource-variable/jetbrains-mono';
import './ui/style.css';
import './ui/orbit.css';
import { Game } from './game';

const canvas = document.querySelector<HTMLCanvasElement>('#view')!;
let game: Game | null = null;
try {
  game = new Game(canvas);
} catch (e) {
  console.error(e);
  const s = document.querySelector<HTMLElement>('#screen')!;
  s.hidden = false;
  document.documentElement.dataset.ready = '1';
  s.innerHTML = '<div class="title"><h1>FAR<br>GREEN</h1><p>This browser could not start WebGL 2. Turn on hardware acceleration, or try a current version of Chrome, Edge or Firefox.</p></div>';
}

if (game) {
  const g = game;
  let last = performance.now();
  const frame = (now: number) => {
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    g.update(dt);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  // The boot screen covers the page until the first frame has actually been drawn.
  requestAnimationFrame(() => requestAnimationFrame(() => { document.documentElement.dataset.ready = '1'; }));
  if (import.meta.env.DEV) (window as unknown as { fg: Game }).fg = g;
}
