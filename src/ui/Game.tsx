// The game layer's UI: autopilot switch, player level, shift goals, the dispatch queue, toasts and confetti.

import { useEffect, useRef, useState } from 'react';
import { world, useUI, useTick, useLive, sendToBay, answer, resetEverything } from '@/state/store';
import { game, levelOf, rankText, levelBonus, MAX_LEVEL, BADGES, CHAPTERS, storyAt, goalProgress, goalText, leagueTable, purse, costOf, autoRate } from '@/game';
import { t } from '@/i18n';
import { calm } from '@/state/prefs';
import { needsBay, waitOnSite } from '@/sim/engine';
import { carrierOf, mins, num, openBays, bayFree, incidentView } from '@/sim/select';
import { Icon, StarShape } from './icons';
import { Fold } from './Fold';
import { Bar, ClassChip } from './Cards';
import { usePopover } from './hooks';
import type { Site } from '@/sim/types';

export function Stars({ n, of = 3 }: { n: number; of?: number }) {
  return (
    <span className="stars" role="img" aria-label={t('{n} of {of} stars', { n, of })}>
      {Array.from({ length: of }, (_, i) => <StarShape key={i} className={i < n ? 'on' : ''} />)}
    </span>
  );
}

/* ---------- top bar ---------- */

export function ModeSwitch() {
  const manual = useUI((s) => s.manual);
  const rate = useLive(() => Math.round(autoRate(world.sites[useUI.getState().siteIdx].id) * 100));
  return (
    <button type="button" className="mode" role="switch" aria-checked={!manual}
      title={manual ? t('You pick the bay for every truck. Switch autopilot on to have it do that for you.') : t('Autopilot gives each truck a bay. Incidents, rush orders and upgrades stay your call. Switch it off to pick the bays yourself for full XP.')}
      onClick={() => useUI.getState().setManual(!manual)}>
      <span className="mode__track"><i /></span>
      <span className="mode__text"><b>{t('Autopilot')}</b><small>{manual ? t('off · full XP') : t('on · {p}% XP', { p: rate })}</small></span>
    </button>
  );
}

export function PlayerChip() {
  useTick();
  const [open, setOpen, ref] = usePopover();
  const [confirm, setConfirm] = useState(false);
  const lv = levelOf(game.xp);
  const siteId = world.sites[useUI((s) => s.siteIdx)].id;
  const earned = BADGES.filter((b) => game.badges[b.id]).length;
  return (
    <div className="player" ref={ref}>
      <button type="button" className="player__btn" aria-expanded={open} aria-label={t('Level {level}, {title}. Open career', { level: lv.level, title: rankText(lv) })}
        onClick={() => { setOpen(!open); setConfirm(false); }}>
        <span className="ring" style={{ '--p': lv.pct }}><b>{lv.level}</b></span>
        <span className="player__text"><b>{rankText(lv)}</b><small className="num">{t('{a} XP ·', { a: num(game.xp) })}{' '}<span className="coins"><Icon name="coin" size={12} />{num(game.coins)}</span></small></span>
      </button>
      {open && (
        <div className="pop pop--career">
          <div className="career__head">
            <span className="ring ring--lg" style={{ '--p': lv.pct }}><b>{lv.level}</b></span>
            <span className="career__title">
              <b>{rankText(lv)}</b>
              <small className="num">{lv.next ? t('{a} / {b} XP to level {c}', { a: num(game.xp - lv.cur), b: num(lv.next - lv.cur), c: lv.level + 1 }) : t('{a} XP · top rank', { a: num(game.xp) })}</small>
              <Bar value={lv.pct} label={t('Progress to next level')} />
              {lv.level < MAX_LEVEL && <small className="career__next">{t('Level {n} pays', { n: lv.level + 1 })}{' '}<span className="coins"><Icon name="coin" size={11} />{levelBonus(lv.level + 1)}</span></small>}
            </span>
          </div>
          <dl className="career__stats">
            <div><dt>{t('Coins')}</dt><dd className="num">{num(game.coins)}</dd></div>
            <div><dt>{t('Streak')}</dt><dd className="num">{game.streak}</dd></div>
            <div><dt>{t('Best')}</dt><dd className="num">{game.best}</dd></div>
            <div><dt>{t('Trucks')}</dt><dd className="num">{game.counters.trucks}</dd></div>
          </dl>

          <button type="button" className="career__more" onClick={() => { setOpen(false); useUI.getState().setTool('career'); }}>
            <span className="badge"><Icon name="star" size={17} /></span>
            <span><b>{t('Story and badges')}</b><small>{t('Chapter {a} of {b}', { a: Math.min(storyAt() + 1, CHAPTERS.length), b: CHAPTERS.length })}{' · '}{t('{earned} of {length} badges', { earned, length: BADGES.length })}</small></span>
            <Icon name="chevR" size={15} />
          </button>

          <h3 className="sub">{t('Site league')}{' '}<small>{t('today\'s score')}</small></h3>
          <ol className="league">
            {leagueTable(world).map((row, i) => (
              <li key={row.id} className={row.id === siteId ? 'me' : ''}>
                <span className="league__rank num">{i + 1}</span>
                <span className="league__name"><b>{row.name}</b><small>{t('{trucks} trucks · {a} avg stars', { trucks: row.trucks, a: row.trucks ? (row.stars / row.trucks).toFixed(1) : '–' })}</small></span>
                <b className="num">{num(row.score)}</b>
              </li>
            ))}
          </ol>

          <p className="career__foot">{t('Progress is saved in this browser.')}{' '}{confirm
              ? <><button type="button" className="link" onClick={() => { resetEverything(); setConfirm(false); }}>{t('Yes, reset to level 1')}</button> · <button type="button" className="link" onClick={() => setConfirm(false)}>{t('Keep it')}</button></>
              : <button type="button" className="link" onClick={() => setConfirm(true)}>{t('Reset career')}</button>}
          </p>
        </div>
      )}
    </div>
  );
}

