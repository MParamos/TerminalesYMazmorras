#!/bin/bash
# Localización de nombres de salas, ficheros y rutas del jugador para bashcrawl-audit-daemon.
# Delega tablas y prefijos al módulo generado desde shared/gameManifest.ts.

_BASHCRAWL_LOCALES_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=/usr/local/lib/bashcrawl/locales.generated.sh
source "$_BASHCRAWL_LOCALES_DIR/locales.generated.sh"

apply_lang_names() {
    bashcrawl_resolve_lang_names "${ACTIVE_LANG:-es}" ACTIVE_LANG GAME_DIR_NAME ENTRADA_NAME
    printf '%s\n' "$ACTIVE_LANG" > /run/bashcrawl_lang 2>/dev/null || true
}

update_user_paths() {
    apply_lang_names
    HOME_DIR="/home/$ACTIVE_USER"
    GAME_DIR="$HOME_DIR/$GAME_DIR_NAME"
    ENTRADA="$GAME_DIR/$ENTRADA_NAME"
    HISTORY_FILE="$HOME_DIR/.bash_history"
    SESSION_ENV="$HOME_DIR/.bashcrawl_session.env"
    RESUME_ENV="$HOME_DIR/.bashcrawl_resume.env"
    INV_FILE="$HOME_DIR/.bashcrawl_inv"
    PWD_FILE="$HOME_DIR/.bashcrawl_pwd"
    VISITED_FILE="$HOME_DIR/.bashcrawl_visited"
}

clean_all_game_dirs() {
    bashcrawl_clean_all_game_dirs "$HOME_DIR"
}

# Detecta el directorio entrada/entrance/entree dentro de unpack/, actualiza ACTIVE_LANG y rutas,
# y escribe la ruta encontrada en la variable indicada por $1.
detect_unpacked_entrada() {
    local _out_var="$1"
    local unpack_root="$2"
    local detected_lang="" found=""

    if ! bashcrawl_detect_unpacked_entrada detected_lang found "$unpack_root"; then
        return 1
    fi

    ACTIVE_LANG="$detected_lang"
    update_user_paths
    printf -v "$_out_var" '%s' "$found"
    return 0
}

load_easy_locale_names() {
    bashcrawl_load_easy_locale_names "${ACTIVE_LANG:-es}"
}

load_hard_locale_names() {
    bashcrawl_load_hard_locale_names "${ACTIVE_LANG:-es}"
}
