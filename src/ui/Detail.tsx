// The right-hand panel. Shows the depot by default and whatever is selected otherwise.

import { world, useUI, useTick, cameraApi, sendToBay, rushBay, pinForklift, service, reslot, rest, transfer } from '@/state/store';
import { ltr, t } from '@/i18n';
import { pressed } from './hooks';
import { game, starsFor, careCost, lockedUntil, purse } from '@/game';
import { needsBay, RESLOT_TIME } from '@/sim/engine';
import { condition, serviceDue, cannotService, SERVICE_TIME, onDuty, cannotRest, BREAK_TIME, TIRED } from '@/sim/fleet';
import { Skill, tiredTone, Why, REST_WHY, SERVICE_WHY } from './Crew';
import { shared, cannotTransfer, TRANSFER_SIZES, TRANSFER_TRAVEL } from '@/sim/engine';
import { storeRuns } from '@/sim/insights';
import { SLOTS } from '@/sim/layout';
import { Stars } from './Game';
import {
  siteKpis, shipState, bayState, forkliftState, stockState, carrierOf, bayNo, hhmm, mins, num, openBays, bayFree, effects, batteryTone, conditionTone,
} from '@/sim/select';
import { Icon, ItemIcon } from './icons';
import { Chip, Bar, ClassChip, Health, Charge } from './Cards';
import { Fold } from './Fold';
import { isCold, cordoned, cordons, oneAtATime, coldLeft, COLD_LIMIT } from '@/sim/goods';
import { customerName } from '@/sim/accounts';
import { msg } from '@/i18n';
import type { ReactNode } from 'react';
import type * as Sim from '@/sim/types';

const go = (type: Sim.Sel['type'], id: string) => (): void => useUI.getState().select({ type, id });
// Nothing can be changed while the past is on screen: the buttons that would change something give way to saying so.
const inPast = (): boolean => useUI.getState().replay != null;
const Past = () => <small className="why">{t('This is the past: nothing can be changed here.')}</small>;
const Link = ({ type, id, children }: { type: Sim.Sel['type']; id: string; children: ReactNode }) => <button type="button" className="link" onClick={go(type, id)}>{children}</button>;

function Head({ icon, eyebrow, title, sub, onLocate, back }: { icon: string; eyebrow: string; title: string; sub: string; onLocate: () => void; back?: boolean }) {
  return (
    <header className="detail__head">
      <Fold id="detail" icon={icon} name={t('Details')} size={22} className="detail__icon" />
      <span className="detail__title">
        <small className="eyebrow">{eyebrow}</small>
        <h2>{title}</h2>
        <small>{sub}</small>
      </span>
      {back && <button type="button" className="iconbtn iconbtn--box" aria-label={t('Back to depot overview')} title={t('Back to depot overview')} onClick={() => useUI.getState().select(null)}><Icon name="back" size={17} /></button>}
      <button type="button" className="iconbtn iconbtn--box" aria-label={t('Centre the camera here')} title={t('Centre the camera here')} onClick={onLocate}><Icon name="locate" size={17} /></button>
    </header>
  );
}

function Tile({ label, value, unit, children }: { label: string; value: ReactNode; unit?: string; children?: ReactNode }) {
  return (
    <div className="tile">
      <span className="tile__label">{label}</span>
      <span className="tile__value"><b className="num">{value}</b>{unit && <small>{unit}</small>}</span>
      {children}
    </div>
  );
}

// A list of label / value lines.
const Facts = ({ children }: { children: ReactNode }) => <dl className="facts">{children}</dl>;
const Fact = ({ label, children }: { label: ReactNode; children: ReactNode }) => <div><dt>{label}</dt><dd>{children}</dd></div>;
// "FL-01, FL-03", each a link.
const ForkliftLinks = ({ list }: { list: Sim.Forklift[] }) => list.map((f, i) => <span key={f.id}>{i ? t(', ') : ''}<Link type="forklift" id={f.id}>{f.id}</Link></span>);

