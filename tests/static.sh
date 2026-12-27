#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
mkdir "$1"
cp .nojekyll LICENSE index.html site.css engine.mjs examples.mjs plots.mjs app.mjs report.mjs "$1/"
