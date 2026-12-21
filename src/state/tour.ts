// The guided tour: which step is showing, and whether this browser has already seen it.

import { useUI } from './store';
import { unfoldAll } from './prefs';
import { finishTour } from '@/game';

const KEY = 'waretrack.tour.v1';
const read = (): string | null => { try { return localStorage.getItem(KEY); } catch { return null; } };
const write = (v: string): void => { try { localStorage.setItem(KEY, v); } catch { /* private mode: the tour is simply offered again */ } };

export const tourSeen = (): boolean => read() != null;
// The tour is given in the live yard, on the Shift panel (setTool also leaves the past, if it is on screen).
export const startTour = (): void => { useUI.getState().setTool('play'); useUI.setState({ tour: 0, invite: false }); unfoldAll(); }; // the tour points at the cards: they are all brought out for it
export const dismissInvite = (): void => { write('skipped'); useUI.setState({ invite: false }); };
export function endTour(finished: boolean): void {
  write(finished ? 'done' : 'skipped');
  useUI.setState({ tour: null, invite: false });
  if (finished) finishTour();
}
// Offer the tour to someone who has never seen it.
export function offerTour(): void {
  if (!tourSeen()) useUI.setState({ invite: true });
}
