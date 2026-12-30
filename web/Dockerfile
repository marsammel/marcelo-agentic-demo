FROM node:22-alpine AS build
WORKDIR /src
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
ARG VITE_API_URL
ARG VITE_MODERN_API_URL
RUN npm run build

FROM nginxinc/nginx-unprivileged:alpine
# Runs as a normal user (101), so it listens on 8080. The USER line says so where scanners can read it.
USER 101
COPY --from=build /src/dist /usr/share/nginx/html
