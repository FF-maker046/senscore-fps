"""SensCore 核心灵敏度数学引擎（纯函数、严格校验）。"""

from __future__ import annotations

import math
from typing import Any, Dict, List, Optional, Tuple

from backend.games_db import R6S_DEG_PER_UNIT

CM_PER_INCH = 2.54
CS2_DEFAULT_YAW = 0.022
CS2_HIPFIRE_FOV_43 = 90.0
CS2_AWP_1X_FOV_43 = 40.0

PSA_FACTORS: List[Tuple[float, float]] = [
    (0.50, 1.50),
    (0.60, 1.40),
    (0.70, 1.30),
    (0.80, 1.20),
    (0.85, 1.15),
    (0.90, 1.10),
    (0.95, 1.05),
]


def _require_positive(value: float, name: str) -> float:
    val = float(value)
    if not math.isfinite(val) or val <= 0:
        raise ValueError(f"{name} 必须是大于 0 的有效数值")
    return val


def _require_fov(value: float, name: str = "FOV") -> float:
    val = float(value)
    if not math.isfinite(val) or not (1.0 < val < 179.0):
        raise ValueError(f"{name} 必须在 1° ~ 179° 之间")
    return val


def _tan_half(deg: float) -> float:
    return math.tan(math.radians(deg) * 0.5)


def vfov_from_hfov(hfov_deg: float, aspect_ratio: float) -> float:
    """由给定纵横比下的水平 FOV 计算垂直 FOV（度）。"""
    h = _require_fov(hfov_deg, "水平 FOV")
    ar = _require_positive(aspect_ratio, "纵横比")
    return math.degrees(2.0 * math.atan(_tan_half(h) / ar))


def hfov_from_vfov(vfov_deg: float, aspect_ratio: float) -> float:
    """由垂直 FOV 与纵横比计算实际水平 FOV（度）。"""
    v = _require_fov(vfov_deg, "垂直 FOV")
    ar = _require_positive(aspect_ratio, "纵横比")
    return math.degrees(2.0 * math.atan(_tan_half(v) * ar))


def compute_fov_pair(fov_type: str, fov_value: float, aspect_ratio: float) -> Tuple[float, float]:
    """根据游戏 FOV 标定基准计算 (actual_hfov, actual_vfov)。"""
    fv = _require_fov(fov_value, "FOV")
    ar = _require_positive(aspect_ratio, "纵横比")
    if fov_type == "hor_plus_43":
        vfov = vfov_from_hfov(fv, 4.0 / 3.0)
        hfov = hfov_from_vfov(vfov, ar)
    elif fov_type == "hfov_16_9":
        vfov = vfov_from_hfov(fv, 16.0 / 9.0)
        hfov = hfov_from_vfov(vfov, ar)
    elif fov_type == "vfov":
        vfov = fv
        hfov = hfov_from_vfov(vfov, ar)
    else:
        # 未知自定义游戏默认按当前纵横比直接视作水平 FOV
        hfov = fv
        vfov = vfov_from_hfov(hfov, ar)
    return hfov, vfov


def mdh_scale_ratio(base_hfov_deg: float, scoped_hfov_deg: float, match_pct: float = 0.0) -> float:
    """水平视场匹配 (Monitor Distance Horizontal) 灵敏度缩放倍率。

    - match_pct = 0.0: 准星中心切线速度匹配 (0% MDH)
    - match_pct = 1.0: 屏幕水平边缘位移匹配 (100% MDH)
    """
    b = _require_fov(base_hfov_deg, "基础水平 FOV")
    s = _require_fov(scoped_hfov_deg, "目标水平 FOV")
    p = float(match_pct)
    if p <= 0.0:
        return _tan_half(s) / _tan_half(b)
    return math.atan(p * _tan_half(s)) / math.atan(p * _tan_half(b))


def mdv_scale_ratio(base_vfov_deg: float, scoped_vfov_deg: float, match_pct: float = 1.0) -> float:
    """垂直视场匹配 (Monitor Distance Vertical) 灵敏度缩放倍率。"""
    b = _require_fov(base_vfov_deg, "基础垂直 FOV")
    s = _require_fov(scoped_vfov_deg, "目标垂直 FOV")
    p = float(match_pct)
    if p <= 0.0:
        return _tan_half(s) / _tan_half(b)
    return math.atan(p * _tan_half(s)) / math.atan(p * _tan_half(b))


