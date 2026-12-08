#!/bin/bash
# Localized room names, filenames, and player home path management for `bashcrawl-audit-daemon`.
# Delegates lookup tables and legacy prefix handling to the module generated from `shared/gameManifest.ts`.

_BASHCRAWL_LOCALES_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=/usr/local/lib/bashcrawl/locales.generated.sh
source "$_BASHCRAWL_LOCALES_DIR/locales.generated.sh"

# Resolves canonical game/entry directory names for `ACTIVE_LANG` and publishes `/run/bashcrawl_lang`.
apply_lang_names() {
    bashcrawl_resolve_lang_names "${ACTIVE_LANG:-es}" ACTIVE_LANG GAME_DIR_NAME ENTRADA_NAME
    printf '%s\n' "$ACTIVE_LANG" > /run/bashcrawl_lang 2>/dev/null || true
}

# Recomputes all player home, dungeon, history, and session dotfile paths for `ACTIVE_USER`.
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

# Removes all localized game directories under `HOME_DIR` before installing or restoring a dungeon.
clean_all_game_dirs() {
    bashcrawl_clean_all_game_dirs "$HOME_DIR"
}

# Detects the `entrada`/`entrance`/`entree` directory inside `unpack/`, updates `ACTIVE_LANG`
# and derived paths, and stores the located path in the variable named by `$1`.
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

# Loads localized Easy Mode room and filename variables into the caller's scope.
load_easy_locale_names() {
    bashcrawl_load_easy_locale_names "${ACTIVE_LANG:-es}"
}

# Loads localized Hard Mode room, filename, and inventory variables into the caller's scope.
load_hard_locale_names() {
    bashcrawl_load_hard_locale_names "${ACTIVE_LANG:-es}"
}
