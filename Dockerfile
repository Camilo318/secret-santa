FROM node:24-slim AS build
WORKDIR /app
# better-sqlite3 has no prebuilt binary for every Node release, so it may compile from source.
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build && npm prune --omit=dev

FROM node:24-slim
WORKDIR /app
ENV NODE_ENV=production
# Litestream verifies R2's TLS certificate against the system CA store, which the slim image lacks.
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates && rm -rf /var/lib/apt/lists/*
COPY --from=litestream/litestream:0.3.13 /usr/local/bin/litestream /usr/local/bin/litestream
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json ./
COPY server ./server
COPY shared ./shared
COPY tsconfig.json tsconfig.server.json ./
COPY litestream.yml /etc/litestream.yml
COPY scripts/start.sh ./scripts/start.sh
EXPOSE 8787
CMD ["sh", "scripts/start.sh"]
