// Settings: language, sound, how the page and the yard look, what is shown over the yard, notices, the
// tour, the saved game, and a reminder of how to move around the yard.

import { useState } from 'react';
import type { MouseEvent } from 'react';
import { game, careerCode } from '@/game';
import { importCareer, resetEverything } from '@/state/store';
import { startTour } from '@/state/tour';
import { usePrefs, setPref, setLanguage, language, restoreDefaults, isDefault, unfoldAll } from '@/state/prefs';
import { play } from '@/audio/sound';
import { t, msg, LANGS } from '@/i18n';
import { Fold } from './Fold';
import type { Prefs } from '@/state/prefs';
import type { SoundName } from '@/audio/sound';

/** The values a setting can take, and what each is called. */
type Options = [value: string, label: string][];

// [what to do, what it does]. The last two are keys on the keyboard, so their names are not translated.
const CONTROLS: [what: string, does: string, key?: 'key'][] = [
  ['Drag', 'move across the yard'],
  ['Scroll or pinch', 'zoom'],
  ['Right-drag or two fingers', 'turn the view'],
  ['Click', 'see what something is doing'],
  ['Drag a truck or forklift', 'send it to a bay'],
  ['/', 'search', 'key'],
  ['Esc', 'cancel a drag or leave the tour', 'key'],
  ['Click a card\'s icon', 'put that card away, or bring it back'],
  ['H', 'put every card away, or bring them all back', 'key'],
];

const LIGHTS: Options = [['clock', 'By the clock'], ['day', 'Always day'], ['night', 'Always night']];
const THEMES: Options = [['auto', msg('Auto')], ['light', msg('Light')], ['dark', msg('Dark')]];
const QUALITIES: Options = [['auto', msg('Auto')], ['low', msg('Lighter')], ['high', msg('Full')]];
const NOTICES: Options = [['all', msg('All of them')], ['key', msg('Only what matters')]];

/* ---------- the three kinds of setting: one of a few, on or off, how much ---------- */

// `pref`: the preference's name in prefs.ts. Every control reads and writes it itself, and what it writes is
// one of that preference's own values: the options it was given, its two states, a level from 0 to 100.
function Choice({ pref, title, text, options }: { pref: 'theme' | 'light' | 'quality' | 'toasts'; title: string; text: string; options: Options }) {
  const value = usePrefs((p) => p[pref]);
  return (
    <div className="setting setting--stack">
      <span className="setting__text"><b>{title}</b><small>{text}</small></span>
      <span className="seg" role="group" aria-label={title}>
        {options.map(([k, label]) => <button key={k} type="button" aria-pressed={value === k} onClick={() => setPref({ [pref]: k } as Partial<Prefs>)}>{t(label)}</button>)}
      </span>
    </div>
  );
}
// `on`/`off`: the two values, for a preference that is not a plain yes or no.
function Check({ pref, title, text, on = true, off = false }: { pref: 'sound' | 'bars' | 'pops' | 'motion'; title: string; text: string; on?: boolean | string; off?: boolean | string }) {
  const value = usePrefs((p) => p[pref]);
  return (
    <label className="setting setting--check">
      <input type="checkbox" checked={value === on} onChange={(e) => setPref({ [pref]: e.target.checked ? on : off } as Partial<Prefs>)} />
      <span className="setting__text"><b>{title}</b><small>{text}</small></span>
    </label>
  );
}
// `heard`: a sound to play when the slider is let go, so its new level can be judged.
function Level({ pref, title, text, heard, disabled }: { pref: 'sfx' | 'ambience'; title: string; text: string; heard?: SoundName; disabled?: boolean }) {
  const value = usePrefs((p) => p[pref]);
  const done = (): void => { if (heard) play(heard); };
  return (
    <label className="setting setting--stack">
      <span className="setting__text"><b>{title}<span className="setting__value num">{value}%</span></b><small>{text}</small></span>
      <input type="range" min="0" max="100" step="5" value={value} disabled={disabled} aria-valuetext={`${value}%`}
        onChange={(e) => setPref({ [pref]: Number(e.target.value) })} onPointerUp={done} onKeyUp={done} />
    </label>
  );
}
// Something that cannot be taken back asks first, underneath, with its own two buttons.
function Sure({ title, text, button, yes, disabled, onYes }: { title: string; text: string; button: string; yes: string; disabled?: boolean; onYes: () => void }) {
  const [asking, setAsking] = useState(false);
  return (
    <div className="setting setting--stack">
      <span className="setting__line">
        <span className="setting__text"><b>{title}</b><small>{text}</small></span>
        <button type="button" className="buy buy--quiet" disabled={disabled || asking} onClick={() => setAsking(true)}>{button}</button>
      </span>
      {asking && (
        <span className="code__btns">
          <button type="button" className="buy buy--warn" onClick={() => { setAsking(false); onYes(); }}>{yes}</button>
          <button type="button" className="buy buy--quiet" autoFocus onClick={() => setAsking(false)}>{t('Cancel')}</button>
        </span>
      )}
    </div>
  );
}

