FROM node:26-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY index.html tsconfig.json vite.config.ts playwright.config.ts ./
COPY src/ ./src/
COPY e2e/ ./e2e/
COPY fixtures/ ./fixtures/
COPY public/ ./public/
RUN npm run build

FROM busybox:1.37.0-musl AS runtime
COPY --from=build /app/dist/ /www/
RUN printf '%s\n' '.css:text/css' '.js:application/javascript' '.svg:image/svg+xml' '.woff2:font/woff2' > /etc/httpd.conf \
    && printf 'ok\n' > /www/healthz
USER 65534:65534
EXPOSE 8080
CMD ["httpd", "-f", "-p", "8080", "-h", "/www", "-c", "/etc/httpd.conf"]
