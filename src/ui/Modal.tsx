// A dialog over the whole page. Focus moves into it when it opens, Tab stays inside it,
// and it goes back to where it was when the dialog closes.

import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), [tabindex]:not([tabindex="-1"])';
// where focus goes when the thing that opened the dialog is no longer on the page: the tool that is open
const HOME = '.rail [aria-pressed="true"]';

export function Modal({ label, className = '', onEscape, children }: { label: string; className?: string; onEscape?: () => void; children: ReactNode }) {
  const card = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // what opened the dialog; often it is gone by now (the panel it sat in was swapped for another), and then there is none
    const before = document.activeElement === document.body ? null : (document.activeElement as HTMLElement | null);
    const box = card.current;
    if (!box) return undefined;
    // the main action if there is one, else the first thing that can take focus
    (box.querySelector<HTMLElement>('.btn--primary') ?? box.querySelector<HTMLElement>(FOCUSABLE) ?? box).focus({ preventScroll: true });
    const key = (e: KeyboardEvent): void => {
      if (e.key === 'Escape' && onEscape) { e.stopPropagation(); onEscape(); return; }
      if (e.key !== 'Tab') return;
      const items = [...box.querySelectorAll<HTMLElement>(FOCUSABLE)];
      if (!items.length) return;
      const first = items[0], last = items[items.length - 1];
      const at = document.activeElement, outside = !box.contains(at) || at === box;
      if (e.shiftKey ? outside || at === first : outside || at === last) { e.preventDefault(); (e.shiftKey ? last : first).focus(); }
    };
    document.addEventListener('keydown', key, true);
    return () => {
      document.removeEventListener('keydown', key, true);
      (before && document.contains(before) ? before : document.querySelector<HTMLElement>(HOME))?.focus?.({ preventScroll: true });
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="modal" role="dialog" aria-modal="true" aria-label={label}>
      <div ref={card} tabIndex={-1} className={`card modal__card ${className}`}>{children}</div>
    </div>
  );
}
