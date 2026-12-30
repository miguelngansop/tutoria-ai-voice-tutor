# Tutoria — Next.js app container.
#
# The Node version lives HERE, not on anyone's laptop. Pinning it is what makes
# "which Node do we run?" a deployment decision instead of an accident: before
# this file, package.json had no `engines` field at all, so the answer was
# whatever the last machine happened to have installed.
#
# 24 = the active LTS line (Krypton). It clears the >=22 floor that the
# @langchain/* packages ask for, with a full LTS cycle of headroom.

# ---- deps -------------------------------------------------------------------
FROM node:24-alpine AS deps
WORKDIR /app
# Install from the lockfile only, so the image cannot drift from the repo.
COPY package.json package-lock.json ./
RUN npm ci

# ---- build ------------------------------------------------------------------
FROM node:24-alpine AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# Public env vars are inlined at build time by Next; secrets are NOT baked in,
# they arrive at runtime (see the runner stage).
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build

# ---- runtime ----------------------------------------------------------------
FROM node:24-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1

# Never run the server as root.
RUN addgroup --system --gid 1001 nodejs \
 && adduser --system --uid 1001 nextjs

# `output: "standalone"` (next.config.ts) emits a minimal server plus only the
# node_modules it actually needs. Per the Next docs, public/ and .next/static
# are NOT copied into it automatically — do it explicitly or assets 404.
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static
COPY --from=builder --chown=nextjs:nodejs /app/public ./public

USER nextjs
EXPOSE 3000
ENV PORT=3000 HOSTNAME=0.0.0.0
CMD ["node", "server.js"]
