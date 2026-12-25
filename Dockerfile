FROM node:22-bookworm-slim AS build

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .

# Vite bakes these into the bundle, so they are given at build time (--build-arg).
ARG VITE_SUPABASE_URL
ARG VITE_SUPABASE_ANON_KEY
ARG VITE_WORKSPACE_ID=miping-main
ARG VITE_CREATOROPS_API_BASE_URL
ARG VITE_APP_URL
ARG VITE_CONTENTFLOW_ORIGIN
ENV VITE_SUPABASE_URL=$VITE_SUPABASE_URL \
    VITE_CONTENTFLOW_ORIGIN=$VITE_CONTENTFLOW_ORIGIN \
    VITE_SUPABASE_ANON_KEY=$VITE_SUPABASE_ANON_KEY \
    VITE_WORKSPACE_ID=$VITE_WORKSPACE_ID \
    VITE_CREATOROPS_API_BASE_URL=$VITE_CREATOROPS_API_BASE_URL \
    VITE_APP_URL=$VITE_APP_URL
RUN npm run build

FROM node:22-bookworm-slim AS runtime

ENV NODE_ENV=production \
    PORT=5173

WORKDIR /app

COPY --chown=node:node --from=build /app/dist ./dist
COPY --chown=node:node scripts/static-server.mjs ./scripts/static-server.mjs

USER node

EXPOSE 5173

CMD ["node", "scripts/static-server.mjs"]
