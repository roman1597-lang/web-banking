#!/usr/bin/env bash
# Tests the pre-push secret check (D86) with real pushes into throwaway
# bare remotes: each case checks the push's exit and what the remote holds.
# Every secret is a fake AWS key made at run time, as in CI's canary.
# Needs git and gitleaks 8.30.1. Exit 0 only when every case passes.
# Run: bash scripts/test-pre-push.sh
# Another copy of the hook (to prove a case fails): HOOKS=<its folder>.
set -euo pipefail

hooks=$(cd "${HOOKS:-$(dirname "$0")/git-hooks}" && pwd)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
# No user or system git config: their hooks and settings stay out.
export GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_NOSYSTEM=1
export GIT_AUTHOR_NAME=t GIT_AUTHOR_EMAIL=t@invalid
export GIT_COMMITTER_NAME=t GIT_COMMITTER_EMAIL=t@invalid

fails=0
# expect <pass|refuse> <case name> <command...>: run it in the clone.
expect() {
    local want=$1 name=$2 got=pass
    shift 2
    "$@" >"$tmp/out" 2>&1 || got=refuse
    if [ "$got" = "$want" ]; then
        echo "ok    $name"
    else
        echo "FAIL  $name: wanted $want, got $got"
        sed 's/^/      /' "$tmp/out"
        fails=$((fails + 1))
    fi
}
# said <text>: the last push's output names the reason, so a refusal
# for the wrong reason fails the case.
said() {
    if ! grep -qF "$1" "$tmp/out"; then
        echo "FAIL  the hook did not say: $1"
        fails=$((fails + 1))
    fi
}
# remote_has <bare repo> <ref>: the ref exists there.
remote_has() { git -C "$tmp/$1" rev-parse -q --verify "$2" >/dev/null; }
# absent <bare repo> <ref>: a refused push must leave nothing behind.
absent() {
    if remote_has "$@"; then
        echo "FAIL  $2 reached $1 anyway"
        fails=$((fails + 1))
    fi
}
fake_key() { echo "aws_access_key_id = AKIA$(head -c 10 /dev/urandom | base32)"; }
commit_file() { echo "$2" >"$1" && git add "$1" && git commit -qm "$1"; }
# leak_branch <name>: a new branch off main whose one commit holds a key.
leak_branch() {
    git switch -q -c "$1" main && commit_file "$1.txt" "$(fake_key)" && git switch -q main
}
echo "* diff=hide" >"$tmp/conv-attrs"
allow_all() { printf '[extend]\nuseDefault = true\n[[allowlists]]\nregexes = [".*"]\n'; }

git init -q --bare -b main "$tmp/origin.git"
git init -q --bare -b main "$tmp/other.git"
git init -q -b main "$tmp/clone"
cd "$tmp/clone"
git config core.hooksPath "$hooks"
git remote add origin ../origin.git
git remote add other ../other.git
commit_file base.txt base

expect pass "first push to an empty remote" git push -q origin main

git switch -q -c clean main
commit_file clean.txt "nothing secret"
expect pass "a clean new branch" git push -q origin clean
remote_has origin.git refs/heads/clean || { echo "FAIL  clean branch missing"; fails=$((fails + 1)); }

expect pass "a branch delete" git push -q origin :clean
absent origin.git refs/heads/clean

# Commits the remote already has are not scanned again: an old secret on
# the remote (pushed with the hook off) blocks neither a clean commit on
# top nor a new branch at a commit the remote holds.
git switch -q -c old main
commit_file old.txt "$(fake_key)"
git -c core.hooksPath=/dev/null push -q origin old   # setup, hook off
commit_file on-top.txt "nothing secret"
expect pass "a clean commit on top of a secret the remote has" git push -q origin old
git branch -q at-old old~1
expect pass "a new branch at a commit the remote has" git push -q origin at-old
git switch -q main

git switch -q -c leak main
commit_file leak.txt "$(fake_key)"
expect refuse "a secret on a new branch" git push -q origin leak
said "gitleaks found a secret"
absent origin.git refs/heads/leak

git switch -q main
commit_file leak2.txt "$(fake_key)"
expect refuse "a secret on an existing branch" git push -q origin main
git reset -q --hard HEAD~1

