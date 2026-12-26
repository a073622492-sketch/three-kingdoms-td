#!/usr/bin/env python3
"""Download and optimize Three Kingdoms TD assets (images + audio) from Google Drive."""
import json
import math
import re
import shutil
import struct
import subprocess
import time
from collections import deque
from pathlib import Path
from PIL import Image

ROOT = Path("/home/antigravity/three-kingdoms-td")
RAW_DIR = ROOT / ".raw_assets"
RAW_AUDIO_DIR = RAW_DIR / "audio"
OUT_GENERALS = ROOT / "assets" / "generals"
OUT_ENEMIES = ROOT / "assets" / "enemies"
OUT_TITLES = ROOT / "assets" / "titles"
OUT_MAPS = ROOT / "assets" / "maps"
OUT_AUDIO = ROOT / "assets" / "audio"

FOLDERS = {
    "generals": "1i3VLF05ebcM48o9vTNsoHuvU_3MUx9OK",
    "enemies": "1Vt4i7xCDgq4Bg21SHOMDfcIqUgOFup21",
    "titles": "1a33JXOadBDwqOxsPVU74W0VNmMyxGkvh",
    "maps": "1jRZYb6jPubA2Dju4bb7bvs0A6-yt_F0X",
}

MAP_SOURCES = {
    "hulao_pass": {"drive_id": "1Divy4cOxQ535VfuNU7DACz2lQAj_zxK-", "local_preview": None},
    "changban": {"drive_id": "1O686SCQ5Ghyig3JYajnb7rw60SosTdsE", "local_preview": Path("/tmp/preview_maps/changban.jpg")},
    "chibi": {"drive_id": "13gGcP8Tg66CozuY5xeJ8W6yeUqOTgY5s", "local_preview": Path("/tmp/preview_maps/chibi.jpg")},
    "wuzhang": {"drive_id": "1Z8t4zJke2YvypEaElfG6jh6NhXxqhk0H", "local_preview": Path("/tmp/preview_maps/wuzhang.jpg")},
}

# Exact Drive audio folder -> raw filename -> list of (output_name, kind)
AUDIO_SPECS = {
    "hulao": {
        "folder_id": "1hjsBo8IY_fcA1vWmx8TSWcTgsT6PpLuK",
        "files": {
            "Gate of Valor.mp3": [("bgm_title.mp3", "bgm")],
            "Hulao Defense.mp3": [("bgm_hulao_pass.mp3", "bgm")],
            "bgm_battle.mp3": [("bgm_battle.mp3", "bgm")],
            "bgm_boss.mp3": [("bgm_boss.mp3", "bgm"), ("bgm_hulao_pass_boss.mp3", "bgm")],
        },
    },
    "changban": {
        "folder_id": "1Nu4dAFcLPxWKghVB-PXKxzSsoqh6Dm6J",
        "files": {
            "amb_changban_dust.mp3": [("amb_changban.mp3", "amb")],
            "bgm_changban.mp3": [("bgm_changban.mp3", "bgm")],
            "bgm_changban_boss.mp3": [("bgm_changban_boss.mp3", "bgm")],
            "sfx_bridge_roar.mp3": [("sfx_bridge_roar.mp3", "sfx")],
            "sfx_cavalry_charge.mp3": [("sfx_cavalry_charge.mp3", "sfx")],
            "sfx_spear_flurry.mp3": [("sfx_spear_flurry.mp3", "sfx")],
        },
    },
    "chibi": {
        "folder_id": "1JM7G-_Wr148QtPLyIcLrnnFhzGM4OIl0",
        "files": {
            "amb_chibi_river.mp3": [("amb_chibi.mp3", "amb")],
            "bgm_chibi.mp3": [("bgm_chibi.mp3", "bgm")],
            "bgm_chibi_boss.mp3": [("bgm_chibi_boss.mp3", "bgm")],
            "sfx_east_wind.mp3": [("sfx_east_wind.mp3", "sfx")],
            "sfx_fire_ships.mp3": [("sfx_fire_ships.mp3", "sfx")],
            "sfx_naval_horn.mp3": [("sfx_naval_horn.mp3", "sfx")],
        },
    },
    "wuzhang": {
        "folder_id": "1dohwxkhABKSqAh6Uuo2MR79Wk-mnV7cD",
        "files": {
            "amb_wuzhang_wind.mp3": [("amb_wuzhang.mp3", "amb")],
            "bgm_wuzhang.mp3": [("bgm_wuzhang.mp3", "bgm")],
            "bgm_wuzhang_boss.mp3": [("bgm_wuzhang_boss.mp3", "bgm")],
            "sfx_sima_arrive.mp3": [("sfx_sima_arrive.mp3", "sfx")],
            "sfx_star_lamp.mp3": [("sfx_star_lamp.mp3", "sfx")],
        },
    },
}

