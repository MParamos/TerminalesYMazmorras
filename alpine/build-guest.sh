#!/bin/bash
# Builds the Alpine Linux i386 guest kernel and initramfs locally into `alpine/build/`.
# Pipeline:
#   1. Regenerate `locales.generated.sh` from `shared/gameManifest.ts`.
#   2. Run `bash -n` syntax validation over all guest Bash scripts.
#   3. Build and export the `guest-export` Dockerfile target via Docker BuildKit.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
OUT_DIR="$PROJECT_ROOT/alpine/build"

mkdir -p "$OUT_DIR"

# Step 1: Synchronize generated guest localization tables from the TypeScript manifest.
echo "[1/3] Generando locales.generated.sh desde shared/gameManifest.ts..."
bun run "$PROJECT_ROOT/scripts/generate-guest-locales.ts"

# Step 2: Fail fast on any Bash syntax errors before invoking the Docker build.
echo "[2/3] Verificando sintaxis de scripts del invitado..."
bash -n "$PROJECT_ROOT/alpine/rootfs-overlay/usr/local/sbin/bashcrawl-audit-daemon"
for lib_file in "$PROJECT_ROOT/alpine/rootfs-overlay/usr/local/lib/bashcrawl"/*.sh; do
    bash -n "$lib_file"
done
bash -n "$PROJECT_ROOT/alpine/rootfs-overlay/home/aventurero/.bashrc"

# Step 3: Export `vmlinuz-virt`, `initramfs.img`, and `ALPINE_PACKAGES.txt` from Stage 1.
echo "[3/3] Construyendo kernel e initramfs Alpine i386..."
DOCKER_BUILDKIT=1 docker build \
    --platform=linux/386 \
    -f "$PROJECT_ROOT/Dockerfile" \
    --target guest-export \
    --output "type=local,dest=$OUT_DIR" \
    "$PROJECT_ROOT"

ls -lh "$OUT_DIR"
