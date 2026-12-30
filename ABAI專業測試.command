#!/bin/bash
# ABAI 專業測試：在接著 Mac 的 iPhone 上，把每個功能、每種情況都實際做一次，最後在桌面產生一份完整報告。
#
# 用法：點兩下就好（預設 1 輪）。想順便做壓力測試（同一套重複做，看會不會越用越吃記憶體）：
#   拖進終端機、後面加輪數，例如 3。
#
# 它會：
#   1. 用「更新到手機.command」把 GitHub main 的最新版裝到手機（不動你本機的 main）
#   2. 跑專業測試：修圖 1200 萬／4800 萬像素、批量 3 張／20 張、人像、仿色、藝術、點陣、
#      創意拼圖（5 張無縫、4800 萬像素、去背 PNG）、編輯裡的拼圖＋整體特效、跨頁拼圖 3／20 張、影片匯出
#      每一項記錄：通過／失敗、花幾秒、過程中最低可用記憶體、成品尺寸與內容檢查
#      App 中途被 iOS 關掉（看起來像「一直被重啟」）時：記下是哪一項、當時剩多少記憶體，接著做下一項
#   3. 草稿實測：批量編輯到一半直接把 App 砍掉（跟往上滑掉一樣），重開檢查照片、調整、復原是不是都回來了
#   4. 收集 App 的測試紀錄、穩定性紀錄、閃退報告，寫成桌面上的「ABAI測試報告-日期」資料夾，
#      報告內容同時複製到剪貼簿：直接貼給 Claude 就好
#
# 跑的時候：手機接著線、保持解鎖、螢幕亮著、不要操作。
set -uo pipefail

REPO="${ABAI_REPO:-$(cd "$(dirname "$0")" && pwd -P)}"   # 桌面捷徑會用 ABAI_REPO 指到專案資料夾

# ── 0. 一定用最新的測試程式：先抓 GitHub main，本機這份跟它不一樣就改用 main 的（用 git show 唯讀取出，不動本機的 main）──
if [ "${ABAI_SELF_UPDATED:-0}" != 1 ] && git -C "$REPO" fetch --quiet origin main 2>/dev/null; then
  TMPD="$(mktemp -d "${TMPDIR:-/tmp}/abai-qa.XXXXXX")"
  if git -C "$REPO" show "origin/main:ABAI專業測試.command" > "$TMPD/ABAI專業測試.command" 2>/dev/null \
     && git -C "$REPO" show "origin/main:更新到手機.command" > "$TMPD/更新到手機.command" 2>/dev/null; then
    if ! cmp -s "$TMPD/ABAI專業測試.command" "$0" || ! cmp -s "$TMPD/更新到手機.command" "$(dirname "$0")/更新到手機.command"; then
      echo "測試程式有新版：改用 GitHub main 的最新版（本機檔案不會被改）"
      chmod +x "$TMPD/"*.command
      ABAI_SELF_UPDATED=1 ABAI_REPO="$REPO" exec bash "$TMPD/ABAI專業測試.command" "$@"
    fi
  fi