function Depot({ site }: { site: Sim.Site }) {
  const k = siteKpis(site, world.t);
  const waiting = site.trucks.filter((tr) => tr.state === 'holding').length;
  const fx = effects(site, world.t);
  return (
    <>
      <Head icon="warehouse" eyebrow={t('DEPOT · {id}', { id: site.id })} title={site.name} sub={ltr(site.address)} onLocate={() => cameraApi.home()} />
      <p className="statusline">
        <Chip tone={waiting ? 'warn' : 'ok'}>{waiting ? t('Busy') : t('Operational')}</Chip>
        <span>{t('{docked} docked · {arriving} arriving · {staged} staged', { docked: k.docked, arriving: k.arriving, staged: k.staged })}</span>
      </p>
      {fx.length > 0 && (
        <p className="effects">
          {fx.map((e) => (e.sel
            ? <button key={e.key} type="button" className={`chip chip--${e.tone}`} onClick={go(e.sel.type, e.sel.id)}>{e.label}</button>
            : <Chip key={e.key} tone={e.tone}>{e.label}</Chip>))}
        </p>
      )}
      <div className="tiles">
        <Tile label={t('Stock on hand')} value={num(k.pallets)} unit={`/ ${num(k.cap)}`}><Bar value={k.fill} label={t('{a}% full', { a: Math.round(k.fill * 100) })} /></Tile>
        <Tile label={t('Truck bays')} value={k.baysBusy} unit={t('/ {bays} busy', { bays: k.bays })}><Bar value={k.baysBusy} max={k.bays} tone="ok" label={t('Bays busy')} /></Tile>
        <Tile label={t('Outbound today')} value={k.outTrucks} unit={t('trucks', { n: k.outTrucks })} />
        <Tile label={t('Put-aways today')} value={k.putaways} unit={t('pallets', { n: k.putaways })} />
      </div>
      <h3 className="sub">{t('Inventory')}{' '}<small>{t('units')}</small></h3>
      <ul className="list">
        {site.skus.map((sku) => {
          const st = stockState(sku);
          return (
            <li key={sku.id}>
              <button type="button" className="item" onClick={go('sku', sku.id)}>
                <ItemIcon icon={sku.icon} />
                <span className="item__name">{t(sku.name)}</span>
                <b className="num">{num(sku.pallets * sku.unitsPer)}</b>
                <Chip tone={st.tone}>{st.label}</Chip>
              </button>
            </li>
          );
        })}
      </ul>
      <h3 className="sub">{t('Forklift fleet')}{' '}<small>{t('{flWorking}/{forklifts} working', { flWorking: k.flWorking, forklifts: k.forklifts })}</small></h3>
      <ul className="list">
        {site.forklifts.map((fl) => {
          const st = forkliftState(site, fl);
          return (
            <li key={fl.id}>
              <button type="button" className="item item--fl" onClick={go('forklift', fl.id)}>
                <b>{fl.id}</b>
                <span className={`item__name${st.tone === 'ok' ? '' : ' muted'}`} title={st.label}>{st.label}</span>
                <Health fl={fl} />
                <Charge fl={fl} />
              </button>
            </li>
          );
        })}
      </ul>
      <p className="detail__note">{t('Demo data, simulated in your browser.')}</p>
    </>
  );
}

// A chilled load's time in the open: how much is left, and whether the bay it is on stops the clock.
function ColdChain({ site, sh }: { site: Sim.Site; sh: Sim.Shipment }) {
  if (sh.cls !== 'chilled' || sh.spoiled || sh.ev.departed || sh.status === 'stocked') return null;
  const bay = sh.bayId ? site.bayById[sh.bayId] : null, left = coldLeft(sh);
  const safe = bay && isCold(site, bay);
  return (
    <div className={`assign ${left < 0.4 && !safe ? '' : 'assign--calm'}`}>
      <b className="care__head">{t('Cold chain')}<span className="num">{t('{n} min left', { n: mins(left * COLD_LIMIT) })}</span></b>
      <Bar value={left} max={1} tone={left < 0.25 ? 'crit' : left < 0.5 ? 'warn' : 'ok'} label={t('Time in the open left')} />
      <small>{safe ? t('On a refrigerated bay the clock does not run.')
        : sh.dir === 'OUT' ? t('It warms up while it stands in the staging zone, so nothing is staged before the truck is on the bay. Rush the bay or send forklifts to it.')
          : t('It warms up while it stands in the staging zone. Rush the bay or send forklifts to it to get it put away.')}</small>
    </div>
  );
}

