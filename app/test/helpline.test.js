import { test, expect } from 'vitest';
import { helpline } from '../../web/helpline.js';

const PHONE = '15550001234', WHATSAPP = { number: '15550009999', code: 'abcd2345', text: 'Namaste! My invitation code is abcd2345' };
const settle = () => new Promise(r => setTimeout(r, 0));

async function asked(reply) {
  const widget = helpline({ greet: async () => ({ greeting: 'Hello', whatsapp: WHATSAPP }), ask: async () => reply, hostPhone: PHONE });
  document.body.append(widget.el); await widget.update('en');
  const form = widget.el.querySelector('form'); form.elements.q.value = 'Which room is my cousin in?';
  form.requestSubmit(); await settle(); await settle();
  return widget.el;
}

test('a handover keeps its Ring the family button when WhatsApp is on', async () => {
  const el = await asked({ text: 'I have asked the family.', handover: true });
  const ring = el.querySelector('.reply a[href^="tel:"]');
  expect(ring?.getAttribute('href')).toBe('tel:+' + PHONE);
  expect(ring?.textContent).toBe('Ring the family');
  const wa = [...el.querySelectorAll('a')].filter(a => a.href.startsWith('https://wa.me/'));
  expect(wa).toHaveLength(1);
  expect(wa[0].closest('.reply')).toBeNull();
});

test('an emergency keeps both the 112 and the ring buttons', async () => {
  const el = await asked({ text: 'Ring 112 now.', handover: true, emergency: true });
  expect([...el.querySelectorAll('.reply a')].map(a => a.getAttribute('href'))).toEqual(['tel:112', 'tel:+' + PHONE]);
});
