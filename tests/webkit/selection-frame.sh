#!/bin/bash
set -e
cd "$(dirname "$0")/../.."; T="$(mktemp -d)"; trap 'rm -rf "$T"' EXIT
node tests/webkit/selection-frame.gen.mjs "$T/t.html"
swiftc -O tests/webkit/selection-frame.swift -o "$T/m" 2>/dev/null
"$T/m" "$T/t.html"
