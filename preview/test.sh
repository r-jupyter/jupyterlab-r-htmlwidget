#!/usr/bin/env bash
# Runs examples/htmlwidgets.ipynb in JupyterLab with Playwright, on the
# xeus-r kernel (ui-tests/preview).
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../ui-tests"
jlpm install
# PLAYWRIGHT_WITH_DEPS=1 also installs the browser's system libraries, as CI
# needs on Linux.
if [[ -n "${PLAYWRIGHT_WITH_DEPS:-}" ]]; then
    jlpm playwright install chromium --only-shell --with-deps
else
    jlpm playwright install chromium --only-shell
fi
jlpm playwright test --config playwright.preview.config.js "$@"
