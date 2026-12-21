// Plan: what the coming days hold, the customers signed and on offer, and how the site stands with its hauliers.

import { world, useUI, useTick, signOffer, openHub, hubSite } from '@/state/store';
import { game, lockedUntil, upgradeByKey, careCost } from '@/game';
import { siteKpis } from '@/sim/select';
import { forecast } from '@/sim/calendar';
import { MAX_ACCOUNTS, customerName, cannotSign, termsNow, repWord, lateness } from '@/sim/accounts';
import { SPECIALS } from '@/sim/goods';
import { CARRIERS } from '@/sim/data';
import { DAY } from '@/sim/units';
import { hhmm, num } from '@/sim/select';
import { ltr, t } from '@/i18n';
import { pressed } from './hooks';
import { Icon } from './icons';
import { Fold } from './Fold';
import { Bar, ClassChip } from './Cards';
import type { Account as AccountData, Offer as OfferData, Site } from '@/sim/types';

const signed = (v: number): string => `${v >= 0 ? '+' : '−'}${Math.abs(Math.round(v))}%`;

/* ---------- the days ahead ---------- */

function Forecast({ site }: { site: Site }) {
  const days = forecast(site.calendar, site.day, 5);
  const today = days[0];
  return (
    <section className="card plan" aria-label={t('Forecast')}>
      <header className="card__head">
        <Fold id="forecast" icon="calendar" name={t('Forecast')} />
        <h2>{t('Forecast')}</h2>
        <span className="card__aside">{t('Day {n}', { n: site.day })}</span>
      </header>
      <ol className="days">
        {days.map((d, i) => (
          <li key={d.day} className={d.id ? (d.mul > 1 ? 'days--peak' : 'days--quiet') : ''}>
            <span className="days__when">{i === 0 ? t('Today') : i === 1 ? t('Tomorrow') : t('Day {n}', { n: d.day })}</span>
            <span className="days__what"><b>{d.id ? t(d.name ?? '') : t('An ordinary day')}</b>{d.id && <small>{t(d.tip ?? '')}</small>}</span>
            <span className="days__load num" title={t('Trucks booked, against an ordinary day')}>{d.mul === 1 ? '–' : ltr(signed((d.mul - 1) * 100))}</span>
          </li>
        ))}
      </ol>
      <p className="shop__note">{today.id && today.mul > 1 ? t('A peak day: every delivery on time pays half as much again.') : t('The same seasons come to every site. Use the quiet days to service forklifts and rearrange storage.')}</p>
    </section>
  );
}

/* ---------- customers ---------- */

const Terms = ({ o }: { o: OfferData }) => (
  <small className="acct__terms">
    <span className="coins"><Icon name="coin" size={11} />{ltr(`+${o.pay}`)}</span>{' '}{t('a load on time')}{' · '}
    <span className="coins"><Icon name="coin" size={11} />{ltr(`−${o.penalty}`)}</span>{' '}{t('a late one')}{' · '}
    {t('{n} bonus for 9 in 10 on time', { n: num(o.bonus) })}
  </small>
);

function Account({ site, a }: { site: Site; a: AccountData }) {
  const now = world.t, day0 = site.dayEnd - DAY;
  const next = a.made < a.today.length ? day0 + a.today[a.made] : null;
  const daysLeft = Math.max(0, Math.ceil((a.until - site.dayEnd) / DAY));
  const settled = a.onTime + a.late + a.missed;
  return (
    <li className="acct">
      <span className="acct__head"><b>{customerName(a.customer)}</b><ClassChip cls={a.cls} /></span>
      <small>{t('{n} loads a day with {carrier}', { n: a.perDay, carrier: CARRIERS[a.carrier].name })}{' · '}{now >= a.until ? t('last loads on the road') : daysLeft ? t('{n} more days', { n: daysLeft }) : t('last day')}</small>
      <small>{next ? t('Next truck due {time} · {a} of {b} booked today', { time: hhmm(next), a: a.made, b: a.today.length }) : t('All of today\'s loads are booked.')}</small>
      <span className="acct__score">
        <Bar value={a.onTime} max={Math.max(1, settled)} tone={settled && a.onTime / settled < 0.9 ? 'warn' : 'ok'} label={t('{a} of {b} loads on time', { a: a.onTime, b: settled })} />
        <small className="num">{t('{a} of {b} on time', { a: a.onTime, b: settled })}</small>
      </span>
      <Terms o={a} />
    </li>
  );
}

function Offer({ site, o, level }: { site: Site; o: OfferData; level: number }) {
  const why = cannotSign(site, o.id, world.t);
  const need = why === 'needs' && o.cls ? upgradeByKey[SPECIALS[o.cls].upgrade] : null;
  const now = termsNow(site, o, world.t), whole = o.perDay * o.days; // an offer signed late in the day has fewer loads in it
  return (
    <li className="acct acct--offer">
      <span className="acct__head"><b>{customerName(o.customer)}</b><ClassChip cls={o.cls} /></span>
      <small>{t('{n} loads a day for {d} days, hauled by {carrier}', { n: o.perDay, d: o.days, carrier: CARRIERS[o.carrier].name })}</small>
      <Terms o={{ ...o, bonus: now.bonus }} />
      {why === 'late' ? <small className="up__needs">{t('Too little of it is left today.')}</small>
        : now.loads < whole && <small>{t('Signed now, {a} of its {b} loads are still to come.', { a: now.loads, b: whole })}</small>}
      {need ? <small className="up__needs">{t('Needs {name}', { name: t(need.name) })}</small>
        : why !== 'late' && <button type="button" className="buy" disabled={!!why || !!level} onClick={pressed(() => signOffer(o.id))} aria-label={t('Sign {name}', { name: customerName(o.customer) })}
            title={why === 'full' ? t('A site serves {n} customers at a time', { n: MAX_ACCOUNTS }) : undefined}>{t('Sign')}</button>}
    </li>
  );
}

