import test from 'node:test';
import assert from 'node:assert/strict';
import { fromRss, fromGdelt, latest, isOfficial, outletOf, RSS } from '../../src/news/feeds.js';
import { io } from '../../src/news/io.js';
import { web } from './fakes.js';

const rss = `<rss><channel><item><title><![CDATA[Fog delays 40 trains in Delhi &amp; NCR]]></title><link>https://www.example-news.in/fog-1</link><pubDate>Sun, 20 Dec 2026 01:30:00 +0530</pubDate><description><p>Dense fog</p></description></item>
<item><title>Cricket team wins series</title><link>https://www.example-news.in/cricket</link><pubDate>Sun, 20 Dec 2026 02:00:00 +0530</pubDate></item>
<item><title>No link here</title><pubDate>Sun, 20 Dec 2026 02:00:00 +0530</pubDate></item></channel></rss>`;
const gdelt = { articles: [{ url: 'https://other.example.com/strike', title: 'Airport staff strike in Mumbai', seendate: '20261219T203000Z' }, { url: 'https://www.example-news.in/fog-1', title: 'Fog delays 40 trains in Delhi', seendate: '20261219T201500Z' }] };

test('an RSS feed gives headline, link, outlet and the Indian date', () => {
  const [first] = fromRss(rss);
  assert.deepEqual(first, { headline: 'Fog delays 40 trains in Delhi & NCR', url: 'https://www.example-news.in/fog-1', outlet: 'example-news.in', published: '2026-12-20', snippet: 'Dense fog' });
  assert.equal(fromRss(rss).length, 2);
});
test('GDELT articles keep their day', () => assert.deepEqual(fromGdelt(gdelt).map(a => [a.outlet, a.published]), [['other.example.com', '2026-12-19'], ['example-news.in', '2026-12-19']]));
test('a pull keeps travel news once, from every feed, and survives a broken feed', async t => {
  const err = console.error; const logged = []; console.error = (...a) => logged.push(a.join(' ')); t.after(() => { console.error = err; });
  const w = web({ 'https://api.gdeltproject.org/': gdelt, [RSS[0]]: rss, [RSS[1]]: new Error('down') }); io.fetch = w.fetch;
  const got = await latest();
  assert.deepEqual(got.map(a => a.headline), ['Airport staff strike in Mumbai', 'Fog delays 40 trains in Delhi']);
  assert.equal(w.asked.length, 1 + RSS.length); assert.match(w.asked[0], /mode=artlist&format=json/);
  assert.ok(logged.every(l => l.startsWith('news.feed.failed')));
});
test('government sites and the carriers themselves are official, newspapers are not', () => {
  for (const o of ['pib.gov.in', 'mausam.imd.gov.in', 'newsonair.gov.in', 'goindigo.in', 'cr.indianrailways.gov.in']) assert.ok(isOfficial(o), o);
  for (const o of ['thehindu.com', 'gov.in.example.com', 'notgov.in']) assert.ok(!isOfficial(o), o);
  assert.equal(outletOf('https://www.thehindu.com/x'), 'thehindu.com');
});
