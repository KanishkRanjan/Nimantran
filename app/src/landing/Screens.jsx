import { useState } from 'react';
import { WORDS } from '../words.js';
import { render as renderTemplate, TEMPLATE_NAMES } from '../../../aws/src/templates/index.js';
import { templateLines } from './copy.js';

function Frame({ title, children }) {
  return (
    <figure className="lp-screen">
      <div className="lp-screen-bar"><span aria-hidden="true" /><b>{title}</b></div>
      <div className="lp-screen-body">{children}</div>
      <figcaption>Example screen with made-up guests</figcaption>
    </figure>
  );
}

function RoomScreen() {
  const counts = [[WORDS.coming, 400], [WORDS.reached, 212], [WORDS.onTheWay, 171], [WORDS.needHelp, 17]];
  return (
    <Frame title={WORDS.room}>
      <dl className="lp-counts">{counts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      <h4>{WORDS.alerts}</h4>
      <ul className="lp-lines">
        <li><b>Nani ji just reached gate 2</b><small>The family has been told</small></li>
        <li><b>Train from Delhi cancelled</b><small>38 guests need another way</small></li>
      </ul>
      <h4>{WORDS.attention}</h4>
      <ul className="lp-lines"><li><b>Imran and Neha</b><small>No answer, try 2 next</small></li></ul>
    </Frame>
  );
}

function GuestScreen() {
  return (
    <Frame title="Guest link">
      <p className="lp-invite" lang="hi">सपरिवार सादर आमंत्रित</p>
      <p className="lp-ask">How are you coming?</p>
      <div className="lp-choices" aria-hidden="true"><span className="on">Train</span><span>Flight</span><span>Road</span></div>
      <ul className="lp-lines">
        <li><b>27 Dec, two events overlap</b><small>Leave by 4:40 pm to reach the second on time</small></li>
        <li><b>Booking opens tomorrow, 8 am</b><small>Booking radar will remind you</small></li>
        <li><b>Waitlisted, position 14</b><small>Plan B ready if it doesn’t clear. Simulated feed</small></li>
      </ul>
    </Frame>
  );
}

function ChatScreen() {
  return (
    <Frame title="Helpline on WhatsApp">
      <ol className="lp-chat">
        <li className="them">Is there parking at the venue?</li>
        <li className="us">Yes. Parking is at gate 2, on the lake road side.</li>
        <li className="them">Can my driver wait there overnight?</li>
        <li className="us">I’m not sure about that, so I’ve asked the family. They’ll reply here.</li>
      </ol>
      <p className="lp-handover">Handed over to a host</p>
    </Frame>
  );
}

function KundliScreen() {
  return (
    <Frame title="Safar Kundli">
      <p className="lp-leg"><b>Train, Delhi to Udaipur</b><span>26 Dec, overnight</span></p>
      <div className="lp-score"><b>68</b><span>High risk</span></div>
      <ul className="lp-lines">
        <li><b>Fog season on this route</b><small>Seasonal hazard, with its source</small></li>
        <li><b>Waitlist position 14</b><small>Simulated feed</small></li>
      </ul>
      <p className="lp-news"><span>Reported</span>Fog delays at Delhi, waiting for a second source</p>
    </Frame>
  );
}

function TemplateScreen({ render = renderTemplate, names = TEMPLATE_NAMES }) {
  const [name, setName] = useState(names[0]);
  const lines = templateLines(render, name);
  return (
    <Frame title="Guest link">
      <div className="lp-switch" role="group" aria-label="Event template">
        {names.map(n => <button key={n} type="button" aria-pressed={n === name} onClick={() => setName(n)}>{templateLines(render, n).label}</button>)}
      </div>
      <p className="lp-invite" data-testid="template-blessing">{lines.blessing}</p>
      <p className="lp-small">{lines.how}</p>
      <p className="lp-ask">{lines.thanks}</p>
    </Frame>
  );
}

export const SCREENS = { room: RoomScreen, guest: GuestScreen, chat: ChatScreen, kundli: KundliScreen, template: TemplateScreen };