// Carrying the career to another browser: a code to copy out, and a box to paste one into.
function SavedGame() {
  const [code, setCode] = useState('');       // the code on show, once asked for
  const [copied, setCopied] = useState('');   // '' | 'yes' | 'no' (the browser would not let the page copy)
  const [paste, setPaste] = useState('');
  const [state, setState] = useState('');     // '' | 'confirm' | 'bad' | 'done'
  // The code is worked out again whenever it is shown, touched or copied, so it is never an older career's.
  const fresh = (): string => { const now = careerCode(); setCode(now); return now; };
  const show = (): void => { fresh(); setCopied(''); };
  const copy = async (e: MouseEvent<HTMLButtonElement>): Promise<void> => {
    const box = e.currentTarget.parentElement?.querySelector('textarea'), now = fresh();
    try { await navigator.clipboard.writeText(now); setCopied('yes'); } catch { setCopied('no'); }
    box?.focus(); box?.select(); // selected either way, so it can be copied by hand where the page may not
  };
  const load = (): void => { const ok = importCareer(paste); setState(ok ? 'done' : 'bad'); if (ok) { setPaste(''); if (code) fresh(); setCopied(''); } };
  return (
    <>
      <h3 className="sub">{t('Saved game')}</h3>
      <div className="setting setting--stack">
        <span className="setting__text">
          <b>{t('Kept in this browser')}</b>
          <small>{game.run ? t('Your career is saved as you play. The yard is kept too, except during a challenge.') : t('Your career and the yard are saved as you play, and the day carries on where you left it.')}</small>
        </span>
      </div>
      <div className="setting setting--stack">
        <span className="setting__text">
          <b>{t('Take it to another device')}</b>
          <small>{t('A code holds your level, coins, upgrades, badges and story. The yard itself starts a new day there.')}</small>
        </span>
        {code ? (
          <span className="code">
            <textarea readOnly rows={3} value={code} aria-label={t('Your save code')} onFocus={(e) => { const box = e.target; fresh(); requestAnimationFrame(() => box.select()); }} />
            <button type="button" className="buy" onClick={copy}>{copied === 'yes' ? t('Copied') : t('Copy')}</button>
          </span>
        ) : <button type="button" className="buy buy--wide" onClick={show}>{t('Show my code')}</button>}
        {copied === 'no' && <small className="code__note" role="status">{t('This page is not allowed to copy for you. The code is selected: copy it by hand.')}</small>}
      </div>
      <div className="setting setting--stack">
        <span className="setting__text">
          <b>{t('Load a code')}</b>
          <small>{t('Paste a code from another device. It replaces the career in this browser.')}</small>
        </span>
        <span className="code">
          <textarea rows={2} value={paste} placeholder="WT1…" aria-label={t('Save code to load')} spellCheck={false} autoComplete="off"
            onChange={(e) => { setPaste(e.target.value); setState(''); }} />
          <button type="button" className="buy" disabled={!paste.trim() || !!game.run || state === 'confirm'} onClick={() => setState('confirm')}>{t('Load')}</button>
        </span>
        {/* The question is asked underneath, with its own buttons: a second press of "Load" (a double click,
            Enter twice) must not land on "Yes, replace". Focus goes to Cancel. */}
        {state === 'confirm' && (
          <span className="code__ask">
            <small className="code__note">{t('This replaces your level, coins and upgrades here with the ones in the code.')}</small>
            <span className="code__btns">
              <button type="button" className="buy buy--warn" onClick={load}>{t('Yes, replace')}</button>
              <button type="button" className="buy buy--quiet" autoFocus onClick={() => setState('')}>{t('Cancel')}</button>
            </span>
          </span>
        )}
        {state === 'bad' && <small className="code__note code__note--bad" role="alert">{t('That is not a whole save code. Copy all of it and try again.')}</small>}
        {state === 'done' && <small className="code__note" role="status">{t('Loaded. Welcome back.')}</small>}
      </div>
    </>
  );
}

