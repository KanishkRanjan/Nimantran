import { $, call, values, stamp } from './common.js';
const form = $('#form'), error = $('#error'), start = form.elements.start; start.min = stamp(Date.now());
const open = r => { try { localStorage.setItem('nimantran:' + r.id, r.key); sessionStorage.setItem('nimantran:new', r.id); } catch {} location.href = `/e/${r.id}#${r.key}`; };
const shape = ({ host, hostPhone, start, ...d }) => ({ ...d, hosts: [{ name: host, phone: hostPhone, role: 'lead' }], sessions: [{ type: 'main', start }] });
const busy = on => form.querySelectorAll('button').forEach(b => b.disabled = on);
form.addEventListener('submit', async e => {
  e.preventDefault(); error.textContent = ''; const d = values(form), miss = [...form.elements].find(x => x.required && !x.value.trim());
  if (miss) { error.textContent = `Fill in “${miss.closest('label').querySelector('span').textContent}”.`; miss.focus(); return; }
  busy(true); try { open(await call('/api/events', null, shape(d))); } catch (x) { error.textContent = x.message; busy(false); }
});
$('#sample').addEventListener('click', async () => {
  busy(true); error.textContent = '';
  try {
    const day = n => stamp(Date.now() + n * 86400000).slice(0, 10), d1 = day(2), d2 = day(3);
    const r = await call('/api/events', null, { title: 'Meera and Aarav', hosts: [{ name: 'Sharma family (sample)', role: 'lead' }], venue: 'Lake Garden', city: 'Amritsar', sessions: [{ type: 'evening', start: d2 + 'T18:00' }, { type: 'main', start: day(4) + 'T11:00', place: 'Temple lawn' }], lang: 'hi' });
    // A real train on the fog list, so the sample shows the warning. Its times, and the flight, are made up.
    const train = { mode: 'train', number: '14541', dep: d1 + 'T17:00', arr: d1 + 'T21:30', drop: 'Station' }, fly = { mode: 'flight', number: 'NV214', dep: d2 + 'T09:00', arr: d2 + 'T10:15', drop: 'Airport' }, road = { mode: 'road', number: '', dep: d2 + 'T08:00', arr: d2 + 'T13:30' };
    const G = (name, size, city, trip, elder) => ({ name, size, city, elder, phone: '', rsvp: trip === null ? 'none' : trip ? 'yes' : 'no', trip: trip || null });
    await call('/api/e/' + r.id, r.key, { type: 'guests.add', data: { guests: [G('Nani ji and Nana ji', 2, 'Chandigarh', train, true), G('Gupta family', 5, 'Chandigarh', train), G('Imran and Neha', 2, 'Chandigarh', train), G('Kapoor family', 4, 'Chandigarh', train, true), G('Rohan Mehta', 1, 'Chandigarh', train), G('Saxena family', 6, 'Chandigarh', train), G('Verma family', 4, 'Delhi', fly), G('Leela Joshi', 2, 'Delhi', fly, true), G('Bose family', 4, 'Jalandhar', road), G('Das family', 3, 'Ludhiana', road), G('Anita Rao', 2, 'Mumbai', null), G('Joseph Thomas', 1, 'Kochi', null), G('Pooja Nair', 2, 'Kochi', false)] } });
    open(r);
  } catch (x) { error.textContent = x.message; busy(false); }
});