def effective_yaw(
    game: Dict[str, Any],
    m_yaw: Optional[float] = None,
    multiplier_unit: Optional[float] = None,
) -> float:
    """计算指定游戏在当前附加参数下的有效 yaw（度/count）。"""
    if game.get("supports_multiplier_unit"):
        unit = float(multiplier_unit) if multiplier_unit is not None else float(game.get("default_multiplier_unit", 0.02))
        _require_positive(unit, "MultiplierUnit")
        return R6S_DEG_PER_UNIT * unit
    if game.get("supports_m_yaw") and m_yaw is not None:
        return _require_positive(m_yaw, "m_yaw")
    return _require_positive(game["yaw"], "yaw")


def _classify_style(cm_360: float) -> str:
    if cm_360 >= 65.0:
        return "极低敏 · 纯手臂控枪流"
    if cm_360 >= 48.0:
        return "低敏 · 战术手臂流"
    if cm_360 >= 35.0:
        return "中敏 · 全能均衡流"
    if cm_360 >= 25.0:
        return "中高敏 · 灵活拉枪流"
    return "高敏 · 手腕爆发流"


def calc_basic_metrics(sensitivity: float, dpi: float, yaw: float) -> Dict[str, Any]:
    """计算通用灵敏度核心指标。"""
    sens = _require_positive(sensitivity, "灵敏度")
    dpi_v = _require_positive(dpi, "DPI")
    yaw_v = _require_positive(yaw, "yaw")
    deg_per_count = _require_positive(sens * yaw_v, "每计数角度")
    counts_360 = 360.0 / deg_per_count
    in_360 = counts_360 / dpi_v
    cm_360 = _require_positive(in_360 * CM_PER_INCH, "转身距离")
    edpi = _require_positive(sens * dpi_v, "eDPI")
    return {
        "edpi": round(edpi, 2),
        "deg_per_count": round(deg_per_count, 6),
        "counts_360": round(counts_360, 2),
        "in_360": round(in_360, 4),
        "cm_360": round(cm_360, 4),
        "style_label": _classify_style(cm_360),
    }


def _cs2_zoom_ratio_from_mode(
    zoom_mode: str,
    custom_zoom_ratio: float,
    render_ar: float,
) -> float:
    """根据 CS2 开镜匹配模式计算精确的 zoom_sensitivity_ratio。

    “经典 1.0”对应 4:3 基准下的视角倍率。
      引擎实际角度倍率(ratio=1.0) = (fov_43_scoped / 90.0)
      而 0% MDH (tan(scoped/2) / tan(hip/2)) 在 AWP 1x (40°) 下：
      ratio_0mdh = (tan(20°) / tan(45°)) / (40 / 90) = 0.8189330270989551
    """
    if zoom_mode == "mdh_0":
        return (_tan_half(CS2_AWP_1X_FOV_43) / _tan_half(CS2_HIPFIRE_FOV_43)) / (CS2_AWP_1X_FOV_43 / CS2_HIPFIRE_FOV_43)
    if zoom_mode == "classic_1":
        return 1.0
    if zoom_mode == "mdv_100":
        hip_vfov = vfov_from_hfov(CS2_HIPFIRE_FOV_43, 4.0 / 3.0)
        awp_vfov = vfov_from_hfov(CS2_AWP_1X_FOV_43, 4.0 / 3.0)
        exact_scale = mdv_scale_ratio(hip_vfov, awp_vfov, 1.0)
        return exact_scale / (CS2_AWP_1X_FOV_43 / CS2_HIPFIRE_FOV_43)
    if zoom_mode == "mdh_100":
        hip_hfov, _ = compute_fov_pair("hor_plus_43", CS2_HIPFIRE_FOV_43, render_ar)
        awp_hfov, _ = compute_fov_pair("hor_plus_43", CS2_AWP_1X_FOV_43, render_ar)
        exact_scale = mdh_scale_ratio(hip_hfov, awp_hfov, 1.0)
        return exact_scale / (CS2_AWP_1X_FOV_43 / CS2_HIPFIRE_FOV_43)
    return _require_positive(custom_zoom_ratio, "zoom_sensitivity_ratio")


