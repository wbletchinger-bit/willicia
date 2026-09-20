# syntax=docker/dockerfile:1

# ---- deps -------------------------------------------------------------------
# Separated so a code-only change reuses the cached install layer.
FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
# Includes devDependencies: next and typescript are needed to build.
RUN npm ci

# ---- builder ----------------------------------------------------------------
FROM node:22-alpine AS builder
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# /darkroom is prerendered here, so data/photos.json is read at BUILD time.
# Adding photos means committing the manifest and rebuilding the image.
RUN npm run build

# ---- runner -----------------------------------------------------------------
FROM node:22-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    # Standalone binds to localhost by default, which is unreachable from
    # outside the container. This is the single most common way this image
    # appears to start fine and then refuse every connection.
    HOSTNAME=0.0.0.0

RUN addgroup -g 1001 -S nodejs && adduser -S nextjs -u 1001

# The web derivatives. Served as plain static files.
COPY --from=builder --chown=nextjs:nodejs /app/public ./public
# server.js plus the minimal node_modules Next worked out it needs.
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static

USER nextjs
EXPOSE 3000

# Uses the real page rather than a bare TCP check, so a container that boots
# but cannot render the gallery is correctly reported unhealthy.
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -q --spider http://127.0.0.1:3000/darkroom || exit 1

CMD ["node", "server.js"]
