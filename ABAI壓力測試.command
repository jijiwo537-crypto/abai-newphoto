#!/bin/bash
# 舊的入口：改成跑「ABAI專業測試」3 輪（同一套重複做，比較每輪開始時的記憶體，看會不會越用越吃）。說明見那個檔案。
exec bash "$(cd "$(dirname "$0")" && pwd -P)/ABAI專業測試.command" "${1:-3}"
