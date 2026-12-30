"""只用合成資料測試備份校驗工具（暫存資料夾，測完自動清掉；不碰真備份、不碰手機）。"""
import hashlib, json, os, sys, tempfile, unittest
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from verify_backup import verify, SQLITE_MAGIC

RULES = os.path.join(os.path.dirname(os.path.abspath(__file__)), "rules.json")
FILES = {
    "Library/WebKit/WebsiteData/db.sqlite": SQLITE_MAGIC + b"drafts",
    "Library/WebKit/WebsiteData/db.sqlite-wal": b"\x37\x7f\x06\x82" + b"x" * 20,
    "Library/Application Support/abai-drafts/A.png": b"draft-photo",
    "Documents/abai-layout-projects/p1/img.jpg": b"layout-img",
    "Library/Caches/abai-thumbs/t1.jpg": b"thumb-1",
    "Documents/switch-film/f0001.png": b"frame-1",
    "tmp/abai/live.png": b"live-edit",
}


class T(unittest.TestCase):
    def setUp(self):
        self.d = tempfile.TemporaryDirectory(); r = self.d.name
        self.bk = os.path.join(r, "backup"); self.log = os.path.join(r, "backup.log")
        for p, b in FILES.items():
            f = os.path.join(self.bk, p); os.makedirs(os.path.dirname(f), exist_ok=True); open(f, "wb").write(b)
        self.man = self.write("manifest.json", [{"path": p, "size": len(b)} for p, b in FILES.items()])
        self.hashes = self.write("hashes.json", {p: hashlib.sha256(b).hexdigest() for p, b in FILES.items()})
        self.refs = self.write("refs.json", [{"from": "草稿 1", "path": "Library/Application Support/abai-drafts/A.png"}])
        open(self.log, "w").write("…\n退出碼 0\n")

    def tearDown(self): self.d.cleanup()

    def write(self, name, obj):
        p = os.path.join(self.d.name, name); json.dump(obj, open(p, "w", encoding="utf-8"), ensure_ascii=False); return p

    def run_v(self, **kw):
        a = dict(source_hashes=self.hashes, refs=self.refs); a.update(kw)
        return verify(self.man, self.bk, self.log, RULES, a["source_hashes"], a["refs"])

    def test_clean_pass_and_only_listed_prefixes_excludable(self):
        code, rep = self.run_v()
        self.assertEqual(code, 0, rep["問題"])
        self.assertEqual(sorted(rep["分類"]["可排除清單"]), ["Documents/switch-film/f0001.png", "Library/Caches/abai-thumbs/t1.jpg"])
        self.assertEqual(rep["內容校驗"]["方式"], "兩端雜湊比對")

    def test_incomplete_backup_refused(self):
        open(self.log, "w").write("進行中…\n")
        self.assertEqual(self.run_v()[0], 2)
        os.remove(self.log); self.assertEqual(self.run_v()[0], 2)
        open(self.log, "w").write("退出碼 1\n"); self.assertEqual(self.run_v()[0], 2)

    def test_missing_file(self):
        os.remove(os.path.join(self.bk, "Documents/abai-layout-projects/p1/img.jpg"))
        code, rep = self.run_v(); self.assertEqual(code, 1)
        self.assertTrue(any(q.startswith("漏檔") for q in rep["問題"]))

    def test_same_size_different_content(self):
        open(os.path.join(self.bk, "Library/Application Support/abai-drafts/A.png"), "wb").write(b"DRAFT-PHOTO")
        code, rep = self.run_v(); self.assertEqual(code, 1)
        self.assertTrue(any("內容不符" in q for q in rep["問題"]))

    def test_without_source_hash_never_claims_both_sides(self):
        open(os.path.join(self.bk, "Library/Application Support/abai-drafts/A.png"), "wb").write(b"DRAFT-PHOTO")
        code, rep = self.run_v(source_hashes=None)
        self.assertIn("只比對了大小", rep["內容校驗"]["方式"])
        self.assertIn("僅目標端雜湊", rep["內容校驗"])
        self.assertNotIn("兩端", rep["內容校驗"]["方式"].replace("不能證明兩端內容一致", ""))

    def test_unknown_path(self):
        f = os.path.join(self.bk, "Documents/mystery.bin"); open(f, "wb").write(b"?")
        code, rep = self.run_v(); self.assertEqual(code, 1)
        self.assertTrue(any("未知路徑" in q for q in rep["問題"]))

    def test_external_and_broken_refs(self):
        refs = self.write("r2.json", [{"from": "作品 9", "path": "/private/var/mobile/Media/x.jpg"},
                                      {"from": "草稿 2", "path": "../../etc/x"},
                                      {"from": "草稿 3", "path": "Library/Application Support/abai-drafts/GONE.png"}])
        code, rep = self.run_v(refs=refs); self.assertEqual(code, 1)
        self.assertEqual(sum("外部參照" in q for q in rep["問題"]), 2)
        self.assertEqual(sum("失效參照" in q for q in rep["問題"]), 1)

    def test_referenced_file_blocks_exclusion(self):
        refs = self.write("r3.json", [{"from": "作品 1", "path": "Documents/switch-film/f0001.png"}])
        code, rep = self.run_v(refs=refs)
        self.assertNotIn("Documents/switch-film/f0001.png", rep["分類"]["可排除清單"])

    def test_database_content_blocks_exclusion_regardless_of_name(self):
        open(os.path.join(self.bk, "Library/Caches/abai-thumbs/t1.jpg"), "wb").write(SQLITE_MAGIC[:7])  # 長度不同 → 也會報大小不符
        p = os.path.join(self.bk, "Library/Caches/abai-thumbs/looks-like.jpg"); open(p, "wb").write(SQLITE_MAGIC + b"z")
        man = json.load(open(self.man)); man.append({"path": "Library/Caches/abai-thumbs/looks-like.jpg", "size": len(SQLITE_MAGIC) + 1})
        self.man = self.write("m2.json", man)
        code, rep = self.run_v(source_hashes=None)
        self.assertFalse(any(x.startswith("Library/Caches/abai-thumbs/") for x in rep["分類"]["可排除清單"]))

    def test_unlisted_folders_always_kept(self):
        code, rep = self.run_v()
        for p in ("tmp/abai/live.png", "Library/WebKit/WebsiteData/db.sqlite-wal"):
            self.assertNotIn(p, rep["分類"]["可排除清單"])

    def test_no_refs_means_nothing_excludable(self):
        code, rep = self.run_v(refs=None)
        self.assertEqual(rep["分類"]["可排除"], 0)

    def test_tool_never_writes_into_backup(self):
        before = {os.path.join(d, f): os.stat(os.path.join(d, f)).st_mtime_ns for d, _, fs in os.walk(self.bk) for f in fs}
        self.run_v()
        after = {os.path.join(d, f): os.stat(os.path.join(d, f)).st_mtime_ns for d, _, fs in os.walk(self.bk) for f in fs}
        self.assertEqual(before, after)


if __name__ == "__main__":
    unittest.main(verbosity=1)
