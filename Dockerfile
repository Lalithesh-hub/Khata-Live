FROM node:22-slim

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