def _build_cs2_scopes_table(
    base_cm_360: float,
    active_zoom_ratio: float,
    render_ar: float,
) -> List[Dict[str, Any]]:
    from backend.games_db import BUILTIN_GAMES

    hip_hfov, hip_vfov = compute_fov_pair("hor_plus_43", CS2_HIPFIRE_FOV_43, render_ar)
    rows: List[Dict[str, Any]] = []
    for scope in BUILTIN_GAMES["cs2"]["scopes"]:
        fov43 = float(scope["fov_43"])
        s_hfov, s_vfov = compute_fov_pair("hor_plus_43", fov43, render_ar)
        engine_base_scale = fov43 / CS2_HIPFIRE_FOV_43
        current_scale = engine_base_scale * active_zoom_ratio
        scoped_cm_360 = base_cm_360 / current_scale
        mdh0_ratio = (_tan_half(fov43) / _tan_half(CS2_HIPFIRE_FOV_43)) / engine_base_scale
        mdv100_ratio = mdv_scale_ratio(hip_vfov, s_vfov, 1.0) / engine_base_scale
        mdh100_ratio = mdh_scale_ratio(hip_hfov, s_hfov, 1.0) / engine_base_scale
        rows.append(
            {
                "id": scope["id"],
                "name": scope["name"],
                "fov_43": fov43,
                "actual_hfov": round(s_hfov, 2),
                "actual_vfov": round(s_vfov, 2),
                "current_scale": round(current_scale, 4),
                "scoped_cm_360": round(scoped_cm_360, 2),
                "mdh_0_ratio": round(mdh0_ratio, 6),
                "mdv_100_ratio": round(mdv100_ratio, 6),
                "mdh_100_ratio": round(mdh100_ratio, 6),
            }
        )
    return rows


