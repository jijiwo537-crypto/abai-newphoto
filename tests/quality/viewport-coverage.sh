#!/bin/bash
set -eu
cd "$(dirname "$0")/../.."
target=$(mktemp -d)
trap 'rm -rf "$target"' EXIT
{
  echo 'import Foundation
import CoreGraphics
enum Projection {'
  sed -n '/static func coveredTransform/,/^    }/p' ios/App/App/NativeCollageLayerPlugin.swift
  sed -n '/static func overscanBounds/,/^    }/p' ios/App/App/NativeCollageLayerPlugin.swift
  sed -n '/static func outerStrips/,/^    }/p' ios/App/App/NativeCollageLayerPlugin.swift
  echo '}'
  cat tests/quality/viewport-coverage.swift
} > "$target/main.swift"
swift "$target/main.swift"
