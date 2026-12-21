// The assistant panel: ask about the yard in plain words. Answers come from the built-in engine,
// or from Claude where the page is allowed to ask it. Things named in an answer are links.

import { useEffect, useRef, useState } from 'react';
import { create } from 'zustand';
import { world, useUI, siteAgo } from '@/state/store';
import { reply, brief, RULES } from '@/game/assistant';
import { hhmm } from '@/sim/select';
import { t } from '@/i18n';
import { Icon } from './icons';
import { Fold } from './Fold';
import type { Sel, Site } from '@/sim/types';

/** One side of the conversation. */
interface Turn { id: number; role: 'user' | 'assistant'; text: string; via?: 'local' | 'claude'; pending?: boolean; note?: string | null }
interface Message { role: 'user' | 'assistant'; content: string }
/** Claude as the page's host hands it over: it is called with the conversation and streams its answer. */
type Sample = (input: Message[], options: { cache: boolean; modelTier: string; signal: AbortSignal; onText: (part: { text: string }) => void }) => Promise<{ text: string; truncated?: boolean }>;
interface Chat { turns: Turn[]; mode: 'local' | 'claude'; busy: boolean; claude: Sample | null }

declare global {
  interface Window {
    /** set by a Claude viewer the page is shown in; absent everywhere else */
    claude?: { use: (capability: 'sample') => Sample | null | Promise<Sample | null> };
  }
}

const WINDOW = 2 * 3600;
const STARTERS = ['What should I do now?', 'Which truck has waited longest?', 'Is anything running low?', 'What is holding the yard back?', 'What arrives next?'];

// The conversation lives outside the panel so it is still there after another tool has been open.
const useChat = create<Chat>(() => ({ turns: [], mode: 'local', busy: false, claude: null }));
let seq = 0;
let stopper: AbortController | null = null;
const push = (turn: Omit<Turn, 'id'>): number => { const id = ++seq; useChat.setState((s) => ({ turns: [...s.turns, { id, ...turn }].slice(-40) })); return id; };
const patch = (id: number, change: Partial<Turn>): void => useChat.setState((s) => ({ turns: s.turns.map((x) => (x.id === id ? { ...x, ...change } : x)) }));

// Claude is reachable only where the page runs inside a Claude viewer that grants it.
let asked = false;
function findClaude(): void {
  if (asked) return;
  asked = true;
  const host = typeof window !== 'undefined' ? window.claude : undefined;
  if (!host?.use) return;
  Promise.resolve(host.use('sample')).then((sample) => { if (sample) useChat.setState({ claude: sample }); }).catch(() => {});
}

// What to tell the viewer for each way a Claude call can fail. true: stop offering Claude in this view.
const FAILS: Record<string, [note: string, gone: boolean]> = {
  not_granted: ['Claude is not allowed for this page, so here is the built-in answer.', true],
  sampling_disabled: ['Claude is not available for this account, so here is the built-in answer.', true],
  not_declared: ['Claude is not available here, so here is the built-in answer.', true],
  capability_disabled: ['Claude is not available here, so here is the built-in answer.', true],
  capability_removed: ['Claude is not available here, so here is the built-in answer.', true],
  rate_limited: ['Claude is busy or a usage limit was reached. Here is the built-in answer; try Claude again later.', false],
  session_expired: ['Sign in to Claude again to use it. Here is the built-in answer.', false],
  refused: ['Claude declined that question. Here is the built-in answer.', false],
};

async function ask(question: string): Promise<void> {
  const q = question.trim();
  const { busy, mode, claude, turns } = useChat.getState();
  if (!q || busy) return;
  const site = world.sites[useUI.getState().siteIdx];
  const before = siteAgo(WINDOW);
  push({ role: 'user', text: q });
  if (mode !== 'claude' || !claude) { push({ role: 'assistant', via: 'local', text: reply(q, world, site, before) }); return; }

  const id = push({ role: 'assistant', via: 'claude', text: '', pending: true });
  const ctl = new AbortController();
  stopper = ctl;
  useChat.setState({ busy: true });
  const past = turns.filter((x) => x.text && !x.note).slice(-6).map((x) => ({ role: x.role, content: x.text }));
  const input: Message[] = [
    { role: 'user', content: RULES },
    ...past,
    { role: 'user', content: `Yard data at ${hhmm(world.t)}:\n${JSON.stringify(brief(world, site, before))}\n\nQuestion: ${q}` },
  ];
  try {
    const out = await claude(input, { cache: false, modelTier: 'quick', signal: ctl.signal, onText: ({ text }) => patch(id, { text, pending: false }) });
    patch(id, { text: out.text, pending: false, note: out.truncated ? 'The answer was cut short.' : null });
  } catch (e) {
    const fail = e as { code?: string; text?: string } | null; // the host says why in `code`, and hands back what had arrived in `text`
    const code = fail?.code ?? 'upstream_error';
    if (code === 'cancelled') patch(id, { text: fail?.text ?? '', pending: false, note: 'Stopped.' });
    else {
      const [note, gone] = FAILS[code] ?? ['Claude could not be reached just now. Here is the built-in answer.', false];
      patch(id, { via: 'local', text: reply(q, world, site, before), pending: false, note });
      if (gone) useChat.setState({ claude: null, mode: 'local' });
    }
  } finally {
    if (stopper === ctl) stopper = null;
    useChat.setState({ busy: false });
  }
}

