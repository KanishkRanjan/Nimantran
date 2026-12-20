import './screens.css';
import { useState } from 'react';
import { WORDS } from '../words.js';
import { render as renderTemplate, TEMPLATE_NAMES } from '../../../aws/src/templates/index.js';
import { templateLines } from './copy.js';

function Chip({ tone = 'soft', children }) {
  return <span className={`ui-chip ui-chip-${tone}`}>{children}</span>;
}

function Bar({ title }) {
  return (
    <div className="ui-bar">
      <span className="ui-dots" aria-hidden="true"><i /><i /><i /></span>
      <b>{title}</b>
      <Chip>Example</Chip>
    </div>
  );
}

function Pill() {
  return <Chip>Example</Chip>;
}

export const HOOK = {
  before: { tiles: [400, 212, 171, 17], status: ['Cancelled', 'rani'], alert: ['Train from Delhi cancelled, 38 guests need another way', '6:10 am'] },
  after: { tiles: [400, 212, 173, 15], status: ['New plan confirmed', 'ok'], alert: ['Imran and Neha confirmed the later train', '6:14 am'] },
};

const TILE_NAMES = [[WORDS.coming, ''], [WORDS.reached, 'ok'], [WORDS.onTheWay, ''], [WORDS.needHelp, 'warn']];

const ROWS = [
  ['Nani ji', 2, 'Later train', 'New plan confirmed', 'ok'],
  ['Gupta family', 5, 'Shared car', 'New plan sent', 'amber'],
  ['Bose family', 4, 'By road', 'Reached', 'ok'],
];

const HOOK_ROW = ['Imran and Neha', 2, 'Train 12915 from Delhi'];

