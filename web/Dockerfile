# Builds the Scoreline web app in three stages, so the final image
# contains only what's needed to RUN the app, not to build it.

# ---- Stage 1: install dependencies (cached until package files change) ----
FROM node:24-alpine AS deps
WORKDIR /app
# Alpine uses musl instead of glibc; this adds compatibility for packages that expect glibc.
RUN apk add --no-cache libc6-compat
COPY package.json package-lock.json ./
# npm ci installs exactly what package-lock.json lists: reproducible builds.
RUN npm ci

# ---- Stage 2: build the app ----
FROM node:24-alpine AS build
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build

# ---- Stage 3: the small image that actually runs ----
FROM node:24-alpine AS run
WORKDIR /app
# HOSTNAME=0.0.0.0 makes the server listen on all interfaces inside the container;
# without it, it only listens on the container's own localhost and nothing can reach it.
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
# Run as an unprivileged user, not root: limits damage if the app is ever compromised.
RUN addgroup -S nodejs -g 1001 && adduser -S nextjs -u 1001 -G nodejs
COPY --from=build --chown=nextjs:nodejs /app/public ./public
COPY --from=build --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=build --chown=nextjs:nodejs /app/.next/static ./.next/static
USER nextjs
EXPOSE 3000
CMD ["node", "server.js"]