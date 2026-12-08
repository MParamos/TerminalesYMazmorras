# Login shell profile for the guest player account.
# Sources `~/.bashrc` so interactive login shells spawned by `bashcrawl-login`
# receive prompt hooks, history persistence, and session-resume logic.
if [ -f "$HOME/.bashrc" ]; then
    . "$HOME/.bashrc"
fi
