# Build from the project root: docker build -f aws/voice/Dockerfile -t nimantran-voice .
FROM node:22-slim
ENV NODE_ENV=production
WORKDIR /app
# One node_modules in /app/aws, so both aws/src/store.js and aws/voice find the AWS SDK.
COPY aws/voice/package.json aws/voice/package-lock.json aws/
RUN cd aws && npm ci --omit=dev --ignore-scripts --no-audit --no-fund && npm cache clean --force
COPY package.json ./
COPY src/event.js src/
COPY web/plan.js web/fog.js web/
COPY aws/src/store.js aws/src/
COPY aws/src/templates/*.js aws/src/templates/
COPY aws/voice/*.js aws/voice/
USER node
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s CMD ["node", "-e", "fetch('http://127.0.0.1:'+(process.env.PORT||8080)+'/voice/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
CMD ["node", "aws/voice/index.js"]
