#!/bin/bash
# 舊的入口：改成跑「ABAI專業測試」（1 輪）。說明見那個檔案。
exec bash "$(cd "$(dirname "$0")" && pwd -P)/ABAI專業測試.command" "${1:-1}"
