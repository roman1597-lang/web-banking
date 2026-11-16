#!/usr/bin/env bash
# Tests the pre-push secret check (D86) with real pushes into throwaway
# bare remotes: each case checks the push's exit, the hook's reason, and
# what the remote holds. Every secret is a fake AWS key made at run time,
# as in CI's canary. Needs git and gitleaks 8.30.1.
# Each case starts from its own copy of one fixture and runs in parallel
# (JOBS=<n>, default: the number of CPUs). Exit 0 only when every case
# passes.
# Run: bash scripts/test-pre-push.sh
# Another copy of the hook (to prove a case fails): HOOKS=<its folder>.
set -euo pipefail

hooks=$(cd "${HOOKS:-$(dirname "$0")/git-hooks}" && pwd)
jobs=${JOBS:-$(nproc)}
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
# No user or system git config: their hooks and settings stay out.
export GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_NOSYSTEM=1
export GIT_AUTHOR_NAME=t GIT_AUTHOR_EMAIL=t@invalid
export GIT_COMMITTER_NAME=t GIT_COMMITTER_EMAIL=t@invalid

# Helpers. A case runs in its own folder, $dir, inside its clone. In a
# case body, never chain setup steps with && on one line: set -e ignores a
# failure in any but the last command of an && list.
# expect <pass|refuse> <case name> <command...>
expect() {
    local want=$1 name=$2 got=pass
    shift 2
    "$@" >"$dir/out" 2>&1 || got=refuse
    if [ "$got" = "$want" ]; then
        echo "ok    $name"
    else
        echo "FAIL  $name: wanted $want, got $got"
        sed 's/^/      /' "$dir/out"
    fi
}
# said <text>: the last push's output names the reason, so a refusal for
# the wrong reason fails the case.
said() { grep -qF "$1" "$dir/out" || echo "FAIL  the hook did not say: $1"; }
# absent <bare repo> <ref>: a refused push must leave nothing behind.
absent() {
    if git -C "$dir/$1" rev-parse -q --verify "$2" >/dev/null; then
        echo "FAIL  $2 reached $1 anyway"
    fi
}
fake_key() { echo "aws_access_key_id = AKIA$(head -c 10 /dev/urandom | base32)"; }
commit_file() { echo "$2" >"$1" && git add "$1" && git commit -qm "$1"; }
# leak_branch <name>: a new branch off main whose one commit holds a key.
leak_branch() {
    git switch -q -c "$1" main && commit_file "$1.txt" "$(fake_key)" && git switch -q main
}
nohook() { git -c core.hooksPath=/dev/null "$@"; }   # setup only
allow_all() { printf '[extend]\nuseDefault = true\n[[allowlists]]\nregexes = [".*"]\n'; }

# Files the cases share; none of them changes after this.
echo "* diff=hide" >"$tmp/conv-attrs"
allow_all >"$tmp/allow.toml"
gl_dir=$(dirname "$(command -v gitleaks)")
no_gl=$(tr ':' '\n' <<<"$PATH" | grep -vxF "$gl_dir" | paste -sd: -)
shim() {   # shim <name> <script body>: a fake gitleaks in its own folder
    mkdir -p "$tmp/shim-$1"
    printf '#!/bin/sh\n%s\n' "$2" >"$tmp/shim-$1/gitleaks"
    chmod +x "$tmp/shim-$1/gitleaks"
}
shim ver '[ "$1" = version ] && echo 8.29.0
exit 0'
shim err 'if [ "$1" = version ]; then echo 8.30.1; exit 0; fi
echo "6:00PM ERR [git] fatal: boom" >&2
exit 0'
shim rc 'if [ "$1" = version ]; then echo 8.30.1; exit 0; fi
exit 3'

# The fixture: origin.git holds main; other.git holds a secret on `side`,
# which the clone knows as other/side; `clean` is a local clean branch.
(
    base=$tmp/base
    git init -q --bare -b main "$base/origin.git"
    git init -q --bare -b main "$base/other.git"
    git init -q -b main "$base/clone"
    cd "$base/clone"
    git config core.hooksPath "$hooks"
    git remote add origin ../origin.git
    git remote add other ../other.git
    commit_file base.txt base
    nohook push -q origin main
    git switch -q -c side main
    commit_file side.txt "$(fake_key)"
    nohook push -q other side
    git fetch -q other
    git switch -q -c clean main
    git branch -q -D side
    commit_file clean.txt "nothing secret"
    git switch -q main
)

