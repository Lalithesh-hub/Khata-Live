diff --git a/Dockerfile b/Dockerfile
index b564974..a914ae5 100644
--- a/Dockerfile
+++ b/Dockerfile
@@ -1,4 +1,4 @@
-﻿FROM node:22-slim
+FROM node:22-slim
 
 WORKDIR /app
 
@@ -7,5 +7,14 @@ RUN npm ci
 
 COPY . .
 
+# Build the PWA bundle that server.ts serves from ./dist in production.
+RUN npm run build
+
+# Set AFTER the build so devDependencies (tsx) are still installed.
+# In production src/db/database.ts refuses to start without Turso credentials,
+# so a missing TURSO_* variable fails loudly instead of silently using a
+# throwaway local SQLite file that is wiped on every deploy.
+ENV NODE_ENV=production
+
 EXPOSE 10000
-CMD ["npm", "start"]
+CMD ["npm", "start"]
