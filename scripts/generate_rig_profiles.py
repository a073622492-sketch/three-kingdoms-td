#!/usr/bin/env python3
"""Generate normalized 2D skeletal rig profiles for all game sprites.

Pure Python + Pillow (no numpy/scipy/cv2 required).
Scans all 48 assets/generals/*.webp and 19 assets/enemies/*.webp (67 sprites)
and writes src/data/rig_profiles.js.
"""

from __future__ import annotations

import json
import math
import re
from pathlib import Path
from typing import Dict, List, Optional, Tuple

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
GENERALS_JS = ROOT / "src" / "data" / "generals.js"
GENERALS_DIR = ROOT / "assets" / "generals"
ENEMIES_DIR = ROOT / "assets" / "enemies"
OUTPUT_JS = ROOT / "src" / "data" / "rig_profiles.js"

# Visually verified natural facing direction in the unflipped source WebP:
#   1  = sprite faces right
#  -1  = sprite faces left
VERIFIED_FACING: Dict[str, int] = {
    # Enemies (19)
    "archer": 1,
    "assassin": 1,
    "boss_lu_bu_mounted": -1,
    "brute": -1,
    "cavalry": -1,
    "elephant": -1,
    "female_commander": -1,
    "flag_bearer": -1,
    "gold_cart": -1,
    "healer": -1,
    "infantry": -1,
    "iron_cavalry": -1,
    "nanman_warrior": 1,
    "ram": -1,
    "rattan_armor": -1,
    "shadow_assassin": 1,
    "shaman": -1,
    "shield": -1,
    "yellow_priestess": -1,
    # Generals (48)
    "cao_cao": 1,
    "chen_gong": 1,
    "deng_ai": 1,
    "dian_wei": 1,
    "diao_chan": 1,
    "dong_zhuo": 1,
    "gan_ning": 1,
    "gao_shun": 1,
    "gongsun_zan": 1,
    "guan_yu": -1,
    "guo_jia": -1,
    "hua_xiong": -1,
    "huang_gai": 1,
    "huang_yueying": 1,
    "huang_zhong": 1,
    "jia_xu": -1,
    "jiang_wei": 1,
    "ling_tong": 1,
    "liu_bei": -1,
    "lu_bu": -1,
    "lu_lingqi": 1,
    "lu_meng": 1,
    "lu_su": -1,
    "lu_xun": -1,
    "ma_chao": -1,
    "pang_de": 1,
    "pang_tong": -1,
    "sima_yi": 1,
    "sun_ce": -1,
    "sun_quan": -1,
    "sun_shangxiang": 1,
    "taishi_ci": 1,
    "wang_ping": 1,
    "wen_chou": -1,
    "xiahou_dun": -1,
    "xiahou_yuan": 1,
    "xu_chu": 1,
    "xun_yu": 1,
    "yan_liang": -1,
    "yan_yan": 1,
    "zhang_fei": 1,
    "zhang_he": -1,
    "zhang_jiao": -1,
    "zhang_liao": -1,
    "zhao_yun": 1,
    "zhou_tai": -1,
    "zhou_yu": -1,
    "zhuge_liang": 1,
}

# Explicit weaponSide overrides only where secondary ground props or banners
# distort upper-half pixel extension away from the character's primary weapon hand.
WEAPON_SIDE_OVERRIDES: Dict[str, str] = {
    "cao_cao": "left",       # sword hilt on left; drum sits on right
    "deng_ai": "left",       # trebuchet sits on right bottom
    "lu_meng": "left",       # rocket cart sits on right; sword on left
    "sun_quan": "left",      # banner on left; cannon on right bottom
    "liu_bei": "left",       # sword on left; banner on right
    "zhou_yu": "left",       # sword/flute angled left; quiver on right
    "jiang_wei": "left",     # scroll leads left
    "chen_gong": "left",     # raised brush on left
    "ling_tong": "left",     # halberd tip raised left
    "lu_su": "left",         # scroll on left
    "jia_xu": "left",        # poison gourd on left
    "healer": "left",        # tall staff on left
    "shaman": "left",        # skull staff on left
    "yellow_priestess": "left",  # tall staff on left
    "shield": "left",        # mace on left; shield on right
    "infantry": "left",      # sword on left; shield on right
    "rattan_armor": "left",  # sword on left; shield on right
    "ram": "left",           # battering ram head leads left
    "gold_cart": "left",     # cart pulls left
    "elephant": "left",      # rider spear & trunk lead left
    "cavalry": "left",       # rider spear leads left
    "iron_cavalry": "left",  # rider spear leads left
    "boss_lu_bu_mounted": "left",  # Sky Piercer halberd leads left
    "zhuge_liang": "right",  # feather fan held on right
    "sun_shangxiang": "right",  # bow on right; ponytail misled left extension
    "zhang_he": "left",      # bow on left; quiver/cape on right
    "yan_yan": "right",      # bow on right
    "wang_ping": "right",    # crossbow aimed right
    "gan_ning": "right",     # broad curved blade on right
    "diao_chan": "right",    # pipa on right; trailing ribbon on left
    "dian_wei": "right",     # dual axes, right lead
    "shadow_assassin": "right",  # dagger & body lean right; ponytail left
}

