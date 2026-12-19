# Templates (core lane)

A template is everything that changes between kinds of event: the words, the names of the session types, the names of the host roles, and the default helpline facts. Code never says "wedding"; it asks the event's template.

- `wedding.js`: the first and default template.
- `fest.js`: a college fest. The team lead chose it over a tech meetup for the demo; a `meetup.js` with the same shape would be picked up by adding one line to `index.js`.
- `index.js`: the registry. It is the one file besides `wedding.js` allowed to name `./wedding.js`, because it has to import it.

## Shape

```js
{
  name: 'fest',
  label: { en, hi },
  words: { en: { event, hosts, venue, blessing, invite, from, thanks, ring, reachedSub, reachedDone, found, helpT, howSub, countdownDone, noteAbout, foundRoute, helpLine, savedLine }, hi: { ...same keys } },
  sessions: { arrival, daytime, evening, main, closing },
  roles: { lead, coordinator, helper },
  facts: [{ topic, en, hi }]
}
```

Each entry of `sessions` and `roles` is `{ en, hi }`. Session types and roles are fixed for every event (`SESSION_TYPES`, `ROLES` in `src/event.js`), so an event switches template without touching its sessions. Words may hold `{title}`, `{host}` or `{route}`; `fill(line, values)` puts them in.

Every template has every word key in both languages, every session type and role, and at least three facts; `aws/test/core/templates.test.js` checks that.

## Functions

- `render(event, lang)` returns `{ name, label, words, sessions, roles, schedule, facts, choices }`. `schedule` is the event's sessions, each with a `label`: the host's own name for it, or the template's.
- `template(name)`, `TEMPLATES`, `TEMPLATE_NAMES`, `DEFAULT_TEMPLATE`, `fill`.

## For other lanes

- The helpline (R07, voice) seeds `KB#` facts from `render(event, lang).facts` and adds the event's own.
- UI reads `template.en` / `template.hi` from the host and guest views. Don't hard-code event words in `web/`.
