// The tool rail on the left edge, and the upgrades shop it opens.

import { world, useUI, useTick, buy } from '@/state/store';
import { game, levelOf, roman, UPGRADES, UPGRADE_GROUPS, UPGRADE_TOTAL, upgradeByKey, tierOf, ownedAt, blocked, describeUpgrade } from '@/game';
import { needsBay } from '@/sim/engine';
import { num } from '@/sim/select';
import { t } from '@/i18n';
import { Icon } from './icons';
import { Fold } from './Fold';
import { Chip } from './Cards';
import type { Site } from '@/sim/types';

import type { Tool } from '@/state/store';
import type { Upgrade as UpgradeDef } from '@/game';

export const TOOLS: { id: Tool; icon: string; label: string; freePlay?: boolean }[] = [
  { id: 'play', icon: 'target', label: 'Shift' },
  { id: 'challenges', icon: 'trophy', label: 'Challenges' },
  { id: 'career', icon: 'star', label: 'Career', freePlay: true },
  { id: 'shop', icon: 'coin', label: 'Upgrades', freePlay: true },
  { id: 'plan', icon: 'calendar', label: 'Plan', freePlay: true },
  { id: 'crew', icon: 'people', label: 'Crew' },
  { id: 'insights', icon: 'chart', label: 'Insights', freePlay: true },
  { id: 'lab', icon: 'flask', label: 'What-if', freePlay: true },
  { id: 'ask', icon: 'chat', label: 'Assistant' },
  { id: 'settings', icon: 'gear', label: 'Settings' },
];

export function Rail({ site }: { site: Site }) {
  useTick();
  const tool = useUI((s) => s.tool);
  const manual = useUI((s) => s.manual);
  // things waiting for the player, shown as a dot when another tool is open
  const waiting = (manual ? needsBay(site, world.t).filter((s) => s.truckId).length : 0) + site.incidents.filter((i) => i.state === 'open').length;
  const affordable = !game.run && UPGRADES.some((u) => !blocked(site, u));
  const tools = TOOLS.filter((x) => !(game.run && x.freePlay));
  return (
    <nav className="card rail" aria-label={t('Tools')}>
      <Fold id="rail" icon="menu" name={t('Tools')} size={19} className="rail__fold" />
      {tools.map((x) => {
        const dot = ((x.id === 'play' && waiting > 0) || (x.id === 'shop' && affordable)) && tool !== x.id;
        const label = dot ? t('{a}: something for you here', { a: t(x.label) }) : t(x.label);
        return (
          <button key={x.id} type="button" aria-pressed={tool === x.id} aria-label={label} title={t(x.label)}
            onClick={() => useUI.getState().setTool(x.id)}>
            <Icon name={x.icon} size={19} />
            <span>{t(x.label)}</span>
            {dot && <i className={`rail__dot${x.id === 'play' ? ' rail__dot--hot' : ''}`} />}
          </button>
        );
      })}
    </nav>
  );
}

// One upgrade: what the next tier does, how far along it is, and what stands between the player and it.
function Upgrade({ site, u }: { site: Site; u: UpgradeDef }) {
  const own = tierOf(site.id, u.key), max = u.tiers.length;
  const why = blocked(site, u);
  const done = why?.why === 'owned';
  const tier = u.tiers[Math.min(own, max - 1)]; // the tier on offer; the last one once everything is bought
  return (
    <li className={`up${done ? ' up--owned' : ''}`}>
      <span className="up__icon"><Icon name={u.icon} size={18} /></span>
      <span className="up__text">
        <b>{t(u.name)}{max > 1 && <span className="up__tier">{roman(Math.min(own + 1, max))}</span>}</b>
        <small>{describeUpgrade(u, Math.min(own + 1, max))}</small>
        {why?.why === 'needs' && <small className="up__needs">{t('Needs {name}', { name: `${t(upgradeByKey[why.key].name)} ${roman(why.tier)}` })}</small>}
        {max > 1 && (
          <span className="pips" role="img" aria-label={t('{own} of {max} bought', { own, max })}>
            {u.tiers.map((_, i) => <i key={i} className={i < own ? 'on' : ''} />)}
          </span>
        )}
      </span>
      {done ? <Chip tone="ok">{max > 1 ? t('Complete') : t('Owned')}</Chip>
        : why?.why === 'level' ? <Chip>{t('Level {n}', { n: why.level })}</Chip>
        : why?.why === 'needs' ? <Chip>{t('Locked')}</Chip>
        : (
          <button type="button" className="buy" disabled={why?.why === 'coins'} onClick={() => buy(u.key)}
            title={why?.why === 'coins' ? t('{n} more coins needed', { n: why.short }) : t('Buy for {n} coins', { n: tier.cost })}>
            <Icon name="coin" size={13} />{num(tier.cost)}
          </button>
        )}
    </li>
  );
}

export function Shop({ site }: { site: Site }) {
  useTick();
  const level = levelOf(game.xp).level;
  return (
    <section className="card shop" aria-label={t('Upgrades')}>
      <header className="card__head">
        <Fold id="shop" icon="coin" name={t('Upgrades')} />
        <h2>{t('Upgrades')}</h2>
        <span className="card__aside coins"><Icon name="coin" size={13} /><b className="num">{num(game.coins)}</b></span>
      </header>
      <p className="shop__note">{t('For {site}: {a} of {b} bought. Whatever you buy is kept for good.', { site: site.name, a: ownedAt(site.id), b: UPGRADE_TOTAL })}</p>
      {UPGRADE_GROUPS.map(([id, label]) => (
        <div key={id} className="shop__group">
          <h3 className="sub">{t(label)}</h3>
          <ul className="shop__list">
            {UPGRADES.filter((u) => u.group === id).map((u) => <Upgrade key={u.key} site={site} u={u} />)}
          </ul>
        </div>
      ))}
      <p className="shop__note">{t('Coins come from stars, on-time deliveries, goals, badges and every new level. Higher tiers also ask for a level: you are level {n}.', { n: level })}</p>
    </section>
  );
}
