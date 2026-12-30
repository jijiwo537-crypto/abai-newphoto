#!/usr/bin/env python3
"""ABAI 備份唯讀校驗工具（只讀，不刪、不改、不還原、不碰手機）。

用法：
  python3 -I verify_backup.py --manifest 手機清單.json --backup 備份資料夾 --done-log 備份紀錄.log
                              [--source-hashes 來源校驗.json] [--refs 引用清單.json] [--rules rules.json] [--out 報告.json]

結果碼：0＝通過；1＝不通過（漏檔、大小不符、內容不符、未知路徑、失效參照…）；2＝拒絕驗收（備份未完成或輸入不完整）。

原則：
- 預設全部保留；只有 rules.json 逐字列出的前綴才可能「可排除」，而且裡面的檔若被引用、或內容是資料庫／WAL，就整個資料夾改回保留。
- 資料庫靠檔案內容開頭判斷（SQLite、WAL 的固定開頭），不靠檔名。
- 來源沒有提供內容校驗時，只能說「大小一致」，報告裡的雜湊標為「僅目標端」，絕不寫成兩端一致。
"""
import argparse, hashlib, json, os, sys

SQLITE_MAGIC = b"SQLite format 3\x00"
WAL_MAGICS = (b"\x37\x7f\x06\x82", b"\x37\x7f\x06\x83")


def load_manifest(path):
    """吃 devicectl `device info files --json-output` 的格式，或簡單的 [{path,size}]。只收檔案、不收資料夾。"""
    d = json.load(open(path, encoding="utf-8"))
    items = d["result"]["files"] if isinstance(d, dict) and "result" in d else d
    out = {}
    for x in items:
        if "relativePath" in x:
            if x.get("resources", {}).get("isDirectory"):
                continue
            out[x["relativePath"]] = int(x["metadata"]["size"])
        else:
            out[x["path"]] = int(x["size"])
    return out


def backup_done(log_path):
    """備份紀錄的最後一行必須是『退出碼 0』才算完成。沒有紀錄、還沒寫結束、非 0 都算未完成。"""
    if not log_path or not os.path.isfile(log_path):
        return False, "找不到備份紀錄"
    lines = [l.strip() for l in open(log_path, encoding="utf-8", errors="replace") if l.strip()]
    if not lines or not lines[-1].startswith("退出碼"):
        return False, "備份還沒結束（紀錄沒有結束碼）"
    if lines[-1] != "退出碼 0":
        return False, "備份程式結束但不是成功：" + lines[-1]
    return True, ""


def sha256(p):
    h = hashlib.sha256()
    with open(p, "rb") as f:
        for b in iter(lambda: f.read(1 << 20), b""):
            h.update(b)
    return h.hexdigest()


def head(p, n=16):
    try:
        with open(p, "rb") as f:
            return f.read(n)
    except OSError:
        return b""


def is_db_content(p):
    h = head(p)
    return h.startswith(SQLITE_MAGIC) or h[:4] in WAL_MAGICS


def walk(root):
    out = {}
    for d, _, fs in os.walk(root):
        for f in fs:
            full = os.path.join(d, f)
            if os.path.islink(full):
                out[os.path.relpath(full, root)] = -1  # 連結一律當未知，不跟隨
                continue
            out[os.path.relpath(full, root)] = os.path.getsize(full)
    return out


def match_prefix(path, rules):
    for r in rules["excludable_prefixes"]:
        if path.startswith(r["prefix"]):
            return r["prefix"]
    return None