def analyze_cs2(
    dpi: float,
    sensitivity: float,
    zoom_ratio: float = 1.0,
    zoom_mode: str = "custom",
    m_yaw: float = 0.022,
    res_w: int = 1920,
    res_h: int = 1080,
    aspect_mode: str = "16:9",
    monitor_ar: float = 16.0 / 9.0,
    pad_width_cm: float = 45.0,
) -> Dict[str, Any]:
    """CS2 深度分析：基础指标、跨 DPI 等价、像素跳格、拉伸 m_yaw、全倍镜与 cfg 片段。"""
    dpi_v = _require_positive(dpi, "DPI")
    sens_v = _require_positive(sensitivity, "sensitivity")
    myaw_v = _require_positive(m_yaw, "m_yaw")
    rw = int(_require_positive(res_w, "分辨率宽度"))
    rh = int(_require_positive(res_h, "分辨率高度"))
    mon_ar = _require_positive(monitor_ar, "显示器纵横比")
    pad_w = _require_positive(pad_width_cm, "鼠标垫宽度")

    render_ar = rw / rh
    is_stretched = ("stretched" in aspect_mode) and (mon_ar > render_ar * 1.01)
    stretch_factor = (mon_ar / render_ar) if is_stretched else 1.0
    visual_match_m_yaw = CS2_DEFAULT_YAW / stretch_factor

    basic = calc_basic_metrics(sens_v, dpi_v, myaw_v)
    # basic 中的数值已按展示精度舍入，后续计算仍使用原始参数。
    deg_per_count = sens_v * myaw_v
    cm_360 = 360.0 / deg_per_count / dpi_v * CM_PER_INCH
    visual_match_cm = cm_360 * myaw_v / visual_match_m_yaw

    active_zoom_ratio = _cs2_zoom_ratio_from_mode(zoom_mode, zoom_ratio, render_ar)
    actual_hfov, actual_vfov = compute_fov_pair("hor_plus_43", CS2_HIPFIRE_FOV_43, render_ar)

    # 像素跳格检测：按实际渲染宽度与水平 FOV 估算屏幕每像素对应视角
    # 使用投影模型（屏幕中心每像素最灵敏）：angle_per_pixel = atan(2 * tan(hfov/2) / res_w)
    deg_per_pixel = math.degrees(math.atan(2.0 * _tan_half(actual_hfov) / rw))
    pixels_per_count = deg_per_count / deg_per_pixel
    counts_per_pixel = deg_per_pixel / deg_per_count

    if pixels_per_count <= 0.5:
        pixel_status = "excellent"
        pixel_label = "极度细腻（零跳格）"
        pixel_advice = f"每次鼠标计数仅移动约 {pixels_per_count:.2f} 像素，远距架枪与微调都非常丝滑。"
    elif pixels_per_count <= 1.0:
        pixel_status = "good"
        pixel_label = "正常细腻（无明显跳格）"
        pixel_advice = f"每次计数移动约 {pixels_per_count:.2f} 像素，实战几乎无像素跳跃。"
    else:
        suggested_dpi = max(1, int(round(dpi_v * (2 if pixels_per_count <= 2.0 else 4))))
        suggested_sens = sens_v / (suggested_dpi / dpi_v)
        pixel_status = "warning"
        pixel_label = "存在潜在跳格风险"
        pixel_advice = (
            f"每次计数跳过约 {pixels_per_count:.2f} 像素，远距离微调可能不够跟手。"
            f"建议保持 eDPI 不变切换至 {suggested_dpi} DPI + sensitivity {suggested_sens:.4f}。"
        )

    # 跨 DPI 无损等价表（保持同一 cm/360° 与 eDPI）
    dpi_equivalents = []
    for target_dpi in (400, 800, 1600, 3200):
        eq_sens = (sens_v * dpi_v) / target_dpi
        dpi_equivalents.append(
            {
                "dpi": target_dpi,
                "sensitivity": round(eq_sens, 4),
                "is_current": abs(target_dpi - dpi_v) < 0.5,
            }
        )

    # 鼠标垫行程占比
    pad_360_pct = cm_360 / pad_w * 100.0
    pad_180_pct = (cm_360 * 0.5) / pad_w * 100.0
    turns_per_pad = pad_w / cm_360

    # 拉伸对比
    if is_stretched:
        stretch_advice = (
            f"当前为拉伸模式（横向视觉放大 {stretch_factor:.3f}×）。"
            f"保持 m_yaw 不变可保留水平转身距离。"
            f"若要匹配横纵视觉速度，使用 m_yaw {visual_match_m_yaw:.5f} 时，"
            f"水平转身距离为 {visual_match_cm:.2f} cm/360°。"
        )
    else:
        stretch_advice = "当前为原生或黑边无拉伸显示，横向与纵向视觉比例 1:1，建议保持默认 m_yaw 0.022。"

    # 倍镜表
    scopes = _build_cs2_scopes_table(cm_360, active_zoom_ratio, render_ar)

    # 生成可直接复制的命令与 autoexec 片段
    sens_fmt = f"{sens_v:.4f}".rstrip("0").rstrip(".")
    zoom_fmt = f"{active_zoom_ratio:.6f}".rstrip("0").rstrip(".")
    myaw_fmt = f"{myaw_v:.5f}".rstrip("0").rstrip(".")
    if "." not in sens_fmt:
        sens_fmt = f"{sens_v:.2f}"
    if "." not in zoom_fmt:
        zoom_fmt = f"{active_zoom_ratio:.2f}"

    console_cmd = f"sensitivity {sens_fmt}; zoom_sensitivity_ratio {zoom_fmt}; m_yaw {myaw_fmt}"
    autoexec_snippet = "\n".join(
        [
            "// SensCore CS2 灵敏度配置（可直接粘贴进 autoexec.cfg 或使用独立 senscore_cs2.cfg）",
            f"// 鼠标 DPI: {int(dpi_v)} | eDPI: {basic['edpi']} | 360° 距离: {cm_360:.2f} cm",
            f"sensitivity {sens_fmt}",
            f"zoom_sensitivity_ratio {zoom_fmt}",
            f"m_yaw {myaw_fmt}",
            "host_writeconfig",
        ]
    )

    return {
        "dpi": dpi_v,
        "sensitivity": sens_v,
        "m_yaw": myaw_v,
        "zoom_ratio": round(active_zoom_ratio, 6),
        "zoom_mode": zoom_mode,
        "basic": basic,
        "fov": {
            "res_w": rw,
            "res_h": rh,
            "aspect_mode": aspect_mode,
            "actual_hfov": round(actual_hfov, 2),
            "actual_vfov": round(actual_vfov, 2),
        },
        "pixel_skip": {
            "deg_per_pixel": round(deg_per_pixel, 6),
            "pixels_per_count": round(pixels_per_count, 4),
            "counts_per_pixel": round(counts_per_pixel, 4),
            "status": pixel_status,
            "label": pixel_label,
            "advice": pixel_advice,
        },
        "stretch": {
            "is_stretched": is_stretched,
            "stretch_factor": round(stretch_factor, 4),
            "default_m_yaw": CS2_DEFAULT_YAW,
            "visual_match_m_yaw": round(visual_match_m_yaw, 5),
            "visual_match_cm_360": round(visual_match_cm, 2),
            "advice": stretch_advice,
        },
        "mousepad": {
            "pad_width_cm": pad_w,
            "pad_360_pct": round(pad_360_pct, 1),
            "pad_180_pct": round(pad_180_pct, 1),
            "turns_per_pad": round(turns_per_pad, 2),
        },
        "dpi_equivalents": dpi_equivalents,
        "scopes": scopes,
        "console_cmd": console_cmd,
        "autoexec_snippet": autoexec_snippet,
    }


