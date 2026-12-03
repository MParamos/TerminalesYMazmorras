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

__bashcrawl_sync_state() {
    history -a
    __bashcrawl_refresh_host
    printf 'SAVED_PWD=%q\nI=%q\nHP=%q\n' "$PWD" "${I:-}" "${HP:-}" > "$HOME/.bashcrawl_session.env"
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
