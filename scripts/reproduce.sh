#!/usr/bin/env bash
# Reproduces the test results of this IoTiX release: installs, builds and tests
# every component at the commits this repository pins, the same way CI does.
#
# Usage: scripts/reproduce.sh [component ...]
#   components  iotix-node example-backend iotix-react iotixng (default: all)
#
# Requires Node.js 22.12 or newer with npm, git (unless run from the release's
# full zip) and Google Chrome for the editors' Cypress tests. Prints the
# versions it ran with first, and a summary of every step last.

set -uo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
components=("$@")
[[ ${#components[@]} -gt 0 ]] || components=(iotix-node example-backend iotix-react iotixng)

for component in "${components[@]}"; do
    case "$component" in
        iotix-node|example-backend|iotix-react|iotixng) ;;
        *) echo "Unknown component: $component" >&2; exit 2 ;;
    esac
done

command -v node >/dev/null && command -v npm >/dev/null || { echo "Node.js and npm are required" >&2; exit 1; }
node -e 'const [major, minor] = process.versions.node.split(".").map(Number);
         process.exit(major > 22 || (major === 22 && minor >= 12) ? 0 : 1)' \
    || { echo "Node.js 22.12 or newer is required, found $(node --version)" >&2; exit 1; }

cd "$root"

if [[ -e .git ]]; then
    git submodule update --init --recursive
fi

echo "== Versions"
if [[ -e .git ]]; then
    echo "iotix               $(git describe --tags --always --dirty)  $(git rev-parse HEAD)"
    git submodule status --recursive | sed 's/^/  /'
fi
echo "node                $(node --version)"
echo "npm                 $(npm --version)"
echo "chrome              $( (google-chrome --version || chromium --version) 2>/dev/null || echo 'not found')"
echo "os                  $(uname -srm)"

results=()

step() {
    local name="$1"; shift
    echo
    echo "== $name"
    if "$@"; then
        results+=("PASS  $name")
    else
        results+=("FAIL  $name")
    fi
}

in_dir() {
    local dir="$1"; shift
    (cd "$root/$dir" && "$@")
}

for component in "${components[@]}"; do
    case "$component" in
        iotix-node)
            # npm ci also builds dist/ (postinstall), which example-backend uses.
            step "iotix-node: install and build" in_dir iotix-node npm ci
            step "iotix-node: Mocha tests with c8 coverage" in_dir iotix-node npm run coverage
            ;;
        example-backend)
            [[ -d "$root/iotix-node/dist" ]] || step "iotix-node: install and build" in_dir iotix-node npm ci
            step "example-backend: install" in_dir example-backend npm ci
            step "example-backend: tests (incl. the paper's retention example, Figure 4)" in_dir example-backend npm test
            ;;
        iotix-react)
            step "iotix-react: install" in_dir iotix-react npm run install:all
            step "iotix-react: Cypress component tests" in_dir iotix-react npm run test:component
            step "iotix-react: type-check the specs" in_dir iotix-react npm run typecheck:cypress
            step "iotix-react: library coverage of the component tests" in_dir iotix-react npm run test:coverage
            step "iotix-react: Cypress E2E tests" in_dir iotix-react npm run test:e2e
            ;;
        iotixng)
            step "iotixng: install" in_dir iotixng npm ci
            step "iotixng: Cypress component tests" in_dir iotixng npm run test:component
            step "iotixng: type-check the specs" in_dir iotixng npm run typecheck:cypress
            step "iotixng: library coverage of the component tests" in_dir iotixng npm run test:coverage
            step "iotixng: Cypress E2E tests" in_dir iotixng npm run test:e2e
            ;;
    esac
done

echo
echo "== Summary"
printf '%s\n' "${results[@]}"

! printf '%s\n' "${results[@]}" | grep -q '^FAIL'