function Shipment({ site, sh }: { site: Sim.Site; sh: Sim.Shipment }) {
  const now = world.t;
  const st = shipState(site, sh, now);
  const sku = site.skuById[sh.skuId];
  const out = sh.dir === 'OUT';
  const truck = site.trucks.find((tr) => tr.shipmentId === sh.id);
  const bay = sh.bayId ? site.bayById[sh.bayId] : null;
  const locate = () => (truck ? cameraApi.focus(truck.x, truck.z) : bay ? cameraApi.focus(bay.x, 12) : cameraApi.home());
  const yourCall = needsBay(site, now).includes(sh);
  const turn = sh.ev.departed && sh.ev.arrived != null ? sh.ev.departed - sh.ev.arrived : null;
  return (
    <>
      <Head back icon="truck" eyebrow={`${sh.vip ? t('RUSH ORDER') : out ? t('OUTBOUND') : t('INBOUND')} · ${sh.truck}`} title={ltr(`#${sh.id}`)} sub={out ? t('To {place}', { place: sh.place }) : t('From {place}', { place: sh.place })} onLocate={locate} />
      <p className="statusline"><Chip tone={st.tone}>{st.label}</Chip><ClassChip cls={sh.cls} />{sh.spoiled && <Chip tone="crit">{t('Spoiled')}</Chip>}<span>{st.note}</span></p>
      <ColdChain site={site} sh={sh} />
      <div className="tiles">
        <Tile label={t('Truck')} value={sh.truck} unit={carrierOf(sh).name} />
        <Tile label={t('Bay')} value={bay && sh.status !== 'transit' && sh.status !== 'delivered' && sh.status !== 'stocked' ? t('Bay {n}', { n: bay.n }) : '–'} unit={truck ? (truck.state === 'docked' ? t('docked') : truck.state === 'holding' ? t('waiting') : t('moving')) : ''} />
        {out ? (
          <>
            <Tile label={t('Staged')} value={sh.staged} unit={t('/ {pallets} pallets', { pallets: sh.pallets })}><Bar value={sh.staged} max={sh.pallets} label={t('Staged')} /></Tile>
            <Tile label={t('Loaded')} value={sh.loaded} unit={t('/ {pallets} pallets', { pallets: sh.pallets })}><Bar value={sh.loaded} max={sh.pallets} tone="ok" label={t('Loaded')} /></Tile>
          </>
        ) : (
          <>
            <Tile label={t('Unloaded')} value={sh.unloaded} unit={t('/ {pallets} pallets', { pallets: sh.pallets })}><Bar value={sh.unloaded} max={sh.pallets} tone="ok" label={t('Unloaded')} /></Tile>
            <Tile label={t('Put away')} value={sh.stored} unit={t('/ {pallets} pallets', { pallets: sh.pallets })}><Bar value={sh.stored} max={sh.pallets} label={t('Put away')} /></Tile>
          </>
        )}
      </div>
      {yourCall && (
        <div className="assign">
          <b>{t('Your call: which bay?')}</b>
          <small>{t('{name} is kept at {location}.', { name: t(sku.name), location: t(sku.location) })}</small>
          {inPast() ? <Past /> : (
            <span className="assign__bays">
              {openBays(site).map((b) => (
                <button key={b.id} type="button" disabled={!bayFree(site, b, now)} onClick={() => sendToBay(sh.id, b.id)}>{t('Bay {n}', { n: b.n })}</button>
              ))}
            </span>
          )}
        </div>
      )}
      <h3 className="sub">{t('Details')}</h3>
      <Facts>
        {turn != null && <Fact label={t('Turnaround')}><span className="rated">{t('{a} min', { a: mins(turn) })}{' '}<Stars n={starsFor(sh.dir, turn)} /></span></Fact>}
        <Fact label={t('Product')}><Link type="sku" id={sku.id}>{t(sku.name)}</Link></Fact>
        {sh.customer && <Fact label={t('Customer')}>{customerName(sh.customer)}</Fact>}
        <Fact label={t('Quantity')}>{t('{pallets} pallets · {a} units', { pallets: sh.pallets, a: num(sh.pallets * sku.unitsPer) })}</Fact>
        <Fact label={out ? t('Order confirmed') : t('Dispatched')}>{hhmm(sh.created)}</Fact>
        <Fact label={t('Truck slot')}>{hhmm(sh.slot)}</Fact>
        {sh.ev.arrived ? <Fact label={t('Arrived')}>{hhmm(sh.ev.arrived)}</Fact> : <Fact label={t('Expected')}>{hhmm(Math.max(sh.arriveAt, now))}</Fact>}
        {sh.ev.queued && <Fact label={t('Waited for a bay')}>{t('{a} min', { a: mins((sh.ev.docked ?? now) - sh.ev.queued) })}</Fact>}
        {sh.ev.departed && <Fact label={t('Left site')}>{hhmm(sh.ev.departed)}</Fact>}
        {out && sh.promised != null && <Fact label={t('Promised delivery')}>{hhmm(sh.promised)}</Fact>}
        {sh.ev.delivered && <Fact label={t('Delivered')}>{hhmm(sh.ev.delivered)}</Fact>}
      </Facts>
    </>
  );
}

