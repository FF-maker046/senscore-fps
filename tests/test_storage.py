"""本地手感库回归测试，所有读写只发生在独立临时目录。"""

from __future__ import annotations

import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from backend.storage import LocalStore, StateError


class TestLocalStore(unittest.TestCase):
    def setUp(self) -> None:
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.path = Path(temp.name) / "state.json"
        self.store = LocalStore(self.path)

    def test_profile_and_dpi_remain_in_sync_across_restarts(self) -> None:
        default = self.store.list_profiles()[0]
        added = self.store.add_profile({
            "name": "拉伸测试", "dpi": 1600, "sensitivity": 1.25,
            "m_yaw": 0.0165, "cm_360": 27.71, "res_w": 1280, "res_h": 960,
            "aspect_mode": "4:3_stretched",
        })

        def check_active(profile):
            settings = LocalStore(self.path).get_settings()
            self.assertEqual(settings["active_profile_id"], profile["id"])
            self.assertEqual(settings["dpi"], profile["dpi"])

        check_active(added)
        self.store.activate_profile(default["id"])
        check_active(default)
        self.assertTrue(self.store.delete_profile(default["id"]))
        check_active(added)
        self.assertEqual(LocalStore(self.path).list_profiles(), [added])
        self.assertTrue(self.store.delete_profile(added["id"]))
        self.assertIsNone(LocalStore(self.path).get_settings()["active_profile_id"])

    def test_corrupt_payload_is_preserved_and_previous_state_restored(self) -> None:
        self.store.update_settings({"pad_width_cm": 49})
        previous = self.path.read_bytes()
        self.store.update_settings({"pad_width_cm": 50})
        self.assertEqual(self.store.backup.read_bytes(), previous)
        for broken in (b'{"settings":', b'{"settings": {}, "profiles": [{}]}', b"\xff\xfe"):
            with self.subTest(broken=broken):
                self.path.write_bytes(broken)
                reopened = LocalStore(self.path)
                self.assertEqual(reopened.get_settings()["pad_width_cm"], 49)
                self.assertTrue(reopened.recovery_notice)
                self.assertEqual(self.path.read_bytes(), previous)
                self.assertEqual(reopened.backup.read_bytes(), previous)
                saved = [p.read_bytes() for p in self.path.parent.glob("state.json.corrupt-*")]
                self.assertIn(broken, saved)

    def test_missing_primary_uses_backup_instead_of_defaults(self) -> None:
        self.store.update_settings({"pad_width_cm": 53})
        self.store.update_settings({"pad_width_cm": 42})
        self.path.unlink()
        self.assertEqual(LocalStore(self.path).get_settings()["pad_width_cm"], 53)
        self.assertEqual(self.path.read_bytes(), self.store.backup.read_bytes())

    def test_invalid_primary_and_backup_are_not_reset(self) -> None:
        self.path.write_bytes(b"broken")
        self.store.backup.write_bytes(b"[]")
        with self.assertRaises(StateError):
            self.store.update_settings({"dpi": 1600})
        self.assertEqual(self.path.read_bytes(), b"broken")
        self.assertEqual(self.store.backup.read_bytes(), b"[]")

    def test_temporary_read_error_never_rolls_back(self) -> None:
        self.store.update_settings({"pad_width_cm": 52})
        with patch.object(Path, "read_bytes", side_effect=PermissionError):
            with self.assertRaises(StateError):
                self.store.get_settings()
        self.assertEqual(self.store.get_settings()["pad_width_cm"], 52)
        self.assertIsNone(self.store.recovery_notice)

    def test_failed_replace_leaves_original_and_no_temp_files(self) -> None:
        original = self.path.read_bytes()
        with patch("backend.storage.os.replace", side_effect=PermissionError):
            with self.assertRaises(StateError):
                self.store.update_settings({"pad_width_cm": 55})
        self.assertEqual(self.path.read_bytes(), original)
        self.assertEqual(list(self.path.parent.glob("*.tmp")), [])


if __name__ == "__main__":
    unittest.main()
