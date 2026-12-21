// Insights: what is holding the yard back, where forklift time goes, and a timeline to look back on.

import { useEffect, useRef } from 'react';
import { world, useUI, useTick, currentSite, liveWorld, timeSpan, siteAgo, seek, goLive } from '@/state/store';
import { insights, slotting } from '@/sim/insights';
import { hhmm, mins } from '@/sim/select';
import { t } from '@/i18n';
import { Icon, PauseGlyph, PlayGlyph } from './icons';
import { Fold } from './Fold';
import { presetLab } from './Lab';
import type { TimeKey } from '@/sim/insights';
import type { Change } from '@/sim/whatif';
import type { MarkKind, Sel, Site } from '@/sim/types';

const WINDOW = 2 * 3600;
const PARTS: [key: TimeKey, label: string][] = [
  ['loaded', 'Carrying'], ['empty', 'Driving empty'], ['handle', 'Lifting'], ['idle', 'Idle'], ['charge', 'Charging'], ['down', 'Out of service'],
];
const pct = (v: number): string => `${Math.round(v * 100)}%`;

export function Insights({ site }: { site: Site }) {
  useTick();
  const heat = useUI((s) => s.heat);
  const replay = useUI((s) => s.replay);
  const r = insights(site, world.t, siteAgo(WINDOW));
  const tryIt = (change: Partial<Change>) => (): void => { goLive(); presetLab(site.id, change); useUI.getState().setTool('lab'); };
  const show = (type: Sel['type'], id: string) => (): void => useUI.getState().select({ type, id });
  return (
    <section className="card insights" aria-label={t('Insights')}>
      <header className="card__head">
        <Fold id="insights" icon="chart" name={t('Insights')} />
        <h2>{t('Insights')}</h2>
        <span className="card__aside">{r.sinceStart ? t('today so far') : t('last {n} h', { n: r.hours })}{replay != null ? ` · ${hhmm(world.t)}` : ''}</span>
      </header>

      <ul className="finds">
        {r.findings.map((f, i) => (
          <li key={i} className={`find find--${f.tone}`}>
            <span className="find__icon"><Icon name={f.icon} size={16} /></span>
            <span className="find__text">
              <b>{t(f.title)}</b>
              <small>{t(...f.text)}</small>
              {f.lab && <button type="button" className="link" onClick={tryIt(f.lab)}>{t('Test a fix in What-if')}</button>}
              {f.sku && <button type="button" className="link" onClick={show('sku', f.sku)}>{t('Show the product')}</button>}
              {f.forklift && <button type="button" className="link" onClick={show('forklift', f.forklift)}>{t('Show the forklift')}</button>}
            </span>
          </li>
        ))}
      </ul>

      <h3 className="sub">{t('Forklift time')}<small>{t('{p} busy', { p: pct(r.flBusy) })}</small></h3>
      <ul className="stack">
        {r.fls.map((f) => (
          <li key={f.id}>
            <button type="button" className="stack__id" onClick={() => useUI.getState().select({ type: 'forklift', id: f.id })}>{f.id}</button>
            <span className="stack__bar" role="img" aria-label={PARTS.map(([k, label]) => `${t(label)} ${pct(f.share[k])}`).join(t(', '))}>
              {PARTS.map(([k]) => (f.share[k] > 0.004 ? <i key={k} className={`part part--${k}`} style={{ flexGrow: f.share[k] }} /> : null))}
            </span>
            <span className="stack__n num">{pct(f.busy)}</span>
          </li>
        ))}
      </ul>
      <p className="legend">{PARTS.map(([k, label]) => <span key={k}><i className={`part part--${k}`} />{t(label)}</span>)}</p>

      <h3 className="sub">{t('Bays in use')}<small>{t('{p} on average', { p: pct(r.bayOcc) })}</small></h3>
      <ul className="stack">
        {r.bays.map((b) => (
          <li key={b.id}>
            <button type="button" className="stack__id" onClick={() => useUI.getState().select({ type: 'bay', id: b.id })}>{t('Bay {n}', { n: b.n })}</button>
            <span className="stack__bar" role="img" aria-label={t('In use {p}', { p: pct(b.occ) })}><i className="part part--loaded" style={{ flexGrow: b.occ }} /><i className="part part--none" style={{ flexGrow: 1 - b.occ }} /></span>
            <span className="stack__n num">{pct(b.occ)}</span>
          </li>
        ))}
      </ul>

      <h3 className="sub">{t('Turnarounds')}<small>{r.turns.n ? t('{n} trucks · {m} min on average', { n: r.turns.n, m: r.turns.avg.toFixed(0) }) : t('none yet')}</small></h3>
      {r.turns.n > 0 && (
        <div className="turns" role="img" aria-label={t('The last {n} trucks, slowest {m} min', { n: r.turns.list.length, m: r.turns.worst.toFixed(0) })}>
          {r.turns.list.map((x, i) => (
            <span key={i} title={t('{a} · {b} min{c}', { a: x.dir === 'OUT' ? t('Outbound') : t('Inbound'), b: x.min.toFixed(0), c: x.wait >= 1 ? ` · ${t('waited {n} min', { n: x.wait.toFixed(0) })}` : '' })}>
              <i className={`turn turn--${x.stars}`} style={{ height: `${Math.min(100, (x.min / 40) * 100)}%` }} />
            </span>
          ))}
        </div>
      )}
      {r.turns.n > 0 && <p className="legend"><span><i className="turn turn--3" />{t('3 stars')}</span><span><i className="turn turn--2" />{t('2 stars')}</span><span><i className="turn turn--1" />{t('1 star')}</span></p>}

      <Layout site={site} />

      <label className="setting setting--check">
        <input type="checkbox" checked={heat} onChange={(e) => useUI.setState({ heat: e.target.checked })} />
        <span className="setting__text"><b>{t('Forklift traffic on the ground')}</b><small>{t('Warmer colours mark where forklifts have spent the most time today.')}</small></span>
      </label>
    </section>
  );
}

