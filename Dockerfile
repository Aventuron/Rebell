# Rebell API (REST /v1, Anmeldung, MCP) und Web-Oberfläche (Ziel "web"). Gebaut auf dem Server aus dem Repository.
FROM node:26-slim AS bau
ENV CI=true
RUN npm install -g pnpm@10.28.0
WORKDIR /src
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json tsconfig.base.json ./
COPY packages ./packages
RUN pnpm install --frozen-lockfile
RUN pnpm build
RUN pnpm --filter @rebell/api deploy --prod --legacy /app \
 && rm -rf /app/node_modules/@rebell/db/node_modules/.bin

# Web-Oberfläche (F6): nur statische Dateien, ausgeliefert von Caddy; spricht ausschliesslich mit der API unter /v1
FROM caddy:2 AS web
COPY infra/web/Caddyfile /etc/caddy/Caddyfile
COPY --from=bau /src/packages/web/dist /srv
EXPOSE 80

# API (Standardziel)
FROM node:26-slim
ENV NODE_ENV=production PORT=3000
WORKDIR /app
COPY --from=bau --chown=node:node /app ./
USER node
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=3s --retries=4 CMD node -e "fetch('http://127.0.0.1:3000/v1/gesundheit').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
# Vor dem Start: Rollen und Migrationen (idempotent), dann der Server
CMD ["sh", "-c", "node node_modules/@rebell/db/dist/migrieren-cli.js && exec node dist/server.js"]
