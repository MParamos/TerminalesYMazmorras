#!/bin/bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
OUT_DIR="$PROJECT_ROOT/alpine/build"

mkdir -p "$OUT_DIR"

echo "[1/2] Verificando sintaxis de scripts del invitado..."
bash -n "$PROJECT_ROOT/alpine/rootfs-overlay/usr/local/sbin/bashcrawl-audit-daemon"
for lib_file in "$PROJECT_ROOT/alpine/rootfs-overlay/usr/local/lib/bashcrawl"/*.sh; do
    bash -n "$lib_file"
done
bash -n "$PROJECT_ROOT/alpine/rootfs-overlay/home/aventurero/.bashrc"

echo "[2/2] Construyendo kernel e initramfs Alpine i386..."
DOCKER_BUILDKIT=1 docker build \
    --platform=linux/386 \
    -f "$PROJECT_ROOT/Dockerfile" \
    --target guest-export \
    --output "type=local,dest=$OUT_DIR" \
    "$PROJECT_ROOT"

ls -lh "$OUT_DIR"
