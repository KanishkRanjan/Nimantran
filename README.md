# Nimantran

A wedding guest book that knows how everyone is travelling. When a flight or train is cancelled, it finds who is stuck, plans another way there, and tracks who has confirmed.

## How it works

1. The family creates a guest book and gets a private link.
2. Each household gets its own invitation link on WhatsApp, in Hindi or English, and says how it's travelling.
3. When something is cancelled, the family adds other routes and seat numbers. Fixed rules make a plan and the family approves it.
4. Guests confirm or ask for help, and tap "We've reached" when they arrive.

## Code

- `web/plan.js`: the travel rules (who gets which seat, who shares a car)
- `src/wedding.js`: the guest book and everything that can change it
- `src/worker.js`: the API, running on Cloudflare Workers with one Durable Object per wedding
- `web/`: the site. `engine.js` runs the made-up wedding on the front page.

## Run it

The backend runs fully on your computer, storage included. You need Node 22 or newer, and no Cloudflare account until you deploy.

    npm install
    npm test
    npm run dev      # http://localhost:4321
    npm run deploy   # Cloudflare

## Not built yet

- AWS services. Winter Hacks requires them, so this version can't be submitted as it is.
- Automatic phone calls. The front page shows them as a preview.
- Live ticket availability. The family enters seats by hand.

Built with help from Claude Code. Fonts: Rozha One and Anek (SIL Open Font License).

## Checking the backend

- `npm test` checks the rules. `npm run smoke` runs the whole journey on your local server, then erases its test book. Add `-- https://your-site` to check a live one.
- `GET /api/health` writes and reads back a value, so it fails if storage does.
- Logs are in the Cloudflare dashboard under Workers, `nimantran`, Logs.
- No secrets or environment variables are needed.
