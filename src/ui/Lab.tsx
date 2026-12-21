// The what-if lab: change something about the yard, run the next hours both ways, compare.

import { useEffect, useRef, useState } from 'react';
import { world, useUI } from '@/state/store';
import { game, upgradeByKey, roman, labRun, describeUpgrade } from '@/game';
import { UPGRADE_MAX } from '@/sim/upgrades';
import { planComparison, NO_CHANGE, isChange, RUNS } from '@/sim/whatif';
import { num } from '@/sim/select';
import { ltr, t } from '@/i18n';
import { Icon } from './icons';
import { Fold } from './Fold';
import type { Change, Comparison } from '@/sim/whatif';
import type { Site, UpgradeKey } from '@/sim/types';

const HOURS = [2, 4, 8];
const ARRIVALS: [change: number, label: string][] = [[-0.25, '−25%'], [0, 'Same'], [0.25, '+25%'], [0.5, '+50%']];
const TRYABLE: UpgradeKey[] = ['speed', 'crew', 'forks', 'battery', 'charger', 'gate', 'tech', 'canopy'];
// What the next `count` tiers of an upgrade cost at a site.
const priceOf = (site: Site, key: UpgradeKey, count = 1): number => upgradeByKey[key].tiers.slice(site.up[key], site.up[key] + count).reduce((n, x) => n + x.cost, 0);

// What was last compared, kept while the panel is closed.
const memo: { siteId: string | null; change: Change; hours: number; result: Comparison | null } = { siteId: null, change: NO_CHANGE, hours: 4, result: null };
// Open the lab with a change already filled in.
export function presetLab(siteId: string, change: Partial<Change>): void { Object.assign(memo, { siteId, change: { ...NO_CHANGE, ...change }, result: null }); }

function Stepper({ label, now, value, min, max, onChange, unit }: { label: string; now: number; value: number; min: number; max: number; onChange: (value: number) => void; unit: string }) {
  return (
    <div className="lab__row">
      <span className="lab__label">{label}</span>
      <span className="stepper" role="group" aria-label={label}>
        <button type="button" disabled={value <= min} aria-label={t('One fewer')} onClick={() => onChange(value - 1)}><Icon name="minus" size={14} /></button>
        <b className={`num${value ? ' changed' : ''}`}>{now + value}</b>
        <button type="button" disabled={value >= max} aria-label={t('One more')} onClick={() => onChange(value + 1)}><Icon name="plus" size={14} /></button>
      </span>
      <small className="lab__was">{value ? t('now {n}', { n: now }) : unit}</small>
    </div>
  );
}

// One line of the result: both values and what the change did to it.
function Row({ label, a, b, unit = '', digits = 0, better = 0, slack = 0.5 }: { label: string; a: number; b: number; unit?: string; digits?: number; better?: number; slack?: number }) {
  const d = b - a;
  const tone = Math.abs(d) < slack || !better ? 'same' : (d > 0) === (better > 0) ? 'good' : 'bad';
  const f = (v: number): string => `${v.toFixed(digits)}${unit}`;
  return (
    <tr>
      <th scope="row">{label}</th>
      <td className="num">{f(a)}</td>
      <td className="num">{f(b)}</td>
      <td className={`num delta delta--${tone}`}>{Math.abs(d) < slack ? '=' : ltr(`${d > 0 ? '+' : '−'}${Math.abs(d).toFixed(digits)}`)}</td>
    </tr>
  );
}