// Turn the ids in an answer into links to the things they name.
function Rich({ text, site }: { text: string; site: Site }) {
  const names = site.skus.map((s) => t(s.name).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const bayWord = t('Bay {n}', { n: '' }).trim();
  const re = new RegExp(`(#?SHP-\\d+|TRK-\\d+|FL-\\d+|\\b[Bb]ay \\d\\b|${bayWord} \\d|${names.join('|')})`, 'g');
  const all = [...site.shipments, ...site.history];
  const target = (word: string): Sel | null => {
    if (/^TRK-/.test(word)) { const sh = all.find((s) => s.truck === word); return sh ? { type: 'shipment', id: sh.id } : null; }
    if (/SHP-/.test(word)) { const id = word.replace('#', ''); return site.shipById.get(id) ? { type: 'shipment', id } : null; }
    if (/^FL-/.test(word)) return site.forklifts.some((f) => f.id === word) ? { type: 'forklift', id: word } : null;
    if (/^bay /i.test(word) || word.startsWith(`${bayWord} `)) { const b = site.bays.find((x) => x.n === Number(word.slice(-1)) && !x.locked); return b ? { type: 'bay', id: b.id } : null; }
    const sku = site.skus.find((s) => t(s.name) === word);
    return sku ? { type: 'sku', id: sku.id } : null;
  };
  return text.split(re).map((part, i) => {
    const sel = i % 2 ? target(part) : null;
    return sel ? <button key={i} type="button" className="link" onClick={() => useUI.getState().select(sel)}>{part}</button> : part;
  });
}

export function Assistant({ site }: { site: Site }) {
  const { turns, mode, busy, claude } = useChat();
  const [draft, setDraft] = useState('');
  const thread = useRef<HTMLDivElement>(null);
  useEffect(findClaude, []);
  useEffect(() => { const el = thread.current; if (el) el.scrollTop = el.scrollHeight; }, [turns]);
  const send = (text: string): void => { setDraft(''); void ask(text); };
  return (
    <section className="card assistant" aria-label={t('Assistant')}>
      <header className="card__head">
        <Fold id="assistant" icon="chat" name={t('Assistant')} />
        <h2>{t('Assistant')}</h2>
        {claude && (
          <span className="seg seg--small" role="group" aria-label={t('Who answers')}>
            <button type="button" aria-pressed={mode === 'local'} onClick={() => useChat.setState({ mode: 'local' })}>{t('Built in')}</button>
            <button type="button" aria-pressed={mode === 'claude'} onClick={() => useChat.setState({ mode: 'claude' })}>Claude</button>
          </span>
        )}
      </header>

      <div className="thread" ref={thread} aria-live="polite" aria-busy={busy}>
        {turns.length === 0 && <p className="thread__empty">{t('Ask about {site} in your own words. Answers come from the live yard data, and the things they name are links.', { site: site.name })}</p>}
        {turns.map((x) => (
          <div key={x.id} className={`bubble bubble--${x.role}`}>
            {x.pending ? <span className="thinking">{t('Thinking…')}</span> : x.role === 'user' ? x.text : <Rich text={x.text} site={site} />}
            {x.note && <small className="bubble__note">{t(x.note)}</small>}
            {x.role === 'assistant' && x.via === 'claude' && !x.pending && <small className="bubble__via">Claude</small>}
          </div>
        ))}
      </div>

      {turns.length === 0 && (
        <div className="starters">
          {STARTERS.map((q) => <button key={q} type="button" className="pick" disabled={busy} onClick={() => send(t(q))}>{t(q)}</button>)}
        </div>
      )}

      <form className="ask" onSubmit={(e) => { e.preventDefault(); send(draft); }}>
        <input type="text" value={draft} maxLength={300} placeholder={t('Ask about trucks, bays, stock…')} aria-label={t('Your question')} onChange={(e) => setDraft(e.target.value)} />
        {busy
          ? <button type="button" className="ask__btn" aria-label={t('Stop')} title={t('Stop')} onClick={() => stopper?.abort()}><Icon name="stop" size={15} /></button>
          : <button type="submit" className="ask__btn" disabled={!draft.trim()} aria-label={t('Send')} title={t('Send')}><Icon name="send" size={16} /></button>}
      </form>
      <p className="assistant__foot">
        {mode === 'claude' && claude
          ? t('Claude answers use your own Claude account. A summary of this yard is sent with each question.')
          : claude ? t('Built-in answers are instant and stay in this page. Switch to Claude for open questions.') : t('Built-in answers, read straight from the yard data. Nothing leaves this page.')}
      </p>
    </section>
  );
}
