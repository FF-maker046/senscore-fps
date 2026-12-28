"""FastAPI 全部核心端点集成测试（隔离临时数据文件、零外部依赖）。"""

from __future__ import annotations

import json
import os
import socket
import subprocess
import sys
import tempfile
import threading
import time
import unittest
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

# 必须在导入 backend.server 之前设置隔离环境变量
_TMP_DIR = tempfile.TemporaryDirectory()
os.environ["SENSCORE_DISABLE_RAW_INPUT"] = "1"
os.environ["SENSCORE_DATA_PATH"] = str(Path(_TMP_DIR.name) / "state.json")

import uvicorn  # noqa: E402
from backend.server import app  # noqa: E402


def _free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return int(s.getsockname()[1])


class TestAPI(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.port = _free_port()
        cls.base = f"http://127.0.0.1:{cls.port}"
        cls.opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
        cls.server = uvicorn.Server(
            uvicorn.Config(app, host="127.0.0.1", port=cls.port, log_level="error", access_log=False)
        )
        cls.thread = threading.Thread(target=cls.server.run, daemon=True)
        cls.thread.start()
        deadline = time.time() + 8.0
        while time.time() < deadline:
            try:
                with cls.opener.open(f"{cls.base}/api/health", timeout=1.0) as r:
                    if r.status == 200:
                        return
            except Exception:
                time.sleep(0.1)
        raise RuntimeError("测试服务器未能按时启动")

    @classmethod
    def tearDownClass(cls) -> None:
        cls.server.should_exit = True
        cls.thread.join(timeout=3.0)
        _TMP_DIR.cleanup()

    def _req(self, method: str, path: str, body=None):
        data = json.dumps(body).encode("utf-8") if body is not None else None
        req = urllib.request.Request(
            f"{self.base}{path}",
            data=data,
            method=method,
            headers={"Content-Type": "application/json"},
        )
        with self.opener.open(req, timeout=4.0) as resp:
            ctype = resp.headers.get("Content-Type", "")
            raw = resp.read().decode("utf-8")
            return resp.status, (json.loads(raw) if "application/json" in ctype else raw)

    @unittest.skipUnless(os.environ.get("SENSCORE_UI_TEST") == "1", "可选的 Edge 交互测试")
    def test_ui(self) -> None:
        subprocess.run(
            ["node", str(ROOT / "tests" / "ui_smoke.cjs"), self.base],
            check=True, timeout=100, cwd=ROOT,
        )

    def test_health_and_frontend_index(self) -> None:
        code, data = self._req("GET", "/api/health")
        self.assertEqual(code, 200)
        self.assertTrue(data["ok"])

        code, html = self._req("GET", "/")
        self.assertEqual(code, 200)
        self.assertIn("SensCore", html)

    def test_cs2_analyze_and_cfg_detect(self) -> None:
        code, data = self._req(
            "POST",
            "/api/cs2/analyze",
            {"dpi": 800, "sensitivity": 1.0, "zoom_mode": "mdh_0"},
        )
        self.assertEqual(code, 200)
        self.assertAlmostEqual(data["zoom_ratio"], 0.818933, places=6)
        self.assertEqual(len(data["scopes"]), 7)

        code, cfg = self._req("GET", "/api/cs2/detect-cfg")
        self.assertEqual(code, 200)
        self.assertIn("found", cfg)

    def test_cs2_export_cfg_isolated(self) -> None:
        fake_cfg = Path(_TMP_DIR.name) / "cfg"
        fake_cfg.mkdir(exist_ok=True)
        autoexec = fake_cfg / "autoexec.cfg"
        autoexec.write_text("// keep intact\n", encoding="utf-8")

        code, out = self._req(
            "POST",
            "/api/cs2/export-cfg",
            {"cfg_dir": str(fake_cfg), "sensitivity": 1.25, "zoom_ratio": 0.818933, "m_yaw": 0.022},
        )
        self.assertEqual(code, 200)
        self.assertTrue((fake_cfg / "senscore_cs2.cfg").is_file())
        self.assertEqual(autoexec.read_text(encoding="utf-8"), "// keep intact\n")
        self.assertEqual(out["console_load_cmd"], "exec senscore_cs2")

    def test_convert_and_matrix(self) -> None:
        code, conv = self._req(
            "POST",
            "/api/convert",
            {
                "source_game_id": "cs2",
                "target_game_id": "valorant",
                "source_sens": 1.0,
                "source_dpi": 800,
                "target_dpi": 800,
                "match_method": "360",
            },
        )
        self.assertEqual(code, 200)
        self.assertAlmostEqual(conv["target_sensitivity"], 0.3143, places=3)
        self.assertEqual(conv["step_match"]["sensitivity"], 0.314)

        code, mat = self._req("POST", "/api/convert/matrix", {"cm_360": 51.95, "dpi": 800})
        self.assertEqual(code, 200)
        self.assertGreaterEqual(len(mat["rows"]), 7)

    def test_stretched_profile_uses_current_metrics_and_yaw_in_matrix(self) -> None:
        before = self._req("GET", "/api/profiles")[1]["settings"]
        _, response = self._req("POST", "/api/profiles", {
            "name": "自定义水平系数", "dpi": 1600, "sensitivity": 1.25, "m_yaw": 0.0165,
            "zoom_mode": "mdh_0", "zoom_ratio": 1, "res_w": 1280, "res_h": 960,
            "aspect_mode": "4:3_stretched", "cm_360": 51.95, "edpi": 800,
        })
        profile = response["profile"]
        try:
            self.assertEqual(profile["cm_360"], 27.71)
            self.assertEqual(profile["edpi"], 2000)
            self.assertEqual(profile["zoom_ratio"], 0.818933)
            _, matrix = self._req("POST", "/api/convert/matrix", {
                "cm_360": 914.4 / (2000 * 0.0165), "dpi": 1600, "cs2_m_yaw": 0.0165,
            })
            rows = {row["game_id"]: row for row in matrix["rows"]}
            self.assertAlmostEqual(rows["cs2"]["sensitivity"], 1.25)
            self.assertEqual(rows["cs2"]["yaw"], 0.0165)
            self.assertEqual(rows["quake_source"]["yaw"], 0.022)
        finally:
            self._req("DELETE", f"/api/profiles/{profile['id']}")
        self.assertEqual(self._req("GET", "/api/profiles")[1]["settings"], before)

    def test_bad_inputs_rejected_without_saving(self) -> None:
        for path, payload in (
            ("/api/games/custom", {"name": "    ", "yaw": 0.022}),
            ("/api/games/custom", {"name": "测试", "yaw": 0.022, "processes": 1}),
            ("/api/calibrate/unknown", {
                "mode": "manual", "current_sens": 1, "dpi": 800, "measured_cm": 42,
                "target_cm_360": 45, "target_dpi": 0,
            }),
        ):
            with self.subTest(path=path), self.assertRaises(urllib.error.HTTPError) as error:
                self._req("POST", path, payload)
            self.assertEqual(error.exception.code, 422)
            error.exception.close()

    def test_psa_full_flow(self) -> None:
        code, init_data = self._req("POST", "/api/psa/init", {"mode": "pad", "dpi": 800, "pad_width_cm": 45})
        self.assertEqual(code, 200)
        base = init_data["base_sens"]
        hist = []
        for idx in range(7):
            code, step_data = self._req(
                "POST",
                "/api/psa/step",
                {
                    "base_sens": base,
                    "round_index": idx,
                    "choice": "low" if idx < 3 else "high",
                    "dpi": 800,
                    "m_yaw": 0.022,
                    "history": hist,
                },
            )
            self.assertEqual(code, 200)
            if idx < 6:
                self.assertFalse(step_data["is_finished"])
                base = step_data["base_sens"]
                hist.append({"round": idx + 1})
            else:
                self.assertTrue(step_data["is_finished"])
                self.assertGreater(step_data["final_sens"], 0)

        code, h = self._req("GET", "/api/psa/history")
        self.assertEqual(code, 200)
        self.assertGreaterEqual(len(h["sessions"]), 1)

    def test_custom_game_calibration_and_profiles(self) -> None:
        code, cal = self._req(
            "POST",
            "/api/calibrate/unknown",
            {"mode": "manual", "current_sens": 1.0, "dpi": 800, "turn_degrees": 360, "measured_cm": 40.0, "target_cm_360": 50.0},
        )
        self.assertEqual(code, 200)
        self.assertAlmostEqual(cal["recommended_sens"], 0.8, places=4)

        code, dpi_res = self._req(
            "POST",
            "/api/calibrate/true-dpi",
            {"nominal_dpi": 800, "distance_cm": 10.0, "net_dx": 3150, "net_dy": 0},
        )
        self.assertEqual(code, 200)
        self.assertAlmostEqual(dpi_res["true_dpi"], 800.1, places=1)

        code, created = self._req(
            "POST",
            "/api/games/custom",
            {"name": "测试新游", "yaw": cal["inferred_yaw"], "processes": ["TestGame.exe"]},
        )
        self.assertEqual(code, 200)
        gid = created["game"]["id"]
        code, _ = self._req("DELETE", f"/api/games/custom/{gid}")
        self.assertEqual(code, 200)

        code, prof = self._req(
            "POST",
            "/api/profiles",
            {"name": "测试档位", "dpi": 800, "sensitivity": 1.1, "cm_360": 47.23},
        )
        self.assertEqual(code, 200)
        pid = prof["profile"]["id"]
        code, _ = self._req("PUT", f"/api/profiles/{pid}/activate")
        self.assertEqual(code, 200)
        code, _ = self._req("DELETE", f"/api/profiles/{pid}")
        self.assertEqual(code, 200)

        code, sys_st = self._req("GET", "/api/system/status?dpi=800")
        self.assertEqual(code, 200)
        self.assertIn("games", sys_st)
        self.assertIn("raw_input", sys_st)
        self.assertIn("mouse_env", sys_st)

    def test_v3_edit_game_challenges_and_backup(self) -> None:
        _, created = self._req(
            "POST", "/api/games/custom", {"name": "待编辑游戏", "yaw": 0.025, "processes": ["a.exe"]}
        )
        gid = created["game"]["id"]
        try:
            code, updated = self._req(
                "PUT", f"/api/games/custom/{gid}",
                {"name": "已编辑游戏", "yaw": 0.03, "default_fov": 110, "processes": ["b.exe"]},
            )
            self.assertEqual(code, 200)
            self.assertEqual(updated["game"]["name"], "已编辑游戏")
            self.assertAlmostEqual(updated["game"]["yaw"], 0.03)

            code, chl = self._req("POST", "/api/arena/challenges", {
                "score": 1450, "kills": 12, "accuracy_pct": 66.7, "headshot_pct": 58.3,
                "on_target_pct": 75.0, "avg_ttk_ms": 510, "dpi": 800, "sensitivity": 1.0, "cm_360": 51.95,
            })
            self.assertEqual(code, 200)
            self.assertEqual(chl["records"][0]["score"], 1450)

            code, bundle = self._req("GET", "/api/backup/export")
            self.assertEqual(code, 200)
            self.assertEqual(bundle["schema"], "senscore-backup-v1")
            code, imp = self._req("POST", "/api/backup/import", {"bundle": bundle, "merge": True})
            self.assertEqual(code, 200)
            self.assertGreaterEqual(imp["challenges_count"], 1)
        finally:
            self._req("DELETE", f"/api/games/custom/{gid}")


if __name__ == "__main__":
    unittest.main()