// A forklift's condition, and the button that books it in.
function Care({ site, fl }: { site: Sim.Site; fl: Sim.Forklift }) {
  const cost = careCost('service'), left = condition(fl), due = serviceDue(fl);
  const no = cannotService(site, fl, world.t) ?? (cost > purse() ? 'coins' : null);
  const busy = fl.serviceUntil ? t('Being serviced: back in {n} min, as good as new.', { n: mins(fl.serviceUntil - world.t) })
    : fl.serviceWanted ? t('Booked in. It finishes what it is carrying and drives to its bay.') : null;
  return (
    <div className={`assign ${due ? '' : 'assign--calm'}`}>
      <b className="care__head">{t('Condition')}<span className="num">{left}%</span></b>
      <Bar value={left} max={100} tone={conditionTone(fl)} label={t('Condition {n}%', { n: left })} />
      <small>{busy ?? (due ? t('Due for a service. The more worn it gets, the likelier it is the one that breaks down.') : t('A service takes {n} min and makes it as good as new. Pick a quiet moment.', { n: SERVICE_TIME / 60 }))}</small>
      {!busy && !fl.downUntil && (inPast() ? <Past /> : (
        <>
          <span className="assign__bays">
            <button type="button" disabled={!!no} onClick={pressed(() => service(fl.id))} title={no ? t(SERVICE_WHY[no]) : undefined}>
              {t('Service now')}<span className="cost"><Icon name="coin" size={12} />{cost}</span>
            </button>
          </span>
          <Why why={no} words={SERVICE_WHY} />
        </>
      ))}
    </div>
  );
}

// Who is driving it, how skilled and how tired they are, and a break when they need one.
function Wheel({ site, fl }: { site: Sim.Site; fl: Sim.Forklift }) {
  const now = world.t, op = onDuty(fl, now);
  const away = op.awayUntil > now, no = cannotRest(site, fl, now);
  return (
    <div className={`assign ${tiredTone(op) === 'ok' || away ? 'assign--calm' : ''}`}>
      <b className="care__head">{t('At the wheel: {name}', { name: op.name })}<Skill op={op} /></b>
      {!away && <Bar value={op.tired} max={100} tone={tiredTone(op)} label={t('Tired {n}%', { n: Math.round(op.tired) })} />}
      <small>{away ? (op.course ? t('On a course, back in {n} min', { n: mins(op.awayUntil - now) }) : t('On a break, back in {n} min', { n: mins(op.awayUntil - now) }))
        : fl.leave ? t('Leaving the floor as soon as the forklift is parked.')
          : tiredTone(op) === 'ok' ? t('Tired {n}%. Nothing to worry about below {m}%.', { n: Math.round(op.tired), m: TIRED }) : t('Tired {n}%: pallets take longer. A break of {m} minutes brings the pace back.', { n: Math.round(op.tired), m: BREAK_TIME / 60 })}</small>
      {!away && !fl.leave && (inPast() ? <Past /> : (
        <>
          <span className="assign__bays">
            <button type="button" disabled={!!no} onClick={pressed(() => rest(fl.id))} title={no ? t(REST_WHY[no]) : undefined}>{t('Break')}</button>
            <button type="button" onClick={() => useUI.getState().setTool('crew')}>{t('Crew')}</button>
          </span>
          <Why why={no} words={REST_WHY} />
        </>
      ))}
    </div>
  );
}

