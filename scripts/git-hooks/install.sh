#!/bin/sh
# Turns the pre-push secret check on for this clone and all its worktrees
# (D161): sh scripts/git-hooks/install.sh, from any worktree. core.hooksPath
# points at a stub in the shared git folder; the stub runs the pushing
# worktree's own scripts/git-hooks/pre-push, so each branch runs the hook of
# its own commit, and a branch without one is refused. Safe to rerun; rerun
# it when the folder moves, since the path is absolute.
set -eu
dir="$(git rev-parse --path-format=absolute --git-common-dir)/wb-hooks"
mkdir -p "$dir"
new=$(mktemp "$dir/pre-push.XXXXXX")   # own temp name: two installs can't collide
cat > "$new" <<'EOF'
#!/bin/sh
# Written by scripts/git-hooks/install.sh (D161); rerun that, never edit this.
hook="$(git rev-parse --show-toplevel)/scripts/git-hooks/pre-push" || exit 1
if [ ! -f "$hook" ] || [ ! -x "$hook" ]; then
    echo "pre-push: $hook is missing or not executable; rebase this branch on main. Nothing was pushed" >&2
    exit 1
fi
exec "$hook" "$@"
EOF
chmod 755 "$new"
mv -f "$new" "$dir/pre-push"
# a core.hooksPath set by something else (any config file) stops running
# here: say so, and keep it in this clone's config (WB-168)
old=$(git config core.hooksPath) || old=""
# (an older copy of this script's own stub, e.g. after a folder move, is
# not kept, so a rerun never overwrites the value saved first)
if [ -n "$old" ] && [ "$old" != "$dir" ]; then
    case $old in
        */.git/wb-hooks) ;;
        *)
            git config wb.previousHooksPath "$old"
            printf '%s\n' "install.sh: replaced core.hooksPath $old; kept in git config wb.previousHooksPath" >&2
            ;;
    esac
fi
git config core.hooksPath "$dir"
echo "pre-push check on: core.hooksPath is $dir"
