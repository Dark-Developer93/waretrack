// Every card can be put away, down to its icon, and brought back: the icon in the card's corner is the
// button for both. That is how the view of the yard is cleared, one card at a time (H does all of them
// at once). Which cards are away is remembered with the other preferences.
//
// The card itself needs nothing: the stylesheet hides everything in a card but this button while the
// button says aria-expanded="false" (see "cards that are put away" in styles.css).

import { usePrefs, fold, foldAll } from '@/state/prefs';
import { play } from '@/audio/sound';
import { t } from '@/i18n';
import { Icon } from './icons';

// id: the card's name in the preferences; icon: the card's own icon; name: what the card is called, for the label.
export function Fold({ id, icon, name, size, className = 'card__icon' }: { id: string; icon: string; name: string; size?: number; className?: string }) {
  const folded = usePrefs((p) => !!p.folded[id]);
  const label = folded ? t('Show: {name}', { name }) : t('Hide: {name}', { name });
  return (
    <button type="button" className={`${className} fold`} data-fold={id} aria-expanded={!folded} aria-label={label} title={label}
      onClick={() => { play(folded ? 'open' : 'close'); fold(id, !folded); }}>
      <Icon name={icon} size={size} />
      <Icon name="minus" size={size} />{/* shown in place of the icon under the pointer, while the card is out */}
    </button>
  );
}

// All the cards that are on screen right now.
export const foldEverything = (): void => foldAll([...document.querySelectorAll<HTMLElement>('[data-fold]')].flatMap((el) => el.dataset.fold ?? []));