BGM_MAX_SEC = 105.0
BGM_BITRATE = "80k"
AMB_DUR_SEC = 40.0
AMB_BITRATE = "64k"
SFX_DUR_SEC = 3.5
SFX_BITRATE = "96k"

GENERAL_SIZE = 560
GENERAL_QUALITY = 88
ENEMY_SIZE = 420
ENEMY_QUALITY = 88

ENEMY_ID_MAP = {
    "黃巾輕步兵": "infantry",
    "重甲盾兵": "shield",
    "輕騎兵": "cavalry",
    "弓箭手": "archer",
    "妖道": "healer",
    "黑衣死士": "assassin",
    "攻城車": "ram",
    "運糧寶車": "gold_cart",
    "玄甲重騎 _虎豹騎": "iron_cavalry",
    "督戰旗手": "flag_bearer",
    "鐵錘力士_百夫長": "brute",
    "黑巫巫師": "shaman",
    "南蠻女戰士": "nanman_warrior",
    "女將軍首領": "female_commander",
    "暗影女死士": "shadow_assassin",
    "藤甲兵": "rattan_armor",
    "象兵": "elephant",
    "黃巾女巫祝": "yellow_priestess",
    "騎赤兔馬呂布 BOSS": "boss_lu_bu_mounted",
    "騎赤兔馬呂布_BOSS": "boss_lu_bu_mounted",
}

TITLE_ID_MAP = {
    "勇武": "yongwu",
    "出征": "chuzheng",
    "型男": "xingnan",
    "決戰": "juezhan",
    "美人": "meiren",
}


def run_gdrive_ls(folder_id: str, retries: int = 5):
    for attempt in range(retries):
        p = subprocess.run(
            ["gdrive", "readonly", "ls", folder_id, "--json"],
            capture_output=True,
            text=True,
        )
        if p.returncode == 0:
            return json.loads(p.stdout)
        if ("rateLimit" in p.stderr or "Quota exceeded" in p.stderr) and attempt < retries - 1:
            time.sleep(min(20, 4 * (attempt + 1)))
            continue
        raise RuntimeError(f"gdrive ls failed for {folder_id}: {p.stderr.strip()}")


def download_file(file_id: str, dest: Path, expected_size: int = 0, retries: int = 5):
    if dest.exists() and dest.stat().st_size > 1000:
        if expected_size == 0 or dest.stat().st_size == expected_size:
            return
    dest.parent.mkdir(parents=True, exist_ok=True)
    for attempt in range(retries):
        p = subprocess.run(
            ["gdrive", "readonly", "download", file_id, "--out", str(dest)],
            capture_output=True,
            text=True,
        )
        if p.returncode == 0 and dest.exists() and dest.stat().st_size > 1000:
            return
        if ("rateLimit" in p.stderr or "Quota exceeded" in p.stderr) and attempt < retries - 1:
            time.sleep(min(20, 4 * (attempt + 1)))
            continue
        raise RuntimeError(f"gdrive download failed for {file_id} -> {dest}: {p.stderr.strip()}")


