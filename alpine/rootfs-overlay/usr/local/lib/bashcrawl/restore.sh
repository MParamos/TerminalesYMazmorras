#!/bin/bash
# Chunked checkpoint restore state machine (`RESTORE_BEGIN` / `RESTORE_CHUNK` / `RESTORE_COMMIT`).
# Security guarantees before touching the player's home directory:
#   - Verifies chunk sequence order and full SHA-256 checksum of the reassembled `.tar.gz`.
#   - Rejects absolute paths or `..` traversal in tar headers.
#   - Extracts as unprivileged UID 1000 (`$ACTIVE_USER`) into a staging directory.
#   - Rejects any extracted symlink whose target escapes the unpacked `entrada/` root.

expected_chunks=0
expected_sha256=""
next_seq=0

# Initializes a chunked restore session after validating total chunk count and SHA-256 hex digest.
handle_restore_begin() {
    local total="$1"
    local sha="$2"
    if ! [[ "$total" =~ ^[0-9]+$ ]] || [ "$total" -lt 1 ] || [ "$total" -gt 10000 ]; then
        printf 'RESTORE_ERR invalid_total\n' >&3
        return
    fi
    if ! [[ "$sha" =~ ^[0-9a-fA-F]{64}$ ]]; then
        printf 'RESTORE_ERR invalid_sha256\n' >&3
        return
    fi
    /bin/rm -rf "$RESTORE_DIR"
    /bin/mkdir -p "$RESTORE_DIR"
    : > "$RESTORE_DIR/archive.b64"
    expected_chunks="$total"
    expected_sha256=$(printf '%s' "$sha" | /usr/bin/tr 'A-F' 'a-f')
    next_seq=0
    printf 'RESTORE_READY\n' >&3
}

# Appends one strictly ordered base64 slice (`seq == next_seq`) to the staged archive.
handle_restore_chunk() {
    local seq="$1"
    local payload="$2"
    if [ "$expected_chunks" -eq 0 ] || [ "$seq" != "$next_seq" ]; then
        printf 'RESTORE_ERR bad_seq\n' >&3
        return
    fi
    printf '%s' "$payload" >> "$RESTORE_DIR/archive.b64"
    next_seq=$((next_seq + 1))
    printf 'RESTORE_OK %s\n' "$seq" >&3
}

# Inspects tar archive entries prior to extraction, rejecting absolute paths or `..` segments.
validate_tar_entries() {
    local archive_path="$1"
    local entry=""
    while IFS= read -r entry; do
        [ -z "$entry" ] && continue
        [[ "$entry" == /* ]] && return 1
        case "/$entry/" in
            */../*) return 1 ;;
        esac
    done < <(/bin/tar -ztf "$archive_path" 2>/dev/null)
    return 0
}

# Audits every symlink under `$1` to ensure relative targets stay strictly within `$1`.
validate_unpacked_symlinks() {
    local base_dir="$1"
    local link_path=""
    while IFS= read -r -d '' link_path; do
        local target=""
        target=$(/usr/bin/readlink "$link_path" 2>/dev/null) || return 1
        [ -n "$target" ] || return 1
        [[ "$target" == /* ]] && return 1

        local rel_link="${link_path#"$base_dir"/}"
        local parent_rel=""
        if [[ "$rel_link" == */* ]]; then
            parent_rel="${rel_link%/*}"
        fi
        local depth=0
        if [ -n "$parent_rel" ]; then
            local IFS='/'
            local seg
            for seg in $parent_rel; do
                [ -n "$seg" ] && [ "$seg" != "." ] && depth=$((depth + 1))
            done
        fi
        local IFS='/'
        local tseg
        for tseg in $target; do
            if [ -z "$tseg" ] || [ "$tseg" = "." ]; then
                continue
            fi
            if [ "$tseg" = ".." ]; then
                depth=$((depth - 1))
                [ "$depth" -lt 0 ] && return 1
            else
                depth=$((depth + 1))
            fi
        done
    done < <(/usr/bin/find "$base_dir" -type l -print0 2>/dev/null)
    return 0
}