function Forklift({ site, fl }: { site: Sim.Site; fl: Sim.Forklift }) {
  const st = forkliftState(site, fl);
  const task = fl.task;
  return (
    <>
      <Head back icon="forklift" eyebrow={t('FORKLIFT · {id}', { id: site.id })} title={fl.id} sub={site.up.forks ? t('Double pallet handler, 5 t') : t('Electric counterbalance, 2.5 t')} onLocate={() => cameraApi.focus(fl.x, fl.z)} />
      <p className="statusline"><Chip tone={st.tone}>{fl.downUntil || fl.serviceUntil ? st.label : task ? t('Working') : st.label}</Chip><span>{fl.downUntil || fl.serviceUntil ? t('Back in {a} min', { a: mins((fl.downUntil || fl.serviceUntil) - world.t) }) : task ? st.label : t('No job assigned')}</span></p>
      <div className="tiles">
        <Tile label={t('Battery')} value={`${Math.round(fl.battery)}%`} unit={fl.charging ? t('charging') : ''}><Bar value={fl.battery} max={100} tone={batteryTone(fl)} label={t('Battery')} /></Tile>
        <Tile label={t('On the forks')} value={fl.load ? fl.loadN || 1 : 0} unit={fl.load ? (fl.loadN > 1 ? t('pallets', { n: fl.loadN }) : t('pallet')) : t('empty')} />
        <Tile label={t('Moved today')} value={fl.moved ?? fl.trips} unit={t('pallets', { n: fl.moved ?? fl.trips })} />
        <Tile label={t('Distance today')} value={(fl.dist / 1000).toFixed(1)} unit={t('km')} />
      </div>
      <Care site={site} fl={fl} />
      <Wheel site={site} fl={fl} />
      {!fl.downUntil && !fl.serviceUntil && !fl.serviceWanted && (
        <div className="assign assign--calm">
          <b>{fl.pin ? t('Sent to bay {n}', { n: bayNo(fl.pin) }) : t('Send it to a bay')}</b>
          <small>{fl.pin ? t('It works this bay first, until the truck there is done.') : t('It will work that bay first. You can also drag the forklift onto a bay in the yard.')}</small>
          {inPast() ? <Past /> : (
            <span className="assign__bays">
              <button type="button" className={fl.pin ? '' : 'on'} aria-pressed={!fl.pin} onClick={() => pinForklift(fl.id, null)}>{t('Any bay')}</button>
              {openBays(site).map((b) => (
                <button key={b.id} type="button" className={fl.pin === b.id ? 'on' : ''} aria-pressed={fl.pin === b.id} disabled={!b.shipmentId}
                  title={b.shipmentId ? t('Send to bay {n}', { n: b.n }) : t('Bay {n} has no work', { n: b.n })} onClick={() => pinForklift(fl.id, b.id)}>{t('Bay {n}', { n: b.n })}</button>
              ))}
            </span>
          )}
        </div>
      )}
      {task && (
        <>
          <h3 className="sub">{t('Current job')}</h3>
          <Facts>
            <Fact label={t('Bay')}><Link type="bay" id={task.bayId}>{t('Bay {a}', { a: bayNo(task.bayId) })}</Link></Fact>
            <Fact label={t('Shipment')}><Link type="shipment" id={task.shipmentId}>{ltr(`#${task.shipmentId}`)}</Link></Fact>
            <Fact label={t('Product')}><Link type="sku" id={task.skuId}>{t(site.skuById[task.skuId].name)}</Link></Fact>
          </Facts>
        </>
      )}
    </>
  );
}

