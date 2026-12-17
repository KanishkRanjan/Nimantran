// Trains on the published fog list for winter 2026-27. How it was made, and what was left out: docs/fog-data.md.
//
// null never means "your train is running". It means the train is not on this list, and the list is not complete.
// Callers must say: "Not on the list we checked on <CHECKED>", and point to NTES or 139.
// If trainNumber(text) is '', ask for the number again instead.
export const CHECKED = '2026-12-17';

export const SOURCES = {
  BT: 'https://www.businesstoday.in/india/story/indian-railways-cancels-20-trains-reduces-26-services-for-winter-fog-2026-27-570257-2026-11-30',
  BTF: 'https://www.businesstoday.in/latest/trends/photo/fog-season-train-cancellations-which-trains-wont-run-till-february-28-and-on-which-days-572007-2026-12-09',
  OI: 'https://www.oneindia.com/india/indian-railways-cancels-20-trains-till-february-2027-check-full-list-and-reason-8272703.html',
  PP: 'https://patnapress.com/indian-railways-winter-fog-train-cancellations-december-2026/',
  ND: 'https://newsd.in/indian-railways-cancels-20-pairs-of-trains-due-to-winter-fog-26-to-run-less-frequently/',
  FB: 'https://firstbihar.com/bihar/patna-news/bihar-train-news-fog-20-pairs-trains-cancelled-118923',
  ETVB: 'https://www.etvbharat.com/hi/state/several-trains-cancelled-from-december-1-to-february-28-due-to-fog-indian-railways-releases-list-brs26112802749',
  ETVN: 'https://www.etvbharat.com/hi/state/fog-disrupts-train-operations-ner-cancels-trains-indian-railways-ups26120302752',
  ETVH: 'https://www.etvbharat.com/hi/state/due-to-fog-railways-has-altered-schedules-of-20-trains-several-have-been-cancelled-hrs26120200455',
  AUL: 'https://www.amarujala.com/lucknow/indian-railway-several-trains-to-remain-cancelled-from-december-15-to-march-15-due-to-fog-2026-12-02',
  AUM: 'https://www.amarujala.com/uttar-pradesh/moradabad/numbers-of-four-trains-changed-all-four-will-remain-cancelled-due-to-fog-moradabad-news-c-15-1-mbd1027-1041053-2026-11-20',
  AUP: 'https://www.amarujala.com/haryana/panchkula/fog-to-affect-24-pairs-of-trains-from-december-to-february-many-will-be-cancelled-while-some-will-run-only-up-to-ambala-panchkula-news-c-290-1-pkl1067-24964-2026-11-19',
  AV: 'https://www.amritvichar.com/uttar-pradesh/bareilly/bareilly-fog-slows-down-speed-of-16-trains-will-remain/article-596346',
  AVN: 'https://www.amritvichar.com/uttar-pradesh/kanpur/fog-changed-train-numbers-four-expresses-will-be-canceled-from/article-599630',
  DT: 'https://www.dainiktribuneonline.com/news/nation/winter-train-schedule-was-your-train-cancelled-the-railways-have-changed-the-schedule-due-to-fog/',
  PKB: 'https://www.prabhatkhabar.com/state/bihar/siwan/bihar-trains-cancelled-due-to-fog-december-2026-february-2027',
  PKU: 'https://www.prabhatkhabar.com/state/uttar-pradesh/up-train-cancelled-list-fog-december-2026-february-2027',
  ID: 'https://www.theindiadaily.com/utility/indian-railways-cancels-17-trains-from-december-2026-check-complete-list-news-137477',
  UK: 'https://udaipurkiran.com/northern-railway-cancels-25-delhi-division-trains-from-december-1-due-to-fog/',
  NT: 'https://newstrack.com/uttar-pradesh/hardoi/hardoi-news-train-cancellations-fog-december-2026-march-2027-642421',
};

