FROM node:22-slim

RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY . .

# Build the PWA bundle that server.ts serves from ./dist in production.
RUN npm run build

# Set AFTER the build so devDependencies (tsx) are still installed.
ENV NODE_ENV=production

EXPOSE 10000
CMD ["npm", "start"]