def _build_target_scopes(
    target_game: Dict[str, Any],
    target_sens: float,
    target_cm_360: float,
    target_hfov: float,
    target_vfov: float,
    target_ar: float,
) -> List[Dict[str, Any]]:
    rows: List[Dict[str, Any]] = []
    for scope in target_game.get("scopes", []):
        stype = scope.get("type")
        if stype == "cs2_fov43":
            fov43 = float(scope["fov_43"])
            s_hfov, _ = compute_fov_pair("hor_plus_43", fov43, target_ar)
            ratio_0 = (_tan_half(fov43) / _tan_half(CS2_HIPFIRE_FOV_43)) / (fov43 / CS2_HIPFIRE_FOV_43)
            scale_0 = mdh_scale_ratio(target_hfov, s_hfov, 0.0)
            rows.append(
                {
                    "name": scope["name"],
                    "recommended": f"{ratio_0:.4f}",
                    "hint": f"0% MDH 系数 · 开镜 {target_cm_360 / scale_0:.1f} cm/360°",
                }
            )
        elif stype == "mag":
            mag = float(scope["magnification"])
            # 0% MDH 等效倍率系数（Valorant 开镜滑块）
            s_vfov = math.degrees(2.0 * math.atan(_tan_half(target_vfov) / mag))
            s_hfov = hfov_from_vfov(s_vfov, target_ar)
            scale_0 = mdh_scale_ratio(target_hfov, s_hfov, 0.0)
            rows.append(
                {
                    "name": scope["name"],
                    "recommended": "1.000",
                    "hint": f"Valorant 原生 0% MDH ≈ 1.000 · 开镜 {target_cm_360 / scale_0:.1f} cm/360°",
                }
            )
        elif stype == "r6_vfov_ratio":
            s_vfov = target_vfov * float(scope["vfov_ratio"])
            s_hfov = hfov_from_vfov(s_vfov, target_ar)
            # R6S 现代 ADS 灵敏度近似公式（相对于 1:1 0% MDH 的整数滑块值）
            scale_0 = mdh_scale_ratio(target_hfov, s_hfov, 0.0)
            base_vis_ratio = math.tan(math.radians(s_vfov) * 0.5) / math.tan(math.radians(target_vfov) * 0.5)
            # 0% MDH 对应的 R6S 滑块值：50 * (base_vis_ratio / r6_internal_factor) ≈ 58（1x 下经典 58）
            slider_est = round(50.0 / (0.6 if scope["id"] == "r6_1x" else 1.0) * (scale_0 / max(base_vis_ratio, 1e-6))) if scope["id"] == "r6_1x" else round(50.0 * (1.0 / max(0.6 if float(scope["vfov_ratio"]) > 0.7 else 1.0, 1e-6)))
            # 用更稳健的标准 0% MDH R6S 估算值（1x=58, 2.5x≈97~100 等按视角比推导）
            r6_standard_map = {
                "r6_1x": 58,
                "r6_25x": 96,
                "r6_35x": 102,
                "r6_5x": 104,
                "r6_12x": 107,
            }
            slider_val = r6_standard_map.get(scope["id"], slider_est)
            rows.append(
                {
                    "name": scope["name"],
                    "recommended": str(slider_val),
                    "hint": f"0% MDH 参考 ADS 值 · 开镜 {target_cm_360 / scale_0:.1f} cm/360°",
                }
            )
        elif stype == "vfov_fixed":
            s_vfov = float(scope["vfov"])
            s_hfov = hfov_from_vfov(s_vfov, target_ar)
            scale_0 = mdh_scale_ratio(target_hfov, s_hfov, 0.0)
            pct = float(scope.get("preset_pct", scale_0 * 100.0))
            rows.append(
                {
                    "name": scope["name"],
                    "recommended": f"{pct:.2f}%",
                    "hint": f"0% MDH 相对开镜灵敏度 · 开镜 {target_cm_360 / scale_0:.1f} cm/360°",
                }
            )
    return rows


