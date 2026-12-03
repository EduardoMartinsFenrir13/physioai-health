# Build a partir da RAIZ do repositório:  docker build -f apps/api/Dockerfile -t physioai-api .
FROM node:22-slim AS build
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/biomechanics/package.json packages/biomechanics/
COPY packages/database/package.json packages/database/
RUN npm install --ignore-scripts
COPY packages/database packages/database
COPY apps/api apps/api
RUN npx prisma generate --schema packages/database/prisma/schema.prisma && npm run build -w @physioai/api

FROM node:22-slim
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV NODE_ENV=production PORT=3001
COPY --from=build /app /app
USER node
EXPOSE 3001
# Migrações rodam à parte:  npx prisma migrate deploy --schema packages/database/prisma/schema.prisma
CMD ["node", "apps/api/dist/main.js"]
