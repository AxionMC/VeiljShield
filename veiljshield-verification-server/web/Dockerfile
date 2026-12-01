FROM node:24-bookworm-slim AS builder
WORKDIR /app
COPY web/package.json ./package.json
RUN npm install --ignore-scripts --no-audit --no-fund
COPY web/ ./
RUN npm run build

FROM nginxinc/nginx-unprivileged:stable-alpine
COPY deploy/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /app/dist /usr/share/nginx/html
COPY LICENSE NOTICE /usr/share/nginx/html/legal/
EXPOSE 8080
