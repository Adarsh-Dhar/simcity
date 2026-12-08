# Mayor's World shared service — zero-dependency Node image.
# Deploy anywhere that runs containers (Fly.io, Railway, Render, a VPS).
# Required env: MW_GLOBAL_SECRET, MW_ADMIN_TOKEN.
# Persistent env: MW_DATABASE_PATH should point at a mounted volume.
FROM node:22-alpine

WORKDIR /app
COPY src ./src
COPY package.json ./

ENV PORT=8787 \
    MW_DATABASE_PATH=/data/mayors-world.db \
    NODE_ENV=production

# /data is where MW_DATABASE_PATH points; mount a persistent volume here.
# Created so the container also boots without a volume (ephemeral SQLite).
RUN mkdir -p /data
VOLUME /data
EXPOSE 8787

CMD ["node", "src/server.js"]
