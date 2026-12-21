// Small hooks shared by the interface.

import { useEffect, useRef, useState } from 'react';
import type { Dispatch, MouseEvent, RefObject, SetStateAction } from 'react';

// Some buttons remove themselves when pressed (an offer that is signed, a break that is booked), and the
// keyboard's place on the page would go with them. Wrap the press in this, and focus moves to the card
// the button was in: the nearest element marked data-home (which needs tabIndex={-1}).
export const pressed = (fn: () => unknown) => (e: MouseEvent<HTMLElement>): void => {
  const home = e.currentTarget.closest<HTMLElement>('[data-home]');
  if (!fn() || !home) return;
  requestAnimationFrame(() => { if (!document.activeElement || document.activeElement === document.body) home.focus({ preventScroll: true }); });
};

// Open/close state for a popover that closes on a click outside it or on Escape.
// Returns [open, setOpen, ref]; put the ref on the element that wraps the button and the popover.
export function usePopover<E extends HTMLElement = HTMLDivElement>(): [open: boolean, setOpen: Dispatch<SetStateAction<boolean>>, ref: RefObject<E | null>] {
  const [open, setOpen] = useState(false);
  const ref = useRef<E>(null);
  useEffect(() => {
    if (!open) return undefined;
    const away = (e: PointerEvent): void => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent): void => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', esc);
    const box = ref.current;
    return () => {
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('keydown', esc);
      // whatever had focus inside the popover went away with it: hand focus back to the button that opened it
      const lost = !document.activeElement || document.activeElement === document.body;
      if (lost) (box?.querySelector<HTMLElement>('[aria-expanded]') ?? box?.querySelector('button'))?.focus({ preventScroll: true });
    };
  }, [open]);
  return [open, setOpen, ref];
}