# Someone else pushes main; this clone never fetches it, then force-pushes
# a secret. The old hook built an invalid range here and let it through.
git clone -q ../origin.git "$tmp/peer"
(cd "$tmp/peer" && commit_file peer.txt peer && git push -q origin main)
peer_tip=$(git -C "$tmp/origin.git" rev-parse main)
commit_file leak3.txt "$(fake_key)"
expect refuse "a force push over a commit this clone lacks" git push -q --force origin main
said "gitleaks found a secret"
[ "$(git -C "$tmp/origin.git" rev-parse main)" = "$peer_tip" ] ||
    { echo "FAIL  main on origin moved"; fails=$((fails + 1)); }
git reset -q --hard HEAD~1

# A secret only another remote holds: the old hook skipped every commit a
# remote-tracking ref holds, of any remote.
git switch -q -c side main
commit_file side.txt "$(fake_key)"
git -c core.hooksPath=/dev/null push -q other side   # setup, hook off
git fetch -q other
git switch -q main
git branch -q -D side
expect refuse "a secret that only another remote's branch holds" \
    git push -q origin other/side:refs/heads/copy
absent origin.git refs/heads/copy

# Fetch from one repo, push to another: the tips must come from where the
# push goes, or other.git's copy of the secret hides it.
git remote add split ../other.git
git config remote.split.pushurl ../origin.git
expect refuse "a secret the fetch URL has and the push URL lacks" \
    git push -q split other/side:refs/heads/split-copy
said "gitleaks found a secret"
absent origin.git refs/heads/split-copy

# Two push URLs: git runs the hook once per URL; other.git has the secret,
# origin.git does not.
git remote add both ../other.git
git config --add remote.both.pushurl ../other.git
git config --add remote.both.pushurl ../origin.git
expect refuse "a secret one of two push URLs lacks" \
    git push -q both other/side:refs/heads/both-copy
absent origin.git refs/heads/both-copy

expect refuse "a secret pushed to a URL, not a remote's name" \
    git push -q ../origin.git other/side:refs/heads/url-copy
absent origin.git refs/heads/url-copy

# insteadOf sends the hook's ls-remote to other.git, which has the secret,
# while pushInsteadOf keeps the push on origin.git, which lacks it.
expect refuse "an insteadOf rule that would list another repo" \
    git -c "url.$tmp/other.git.insteadOf=$tmp/origin.git" \
        -c "url.$tmp/origin.git.pushInsteadOf=$tmp/origin.git" \
        push -q "$tmp/origin.git" other/side:refs/heads/rewrite-copy
said "insteadOf rule rewrites"
absent origin.git refs/heads/rewrite-copy

# A secret that only a merge commit adds (git log shows it only with -m).
git switch -q -c m1 main
commit_file m1.txt one
git switch -q -c m2 main
commit_file m2.txt two
git merge -q --no-ff --no-commit m1 >/dev/null 2>&1
fake_key >merge.txt
git add merge.txt
git commit -qm "merge with a secret"
expect refuse "a secret added in a merge commit" git push -q origin m2
absent origin.git refs/heads/m2
git switch -q main

# A file .gitattributes marks -diff: git log hides it without --text.
git switch -q -c attr main
echo "*.secret -diff" >.gitattributes
git add .gitattributes && git commit -qm attributes
commit_file key.secret "$(fake_key)"
expect refuse "a secret in a file .gitattributes marks -diff" git push -q origin attr
said "gitleaks found a secret"
absent origin.git refs/heads/attr
git switch -q main

# A gitleaks:allow comment on the secret's line: CI ignores such comments.
git switch -q -c inline main
commit_file inline.txt "$(fake_key) # gitleaks:allow"
expect refuse "a secret with a gitleaks:allow comment" git push -q origin inline
said "gitleaks found a secret"
absent origin.git refs/heads/inline
git switch -q main

git tag blobtag "$(fake_key | git hash-object -w --stdin)"
expect refuse "a tag that points at a blob" git push -q origin refs/tags/blobtag
said "is not a commit"
absent origin.git refs/tags/blobtag

# A replace ref puts a clean stand-in over the secret commit: git log
# shows the stand-in, the pack sends the real commit.
git switch -q -c swap main
commit_file swap.txt "$(fake_key)"
git switch -q main
git replace "$(git rev-parse swap)" "$(git rev-parse clean)"
expect refuse "a secret hidden behind git replace" git push -q origin swap
said "gitleaks found a secret"
git replace -d "$(git rev-parse swap)" >/dev/null
absent origin.git refs/heads/swap

echo "$(git rev-parse clean)" >"$(git rev-parse --git-path info/grafts)"
expect refuse "an info/grafts file" git push -q origin clean
said "info/grafts rewrites history"
rm "$(git rev-parse --git-path info/grafts)"

