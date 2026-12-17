import { $, call, values, stamp } from './common.js';
const form = $('#form'), error = $('#error'), start = form.elements.start; start.min = stamp(Date.now());
const open = r => { try { localStorage.setItem('nimantran:' + r.id, r.key); sessionStorage.setItem('nimantran:new', r.id); } catch {} location.href = `/w/${r.id}#${r.key}`; };
const busy = on => form.querySelectorAll('button').forEach(b => b.disabled = on);
form.addEventListener('submit', async e => {
  e.preventDefault(); error.textContent = ''; const d = values(form), miss = [...form.elements].find(x => x.required && !x.value.trim());
  if (miss) { error.textContent = `Fill in “${miss.closest('label').querySelector('span').textContent}”.`; miss.focus(); return; }
  busy(true); try { open(await call('/api/weddings', null, d)); } catch (x) { error.textContent = x.message; busy(false); }
});
$('#sample').addEventListener('click', async () => {
  busy(true); error.textContent = '';
  try {
    const day = n => stamp(Date.now() + n * 86400000).slice(0, 10), d1 = day(2), d2 = day(3);
    const r = await call('/api/weddings', null, { one: 'Meera', two: 'Aarav', host: 'Sharma family (sample)', hostPhone: '', venue: 'Lake Garden', city: 'Udaipur', start: d2 + 'T18:00', lang: 'hi' });
    const fly = { mode: 'flight', number: 'NV214', dep: d1 + 'T14:00', arr: d1 + 'T15:20', drop: 'Airport' }, train = { mode: 'train', number: '12963', dep: d1 + 'T19:00', arr: d2 + 'T07:40', drop: 'Station' }, road = { mode: 'road', number: '', dep: d2 + 'T08:00', arr: d2 + 'T13:30' };
    const G = (name, size, city, trip, elder) => ({ name, size, city, elder, phone: '', rsvp: trip === null ? 'none' : trip ? 'yes' : 'no', trip: trip || null });
    await call('/api/w/' + r.id, r.key, { type: 'guests.add', data: { guests: [G('Nani ji and Nana ji', 2, 'Delhi', fly, true), G('Gupta family', 5, 'Delhi', fly), G('Imran and Neha', 2, 'Delhi', fly), G('Kapoor family', 4, 'Delhi', fly, true), G('Rohan Mehta', 1, 'Delhi', fly), G('Saxena family', 6, 'Delhi', fly), G('Verma family', 4, 'Delhi', train), G('Leela Joshi', 2, 'Delhi', train, true), G('Bose family', 4, 'Jaipur', road), G('Das family', 3, 'Indore', road), G('Anita Rao', 2, 'Mumbai', null), G('Joseph Thomas', 1, 'Kochi', null), G('Pooja Nair', 2, 'Kochi', false)] } });
    open(r);
  } catch (x) { error.textContent = x.message; busy(false); }
});
