# Hackathon rules

Nimantran is an entry in **WeMakeDevs Winter Hacks** (AWS, Bharat Builds Tour). Breaking one of these rules can disqualify the whole team, so they come before speed, scope and style. Every agent reads this file before its first commit.

Sources, read on 18 Dec 2026: the [event page](https://www.wemakedevs.org/aws/winter) and the [tour rules](https://www.wemakedevs.org/aws/rules) (last updated 16 Dec 2026). If they change, they win over this file.

## The event

| | |
| --- | --- |
| Theme | Winter and the festive season: build for winter and run it on AWS. Our angle: getting guests to winter weddings and home for the holidays when cancellations, waitlists or weather (fog, heavy rain, cyclones, snow) break the journey |
| Build window | Thu 17 Dec 2026, 8 AM IST to Sun 20 Dec 2026, midnight IST |
| Our cut-off | Final video recorded by 6 PM IST Sun 20 Dec. Submitted well before midnight. The form closes on time and late entries aren't accepted |
| Judges see | Only the public repo, a YouTube demo of up to 3 minutes, and the writeup. No live demo, no call |

## 1. AWS must do real work, and the video must show it

- Using AWS is required to win. Naming AWS in the writeup isn't enough: **the demo video has to show it**.
- Every feature runs on AWS services that do the actual work. Our core is Amazon Bedrock (Nova Sonic, Nova Lite, Knowledge Bases, Guardrails, Data Automation, AgentCore). Lambda, Step Functions, EventBridge, DynamoDB, S3, Location Service, Polly and End User Messaging carry the rest. See [infra.md](infra.md).
- Don't swap in a non-AWS service for something AWS offers:
  - models: Bedrock only, never OpenAI, Gemini or others
  - storage, queues, schedules, maps, routing, speech, messaging: AWS only
  - public data feeds the PRD names (GDACS, WMO, SACHET, GDELT, NOAA, Open-Meteo, RSS) are fine, because AWS processes them
  - a Google Maps link handed to the guest is fine (PRD R8)
- The submission is the AWS version (`aws/`). The Cloudflare backend isn't shown in the video and isn't described as the product.
- Every PR fills in "AWS used" in its template: which service does what. These lines become the writeup's "where AWS fits" section, one line per service on why it was the right choice.
- Each feature needs a moment in the video where AWS is visible. The three planned proof moments are an AgentCore trace, a Guardrails handover, and Bedrock Data Automation confidence scores. Don't remove one without asking.

## 2. Only work done during the event counts

- The project must be started and built during the event. Old projects don't count, even rewritten.
- **The repo's history must match the event dates.** Never:
  - backdate a commit, or change author or committer dates
  - import a history from an older repo
  - squash or rebase in a way that makes the history look older than it is
- Don't copy code from another project, including the team's own pre-event work. Writing code from what you learned before the event is fine.
- Open-source libraries, public APIs, boilerplate and starter templates are allowed. Judges score what we added.
- Anything we didn't write gets a credit and must have a licence that lets us use it. Add the credit to the README's credits section in the same PR (fonts are already credited there). Code copied from docs or samples gets the source link in the PR, and a credit if the copied part is more than a few lines.

## 3. The repo will be public

The repository has to be public at submission, and with it every commit ever pushed.

- Never commit secrets, AWS keys, account ids, phone numbers, real guest data or real people's names, even in a commit you later revert.
- Fixtures and demo data are fictional, and labelled as such on screen.
- The repo is private today. A person makes it public on 20 Dec, after checking the full history with `git log -p` for anything above.

## 4. Working beats more

The judging criteria are idea and impact, built on AWS, design and usability, execution, and the demo video. No weights are published. The judges' own words: "One feature that runs beats five that almost do."

- Finish and test one feature before starting the next. A half-built feature is cut, not shown.
- Show only what works. A feature mentioned only in the writeup doesn't count.
- Design for someone outside the team: every screen makes its next step obvious without explanation.
- Keep the winter story at the front: journeys broken by cancellations and weather, cold nights, festive travel. Fog is one hazard among several in Safar Kundli, not the headline.

## 5. AI coding tools

- AI coding tools are allowed. The writeup lists every one used.
- Every agent writes the tool and model it is in the PR's "AI tools" line, for example `Claude Code (Claude Opus 5.5)`, so the list is complete at the end.

## 6. Things only people on the team do

Agents never do these. They remind a person if one is getting close.

- Register for the tour. Each member does it with their own WeMakeDevs account and AWS Builder Center profile, with university enrollment verified. Verify before the deadline.
- Make the repo public, upload the video to YouTube (public or unlisted), and open the link in a signed-out browser to check it.
- Fill in and submit the form, once per team.
- Ask for extra AWS credits through the organisers' form.
- Write in the WeMakeDevs Discord or email the organisers.

## 7. Conduct

Follow the WeMakeDevs Code of Conduct. Harassment, cheating or abuse of mentors, volunteers or other builders ends participation, with no appeal.

## Submission checklist

A person ticks this off on Sun 20 Dec. Agents keep the items under their control true at every merge.

- [ ] Every member registered, with student status verified
- [ ] Every P0 "Done when" run again on the deployed stack ([tasks/README.md](../tasks/README.md))
- [ ] Git history checked: commits only from 17 Dec 8 AM IST onward, no secrets or real personal data anywhere
- [ ] Repo made public; the README says what it is, how to run it, and credits every third-party asset
- [ ] Video under 3:00 on YouTube, public or unlisted. It shows what it does, who it's for, and where AWS fits, including the three proof moments and the 10-second template switch
- [ ] Video link checked in a signed-out browser
- [ ] Writeup covers the problem, the build, where AWS fits (one line per service), and every AI tool used
- [ ] Form submitted before midnight IST on Sun 20 Dec

## Unclear points

- The pages say "midnight IST" for Sunday 20 Dec without saying which end of the day. We plan for 23:59 on 20 Dec at the latest; confirm on the WeMakeDevs Discord.
- The tour rules ask for student status to be verified before the hackathon, while the event page allows it after submitting. Verify now to be safe.
