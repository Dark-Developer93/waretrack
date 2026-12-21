// Challenges: the list to pick from, the score card while one runs, and the result at the end.

import { useState } from 'react';
import { world, useTick, startScenario, leaveScenario, beginShift } from '@/state/store';
import { game, SCENARIOS, dailyScenario, runStars } from '@/game';
import { SITES } from '@/sim/data';
import { mins, num } from '@/sim/select';
import { ltr, t } from '@/i18n';
import { Icon, StarShape } from './icons';
import { Fold } from './Fold';
import { Modal } from './Modal';
import { Stars } from './Game';
import type { Run, Scenario } from '@/game';

function Entry({ def }: { def: Scenario }) {
  const best = game.records[def.id];
  const site = SITES[def.site];
  return (
    <li className={`challenge${def.daily ? ' challenge--daily' : ''}`}>
      <span className="challenge__icon"><Icon name={def.icon} size={19} /></span>
      <span className="challenge__text">
        <b>{t(def.name)}{def.label ? ` · ${def.label}` : ''}</b>
        <small>{t(def.text, def.base ? { name: t(def.base) } : undefined)}</small>
        <small className="challenge__meta">
          <span>{site.name}</span><span>{t('{n} min', { n: def.minutes })}</span><span className="coins"><Icon name="coin" size={11} />{def.budget}</span>
        </small>
      </span>
      <span className="challenge__side">
        {best ? <><Stars n={best.stars} /><small className="num">{num(best.score)}</small></> : <small className="muted">{t('Not played')}</small>}
        <button type="button" className="buy" onClick={() => startScenario(def)}>{best ? t('Play again') : t('Start')}</button>
      </span>
    </li>
  );
}

export function Challenges() {
  useTick();
  return (
    <section className="card challenges" aria-label={t('Challenges')}>
      <header className="card__head">
        <Fold id="challenges" icon="trophy" name={t('Challenges')} />
        <h2>{t('Challenges')}</h2>
      </header>
      <p className="shop__note">{t('A fixed shift on standard equipment, and you dispatch. Three stars is what the best of autopilot and a careful dispatcher scores on the same shift.')}</p>
      <ul className="challenge__list">
        <Entry def={dailyScenario()} />
        {SCENARIOS.map((def) => <Entry key={def.id} def={def} />)}
      </ul>
    </section>
  );
}

// Where the score stands against the three par scores.
function StarTrack({ run }: { run: Run }) {
  const max = run.par[2] * 1.12;
  const at = (v: number): string => `${Math.max(0, Math.min(100, (100 * v) / max))}%`;
  const stars = runStars(run);
  return (
    <div className="startrack" role="img" aria-label={t('{n} of 3 stars so far', { n: stars })}>
      <i style={{ width: at(run.score) }} />
      {run.par.map((p, i) => (
        <span key={i} className={stars > i ? 'on' : ''} style={{ insetInlineStart: at(p) }} title={`${i + 1}★ ${num(p)}`}>
          <StarShape size={15} />
        </span>
      ))}
    </div>
  );
}

export function RunCard() {
  useTick();
  const run = game.run;
  if (!run) return null;
  const left = Math.max(0, run.endT - world.t);
  return (
    <section className="card run" aria-label={t('Challenge in progress')}>
      <header className="card__head">
        <Fold id="run" icon="trophy" name={t('Challenge in progress')} />
        <h2>{t(run.name)}</h2>
        <span className="card__aside num">{t('{n} min left', { n: mins(left) })}</span>
      </header>
      <div className="run__score"><b className="num">{num(run.score)}</b><small>{t('points')}</small></div>
      <StarTrack run={run} />
      <dl className="run__stats">
        <div><dt>{t('Trucks')}</dt><dd className="num">{run.trucks}</dd></div>
        <div><dt>{t('On time')}</dt><dd className="num">{run.onTime}</dd></div>
        <div><dt>{t('Late')}</dt><dd className="num">{run.late}</dd></div>
        <div><dt>{t('Budget')}</dt><dd className="num coins"><Icon name="coin" size={12} />{run.budget}</dd></div>
      </dl>
      <button type="button" className="link run__quit" onClick={leaveScenario}>{t('Give up and go back')}</button>
    </section>
  );
}

