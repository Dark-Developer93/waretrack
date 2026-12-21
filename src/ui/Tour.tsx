// The guided tour: a spotlight on one part of the page at a time, with a card that says what it is for.
// Nothing is blocked while it runs. Steps that ask for an action move on by themselves once it is done.

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { world, useUI, useTick, cameraApi } from '@/state/store';
import { game } from '@/game';
import { needsBay } from '@/sim/engine';
import { startTour, endTour, dismissInvite } from '@/state/tour';
import { t } from '@/i18n';
import { Icon } from './icons';
import type { Site } from '@/sim/types';

/** The career numbers a step compares against, as they stood when the step opened. */
interface Base { manual: number }
interface Step {
  id: string; title: string; text: string;
  /** what the step points at: a CSS selector, or a place in the yard */
  target?: string; point?: () => [x: number, y: number, z: number];
  /** sets the page up for the step */
  enter?: () => void;
  /** why the step cannot be done this minute, if it cannot */
  wait?: () => string | null;
  /** true once the player has done it */
  done?: (base: Base) => boolean;
  /** what "Next" does for the player if they would rather not do the step themselves */
  help?: () => void;
}
interface Rect { x: number; y: number; w: number; h: number; round?: boolean }
interface Size { w: number; h: number }
interface Spot { x: number; y: number; w?: number }

const site = (): Site => world.sites[useUI.getState().siteIdx];

const STEPS: Step[] = [
  {
    id: 'look', title: 'Everything is clickable',
    text: 'This yard is live. Click a truck, a forklift, a bay or a rack to see what it is doing right now.',
    point: () => { const s = site(); const o = s.trucks.find((tr) => tr.state === 'docked') ?? s.forklifts[0]; return [o.x, 1.4, o.z]; },
    done: () => !!useUI.getState().sel,
    help: () => useUI.getState().select({ type: 'forklift', id: site().forklifts[0].id }),
  },
  {
    id: 'detail', target: '.detail', title: 'Live details',
    text: 'This panel shows whatever you picked. The 3D view and the cards read the same data, so they always agree.',
  },
  {
    id: 'auto', target: '.mode', title: 'Take the wheel',
    text: 'Autopilot gives every truck a bay, and nothing more: incidents and upgrades are always your call. Switch it off to pick the bays yourself and earn full XP.',
    done: () => useUI.getState().manual,
    help: () => useUI.getState().setManual(true),
  },
  {
    id: 'dispatch', target: '.dispatch', title: 'Send a truck to a bay',
    text: 'Trucks that need a bay line up here. Press a bay number, or drag the truck onto a bay in the yard. The bay nearest the product earns a bonus.',
    enter: () => { const u = useUI.getState(); if (u.tool !== 'play') u.setTool('play'); if (!u.manual) u.setManual(true); },
    wait: () => (needsBay(site(), world.t).length ? null : t('No truck needs a bay this minute. The next one is on its way.')),
    done: (base) => game.counters.manual > base.manual,
  },
  {
    id: 'goals', target: '.goals', title: 'Stars, goals and coins',
    text: 'A fast turnaround earns up to three stars. Shift goals pay XP, and on-time deliveries pay coins.',
    // the goals sit below the story card: bring them into view before pointing at them
    enter: () => { const u = useUI.getState(); if (u.tool !== 'play') u.setTool('play'); requestAnimationFrame(() => document.querySelector('.goals')?.scrollIntoView({ block: 'nearest' })); },
  },
  {
    id: 'rail', target: '.rail', title: 'More to do',
    text: 'Career holds the story and your badges. Challenges are fixed shifts scored with stars. Upgrades spend your coins on forklifts, bays, a bigger warehouse and more. Settings can replay this tour.',
  },
  {
    id: 'time', target: '.live', title: 'Your clock',
    text: 'Pause or speed up time here. Now and then something goes wrong in the yard and asks for your call.',
  },
];