def trim_and_fit(im: Image.Image, max_size: int, bottom_align: bool = True) -> Image.Image:
    bbox = im.getbbox()
    if bbox:
        im = im.crop(bbox)
    w, h = im.size
    if max(w, h) == 0:
        return Image.new("RGBA", (max_size, max_size), (0, 0, 0, 0))
    scale = (max_size * 0.94) / max(w, h)
    nw = max(1, int(round(w * scale)))
    nh = max(1, int(round(h * scale)))
    resized = im.resize((nw, nh), Image.Resampling.LANCZOS)
    canvas = Image.new("RGBA", (max_size, max_size), (0, 0, 0, 0))
    ox = (max_size - nw) // 2
    oy = (max_size - nh - int(max_size * 0.02)) if bottom_align else (max_size - nh) // 2
    canvas.paste(resized, (ox, max(0, oy)), resized)
    return canvas


def remove_white_bg_floodfill(im: Image.Image, threshold: int = 236, soft: int = 24, work_max: int = 840) -> Image.Image:
    """Edge-connected flood fill + enclosed pure-white pocket cleanup with anti-aliased fringe softening."""
    im = im.convert("RGBA")
    w, h = im.size
    if max(w, h) > work_max:
        scale = work_max / max(w, h)
        im = im.resize((int(round(w * scale)), int(round(h * scale))), Image.Resampling.LANCZOS)
    w, h = im.size
    px = im.load()

    def is_bg_like(r, g, b):
        return r >= threshold and g >= threshold and b >= threshold and (max(r, g, b) - min(r, g, b)) <= 24

    def is_pure_white(r, g, b):
        return r >= 242 and g >= 242 and b >= 242 and (max(r, g, b) - min(r, g, b)) <= 10

    visited = bytearray(w * h)
    q = deque()

    # Pass 1: Seed edge-connected background from all 4 borders
    for x in range(w):
        for y in (0, h - 1):
            idx = y * w + x
            if not visited[idx] and is_bg_like(*px[x, y][:3]):
                visited[idx] = 1
                q.append((x, y))
    for y in range(h):
        for x in (0, w - 1):
            idx = y * w + x
            if not visited[idx] and is_bg_like(*px[x, y][:3]):
                visited[idx] = 1
                q.append((x, y))

    while q:
        cx, cy = q.popleft()
        px[cx, cy] = (0, 0, 0, 0)
        for nx, ny in ((cx - 1, cy), (cx + 1, cy), (cx, cy - 1), (cx, cy + 1)):
            if 0 <= nx < w and 0 <= ny < h:
                idx = ny * w + nx
                if not visited[idx] and is_bg_like(*px[nx, ny][:3]):
                    visited[idx] = 1
                    q.append((nx, ny))

    # Pass 2: Remove enclosed neutral pure-white paper pockets (plumes, reins, spokes, ropes, legs)
    # Require neutral high luminance so warm eyes/teeth/ivory highlights stay intact.
    pocket_seen = bytearray(visited)
    expand_q = deque()
    for y in range(h):
        for x in range(w):
            idx = y * w + x
            if pocket_seen[idx] or not is_pure_white(*px[x, y][:3]):
                continue
            comp = []
            cq = deque([(x, y)])
            pocket_seen[idx] = 1
            sum_r = sum_g = sum_b = 0
            while cq:
                cx, cy = cq.popleft()
                r, g, b, _ = px[cx, cy]
                comp.append((cx, cy))
                sum_r += r
                sum_g += g
                sum_b += b
                for nx, ny in ((cx - 1, cy), (cx + 1, cy), (cx, cy - 1), (cx, cy + 1)):
                    if 0 <= nx < w and 0 <= ny < h:
                        ni = ny * w + nx
                        if not pocket_seen[ni] and is_pure_white(*px[nx, ny][:3]):
                            pocket_seen[ni] = 1
                            cq.append((nx, ny))
            n = len(comp)
            if n >= 55:
                mr, mg, mb = sum_r / n, sum_g / n, sum_b / n
                # True paper background pockets are near-neutral pure white (spread <= 1.2, min >= 251.5);
                # slightly warm teeth/sclera (e.g. ram soldiers, healer eye) fall below this bar.
                if min(mr, mg, mb) >= 251.5 and (max(mr, mg, mb) - min(mr, mg, mb)) <= 1.2:
                    for cx, cy in comp:
                        px[cx, cy] = (0, 0, 0, 0)
                        visited[cy * w + cx] = 1
                        expand_q.append((cx, cy))

    # Expand cleared pockets into adjacent near-white bg pixels so thin pocket edges are clean
    while expand_q:
        cx, cy = expand_q.popleft()
        for nx, ny in ((cx - 1, cy), (cx + 1, cy), (cx, cy - 1), (cx, cy + 1)):
            if 0 <= nx < w and 0 <= ny < h:
                ni = ny * w + nx
                if not visited[ni]:
                    r, g, b, _ = px[nx, ny]
                    if r >= 238 and g >= 238 and b >= 238 and (max(r, g, b) - min(r, g, b)) <= 18:
                        px[nx, ny] = (0, 0, 0, 0)
                        visited[ni] = 1
                        expand_q.append((nx, ny))

    # Pass 3: Soften 1px fringe bordering transparent background to eliminate white halos
    soft_px = []
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if a == 0:
                continue
            adj_trans = False
            for nx, ny in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)):
                if 0 <= nx < w and 0 <= ny < h and px[nx, ny][3] == 0:
                    adj_trans = True
                    break
            if adj_trans and r >= (threshold - soft) and g >= (threshold - soft) and b >= (threshold - soft) and (max(r, g, b) - min(r, g, b)) <= 24:
                lum = (r + g + b) / 3.0
                na = 0 if lum >= threshold else int(max(0, min(255, (threshold - lum) / soft * 255)))
                soft_px.append((x, y, r, g, b, na))

    for x, y, r, g, b, na in soft_px:
        px[x, y] = (r, g, b, na)

    return im


