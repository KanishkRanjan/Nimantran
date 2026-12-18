# Nimantran

A train is cancelled, a flight is grounded. We still get the whole group there.

Nimantran is a guest book that knows how everyone is travelling. It warns the organiser when a journey is at risk. Today that means trains on the winter fog cancellation list; Safar Kundli, in progress, adds heavy rain, cyclones, snow, airline cancellations and waitlists. When something is cancelled, it finds who is stuck, plans another way there, and tracks who has confirmed. The example is a winter wedding.

Working on this repo, person or agent: start at [AGENTS.md](AGENTS.md). The spec is [docs/PRD.md](docs/PRD.md), the work is in [tasks/](tasks/), and `npm run check` runs every test.

## How it works

1. The family creates a guest book and gets a private link.
2. Each household gets its own invitation link on WhatsApp, in Hindi or English, and says how it's travelling.
3. When something is cancelled, the family adds other routes and seat numbers. Fixed rules make a plan and the family approves it.
4. Guests confirm or ask for help, and tap "We've reached" when they arrive.

## Code

- `web/plan.js`: the travel rules (who gets which seat, who shares a car)
- `web/fog.js`: the fog cancellation list and check, the first of Safar Kundli's hazard sources. See `docs/fog-data.md` for sources and limits.
- `src/wedding.js`: the guest book and everything that can change it
- `src/worker.js`: the API, running on Cloudflare Workers with one Durable Object per wedding
- `web/`: the site. `engine.js` runs the made-up wedding on the front page.

## Run it

The backend runs fully on your computer, storage included. You need Node 22 or newer, and no Cloudflare account until you deploy.

    npm install
    npm test
    npm run dev      # http://localhost:4321
    npm run deploy   # Cloudflare

## AWS version

`aws/` holds the version that runs on AWS. `aws/README.md` has the costs and the commands.

- `aws/src/store.js` and `api.js`: the same guest book on DynamoDB and Lambda
- `aws/src/flow/`: Step Functions and SQS follow every household until it has an answer, with a voice note from Amazon Polly
- `aws/voice/`: a live Hindi and English call, using Amazon Nova 2.5 Sonic
- `aws/infra/`: creates everything with AWS CDK

It's tested on a computer with stand-ins for AWS. It hasn't been deployed to a real account yet.

## Not built yet

- Calls to real phone numbers. Guests talk in the browser, and the calls on the front page are a preview.
- Live ticket availability. The family enters seats by hand.

Built with help from Claude Code. Fonts: Rozha One and Anek (SIL Open Font License).

## Checking the backend

- `npm test` checks the rules. `npm run smoke` runs the whole journey on your local server, then erases its test book. Add `-- https://your-site` to check a live one.
- `GET /api/health` writes and reads back a value, so it fails if storage does.
- Logs are in the Cloudflare dashboard under Workers, `nimantran`, Logs.
- No secrets or environment variables are needed.