function Bay({ site, bay }: { site: Sim.Site; bay: Sim.Bay }) {
  const st = bayState(site, bay, world.t);
  const sh = bay.shipmentId ? site.shipById.get(bay.shipmentId) : null;
  const staged = bay.slots.filter((s) => s.state === 'full' || s.state === 'claimed').length;
  const crew = site.forklifts.filter((f) => f.task?.bayId === bay.id);
  const sent = site.forklifts.filter((f) => f.pin === bay.id);
  return (
    <>
      <Head back icon="layers" eyebrow={t('TRUCK BAY · {id}', { id: site.id })} title={t('Bay {n}', { n: bay.n })} sub={sh ? `${sh.dir === 'OUT' ? t('Shipping to') : t('Receiving from')} ${sh.place}` : bay.closedUntil > world.t ? t('Door jammed, {a} min to go', { a: mins(bay.closedUntil - world.t) }) : t('Ready for the next truck')} onLocate={() => cameraApi.focus(bay.x, 13)} />
      <p className="statusline"><Chip tone={st.tone}>{st.label}</Chip><span>{st.n ? t('{k} of {n} pallets', { k: st.k ?? 0, n: st.n }) : t('No truck assigned')}</span></p>
      <div className="tiles">
        <Tile label={t('Truck')} value={sh ? sh.truck : '–'} unit={sh ? (bay.docked ? t('docked') : t('not on bay')) : ''} />
        <Tile label={t('Staging zone')} value={staged} unit={t('/ {pallets} pallets', { pallets: SLOTS })}><Bar value={staged} max={SLOTS} label={t('Pallets in the zone')} /></Tile>
        <Tile label={t('Crew')} value={crew.length} unit={crew.length === 1 ? t('forklift') : t('forklifts', { n: crew.length })} />
        <Tile label={t('Served today')} value={bay.served} unit={t('shipments', { n: bay.served })} />
      </div>
      {(isCold(site, bay) || cordoned(site, bay)) && (
        <p className="effects">
          {isCold(site, bay) && <Chip tone="info">{t('Refrigerated bay')}</Chip>}
          {cordoned(site, bay) && <Chip tone="warn">{t('Cordoned off: hazardous goods next door')}</Chip>}
        </p>
      )}
      {sh && sh.cls === 'fragile' && (
        <div className="assign assign--calm">
          <b>{t('Fragile goods')}</b>
          <small>{t('They are set down slowly and cannot be rushed. Send more forklifts to the bay instead.')}</small>
        </div>
      )}
      {sh && sh.cls !== 'fragile' && (
        <div className="assign">
          <b>{bay.rush ? t('Rushing this bay') : t('Running behind?')}</b>
          <small>{bay.rush ? t('Forklifts come here first and a third may join the crew.') : t('Rush sends forklifts here first. One bay at a time.')}</small>
          {inPast() ? <Past /> : (
            <span className="assign__bays">
              <button type="button" className={bay.rush ? 'on' : ''} aria-pressed={bay.rush} onClick={() => rushBay(bay.id, !bay.rush)}>{bay.rush ? t('Stop rush') : t('Rush this bay')}</button>
            </span>
          )}
        </div>
      )}
      {sh && (
        <>
          <h3 className="sub">{t('On this bay')}</h3>
          <Facts>
            <Fact label={t('Shipment')}><Link type="shipment" id={sh.id}>{ltr(`#${sh.id}`)}</Link></Fact>
            <Fact label={t('Product')}><Link type="sku" id={sh.skuId}>{t(site.skuById[sh.skuId].name)}</Link>{sh.cls && <>{' '}<ClassChip cls={sh.cls} /></>}</Fact>
            {crew.length > 0 && <Fact label={t('Forklifts')}><ForkliftLinks list={crew} /></Fact>}
            {sent.length > 0 && <Fact label={t('Sent here')}><ForkliftLinks list={sent} /></Fact>}
          </Facts>
        </>
      )}
    </>
  );
}

// The one rule each class of special goods comes with, as it stands at this site: two of them are lifted by an upgrade.
const RULES: Record<Sim.GoodsClass, (site: Sim.Site) => string> = {
  chilled: () => msg('Chilled goods warm up while they stand in a staging zone: {n} minutes in the open and the load is spoiled. On a refrigerated bay the clock does not run.'),
  fragile: (site) => (oneAtATime(site) ? msg('Fragile goods go one pallet to a trip, are set down slowly and cannot be rushed.')
    : msg('Fragile goods are set down slowly and cannot be rushed. With padded clamps they go a full load to a trip.')),
  hazmat: (site) => (cordons(site) ? msg('Hazardous goods cordon off the bays beside them: those take no new truck until the load has gone. An end bay loses only one neighbour.')
    : msg('Hazardous goods would cordon off the bays beside them. With containment kerbs those bays stay open.')),
};

