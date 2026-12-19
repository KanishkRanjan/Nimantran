import * as apigw from 'aws-cdk-lib/aws-apigatewayv2';
import { HttpLambdaIntegration } from 'aws-cdk-lib/aws-apigatewayv2-integrations';
import { siteHeaders } from './pages.js';

export const SITE_PATHS = ['/', '/{proxy+}'];

export function pageHeaders({ live, audio }) {
  const h = siteHeaders();
  return {
    ...h,
    'content-security-policy': h['content-security-policy'].replace("connect-src 'self'", `connect-src 'self' ${live}`) + `; media-src 'self' blob: https://${audio}`,
    'permissions-policy': h['permissions-policy'].replace('microphone=()', 'microphone=(self)')
  };
}

export function addDirectSite(stack, { fn, can, site }) {
  const { http, audio, liveUrl, liveOrigin } = stack;
  const pages = fn('SiteFn', 'site/handler.js', { timeout: 10, memory: 512, env: {
    SITE_BUCKET: site.bucketName, LIVE_URL: liveUrl, PAGE_HEADERS: stack.toJsonString(pageHeaders({ live: liveOrigin, audio: audio.bucketRegionalDomainName }))
  } });
  can(pages, ['s3:GetObject'], site.arnForObjects('*'));
  can(pages, ['s3:ListBucket'], site.bucketArn);
  const integration = new HttpLambdaIntegration('SiteIntegration', pages);
  for (const path of SITE_PATHS) http.addRoutes({ path, methods: [apigw.HttpMethod.GET, apigw.HttpMethod.HEAD], integration });
  return pages;
}