fi
export QA_SCRIPT_VERSION="$(git -C "$REPO" log -1 --format='%h %cd' --date=format:'%m/%d %H:%M' origin/main -- ABAI專業測試.command 2>/dev/null || echo '?')"
ROUNDS="${1:-1}"
case "$ROUNDS" in ''|*[!0-9]*) ROUNDS=1 ;; esac
[ "$ROUNDS" -lt 1 ] && ROUNDS=1
[ "$ROUNDS" -gt 10 ] && ROUNDS=10
BUNDLE=${ABAI_BUNDLE:-com.abai.photo}  # 本機手機實際裝的是 com.abai.photo.quality：跑之前要設 ABAI_BUNDLE
STAMP="$(date +%Y%m%d-%H%M)"
OUT="$HOME/Desktop/ABAI測試報告-$STAMP"
# 只跑某幾項（ABAI_ONLY＝項目代號，逗號分隔）、原生路線全開（ABAI_NAT=1）：Claude 在實機上找問題、驗修正用
RUN="pro-$ROUNDS-$(date +%s)${ABAI_NAT:+-nat}${ABAI_ONLY:+:$ABAI_ONLY}"
# 使用者 12/8：每次新增新的報告資料夾時，把桌面上舊的報告資料夾都刪掉（只留這一次的）
[ "${ABAI_KEEP_REPORTS:-0}" = 1 ] || find "$HOME/Desktop" -maxdepth 1 -type d -name 'ABAI測試報告-*' ! -path "$OUT" -exec rm -rf {} + 2>/dev/null
mkdir -p "$OUT"
exec > >(tee "$OUT/過程.txt") 2>&1
export PATH="/opt/homebrew/bin:/usr/local/bin:$HOME/.abai-node/bin:$PATH"
if ! xcodebuild -version >/dev/null 2>&1; then export DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer; fi
say() { echo "[$(date +%H:%M:%S)] $*"; }
fail() { say "✗ $*"; echo "（過程紀錄：$OUT/過程.txt）"; [ -t 0 ] && read -r -p '按 Enter 關閉…' _; exit 1; }
command -v python3 >/dev/null || fail "找不到 python3（安裝 Xcode 的命令列工具：xcode-select --install）"

# ── 1. 找手機 ─────────────────────────────────────────────────────────────
say "測試程式版本：${QA_SCRIPT_VERSION}（GitHub main 上這支程式最後一次修改）"
say "找接著的 iPhone…"
xcrun devicectl list devices --json-output "$OUT/.devices.json" >/dev/null 2>&1 || true
PHONE="${ABAI_PHONE:-}"
if [ -z "$PHONE" ]; then
  PHONE="$(python3 - "$OUT/.devices.json" <<'PY'
import json, sys
try: d = json.load(open(sys.argv[1]))
except Exception: sys.exit(0)
for dev in d.get('result', {}).get('devices', []):
    hw = dev.get('hardwareProperties', {}); cp = dev.get('connectionProperties', {})
    if hw.get('platform') == 'iOS' and hw.get('reality') == 'physical' and cp.get('tunnelState') in ('connected', 'available', None):
        print(hw.get('udid') or dev.get('identifier', '')); break
PY
)"
fi
[ -n "$PHONE" ] || fail "找不到接著的 iPhone：用線接上、解鎖，並在手機上按「信任這部電腦」"
DEVICE_DESC="$(python3 - "$OUT/.devices.json" "$PHONE" <<'PY'
import json, sys
try: d = json.load(open(sys.argv[1]))
except Exception: print(sys.argv[2]); sys.exit(0)
for dev in d.get('result', {}).get('devices', []):
    hw = dev.get('hardwareProperties', {}); dp = dev.get('deviceProperties', {})
    if sys.argv[2] in (hw.get('udid'), dev.get('identifier')):
        print(f"{hw.get('marketingName') or hw.get('productType','iPhone')}（iOS {dp.get('osVersionNumber','?')}）"); break
else: print(sys.argv[2])
PY
)"
say "手機：$DEVICE_DESC"

# ── 2. 裝最新版（失敗就停：手機上的舊版不會被動到）──────────────────────────
if [ "${ABAI_SKIP_INSTALL:-0}" != 1 ]; then
  say "建置並安裝 GitHub main 最新版（約 3～6 分鐘）…"
  ABAI_REPO="$REPO" ABAI_PHONE="$PHONE" ABAI_UPDATE_LOG="$OUT/安裝.txt" bash "$(cd "$(dirname "$0")" && pwd -P)/更新到手機.command" < /dev/null > /dev/null 2>&1 \
    || { echo "── 安裝紀錄的最後幾行 ──"; tail -15 "$OUT/安裝.txt" 2>/dev/null; fail "安裝失敗（上面就是原因；完整紀錄：$OUT/安裝.txt）"; }
  VERSION="$(grep -m1 '版本：' "$OUT/安裝.txt" | sed 's/.*版本：//')"
  say "已安裝：$VERSION"
else
  VERSION="（沿用手機上已安裝的版本）"
fi

