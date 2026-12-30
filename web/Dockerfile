FROM node:22-alpine AS sources
WORKDIR /src
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .

# The web gate: docker build --target reports --output type=local,dest=junit-reports .
FROM sources AS check
RUN npm run lint && npm test -- --run && npm run build

FROM scratch AS reports
COPY --from=check /src/junit-reports/ /

FROM sources AS build
ARG VITE_API_URL
ARG VITE_MODERN_API_URL
RUN npm run build

FROM nginxinc/nginx-unprivileged:alpine
# Runs as a normal user (101), so it listens on 8080. The USER line says so where scanners can read it.
USER 101
COPY --from=build /src/dist /usr/share/nginx/html