function Customers({ site }: { site: Site }) {
  const level = lockedUntil('accounts');
  return (
    <section className="card plan" aria-label={t('Customers')} data-home tabIndex={-1}>
      <header className="card__head">
        <Fold id="customers" icon="doc" name={t('Customers')} />
        <h2>{t('Customers')}</h2>
        <span className="card__aside">{t('{a} of {b} signed', { a: site.accounts.length, b: MAX_ACCOUNTS })}</span>
      </header>
      {site.accounts.length > 0 && <ul className="accts">{site.accounts.map((a) => <Account key={a.id} site={site} a={a} />)}</ul>}
      <h3 className="sub">{t('On offer today')}</h3>
      {level > 0 && <p className="shop__note up__needs">{t('Signing customers opens at level {n}.', { n: level })}</p>}
      {site.offers.length ? <ul className="accts">{site.offers.map((o) => <Offer key={o.id} site={site} o={o} level={level} />)}</ul>
        : <p className="shop__note">{t('Nothing more on offer today. New offers come in at 06:00.')}</p>}
      <p className="shop__note">{t('A signed customer books its trucks at set times of day, on top of the passing trade. Loads go out from the stock you hold: no stock, no load.')}</p>
    </section>
  );
}

/* ---------- hauliers ---------- */

function Hauliers({ site }: { site: Site }) {
  return (
    <section className="card plan" aria-label={t('Hauliers')}>
      <header className="card__head">
        <Fold id="hauliers" icon="truck" name={t('Hauliers')} />
        <h2>{t('Hauliers')}</h2>
        <span className="card__aside">{t('standing at {site}', { site: site.name })}</span>
      </header>
      <ul className="hauls">
        {CARRIERS.map((c, i) => {
          const rep = site.rep[i], late = (lateness(site, i) - 1) * 100;
          return (
            <li key={c.name}>
              <span className="hauls__name"><i className="dot" style={{ background: c.ink }} /><b>{c.name}</b></span>
              <Bar value={rep} max={100} tone={rep >= 60 ? 'ok' : rep < 40 ? 'warn' : undefined} label={t('Standing {n} of 100', { n: Math.round(rep) })} />
              <small>{t(repWord(rep))}{' · '}{Math.abs(late) < 3 ? t('trucks as punctual as anyone\'s') : late < 0 ? t('trucks late {p}% less often', { p: Math.round(-late) }) : t('trucks late {p}% more often', { p: Math.round(late) })}</small>
            </li>
          );
        })}
      </ul>
      <p className="shop__note">{t('A haulier remembers how its last few dozen trucks were turned round: three stars lift its standing, one star and long waits for a bay pull it down. Better standing brings more punctual trucks and better offers.')}</p>
    </section>
  );
}

/* ---------- the network ---------- */

function Network({ site }: { site: Site }) {
  const hub = hubSite(), open = !hub || !!game.sites[hub.id];
  const level = lockedUntil('hub'), cost = careCost('hub');
  return (
    <section className="card plan" aria-label={t('Network')} data-home tabIndex={-1}>
      <header className="card__head">
        <Fold id="network" icon="warehouse" name={t('Network')} />
        <h2>{t('Network')}</h2>
        <span className="card__aside">{t('{n} sites', { n: world.sites.length })}</span>
      </header>
      <ul className="hauls">
        {world.sites.map((s, i) => {
          const k = siteKpis(s, world.t);
          return (
            <li key={s.id}>
              <button type="button" className="hauls__name net__site" aria-current={s === site} onClick={() => useUI.getState().setSite(i)}><span className="site__code">{s.id}</span><b>{s.name}</b></button>
              <Bar value={k.fill} max={1} tone={k.fill > 0.9 ? 'warn' : undefined} label={t('{a}% full', { a: Math.round(k.fill * 100) })} />
              <small>{t('{p}% full · {a}/{b} docked', { p: Math.round(k.fill * 100), a: k.docked, b: k.bays })}{k.low ? ` · ${t('{n} products low', { n: k.low })}` : ''}</small>
            </li>
          );
        })}
      </ul>
      {!open && hub && (
        <div className="acct acct--offer net__hub">
          <span className="acct__head"><b>{hub.name}</b></span>
          <small>{t('A fourth site in the middle of the other three. It keeps one product of each of them, so stock can be moved to where it is short.')}</small>
          {level ? <small className="up__needs">{t('Opens at level {n}.', { n: level })}</small>
            : <button type="button" className="buy" disabled={cost > game.coins} onClick={pressed(openHub)} aria-label={t('Open {name} for {n} coins', { name: hub.name, n: num(cost) })}>{t('Open')}<span className="cost"><Icon name="coin" size={12} />{num(cost)}</span></button>}
          {!level && cost > game.coins && <small className="why">{t('Not enough coins')}</small>}
        </div>
      )}
      <p className="shop__note">{open ? t('To move stock, open a product both sites keep and use Send or Fetch.') : t('Sites that keep the same product can send it to each other. Today that is only goods that need special handling.')}</p>
    </section>
  );
}

export function Plan({ site }: { site: Site }) {
  useTick();
  if (game.run) return null;
  return (
    <>
      <Forecast site={site} />
      <Customers site={site} />
      <Hauliers site={site} />
      <Network site={site} />
    </>
  );
}
