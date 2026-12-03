# Build a partir da RAIZ:  docker build -f apps/web/Dockerfile --build-arg NEXT_PUBLIC_API_URL=https://URL-DA-API -t physioai-web .
FROM node:22-slim AS build
WORKDIR /app
ARG NEXT_PUBLIC_API_URL
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL
COPY package.json package-lock.json .npmrc ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/biomechanics/package.json packages/biomechanics/
COPY packages/database/package.json packages/database/
RUN npm install --ignore-scripts
COPY . .
# Baixa o modelo de pose (precisa de internet no build) e copia o WASM do MediaPipe para public/.
RUN node scripts/setup-model.mjs && npm run build -w @physioai/web

FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0
COPY --from=build /app/apps/web/.next/standalone ./
COPY --from=build /app/apps/web/.next/static ./apps/web/.next/static
COPY --from=build /app/apps/web/public ./apps/web/public
USER node
EXPOSE 3000
CMD ["node", "apps/web/server.js"]