# ── 共用：從手機拿 App 的紀錄檔 ─────────────────────────────────────────────
pull() { # pull <手機上 Documents 裡的檔名> <存到哪>
  rm -f "$2"
  # 12/13：devicectl 偶爾整個卡住（實測一次卡 5 分鐘以上）→ 最多等 60 秒，卡住就放棄這次，下一圈再讀
  perl -e 'alarm 60; exec @ARGV' xcrun devicectl device copy from --device "$PHONE" --domain-type appDataContainer --domain-identifier "$BUNDLE" \
    --source "Documents/$1" --destination "$2" >/dev/null 2>&1 || true
  [ -f "$2" ] || : > "$2"
}
app_running() { xcrun devicectl device info processes --device "$PHONE" 2>/dev/null | grep -q '/App.app/App'; }
launch() { xcrun devicectl device process launch --device "$PHONE" --terminate-existing "$BUNDLE" -abaiQA "$1" >/dev/null 2>&1; }
lines() { wc -l < "$1" | tr -d ' '; }

pull abaiqa.log "$OUT/.before.log"; BASE=$(lines "$OUT/.before.log")
pull stability.log "$OUT/.stab-before.log"; SBASE=$(lines "$OUT/.stab-before.log")
START_EPOCH=$(date +%s)
# 12/14 實機：手機上的紀錄檔太長時會被裁短，用「第幾行之後」截取會截到空的（報告說「沒有收到最後的結果」，其實手機都跑完了）。
# 判斷有沒有跑完、做報告都改用每行開頭的時間（手機與 Mac 都對網路時間）
rsince() { awk -v t="$(( START_EPOCH - 5 ))" '($1+0) >= t' "$OUT/abaiqa.log"; }
touch "$OUT/.start"

# ── 真實素材：桌面「ABAI測試素材」裡的 RAW、影片、照片複製到 App 裡（每次都整批重放，檔案多大就花多久）──
ASSETS="${ABAI_ASSETS:-$HOME/Desktop/ABAI測試素材}"
if [ -d "$ASSETS" ]; then
  N=0
  while IFS= read -r -d '' f; do
    name="$(basename "$f")"
    case "$name" in .*) continue ;; esac
    if xcrun devicectl device copy to --device "$PHONE" --domain-type appDataContainer --domain-identifier "$BUNDLE" \
         --source "$f" --destination "Documents/qa-assets/$name" >/dev/null 2>&1; then N=$((N + 1)); else say "⚠️ 素材複製失敗：$name"; fi
  done < <(find "$ASSETS" -maxdepth 1 -type f -print0)
  say "真實素材：已放 $N 個檔到手機（RAW、影片、照片）"
else
  say "（沒有「桌面／ABAI測試素材」資料夾：真實 RAW／影片那幾項會略過）"
fi

# ── 3. 專業測試（每一項做完才換下一項；App 被關掉就接著做）────────────────────
say "開始專業測試：$ROUNDS 輪（每輪約 15～25 分鐘）。手機保持亮著、不要操作。"
launch "$RUN" || fail "App 打不開：確認手機已解鎖、App 已安裝"
LIMIT=$(( START_EPOCH + ROUNDS * 3600 ))
SEEN=0; LAST_CHANGE=$(date +%s); RELAUNCHES=0; TRIES=0
while :; do
  sleep 20
  pull abaiqa.log "$OUT/abaiqa.log"
  # 一直拿不到 App 的紀錄檔：不是 App 的問題，是 Mac 讀不到手機裡的檔案，等下去也沒用
  TRIES=$(( TRIES + 1 ))
  if [ "$TRIES" -ge 6 ] && [ "$(lines "$OUT/abaiqa.log")" -le "$BASE" ] && [ "$SEEN" -eq 0 ]; then
    fail "2 分鐘都讀不到手機上的測試紀錄（xcrun devicectl device copy from 失敗）。確認手機解鎖、App 是用「更新到手機」裝的 Debug 版"
  fi
  NEW=$(( $(lines "$OUT/abaiqa.log") - BASE )); [ "$NEW" -lt 0 ] && NEW=0
  if [ "$NEW" -gt "$SEEN" ]; then
    tail -n +"$(( BASE + SEEN + 1 ))" "$OUT/abaiqa.log" | grep -E '開始：|✅|❌|💥|⏭|進度：|輪開始|專業測試結束|MEMORY WARNING|reloaded' | sed 's/^[0-9.]* //; s/^web: //' | while read -r l; do say "$l"; done
    SEEN=$NEW; LAST_CHANGE=$(date +%s)
  fi
  rsince | grep -q "ABAIQA-SUMMARY .*\"run\":\"$RUN\"" && break
  # 12/12：總結那一行沒抄回來（讀檔剛好讀到一半）也算跑完，不然 5 分鐘後會當成閃退、自己重開 App 再跑一遍
  rsince | grep -q "專業測試結束" && break
  NOW=$(date +%s)
  if [ "$NOW" -gt "$LIMIT" ]; then say "⚠️ 超過時間上限，停止等待"; break; fi
  # 很久沒有新紀錄：App 整個不見了（原生閃退）或卡死 → 重開，測試會從下一項接著做（那一項記成閃退）
  if [ $(( NOW - LAST_CHANGE )) -gt 300 ]; then
    if app_running; then say "⚠️ 5 分鐘沒有任何進度（卡住了），重開 App 接著做"; else say "💥 App 整個不見了（閃退），重開接著做"; fi
    RELAUNCHES=$(( RELAUNCHES + 1 ))
    [ "$RELAUNCHES" -gt 6 ] && { say "⚠️ 重開太多次，停止"; break; }
    launch "$RUN" || true; LAST_CHANGE=$(date +%s)
  fi