# Optional vertical cap for weaponArm slice on generals who stand next to
# grounded siege engines so the cannon/ox-cart stays planted during swings.
WEAPON_ARM_MAX_Y_OVERRIDES: Dict[str, float] = {
    "deng_ai": 0.56,
    "dong_zhuo": 0.56,
    "huang_yueying": 0.56,
}

# Verified 3/4 perspective wheel centers [wx, wy, wr] as fallback/anchor for
# vehicles, refined against local bottom-half alpha/dark-rim density.
VEHICLE_WHEEL_FALLBACKS: Dict[str, List[List[float]]] = {
    "ram": [[0.445, 0.855, 0.088], [0.705, 0.800, 0.082]],
    "gold_cart": [[0.285, 0.785, 0.098], [0.640, 0.765, 0.138]],
}

ENEMY_RIG_TYPES: Dict[str, str] = {
    "cavalry": "cavalry",
    "iron_cavalry": "cavalry",
    "boss_lu_bu_mounted": "cavalry",
    "ram": "vehicle",
    "gold_cart": "vehicle",
    "elephant": "beast",
    "archer": "archer",
    "healer": "mage",
    "shaman": "mage",
    "yellow_priestess": "mage",
}


def clamp(v: float, lo: float, hi: float) -> float:
    return max(lo, min(hi, v))


def r3(v: float) -> float:
    return round(float(v), 3)


def parse_general_roles() -> Dict[str, str]:
    """Read general role assignments from src/data/generals.js (read-only)."""
    text = GENERALS_JS.read_text(encoding="utf-8")
    roles: Dict[str, str] = {}
    for match in re.finditer(
        r"g\(\s*'([a-z0-9_]+)'\s*,\s*'[^']*'\s*,\s*'[^']*'\s*,\s*'([a-z]+)'",
        text,
    ):
        gid, role = match.group(1), match.group(2)
        if role == "archer":
            roles[gid] = "archer"
        elif role == "strategist":
            roles[gid] = "mage"
        else:
            roles[gid] = "infantry"
    return roles


