# ---- Stage 1: Build Frontend (Vite + React) ----
FROM node:20-alpine AS client-build
WORKDIR /app/client
COPY client/package*.json ./
RUN npm ci --include=dev
COPY client/ ./
RUN npm run build

# ---- Stage 2: Build Backend (TypeScript + Fastify + pg) ----
FROM node:20-alpine AS server-build
WORKDIR /app/server
COPY server/package*.json ./
RUN npm ci --include=dev
COPY server/ ./
RUN npm run build

# ---- Stage 3: Production Runtime ----
FROM node:20-alpine AS runtime
WORKDIR /app

ENV NODE_ENV=production
ENV PORT=3001
ENV HOST=0.0.0.0
ENV UPLOAD_DIR=/var/lib/wardrobe/uploads
ENV CLIENT_DIST_DIR=/app/client/dist

RUN mkdir -p /var/lib/wardrobe/uploads

COPY --from=server-build /app/server/package*.json ./server/
RUN npm --prefix server ci --omit=dev

COPY --from=server-build /app/server/dist ./server/dist
COPY --from=client-build /app/client/dist ./client/dist

EXPOSE 3001

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3001/api/health || exit 1

CMD ["node", "server/dist/index.js"]
