[[ $- != *i* ]] && return

export USER=aventurero
export LANG=C.UTF-8
export LC_ALL=C.UTF-8
export TERM="${TERM:-xterm-256color}"
export HISTFILE=/home/aventurero/.bash_history
export HISTSIZE=2000
export HISTFILESIZE=2000
export HISTTIMEFORMAT="%Y-%m-%d %H:%M:%S "
shopt -s histappend

__bashcrawl_sync_state() {
    history -a
    printf 'SAVED_PWD=%q\nI=%q\nHP=%q\n' "$PWD" "${I:-}" "${HP:-}" > /home/aventurero/.bashcrawl_session.env
}

PROMPT_COMMAND='__bashcrawl_sync_state'
PS1='\[\e[1;32m\]aventurero\[\e[0m\]:\[\e[1;34m\]\w\[\e[0m\]\$ '

if [ -f /home/aventurero/.bashcrawl_resume.env ]; then
    . /home/aventurero/.bashcrawl_resume.env
    export I HP
    rm -f /home/aventurero/.bashcrawl_resume.env
    if [ -n "${SAVED_PWD:-}" ] && [ -d "$SAVED_PWD" ]; then
        cd "$SAVED_PWD" || cd /home/aventurero/bashcrawl/entrada
    else
        cd /home/aventurero/bashcrawl/entrada || true
    fi
elif [ "$PWD" = "/home/aventurero" ] || [ "$PWD" = "/" ]; then
    cd /home/aventurero/bashcrawl/entrada || true
fi
