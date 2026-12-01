#!/bin/sh
# Builds dist/clipcrab-<version>.zip, ready for the Chrome Web Store or for sharing.
# Re-running replaces the zip of the same version with a fresh build.
set -eu
cd "$(dirname "$0")/.."
version=$(sed -n 's/.*"version": *"\([^"]*\)".*/\1/p' manifest.json | head -1)
mkdir -p dist
out="dist/clipcrab-${version}.zip"
tmp="dist/.clipcrab-${version}.building.zip"
zip -r -q "$tmp" manifest.json _locales icons src -x '*.DS_Store'
mv -f "$tmp" "$out"
echo "$out"