// number, name, first and last cancelled date, weekdays (0 is Sunday, '' is every day it runs), nights, sources, cut.
// Dates and weekdays are for the day the train leaves its FIRST station.
// nights: how many midnights the train passes before its last stop, so how much later someone can board.
// cut: the part of the route that is cancelled. The rest still runs.
const ROWS = [
  ['14111', 'Muzaffarpur–Prayagraj Express', '2026-12-02', '2027-02-24', '', 1, 'BT OI ETVB'],
  ['14112', 'Prayagraj–Muzaffarpur Express', '2026-12-02', '2027-02-24', '', 0, 'BT OI ETVB'],
  ['22197', 'Kolkata–Jhansi Express', '2026-12-06', '2027-02-28', '', 1, 'BT OI PP'],
  ['22198', 'Jhansi–Kolkata Express', '2026-12-04', '2027-02-26', '', 1, 'BT OI PP'],
  ['22857', 'Santragachi–Anand Vihar Express', '2026-12-07', '2027-02-22', '', 1, 'BT OI PP'],
  ['22858', 'Anand Vihar–Santragachi Express', '2026-12-08', '2027-02-23', '', 1, 'BT OI PP'],
  ['14003', 'Malda Town–New Delhi Express', '2026-12-05', '2027-03-02', '', 1, 'BT OI PP'],
  ['14004', 'New Delhi–Malda Town Express', '2026-12-03', '2027-02-28', '', 1, 'BT OI PP'],
  ['14523', 'Barauni–Ambala Harihar Express', '2026-12-03', '2027-03-01', '', 1, 'BT DT ETVN'],
  ['14524', 'Ambala–Barauni Harihar Express', '2026-12-01', '2027-02-27', '', 2, 'BT DT ETVN'],
  ['14617', 'Purnia Court–Amritsar Jansewa Express', '2026-12-03', '2027-03-02', '', 1, 'BT DT ETVN'],
  ['14618', 'Amritsar–Purnia Court Jansewa Express', '2026-12-01', '2027-02-28', '', 1, 'BT DT ETVN'],
  ['15903', 'Dibrugarh–Chandigarh Express', '2026-12-04', '2027-02-26', '', 2, 'BT DT ETVN'],
  ['15904', 'Chandigarh–Dibrugarh Express', '2026-12-06', '2027-02-28', '', 3, 'BT DT ETVN'],
  ['15619', 'Gaya–Kamakhya Express', '2026-12-08', '2027-02-23', '', 1, 'BT OI PP'],
  ['15620', 'Kamakhya–Gaya Express', '2026-12-07', '2027-02-22', '', 1, 'BT OI PP'],
  ['15621', 'Kamakhya–Anand Vihar Express', '2026-12-03', '2027-02-25', '', 1, 'BT ETVN AUL'],
  ['15622', 'Anand Vihar–Kamakhya Express', '2026-12-04', '2027-02-26', '', 2, 'BT ETVN AUL'],
  ['13035', 'Howrah–Dehradun Upasana Express', '2026-12-01', '2027-02-26', '', 1, 'BT OI PP'],
  ['13036', 'Dehradun–Howrah Upasana Express', '2026-12-02', '2027-02-27', '', 2, 'BT OI PP'],
  ['11123', 'Gwalior–Barauni Express', '2026-12-03', '2027-02-25', '14', 1, 'BT PP ETVN'],
  ['11124', 'Barauni–Gwalior Express', '2026-12-04', '2027-02-26', '25', 1, 'BT PP ETVN'],
  ['22405', 'Bhagalpur–Anand Vihar Garib Rath', '2026-12-03', '2027-02-25', '4', 1, 'BT PP'],
  ['22406', 'Anand Vihar–Bhagalpur Garib Rath', '2026-12-02', '2027-02-24', '3', 1, 'BT PP'],
  ['15033', 'Patliputra–Lucknow Express', '2026-12-15', '2027-02-10', '123', 1, 'BT ETVN AUL'],
  ['15034', 'Lucknow–Patliputra Express', '2026-12-15', '2027-02-10', '123', 0, 'BT ETVN AUL'],
  ['15079', 'Patliputra–Gorakhpur Express', '2026-12-16', '2027-02-14', '0135', 0, 'BT PP ETVN'],
  ['15080', 'Gorakhpur–Patliputra Express', '2026-12-16', '2027-02-14', '0135', 0, 'BT PP ETVN'],
  ['15073', 'Singrauli–Tanakpur Triveni Express', '2026-12-17', '2027-02-11', '4', 1, 'BT PP ETVN'],
  ['15074', 'Tanakpur–Singrauli Triveni Express', '2026-12-16', '2027-02-10', '3', 1, 'BT PP ETVN'],
  ['15075', 'Shaktinagar–Tanakpur Triveni Express', '2026-12-16', '2027-02-14', '03', 1, 'BT PP ETVN'],
  ['15076', 'Tanakpur–Shaktinagar Triveni Express', '2026-12-15', '2027-02-13', '26', 1, 'BT PP ETVN'],
  ['12505', 'Kamakhya–Anand Vihar North East Express', '2026-12-02', '2027-02-28', '03', 1, 'BT PP'],
  ['12506', 'Anand Vihar–Kamakhya North East Express', '2026-12-04', '2027-03-02', '25', 1, 'BT PP'],
  ['15483', 'Alipurduar–Delhi Sikkim Mahananda Express', '2026-12-02', '2027-02-27', '36', 1, 'BT PP'],
  ['15484', 'Delhi–Alipurduar Sikkim Mahananda Express', '2026-12-04', '2027-02-26', '15', 1, 'BT PP'],
  ['15725', 'New Jalpaiguri–Anand Vihar Express', '2026-12-01', '2027-02-23', '2', 1, 'BT PP ETVN'],
  ['15726', 'Anand Vihar–New Jalpaiguri Express', '2026-12-02', '2027-02-24', '3', 1, 'BT PP ETVN'],
  ['15909', 'Dibrugarh–Lalgarh Avadh Assam Express', '2026-12-05', '2027-02-27', '6', 3, 'BT PP ETVN'],
  ['15910', 'Lalgarh–Dibrugarh Avadh Assam Express', '2026-12-08', '2027-03-02', '2', 3, 'BT PP ETVN'],
  ['12987', 'Sealdah–Ajmer Express', '2026-12-02', '2027-02-28', '035', 2, 'BT PP'],
  ['12988', 'Ajmer–Sealdah Express', '2026-12-01', '2027-02-27', '246', 1, 'BT PP'],
  ['13019', 'Howrah–Kathgodam Bagh Express', '2026-12-06', '2027-02-28', '0', 2, 'BT PP ETVN'],
  ['13020', 'Kathgodam–Howrah Bagh Express', '2026-12-08', '2027-03-02', '2', 2, 'BT PP ETVN'],
  ['12357', 'Kolkata–Amritsar Express', '2026-12-05', '2027-02-27', '6', 1, 'BT PP'],
  ['12358', 'Amritsar–Kolkata Express', '2026-12-07', '2027-03-01', '1', 1, 'BT PP'],
  ['12583', 'Lucknow–Anand Vihar Double Decker', '2026-12-15', '2027-02-14', '', 0, 'ETVN AUL PKB'],
  ['12584', 'Anand Vihar–Lucknow Double Decker', '2026-12-15', '2027-02-14', '', 0, 'ETVN AUL PKB'],
  ['12595', 'Gorakhpur–Anand Vihar Express', '2026-12-15', '2027-02-14', '', 1, 'ETVN AUL PKB'],
  ['12596', 'Anand Vihar–Gorakhpur Express', '2026-12-16', '2027-02-15', '', 1, 'ETVN AUL PKB'],
  ['15057', 'Gorakhpur–Anand Vihar Express', '2026-12-17', '2027-02-11', '', 1, 'ETVN AUL PKB'],
  ['15058', 'Anand Vihar–Gorakhpur Express', '2026-12-16', '2027-02-10', '', 1, 'ETVN AUL PKB'],
  ['15059', 'Lalkuan–Anand Vihar Express', '2026-12-15', '2027-02-14', '', 0, 'ETVN PKB'],
  ['15060', 'Anand Vihar–Lalkuan Express', '2026-12-15', '2027-02-14', '', 0, 'ETVN PKB'],
  ['12571', 'Gorakhpur–Anand Vihar Express', '2026-12-16', '2027-02-14', '03', 1, 'ETVN AUL'],
  ['12572', 'Anand Vihar–Gorakhpur Express', '2026-12-17', '2027-02-15', '14', 1, 'ETVN AUL'],
  ['15025', 'Mau–Anand Vihar Express', '2026-12-15', '2027-02-09', '2', 1, 'ETVN AUL'],
  ['15026', 'Anand Vihar–Mau Express', '2026-12-18', '2027-02-12', '5', 1, 'ETVN AUL'],
  ['15035', 'Delhi–Kathgodam Express', '2026-12-15', '2027-02-13', '246', 0, 'ETVN AUL'],
  ['15036', 'Kathgodam–Delhi Express', '2026-12-15', '2027-02-13', '246', 0, 'ETVN AUL'],
  ['15053', 'Chhapra–Lucknow Express', '2026-12-16', '2027-02-15', '0134', 1, 'ETVN AUL'],
  ['15054', 'Lucknow–Chhapra Express', '2026-12-15', '2027-02-14', '0236', 1, 'ETVN AUL'],
  ['15119', 'Banaras–Dehradun Express', '2026-12-17', '2027-02-13', '146', 1, 'ETVN NT'],
  ['11109', 'Jhansi–Lucknow Intercity', '2026-12-05', '2027-02-28', '06', 0, 'ETVN PKU'],
  ['11110', 'Lucknow–Jhansi Intercity', '2026-12-05', '2027-02-28', '06', 0, 'ETVN PKU'],
  ['12179', 'Lucknow–Agra Fort Intercity', '2026-12-05', '2027-02-28', '06', 0, 'ETVN PKU'],
  ['12180', 'Agra Fort–Lucknow Intercity', '2026-12-05', '2027-02-28', '06', 0, 'ETVN PKU'],
  ['14213', 'Varanasi–Nepalganj Road Express', '2026-12-01', '2027-02-28', '', 0, 'ETVN PKU'],
  ['12207', 'Kathgodam–Jammu Tawi Express', '2026-12-08', '2027-03-02', '', 1, 'ETVN DT AV'],
  ['12208', 'Jammu Tawi–Kathgodam Express', '2026-12-06', '2027-02-28', '', 1, 'ETVN DT AV'],
  ['14695', 'Kathgodam–Jammu Tawi Express (was 12207)', '2027-01-12', '2027-03-02', '', 1, 'AUM AVN'],
  ['14696', 'Jammu Tawi–Kathgodam Express (was 12208)', '2027-01-10', '2027-02-28', '', 1, 'AUM AVN'],
  ['12209', 'Kanpur Central–Kathgodam Express', '2026-12-08', '2027-03-02', '', 0, 'ETVN AV'],
  ['12210', 'Kathgodam–Kanpur Central Express', '2026-12-07', '2027-03-01', '', 1, 'ETVN AV'],
  ['14697', 'Kanpur Central–Kathgodam Express (was 12209)', '2027-01-12', '2027-03-02', '', 0, 'AUM AVN'],
  ['14698', 'Kathgodam–Kanpur Central Express (was 12210)', '2027-01-11', '2027-03-01', '', 1, 'AUM AVN'],
  ['14615', 'Lalkuan–Amritsar Express', '2026-12-05', '2027-02-27', '', 1, 'DT ETVN AV'],
  ['14616', 'Amritsar–Lalkuan Express', '2026-12-05', '2027-02-27', '', 0, 'DT ETVN AV'],
  ['14541', 'Chandigarh–Amritsar Intercity', '2026-12-01', '2027-02-28', '', 0, 'DT AUP BTF'],
  ['14542', 'Amritsar–Chandigarh Intercity', '2026-12-02', '2027-03-01', '', 0, 'DT AUP BTF'],
  ['14629', 'Chandigarh–Firozpur Express', '2026-12-02', '2027-03-01', '', 0, 'DT AUP'],
  ['14630', 'Firozpur–Chandigarh Express', '2026-12-01', '2027-02-28', '', 0, 'DT AUP'],
  ['14503', 'Kalka–Katra Express', '2026-12-01', '2027-02-26', '', 1, 'DT AUP ID'],
  ['14504', 'Katra–Kalka Express', '2026-12-02', '2027-02-27', '', 1, 'DT AUP ID'],
  ['14505', 'Amritsar–Nangal Dam Express', '2026-12-01', '2027-02-28', '', 0, 'DT AUP'],
  ['14506', 'Nangal Dam–Amritsar Express', '2026-12-01', '2027-02-28', '', 0, 'DT AUP'],
  ['14605', 'Rishikesh–Jammu Tawi Express', '2026-12-07', '2027-03-01', '', 1, 'DT AUP ID'],
  ['14606', 'Jammu Tawi–Rishikesh Express', '2026-12-06', '2027-02-28', '', 1, 'DT AUP ID'],
  ['54057', 'Delhi–Shamli Passenger', '2026-12-01', '2027-02-28', '', 1, 'BTF UK'],
  ['54058', 'Shamli–Delhi Passenger', '2026-12-01', '2027-02-28', '', 0, 'BTF UK'],
  ['54031', 'Delhi–Jind Passenger', '2026-12-01', '2027-02-28', '', 0, 'BTF UK'],
  ['54034', 'Jind–Delhi Passenger', '2026-12-01', '2027-02-28', '', 0, 'BTF UK'],
  ['64428', 'New Delhi–Ghaziabad local', '2026-12-01', '2027-02-28', '', 0, 'BTF UK'],
  ['64431', 'New Delhi–Ghaziabad local', '2026-12-01', '2027-02-28', '', 0, 'BTF UK'],
  ['64450', 'New Delhi–Ghaziabad local', '2026-12-01', '2027-02-28', '', 0, 'BTF UK'],
  ['64073', 'Kosi Kalan–New Delhi local', '2026-12-01', '2027-02-28', '', 0, 'BTF UK'],
  ['64074', 'Delhi–Kosi Kalan local', '2026-12-01', '2027-02-28', '', 0, 'BTF UK'],
  ['64095', 'New Delhi–Shakur Basti local', '2026-12-01', '2027-02-28', '', 0, 'BTF UK'],
  ['74033', 'Delhi Sarai Rohilla–Farrukhnagar local', '2026-12-01', '2027-02-28', '', 0, 'BTF UK'],
  ['74036', 'Farrukhnagar–Delhi Sarai Rohilla local', '2026-12-01', '2027-02-28', '', 0, 'BTF UK'],
  ['12177', 'Howrah–Mathura Chambal Express', '2026-12-04', '2027-02-26', '', 1, 'PP ND FB', 'Agra Cantt to Mathura'],
  ['12178', 'Mathura–Howrah Chambal Express', '2026-12-07', '2027-02-22', '', 1, 'PP ND FB', 'Mathura to Agra Cantt'],
  ['14681', 'New Delhi–Jalandhar City Express', '2026-12-01', '2027-02-28', '', 0, 'DT AUP ETVH', 'Ambala Cantt to Jalandhar City'],
  ['14682', 'Jalandhar City–New Delhi Express', '2026-12-02', '2027-03-01', '', 0, 'DT AUP ETVH', 'Jalandhar City to Ambala Cantt'],
  ['64481', 'Panipat–Ambala Cantt local', '2026-12-01', '2027-02-28', '', 0, 'BTF UK', 'Kurukshetra to Ambala Cantt'],
];

