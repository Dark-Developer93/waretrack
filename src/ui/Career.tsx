// The long game: the story's current chapter (shown with the shift goals), and the career panel with
// every chapter and every badge.

import { useUI, useTick } from '@/state/store';
import { game, levelOf, rankText, BADGES, BADGE_GROUPS, CHAPTERS, chapter, chapterDone, storyAt, chapterGoals, chapterIsNew, badgeProgress } from '@/game';
import { num } from '@/sim/select';
import { t } from '@/i18n';
import { Icon } from './icons';
import { Fold } from './Fold';
import { Bar, Chip } from './Cards';
import type { Badge as BadgeDef, Chapter } from '@/game';

function Goals({ ch }: { ch: Chapter }) {
  return (
    <ul className="story__goals">
      {chapterGoals(ch).map((g) => (
        <li key={g.key + g.n} className={g.done ? 'done' : ''}>
          <span className="story__tick">{g.done && <Icon name="check" size={11} />}</span>
          <span>{g.text}</span>
          {g.n > 1 && <small className="num">{num(g.v)}/{num(g.n)}</small>}
        </li>
      ))}
    </ul>
  );
}
const Reward = ({ ch }: { ch: Chapter }) => (
  <p className="story__reward">{t('Reward')}{' '}<span className="coins"><Icon name="coin" size={12} />{num(ch.coins)}</span>{ch.xp > 0 && <>{' · '}{t('{a} XP', { a: num(ch.xp) })}</>}</p>
);

// The chapter in hand, in the shift panel.
export function Story() {
  useTick();
  const ch = chapter();
  if (game.run || !ch) return null;
  return (
    <section className={`card story${chapterIsNew() ? ' story--new' : ''}`} aria-label={t('Story')}>
      <header className="card__head">
        <Fold id="story" icon="doc" name={t('Story')} />
        <h2>{t(ch.title)}</h2>
        <button type="button" className="card__aside link" onClick={() => useUI.getState().setTool('career')}>{t('Chapter {a} of {b}', { a: storyAt() + 1, b: CHAPTERS.length })}</button>
      </header>
      <p className="story__text">{t(ch.text)}<small>{t('Dana, regional manager')}</small></p>
      <Goals ch={ch} />
      <Reward ch={ch} />
    </section>
  );
}

function Badge({ b }: { b: BadgeDef }) {
  const got = !!game.badges[b.id];
  const v = badgeProgress(b);
  return (
    <li className={got ? 'got' : ''}>
      <span className="badge"><Icon name={b.icon} size={17} /></span>
      <b>{t(b.name)}</b>
      <small>{t(b.how)}</small>
      {!got && b.key && b.n > 1 && <span className="badge__bar"><Bar value={v} max={b.n} label={t('{p} of {goal}', { p: v, goal: b.n })} /><small className="num">{num(v)}/{num(b.n)}</small></span>}
    </li>
  );
}

export function Career() {
  useTick();
  const lv = levelOf(game.xp);
  const earned = BADGES.filter((b) => game.badges[b.id]).length;
  const done = storyAt(), now = chapter();
  return (
    <section className="card career" aria-label={t('Career')}>
      <header className="card__head">
        <Fold id="career" icon="star" name={t('Career')} />
        <h2>{t('Career')}</h2>
        <span className="card__aside">{t('Level {n}', { n: lv.level })}{' · '}{rankText(lv)}</span>
      </header>

      <h3 className="sub">{t('Story')}{' '}<small>{t('{a} of {b} chapters', { a: done, b: CHAPTERS.length })}</small></h3>
      <ol className="chapters">
        {CHAPTERS.map((ch, i) => (
          <li key={ch.id} className={chapterDone(ch) ? 'done' : ch === now ? 'now' : 'later'}>
            <span className="chapters__n num">{chapterDone(ch) ? <Icon name="check" size={12} /> : i + 1}</span>
            <span className="chapters__body">
              <b>{t(ch.title)}</b>
              {ch === now && <><small className="chapters__text">{t(ch.text)}</small><Goals ch={ch} /><Reward ch={ch} /></>}
            </span>
            {!chapterDone(ch) && ch !== now && <span className="coins chapters__pay"><Icon name="coin" size={11} />{num(ch.coins)}</span>}
          </li>
        ))}
      </ol>
      {!now && <p className="shop__note">{t('The story is told. The badges and the road to level 100 are still yours to finish.')}</p>}

      <h3 className="sub">{t('Badges')}{' '}<small>{t('{earned} of {length}', { earned, length: BADGES.length })}</small></h3>
      {BADGE_GROUPS.map(([id, label]) => {
        const list = BADGES.filter((b) => b.group === id);
        return (
          <div key={id} className="career__group">
            <h4 className="career__label">{t(label)}<Chip tone={list.every((b) => game.badges[b.id]) ? 'ok' : undefined}>{list.filter((b) => game.badges[b.id]).length}/{list.length}</Chip></h4>
            <ul className="badges badges--list">{list.map((b) => <Badge key={b.id} b={b} />)}</ul>
          </div>
        );
      })}
    </section>
  );
}
