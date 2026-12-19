import { useEffect, useRef, useState } from 'react';
import { CHAPTERS, HERO, ARRIVAL, NEWS, START, TRY } from './copy.js';
import { SCREENS } from './Screens.jsx';
import { pickMotion, canDraw3d, progressAt, tiltFor, REDUCE, SMALL } from './motion.js';

const TOTAL_GUESTS = 400;
const loadJourney = () => import('./journey.js');
const loadExample = () => import('../../../web/landing.js');
const browserMedia = globalThis.matchMedia ? q => globalThis.matchMedia(q) : undefined;

function Cta({ small }) {
  return (
    <div className="lp-cta">
      <a className={`btn gold${small ? ' small' : ''}`} href={START.href}>{START.label}</a>
      <a className={`btn edge${small ? ' small' : ''}`} href={TRY.href}>{TRY.label}</a>
    </div>
  );
}

function Chapter({ chapter, index }) {
  const Screen = SCREENS[chapter.screen];
  return (
    <section className="lp-chapter" id={chapter.id} aria-labelledby={`${chapter.id}-title`} data-flip={index % 2 ? 'yes' : 'no'}>
      <div className="lp-copy">
        <h2 id={`${chapter.id}-title`}>{chapter.title}</h2>
        {chapter.body.map(p => <p key={p.slice(0, 24)}>{p}</p>)}
        <div className="lp-aws"><h3>Runs on AWS</h3><ul>{chapter.aws.map(s => <li key={s}>{s}</li>)}</ul></div>
      </div>
      <div className="lp-stage" data-tilt><Screen /></div>
    </section>
  );
}

function Beat({ text, stop, children }) {
  return <div className="lp-beat" data-stop={stop}><p>{text}</p>{children}</div>;
}