# The cases, one function each; the list below sets the order of the report.
c_first_push() {
    rm -rf ../origin.git
    git init -q --bare -b main ../origin.git
    expect pass "first push to an empty remote" git push -q origin main
}
c_clean_branch() {
    expect pass "a clean new branch" git push -q origin clean
    git -C ../origin.git rev-parse -q --verify refs/heads/clean >/dev/null ||
        echo "FAIL  clean branch missing on origin.git"
}
c_delete() {
    nohook push -q origin clean
    expect pass "a branch delete" git push -q origin :clean
    absent origin.git refs/heads/clean
}
# Commits the remote already has are not scanned again: an old secret on
# the remote (pushed with the hook off) blocks neither a clean commit on
# top nor a new branch at a commit the remote holds.
old_secret_on_origin() {
    git switch -q -c old main
    commit_file old.txt "$(fake_key)"
    nohook push -q origin old
}
c_on_top() {
    old_secret_on_origin
    commit_file on-top.txt "nothing secret"
    expect pass "a clean commit on top of a secret the remote has" git push -q origin old
}
c_at_old() {
    old_secret_on_origin
    commit_file on-top.txt "nothing secret"
    nohook push -q origin old
    git branch -q at-old old~1
    expect pass "a new branch at a commit the remote has" git push -q origin at-old
}
c_new_branch() {
    leak_branch leak
    expect refuse "a secret on a new branch" git push -q origin leak
    said "gitleaks found a secret"
    absent origin.git refs/heads/leak
}
c_existing_branch() {
    commit_file leak.txt "$(fake_key)"
    local before
    before=$(git -C ../origin.git rev-parse main)
    expect refuse "a secret on an existing branch" git push -q origin main
    said "gitleaks found a secret"
    [ "$(git -C ../origin.git rev-parse main)" = "$before" ] || echo "FAIL  main on origin.git moved"
}
# Someone else pushes main; this clone never fetches it, then force-pushes
# a secret. The first hook built an invalid range here and let it through.
c_force_push() {
    git clone -q ../origin.git ../peer
    (cd ../peer && commit_file peer.txt peer && nohook push -q origin main)
    local peer_tip
    peer_tip=$(git -C ../origin.git rev-parse main)
    commit_file leak.txt "$(fake_key)"
    expect refuse "a force push over a commit this clone lacks" git push -q --force origin main
    said "gitleaks found a secret"
    [ "$(git -C ../origin.git rev-parse main)" = "$peer_tip" ] || echo "FAIL  main on origin.git moved"
}
# A secret only another remote holds: the first hook skipped every commit a
# remote-tracking ref holds, of any remote.
c_other_remote() {
    expect refuse "a secret that only another remote's branch holds" \
        git push -q origin other/side:refs/heads/copy
    said "gitleaks found a secret"
    absent origin.git refs/heads/copy
}
# Fetch from one repo, push to another: the tips must come from where the
# push goes, or other.git's copy of the secret hides it.
c_pushurl() {
    git remote add split ../other.git
    git config remote.split.pushurl ../origin.git
    expect refuse "a secret the fetch URL has and the push URL lacks" \
        git push -q split other/side:refs/heads/copy
    said "gitleaks found a secret"
    absent origin.git refs/heads/copy
}
# Two push URLs: git runs the hook once per URL; other.git has the secret,
# origin.git does not.
c_two_pushurls() {
    git remote add both ../other.git
    git config --add remote.both.pushurl ../other.git
    git config --add remote.both.pushurl ../origin.git
    expect refuse "a secret one of two push URLs lacks" \
        git push -q both other/side:refs/heads/copy
    said "gitleaks found a secret"
    absent origin.git refs/heads/copy
}
c_url() {
    expect refuse "a secret pushed to a URL, not a remote's name" \
        git push -q ../origin.git other/side:refs/heads/copy
    said "gitleaks found a secret"
    absent origin.git refs/heads/copy
}
# insteadOf sends the hook's ls-remote to other.git, which has the secret,
# while pushInsteadOf keeps the push on origin.git, which lacks it.
c_insteadof() {
    expect refuse "an insteadOf rule that would list another repo" \
        git -c "url.$dir/other.git.insteadOf=$dir/origin.git" \
            -c "url.$dir/origin.git.pushInsteadOf=$dir/origin.git" \
            push -q "$dir/origin.git" other/side:refs/heads/copy
    said "insteadOf rule rewrites"
    absent origin.git refs/heads/copy
}
# A remote section named after the push URL: ls-remote would run
# other.git's upload-pack, while the push to `origin` goes to origin.git.
c_url_section() {
    expect refuse "a remote section named after the push URL" \
        git -c "remote.../origin.git.uploadpack=git-upload-pack ../other.git #" \
            push -q origin other/side:refs/heads/copy
    said "which ls-remote would use"
    absent origin.git refs/heads/copy
}
# A secret that only a merge commit adds: git log shows a merge's diff
# only with -m or --diff-merges.
merge_with_secret() {
    git switch -q -c m1 main
    commit_file m1.txt one
    git switch -q -c m2 main
    commit_file m2.txt two
    git merge -q --no-ff --no-commit m1 >/dev/null 2>&1
    fake_key >merge.txt
    git add merge.txt
    git commit -qm "merge with a secret"
}
c_merge() {
    merge_with_secret
    expect refuse "a secret added in a merge commit" git push -q origin m2
    said "gitleaks found a secret"
    absent origin.git refs/heads/m2
}
# A file .gitattributes marks -diff: git log hides it without --text.
c_attributes() {
    git switch -q -c attr main
    echo "*.secret -diff" >.gitattributes
    git add .gitattributes
    git commit -qm attributes
    commit_file key.secret "$(fake_key)"
    expect refuse "a secret in a file .gitattributes marks -diff" git push -q origin attr
    said "gitleaks found a secret"
    absent origin.git refs/heads/attr
}
# A gitleaks:allow comment on the secret's line: CI ignores such comments.
c_inline_allow() {
    git switch -q -c inline main
    commit_file inline.txt "$(fake_key) # gitleaks:allow"
    expect refuse "a secret with a gitleaks:allow comment" git push -q origin inline
    said "gitleaks found a secret"
    absent origin.git refs/heads/inline
}
c_blob_tag() {
    git tag blobtag "$(fake_key | git hash-object -w --stdin)"
    expect refuse "a tag that points at a blob" git push -q origin refs/tags/blobtag
    said "is not a commit"
    absent origin.git refs/tags/blobtag
}
# A replace ref puts a clean stand-in over the secret commit: git log
# shows the stand-in, the pack sends the real commit.
c_replace() {
    leak_branch swap
    git replace "$(git rev-parse swap)" "$(git rev-parse clean)"
    expect refuse "a secret hidden behind git replace" git push -q origin swap
    said "gitleaks found a secret"
    absent origin.git refs/heads/swap
}
c_grafts() {
    git rev-parse clean >"$(git rev-parse --git-path info/grafts)"
    expect refuse "an info/grafts file" git push -q origin clean
    said "info/grafts rewrites history"
    absent origin.git refs/heads/clean
}
c_env_config() {
    leak_branch l-env
    expect refuse "a secret with GITLEAKS_CONFIG set to an allow-all file" \
        env GITLEAKS_CONFIG="$tmp/allow.toml" git push -q origin l-env
    said "gitleaks found a secret"
    absent origin.git refs/heads/l-env
}
c_toml() {
    leak_branch l-toml
    allow_all >.gitleaks.toml
    expect refuse "an untracked .gitleaks.toml" git push -q origin l-toml
    said ".gitleaks.toml exists"
    absent origin.git refs/heads/l-toml
}
c_ignore() {
    leak_branch l-ignore
    # the real fingerprint of that secret: without the refusal it would hide it
    echo "$(git rev-parse l-ignore):l-ignore.txt:aws-access-token:1" >.gitleaksignore
    expect refuse "an untracked .gitleaksignore" git push -q origin l-ignore
    said ".gitleaksignore exists"
    absent origin.git refs/heads/l-ignore
}
c_allowlist_commit() {
    git switch -q -c allow main
    allow_all >.gitleaks.toml
    git add .gitleaks.toml
    git commit -qm "add an allowlist"
    git rm -q .gitleaks.toml
    git commit -qm "and take it out"
    expect refuse "an allowlist added and removed in the pushed commits" git push -q origin allow
    said "adds or changes a gitleaks allowlist"
    absent origin.git refs/heads/allow
}
# The developer's git config reaches gitleaks' own git log: each of these
# settings blinded it until the hook pinned the diff options.
c_color() {
    leak_branch l-color
    expect refuse "a secret pushed under color.ui=always" \
        git -c color.ui=always -c color.diff=always push -q origin l-color
    said "gitleaks found a secret"
    absent origin.git refs/heads/l-color
}
c_textconv() {
    leak_branch l-conv
    expect refuse "a secret under a textconv that hides it" \
        git -c core.attributesFile="$tmp/conv-attrs" -c diff.hide.textconv=true push -q origin l-conv
    said "gitleaks found a secret"
    absent origin.git refs/heads/l-conv
}
c_combined() {
    merge_with_secret
    git switch -q main
    expect refuse "a merge secret under log.diffMerges=combined" \
        git -c log.diffMerges=combined push -q origin m2
    said "gitleaks found a secret"
    absent origin.git refs/heads/m2
}
c_root() {
    git switch -q --orphan root-leak
    git rm -rqf . >/dev/null 2>&1 || true
    commit_file root.txt "$(fake_key)"
    git switch -q -f main
    expect refuse "a secret in a root commit under log.showRoot=false" \
        git -c log.showRoot=false push -q origin root-leak
    said "gitleaks found a secret"
    absent origin.git refs/heads/root-leak
}
# Diff-header settings: the file names in the diff change shape.
c_noprefix() {
    leak_branch l-pfx
    expect refuse "a secret pushed under diff.noprefix=true" \
        git -c diff.noprefix=true push -q origin l-pfx
    said "gitleaks found a secret"
    absent origin.git refs/heads/l-pfx
}
c_mnemonic() {
    leak_branch l-mnem
    expect refuse "a secret pushed under diff.mnemonicPrefix=true" \
        git -c diff.mnemonicPrefix=true push -q origin l-mnem
    said "gitleaks found a secret"
    absent origin.git refs/heads/l-mnem
}
# Commit-header settings: gitleaks then counts 0 commits, but must still
# find the secret in the diff.
c_log_date() {
    leak_branch l-date
    expect refuse "a secret pushed under log.date=relative" \
        git -c log.date=relative push -q origin l-date
    said "gitleaks found a secret"
    absent origin.git refs/heads/l-date
}
c_pretty() {
    leak_branch l-fmt
    expect refuse "a secret pushed under format.pretty=oneline" \
        git -c format.pretty=oneline push -q origin l-fmt
    said "gitleaks found a secret"
    absent origin.git refs/heads/l-fmt
}
# gitleaks itself: missing, another version, an error it exits 0 on.
c_no_gitleaks() {
    leak_branch l-none
    expect refuse "gitleaks not on PATH" env PATH="$no_gl" git push -q origin l-none
    said "gitleaks not found"
    absent origin.git refs/heads/l-none
}
c_version() {
    leak_branch l-ver
    expect refuse "another gitleaks version" env PATH="$tmp/shim-ver:$no_gl" git push -q origin l-ver
    said "CI runs 8.30.1"
    absent origin.git refs/heads/l-ver
}
c_err_line() {
    leak_branch l-err
    expect refuse "gitleaks logs an error and exits 0" env PATH="$tmp/shim-err:$no_gl" git push -q origin l-err
    said "reported an error"
    absent origin.git refs/heads/l-err
}
c_exit_3() {
    leak_branch l-rc
    expect refuse "gitleaks exits 3, an error, not a leak" env PATH="$tmp/shim-rc:$no_gl" git push -q origin l-rc
    said "gitleaks failed (exit 3)"
    absent origin.git refs/heads/l-rc
}

