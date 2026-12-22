FROM node:24-alpine AS build
WORKDIR /app
RUN apk add --no-cache libc6-compat
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
ARG NEXT_PUBLIC_DICTEE=non
ENV NEXT_TELEMETRY_DISABLED=1 NODE_OPTIONS=--max-old-space-size=4096
RUN npm run build

FROM node:24-alpine
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1 NODE_ENV=production HOSTNAME=0.0.0.0 PORT=3000
RUN apk add --no-cache libc6-compat fontconfig poppler-utils ffmpeg && \
  mkdir -p /data/sync /usr/local/share/fonts && chown 1001:1001 /data/sync && \
  ln -s /app/public/fonts /usr/local/share/fonts/precepteur
COPY --from=build --chown=1001:1001 /app/.next/standalone ./
COPY --from=build --chown=1001:1001 /app/.next/static ./.next/static
COPY --from=build --chown=1001:1001 /app/public ./public
COPY --from=build --chown=1001:1001 /app/genomes ./genomes
USER 1001:1001
CMD ["node", "server.js"]