export function Landing({ media = browserMedia, webgl = canDraw3d, loadScene = loadJourney, loadDemo = loadExample }) {
  const [motion, setMotion] = useState(() => pickMotion({ media, webgl }));
  const [ready, setReady] = useState(false);
  const [arrived, setArrived] = useState(null);
  const canvas = useRef(null), route = useRef(null);

  useEffect(() => {
    loadDemo().catch(() => {});
  }, [loadDemo]);

  useEffect(() => {
    if (typeof media !== 'function') return undefined;
    const query = media(REDUCE);
    const calm = () => { if (query.matches) setMotion('still'); };
    query.addEventListener?.('change', calm);
    return () => query.removeEventListener?.('change', calm);
  }, [media]);

  useEffect(() => {
    if (motion !== 'moving') return undefined;
    let scene = null, stops = [0, 1], arrivedAt = null, frame = 0, gone = false;
    const small = media(SMALL).matches;

    const measure = () => {
      const vh = innerHeight, y = scrollY;
      const anchors = [0, ...[...route.current.querySelectorAll('[data-stop]')].map(el => {
        const r = el.getBoundingClientRect();
        return r.top + y + r.height / 2 - vh / 2;
      })];
      const progress = progressAt(y, anchors, stops.slice(0, anchors.length));
      for (const el of route.current.querySelectorAll('[data-tilt]')) {
        const r = el.getBoundingClientRect();
        el.style.setProperty('--tilt', tiltFor(r.top, r.height, vh).toFixed(3));
      }
      const end = route.current.getBoundingClientRect().bottom;
      scene?.pause(end < 0 || document.hidden);
      scene?.update({ progress, side: progress < stops[1] / 2 && !small ? 1 : 0 });
      if (arrivedAt) setArrived(arrivedAt(progress));
    };
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(() => { frame = 0; measure(); }); };
    const onPointer = e => scene?.pointer(e.clientX / innerWidth * 2 - 1, e.clientY / innerHeight * 2 - 1);

    loadScene().then(mod => {
      if (gone) return;
      scene = mod.startJourney(canvas.current, { small });
      stops = mod.STOPS; arrivedAt = mod.arrivedAt ?? null;
      setReady(true); measure();
    }).catch(() => { if (!gone) setMotion('still'); });

    addEventListener('scroll', onScroll, { passive: true });
    addEventListener('resize', onScroll);
    addEventListener('pointermove', onPointer, { passive: true });
    document.addEventListener('visibilitychange', onScroll);
    measure();
    return () => {
      gone = true; cancelAnimationFrame(frame);
      removeEventListener('scroll', onScroll);
      removeEventListener('resize', onScroll);
      removeEventListener('pointermove', onPointer);
      document.removeEventListener('visibilitychange', onScroll);
      scene?.dispose();
    };
  }, [motion, media, loadScene]);

  return (
    <div className="lp" data-motion={motion} data-ready={ready ? 'yes' : 'no'}>
      <a className="skip" href="#main">Skip to the main content</a>
      <div className="lp-sky" aria-hidden="true">{motion === 'moving' && <canvas ref={canvas} className="lp-canvas" />}</div>
      <header className="lp-head">
        <a className="logo" href="/"><img src="/icon.svg" alt="" />Nimantran</a>
        <nav aria-label="Main">{CHAPTERS.map(c => <a key={c.id} href={`#${c.id}`}>{c.nav}</a>)}<a href="#room">Try it</a></nav>
        <a className="btn small gold" href={START.href}>{START.label}</a>
      </header>
      <main id="main">
        <div className="lp-route" ref={route}>
          <section className="lp-hero" aria-labelledby="lp-title">
            <h1 id="lp-title">{HERO.title}</h1>
            <p className="lp-lede">{HERO.lede}</p>
            <Cta />
            <p className="lp-note">{HERO.note}</p>
          </section>
          {CHAPTERS.map((c, i) => (
            <div key={c.id}>
              <Chapter chapter={c} index={i} />
              <Beat text={c.beat} stop={i + 1} />
            </div>
          ))}
          <Beat stop={CHAPTERS.length + 1} text={motion === 'moving' && arrived != null ? ARRIVAL.counting(arrived, TOTAL_GUESTS) : ARRIVAL.still}>
            <Cta />
          </Beat>
        </div>

        <section className="lp-news" aria-labelledby="news-title">
          <h2 id="news-title">Why winter</h2>
          <div className="lp-news-list">
            {NEWS.map(n => <div key={n.figure}><b>{n.figure}</b><p>{n.said}</p><a href={n.href}>{n.source}</a></div>)}
          </div>
        </section>

        <section className="stage lp-example" id="room"><div className="wrap">
          <h2>Try it: cancel a train</h2>
          <p className="lead">This is an example with a made-up wedding: 400 guests, travelling to Udaipur in December. Pick a train and follow everyone who was on it. Each marigold below is one guest.</p>
          <canvas id="toran" className="lp-toran" aria-hidden="true" />
          <div className="window red">
            <div className="map"><canvas id="map" role="img" aria-label="Example map of 400 made-up guests travelling to Udaipur. Each flower is one guest." /><div className="clock"><b id="clock" /><span>Example. Each flower is one guest.</span></div>
              <ul className="key" aria-label="Map key"><li><img data-tone="orange" alt="" />Plans unchanged</li><li><img data-tone="wilt" alt="" />Train cancelled</li><li><img data-tone="lit" alt="" />New plan confirmed</li><li><img data-tone="ask" alt="" />Family to call</li></ul></div>
            <div className="panel" id="panel" />
          </div>
          <p className="note"><span>The guests, trains, times and seats here are made up, and the automatic phone calls are a preview. In your own guest book you enter the travel options and send each plan from your own WhatsApp.</span><button className="text" id="reset" type="button">Start again</button></p>
        </div></section>

        <section className="wrap part" id="card">
          <div className="card-copy"><h2>It starts with the invitation.</h2><p className="lead">Each household gets its own link on WhatsApp and says how they’re coming. There’s nothing to install and no password.</p>
            <dl className="facts"><div><dt>In Hindi or English</dt><dd>It can also read itself aloud, for guests who would rather listen.</dd></div><div><dt>Train, flight or road</dt><dd>That one answer is how you know who is stuck later.</dd></div><div><dt>“We’ve reached”</dt><dd>One tap at the gate, and the family’s book shows they’re safe.</dd></div></dl></div>
          <figure className="patra"><div className="patra-in" lang="hi"><img src="/icon.svg" alt="" width="44" /><p>सपरिवार सादर आमंत्रित</p><h3 className="names">मीरा <span>एवं</span> आरव</h3><p>27 दिसंबर 2026, शाम 5 बजे<br />उदयपुर</p><div className="sample-ans"><b>आप कैसे आ रहे हैं?</b><span>ट्रेन से, दिल्ली से</span></div><div className="sample-btn">हम चार लोग आ रहे हैं</div></div><figcaption>An example invitation</figcaption></figure>
        </section>
      </main>
      <section className="red lp-end" id="book" aria-labelledby="end-title"><div className="wrap">
        <h2 id="end-title">Every household in one book.</h2>
        <p className="lead">See who is coming, who is stuck, and who still needs a call.</p>
        <ul className="lp-promises"><li><b>Private by link</b>Only people with your family’s link can open the book.</li><li><b>Deleted after the event</b>Everything is erased 90 days later, or sooner if you ask.</li><li><b>No ads, no trackers</b>Guests’ numbers stay in your book.</li></ul>
        <Cta />
      </div></section>
      <footer className="lp-foot"><div className="wrap"><span className="logo">Nimantran</span><p>An early version. Check every ticket yourself.</p><a href="/privacy">Privacy</a></div></footer>
    </div>
  );
}