function verdict(r: Comparison): { head: string; tone: 'good' | 'bad' | 'same'; text: string } {
  const dTrucks = r.alt.trucks - r.base.trucks, dTurn = r.alt.turn - r.base.turn, dOtd = (r.alt.otd - r.base.otd) * 100;
  const rel = r.base.score ? (r.alt.score - r.base.score) / Math.abs(r.base.score) : 0;
  const head = rel > 0.03 ? t('The change helps.') : rel < -0.03 ? t('The change hurts.') : t('About the same.');
  const parts: string[] = [];
  if (Math.abs(dTrucks) >= 0.5) parts.push(t(dTrucks > 0 ? '{n} more trucks turned' : '{n} fewer trucks turned', { n: Math.abs(dTrucks).toFixed(1) }));
  if (Math.abs(dTurn) >= 0.7) parts.push(t(dTurn < 0 ? 'each truck {n} min faster' : 'each truck {n} min slower', { n: Math.abs(dTurn).toFixed(1) }));
  if (Math.abs(dOtd) >= 3) parts.push(t(dOtd > 0 ? 'on-time delivery up {n} points' : 'on-time delivery down {n} points', { n: Math.abs(dOtd).toFixed(0) }));
  return { head, tone: rel > 0.03 ? 'good' : rel < -0.03 ? 'bad' : 'same', text: parts.length ? `${parts.join(t(', '))}.` : t('No difference worth acting on over these hours.') };
}