export const TRAINS = ROWS.map(([number, name, from, to, days, nights, keys, cut = null]) => {
  const sources = keys.split(' ').map(k => SOURCES[k]);
  return { number, name, from, to, days: days ? [...days].map(Number) : null, nights, cut, kind: cut ? 'shortened' : 'cancelled', source: sources[0], sources, checked: CHECKED };
});

const byNumber = new Map(TRAINS.map(t => [t.number, t])), DAY = 86400000;

// "14 003", "14003 " and "१४००३" are all 14003. Returns '' if there is no single five-digit number.
export function trainNumber(text) {
  const s = String(text ?? '').replace(/[०-९]/g, d => d.charCodeAt(0) - 0x966), five = /(?<!\d)\d{5}(?!\d)/g;
  const found = s.match(five) || s.replace(/[\s-]+/g, '').match(five) || [];
  return found.length === 1 ? found[0] : '';
}

// 'cancelled' or 'shortened': true whichever station they board at.
// 'possible': depends on the day the train left its first station, which we don't know. `kind` says which of the two it would be,
// and `starts` lists the first-station dates that are hit.
export function fogCheck(trip) {
  if (trip?.mode !== 'train') return null;
  const t = byNumber.get(trainNumber(trip.number)), day = /^(\d{4}-\d\d-\d\d)T\d\d:\d\d$/.exec(trip.dep)?.[1];
  // dep is already Indian time, so only its date is used. Doing the sums in UTC keeps the phone's own time zone out of it.
  const board = Date.parse(day + 'T00:00Z'); if (!t || Number.isNaN(board)) return null;
  const maybe = Array.from({ length: t.nights + 1 }, (_, n) => new Date(board - n * DAY));
  const starts = maybe.filter(d => { const s = d.toISOString().slice(0, 10); return s >= t.from && s <= t.to && (!t.days || t.days.includes(d.getUTCDay())); }).map(d => d.toISOString().slice(0, 10));
  if (!starts.length) return null;
  const { number, name, from, to, days, kind, cut, source, sources } = t;
  return { status: starts.length === maybe.length ? kind : 'possible', kind, number, name, from, to, days, cut, starts, source, sources };
}