done

# ── 4. 草稿實測：編輯到一半把 App 砍掉，再開回來 ──────────────────────────────
if [ -n "${ABAI_ONLY:-}" ]; then say "（只跑指定項目：略過草稿實測）"; else
say "草稿實測：批量編輯 3 張、調到一半直接把 App 砍掉…"
DBASE=$(lines "$OUT/abaiqa.log")
# 12/14 實機：手機上明明 24 秒就寫了「draftprep ready」，Mac 用「第幾行之後」找卻 3 分鐘都沒看到 → 判成準備沒完成。
# 改用每行開頭的時間（手機與 Mac 都對網路時間）：只看草稿實測開始之後寫的行，不受讀檔失敗、行數算錯影響
DSTART=$(( $(date +%s) - 5 ))
dsince() { awk -v t="$DSTART" '($1+0) >= t' "$OUT/abaiqa.log"; }
launch draftprep || true
for _ in $(seq 1 18); do sleep 10; pull abaiqa.log "$OUT/abaiqa.log"; dsince | grep -qE 'draftprep ready|FAILED draftprep' && break; done
if dsince | grep -q 'draftprep ready'; then
  say "已調好、已自動存草稿；現在砍掉 App 再重開"
  launch draftcheck || true   # --terminate-existing：先把 App 砍掉（跟往上滑掉一樣），再重開
  for _ in $(seq 1 18); do sleep 10; pull abaiqa.log "$OUT/abaiqa.log"; dsince | grep -qE '"scenario":"draft"|FAILED draftcheck' && break; done
else
  say "❌ 草稿實測的準備步驟沒有完成"
fi
fi

# ── 5. 收集：穩定性紀錄、閃退報告 ────────────────────────────────────────────
pull stability.log "$OUT/stability.log"
tail -n +"$(( SBASE + 1 ))" "$OUT/stability.log" > "$OUT/穩定性紀錄（這次）.txt" 2>/dev/null || true
mkdir -p "$OUT/閃退報告"
find "$HOME/Library/Logs/CrashReporter/MobileDevice" -type f \( -name 'App*.ips' -o -name 'App*.crash' -o -name 'JetsamEvent*.ips' -o -name 'com.apple.WebKit*.ips' -o -name '*WebContent*.ips' \) -newer "$OUT/.start" -exec cp {} "$OUT/閃退報告/" \; 2>/dev/null || true
# 12/8 晚（使用者同意）：Mac 上那個資料夾只有 Xcode／Finder 同步過才會有，平常是空的。直接從手機的系統當機紀錄抓：
# App、WebKit 各程序（網頁、GPU、網路）、記憶體紀錄（JetsamEvent），只抓這次測試開始之後的（看檔名裡的時間）
SINCE=$(date -r "$START_EPOCH" +%Y-%m-%d-%H%M%S)
xcrun devicectl device info files --device "$PHONE" --domain-type systemCrashLogs 2>/dev/null \
  | awk '{print $1}' | grep -E '^(Retired/)?(App|com\.apple\.WebKit|JetsamEvent)[^ ]*-[0-9]{4}-[0-9]{2}-[0-9]{2}-[0-9]{6}[^ ]*\.ips$' \
  | while read -r f; do
      ts=$(echo "$f" | grep -oE '[0-9]{4}-[0-9]{2}-[0-9]{2}-[0-9]{6}' | head -1)
      [[ "$ts" > "$SINCE" ]] || continue
      xcrun devicectl device copy from --device "$PHONE" --domain-type systemCrashLogs --source "$f" \
        --destination "$OUT/閃退報告/$(basename "$f")" >/dev/null 2>&1 || true
    done
