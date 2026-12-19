# Product: the Nimantran landing page

The brief for `app/src/landing/`. Read it before changing the page. The format (Register, Users, Product Purpose, Brand Personality, Anti-references, Design Principles, Accessibility) and the creative laws below are adapted from the open-source [latent-spaces/brag](https://github.com/latent-spaces/brag) skill, used as reference only. Nothing from brag is installed or run.

## Register

Product, with a wedding's warmth. It is a working tool for a family under pressure, dressed like an invitation card: ivory ground, lal `#7a0f1c`, haldi and genda, Rozha One for headlines and Anek Latin for everything else.

## Users

1. **The family member hosting the wedding.** 30 to 55 years old. Opens the link on a phone, from WhatsApp, often between other calls. Reads Hindi or English. Not technical. Has 400 guests coming from eight cities in fog season and has already made too many phone calls.
2. **Wedding planners and event companies.** Run several events at once. They want one control room and want to know what the system will and won't do on their behalf.
3. **Conference and college-fest organisers.** Same problem, different words. They need one line that says a template changes the wording, schedule and roles.
4. **The hackathon judges** (WeMakeDevs Winter Hacks). They see the video, the repo and the writeup. They look for the idea and its impact, real AWS work, design and usability, and execution.

## Product Purpose

Nimantran gets every guest to the right gate. Within five seconds a visitor must understand four things:

1. It **calls every guest**, in Hindi or English, and says it is an AI calling for the hosts.
2. It **watches every journey**: trains, flights and roads, with fog, storms, waitlists and news.
3. When a **train is cancelled**, it finds every household that was on it and **plans another way** for each.
4. **The family approves** every change. Nothing is booked or paid for anyone.

Success: the host taps "Start your guest book" or "Try the example" and cancels a train in the demo. A judge can screenshot any section and use it in the video.

## Brand Personality

**Calm, warm, exact.**

- Calm: the page is the person who stays steady when the 6 am train is cancelled. No alarm, no hype.
- Warm: it speaks like family. Nani ji, the Gupta family, gate 2. Hindi where a family would use it.
- Exact: every number is real and sourced, or labelled as an example. Train numbers, seat counts, times.

## Anti-references

- Generic SaaS landing pages: a hero with a gradient blob, three icon cards and a testimonial grid.
- Words like streamline, seamless, effortless, supercharge, unlock, elevate, revolutionise, AI-powered, next-gen.
- Abstract "AI" art: glowing brains, neural meshes, purple gradients.
- Stock wedding photography and clip-art mandaps. We show the product, not a stock couple.
- Travel-app chrome (big search bars, booking widgets). Nimantran never books.
- Fake proof: invented testimonials, logos, user counts or uptime numbers.

## Design Principles

1. **The hook decides the first two seconds.** The hero opens on the problem and the answer at once: one household in the control room flips from Cancelled to New plan confirmed. One orchestrated entrance, nothing else moving.
2. **Show the thing.** Real product screens in device frames, large enough to read. Copy explains only what the screen can't.
3. **Every frame is postable.** At any scroll position the viewport holds one complete idea with a readable headline and a whole product frame, never half a card.
4. **Specific over generic.** Use the PRD's own words: guest book, control room, Safar Kundli, News watch, Mehmaan Mode, helpline. Use example numbers that add up (400 coming = 212 reached + 171 on the way + 17 need help).
5. **Honest numbers.** Real figures carry a source link. Everything else is marked Example, Simulated feed or Reported.
6. **Phone first.** The host reads this at 390 px wide. The hero frame, the map and the demo must work with one thumb.
7. **Readable pacing.** Short headlines, one idea per section, generous space, no carousel, no autoplaying sound.

## Accessibility & Inclusion

- WCAG 2.1 AA contrast on ivory and on lal.
- `prefers-reduced-motion`: no entrance animation, no 3D scene; the hero shows the end state (New plan confirmed) and the map shows a still.
- The 3D scene is decorative (`aria-hidden`); the same facts are in text.
- Keyboard: skip link, visible focus, FAQ as native `details`.
- Hindi text carries `lang="hi"`. Touch targets are at least 44 px.
- Sticky nav is solid so text never shows through it.
