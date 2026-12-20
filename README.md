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
- `src/event.js`: the guest book and everything that can change it
- `web/`: the site. `engine.js` runs the made-up wedding on the front page.

## Run it

It runs on AWS. Locally the backend uses DynamoDB Local, so you need Node 22 or newer and Docker, and no AWS account until you deploy.

    npm install && (cd aws && npm ci)
    npm run check    # every test suite
    npm run db       # DynamoDB Local, once
    npm run dev      # http://localhost:4331
    npm run deploy   # AWS, see aws/README.md first

## On AWS

`aws/README.md` has the costs and the commands.

- `aws/src/store.js` and `api.js`: the guest book on DynamoDB and Lambda
- `aws/src/flow/`: Step Functions and SQS follow every household until it has an answer, with a voice note from Amazon Polly
- `aws/voice/`: a live Hindi and English call, using Amazon Nova 2.5 Sonic
- `aws/infra/`: creates everything with AWS CDK

It's tested on a computer with stand-ins for AWS. It hasn't been deployed to a real account yet.

## Not built yet

- Calls to real phone numbers. Guests talk in the browser, and the calls on the front page are a preview.
- Live ticket availability. The family enters seats by hand.

Built with help from Claude Code. Fonts: Rozha One and Anek (SIL Open Font License). 3D map on the landing page: [three.js](https://threejs.org/) (MIT). Landing page design method adapted from [latent-spaces/brag](https://github.com/latent-spaces/brag) (reference only), see [app/src/landing/PRODUCT.md](app/src/landing/PRODUCT.md). Weather history: [Open-Meteo](https://open-meteo.com/) (CC BY 4.0, ERA5 from Copernicus and ECMWF), see [aws/src/risk/WEATHER.md](aws/src/risk/WEATHER.md) and [aws/src/risk/README.md](aws/src/risk/README.md). Live alerts: SACHET (NDMA) and GDACS. Airline cancellation rates: DGCA monthly reports.

## Checking the backend

- `npm test` checks the rules. `npm run smoke` runs the whole journey on your local server (`npm run dev`), then erases its test book. Add `-- https://your-site` to check a live one.
- `GET /api/health` writes and reads back a value, so it fails if storage does.
- Logs are in CloudWatch, in a log group per function, kept for two weeks.
