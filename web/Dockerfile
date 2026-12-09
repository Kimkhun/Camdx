FROM node:24-alpine AS build
WORKDIR /web
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --prefer-offline --no-audit --no-fund --fetch-retries=8 --fetch-retry-mintimeout=2000 --fetch-retry-maxtimeout=20000
COPY . .
RUN npm run build

FROM node:24-alpine
WORKDIR /web
COPY --from=build /web/dist ./dist
COPY server.mjs ./
USER node
CMD ["node", "server.mjs"]