// Where a product is kept, how long the run to the bays is from there, and swapping it with another.
function Slot({ site, sku }: { site: Sim.Site; sku: Sim.Sku }) {
  const runs = storeRuns(site), now = world.t;
  if (sku.cls) return null; // goods that need special handling stay in the place built for them
  const all = site.skus.reduce((n, k) => n + k.flow, 0);
  const share = (k: Sim.Sku): number => (all ? Math.round((100 * k.flow) / all) : 0);
  const level = lockedUntil('slotting'), cost = careCost('reslot');
  const moving = sku.moveUntil > now;
  const others = site.skus.filter((k) => k !== sku && !k.cls);
  return (
    <div className="assign assign--calm">
      <b>{t('Kept at {location}', { location: t(sku.location) })}</b>
      <small>{moving ? t('Being moved: out of reach for {n} more min.', { n: mins(sku.moveUntil - now) })
        : t('{m} m from the bays on average, and {p}% of the pallets this yard moves.', { m: Math.round(runs[sku.store]), p: share(sku) })}</small>
      {!moving && !game.run && (level ? <small className="up__needs">{t('Swapping storage areas opens at level {n}.', { n: level })}</small> : inPast() ? <Past /> : (
        <>
          <small>{t('Swap places with another product. Both are out of reach for {n} min while they are moved.', { n: RESLOT_TIME / 60 })}</small>
          <span className="assign__bays assign__bays--list">
            {others.map((k) => (
              <button key={k.id} type="button" disabled={k.moveUntil > now || cost > purse()} onClick={() => reslot(sku.id, k.store)}
                title={cost > purse() ? t('Not enough coins') : t('Swap with {name}', { name: t(k.name) })}>
                <span className="swap"><b>{t(k.location)}{' · '}{t('{m} m', { m: Math.round(runs[k.store]) })}</b><small>{t('Swap with {name}', { name: t(k.name) })}</small></span>
                <span className="cost"><Icon name="coin" size={12} />{cost}</span>
              </button>
            ))}
          </span>
        </>
      ))}
    </div>
  );
}

// Why stock cannot be sent to another site, or fetched from it.
const SEND_WHY: Record<string, string> = { stock: msg('Nothing to spare here: stock stays above the reorder point.'), room: msg('No room for it there.') };
const FETCH_WHY: Record<string, string> = { stock: msg('They have nothing to spare.'), room: msg('No room for it here.') };
function Move({ from, to, product, n, label, words, locked }: { from: Sim.Site; to: Sim.Site; product: string; n: number; label: string; words: Record<string, string>; locked: boolean }) {
  const no = cannotTransfer(from, to, product, n);
  return <button type="button" disabled={!!no || locked} title={no && words[no] ? t(words[no]) : undefined} onClick={() => transfer(from.id, to.id, product, n)}>{label}</button>;
}

// The same product at the other sites: send some there, or have some sent here.
function Elsewhere({ site, sku }: { site: Sim.Site; sku: Sim.Sku }) {
  const others = world.sites.filter((s) => s !== site && shared(site, s, sku.name));
  const level = lockedUntil('transfers'), least = TRANSFER_SIZES[0];
  if (!others.length || game.run) return null;
  return (
    <div className="assign assign--calm">
      <b>{t('At other sites')}</b>
      <small>{level ? t('Moving stock between sites opens at level {n}.', { n: level }) : t('A truck of your own fleet takes it across: about {n} min on the road, and a bay at each end.', { n: TRANSFER_TRAVEL / 60 })}</small>
      {others.map((s) => {
        const there = shared(site, s, sku.name)?.[1];
        if (!there) return null;
        return (
          <div key={s.id} className="xfer">
            <span className="xfer__site"><b>{s.name}</b><small className="num">{t('{a} of {b} pallets', { a: there.pallets, b: there.capacity })}</small></span>
            {inPast() ? <Past /> : (
              <>
                <span className="assign__bays">
                  {TRANSFER_SIZES.slice(0, 2).map((n) => <Move key={`s${n}`} from={site} to={s} product={sku.name} n={n} label={t('Send {n}', { n })} words={SEND_WHY} locked={!!level} />)}
                  {TRANSFER_SIZES.slice(0, 2).map((n) => <Move key={`f${n}`} from={s} to={site} product={sku.name} n={n} label={t('Fetch {n}', { n })} words={FETCH_WHY} locked={!!level} />)}
                </span>
                {!level && [SEND_WHY[cannotTransfer(site, s, sku.name, least) ?? ''], FETCH_WHY[cannotTransfer(s, site, sku.name, least) ?? '']]
                  .filter(Boolean).map((why) => <small key={why} className="why">{t(why)}</small>)}
              </>
            )}
          </div>
        );
      })}
    </div>
  );
}

