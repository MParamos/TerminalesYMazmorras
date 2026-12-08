# syntax=docker/dockerfile:1
# Multi-stage reproducible build for Terminales y Mazmorras:
#   1. guest-builder / guest-export : Alpine Linux i386 kernel + initramfs with all 6 localized dungeon templates
#   2. web-builder                  : v86 binary download, cold-boot VM snapshot, typecheck, unit tests, and Bun bundle
#   3. runtime                      : Minimal nginx:alpine static server with strict security headers

# --- Stage 1: Reproducible Alpine Linux i386 guest image ---
FROM --platform=linux/386 i386/alpine:3.21 AS guest-builder

# Install minimal kernel, Bash, GNU/core CLI tools, tree, and nano for the in-browser VM.
RUN apk add --no-cache \
    alpine-base \
    linux-virt \
    bash \
    coreutils \
    grep \
    sed \
    findutils \
    ncurses \
    tree \
    nano

# Create the default passwordless player account (UID/GID 1000), dynamically renamed per session.
RUN addgroup -g 1000 aventurero \
    && adduser -D -u 1000 -G aventurero -s /bin/bash -h /home/aventurero aventurero \
    && passwd -d aventurero

# Pre-create template directories for all language (es/en/fr) and difficulty (easy/hard) variants.
RUN mkdir -p "/home/aventurero/terminales y mazmorras" \
    /usr/local/share/bashcrawl/es/hard /usr/local/share/bashcrawl/es/easy \
    /usr/local/share/bashcrawl/en/hard /usr/local/share/bashcrawl/en/easy \
    /usr/local/share/bashcrawl/fr/hard /usr/local/share/bashcrawl/fr/easy \
    /out

# Populate localized dungeon templates and default player home directory.
COPY ["game-src/entrada", "/usr/local/share/bashcrawl/es/hard/entrada"]
COPY ["game-src-facil/entrada", "/usr/local/share/bashcrawl/es/easy/entrada"]
COPY ["game-src-en/entrance", "/usr/local/share/bashcrawl/en/hard/entrance"]
COPY ["game-src-facil-en/entrance", "/usr/local/share/bashcrawl/en/easy/entrance"]
COPY ["game-src-fr/entree", "/usr/local/share/bashcrawl/fr/hard/entree"]
COPY ["game-src-facil-fr/entree", "/usr/local/share/bashcrawl/fr/easy/entree"]
RUN mkdir -p /usr/local/share/bashcrawl/es/easy/entrada/pasillo/sala_vacia \
             /usr/local/share/bashcrawl/en/easy/entrance/corridor/empty_room \
             /usr/local/share/bashcrawl/fr/easy/entree/couloir/salle_vide \
    && rm -f /usr/local/share/bashcrawl/es/easy/entrada/pasillo/sala_vacia/.gitkeep \
             /usr/local/share/bashcrawl/en/easy/entrance/corridor/empty_room/.gitkeep \
             /usr/local/share/bashcrawl/fr/easy/entree/couloir/salle_vide/.gitkeep \
    && chmod 0755 /usr/local/share/bashcrawl/es/easy/entrada/pasillo/cofre /usr/local/share/bashcrawl/es/easy/entrada/.secreto/guardian \
                  /usr/local/share/bashcrawl/en/easy/entrance/corridor/chest /usr/local/share/bashcrawl/en/easy/entrance/.secret/guardian \
                  /usr/local/share/bashcrawl/fr/easy/entree/couloir/coffre /usr/local/share/bashcrawl/fr/easy/entree/.secret/gardien \
    && cp -a /usr/local/share/bashcrawl/es/hard/entrada "/home/aventurero/terminales y mazmorras/entrada"
COPY alpine/rootfs-overlay/ /

# Set executable permissions on guest init/helper scripts and initialize player dotfiles.
RUN chmod 0755 /init /usr/local/bin/bashcrawl-login /usr/local/bin/bashcrawl-hp /usr/local/sbin/bashcrawl-audit-daemon \
    && chmod 0644 /usr/local/lib/bashcrawl/*.sh \
    && touch /home/aventurero/.bash_history \
    && printf "SAVED_PWD='/home/aventurero/terminales y mazmorras/entrada'\nI=\nHP=\n" > /home/aventurero/.bashcrawl_session.env \
    && chown -R 1000:1000 /home/aventurero

# Record installed Alpine package versions for GPL/open-source compliance and export the kernel.
RUN { \
      echo "# Terminales y Mazmorras — Paquetes Alpine Linux (i386 / 3.21)"; \
      echo "# Código fuente oficial: https://git.alpinelinux.org/aports/"; \
      echo ""; \
      apk list -I | sort; \
    } > /out/ALPINE_PACKAGES.txt \
    && cp /boot/vmlinuz-virt /out/vmlinuz-virt

# Strip non-essential files (kernel modules, firmware, docs, apk cache) to keep initramfs compact.
RUN rm -rf \
      /boot \
      /var/cache/apk/* \
      /usr/share/man/* \
      /usr/share/doc/* \
      /lib/firmware/* \
      /lib/modules/* \
      /tmp/*

# Pack the root filesystem into a gzip-compressed cpio initramfs archive for v86.
RUN cd / && find . -xdev \
      ! -path './out*' \
      ! -path './proc/*' \
      ! -path './sys/*' \
      ! -path './dev/*' \
      ! -path './.dockerenv' \
      | cpio -o -H newc | gzip -9 > /out/initramfs.img

# Direct export target of guest artifacts for `alpine/build-guest.sh` (--target guest-export).
FROM scratch AS guest-export
COPY --from=guest-builder /out/ /

# --- Stage 2: v86 snapshot + TypeScript frontend + unit tests with Bun (no npm) ---
FROM oven/bun:1-alpine AS web-builder

RUN apk add --no-cache bash coreutils tar

WORKDIR /app
COPY package.json bun.lock ./
COPY web/package.json ./web/
RUN bun install --frozen-lockfile

COPY LICENSE THIRD_PARTY_LICENSES.md ./
COPY alpine/rootfs-overlay ./alpine/rootfs-overlay
COPY game-src ./game-src
COPY game-src-facil ./game-src-facil
COPY game-src-en ./game-src-en
COPY game-src-facil-en ./game-src-facil-en
COPY game-src-fr ./game-src-fr
COPY game-src-facil-fr ./game-src-facil-fr
COPY scripts ./scripts
COPY shared ./shared
COPY web ./web
COPY docs ./docs
COPY tests/unit ./tests/unit
COPY --from=guest-builder /out/ ./alpine/build/

# Fetch verified v86 binaries, generate the cold-boot VM snapshot, typecheck, test, and bundle.
RUN bun run fetch:v86 \
    && bun run build:snapshot \
    && bun run typecheck \
    && bun test tests/unit \
    && bun run build:web

# --- Stage 3: Lightweight static server (nginx:alpine) ---
FROM nginx:1.27-alpine AS runtime

COPY docker/snippets/security-headers.conf /etc/nginx/snippets/security-headers.conf
COPY docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=web-builder /app/dist/ /usr/share/nginx/html/

EXPOSE 80
