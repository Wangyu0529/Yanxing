"""Use only temporary folders, including the mock of iCloud Drive."""
import contextlib
import io
import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import server
from tools import meals, phone_sync as sync


class Exchange(unittest.TestCase):
    def setUp(self):
        stack = contextlib.ExitStack()
        self.addCleanup(stack.close)
        root = Path(stack.enter_context(tempfile.TemporaryDirectory()))
        self.inbox = root / "inbox"
        self.cloud = root / "iCloud"
        self.cloud.mkdir()
        self.source = self.cloud / "手机餐食.json"
        self.out = self.cloud / "燕行结果.json"
        stack.enter_context(patch.object(server, "INBOX", self.inbox))
        stack.enter_context(patch.multiple(sync, INBOX=self.inbox, CLOUD=self.cloud, LOCAL=root / "mac"))
        stack.enter_context(contextlib.redirect_stdout(io.StringIO()))
        self.a, self.b = "a"*32, "b"*32

    def send(self, ids):
        entries = [dict(id=i, date="2026-12-24", slot="午餐", weight=90,
                        desc="文字" if i == self.a else "",
                        image="" if i == self.a else "data:image/jpeg;base64,/9j/2Q==") for i in ids]
        self.source.write_text(json.dumps(dict(type="phone-meals-1", meals=entries, active=ids)))

    def test_roundtrip(self):
        self.assertEqual(sync.packet(False), (None, None))
        self.send([self.a, self.b])
        sync.import_meals()
        sync.import_meals()
        items = list(meals.pending(self.inbox))
        self.assertEqual(len(items), 2)
        self.assertNotIn("weight", items[0])
        self.assertIsNone(items[0]["photo"])
        self.assertTrue(Path(items[1]["photo"]).is_file())
        meals.record(self.a, 550, 20, 410, 710, "估", root=self.inbox)
        sync.export_results()
        self.assertEqual(set(sync.published(self.out)), {self.a})
        self.send([self.b])
        meals.record(self.b, 450, 20, 410, 710, "估", root=self.inbox)
        sync.export_results()
        before = self.out.read_bytes()
        self.assertEqual(sync.published(self.out), server.results([self.a, self.b]))
        self.assertEqual(before, (sync.LOCAL / "Results.json").read_bytes())
        self.send([])
        sync.export_results()
        self.source.unlink()
        meals.record(self.a, 560, 20, 400, 710, "修订", True, self.inbox)
        sync.export_results(existing=True)
        self.assertEqual(before, self.out.read_bytes())
        self.out.unlink()
        sync.export_results(existing=True)
        self.assertEqual(sync.published(self.out)[self.a]["kcal"], 560)
        self.assertFalse(self.source.exists())

    def test_errors(self):
        self.send([self.a, self.a])
        with self.assertRaises(ValueError):
            sync.import_meals()
        self.send([self.a])
        sync.import_meals()
        meals.record(self.a, 550, 20, 410, 710, "估", root=self.inbox)
        self.out.write_text("null")
        with self.assertRaises(ValueError):
            sync.export_results()
        self.assertEqual(self.out.read_text(), "null")
        self.cloud.rename(self.cloud.with_name("unavailable"))
        with self.assertRaises(OSError):
            sync.export_results(existing=True)
        self.assertFalse(self.cloud.exists())
        self.assertEqual(set(sync.published(sync.LOCAL / "Results.json")), {self.a})


if __name__ == "__main__":
    unittest.main()
