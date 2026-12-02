# syntax=docker/dockerfile:1

# --- Stage 1: Invitado Alpine Linux i386 (reproducible) ---
FROM --platform=linux/386 i386/alpine:3.21 AS guest-builder

RUN apk add --no-cache \
    alpine-base \
    linux-virt \
    bash \
    coreutils \
    grep \
    sed \
    findutils \
    ncurses \
    tree

RUN addgroup -g 1000 aventurero \
    && adduser -D -u 1000 -G aventurero -s /bin/bash -h /home/aventurero aventurero \
    && passwd -d aventurero

RUN mkdir -p /home/aventurero/bashcrawl /out

COPY game-src/entrada /home/aventurero/bashcrawl/entrada
COPY alpine/rootfs-overlay/ /

RUN chmod 0755 /init /usr/local/bin/bashcrawl-login /usr/local/sbin/bashcrawl-audit-daemon \
    && touch /home/aventurero/.bash_history \
    && printf 'SAVED_PWD=/home/aventurero/bashcrawl/entrada\nI=\nHP=\n' > /home/aventurero/.bashcrawl_session.env \
    && chown -R aventurero:aventurero /home/aventurero

RUN { \
      echo "# Terminales y Mazmorras — Paquetes Alpine Linux (i386 / 3.21)"; \
      echo "# Código fuente oficial: https://git.alpinelinux.org/aports/"; \
      echo ""; \
      apk list -I | sort; \
    } > /ALPINE_PACKAGES.txt \
    && cp /ALPINE_PACKAGES.txt /out/ALPINE_PACKAGES.txt \
    && cp /boot/vmlinuz-virt /out/vmlinuz-virt

RUN rm -rf \
      /boot \
      /var/cache/apk/* \
      /usr/share/man/* \
      /usr/share/doc/* \
      /lib/firmware/* \
      /lib/modules/* \
      /tmp/*

RUN cd / && find . -xdev \
      ! -path './out*' \
      ! -path './proc/*' \
      ! -path './sys/*' \
      ! -path './dev/*' \
      ! -path './.dockerenv' \
      | cpio -o -H newc | gzip -9 > /out/initramfs.img

# --- Stage 2: Snapshot v86 + Frontend TypeScript + Tests con Bun (cero npm) ---
FROM oven/bun:1-alpine AS web-builder

RUN apk add --no-cache bash coreutils tar

WORKDIR /app
COPY package.json bun.lock ./
COPY web/package.json ./web/
RUN bun install --frozen-lockfile

COPY LICENSE THIRD_PARTY_LICENSES.md ./
COPY game-src ./game-src
COPY scripts ./scripts
COPY web ./web
COPY tests/unit ./tests/unit
COPY --from=guest-builder /out/ ./alpine/build/

RUN bun run fetch:v86 \
    && bun run build:snapshot \
    && bun run typecheck \
    && bun test tests/unit \
    && bun run build:web

# --- Stage 3: Servidor estático ligero nginx:alpine ---
FROM nginx:1.27-alpine AS runtime

COPY docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=web-builder /app/dist/ /usr/share/nginx/html/

EXPOSE 80