def verify(manifest_path, backup, done_log, rules_path, source_hashes=None, refs=None):
    rep = {"結論": None, "問題": [], "分類": {}, "內容校驗": None, "未涵蓋": []}
    ok, why = backup_done(done_log)
    if not ok:
        rep["結論"] = "拒絕驗收"; rep["問題"].append(why); return 2, rep
    if not os.path.isdir(backup):
        rep["結論"] = "拒絕驗收"; rep["問題"].append("備份資料夾不存在"); return 2, rep
    rules = json.load(open(rules_path, encoding="utf-8"))
    src = load_manifest(manifest_path)
    dst = walk(backup)

    missing = sorted(set(src) - set(dst))
    unknown = sorted(set(dst) - set(src))
    size_bad = sorted(p for p in set(src) & set(dst) if src[p] != dst[p])
    for p in missing: rep["問題"].append(f"漏檔：{p}")
    for p in unknown: rep["問題"].append(f"未知路徑（清單裡沒有）：{p}")
    for p in size_bad: rep["問題"].append(f"大小不符：{p}（來源 {src[p]}，備份 {dst[p]}）")

    # 內容校驗：只有來源提供雜湊時才比；否則明說只比了大小
    present = sorted(set(src) & set(dst))
    if source_hashes:
        sh = json.load(open(source_hashes, encoding="utf-8"))
        bad, nohash = [], []
        for p in present:
            if p not in sh: nohash.append(p); continue
            if sha256(os.path.join(backup, p)) != sh[p]: bad.append(p)
        for p in bad: rep["問題"].append(f"內容不符（大小相同但雜湊不同）：{p}")
        for p in nohash: rep["問題"].append(f"來源沒有這個檔的內容校驗：{p}")
        rep["內容校驗"] = {"方式": "兩端雜湊比對", "比對檔數": len(present) - len(nohash), "不符": len(bad)}
    else:
        rep["內容校驗"] = {"方式": "來源沒有內容校驗，只比對了大小；下面雜湊僅目標端，不能證明兩端內容一致",
                         "僅目標端雜湊": {p: sha256(os.path.join(backup, p)) for p in present}}

    # 引用：每一筆都要落在容器內、而且備份裡真的有
    referenced = set()
    if refs:
        for r in json.load(open(refs, encoding="utf-8")):
            p = r["path"]
            if os.path.isabs(p) or p.startswith("file:") or ".." in p.split("/"):
                rep["問題"].append(f"外部參照（指到容器外）：{r.get('from','?')} → {p}"); continue
            if p not in src or p not in dst:
                rep["問題"].append(f"失效參照（檔案不存在）：{r.get('from','?')} → {p}"); continue
            referenced.add(p)
    else:
        rep["未涵蓋"].append("沒有提供草稿／作品引用清單：任何前綴都不能判為可排除")

    # 分類：預設保留
    blocked = set()
    for p in present:
        pre = match_prefix(p, rules)
        if pre and (p in referenced or is_db_content(os.path.join(backup, p))):
            blocked.add(pre)
    keep, excl = [], []
    for p in present:
        pre = match_prefix(p, rules)
        if pre and refs and pre not in blocked:
            excl.append(p)
        else:
            keep.append(p)
    for pre in sorted(blocked):
        rep["問題"].append(f"可排除前綴裡有被引用或資料庫內容的檔，整個改回保留：{pre}")
    rep["分類"] = {"保留": len(keep), "可排除": len(excl),
                 "可排除位元組": sum(src[p] for p in excl), "保留位元組": sum(src[p] for p in keep),
                 "可排除清單": excl}
    rep["未涵蓋"].append("App Group 容器不在這份備份範圍")

    hard = [q for q in rep["問題"] if not q.startswith("可排除前綴")]
    rep["結論"] = "不通過" if hard else "通過"
    return (1 if hard else 0), rep


def main():
    a = argparse.ArgumentParser()
    a.add_argument("--manifest", required=True); a.add_argument("--backup", required=True)
    a.add_argument("--done-log", required=True)
    a.add_argument("--rules", default=os.path.join(os.path.dirname(os.path.abspath(__file__)), "rules.json"))
    a.add_argument("--source-hashes"); a.add_argument("--refs"); a.add_argument("--out")
    o = a.parse_args()
    code, rep = verify(o.manifest, o.backup, o.done_log, o.rules, o.source_hashes, o.refs)
    s = json.dumps(rep, ensure_ascii=False, indent=1)
    if o.out:
        open(o.out, "w", encoding="utf-8").write(s)
    print(rep["結論"], "；問題", len(rep["問題"]), "項；", rep.get("內容校驗", {}) and rep["內容校驗"]["方式"])
    for q in rep["問題"][:30]: print(" -", q)
    sys.exit(code)


if __name__ == "__main__":
    main()