export function Lab({ site }: { site: Site }) {
  const fresh = memo.siteId === site.id;
  const [change, setChange] = useState(fresh ? memo.change : NO_CHANGE);
  const [hours, setHours] = useState(memo.hours);
  const [result, setResult] = useState(fresh ? memo.result : null);
  const [busy, setBusy] = useState<number | null>(null); // jobs done so far, while a comparison runs
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => { memo.siteId = site.id; memo.change = change; memo.hours = hours; memo.result = result; });

  const set = (patch: Partial<Change>): void => { setChange((c) => ({ ...c, ...patch })); setResult(null); };
  const forkliftsNow = site.forklifts.filter((f) => !f.off).length;
  const baysNow = site.bays.filter((b) => !b.locked).length;
  const spare = site.bays.some((b) => b.locked);
  const tryable = TRYABLE.filter((key) => site.up[key] < UPGRADE_MAX[key]).map((key) => ({ key, u: upgradeByKey[key] }));
  const cost = priceOf(site, 'forklift', Math.max(0, change.forklifts)) + (change.bays > 0 ? priceOf(site, 'bay') : 0) + change.upgrades.reduce((n, k) => n + priceOf(site, k), 0);

  const run = () => {
    const plan = planComparison(world, site.id, change, hours);
    let i = 0;
    setBusy(0); setResult(null);
    const step = () => {
      plan.jobs[i++]();
      if (i < plan.jobs.length) { setBusy(i); timer.current = setTimeout(step, 0); return; }
      setBusy(null); setResult(plan.result()); labRun();
    };
    timer.current = setTimeout(step, 40);
  };

  const v = result && verdict(result);
  return (
    <section className="card lab" aria-label={t('What-if lab')}>
      <header className="card__head">
        <Fold id="lab" icon="flask" name={t('What-if lab')} />
        <h2>{t('What-if lab')}</h2>
      </header>
      <p className="shop__note">{t('Change something, then run the coming hours of {site} both ways on autopilot. Nothing here touches the real yard.', { site: site.name })}</p>

      <Stepper label={t('Forklifts')} now={forkliftsNow} value={change.forklifts} min={-(forkliftsNow - 1)} max={UPGRADE_MAX.forklift - site.up.forklift} onChange={(n) => set({ forklifts: n })} unit={t('working')} />
      <Stepper label={t('Truck bays')} now={baysNow} value={change.bays} min={-(baysNow - 1)} max={spare ? 1 : 0} onChange={(n) => set({ bays: n })} unit={t('open')} />
      <div className="lab__row lab__row--stack">
        <span className="lab__label">{t('Trucks booked')}</span>
        <span className="seg" role="group" aria-label={t('Trucks booked')}>
          {ARRIVALS.map(([k, label]) => <button key={k} type="button" aria-pressed={change.arrivals === k} onClick={() => set({ arrivals: k })}>{label === 'Same' ? t(label) : <bdi>{label}</bdi>}</button>)}
        </span>
      </div>
      <div className="lab__row lab__row--stack">
        <span className="lab__label">{t('Also try')}</span>
        <span className="lab__chips">
          <button type="button" className="pick" aria-pressed={change.rain} onClick={() => set({ rain: !change.rain })}><Icon name="rain" size={13} />{t('An hour of rain')}</button>
          {tryable.map(({ key, u }) => {
            const on = change.upgrades.includes(key);
            const tier = site.up[key];
            return <button key={key} type="button" className="pick" aria-pressed={on} title={describeUpgrade(u, tier + 1)} onClick={() => set({ upgrades: on ? change.upgrades.filter((k) => k !== key) : [...change.upgrades, key] })}><Icon name={u.icon} size={13} />{t(u.name)}{u.tiers.length > 1 ? ` ${roman(tier + 1)}` : ''}</button>;
          })}
        </span>
      </div>
      <div className="lab__row lab__row--stack">
        <span className="lab__label">{t('Look ahead')}</span>
        <span className="seg" role="group" aria-label={t('Look ahead')}>
          {HOURS.map((h) => <button key={h} type="button" aria-pressed={hours === h} onClick={() => { setHours(h); setResult(null); }}>{t('{n} h', { n: h })}</button>)}
        </span>
      </div>

      <div className="lab__go">
        <button type="button" className="btn btn--primary" disabled={busy != null || !isChange(change)} onClick={run}>
          {busy != null ? t('Running {i} of {n}', { i: busy + 1, n: RUNS * 2 }) : t('Compare')}
        </button>
        {isChange(change) && busy == null && <button type="button" className="link" onClick={() => { setChange(NO_CHANGE); setResult(null); }}>{t('Clear')}</button>}
      </div>
      {busy != null && <div className="lab__bar" role="progressbar" aria-valuemin={0} aria-valuemax={RUNS * 2} aria-valuenow={busy}><i style={{ width: `${(100 * busy) / (RUNS * 2)}%` }} /></div>}
      {!isChange(change) && <p className="lab__hint">{t('Pick at least one change to compare.')}</p>}

      {result && v && (
        <div className="lab__result" aria-live="polite">
          <p className={`lab__verdict lab__verdict--${v.tone}`}><b>{v.head}</b> {v.text}</p>
          <table className="lab__table">
            <thead><tr><th scope="col">{t('Next {n} h', { n: result.hours })}</th><th scope="col">{t('As is')}</th><th scope="col">{t('Changed')}</th><th scope="col"><span className="sr">{t('Difference')}</span></th></tr></thead>
            <tbody>
              <Row label={t('Trucks turned')} a={result.base.trucks} b={result.alt.trucks} digits={1} better={1} slack={0.3} />
              <Row label={t('Turnaround')} a={result.base.turn} b={result.alt.turn} unit={t(' min')} digits={1} better={-1} />
              <Row label={t('Wait for a bay')} a={result.base.wait} b={result.alt.wait} unit={t(' min')} digits={1} better={-1} />
              <Row label={t('On time')} a={result.base.otd * 100} b={result.alt.otd * 100} unit="%" better={1} slack={2} />
              <Row label={t('Forklifts busy')} a={result.base.flUse * 100} b={result.alt.flUse * 100} unit="%" slack={2} />
              <Row label={t('Points')} a={result.base.score} b={result.alt.score} better={1} slack={Math.max(60, Math.abs(result.base.score) * 0.03)} />
            </tbody>
          </table>
          <p className="lab__foot">{t('Averages of {n} runs each, with the same trucks booked on both sides.', { n: RUNS })}{change.arrivals ? ` ${t('Bookings change now; those trucks arrive about an hour later.')}` : ''}</p>
          {cost > 0 && (
            <p className="lab__buy">
              <span>{t('Buying this for real costs')} <b className="coins"><Icon name="coin" size={12} />{num(cost)}</b>. {t('You have {n}.', { n: num(game.coins) })}</span>
              <button type="button" className="link" onClick={() => useUI.getState().setTool('shop')}>{t('Open upgrades')}</button>
            </p>
          )}
        </div>
      )}
    </section>
  );
}