def probe_duration(path: Path) -> float:
    out = subprocess.check_output(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(path)],
        text=True,
    ).strip()
    return float(out)


def compute_rms_windows(path: Path, win_sec: float = 0.5, sr: int = 16000) -> list[float]:
    p = subprocess.run(
        ["ffmpeg", "-v", "error", "-i", str(path), "-ac", "1", "-ar", str(sr), "-f", "s16le", "-"],
        capture_output=True,
        check=True,
    )
    data = p.stdout
    samples_per_win = int(sr * win_sec)
    bytes_per_win = samples_per_win * 2
    vals = []
    for off in range(0, len(data) - bytes_per_win + 1, bytes_per_win):
        shorts = struct.unpack(f"<{samples_per_win}h", memoryview(data)[off : off + bytes_per_win])
        vals.append(math.sqrt(sum(x * x for x in shorts) / samples_per_win) / 32768.0)
    return vals


def find_sfx_window(path: Path, target_dur: float = SFX_DUR_SEC) -> tuple[float, float]:
    """Select a punchy high-energy onset section using 0.5s RMS windows."""
    total_dur = probe_duration(path)
    dur = min(target_dur, total_dur)
    win_sec = 0.5
    vals = compute_rms_windows(path, win_sec=win_sec)
    win_len = max(1, int(round(dur / win_sec)))
    if len(vals) <= win_len:
        return 0.0, dur

    peak_rms = max(vals) or 0.001
    best_score = -1.0
    best_start = 0.0
    for i in range(0, len(vals) - win_len + 1):
        seg = vals[i : i + win_len]
        mean_e = sum(seg) / len(seg)
        prev_e = vals[i - 1] if i > 0 else 0.0
        onset = max(0.0, seg[0] - prev_e) + max(0.0, (seg[1] if len(seg) > 1 else 0.0) - seg[0]) * 0.5
        score = mean_e * 0.85 + max(seg[:3]) * 0.25 + onset * 0.35
        if seg[0] < peak_rms * 0.12:
            score *= 0.65
        if score > best_score:
            best_score = score
            best_start = i * win_sec

    best_start = min(best_start, max(0.0, total_dur - dur))
    return best_start, dur


