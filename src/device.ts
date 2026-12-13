/** What kind of screen and pointer the game is running on. Read once at start. */
const mq = (q: string) => typeof matchMedia === 'function' && matchMedia(q).matches;

/** A touch screen is the main way to play: no fine pointer, so no mouse and probably no keyboard. */
export const touch = mq('(pointer: coarse)') && !mq('(any-pointer: fine)');
/** A phone-sized touch screen. Starts on the lighter graphics tier. */
export const phone = touch && typeof screen !== 'undefined' && Math.min(screen.width, screen.height) <= 600;
/** Mobile GPUs pay for every pixel: never render above this pixel ratio on touch screens. 2x is Retina-sharp; 3x costs 2.25x the pixels for little visible gain. */
export const MAX_TOUCH_DPR = 2;

if (typeof document !== 'undefined') document.documentElement.dataset.input = touch ? 'touch' : 'mouse';