rsince > "$OUT/測試紀錄（這次）.txt"

# ── 6. 報告 ─────────────────────────────────────────────────────────────────
python3 - "$OUT" "$DEVICE_DESC" "$VERSION" "$ROUNDS" "$RUN" "$START_EPOCH" <<'PY'
import json, os, re, sys, time
out, device, version, rounds, run, start = sys.argv[1:7]
log = open(os.path.join(out, '測試紀錄（這次）.txt'), encoding='utf-8', errors='replace').read().splitlines()
stab = open(os.path.join(out, '穩定性紀錄（這次）.txt'), encoding='utf-8', errors='replace').read().splitlines() if os.path.exists(os.path.join(out, '穩定性紀錄（這次）.txt')) else []
def summary(pred):
    for l in reversed(log):
        i = l.find('ABAIQA-SUMMARY ')
        if i >= 0:
            try:
                j = json.loads(l[i + 15:])
                if pred(j): return j
            except Exception: pass
    return None
pro = summary(lambda j: j.get('run') == run)
draft = summary(lambda j: j.get('scenario') == 'draft')
crashes = sorted(os.listdir(os.path.join(out, '閃退報告'))) if os.path.isdir(os.path.join(out, '閃退報告')) else []
memwarn = sum(1 for l in log if 'MEMORY WARNING' in l)
reloads = sum(1 for l in log if 'reloaded (WebContent' in l)
R = []
R.append('ABAI 專業測試報告')
R.append(f'時間：{time.strftime("%Y-%m-%d %H:%M", time.localtime(int(start)))}，花了 {int((time.time() - int(start)) / 60)} 分鐘')
R.append(f'手機：{device}')
R.append(f'版本：{version}')
R.append(f'測試程式：{os.environ.get("QA_SCRIPT_VERSION", "?")}')
R.append(f'輪數：{rounds}')
R.append('')
bad = []
if not pro:
    R.append('❌ 專業測試沒有跑完（沒有收到最後的結果）。下面是最後收到的紀錄：')
    R += ['  ' + re.sub(r'^[0-9.]+ (web: )?', '', l)[:200] for l in log[-25:]]
else:
    res = pro.get('results', [])
    bad = [r for r in res if not r.get('ok')]
    R.append(f'總結：{len(res)} 項，✅ {len(res) - len(bad)} 項通過，❌ {len(bad)} 項沒過（其中 💥 閃退 {pro.get("crashes", 0)} 次）')
    R.append(f'記憶體：開始時可用 {pro.get("startMB")}MB → 結束時 {pro.get("endMB")}MB；每輪開始：' + '、'.join(f'第{k}輪 {v}MB' for k, v in sorted(pro.get('roundMem', {}).items(), key=lambda x: int(x[0]))))
    R.append(f'系統記憶體警告 {memwarn} 次；網頁程序被 iOS 關掉後重新載入 {reloads} 次')
    R.append('')
    R.append('── 每個功能、每種情況 ──')
    for r in res:
        mark = '💥' if r.get('crash') else ('⏭' if r.get('skipped') else ('✅' if r.get('ok') else '❌'))
        mem = f'｜網頁畫布最高 {r["canvasMB"]}MB、回主頁後 {r.get("canvasAfterMB", "?")}MB' if r.get('canvasMB') is not None else ''
        R.append(f'{mark} {r.get("name")}（第 {r.get("round")} 輪）｜{r.get("sec", "?")} 秒{mem}｜App 程序可用記憶體最低 {r.get("minMB", "?")}MB')
        R.append(f'     {r.get("detail", "")}')