def convert_sensitivity(
    source_game: Dict[str, Any],
    target_game: Dict[str, Any],
    source_sens: float,
    source_dpi: float,
    target_dpi: float,
    match_method: str = "360",
    source_fov: Optional[float] = None,
    target_fov: Optional[float] = None,
    source_ar: float = 16.0 / 9.0,
    target_ar: float = 16.0 / 9.0,
    source_m_yaw: Optional[float] = None,
    target_m_yaw: Optional[float] = None,
    source_mult: Optional[float] = None,
    target_mult: Optional[float] = None,
) -> Dict[str, Any]:
    """跨游戏灵敏度无损换算（支持 360° / MDH 0% / MDH 100% / MDV 100%）。"""
    src_sens = _require_positive(source_sens, "源灵敏度")
    src_dpi = _require_positive(source_dpi, "源 DPI")
    dst_dpi = _require_positive(target_dpi, "目标 DPI")
    src_ar = _require_positive(source_ar, "源纵横比")
    dst_ar = _require_positive(target_ar, "目标纵横比")

    src_yaw = effective_yaw(source_game, m_yaw=source_m_yaw, multiplier_unit=source_mult)
    dst_yaw = effective_yaw(target_game, m_yaw=target_m_yaw, multiplier_unit=target_mult)

    src_fov_in = float(source_fov) if source_fov is not None else float(source_game.get("default_fov", 90.0))
    dst_fov_in = float(target_fov) if target_fov is not None else float(target_game.get("default_fov", 90.0))

    src_hfov, src_vfov = compute_fov_pair(source_game.get("fov_type", "hfov"), src_fov_in, src_ar)
    dst_hfov, dst_vfov = compute_fov_pair(target_game.get("fov_type", "hfov"), dst_fov_in, dst_ar)

    # 支持 PUBG FPP 指数曲线（deg/count = (FOV / 18000) * 10^(slider / 50)）
    if source_game.get("curve") == "pubg_fpp":
        src_deg_per_count = (src_fov_in / 18000.0) * (10.0 ** (src_sens / 50.0))
        src_yaw = src_deg_per_count / src_sens
    src_basic = calc_basic_metrics(src_sens, src_dpi, src_yaw)

    if match_method == "360":
        scale_factor = 1.0
    elif match_method == "mdh_0":
        scale_factor = mdh_scale_ratio(src_hfov, dst_hfov, 0.0)
    elif match_method == "mdh_100":
        scale_factor = mdh_scale_ratio(src_hfov, dst_hfov, 1.0)
    elif match_method == "mdv_100":
        scale_factor = mdv_scale_ratio(src_vfov, dst_vfov, 1.0)
    else:
        raise ValueError(f"不支持的匹配方式: {match_method}")

    # 目标度/count = 源度/count * (源DPI / 目标DPI) * 视角匹配缩放倍率
    target_deg_per_count = src_sens * src_yaw * (src_dpi / dst_dpi) * scale_factor
    decimals = int(target_game.get("sens_decimals", 4))
    step = _require_positive(target_game.get("sens_step", 10 ** -decimals), "灵敏度步长")

    if target_game.get("curve") == "pubg_fpp":
        ratio_arg = (target_deg_per_count * 18000.0) / dst_fov_in
        if ratio_arg <= 1.0:
            raise ValueError("目标灵敏度过低，超出 PUBG 滑块可表示范围")
        target_sens = 50.0 * math.log10(ratio_arg)
        dst_yaw = target_deg_per_count / target_sens
        stepped = max(1.0, min(100.0, float(math.floor(target_sens / step + 0.5) * step)))
        step_deg = (dst_fov_in / 18000.0) * (10.0 ** (stepped / 50.0))
        step_cm = (360.0 / step_deg / dst_dpi) * CM_PER_INCH
    else:
        target_sens = target_deg_per_count / dst_yaw
        stepped = max(1, math.floor(target_sens / step + 0.5)) * step
        step_cm = 360.0 / (stepped * dst_yaw) / dst_dpi * CM_PER_INCH

    dst_basic = calc_basic_metrics(target_sens, dst_dpi, dst_yaw)
    display = f"{target_sens:.{decimals}f}"
    if float(display) == 0:
        display = f"{target_sens:.6g}"
    scopes = _build_target_scopes(
        target_game,
        target_sens,
        dst_basic["cm_360"],
        dst_hfov,
        dst_vfov,
        dst_ar,
    )

    return {
        "source_game_id": source_game["id"],
        "source_game_name": source_game["name"],
        "target_game_id": target_game["id"],
        "target_game_name": target_game["name"],
        "match_method": match_method,
        "scale_factor": round(scale_factor, 6),
        "source_metrics": {
            **src_basic,
            "dpi": src_dpi,
            "sensitivity": src_sens,
            "yaw": round(src_yaw, 8),
            "actual_hfov": round(src_hfov, 2),
            "actual_vfov": round(src_vfov, 2),
        },
        "target_sensitivity": target_sens,
        "target_sensitivity_display": display,
        "step_match": {
            "step": step,
            "sensitivity": round(stepped, 10),
            "cm_360": round(step_cm, 4),
            "distance_error_pct": round((target_sens / stepped - 1.0) * 100, 4),
        },
        "target_metrics": {
            **dst_basic,
            "dpi": dst_dpi,
            "sensitivity": target_sens,
            "yaw": round(dst_yaw, 8),
            "actual_hfov": round(dst_hfov, 2),
            "actual_vfov": round(dst_vfov, 2),
        },
        "target_scopes": scopes,
        "target_note": target_game.get("note", ""),
    }


