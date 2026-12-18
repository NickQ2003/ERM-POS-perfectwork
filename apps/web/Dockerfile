# syntax=docker/dockerfile:1

# --- Dependencias (capa cacheada) -------------------------------------------
FROM node:22.23.5-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

# --- Compilación ------------------------------------------------------------
FROM node:22.23.5-alpine AS build
WORKDIR /app
ENV NODE_ENV=production
COPY --from=deps /app/node_modules ./node_modules
COPY . .

# Variables públicas de compilación (sin secretos).
ARG VITE_APP_NAME=AdminGranFormato
ARG VITE_API_BASE_URL=/api/v1
ENV VITE_APP_NAME=$VITE_APP_NAME
ENV VITE_API_BASE_URL=$VITE_API_BASE_URL

RUN npm run build

# --- Runtime ----------------------------------------------------------------
FROM nginxinc/nginx-unprivileged:1.31.7-alpine AS integrated
USER root
RUN apk add --no-cache curl
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
USER 101
EXPOSE 5173 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:5173/healthz || exit 1

# --- Frontend de evaluación Canvas (predeterminado) ------------------------
FROM python:3.12-slim AS canvas-build
WORKDIR /canvas
COPY canvas/build.py canvas/model.js canvas/terms.js canvas/app.js canvas/style.css ./
RUN python build.py

FROM nginxinc/nginx-unprivileged:1.31.7-alpine AS canvas
COPY canvas/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=canvas-build /canvas/PerfectWork_Demo.html /usr/share/nginx/html/index.html
EXPOSE 5173 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:5173/healthz || exit 1