def find_lead_trim(path: Path, max_trim: float = 5.0, min_rms: float = 0.05) -> float:
    """Skip leading near-silence so looping BGM/AMB enters smoothly."""
    vals = compute_rms_windows(path, win_sec=0.5)[: int(max_trim / 0.5) + 2]
    for idx, rms in enumerate(vals):
        if rms >= min_rms:
            return min(max_trim, max(0.0, idx * 0.5 - 0.1))
    return 0.0


def encode_mp3(src: Path, dest: Path, start: float, dur: float, bitrate: str, fade_in: float, fade_out: float):
    dest.parent.mkdir(parents=True, exist_ok=True)
    fade_out_start = max(0.0, dur - fade_out)
    af = f"afade=t=in:st=0:d={fade_in:.2f},afade=t=out:st={fade_out_start:.2f}:d={fade_out:.2f}"
    cmd = [
        "ffmpeg",
        "-y",
        "-v",
        "error",
        "-ss",
        f"{start:.3f}",
        "-i",
        str(src),
        "-t",
        f"{dur:.3f}",
        "-vn",
        "-ar",
        "44100",
        "-ac",
        "2",
        "-c:a",
        "libmp3lame",
        "-b:a",
        bitrate,
        "-af",
        af,
        "-write_xing",
        "1",
        str(dest),
    ]
    subprocess.check_call(cmd)


def sync_maps():
    print("Syncing 4 battle maps (1920x1080 WebP q85)...")
    for mid, spec in MAP_SOURCES.items():
        out_path = OUT_MAPS / f"{mid}.webp"
        if out_path.exists():
            try:
                with Image.open(out_path) as existing:
                    if existing.size == (1920, 1080):
                        print(f"  [map OK] {mid}.webp ({out_path.stat().st_size // 1024} KB)")
                        continue
            except Exception:
                pass
        preview = spec["local_preview"]
        if preview and preview.exists():
            src_path = preview
        else:
            src_path = RAW_DIR / "maps" / f"{mid}.jpg"
            download_file(spec["drive_id"], src_path)
        with Image.open(src_path) as im:
            rgb = im.convert("RGB").resize((1920, 1080), Image.Resampling.LANCZOS)
            rgb.save(out_path, "WEBP", quality=85, method=4)
        print(f"  [map] {mid}.webp ({out_path.stat().st_size // 1024} KB)")