// Shown before the clock starts. The first time it spells out how a challenge is played;
// after that the how-to is folded away under the targets.
const INTRO_KEY = 'waretrack.challengeIntro.v1';
const introSeen = () => { try { return localStorage.getItem(INTRO_KEY) != null; } catch { return false; } };
const HOW = [
  ['hand', 'You pick the bays', 'Every truck needs a bay. Choose one in the Dispatch card, or drag the truck onto a bay in the yard. The bay nearest its product is the fastest.'],
  ['star', 'Speed and punctuality score', 'A truck turned round quickly is worth up to 300 points, an on-time delivery 150 and a rush order 300. A late delivery costs 50.'],
  ['alert', 'Things will go wrong', 'Breakdowns, rain and jammed doors ask for your call. Paid fixes come out of the challenge budget, not out of your own coins.'],
  ['forklift', 'Use your hands', 'Rush a bay that is falling behind, or drag a forklift onto it. A truck left waiting 25 minutes is taken by autopilot and costs 60 points.'],
  ['layers', 'Everyone has the same yard', 'Your upgrades stay at home. The clock at the top pauses the shift whenever you need to think.'],
];
export function RunBriefing() {
  useTick();
  const run = game.run;
  if (!run || !run.briefing || run.done) return null;
  return <Briefing key={run.startT} run={run} />;
}
function Briefing({ run }: { run: Run }) {
  const [first] = useState(() => !introSeen());
  const [open, setOpen] = useState(first);
  const site = world.sites.find((s) => s.id === run.siteId);
  const start = () => { try { localStorage.setItem(INTRO_KEY, '1'); } catch { /* fine: it is shown again next time */ } beginShift(); };
  return (
    <Modal label={t('Challenge briefing')} className="briefing" onEscape={leaveScenario}>
      <small className="eyebrow">{t('CHALLENGE')}{' · '}{site?.name}</small>
      <h2>{t(run.name)}{run.label ? ` · ${run.label}` : ''}</h2>
      <p className="briefing__text">{t(run.text, run.base ? { name: t(run.base) } : undefined)}</p>
      <dl className="run__stats">
        <div><dt>{t('Length')}</dt><dd className="num">{t('{n} min', { n: run.minutes })}</dd></div>
        <div><dt>{t('Budget')}</dt><dd className="num coins"><Icon name="coin" size={12} />{run.budget}</dd></div>
        <div><dt>1★</dt><dd className="num">{num(run.par[0])}</dd></div>
        <div><dt>3★</dt><dd className="num">{num(run.par[2])}</dd></div>
      </dl>
      <p className="briefing__goal">{t('Score as many points as you can before the clock runs out. {a} points earn one star, {b} two and {c} three.', { a: num(run.par[0]), b: num(run.par[1]), c: num(run.par[2]) })}</p>
      {first ? <h3 className="sub">{t('How to play')}</h3>
        : <button type="button" className="link briefing__more" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? t('Hide how to play') : t('How to play')}</button>}
      {open && (
        <ol className="briefing__how">
          {HOW.map(([icon, title, text]) => (
            <li key={title}><span className="briefing__icon"><Icon name={icon} size={16} /></span><span><b>{t(title)}</b><small>{t(text)}</small></span></li>
          ))}
        </ol>
      )}
      <div className="modal__actions">
        <button type="button" className="btn" onClick={leaveScenario}>{t('Not now')}</button>
        <button type="button" className="btn btn--primary" onClick={start}>{t('Start the shift')}</button>
      </div>
    </Modal>
  );
}

export function RunResult() {
  useTick();
  const run = game.run;
  const r = run?.result;
  if (!run?.done || !r) return null;
  const def = run.daily ? dailyScenario() : SCENARIOS.find((s) => s.id === run.id);
  const verdict = [t('No stars this time'), t('Shift survived'), t('Solid shift'), t('As good as the best dispatcher')][r.stars];
  return (
    <Modal label={t('Challenge result')} className="result">
      <small className="eyebrow">{t(run.name)}{run.label ? ` · ${run.label}` : ''}</small>
      <div className="result__stars"><Stars n={r.stars} /></div>
      <h2>{verdict}</h2>
      <p className="result__score"><b className="num">{num(run.score)}</b> {t('points')}{r.record && <span className="chip chip--ok">{t('New best')}</span>}</p>
      <dl className="run__stats">
        <div><dt>{t('Trucks')}</dt><dd className="num">{run.trucks}</dd></div>
        <div><dt>{t('Avg stars')}</dt><dd className="num">{run.trucks ? (run.stars / run.trucks).toFixed(1) : '–'}</dd></div>
        <div><dt>{t('On time')}</dt><dd className="num">{run.onTime}</dd></div>
        <div><dt>{t('Late')}</dt><dd className="num">{run.late}</dd></div>
      </dl>
      <p className="result__par num">1★ {num(run.par[0])} · 2★ {num(run.par[1])} · 3★ {num(run.par[2])} · {t('best')} {num(r.best)}</p>
      <p className="result__reward">{t('+{xp} XP ·', { xp: r.xp })}{' '}<span className="coins"><Icon name="coin" size={13} />{ltr(`+${r.coins}`)}</span></p>
      <div className="modal__actions">
        <button type="button" className="btn" onClick={leaveScenario}>{t('Back to free play')}</button>
        <button type="button" className="btn btn--primary" onClick={() => { if (def) startScenario(def); }}>{t('Play again')}</button>
      </div>
    </Modal>
  );
}
