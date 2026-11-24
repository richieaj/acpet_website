# The website and admin panel. Content (database, uploads, optimised images) lives in volumes,
# not in the image, so rebuilding or updating never touches it. See docs/ACPET-Deployment-Guide.docx.
FROM node:22-bookworm-slim

ENV NODE_ENV=production PORT=3000
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY src ./src
COPY admin ./admin
COPY scripts ./scripts
COPY public ./public

# Runs as the image's "node" user (uid 1000); the mounted folders must belong to uid 1000.
RUN mkdir -p data public/wp-content public/_opt && chown -R node:node data public
USER node

EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/api/me').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"

CMD ["node", "src/server.js"]