R.append('')
R.append('── 草稿實測（編輯到一半把 App 砍掉再開回來）──')
if draft:
    for r in draft.get('results', []):
        R.append(f'{"✅" if r.get("ok") else "❌"} {r.get("name")}｜{r.get("detail", "")}')
        if not r.get('ok'): bad.append(r)
elif os.environ.get('ABAI_ONLY'):
    R.append('⏭ 只跑指定項目：這次略過（不算沒過）')
else:
    R.append('❌ 沒有完成（看「測試紀錄（這次）.txt」最後幾行）')
    bad.append({'name': '草稿實測'})
R.append('')
R.append('── 閃退報告（iOS 系統產生的）──')
def crash_line(name):
    # 系統當機報告：第一行是標頭 JSON、後面是內文 JSON。摘出程序、例外、終止原因、附加訊息（WebKit 的斷言訊息常在這裡）
    try:
        raw = open(os.path.join(out, '閃退報告', name), encoding='utf-8', errors='replace').read()
        head, _, body = raw.partition('\n')
        b = json.loads(body) if body.strip().startswith('{') else {}
        if not b: return f'{name}（記憶體紀錄或格式看不懂，完整檔在資料夾裡）'
        ex = b.get('exception', {}); te = b.get('termination', {})
        asi = '；'.join(' '.join(v) if isinstance(v, list) else str(v) for v in (b.get('asi') or {}).values())[:400]
        th = b.get('threads', []); ft = b.get('faultingThread', 0)
        frames = th[ft].get('frames', [])[:8] if ft < len(th) else []
        imgs = b.get('usedImages', [])
        fr = ' ← '.join(f"{(imgs[f['imageIndex']].get('name') if f.get('imageIndex', -1) < len(imgs) else '?')}:{f.get('symbol', hex(f.get('imageOffset', 0)))}" for f in frames)
        return f"{name}｜程序 {b.get('procName')}｜例外 {ex.get('type')} {ex.get('signal', '')}｜終止 {te.get('indicator', '')} {te.get('namespace', '')}｜{asi}｜當掉的地方：{fr}"
    except Exception as e:
        return f'{name}（讀不懂：{e}）'
R += [f'  {crash_line(c)}' for c in crashes] or ['  沒有']
warn = [l for l in stab if '⚠️' in l or '🧾' in l or '網頁錯誤' in l]
R.append('')
R.append('── 穩定性紀錄裡的警告（這次測試期間）──')
R += [f'  {l[:3000] if "🧾" in l else l[:220]}' for l in warn[-40:]] or ['  沒有']
R.append('')
R.append('結論：' + ('全部通過，沒有閃退。' if not bad and not crashes else f'有 {len(bad)} 項需要處理' + ('，而且有系統閃退報告' if crashes else '') + '。請把這整份報告貼給 Claude。'))
text = '\n'.join(R)
open(os.path.join(out, '報告.txt'), 'w', encoding='utf-8').write(text)
print(text)
PY
pbcopy < "$OUT/報告.txt" 2>/dev/null && say "報告已複製到剪貼簿：直接貼給 Claude 就好"
# 12/15：閃一下／黑一塊那幾格的畫面（手機 Documents/qa-film）一起抓回來，親眼看是哪裡閃
mkdir -p "$OUT/逐格畫面" && perl -e 'alarm 120; exec @ARGV' xcrun devicectl device copy from --device "$PHONE" --domain-type appDataContainer --domain-identifier "$BUNDLE" \
  --source "Documents/qa-film" --destination "$OUT/逐格畫面" >/dev/null 2>&1 || true
say "完整資料在桌面：${OUT}（報告.txt、測試紀錄、穩定性紀錄、閃退報告、逐格畫面）"
open "$OUT" 2>/dev/null || true
[ -t 0 ] && read -r -p '按 Enter 關閉…' _
exit 0