const same = (a: Rect | null, b: Rect | null): boolean => (!a && !b) || (!!a && !!b && Math.abs(a.x - b.x) < 0.6 && Math.abs(a.y - b.y) < 0.6 && Math.abs(a.w - b.w) < 0.6 && Math.abs(a.h - b.h) < 0.6);

function measure(step: Step): Rect | null {
  if (step.point) {
    const p = cameraApi.project(...step.point());
    return p ? { x: p.x - 48, y: p.y - 48, w: 96, h: 96, round: true } : null;
  }
  const el = step.target ? document.querySelector(step.target) : null;
  if (!el) return null;
  const r = el.getBoundingClientRect();
  if (r.width === 0) return null;
  return { x: r.left - 6, y: r.top - 6, w: r.width + 12, h: r.height + 12 };
}

// Where the card goes: beside the spotlight on a wide screen, pinned to an edge on a narrow one.
function place(rect: Rect | null, card: Size, vw: number, vh: number): Spot {
  const m = 12, gap = 14;
  if (vw < 700) {
    const low = !!rect && rect.y + rect.h / 2 > vh / 2;
    return { x: 16, y: low ? m : vh - card.h - m, w: vw - 32 };
  }
  if (!rect) return { x: (vw - card.w) / 2, y: vh * 0.3 };
  const clampX = (x: number): number => Math.min(vw - card.w - m, Math.max(m, x));
  const clampY = (y: number): number => Math.min(vh - card.h - m, Math.max(m, y));
  const options: (Spot | false)[] = [
    rect.x + rect.w + gap + card.w <= vw - m && { x: rect.x + rect.w + gap, y: clampY(rect.y) },
    rect.x - gap - card.w >= m && { x: rect.x - gap - card.w, y: clampY(rect.y) },
    rect.y + rect.h + gap + card.h <= vh - m && { x: clampX(rect.x), y: rect.y + rect.h + gap },
    rect.y - gap - card.h >= m && { x: clampX(rect.x), y: rect.y - gap - card.h },
  ];
  return options.find((o): o is Spot => !!o) ?? { x: clampX(rect.x), y: clampY(rect.y + rect.h + gap) };
}

export function Tour() {
  const i = useUI((s) => s.tour);
  return i == null ? null : <Coach key={i} i={i} />;
}

