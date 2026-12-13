import { COURSES } from './data/courses';
import { persist, save } from './store';

/**
 * What the player owns. Today this is stored on the device. In Phase 2 the Worker is the source of truth: Stripe
 * checkout webhooks write purchases to D1, and the client mirrors them here after sign-in.
 */

/** Preview build: purchases are simulated locally so the unlock flow can be clicked through. Turn off when Stripe lands. */
export const PREVIEW_STORE = true;
/** Placeholder prices for the preview. */
export const PRICES = { planet: '$3.99', full: '$14.99' };

export const ownsFullPass = () => save.owned.full;
export const ownsPlanet = (id: string) => save.owned.full || save.owned.planets.includes(id);
export const canPlayCourse = (courseId: string) => {
  const c = COURSES.find((k) => k.id === courseId);
  return !!c && ownsPlanet(c.planet);
};

export function grantPlanet(id: string) {
  if (!save.owned.planets.includes(id)) save.owned.planets.push(id);
  persist();
}
export function grantFullPass() { save.owned.full = true; persist(); }
export function revokeAll() { save.owned = { planets: [], full: false }; persist(); }
