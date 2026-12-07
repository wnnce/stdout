#!/usr/bin/env bash
# Lists the test files related to a change, one per line, for `bun test <files...>`.
#
# Usage (from the repository root):
#   related-tests.sh                # uncommitted changes, including untracked files
#   related-tests.sh main...HEAD    # any range `git diff --name-only` accepts
#   related-tests.sh <sha>^!        # a single commit
#
# A test is related when it was changed itself, or when it imports a changed module (by its file
# name, or through a test helper that imports it). The repository-wide convention tests under
# test/ are always listed when source changed. This is a starting point: add tests the change
# affects in ways imports do not show.
set -euo pipefail

if [ $# -gt 0 ]; then
  changed=$(git diff --name-only "$@")
else
  changed=$({ git diff --name-only HEAD; git ls-files --others --exclude-standard; } | sort -u)
fi

tests=$(git ls-files --cached --others --exclude-standard -- '*.test.ts' | grep -v '^e2e/' || true)
helpers=$(git ls-files --cached --others --exclude-standard -- '**/testing.ts' 'test/*.ts' |
  grep -v '\.test\.ts$' || true)

importers() { # importers <module name> <files...>: files importing a path that ends in <module>
  local name=$1
  shift
  [ $# -gt 0 ] && grep -lE -- "from \"[^\"]*/${name}\"" "$@" 2>/dev/null || true
}

{
  for file in $changed; do
    [ -f "$file" ] || continue
    case "$file" in
      *.test.ts)
        case "$file" in e2e/*) ;; *) echo "$file" ;; esac
        ;;
      apps/*.ts | apps/*.tsx | apps/*.astro | packages/*.ts | deploy/*.ts | test/*.ts)
        module=$(basename "${file%.*}")
        # shellcheck disable=SC2086
        importers "$module" $tests
        # shellcheck disable=SC2086
        for helper in $(importers "$module" $helpers); do
          # shellcheck disable=SC2086
          importers "$(basename "${helper%.*}")" $tests
        done
        echo test/architecture.test.ts
        echo test/conventions.test.ts
        ;;
      examples/content/*)
        echo test/content.test.ts
        ;;
    esac
  done
} | sort -u | sed 's#^#./#' # bun test treats only ./-prefixed arguments as paths