def sync_audio(force: bool = False):
    if shutil.which("ffmpeg") is None or shutil.which("ffprobe") is None:
        raise RuntimeError("ffmpeg/ffprobe not installed; run: sudo apt-get install -y ffmpeg")

    print("Syncing & optimizing 21 audio files from Google Drive...")
    for group_name, cfg in AUDIO_SPECS.items():
        needed = cfg["files"]
        # Only query Drive if any raw file is missing
        missing_raw = [fname for fname in needed if not (RAW_AUDIO_DIR / group_name / fname).exists()]
        if missing_raw:
            listing = {f["name"]: f for f in run_gdrive_ls(cfg["folder_id"])}
            for fname in missing_raw:
                if fname not in listing:
                    raise RuntimeError(f"Missing expected Drive file '{fname}' in folder {cfg['folder_id']}")
                entry = listing[fname]
                raw_path = RAW_AUDIO_DIR / group_name / fname
                download_file(entry["id"], raw_path, expected_size=int(entry.get("size", 0)))
                print(f"  [dl] {group_name}/{fname}")

        for fname, outputs in needed.items():
            raw_path = RAW_AUDIO_DIR / group_name / fname
            if not raw_path.exists():
                raise RuntimeError(f"Raw audio missing: {raw_path}")

            first_out_name, kind = outputs[0]
            first_out = OUT_AUDIO / first_out_name
            if force or not first_out.exists():
                total_dur = probe_duration(raw_path)
                if kind == "sfx":
                    start, dur = find_sfx_window(raw_path, SFX_DUR_SEC)
                    encode_mp3(raw_path, first_out, start, dur, SFX_BITRATE, fade_in=0.06, fade_out=0.45)
                    print(f"  [sfx] {first_out_name:24s} <- {fname} (start={start:.1f}s dur={dur:.2f}s)")
                elif kind == "amb":
                    lead = find_lead_trim(raw_path, max_trim=5.0, min_rms=0.06)
                    dur = min(AMB_DUR_SEC, max(5.0, total_dur - lead))
                    start = min(lead, max(0.0, total_dur - dur))
                    encode_mp3(raw_path, first_out, start, dur, AMB_BITRATE, fade_in=1.50, fade_out=2.00)
                    print(f"  [amb] {first_out_name:24s} <- {fname} (start={start:.1f}s dur={dur:.2f}s)")
                else:
                    lead = find_lead_trim(raw_path, max_trim=1.0, min_rms=0.04)
                    dur = min(BGM_MAX_SEC, max(5.0, total_dur - lead))
                    start = min(lead, max(0.0, total_dur - dur))
                    encode_mp3(raw_path, first_out, start, dur, BGM_BITRATE, fade_in=0.08, fade_out=2.20)
                    print(f"  [bgm] {first_out_name:24s} <- {fname} (start={start:.1f}s dur={dur:.2f}s)")

            # Duplicate aliases (e.g. bgm_boss.mp3 -> bgm_hulao_pass_boss.mp3)
            for alias_name, _ in outputs[1:]:
                alias_out = OUT_AUDIO / alias_name
                if force or not alias_out.exists():
                    shutil.copy2(first_out, alias_out)
                    print(f"  [copy] {alias_name:23s} <- {first_out_name}")

    readme = (
        "熱插拔外部音檔說明（v2.0）：\n"
        "- bgm_title.mp3                    : 主畫面背景音樂（Gate of Valor）\n"
        "- bgm_battle.mp3 / bgm_boss.mp3    : 預設一般／首領戰回退音樂\n"
        "- bgm_<mapId>.mp3 / _boss.mp3      : 四大地圖專屬音樂（hulao_pass, changban, chibi, wuzhang）\n"
        "- amb_<mapId>.mp3                  : 地圖低音量環境音（changban, chibi, wuzhang）\n"
        "- sfx_<name>.mp3                   : 關鍵戰場音效（bridge_roar, cavalry_charge, spear_flurry,\n"
        "                                     east_wind, fire_ships, naval_horn, sima_arrive, star_lamp）\n"
        "- voice_<武將id>.mp3               : 選用武將無雙大招語音（例：voice_guan_yu.mp3）\n"
        "若移除或缺少任一音檔，遊戲會自動使用內建 Web Audio 古風五聲音階合成音樂與音效。\n"
    )
    (OUT_AUDIO / "README.txt").write_text(readme, encoding="utf-8")


