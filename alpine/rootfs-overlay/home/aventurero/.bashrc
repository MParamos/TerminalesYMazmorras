[[ $- != *i* ]] && return

export LANG=C.UTF-8
export LC_ALL=C.UTF-8
export TERM="${TERM:-xterm-256color}"
export HISTFILE="$HOME/.bash_history"
export HISTSIZE=2000
export HISTFILESIZE=2000
export HISTTIMEFORMAT="%Y-%m-%d %H:%M:%S "
shopt -s histappend

__BASHCRAWL_ENTRADA="$HOME/terminales y mazmorras/entrada"
__BASHCRAWL_HOST="simulador"

__bashcrawl_refresh_host() {
    local current_host=""
    if [ -r /proc/sys/kernel/hostname ]; then
        IFS= read -r current_host < /proc/sys/kernel/hostname || true
    fi
    if [ -n "$current_host" ]; then
        __BASHCRAWL_HOST="$current_host"
    fi
}

__bashcrawl_do_respawn() {
    local reason="${1:-combate}"
    rm -f "$HOME/.bashcrawl_respawn_needed" "$HOME/.bashcrawl_hp_pending"
    local lost_item=""
    local clean_inv="${I:-}"
    clean_inv="${clean_inv#,}"
    clean_inv="${clean_inv%,}"
    if [ -n "$clean_inv" ]; then
        lost_item="${clean_inv%%,*}"
        if [[ "$clean_inv" == *,* ]]; then
            I="${clean_inv#*,}"
        else
            I=""
        fi
        export I
    fi
    export HP=10
    cd "$__BASHCRAWL_ENTRADA" 2>/dev/null || true
    printf '\n\033[1;31m======================================================================\n'
    printf 'HAS CAÍDO SIN VIDA (HP <= 0) EN: %s\n' "$reason"
    printf '======================================================================\033[0m\n'
    printf '\033[1;33mHas sido rescatado y devuelto a entrada/ con 10 HP (export HP=10).\n'
    printf 'Tus hitos y archivos de la mazmorra siguen intactos.\n'
    if [ -n "$lost_item" ]; then
        printf 'Penalización: en la retirada has perdido "%s" de tu inventario ($I).\n' "$lost_item"
        printf 'Si lo necesitas, vuelve a recogerlo con export.\033[0m\n\n'
    else
        printf 'No llevabas objetos en tu inventario ($I) que perder.\033[0m\n\n'
    fi
}

__bashcrawl_handle_hp_state() {
    if [ -f "$HOME/.bashcrawl_respawn_needed" ]; then
        local reason="combate"
        IFS= read -r reason < "$HOME/.bashcrawl_respawn_needed" 2>/dev/null || true
        __bashcrawl_do_respawn "${reason:-combate}"
        return
    fi

    if [ -f "$HOME/.bashcrawl_hp_pending" ]; then
        local expected="" dmg=""
        IFS=':' read -r expected dmg < "$HOME/.bashcrawl_hp_pending" 2>/dev/null || true
        if [[ "$expected" =~ ^-?[0-9]+$ ]]; then
            local cur_hp="${HP:-0}"
            [[ "$cur_hp" =~ ^-?[0-9]+$ ]] || cur_hp=0
            if [ "$cur_hp" -le "$expected" ]; then
                rm -f "$HOME/.bashcrawl_hp_pending"
                if [ "$cur_hp" -le 0 ]; then
                    __bashcrawl_do_respawn "agotar tus puntos de vida"
                    return
                fi
            else
                printf '\033[1;33m[HP pendiente]\033[0m Resta el daño recibido (\033[1mlet "HP=HP-%s"\033[0m -> HP <= %s) antes del próximo combate.\n' "${dmg:-5}" "$expected"
            fi
        else
            rm -f "$HOME/.bashcrawl_hp_pending"
        fi
    elif [ -n "${HP:-}" ] && [[ "$HP" =~ ^-?[0-9]+$ ]] && [ "$HP" -le 0 ]; then
        __bashcrawl_do_respawn "bajar tu HP a 0"
    fi
}

__bashcrawl_sync_state() {
    history -a
    __bashcrawl_refresh_host
    __bashcrawl_handle_hp_state
    local phys_pwd
    phys_pwd=$(pwd -P 2>/dev/null || printf '%s' "$PWD")
    printf 'SAVED_PWD=%q\nI=%q\nHP=%q\n' "$PWD" "${I:-}" "${HP:-}" > "$HOME/.bashcrawl_session.env"
    printf '%s\n' "${I:-}" > "$HOME/.bashcrawl_inv"
    printf '%s\n' "$phys_pwd" > "$HOME/.bashcrawl_pwd"
    local rel=""
    if [ "$phys_pwd" = "$__BASHCRAWL_ENTRADA" ]; then
        rel="."
    elif [[ "$phys_pwd" == "$__BASHCRAWL_ENTRADA/"* ]]; then
        rel="${phys_pwd#"$__BASHCRAWL_ENTRADA"/}"
    fi
    if [ -n "$rel" ]; then
        touch "$HOME/.bashcrawl_visited" 2>/dev/null || true
        if ! /bin/grep -Fxq "$rel" "$HOME/.bashcrawl_visited" 2>/dev/null; then
            printf '%s\n' "$rel" >> "$HOME/.bashcrawl_visited"
        fi
    fi
}

__bashcrawl_refresh_host
PROMPT_COMMAND='__bashcrawl_sync_state'
PS1='\[\e[1;32m\]\u@${__BASHCRAWL_HOST}\[\e[0m\]:\[\e[1;34m\]\w\[\e[0m\]\$ '

if [ -f "$HOME/.bashcrawl_resume.env" ]; then
    . "$HOME/.bashcrawl_resume.env"
    export I HP
    rm -f "$HOME/.bashcrawl_resume.env"
    TARGET_PWD="${SAVED_PWD:-}"
    if [ -n "$TARGET_PWD" ] && [ ! -d "$TARGET_PWD" ]; then
        case "$TARGET_PWD" in
            */"terminales y mazmorras"/entrada)
                TARGET_PWD="$__BASHCRAWL_ENTRADA"
                ;;
            */"terminales y mazmorras"/entrada/*)
                TARGET_PWD="$__BASHCRAWL_ENTRADA/${TARGET_PWD#*/terminales y mazmorras/entrada/}"
                ;;
            */bashcrawl/entrada)
                TARGET_PWD="$__BASHCRAWL_ENTRADA"
                ;;
            */bashcrawl/entrada/*)
                TARGET_PWD="$__BASHCRAWL_ENTRADA/${TARGET_PWD#*/bashcrawl/entrada/}"
                ;;
        esac
    fi
    if [ -n "$TARGET_PWD" ] && [ -d "$TARGET_PWD" ]; then
        cd "$TARGET_PWD" || cd "$__BASHCRAWL_ENTRADA"
    else
        cd "$__BASHCRAWL_ENTRADA" || true
    fi
elif [ "$PWD" = "$HOME" ] || [ "$PWD" = "/" ]; then
    cd "$__BASHCRAWL_ENTRADA" || true
fi
__bashcrawl_sync_state
