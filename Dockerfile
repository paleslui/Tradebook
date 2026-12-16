# Build the web app
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

# Run: static files + API on port 8787 (the API only needs Node's built-in modules)
FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production PORT=8787
# --chown: files from the Mac are owner-only (600), so hand them to the user the app runs as
COPY --from=build --chown=node:node /app/dist ./dist
COPY --chown=node:node server ./server
COPY --chown=node:node src/lib ./src/lib
COPY --chown=node:node package.json ./
RUN mkdir -p data && chown node:node data
USER node
EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1:8787/api/health || exit 1
CMD ["node", "server/index.js"]
