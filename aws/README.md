# Nimantran on AWS

The whole app: the guest book, voice notes for every household when a plan is approved, and live voice calls.

    visitor -> CloudFront -> S3 (pages)
                          -> API Gateway -> ApiFn -> DynamoDB
                          -> private load balancer -> Fargate -> Bedrock   (live calls, off by default)
    approved plan -> DynamoDB stream -> StartFn -> Step Functions -> SQS -> OutreachFn (Polly -> S3)
    guest answers -> DynamoDB stream -> WatchFn -> that household's step finishes

Nothing is sent to guests automatically. The family still presses send on WhatsApp.

More: [the contract](DESIGN.md), [voice notes and follow-up](src/flow/README.md), [live calls](voice/README.md). The infrastructure is in `infra/`.

## Cost

Prices were read for us-east-1 on 17 December 2026; Sydney's are a little higher. Free allowances differ between accounts, so check yours.

| State | About |
| --- | --- |
| Idle, voice off | $0.40 a month, for one [secret](https://aws.amazon.com/secrets-manager/pricing/) |
| Voice on | adds $0.04 to $0.05 an hour, about $1 a day, even with nobody calling, plus a second $0.40 secret |
| One approved plan, 800 households | under $1 in most cases, and at most about $7 (see below) |
| One 4-minute call | about 10 cents, our estimate |

- Voice on, each hour: [load balancer](https://aws.amazon.com/elasticloadbalancing/pricing/) $0.0225 plus up to $0.008 for one capacity unit, [Fargate](https://aws.amazon.com/fargate/pricing/) $0.0099 (0.25 vCPU and 0.5 GB, Arm), [public address](https://aws.amazon.com/vpc/pricing/) $0.005.
- [Nova 2.5 Sonic](https://aws.amazon.com/bedrock/pricing/), per million tokens: speech $3 in and $12 out, text $0.33 in and $2.75 out, the same as Nova 2 Sonic. AWS doesn't say there how many tokens a second of speech is, so check the first real bill.
- [Polly](https://aws.amazon.com/polly/pricing/) neural voice: $16 per million characters. A note is about 500. Households on the same route share one recording while a function stays warm, so the $7 is for 800 separate recordings.
- [Step Functions](https://aws.amazon.com/step-functions/pricing/): $0.025 per thousand steps after 4,000 free a month. A household takes two or three.
- [DynamoDB](https://aws.amazon.com/dynamodb/pricing/on-demand/): $0.625 per million writes, $0.125 per million reads. [API Gateway](https://aws.amazon.com/api-gateway/pricing/): $1 per million requests. [Lambda](https://aws.amazon.com/lambda/pricing/): first million requests a month free. [CloudFront](https://aws.amazon.com/cloudfront/pricing/pay-as-you-go/): 1 TB a month free. A demo costs cents.
- [Alarms](https://aws.amazon.com/cloudwatch/pricing/): four or five, inside the ten free ones.

## Sign in

You need Node 22 or newer and the AWS command line. Docker must be running too when you turn voice on.

    aws configure sso                        # once, makes a profile
    aws sso login --profile <name>
    export AWS_PROFILE=<name>
    aws sts get-caller-identity              # the account everything below will use

The account id always comes from this sign-in. It isn't written in any file.

## Deploy

Run these from the project root.

    (cd aws && npm ci) && (cd aws/infra && npm ci)
    cd aws/infra
    npm test
    npx cdk bootstrap aws://$(aws sts get-caller-identity --query Account --output text)/ap-southeast-2    # once per account
    npm run deploy

CDK lists the permissions it will create and asks before it goes on. The script then uploads `web/`, clears CloudFront's copy and prints the address. An upload that drops its connection, which happens now and then on the long way to Sydney, is tried up to five times, waiting 2, 4, 8 and 16 seconds between tries. Run it again after any change, including one to `web/` only: CloudFront keeps a list of the site's files, so a new page needs a deploy.

For alarm emails, add `-- -c alarmEmail=<address>` to every deploy, then confirm the email AWS sends.

## Test

    cd aws/infra && npm test                      # offline
    node test/smoke.js https://<your SiteUrl>     # from the project root, against the live site

The smoke test makes a book, runs the whole journey and erases it. It can hit the limit of 8 new books a minute if you repeat it quickly.

To watch recovery: approve a plan, press the crash switch on the family page, and see households go back on the queue. It switches itself off after 60 seconds. To see households time out without waiting hours, deploy with `npm run deploy -- -c waitSeconds=120`, then deploy normally afterwards.

## Without CloudFront

A new AWS account may be refused CloudFront until AWS Support verifies it ("Your account must be verified before you can add new CloudFront resources"). Until then, deploy with:

    npm run deploy -- -c cdn=false

API Gateway then serves the pages too: `SiteFn` (`aws/src/site/handler.js`) reads them from the site bucket, adds the same security headers, and tells each page the live-updates address in a `nimantran-live` meta tag. The site address is the API's own `https://….execute-api.ap-southeast-2.amazonaws.com` URL. Live voice needs CloudFront, so `--voice` is refused with `cdn=false`. CloudFront uses price class 200, the cheapest one that has edge locations in India. Once AWS verifies the account, a plain `npm run deploy` puts CloudFront back and gives a new `….cloudfront.net` address.

## Voice on and off

    npm run deploy -- --voice     # on
    npm run deploy                # off again, and the hourly cost stops

Turning it on can take 15 minutes or more, mostly CloudFront setting up its private connection. Turn it off when the demo ends. A deploy ends live calls after 20 seconds.

## WhatsApp helpline

Guests can ask the helpline on WhatsApp too (R16). It needs a WhatsApp Business Account linked to AWS End User Messaging Social. That link is the one step done in the console, because Meta's sign-up runs there and CloudFormation can't do it:

1. In the AWS console, open AWS End User Messaging Social in `ap-southeast-2`, choose **Add WhatsApp phone number**, and finish Meta's sign-up with the helpline's phone number. Skip the event destination step: the stack sets it.
2. Copy the WABA id (`waba-…`), the phone number id (`phone-number-id-…`) and the number itself, digits only with the country code.
3. Add them to every deploy, like this:

       npm run deploy -- -c whatsappWaba=waba-… -c whatsappPhone=phone-number-id-… -c whatsappNumber=91…

A deploy without them removes the WhatsApp topic and the guest page's WhatsApp button. Nothing bills while idle. Meta charges per conversation after its free ones; see the End User Messaging pricing page.

## Remove everything

    cd aws/infra && npm run destroy

This deletes every book and voice note, with no way back. Afterwards:

- If it stops on a subnet, gateway or VPC, wait five minutes and run it again: CloudFront can take a while to let go of its connection. After turning voice off, check that the VPC is gone.
- `aws logs describe-log-groups --region ap-southeast-2 --query "logGroups[?contains(logGroupName, 'Nimantran')].logGroupName"` lists any log group a function recreated while it was being removed. Delete each with `aws logs delete-log-group --region us-east-1 --log-group-name <name>`.
- The `CDKToolkit` stack, its S3 bucket and its image repository stay, because other CDK apps in the account may use them. They hold old copies of the code and cost cents.

## Good to know

- Nothing here caps spending. Before deploying, create a small budget with an email alert under Billing, Budgets. Turn voice off after each session.
- Deploy once without voice, check the site, then deploy with it. If voice fails on the first ever deploy, the whole site rolls back.
- Voice notes are erased after 30 days, or with the book. Everything else is erased 90 days after the last session.
- A new account may run only 10 Lambda functions at once. The voice-note worker uses at most 4, and nothing is reserved. Ask for more under Service Quotas, Lambda, "Concurrent executions", before a real wedding.
- The API takes 100 requests a second, with bursts of 200. Each visitor gets 240 a minute.
- A visitor's address can be trusted because CloudFront sets it, and `x-origin-secret` proves the request came through CloudFront. Calls straight to API Gateway work but count against the caller's real address. The secret protects only those limits. Anyone in the account who can view ApiFn's settings can read it.
- CloudFront talks to the voice load balancer over plain HTTP, on AWS's private connection. The load balancer has no public address.
- If the first deploy fails because the account must be verified for CloudFront, ask AWS Support. If the first voice deploy fails on an ECS service-linked role, run it again.
- Alarms: a voice note failed every retry, a table change was never handled, an outreach run failed, the API is crashing, and, with voice on, the voice server is down.
