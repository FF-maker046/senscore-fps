"""核心数学引擎、CS2 专项算法与 Win32 结构体对齐单元测试。"""

from __future__ import annotations

import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from backend.games_db import BUILTIN_GAMES
from backend.math_engine import (
    analyze_cs2,
    calibrate_true_dpi,
    calibrate_unknown_game,
    convert_sensitivity,
    psa_base_from_pad,
    psa_compute_round,
    psa_next_base,
)
from backend.raw_input import SIZEOF_RAWINPUTHEADER, SIZEOF_RAWMOUSE


class TestMathEngine(unittest.TestCase):
    def test_cs2_basic_800_1(self) -> None:
        res = analyze_cs2(dpi=800, sensitivity=1.0, zoom_mode="mdh_0")
        self.assertAlmostEqual(res["basic"]["edpi"], 800.0, places=4)
        self.assertAlmostEqual(res["basic"]["cm_360"], 51.9545, places=3)
        # AWP 1x 0% MDH 系数必须精确等于 0.818933
        self.assertAlmostEqual(res["zoom_ratio"], 0.818933, places=6)
        self.assertIn("sensitivity 1", res["console_cmd"])
        self.assertIn("zoom_sensitivity_ratio 0.818933", res["console_cmd"])
        self.assertIn("host_writeconfig", res["autoexec_snippet"])

    def test_cs2_43_stretch_myaw_and_pixel_skip(self) -> None:
        res = analyze_cs2(
            dpi=400,
            sensitivity=5.0,
            res_w=1280,
            res_h=960,
            aspect_mode="4:3_stretched",
            monitor_ar=16.0 / 9.0,
        )
        self.assertTrue(res["stretch"]["is_stretched"])
        self.assertAlmostEqual(res["stretch"]["stretch_factor"], 4.0 / 3.0, places=4)
        self.assertAlmostEqual(res["stretch"]["visual_match_m_yaw"], 0.0165, places=4)
        # 400 * 5.0 = 2000 eDPI @ 1280x960 应出现潜在跳格提示
        self.assertGreater(res["pixel_skip"]["pixels_per_count"], 1.0)
        self.assertEqual(res["pixel_skip"]["status"], "warning")

        fine = analyze_cs2(dpi=1600, sensitivity=0.5, res_w=1920, res_h=1080, aspect_mode="16:9")
        self.assertEqual(fine["pixel_skip"]["status"], "excellent")

    def test_cs2_valorant_roundtrip(self) -> None:
        fwd = convert_sensitivity(
            source_game=BUILTIN_GAMES["cs2"],
            target_game=BUILTIN_GAMES["valorant"],
            source_sens=1.0,
            source_dpi=800,
            target_dpi=800,
            match_method="360",
        )
        self.assertAlmostEqual(fwd["target_sensitivity"], 0.022 / 0.07, places=4)
        back = convert_sensitivity(
            source_game=BUILTIN_GAMES["valorant"],
            target_game=BUILTIN_GAMES["cs2"],
            source_sens=fwd["target_metrics"]["sensitivity"],
            source_dpi=800,
            target_dpi=800,
            match_method="360",
        )
        self.assertAlmostEqual(back["target_metrics"]["sensitivity"], 1.0, places=5)

    def test_cross_dpi_and_r6_multiplier(self) -> None:
        r6_02 = convert_sensitivity(
            source_game=BUILTIN_GAMES["cs2"],
            target_game=BUILTIN_GAMES["r6s"],
            source_sens=1.0,
            source_dpi=800,
            target_dpi=1600,
            match_method="360",
            target_mult=0.02,
        )
        r6_002 = convert_sensitivity(
            source_game=BUILTIN_GAMES["cs2"],
            target_game=BUILTIN_GAMES["r6s"],
            source_sens=1.0,
            source_dpi=800,
            target_dpi=1600,
            match_method="360",
            target_mult=0.002,
        )
        self.assertAlmostEqual(r6_02["target_metrics"]["cm_360"], r6_02["source_metrics"]["cm_360"], places=3)
        self.assertAlmostEqual(r6_002["target_metrics"]["sensitivity"], r6_02["target_metrics"]["sensitivity"] * 10.0, places=3)

    def test_mdh_and_mdv_modes(self) -> None:
        for mode in ("mdh_0", "mdh_100", "mdv_100"):
            res = convert_sensitivity(
                source_game=BUILTIN_GAMES["cs2"],
                target_game=BUILTIN_GAMES["apex"],
                source_sens=1.0,
                source_dpi=800,
                target_dpi=800,
                match_method=mode,
                source_fov=90.0,
                target_fov=110.0,
            )
            self.assertGreater(res["target_sensitivity"], 1.0)

    def test_psa_seven_rounds(self) -> None:
        base = psa_base_from_pad(45.0, 800, 0.022)
        # 45cm 恰好一圈 => 914.4 / (45 * 0.022 * 800) = 1.154545...
        self.assertAlmostEqual(base, 914.4 / (45.0 * 0.022 * 800), places=6)
        cur = base
        for idx in range(7):
            rd = psa_compute_round(cur, idx, 800, 0.022)
            self.assertLess(rd["low"]["sensitivity"], rd["high"]["sensitivity"])
            nxt = psa_next_base(cur, idx, "low" if idx % 2 == 0 else "high")
            cur = nxt["next_base"]
            if idx < 6:
                self.assertFalse(nxt["is_finished"])
            else:
                self.assertTrue(nxt["is_finished"])
                self.assertAlmostEqual(nxt["final_sens"], round(cur, 4), places=4)

    def test_calibrate_unknown_game_and_true_dpi(self) -> None:
        # 模拟 Valorant：800 DPI，sens 0.5，360° 计数 = 360 / (0.5 * 0.07) = 10285.714...
        expected_yaw = 0.07
        counts_360 = 360.0 / (0.5 * expected_yaw)
        res_raw = calibrate_unknown_game(
            mode="raw_input",
            current_sens=0.5,
            dpi=800,
            turn_degrees=360.0,
            net_dx=counts_360,
            target_cm_360=51.954545,
            target_dpi=800,
        )
        self.assertAlmostEqual(res_raw["inferred_yaw"], expected_yaw, places=6)
        self.assertAlmostEqual(res_raw["recommended_sens"], 0.314286, places=4)

        res_man = calibrate_unknown_game(
            mode="manual",
            current_sens=1.0,
            dpi=800,
            turn_degrees=180.0,
            measured_cm=25.977272,
            target_cm_360=51.954545,
            target_dpi=800,
        )
        self.assertAlmostEqual(res_man["inferred_yaw"], 0.022, places=6)

        dpi_res = calibrate_true_dpi(nominal_dpi=800, distance_cm=10.0, net_dx=3200, net_dy=0)
        # 10 cm = 3.937008 in => true_dpi = 3200 / 3.937008 ≈ 812.8
        self.assertAlmostEqual(dpi_res["true_dpi"], 812.8, places=1)

    def test_win32_rawinput_struct_sizes(self) -> None:
        if sys.platform == "win32" and sys.maxsize > 2**32:
            self.assertEqual(SIZEOF_RAWINPUTHEADER, 24)
            self.assertEqual(SIZEOF_RAWMOUSE, 24)


if __name__ == "__main__":
    unittest.main()