/* ---------- shift goals ---------- */

export function Goals() {
  useTick();
  const manual = useUI((s) => s.manual);
  const auto = autoRate(world.sites[useUI.getState().siteIdx].id);
  return (
    <section className="card goals" aria-label={t('Shift goals')}>
      <header className="card__head">
        <Fold id="goals" icon="target" name={t('Shift goals')} />
        <h2>{t('Shift goals')}</h2>
        <span className={`streak${game.streak >= 3 ? ' streak--hot' : ''}`} title={t('On-time delivery streak')}>
          <Icon name="flame" size={14} /><b className="num">{game.streak}</b>
        </span>
      </header>
      <ul className="goals__list">
        {game.goals.map((g) => {
          const p = goalProgress(g);
          return (
            <li key={g.id}>
              <span className="goals__text">{goalText(g)}</span>
              <b className="goals__xp num">{t('+{a} XP', { a: Math.round(g.xp * (manual && g.clean ? 1 : auto)) })}</b>
              <Bar value={p} max={g.goal} label={t('{p} of {goal}', { p, goal: g.goal })} />
              <small className="num">{p}/{g.goal}</small>
            </li>
          );
        })}
      </ul>
      {!manual && (
        <p className="goals__foot">
          <button type="button" className="link" onClick={() => useUI.getState().setManual(true)}>{t('Take over dispatch')}</button>{' '}{t('for full XP.')}</p>
      )}
    </section>
  );
}

/* ---------- dispatch queue ---------- */

// In manual mode this is the player's job list. On autopilot it only shows up when there is something to
// pick: autopilot will give those trucks a bay, but the player may do it first.
export function Dispatch({ site }: { site: Site }) {
  useTick();
  const manual = useUI((s) => s.manual);
  const now = world.t;
  const list = needsBay(site, now);
  if (!manual && !list.length) return null;
  const bays = openBays(site);
  const free = bays.filter((b) => bayFree(site, b, now)).length;
  return (
    <section className="card dispatch" aria-label={t('Dispatch queue')}>
      <header className="card__head">
        <Fold id="dispatch" icon="hand" name={t('Dispatch queue')} className="card__icon card__icon--warn" />
        <h2>{manual ? t('Dispatch') : t('Coming up')}</h2>
        <span className="card__aside">{t('{free} of {length} bays free', { free, length: bays.length })}</span>
      </header>
      {list.length === 0 && (
        <>
          <p className="dispatch__empty">{t('All clear. Trucks that need a bay will line up here.')}</p>
          <p className="dispatch__hint">{t("Pick the bay nearest the product's storage for a smart-pick bonus. Autopilot takes a truck after 25 min.")}</p>
        </>
      )}
      {list.slice(0, 4).map((sh) => {
        const sku = site.skuById[sh.skuId];
        const waited = waitOnSite(sh, now);
        const tone = waited > 18 * 60 ? 'crit' : waited > 8 * 60 ? 'warn' : '';
        return (
          <div key={sh.id} className={`call${bays.length > 4 ? ' call--many' : ''}`}>
            <button type="button" className="call__main" onClick={() => useUI.getState().select({ type: 'shipment', id: sh.id })}>
              <span className="call__line"><i className="dot" style={{ background: carrierOf(sh).ink }} /><b>{sh.truck}</b><span className="muted">{sh.dir === 'OUT' ? t('Load') : t('Unload')} {sh.pallets}</span><ClassChip cls={sh.cls} /></span>
              <small>{t(sku.name)} · {t(sku.location)}</small>
              <small className={`call__wait ${tone}`}>
                {sh.truckId ? t('waiting {a} min', { a: mins(waited) }) : sh.arriveAt > now ? t('arrives in {a} min', { a: mins(sh.arriveAt - now) }) : t('at the gate')}
              </small>
            </button>
            <span className="call__bays" role="group" aria-label={t('Send {truck} to a bay', { truck: sh.truck })}>
              {bays.map((bay) => (
                <button key={bay.id} type="button" disabled={!bayFree(site, bay, now)} aria-label={t('Bay {n}{a}', { n: bay.n, a: bayFree(site, bay, now) ? '' : t(', not available') })}
                  title={bayFree(site, bay, now) ? t('Send to bay {n}', { n: bay.n }) : t('Bay {n} is not available', { n: bay.n })}
                  onClick={() => sendToBay(sh.id, bay.id)}>{bay.n}</button>
              ))}
            </span>
          </div>
        );
      })}
      {list.length > 4 && <p className="dispatch__more">{t('+{a} more waiting', { a: list.length - 4 })}</p>}
      {!manual && <p className="dispatch__hint">{t('Autopilot gives each of these a bay in its turn. Pick one yourself first and that shipment pays full XP.')}</p>}
      <p className="dispatch__hint dispatch__hint--drag"><Icon name="hand" size={12} />{t('In the yard: drag a waiting truck onto a bay, or a forklift onto a busy bay.')}</p>
    </section>
  );
}