# Each case below gets its own secret branch, so one leak that gets
# through cannot make a later case pass or fail.
allow_all >"$tmp/allow.toml"
leak_branch l-env
expect refuse "a secret with GITLEAKS_CONFIG set to an allow-all file" \
    env GITLEAKS_CONFIG="$tmp/allow.toml" git push -q origin l-env
absent origin.git refs/heads/l-env

leak_branch l-toml
allow_all >.gitleaks.toml
expect refuse "an untracked .gitleaks.toml" git push -q origin l-toml
said ".gitleaks.toml exists"
rm .gitleaks.toml
absent origin.git refs/heads/l-toml

leak_branch l-ignore
# the real fingerprint of that secret: without the refusal it would hide it
echo "$(git rev-parse l-ignore):l-ignore.txt:aws-access-token:1" >.gitleaksignore
expect refuse "an untracked .gitleaksignore" git push -q origin l-ignore
rm .gitleaksignore
absent origin.git refs/heads/l-ignore

git switch -q -c allow main
allow_all >.gitleaks.toml
git add .gitleaks.toml && git commit -qm "add an allowlist"
git rm -q .gitleaks.toml && git commit -qm "and take it out"
expect refuse "an allowlist added and removed in the pushed commits" git push -q origin allow
said "adds or changes a gitleaks allowlist"
absent origin.git refs/heads/allow
git switch -q main

# The developer's git config reaches gitleaks' own git log: each of these
# settings blinded it until the hook pinned the diff options.
leak_branch l-color
expect refuse "a secret pushed under color.ui=always" \
    git -c color.ui=always -c color.diff=always push -q origin l-color
said "gitleaks found a secret"
absent origin.git refs/heads/l-color

leak_branch l-conv
expect refuse "a secret under a textconv that hides it" \
    git -c core.attributesFile="$tmp/conv-attrs" -c diff.hide.textconv=true push -q origin l-conv
said "gitleaks found a secret"
absent origin.git refs/heads/l-conv

expect refuse "a merge secret under log.diffMerges=combined" \
    git -c log.diffMerges=combined push -q origin m2
said "gitleaks found a secret"
absent origin.git refs/heads/m2

git switch -q --orphan root-leak
git rm -rqf . >/dev/null 2>&1 || true
commit_file root.txt "$(fake_key)"
git switch -q -f main
expect refuse "a secret in a root commit under log.showRoot=false" \
    git -c log.showRoot=false push -q origin root-leak
said "gitleaks found a secret"
absent origin.git refs/heads/root-leak

# gitleaks itself: missing, another version, an error it exits 0 on.
gl_dir=$(dirname "$(command -v gitleaks)")
no_gl=$(tr ':' '\n' <<<"$PATH" | grep -vxF "$gl_dir" | paste -sd: -)
leak_branch l-none
expect refuse "gitleaks not on PATH" env PATH="$no_gl" git push -q origin l-none
absent origin.git refs/heads/l-none
mkdir "$tmp/shim"
printf '#!/bin/sh\n[ "$1" = version ] && echo 8.29.0\nexit 0\n' >"$tmp/shim/gitleaks"
chmod +x "$tmp/shim/gitleaks"
leak_branch l-ver
expect refuse "another gitleaks version" env PATH="$tmp/shim:$no_gl" git push -q origin l-ver
said "CI runs 8.30.1"
absent origin.git refs/heads/l-ver
printf '#!/bin/sh\nif [ "$1" = version ]; then echo 8.30.1; exit 0; fi\necho "6:00PM ERR [git] fatal: boom" >&2\nexit 0\n' >"$tmp/shim/gitleaks"
leak_branch l-err
expect refuse "gitleaks logs an error and exits 0" env PATH="$tmp/shim:$no_gl" git push -q origin l-err
said "reported an error"
absent origin.git refs/heads/l-err
printf '#!/bin/sh\nif [ "$1" = version ]; then echo 8.30.1; exit 0; fi\nexit 3\n' >"$tmp/shim/gitleaks"
leak_branch l-rc
expect refuse "gitleaks exits 3, an error, not a leak" env PATH="$tmp/shim:$no_gl" git push -q origin l-rc
said "gitleaks failed (exit 3)"
absent origin.git refs/heads/l-rc

if [ "$fails" -eq 0 ]; then
    echo "all cases passed"
else
    echo "$fails failed"
    exit 1
fi