cases=(first_push clean_branch delete on_top at_old new_branch existing_branch
    force_push other_remote pushurl two_pushurls url insteadof url_section
    merge attributes inline_allow blob_tag replace grafts env_config toml
    ignore allowlist_commit color textconv combined root log_date pretty
    noprefix mnemonic
    no_gitleaks version err_line exit_3)

# run_case <name>: copy the fixture, run the case in it, keep its report.
# The case runs in a subshell with set -e of its own, outside any || or &&
# (which would switch set -e off), so a setup step that fails stops the
# case and counts as a failure; so does a case that reports no check.
run_case() {
    local name=$1 rc
    dir=$tmp/case-$name
    cp -a "$tmp/base" "$dir"
    set +e
    (
        set -e
        cd "$dir/clone"
        "c_$name"
    ) >"$dir.log" 2>&1
    rc=$?
    set -e
    [ "$rc" -eq 0 ] || echo "FAIL  case $name stopped (exit $rc)" >>"$dir.log"
    grep -qE '^(ok|FAIL) ' "$dir.log" || echo "FAIL  case $name reported no check" >>"$dir.log"
}
for name in "${cases[@]}"; do
    while [ "$(jobs -rp | wc -l)" -ge "$jobs" ]; do wait -n || true; done
    run_case "$name" &
done
wait

fails=0
for name in "${cases[@]}"; do
    cat "$tmp/case-$name.log"
    grep -q '^FAIL' "$tmp/case-$name.log" && fails=$((fails + 1))
done
if [ "$fails" -eq 0 ]; then
    echo "all ${#cases[@]} cases passed"
else
    echo "$fails of ${#cases[@]} cases failed"
    exit 1
fi