# Copies a non-symlink optional dotfile from the staging unpack directory, or writes a default fallback.
restore_optional_file() {
    local src="$1"
    local dest="$2"
    local fallback="$3"
    if [ -f "$src" ] && [ ! -L "$src" ]; then
        /bin/cp "$src" "$dest"
    elif [ -n "$fallback" ]; then
        printf '%s\n' "$fallback" > "$dest"
    else
        : > "$dest"
    fi
}

# Decodes, verifies, safely unpacks, and swaps in the restored dungeon + dotfiles, then respawns the player shell.
handle_restore_commit() {
    if [ "$expected_chunks" -eq 0 ] || [ "$next_seq" -ne "$expected_chunks" ]; then
        printf 'RESTORE_ERR incomplete_chunks\n' >&3
        return
    fi

    if ! /bin/base64 -d "$RESTORE_DIR/archive.b64" > "$RESTORE_DIR/archive.tar.gz" 2>/dev/null; then
        printf 'RESTORE_ERR base64_decode_failed\n' >&3
        return
    fi

    local actual_sha
    actual_sha=$(/usr/bin/sha256sum "$RESTORE_DIR/archive.tar.gz" | /usr/bin/awk '{print $1}')
    if [ "$actual_sha" != "$expected_sha256" ]; then
        printf 'RESTORE_ERR sha256_mismatch\n' >&3
        return
    fi

    if ! validate_tar_entries "$RESTORE_DIR/archive.tar.gz"; then
        printf 'RESTORE_ERR unsafe_tar_path\n' >&3
        return
    fi

    /bin/mkdir -p "$RESTORE_DIR/unpack"
    /bin/chown -R 1000:1000 "$RESTORE_DIR"
    if ! /bin/su -s /bin/sh "$ACTIVE_USER" -c "/bin/tar -xzf '$RESTORE_DIR/archive.tar.gz' -C '$RESTORE_DIR/unpack'" 2>/dev/null; then
        printf 'RESTORE_ERR untar_failed\n' >&3
        return
    fi

    local unpacked_entrada=""
    if ! detect_unpacked_entrada unpacked_entrada "$RESTORE_DIR/unpack"; then
        printf 'RESTORE_ERR missing_entrada\n' >&3
        return
    fi

    if ! validate_unpacked_symlinks "$unpacked_entrada"; then
        /bin/rm -rf "$RESTORE_DIR"
        printf 'RESTORE_ERR unsafe_symlink\n' >&3
        return
    fi

    clean_all_game_dirs
    /bin/mkdir -p "$GAME_DIR"
    /bin/mv "$unpacked_entrada" "$ENTRADA"

    restore_optional_file "$RESTORE_DIR/unpack/.bash_history" "$HISTORY_FILE" ""
    restore_optional_file "$RESTORE_DIR/unpack/.bashcrawl_inv" "$INV_FILE" ""
    restore_optional_file "$RESTORE_DIR/unpack/.bashcrawl_pwd" "$PWD_FILE" "$ENTRADA"
    restore_optional_file "$RESTORE_DIR/unpack/.bashcrawl_visited" "$VISITED_FILE" "."

    if [ -f "$RESTORE_DIR/unpack/.bashcrawl_session.env" ] && [ ! -L "$RESTORE_DIR/unpack/.bashcrawl_session.env" ]; then
        /bin/cp "$RESTORE_DIR/unpack/.bashcrawl_session.env" "$SESSION_ENV"
        /bin/cp "$RESTORE_DIR/unpack/.bashcrawl_session.env" "$RESUME_ENV"
    fi

    /bin/chown -hR 1000:1000 "$GAME_DIR" "$HISTORY_FILE" "$SESSION_ENV" "$INV_FILE" "$PWD_FILE" "$VISITED_FILE" 2>/dev/null || true
    [ -f "$RESUME_ENV" ] && /bin/chown -h 1000:1000 "$RESUME_ENV" 2>/dev/null || true

    /bin/rm -rf "$RESTORE_DIR"
    expected_chunks=0
    expected_sha256=""
    next_seq=0

    # Terminate UID 1000 shells so BusyBox init respawns `bashcrawl-login` and applies `.bashcrawl_resume.env`.
    kill_player_processes KILL
    printf 'RESTORE_OK\n' >&3
}