def psa_base_from_pad(pad_width_cm: float, dpi: float, m_yaw: float = CS2_DEFAULT_YAW) -> float:
    """根据鼠标垫全宽恰好完成 360° 转身计算 PSA 起始基准灵敏度。

    推导：cm/360 = 360 / (sens * m_yaw * dpi) * 2.54 = 914.4 / (sens * m_yaw * dpi)
    令 cm/360 = pad_width_cm => sens = 914.4 / (pad_width_cm * m_yaw * dpi)
    """
    pad_w = _require_positive(pad_width_cm, "鼠标垫宽度")
    dpi_v = _require_positive(dpi, "DPI")
    yaw_v = _require_positive(m_yaw, "m_yaw")
    return 914.4 / (pad_w * yaw_v * dpi_v)


def psa_compute_round(
    base_sens: float,
    round_index: int,
    dpi: float,
    m_yaw: float = CS2_DEFAULT_YAW,
) -> Dict[str, Any]:
    """计算指定轮次（0~6）的高/低敏候选值与 CS2 控制台复制命令。"""
    if not (0 <= round_index < len(PSA_FACTORS)):
        raise ValueError(f"PSA 轮次索引必须在 0~{len(PSA_FACTORS) - 1} 之间")
    base = _require_positive(base_sens, "基准灵敏度")
    dpi_v = _require_positive(dpi, "DPI")
    yaw_v = _require_positive(m_yaw, "m_yaw")
    f_low, f_high = PSA_FACTORS[round_index]
    low = base * f_low
    high = base * f_high

    def _pack(val: float, factor: float) -> Dict[str, Any]:
        m = calc_basic_metrics(val, dpi_v, yaw_v)
        return {
            "sensitivity": round(val, 4),
            "factor": factor,
            "edpi": m["edpi"],
            "cm_360": round(m["cm_360"], 2),
            "console_cmd": f"sensitivity {val:.4f}",
        }

    return {
        "round_index": round_index,
        "round_number": round_index + 1,
        "total_rounds": len(PSA_FACTORS),
        "base": _pack(base, 1.0),
        "low": _pack(low, f_low),
        "high": _pack(high, f_high),
    }


def psa_next_base(base_sens: float, round_index: int, choice: str) -> Dict[str, Any]:
    """根据用户本轮偏好（'low' 或 'high'）推进到下一轮或给出最终黄金值。"""
    if not (0 <= round_index < len(PSA_FACTORS)):
        raise ValueError(f"PSA 轮次索引必须在 0~{len(PSA_FACTORS) - 1} 之间")
    if choice not in ("low", "high"):
        raise ValueError("choice 必须为 'low' 或 'high'")
    base = _require_positive(base_sens, "基准灵敏度")
    f_low, f_high = PSA_FACTORS[round_index]
    picked = base * (f_low if choice == "low" else f_high)
    next_base = (base + picked) * 0.5
    is_finished = round_index == len(PSA_FACTORS) - 1
    return {
        "picked_sens": round(picked, 4),
        "next_base": round(next_base, 6),
        "next_round_index": round_index + 1,
        "is_finished": is_finished,
        "final_sens": round(next_base, 4) if is_finished else None,
    }


