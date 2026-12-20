import { useEffect, useRef, useState } from 'react';
import { START, TRY, NAV, HERO, HEADINGS, CREDITS, NEWS, STEPS, AUDIENCES, HELPLINE, TRUST, AWS, FAQ, ARRIVAL } from './copy.js';
import { SCREENS } from './Screens.jsx';
import { pickMotion, canDraw3d, progressAt, REDUCE, SMALL } from './motion.js';

const TOTAL_GUESTS = 400;
const HOOK_AT = 1300;
const loadJourney = () => import('./journey.js');
const loadExample = () => import('../../../web/landing.js');
const browserMedia = globalThis.matchMedia ? q => globalThis.matchMedia(q) : undefined;
const { HostBook, GuestPhone, HelplineChat } = SCREENS;

function Cta({ center }) {
  return (
    <div className={`lp-cta${center ? ' lp-center' : ''}`}>
      <a className="btn solid lp-btn" href={START.href}>{START.label}</a>
      <a className="btn edge lp-btn" href={TRY.href}>{TRY.label}</a>
    </div>
  );
}

export function useHook(motion, delay = HOOK_AT) {
  const [phase, setPhase] = useState(() => (motion === 'moving' ? 'before' : 'after'));
  useEffect(() => {
    if (motion !== 'moving') { setPhase('after'); return undefined; }
    const timer = setTimeout(() => setPhase('after'), delay);
    return () => clearTimeout(timer);
  }, [motion, delay]);
  return phase;
}