export function Settings() {
  const sound = usePrefs((p) => p.sound);
  const away = usePrefs((p) => Object.keys(p.folded).length);
  usePrefs(); // any change here redraws the panel: the last row says whether anything differs from the defaults
  const lang = language();
  return (
    <section className="card settings" aria-label={t('Settings')}>
      <header className="card__head">
        <Fold id="settings" icon="gear" name={t('Settings')} />
        <h2>{t('Settings')}</h2>
      </header>
      <div className="setting setting--stack">
        <span className="setting__text"><b>{t('Language')}</b><small>{t('Numbers, truck and shipment codes and place names stay as they are.')}</small></span>
        <span className="seg" role="group" aria-label={t('Language')}>
          {LANGS.map(([code, name]) => <button key={code} type="button" lang={code} aria-pressed={lang === code} onClick={() => setLanguage(code)}>{name}</button>)}
        </span>
      </div>

      <h3 className="sub">{t('Sound')}</h3>
      <Check pref="sound" title={t('Sound')} text={t('Everything below, on or off at once.')} />
      <Level pref="sfx" title={t('Effects')} text={t('Chimes for stars and deliveries, alarms, and the yard at work: horns, air brakes, pallets set down.')} heard="good" disabled={!sound} />
      <Level pref="ambience" title={t('The yard in the background')} text={t('Wind, the road, birds by day and crickets by night, rain, motors, and a truck backing up.')} disabled={!sound} />

      <h3 className="sub">{t('Display')}</h3>
      <Choice pref="theme" title={t('Appearance')} text={t('The cards and menus: light, dark, or as your device has it.')} options={THEMES} />
      <Choice pref="light" title={t('Daylight')} text={t('The yard can follow its own clock from sunrise to night, or stay as you like it.')} options={LIGHTS} />
      <Choice pref="quality" title={t('Graphics')} text={t('Auto steps the detail down by itself if the picture stutters. Lighter is easier on a phone or an old laptop.')} options={QUALITIES} />
      <Check pref="motion" on="less" off="auto" title={t('Less motion')} text={t('No confetti, bobbing pins or gliding camera. Your device\'s own setting is followed too.')} />

      <h3 className="sub">{t('Over the yard')}</h3>
      <Check pref="bars" title={t('Condition bars')} text={t('A bar over every forklift shows how worn it is.')} />
      <Check pref="pops" title={t('Floating XP')} text={t('XP and stars rise from the spot where they were earned.')} />
      <div className="setting">
        <span className="setting__text">
          <b>{t('Cards')}</b>
          <small>{away ? t('Put away right now: {n}. A card\'s icon puts it away and brings it back.', { n: away }) : t('All on show. A card\'s icon puts it away and brings it back.')}</small>
        </span>
        <button type="button" className="buy buy--quiet" disabled={!away} onClick={unfoldAll}>{t('Show all')}</button>
      </div>

      <h3 className="sub">{t('Notices')}</h3>
      <Choice pref="toasts" title={t('Which ones')} text={t('“Only what matters” leaves out deliveries on time and notes in passing. Alarms, rewards and anything that is your call always show.')} options={NOTICES} />

      <h3 className="sub">{t('Help')}</h3>
      <div className="setting">
        <span className="setting__text">
          <b>{t('Guided tour')}</b>
          <small>{game.run ? t('Available again after the challenge.') : t('Seven short steps through the yard and the game.')}</small>
        </span>
        <button type="button" className="buy" disabled={!!game.run} onClick={startTour}>{t('Start')}</button>
      </div>

      <SavedGame />
      <Sure title={t('Start again')} text={t('Back to level 1 with nothing bought, and a new day in the yard.')} button={t('Reset')} yes={t('Yes, reset to level 1')} onYes={resetEverything} />
      <Sure title={t('Default settings')} text={t('Sound, display and notices as on your first visit. Your language and your career stay.')} button={t('Restore')} yes={t('Yes, restore them')} disabled={isDefault()} onYes={restoreDefaults} />

      <h3 className="sub">{t('Controls')}</h3>
      <dl className="keys">
        {CONTROLS.map(([k, v, key]) => <div key={k}><dt>{key ? <kbd>{k}</kbd> : t(k)}</dt><dd>{t(v)}</dd></div>)}
      </dl>
    </section>
  );
}
