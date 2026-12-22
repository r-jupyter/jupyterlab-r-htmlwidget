#!/usr/bin/env bash
# Installs the components of pins.txt into the preview environment, in
# order, from their source at the pinned commit: the xeus-r kernel, R
# packages and JupyterLab extensions. Then the extension from this checkout.
# A component already installed at its commit, with the same R and Python,
# is skipped, so running it again is quick.
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

: "${CONDA_PREFIX:?Run it through pixi: pixi run preview-setup}"
build="$root/.preview/build"
stamps="$CONDA_PREFIX/share/jupyterlab-r-htmlwidget-preview"
mkdir -p "$build" "$stamps"

# What the components are built with: a change rebuilds them.
toolchain="R $(Rscript -e 'cat(format(getRversion()))'), Python $(python -c 'import platform; print(platform.python_version())')"

step() { printf '\n\033[1m== %s\033[0m\n' "$*"; }

# Downloads the source of a repository at a commit, and prints its directory.
fetch() {
    local repo=$1 commit=$2 dir="$build/src/${1//\//-}-$2"
    if [[ ! -d "$dir" ]]; then
        rm -rf "$dir.tmp"
        mkdir -p "$dir.tmp"
        curl -fsSL "https://codeload.github.com/$repo/tar.gz/$commit" |
            tar -xz -C "$dir.tmp" --strip-components 1
        mv "$dir.tmp" "$dir"
    fi
    echo "$dir"
}

install_kernel() {
    local src=$1
    cmake -S "$src" -B "$src/build" -G Ninja \
        -DCMAKE_BUILD_TYPE=Release \
        -DCMAKE_PREFIX_PATH="$CONDA_PREFIX" \
        -DCMAKE_INSTALL_PREFIX="$CONDA_PREFIX" \
        -DCMAKE_INSTALL_LIBDIR=lib
    cmake --build "$src/build" --parallel
    cmake --install "$src/build"
}

install_r() {
    R CMD INSTALL "$1"
}

install_extension() {
    # The environment has JupyterLab and the build tools: no isolated build,
    # and no dependencies from PyPI.
    python -m pip install --no-build-isolation --no-deps --quiet "$1"
}

grep -vE '^\s*(#|$)' "$root/preview/pins.txt" | while read -r kind repo commit _; do
    name="${repo#*/}"
    stamp="$stamps/$name"
    if [[ -f "$stamp" && "$(cat "$stamp")" == "$commit $toolchain" ]]; then
        echo "$name: installed at ${commit:0:7}"
        continue
    fi
    step "$name at ${commit:0:7}"
    src="$(fetch "$repo" "$commit")"
    "install_$kind" "$src"
    echo "$commit $toolchain" > "$stamp"
done

# The extension, from this checkout, in development mode: built each time,
# so that the preview shows the working tree.
step "jupyterlab-r-htmlwidget, from $root"
cd "$root"
jlpm install
jlpm build
if [[ ! -f "$stamps/jupyterlab-r-htmlwidget" ]]; then
    python -m pip install --no-build-isolation --no-deps --quiet -e .
    touch "$stamps/jupyterlab-r-htmlwidget"
fi
jupyter-builder develop . --overwrite

step "Ready: pixi run preview"