/* ---------- incidents: always the player's call, autopilot or not ---------- */

export function Incidents({ site }: { site: Site }) {
  useTick();
  const now = world.t;
  const open = site.incidents.filter((i) => i.state === 'open');
  if (!open.length) return null;
  return (
    <section className="card incidents" aria-label={t('Incidents')}>
      <header className="card__head">
        <Fold id="incidents" icon="alert" name={t('Incidents')} className="card__icon card__icon--crit" />
        <h2>{t('Incidents')}</h2>
        <span className="card__aside">{t('your call')}</span>
      </header>
      {open.map((inc) => {
        const v = incidentView(site, inc, now, (choice) => costOf(site.id, choice));
        return (
          <div key={v.id} className="incident">
            <button type="button" className="incident__main" disabled={!v.sel} onClick={() => v.sel && useUI.getState().select(v.sel)}>
              <span className="incident__icon"><Icon name={v.icon} size={17} /></span>
              <span className="incident__text"><b>{v.title}</b><small>{v.text}</small></span>
            </button>
            <span className="incident__timer" role="img" aria-label={t('{n} min to decide', { n: mins(v.left) })}><i style={{ width: `${(100 * v.left) / v.span}%` }} /></span>
            <span className="incident__options">
              {v.options.map((o, i) => (
                <button key={o.key} type="button" className={i === 0 ? 'primary' : ''} disabled={o.cost > purse()}
                  title={o.cost > purse() ? t('Not enough coins') : undefined} onClick={() => answer(v.id, o.key)}>
                  {o.label}{o.cost > 0 && <span className="cost"><Icon name="coin" size={12} />{o.cost}</span>}
                </button>
              ))}
            </span>
          </div>
        );
      })}
    </section>
  );
}

/* ---------- toasts and confetti ---------- */

export function Toasts() {
  useLive(() => game.toasts.map((x) => x.id).join());
  return (
    <div className="toasts" aria-live="polite">
      {game.toasts.map((x) => (
        <div key={x.id} className={`toast toast--${x.tone}`}>
          <span className="toast__icon"><Icon name={x.icon} size={17} /></span>
          <span className="toast__text"><b>{x.title}</b><small>{x.text}</small></span>
        </div>
      ))}
    </div>
  );
}

const COLORS = ['#2f6bff', '#7ba3ff', '#f5c64a', '#19a79b', '#f2793a', '#ffffff'];
export function Confetti() {
  const burst = useLive(() => game.burst);
  const [pieces, setPieces] = useState<{ id: string; color: string; x: number; y: number; r: number; d: number; w: number }[]>([]);
  const shown = useRef(burst); // what was celebrated before this was put on the page is not celebrated again
  useEffect(() => {
    if (burst === shown.current) return undefined;
    shown.current = burst;
    if (calm()) return undefined;
    setPieces(Array.from({ length: 36 }, (_, i) => ({
      id: `${burst}-${i}`, color: COLORS[i % COLORS.length],
      x: (Math.random() - 0.5) * 420, y: 160 + Math.random() * 260, r: (Math.random() - 0.5) * 900, d: Math.random() * 0.25, w: 6 + Math.random() * 6,
    })));
    const timer = setTimeout(() => setPieces([]), 2100);
    return () => clearTimeout(timer);
  }, [burst]);
  if (!pieces.length) return null;
  return (
    <div className="confetti" aria-hidden="true">
      {pieces.map((p) => (
        <i key={p.id} style={{ background: p.color, width: p.w, height: p.w * 0.6, '--x': `${p.x}px`, '--y': `${p.y}px`, '--r': `${p.r}deg`, animationDelay: `${p.d}s` }} />
      ))}
    </div>
  );
}
