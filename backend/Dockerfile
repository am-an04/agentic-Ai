FROM node:22-bookworm-slim
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build && npm prune --omit=dev && mkdir -p uploads && chown node:node uploads
USER node
CMD ["node", "dist/server.js"]