def main():
    import sys

    force_audio = "--force-audio" in sys.argv
    force_portraits = "--force-portraits" in sys.argv
    for d in (OUT_GENERALS, OUT_ENEMIES, OUT_TITLES, OUT_MAPS, OUT_AUDIO, RAW_DIR, RAW_AUDIO_DIR):
        d.mkdir(parents=True, exist_ok=True)

    def needs_regen(out_path: Path, expected_size: tuple[int, int]) -> bool:
        if force_portraits or not out_path.exists():
            return True
        try:
            with Image.open(out_path) as existing:
                return existing.size != expected_size
        except Exception:
            return True

    def map_enemy_id(filename: str) -> str:
        stem = Path(filename).stem.strip()
        if stem in ENEMY_ID_MAP:
            return ENEMY_ID_MAP[stem]
        norm = re.sub(r"\s+", "_", stem)
        if norm in ENEMY_ID_MAP:
            return ENEMY_ID_MAP[norm]
        return re.sub(r"\W+", "_", stem)

    # 1. Generals (48 RGBA PNGs -> 560x560 WebP q88)
    raw_gens = sorted((RAW_DIR / "generals").glob("*.png"))
    if len(raw_gens) < 48:
        print("Fetching generals list...")
        gen_files = run_gdrive_ls(FOLDERS["generals"])
        for f in gen_files:
            download_file(f["id"], RAW_DIR / "generals" / f["name"])
        raw_gens = sorted((RAW_DIR / "generals").glob("*.png"))
    gen_ok = 0
    for raw_path in raw_gens:
        m = re.search(r"_([a-z_]+)\.png$", raw_path.name)
        gid = m.group(1) if m else raw_path.stem
        out_path = OUT_GENERALS / f"{gid}.webp"
        if not needs_regen(out_path, (GENERAL_SIZE, GENERAL_SIZE)):
            gen_ok += 1
            continue
        with Image.open(raw_path) as src_im:
            im = trim_and_fit(src_im.convert("RGBA"), GENERAL_SIZE, bottom_align=True)
            im.save(out_path, "WEBP", quality=GENERAL_QUALITY, method=4)
        gen_ok += 1
        print(f"  [gen {gen_ok}/{len(raw_gens)}] {gid}.webp ({GENERAL_SIZE}x{GENERAL_SIZE})")
    print(f"Generals ready: {gen_ok} webp @ {GENERAL_SIZE}x{GENERAL_SIZE} q{GENERAL_QUALITY}.")

    # 2. Enemies (19 JPGs -> edge + enclosed pure-white pocket removal -> 420x420 WebP q88)
    raw_ens = sorted((RAW_DIR / "enemies").glob("*.jpg"))
    if len(raw_ens) < 19:
        print("Fetching enemies list...")
        en_files = run_gdrive_ls(FOLDERS["enemies"])
        for f in en_files:
            download_file(f["id"], RAW_DIR / "enemies" / f["name"])
        raw_ens = sorted((RAW_DIR / "enemies").glob("*.jpg"))
    en_ok = 0
    for raw_path in raw_ens:
        eid = map_enemy_id(raw_path.name)
        out_path = OUT_ENEMIES / f"{eid}.webp"
        if not needs_regen(out_path, (ENEMY_SIZE, ENEMY_SIZE)):
            en_ok += 1
            continue
        with Image.open(raw_path) as src_im:
            im = remove_white_bg_floodfill(src_im, threshold=236, soft=24, work_max=ENEMY_SIZE * 2)
            im = trim_and_fit(im, ENEMY_SIZE, bottom_align=True)
            im.save(out_path, "WEBP", quality=ENEMY_QUALITY, method=4)
        en_ok += 1
        print(f"  [en {en_ok}/{len(raw_ens)}] {eid}.webp ({ENEMY_SIZE}x{ENEMY_SIZE})")
    print(f"Enemies ready: {en_ok} webp @ {ENEMY_SIZE}x{ENEMY_SIZE} q{ENEMY_QUALITY}.")

    # 3. Title screens (5 JPGs -> 1920x1080 WebP)
    existing_titles = list(OUT_TITLES.glob("*.webp"))
    if len(existing_titles) < 5:
        print("Fetching title screens...")
        t_files = run_gdrive_ls(FOLDERS["titles"])
        for f in t_files:
            stem = Path(f["name"]).stem
            tid = next((en for zh, en in TITLE_ID_MAP.items() if zh in stem), stem)
            out_path = OUT_TITLES / f"{tid}.webp"
            if out_path.exists():
                continue
            raw_path = RAW_DIR / "titles" / f["name"]
            download_file(f["id"], raw_path)
            im = Image.open(raw_path).convert("RGB").resize((1920, 1080), Image.Resampling.LANCZOS)
            im.save(out_path, "WEBP", quality=82, method=4)
            print(f"  [title] {tid}.webp")
    else:
        print(f"Titles already present ({len(existing_titles)} webp).")

    # 4. Maps (all 4 battle maps -> 1920x1080 WebP q85)
    sync_maps()

    # 5. Audio (21 MP3s -> optimized BGM/AMB/SFX)
    sync_audio(force=force_audio)

    # Print total size summary
    total_bytes = sum(p.stat().st_size for p in (ROOT / "assets").rglob("*") if p.is_file())
    print(f"DONE! Optimized assets total size: {total_bytes / 1024 / 1024:.2f} MB")


if __name__ == "__main__":
    main()