export function HostBook({ phase = 'after' }) {
  const now = HOOK[phase] ?? HOOK.after;
  const [status, tone] = now.status;
  return (
    <figure className="ui-frame ui-host" data-phase={phase} aria-label="Example screen: the host's control room with headcounts, guest list and alerts">
      <Bar title={WORDS.room} />
      <div className="ui-host-body">
        <div className="ui-host-main">
          <dl className="ui-tiles">
            {TILE_NAMES.map(([k, t], i) => (
              <div key={k} className={`ui-tile ${t ? `ui-tile-${t}` : ''}`}><dd>{now.tiles[i]}</dd><dt>{k}</dt></div>
            ))}
          </dl>
          <div className="ui-table-wrap">
            <table className="ui-table">
              <thead><tr><th>Household</th><th className="ui-num">People</th><th className="ui-hide-s">Coming by</th><th>Status</th></tr></thead>
              <tbody>
                <tr className="ui-hook-row" data-testid="hook-row"><td>{HOOK_ROW[0]}</td><td className="ui-num">{HOOK_ROW[1]}</td><td className="ui-hide-s">{HOOK_ROW[2]}</td><td><Chip tone={tone}>{status}</Chip></td></tr>
                {ROWS.map(([n, p, by, s, t]) => (
                  <tr key={n}><td>{n}</td><td className="ui-num">{p}</td><td className="ui-hide-s">{by}</td><td><Chip tone={t}>{s}</Chip></td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        <aside className="ui-alerts">
          <h4>{WORDS.alerts}</h4>
          <ul>
            <li key={now.alert[0]} className="ui-alert-new"><b>{now.alert[0]}</b><small>{now.alert[1]}</small></li>
            {phase === 'after' && <li><b>{HOOK.before.alert[0]}</b><small>{HOOK.before.alert[1]}</small></li>}
            <li><b>Bose family just reached gate 2</b><small>5:52 am</small></li>
            <li><b>News: fog at Delhi airport</b><Chip tone="amber">{WORDS.reported}</Chip></li>
          </ul>
        </aside>
      </div>
    </figure>
  );
}

export function GuestPhone() {
  return (
    <figure className="ui-frame ui-phone" aria-label="Example screen: the guest link on a phone">
      <div className="ui-notch" aria-hidden="true" />
      <div className="ui-phone-body ui-guest">
        <Pill />
        <p className="ui-hi" lang="hi">सपरिवार सादर आमंत्रित</p>
        <h3 className="ui-title">Meera and Aarav</h3>
        <p className="ui-sub">27 Dec 2026, Udaipur</p>
        <p className="ui-q">How are you coming?</p>
        <div className="ui-seg" aria-hidden="true"><span className="on">Train</span><span>Flight</span><span>Road</span></div>
        <div className="ui-field">Train 12915, Delhi to Udaipur</div>
        <div className="ui-field ui-field-row"><span>4 of us are coming</span><span aria-hidden="true">- 4 +</span></div>
        <button type="button" className="ui-btn" tabIndex={-1}>Send my answer</button>
        <p className="ui-note">If your train or flight is cancelled, the family will know you need help.</p>
      </div>
    </figure>
  );
}

export function HelplineChat() {
  return (
    <figure className="ui-frame ui-phone" aria-label="Example screen: the helpline chat on a phone">
      <div className="ui-notch" aria-hidden="true" />
      <div className="ui-chat-head">
        <span className="ui-avatar" aria-hidden="true">N</span>
        <div><b>Nimantran helpline</b><small>AI assistant for the hosts</small></div>
        <Pill />
      </div>
      <ol className="ui-chat">
        <li className="them">Is there parking at the venue?<small>10:12</small></li>
        <li className="us">Yes. Parking is at gate 2, on the lake road side.<small>10:12</small></li>
        <li className="them">Can my driver stay overnight?<small>10:14</small></li>
        <li className="us">I’m not sure about that, so I’ve asked the family. They’ll reply here.<small>10:14</small></li>
        <li className="sys">Handed over to a host</li>
      </ol>
    </figure>
  );
}

export function KundliCard() {
  return (
    <figure className="ui-frame ui-card" aria-label="Example screen: a Safar Kundli risk card for one train journey">
      <div className="ui-card-head"><b>Safar Kundli</b><Pill /></div>
      <p className="ui-leg">Train, Delhi to Udaipur, 26 Dec overnight</p>
      <div className="ui-score"><strong>68</strong><Chip tone="rani">High risk</Chip></div>
      <div className="ui-meter" aria-hidden="true"><i style={{ width: '68%' }} /></div>
      <div className="ui-scale" aria-hidden="true"><span>0</span><span>100</span></div>
      <ul className="ui-reasons">
        <li><div><b>Fog season on this route</b><small>Seasonal hazard, source cited</small></div></li>
        <li><div><b>Waitlist position 14</b></div><Chip>{WORDS.simulated}</Chip></li>
      </ul>
      <p className="ui-news"><Chip tone="amber">{WORDS.reported}</Chip>Fog delays at Delhi. Waiting for a second source.</p>
    </figure>
  );
}

const OPTIONS = [
  ['Later train, another route', 28, 40],
  ['Midday flight tomorrow', 14, 40],
  ['Shared car today', 24, 40],
];

export function ReplanCard() {
  return (
    <figure className="ui-frame ui-card" aria-label="Example screen: a replan card offering other ways for guests whose train was cancelled">
      <div className="ui-card-head"><b>Train from Delhi cancelled</b><Pill /></div>
      <p className="ui-leg">38 guests in 11 households need another way</p>
      <ul className="ui-options">
        {OPTIONS.map(([n, s, max], i) => (
          <li key={n} className={i === 0 ? 'on' : ''}>
            <div className="ui-opt-top"><b>{n}</b><span>{s} seats</span></div>
            <div className="ui-meter ui-meter-thin" aria-hidden="true"><i style={{ width: `${Math.round((s / max) * 100)}%` }} /></div>
          </li>
        ))}
      </ul>
      <button type="button" className="ui-btn" tabIndex={-1}>Approve and call everyone</button>
      <p className="ui-note">Nobody has been called yet.</p>
    </figure>
  );
}

export function TemplateSwitch({ render = renderTemplate, names = TEMPLATE_NAMES }) {
  const [name, setName] = useState(names[0]);
  const lines = templateLines(render, name);
  return (
    <figure className="ui-frame ui-card ui-switch-card" aria-label="Example screen: the guest link wording for each event template">
      <div className="ui-card-head"><b>Guest link</b><Pill /></div>
      <div className="ui-tabs" role="group" aria-label="Event template">
        {names.map(n => (
          <button key={n} type="button" aria-pressed={n === name} onClick={() => setName(n)}>{templateLines(render, n).label}</button>
        ))}
      </div>
      <p className="ui-hi" data-testid="template-blessing">{lines.blessing}</p>
      <p className="ui-sub">{lines.how}</p>
      <p className="ui-q">{lines.thanks}</p>
    </figure>
  );
}

const templateLabel = i => templateLines(renderTemplate, TEMPLATE_NAMES[i]).label;
const EVENTS = [
  ['Meera and Aarav', 'Udaipur, 27 Dec', '400 guests', () => templateLabel(0)],
  ['Sharma reunion', 'Jaipur, 2 Jan', '86 guests', () => 'Reunion'],
  ['TechFest 2027', 'Pune, 14 Feb', '1,200 guests', () => templateLabel(1)],
];

export function EventList() {
  return (
    <figure className="ui-frame ui-card ui-events" aria-label="Example screen: a planner's list of events in one control room">
      <div className="ui-card-head"><b>Your events</b><Pill /></div>
      <ul>
        {EVENTS.map(([name, where, size, kind]) => (
          <li key={name}><div><b>{name}</b><small>{where} · {size}</small></div><Chip>{kind()}</Chip></li>
        ))}
      </ul>
    </figure>
  );
}

export function PlannerDesk() {
  return <div className="ui-stack"><EventList /><TemplateSwitch /></div>;
}

export const SCREENS = { HostBook, GuestPhone, HelplineChat, KundliCard, ReplanCard, TemplateSwitch, EventList, PlannerDesk };