function Coach({ i }: { i: number }) {
  useTick();
  useUI((u) => u.sel); useUI((u) => u.manual); // steps that wait on these should not wait for the next tick
  const step = STEPS[i];
  const last = i === STEPS.length - 1;
  const [rect, setRect] = useState(() => measure(step));
  const [size, setSize] = useState({ w: 320, h: 180 });
  const [view, setView] = useState({ w: window.innerWidth, h: window.innerHeight });
  const card = useRef<HTMLDivElement>(null);
  const base = useRef<Base>({ manual: game.counters.manual });
  const [doneAt, setDoneAt] = useState(0);
  const go = (n: number): void => useUI.setState({ tour: n });
  const next = (): void => (last ? endTour(true) : go(i + 1));

  // set the step up, bring its target into view, and keep the spotlight on it as things move
  useLayoutEffect(() => { step.enter?.(); }, [step]);
  useEffect(() => {
    let raf = 0, scrolled = false;
    const loop = (): void => {
      let r = measure(step);
      if (!scrolled && step.point && window.innerWidth < 1000) {
        scrolled = true;
        const top = document.querySelector('.stage')?.getBoundingClientRect().top ?? 72;
        window.scrollBy(0, top - 72);
        r = measure(step);
      }
      if (r && !scrolled && step.target && window.innerWidth < 1000) {
        // stacked layout: bring the target to just under the top of the screen, clear of the card below
        scrolled = true;
        window.scrollBy(0, r.y - 72);
        r = measure(step);
      }
      setRect((old) => (same(old, r) ? old : r));
      setView((v) => (v.w === window.innerWidth && v.h === window.innerHeight ? v : { w: window.innerWidth, h: window.innerHeight }));
      raf = requestAnimationFrame(loop);
    };
    loop();
    // Escape leaves the tour, unless it was pressed to close a menu or to cancel a drag
    const key = (e: KeyboardEvent): void => { if (e.key === 'Escape' && !useUI.getState().drag && !document.querySelector('.pop')) endTour(false); };
    window.addEventListener('keydown', key);
    return () => { cancelAnimationFrame(raf); window.removeEventListener('keydown', key); };
  }, [step]);

  // The card's size depends on its text, so it is measured after every render. The update is skipped
  // when nothing changed, which is what stops this from looping.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    const r = card.current?.getBoundingClientRect();
    if (!r) return;
    setSize((s) => (Math.abs(s.w - r.width) < 1 && Math.abs(s.h - r.height) < 1 ? s : { w: r.width, h: r.height }));
  });

  // an action step moves on by itself a moment after the action
  const done = step.done ? step.done(base.current) : false;
  useEffect(() => {
    if (!done) return undefined;
    setDoneAt(Date.now());
    const id = setTimeout(next, 1100);
    return () => clearTimeout(id);
  }, [done]); // eslint-disable-line react-hooks/exhaustive-deps

  // each step is a new card: move focus to it, so the keyboard and a screen reader follow the tour
  useEffect(() => { card.current?.focus({ preventScroll: true }); }, []);

  const at = place(rect, size, view.w, view.h);
  const waiting = !done && step.wait?.();
  return (
    <div className="tour" role="dialog" aria-label={t('Guided tour')}>
      <div className={`tour__hole${rect?.round ? ' tour__hole--round' : ''}${rect ? '' : ' tour__hole--none'}`}
        style={rect ? { left: rect.x, top: rect.y, width: rect.w, height: rect.h } : undefined} />
      <div ref={card} tabIndex={-1} className="card tour__card" style={{ left: at.x, top: at.y, width: at.w }}>
        <small className="eyebrow">{t('Tour · {i} of {n}', { i: i + 1, n: STEPS.length })}</small>
        <h2>{t(step.title)}</h2>
        <p>{t(step.text)}</p>
        {step.done && (
          <p className={`tour__state${done ? ' tour__state--done' : ''}`} aria-live="polite">
            {done ? <><Icon name="check" size={14} />{t('Done')}</> : <><i />{waiting || t('Waiting for you to try it')}</>}
          </p>
        )}
        <div className="tour__actions">
          <button type="button" className="link" onClick={() => endTour(false)}>{t('Skip tour')}</button>
          {i > 0 && <button type="button" className="btn" onClick={() => go(i - 1)}>{t('Back')}</button>}
          <button type="button" className={`btn${step.done && !done ? '' : ' btn--primary'}`}
            onClick={() => { if (step.done && !done) step.help?.(); if (!doneAt) next(); }}>
            {last ? t('Finish') : step.done && !done ? (step.help ? t('Do it for me') : t('Skip this step')) : t('Next')}
          </button>
        </div>
      </div>
    </div>
  );
}

// The offer shown once to someone new.
export function TourInvite() {
  const show = useUI((s) => s.invite && s.tour == null);
  if (!show || game.run) return null;
  return (
    <aside className="card invite" aria-label={t('Guided tour')}>
      <span className="card__icon"><Icon name="route" /></span>
      <span className="invite__text">
        <b>{t('New here?')}</b>
        <small>{t('A one-minute tour shows how to run the yard.')}</small>
      </span>
      <button type="button" className="btn btn--primary" onClick={startTour}>{t('Start tour')}</button>
      <button type="button" className="invite__close" aria-label={t('No thanks')} title={t('No thanks')} onClick={dismissInvite}><Icon name="close" size={15} /></button>
    </aside>
  );
}