function Sku({ site, sku }: { site: Sim.Site; sku: Sim.Sku }) {
  const st = stockState(sku);
  const store = site.L.stores[sku.store];
  const open = site.shipments.filter((s) => s.skuId === sku.id && s.status !== 'transit').slice(0, 4);
  return (
    <>
      <Head back icon="box" eyebrow={t('INVENTORY · {id}', { id: sku.id })} title={t(sku.name)} sub={t('{location} · {unitsPer} units per pallet', { location: t(sku.location), unitsPer: sku.unitsPer })}
        onLocate={() => cameraApi.focus(store.x, store.type === 'floor' ? store.z : store.z0 + 5)} />
      <p className="statusline"><Chip tone={st.tone}>{st.label}</Chip><ClassChip cls={sku.cls} /><span>{st.tone === 'warn' ? t('at or below {low} pallets', { low: sku.low }) : t('reorder at {low} pallets', { low: sku.low })}</span></p>
      {sku.cls && <p className="detail__rule">{t(RULES[sku.cls](site), { n: COLD_LIMIT / 60 })}</p>}
      <div className="tiles">
        <Tile label={t('Units on hand')} value={num(sku.pallets * sku.unitsPer)} />
        <Tile label={t('Pallets')} value={num(sku.pallets)} unit={`/ ${num(sku.capacity)}`}><Bar value={sku.pallets} max={sku.capacity} mark={sku.low} tone={st.tone === 'warn' ? 'warn' : undefined} label={t('Pallets on hand')} /></Tile>
        <Tile label={t('Promised out')} value={sku.reserved} unit={t('pallets', { n: sku.reserved })} />
        <Tile label={t('Inbound')} value={sku.inbound} unit={t('pallets', { n: sku.inbound })} />
      </div>
      <Slot site={site} sku={sku} />
      <Elsewhere site={site} sku={sku} />
      <h3 className="sub">{t('Open shipments')}</h3>
      {open.length ? (
        <Facts>
          {open.map((s) => (
            <Fact key={s.id} label={<Link type="shipment" id={s.id}>{ltr(`#${s.id}`)}</Link>}>
              {t('{a} · {pallets} pallets · {label}', { a: s.dir === 'OUT' ? t('Out') : t('In'), pallets: s.pallets, label: shipState(site, s, world.t).label })}
            </Fact>
          ))}
        </Facts>
      ) : <p className="muted">{t('None right now.')}</p>}
    </>
  );
}

export function Detail({ site }: { site: Sim.Site }) {
  useTick();
  const sel = useUI((s) => s.sel);
  let body = null;
  if (sel?.type === 'shipment') { const sh = site.shipById.get(sel.id); if (sh) body = <Shipment site={site} sh={sh} />; }
  if (sel?.type === 'forklift') { const fl = site.forklifts.find((f) => f.id === sel.id); if (fl) body = <Forklift site={site} fl={fl} />; }
  if (sel?.type === 'bay' && site.bayById[sel.id]) body = <Bay site={site} bay={site.bayById[sel.id]} />;
  if (sel?.type === 'sku' && site.skuById[sel.id]) body = <Sku site={site} sku={site.skuById[sel.id]} />;
  return <aside className="card detail" aria-label={t('Details')} data-home tabIndex={-1}>{body ?? <Depot site={site} />}</aside>;
}