def analyze_alpha(img: Image.Image, target: int = 128) -> dict:
    """Compute normalized alpha geometry on a downsampled copy using pure PIL."""
    small = img.convert("RGBA").resize((target, target), Image.Resampling.BILINEAR)
    px = small.load()

    alpha_thresh = 28
    min_x, min_y = target, target
    max_x, max_y = -1, -1

    row_counts = [0] * target
    row_x_min = [target] * target
    row_x_max = [-1] * target
    row_x_sum = [0.0] * target
    row_a_sum = [0.0] * target

    total_a = 0.0
    total_x = 0.0

    for y in range(target):
        for x in range(target):
            a = px[x, y][3]
            if a > alpha_thresh:
                if x < min_x:
                    min_x = x
                if x > max_x:
                    max_x = x
                if y < min_y:
                    min_y = y
                if y > max_y:
                    max_y = y
                row_counts[y] += 1
                if x < row_x_min[y]:
                    row_x_min[y] = x
                if x > row_x_max[y]:
                    row_x_max[y] = x
                row_x_sum[y] += x * a
                row_a_sum[y] += a
                total_a += a
                total_x += x * a

    if max_x < min_x or max_y < min_y or total_a <= 0:
        return {
            "bbox": [0.15, 0.08, 0.85, 0.92],
            "cx": 0.5,
            "torso_cx": 0.5,
            "upper_weapon_side": "right",
            "natural_facing_guess": 1,
            "head_split_y": 0.43,
            "hip_split_y": 0.73,
            "row_widths": [0.0] * target,
            "px": px,
            "target": target,
        }

    bbox = [
        min_x / target,
        min_y / target,
        (max_x + 1) / target,
        (max_y + 1) / target,
    ]
    cx = (total_x / total_a) / target
    bh = max(0.01, bbox[3] - bbox[1])

    # Torso centroid from central horizontal band (0.42..0.72 of bbox height).
    t_y0 = int(clamp((bbox[1] + bh * 0.42) * target, 0, target - 1))
    t_y1 = int(clamp((bbox[1] + bh * 0.72) * target, t_y0 + 1, target))
    t_as = sum(row_a_sum[y] for y in range(t_y0, t_y1))
    t_xs = sum(row_x_sum[y] for y in range(t_y0, t_y1))
    torso_cx = (t_xs / t_as) / target if t_as > 0 else cx

    # Upper-half (0.18..0.68 of full image height) extension relative to torso centroid.
    u_y0 = int(target * 0.18)
    u_y1 = int(target * 0.68)
    left_ext = 0.0
    right_ext = 0.0
    left_mass = 0.0
    right_mass = 0.0
    torso_px = torso_cx * target
    for y in range(u_y0, u_y1):
        if row_counts[y] > 0:
            left_ext = max(left_ext, torso_px - row_x_min[y])
            right_ext = max(right_ext, row_x_max[y] - torso_px)
        for x in range(target):
            a = px[x, y][3]
            if a > alpha_thresh:
                d = x - torso_px
                if d < -target * 0.10:
                    left_mass += a * (-d)
                elif d > target * 0.10:
                    right_mass += a * d

    # Blend peak extension (catches long thin spears/bows) with moment (catches wide fans/axes).
    left_score = left_ext * 1.35 + (left_mass / max(1.0, total_a)) * 12.0
    right_score = right_ext * 1.35 + (right_mass / max(1.0, total_a)) * 12.0
    upper_weapon_side = "left" if left_score > right_score else "right"
    natural_facing_guess = -1 if left_score > right_score else 1

    # Detect neck pinch (local minimum width in 0.40..0.52 of bbox height).
    row_widths = [c / target for c in row_counts]
    head_lo = int(clamp((bbox[1] + bh * 0.40) * target, 1, target - 2))
    head_hi = int(clamp((bbox[1] + bh * 0.52) * target, head_lo + 1, target - 1))
    neck_y = head_lo
    neck_val = 999.0
    for y in range(head_lo, head_hi):
        # 3-row smoothed width to avoid single-pixel noise.
        w = (row_widths[y - 1] + row_widths[y] + row_widths[y + 1]) / 3.0
        if 0.08 < w < neck_val:
            neck_val = w
            neck_y = y
    head_split_y = clamp(neck_y / target, 0.42, 0.46)

    # Detect lower-waist / hip split by scanning 0.66..0.80 of image height for gap/narrowing.
    hip_lo = int(clamp((bbox[1] + bh * 0.68) * target, 1, target - 2))
    hip_hi = int(clamp((bbox[1] + bh * 0.80) * target, hip_lo + 1, target - 1))
    hip_y = int(target * 0.73)
    best_hip_score = -999.0
    for y in range(hip_lo, hip_hi):
        # Favor rows where there is a leg gap near torso_cx or gentle narrowing.
        gap = 0.0
        tx = int(clamp(torso_px, 4, target - 5))
        for dx in range(-4, 5):
            if px[tx + dx, y][3] <= alpha_thresh:
                gap += 1.0
        score = gap * 0.25 - row_widths[y]
        if score > best_hip_score:
            best_hip_score = score
            hip_y = y
    hip_split_y = clamp(hip_y / target, 0.70, 0.76)

    return {
        "bbox": bbox,
        "cx": cx,
        "torso_cx": torso_cx,
        "upper_weapon_side": upper_weapon_side,
        "natural_facing_guess": natural_facing_guess,
        "head_split_y": head_split_y,
        "hip_split_y": hip_split_y,
        "row_widths": row_widths,
        "px": px,
        "target": target,
    }


