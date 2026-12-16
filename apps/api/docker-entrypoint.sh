#!/bin/sh
set -eu

echo "[tano-api] Applying Prisma database migrations..."
./node_modules/.bin/prisma migrate deploy

echo "[tano-api] Starting server on port ${PORT:-4000}..."
exec node dist/server.js
