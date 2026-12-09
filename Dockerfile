# One image for the gateway and the six agency services (each runs a different entry file).
FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
# The cache mount and retries let a build on a poor network resume instead of starting over.
RUN --mount=type=cache,target=/root/.npm npm ci --omit=dev --prefer-offline --no-audit --no-fund --fetch-retries=8 --fetch-retry-mintimeout=2000 --fetch-retry-maxtimeout=20000
COPY shared ./shared
COPY gateway ./gateway
COPY services ./services
COPY deploy/setup-keys.ts ./deploy/
# Key folders owned by the non-root user so new volumes inherit that ownership.
RUN for d in self public gateway hospital registry national-id idpoor nsaf immunization; do mkdir -p /keys/$d; done && chown -R node:node /keys
USER node
