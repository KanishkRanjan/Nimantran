import { createRoot } from 'react-dom/client';
import { ControlRoom } from './ControlRoom.jsx';
import { readPass } from './room.js';
import { WORDS } from './words.js';
import './room.css';

const pass = readPass(location.hash, globalThis.localStorage);
const root = createRoot(document.getElementById('root'));
root.render(pass?.hostKey
  ? <ControlRoom eventId={pass.eventId} hostKey={pass.hostKey} />
  : <main className="wrap"><div className="empty"><h3>{WORDS.lost}</h3><p>{WORDS.noKey}</p></div></main>);