// Where each product is kept: the longer the run and the bigger its share of the work, the more it costs.
function Layout({ site }: { site: Site }) {
  const s = slotting(site);
  const far = Math.max(...s.rows.map((r) => r.run));
  return (
    <>
      <h3 className="sub">{t('Storage layout')}<small>{t('{m} m a trip on average', { m: s.trip.toFixed(0) })}</small></h3>
      <ul className="stack stack--layout">
        {[...s.rows].sort((a, b) => b.share - a.share).map((r) => (
          <li key={r.sku.id}>
            <button type="button" className="stack__id" onClick={() => useUI.getState().select({ type: 'sku', id: r.sku.id })}>
              {s.best?.a === r && <span className="stack__mark" title={t('Worth moving nearer the bays')}><Icon name="alert" size={12} /></span>}{t(r.sku.name)}
            </button>
            <span className="stack__bar" role="img" aria-label={t('{location}, {m} m from the bays', { location: t(r.sku.location), m: Math.round(r.run) }) + (s.best?.a === r ? `. ${t('Worth moving nearer the bays')}` : '')}>
              <i className={`part part--${s.best?.a === r ? 'handle' : 'loaded'}`} style={{ flexGrow: r.run / far }} /><i className="part part--none" style={{ flexGrow: 1 - r.run / far }} />
            </span>
            <span className="stack__n num">{pct(r.share)}</span>
          </li>
        ))}
      </ul>
      <p className="shop__note">{t('Bar: how far it is kept from the bays. Number: its share of the pallets moved.')}</p>
    </>
  );
}

// The marks drawn on the timeline: [tone, what it is].
const MARKS: Partial<Record<MarkKind, [tone: string, label: string]>> = { incident: ['warn', 'Incident'], late: ['crit', 'Late delivery'], stepIn: ['info', 'Autopilot stepped in'] };

// The bottom card while Insights is open: drag back through the shift, play it again, return to now.
export function Timeline() {
  useTick();
  const replay = useUI((s) => s.replay);
  const speed = useUI((s) => s.speed);
  const pending = useRef<number | null>(null), timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [from, to] = timeSpan();
  const at = replay ?? to;
  const site = liveWorld().sites[useUI.getState().siteIdx] ?? currentSite();
  const marks = site.an.marks.filter((m) => m.t >= from && m.t <= to && MARKS[m.kind]);
  const room = to - from >= 120;
  const scrub = (T: number): void => {
    // rebuilding a moment takes a few milliseconds; do it at most every 50 ms while dragging
    const waiting = pending.current != null;
    pending.current = T;
    if (!waiting) timer.current = setTimeout(() => { const v = pending.current; pending.current = null; if (v != null) seek(v); }, 50);
  };
  useEffect(() => () => clearTimeout(timer.current), []); // a step still waiting does not outlive the card
  const left = (v: number): string => `${(100 * (v - from)) / Math.max(1, to - from)}%`;
  return (
    <section className={`card timeline${replay != null ? ' timeline--replay' : ''}`} aria-label={t('Timeline')}>
      <header className="card__head">
        <Fold id="timeline" icon="clock" name={t('Timeline')} />
        <h2>{t('Timeline')}</h2>
        <span className="card__aside">
          {replay != null ? <><b className="num">{hhmm(at)}</b> · {t('{n} min ago', { n: mins(to - at) })}</> : t('Drag back to see the yard as it was')}
        </span>
      </header>
      <div className="timeline__track">
        <div className="timeline__marks" aria-hidden="true">
          {marks.map((m, i) => <i key={i} className={`mark mark--${MARKS[m.kind]?.[0]}`} style={{ insetInlineStart: left(m.t) }} />)}
        </div>
        <input type="range" min={from} max={to} step={30} value={at} disabled={!room} aria-label={t('Time shown in the yard')}
          aria-valuetext={hhmm(at)} onChange={(e) => scrub(Number(e.target.value))} />
        <div className="timeline__ends num"><span>{hhmm(from)}</span><span>{t('now')} {hhmm(to)}</span></div>
      </div>
      <div className="timeline__foot">
        <button type="button" className="btn" disabled={replay == null} onClick={() => useUI.getState().setSpeed(speed ? 0 : 2)}>
          {speed && replay != null ? <PauseGlyph /> : <PlayGlyph />}{replay != null && speed ? t('Pause') : t('Play from here')}
        </button>
        <button type="button" className="btn btn--primary" disabled={replay == null} onClick={goLive}>{t('Back to live')}</button>
        <p className="legend">
          {Object.entries(MARKS).map(([k, [tone, label]]) => <span key={k}><i className={`mark mark--${tone}`} />{t(label)}</span>)}
        </p>
      </div>
      {replay != null && <p className="timeline__note">{t('You are looking at the past. The live yard is paused and picks up where it stopped.')}</p>}
      {!room && <p className="timeline__note">{t('Nothing to look back on yet. Give the yard a couple of minutes.')}</p>}
    </section>
  );
}