def detect_vehicle_wheels(info: dict, stem: str) -> List[List[float]]:
    """Refine two circular wheel centers [wx, wy, wr] in bottom half of vehicle."""
    fallbacks = VEHICLE_WHEEL_FALLBACKS.get(
        stem,
        [[0.36, 0.80, 0.09], [0.68, 0.80, 0.09]],
    )
    px = info["px"]
    target = info["target"]
    wheels: List[List[float]] = []

    for fx, fy, fr in fallbacks:
        # Search a small neighborhood around the expected wheel center for peak
        # dark-rim/spoke coverage inside a ring matching radius fr.
        best_cx, best_cy, best_score = fx, fy, -1.0
        cx0 = int(round(fx * target))
        cy0 = int(round(fy * target))
        r_px = fr * target
        step = max(1, int(round(target * 0.01)))
        span = int(round(target * 0.035))

        for cy in range(max(int(target * 0.56), cy0 - span), min(target - 2, cy0 + span + 1), step):
            for cx in range(max(2, cx0 - span), min(target - 2, cx0 + span + 1), step):
                ring_score = 0.0
                samples = 16
                for i in range(samples):
                    ang = (2.0 * math.pi * i) / samples
                    sx = int(round(cx + math.cos(ang) * r_px * 0.78))
                    sy = int(round(cy + math.sin(ang) * r_px * 0.90))
                    if 0 <= sx < target and 0 <= sy < target:
                        r, g, b, a = px[sx, sy]
                        if a > 120:
                            luma = (r + g + b) / 3.0
                            # Prefer solid opaque wheel rim pixels over bright empty highlights.
                            ring_score += 1.0 + (0.35 if luma < 155 else 0.0)
                if ring_score > best_score:
                    best_score = ring_score
                    best_cx = cx / target
                    best_cy = cy / target

        wheels.append([r3(best_cx), r3(best_cy), r3(fr)])

    return wheels


def build_profile(path: Path, key: str, rig_type: str) -> dict:
    stem = path.stem
    with Image.open(path) as img:
        info = analyze_alpha(img, target=128)

    bbox = info["bbox"]
    bw = max(0.20, bbox[2] - bbox[0])
    bh = max(0.30, bbox[3] - bbox[1])
    tcx = clamp(info["torso_cx"], bbox[0] + bw * 0.25, bbox[2] - bw * 0.25)

    weapon_side = WEAPON_SIDE_OVERRIDES.get(stem, info["upper_weapon_side"])
    natural_facing = VERIFIED_FACING.get(stem, info["natural_facing_guess"])

    if rig_type == "cavalry":
        head_split_y = clamp(info["head_split_y"], 0.40, 0.44)
        hip_split_y = clamp(info["hip_split_y"], 0.71, 0.76)
        shoulder_dx = bw * 0.14
        shoulder_y = clamp(bbox[1] + bh * 0.36, 0.30, 0.48)
        hip_dx = bw * 0.15
        hip_y = hip_split_y - 0.015
    elif rig_type == "beast":
        head_split_y = clamp(0.41, 0.40, 0.46)
        hip_split_y = clamp(0.73, 0.70, 0.76)
        shoulder_dx = bw * 0.15
        shoulder_y = 0.34
        hip_dx = bw * 0.20
        hip_y = 0.71
    elif rig_type == "vehicle":
        head_split_y = 0.42
        hip_split_y = 0.72
        shoulder_dx = bw * 0.16
        shoulder_y = 0.50
        hip_dx = bw * 0.20
        hip_y = 0.72
    else:
        head_split_y = clamp(info["head_split_y"], 0.40, 0.46)
        hip_split_y = clamp(info["hip_split_y"], 0.70, 0.76)
        shoulder_dx = bw * 0.135
        shoulder_y = clamp(head_split_y + 0.055, 0.43, 0.54)
        hip_dx = bw * 0.105
        hip_y = hip_split_y - 0.01

    if weapon_side == "left":
        sx = clamp(tcx - shoulder_dx, bbox[0] + 0.06, bbox[2] - 0.06)
        ox = clamp(tcx + shoulder_dx, bbox[0] + 0.06, bbox[2] - 0.06)
    else:
        sx = clamp(tcx + shoulder_dx, bbox[0] + 0.06, bbox[2] - 0.06)
        ox = clamp(tcx - shoulder_dx, bbox[0] + 0.06, bbox[2] - 0.06)

    lx = clamp(tcx - hip_dx, bbox[0] + 0.08, bbox[2] - 0.08)
    rx = clamp(tcx + hip_dx, bbox[0] + 0.08, bbox[2] - 0.08)

    profile: dict = {
        "rigType": rig_type,
        "weaponSide": weapon_side,
        "naturalFacing": int(natural_facing),
        "bbox": [r3(bbox[0]), r3(bbox[1]), r3(bbox[2]), r3(bbox[3])],
        "headSplitY": r3(head_split_y),
        "hipSplitY": r3(hip_split_y),
        "shoulderPivot": [r3(sx), r3(shoulder_y)],
        "offShoulderPivot": [r3(ox), r3(shoulder_y + 0.01)],
        "leftHip": [r3(lx), r3(hip_y)],
        "rightHip": [r3(rx), r3(hip_y)],
    }

    if stem in WEAPON_ARM_MAX_Y_OVERRIDES:
        profile["weaponArmMaxY"] = WEAPON_ARM_MAX_Y_OVERRIDES[stem]

    if rig_type == "vehicle":
        profile["wheelCenters"] = detect_vehicle_wheels(info, stem)

    return profile