def calibrate_unknown_game(
    mode: str,
    current_sens: float,
    dpi: float,
    turn_degrees: float = 360.0,
    net_dx: Optional[float] = None,
    measured_cm: Optional[float] = None,
    target_cm_360: Optional[float] = None,
    target_dpi: Optional[float] = None,
) -> Dict[str, Any]:
    """从 Raw Input 位移或物理尺量距离反推任意未知游戏的真实 yaw 与推荐灵敏度。"""
    cur_sens = _require_positive(current_sens, "当前游戏内灵敏度")
    dpi_v = _require_positive(dpi, "DPI")
    deg = _require_positive(turn_degrees, "转身角度")

    if mode == "raw_input":
        if net_dx is None or abs(float(net_dx)) <= 0:
            raise ValueError("Raw Input 净水平位移 (net_dx) 必须大于 0")
        counts_turn = _require_positive(abs(float(net_dx)), "净水平计数")
        counts_360 = counts_turn * (360.0 / deg)
        measured_cm_360 = (counts_360 / dpi_v) * CM_PER_INCH
    elif mode == "manual":
        if measured_cm is None or float(measured_cm) <= 0:
            raise ValueError("实测移动距离 (cm) 必须大于 0")
        measured_cm_360 = _require_positive(measured_cm, "实测移动距离") * (360.0 / deg)
        counts_360 = (measured_cm_360 / CM_PER_INCH) * dpi_v
    else:
        raise ValueError("mode 必须为 'raw_input' 或 'manual'")

    # yaw = 360 / (counts_360 * current_sens)
    inferred_yaw = 360.0 / (counts_360 * cur_sens)
    sensitivity_ratio_to_cs2 = inferred_yaw / CS2_DEFAULT_YAW

    recommended_sens = None
    target_dpi_val = _require_positive(target_dpi, "目标 DPI") if target_dpi is not None else dpi_v
    if target_cm_360 is not None:
        t_cm = _require_positive(target_cm_360, "目标转身距离")
        t_counts_360 = (t_cm / CM_PER_INCH) * target_dpi_val
        recommended_sens = 360.0 / (t_counts_360 * inferred_yaw)

    return {
        "mode": mode,
        "turn_degrees": deg,
        "measured_counts_360": round(counts_360, 2),
        "measured_cm_360": round(measured_cm_360, 4),
        "inferred_yaw": round(inferred_yaw, 8),
        "sensitivity_ratio_to_cs2": round(sensitivity_ratio_to_cs2, 6),
        "target_cm_360": round(float(target_cm_360), 4) if target_cm_360 else None,
        "target_dpi": target_dpi_val,
        "recommended_sens": round(recommended_sens, 6) if recommended_sens is not None else None,
    }


def calibrate_true_dpi(
    nominal_dpi: float,
    distance_cm: float,
    net_dx: float,
    net_dy: float = 0.0,
) -> Dict[str, Any]:
    """根据沿尺移动已知距离产生的 Raw Input 计数测算鼠标真实有效 DPI。"""
    nom_dpi = _require_positive(nominal_dpi, "标称 DPI")
    dist_cm = _require_positive(distance_cm, "移动距离")
    counts = math.hypot(float(net_dx), float(net_dy))
    if counts <= 0:
        raise ValueError("检测到的鼠标计数为 0，请重新水平拖动后再计算")
    inches = dist_cm / CM_PER_INCH
    true_dpi = counts / inches
    deviation_pct = (true_dpi - nom_dpi) / nom_dpi * 100.0
    compensated_factor = nom_dpi / true_dpi
    return {
        "nominal_dpi": nom_dpi,
        "distance_cm": dist_cm,
        "measured_counts": round(counts, 2),
        "true_dpi": round(true_dpi, 2),
        "deviation_pct": round(deviation_pct, 2),
        "compensated_cs2_factor": round(compensated_factor, 6),
    }