function useJourney({ motion, setMotion, media, loadScene, section, canvas, steps }) {
  const [state, setState] = useState({ ready: false, arrived: null, step: 0 });
  useEffect(() => {
    if (motion !== 'moving') return undefined;
    let scene = null, stops = [0, 1], arrivedAt = null, frame = 0, gone = false;
    const measure = () => {
      const box = section.current.getBoundingClientRect(), vh = innerHeight, y = -box.top;
      const anchors = [...steps.current.querySelectorAll('[data-step]')].map(el => {
        const r = el.getBoundingClientRect();
        return r.top - box.top + r.height / 2 - vh / 2;
      });
      const progress = progressAt(y, anchors, stops.length === anchors.length ? stops : anchors.map((_, i) => i / Math.max(1, anchors.length - 1)));
      const step = anchors.reduce((best, a, i) => (y >= a - vh * 0.3 ? i : best), 0);
      scene?.pause(box.bottom < 0 || box.top > vh || document.hidden);
      scene?.update({ progress, side: 0 });
      setState(s => ({ ready: s.ready || Boolean(scene), arrived: arrivedAt ? arrivedAt(progress) : null, step }));
    };
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(() => { frame = 0; measure(); }); };
    const onPointer = e => scene?.pointer(e.clientX / innerWidth * 2 - 1, e.clientY / innerHeight * 2 - 1);
    loadScene().then(mod => {
      if (gone) return;
      scene = mod.startJourney(canvas.current, { small: media(SMALL).matches });
      stops = mod.STOPS; arrivedAt = mod.arrivedAt ?? null;
      measure();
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
  }, [motion, media, loadScene, setMotion, section, canvas, steps]);
  return state;
}

export function Landing({ media = browserMedia, webgl = canDraw3d, loadScene = loadJourney, loadDemo = loadExample, hookAt = HOOK_AT }) {
  const [motion, setMotion] = useState(() => pickMotion({ media, webgl }));
  const canvas = useRef(null), how = useRef(null), steps = useRef(null);
  const journey = useJourney({ motion, setMotion, media, loadScene, section: how, canvas, steps });
  const phase = useHook(motion, hookAt);

  useEffect(() => { loadDemo().catch(() => {}); }, [loadDemo]);
  useEffect(() => {
    if (typeof media !== 'function') return undefined;
    const query = media(REDUCE);
    const calm = () => { if (query.matches) setMotion('still'); };
    query.addEventListener?.('change', calm);
    return () => query.removeEventListener?.('change', calm);
  }, [media]);

  return (
    <div className="lp" data-motion={motion} data-ready={journey.ready ? 'yes' : 'no'}>
      <a className="skip" href="#main">Skip to the main content</a>
      <header className="lp-nav">
        <div className="lp-wrap lp-nav-in">
          <a className="logo" href="/"><img src="/icon.svg" alt="" />Nimantran</a>
          <nav aria-label="Main">{NAV.map(([href, label]) => <a key={href} href={href}>{label}</a>)}</nav>
          <a className="btn solid small lp-btn" href={START.href}>{START.label}</a>
        </div>
      </header>

      <main id="main">
        <section className="lp-hero" aria-labelledby="lp-title">
          <div className="lp-wrap lp-hero-in">
            <h1 id="lp-title" className="lp-hero-title">{HERO.title}</h1>
            <div className="lp-hero-art" data-phase={phase}>
              <div className="lp-hero-book"><HostBook phase={phase} /></div>
              <div className="lp-hero-phone"><GuestPhone /></div>
              <p className="lp-hero-caption">{HERO.caption}</p>
            </div>
            <div className="lp-hero-copy">
              <p className="lp-lede">{HERO.lede}</p>
              <Cta />
              <ul className="lp-facts">{HERO.facts.map(f => <li key={f}>{f}</li>)}</ul>
            </div>
          </div>
        </section>

        <section className="lp-why" aria-labelledby="why-title">
          <div className="lp-wrap lp-why-in">
            <h2 id="why-title">{HEADINGS.why}</h2>
            <div className="lp-why-list">
              {NEWS.map(n => <div key={n.figure}><b>{n.figure}</b><p>{n.said}</p><a href={n.href}>{n.source}</a></div>)}
            </div>
          </div>
        </section>

        <section className="lp-how" id="how" ref={how} aria-labelledby="how-title">
          <div className="lp-wrap lp-how-in">
            <div className="lp-how-steps" ref={steps}>
              <h2 id="how-title">{HEADINGS.how}</h2>
              <ol>
                {STEPS.map((s, i) => (
                  <li key={s.title} data-step={i} data-on={journey.step === i ? 'yes' : 'no'}>
                    <span className="lp-num" aria-hidden="true">{i + 1}</span>
                    <h3>{s.title}</h3>
                    <p>{s.body}</p>
                  </li>
                ))}
              </ol>
            </div>
            <div className="lp-how-map">
              <div className="lp-map-panel" aria-hidden="true">
                {motion === 'moving' && <canvas ref={canvas} className="lp-canvas" />}
                <div className="lp-map-still" />
                <p className="lp-map-count">{motion === 'moving' && journey.arrived != null ? ARRIVAL.counting(journey.arrived, TOTAL_GUESTS) : '400 example guests, 8 cities, one venue'}</p>
              </div>
            </div>
          </div>
        </section>

        <section className="lp-features" id="features" aria-labelledby="features-title">
          <div className="lp-wrap">
            <h2 id="features-title">{HEADINGS.features}</h2>
            <div className="lp-aud">
              {AUDIENCES.map(a => {
                const Screen = SCREENS[a.screen];
                return (
                  <article key={a.id} className="lp-aud-card" aria-labelledby={`${a.id}-title`}>
                    <div className="lp-aud-ui">{Screen && <Screen />}</div>
                    <h3 id={`${a.id}-title`}>{a.title}</h3>
                    <ul>{a.points.map(p => <li key={p}>{p}</li>)}</ul>
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        <section className="lp-help" id="helpline" aria-labelledby="help-title">
          <div className="lp-wrap lp-help-in">
            <div>
              <h2 id="help-title">{HELPLINE.title}</h2>
              <p className="lp-lede">{HELPLINE.body}</p>
              <ul className="lp-ticks">{HELPLINE.points.map(p => <li key={p}>{p}</li>)}</ul>
            </div>
            <div className="lp-help-phone"><HelplineChat /></div>
          </div>
        </section>

        <section className="stage lp-example" id="room" aria-labelledby="room-title"><div className="wrap">
          <h2 id="room-title">Try it: cancel a train</h2>
          <p className="lead">An example with 400 made-up guests travelling to Udaipur in December. Pick a train, cancel it, and follow everyone who was on it.</p>
          <canvas id="toran" className="lp-toran" aria-hidden="true" />
          <div className="window red">
            <div className="map"><canvas id="map" role="img" aria-label="Example map of 400 made-up guests travelling to Udaipur. Each flower is one guest." /><div className="clock"><b id="clock" /><span>Example. Each flower is one guest.</span></div>
              <ul className="key" aria-label="Map key"><li><img data-tone="orange" alt="" />Plans unchanged</li><li><img data-tone="wilt" alt="" />Train cancelled</li><li><img data-tone="lit" alt="" />New plan confirmed</li><li><img data-tone="ask" alt="" />Family to call</li></ul></div>
            <div className="panel" id="panel" />
          </div>
          <p className="note"><span>The guests, trains, times and seats here are made up, and the automatic phone calls are a preview. In your own guest book you enter the travel options and send each plan from your own WhatsApp.</span><button className="text" id="reset" type="button">Start again</button></p>
        </div></section>

        <section className="lp-trust" aria-labelledby="trust-title">
          <div className="lp-wrap">
            <h2 id="trust-title">{HEADINGS.trust}</h2>
            <ul className="lp-trust-grid">{TRUST.map(t => <li key={t.title}><h3>{t.title}</h3><p>{t.body}</p></li>)}</ul>
          </div>
        </section>

        <section className="lp-aws" id="aws" aria-labelledby="aws-title">
          <div className="lp-wrap lp-aws-in">
            <div>
              <h2 id="aws-title">{HEADINGS.aws}</h2>
              <p className="lp-lede">{HEADINGS.awsLede}</p>
            </div>
            <dl className="lp-aws-list">{AWS.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
          </div>
        </section>

        <section className="lp-faq" id="faq" aria-labelledby="faq-title">
          <div className="lp-wrap lp-faq-in">
            <h2 id="faq-title">{HEADINGS.faq}</h2>
            <div className="lp-faq-list">{FAQ.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}</div>
          </div>
        </section>

        <section className="lp-close red" id="book" aria-labelledby="close-title">
          <div className="lp-wrap lp-close-in">
            <h2 id="close-title">{HEADINGS.close}</h2>
            <p>{HEADINGS.closeLede}</p>
            <div className="lp-cta lp-center">
              <a className="btn gold lp-btn" href={START.href}>{START.label}</a>
              <a className="btn edge lp-btn" href={TRY.href}>{TRY.label}</a>
            </div>
          </div>
        </section>
      </main>

      <footer className="lp-foot"><div className="lp-wrap lp-foot-in"><span className="logo">Nimantran</span><p>An early version. Check every ticket yourself.</p><p className="lp-credits">{CREDITS}</p><a href="/privacy">Privacy</a></div></footer>
    </div>
  );
}