def format_js(profiles: Dict[str, dict]) -> str:
    body = json.dumps(profiles, indent=2, ensure_ascii=False)
    return f"""// Auto-generated by scripts/generate_rig_profiles.py — do not edit manually.
// Normalized 2D skeletal rig profiles for all 48 generals and 19 enemy sprites (67 total).

export const RIG_PROFILES = {body};

const FALLBACK_ROLE_MAP = {{
  infantry: 'infantry',
  vanguard: 'infantry',
  siege: 'infantry',
  archer: 'archer',
  strategist: 'mage',
  mage: 'mage',
  cavalry: 'cavalry',
  vehicle: 'vehicle',
  beast: 'beast',
}};

export function getRigProfile(imgPath, fallbackRole = 'infantry') {{
  if (imgPath && RIG_PROFILES[imgPath]) {{
    return RIG_PROFILES[imgPath];
  }}
  const rigType = FALLBACK_ROLE_MAP[fallbackRole] || 'infantry';
  const base = {{
    rigType,
    weaponSide: 'right',
    naturalFacing: 1,
    bbox: [0.16, 0.08, 0.84, 0.92],
    headSplitY: 0.43,
    hipSplitY: 0.73,
    shoulderPivot: [0.60, 0.49],
    offShoulderPivot: [0.40, 0.50],
    leftHip: [0.42, 0.72],
    rightHip: [0.58, 0.72],
  }};
  if (rigType === 'vehicle') {{
    base.wheelCenters = [
      [0.445, 0.855, 0.088],
      [0.705, 0.800, 0.082],
    ];
  }}
  return base;
}}
"""


def main() -> None:
    general_roles = parse_general_roles()
    profiles: Dict[str, dict] = {}

    general_files = sorted(GENERALS_DIR.glob("*.webp"))
    enemy_files = sorted(ENEMIES_DIR.glob("*.webp"))

    for path in general_files:
        key = f"assets/generals/{path.name}"
        rig_type = general_roles.get(path.stem, "infantry")
        profiles[key] = build_profile(path, key, rig_type)

    for path in enemy_files:
        key = f"assets/enemies/{path.name}"
        rig_type = ENEMY_RIG_TYPES.get(path.stem, "infantry")
        profiles[key] = build_profile(path, key, rig_type)

    OUTPUT_JS.write_text(format_js(profiles), encoding="utf-8")
    print(
        f"Generated {OUTPUT_JS} with {len(profiles)} profiles "
        f"({len(general_files)} generals + {len(enemy_files)} enemies)."
    )


if __name__ == "__main__":
    main()
