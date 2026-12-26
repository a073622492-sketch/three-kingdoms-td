#!/usr/bin/env python3
"""Download and optimize Three Kingdoms TD assets from Google Drive."""
import json
import os
import re
import subprocess
import sys
from collections import deque
from pathlib import Path
from PIL import Image, ImageFilter

ROOT = Path("/home/antigravity/three-kingdoms-td")
RAW_DIR = ROOT / ".raw_assets"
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
}

TITLE_ID_MAP = {
    "勇武": "yongwu",
    "出征": "chuzheng",
    "型男": "xingnan",
    "決戰": "juezhan",
    "美人": "meiren",
}


def run_gdrive_ls(folder_id: str):
    out = subprocess.check_output(["gdrive", "readonly", "ls", folder_id, "--json"])
    return json.loads(out.decode("utf-8"))


def download_file(file_id: str, dest: Path):
    if dest.exists() and dest.stat().st_size > 1000:
        return
    dest.parent.mkdir(parents=True, exist_ok=True)
    subprocess.check_call(
        ["gdrive", "readonly", "download", file_id, "--out", str(dest)],
        stdout=subprocess.DEVNULL,
    )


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


def remove_white_bg_floodfill(im: Image.Image, threshold: int = 236, soft: int = 20) -> Image.Image:
    """Edge-connected flood fill to remove pure white background cleanly while keeping interior whites."""
    im = im.convert("RGBA")
    # Downscale first for speed & cleaner anti-aliased edge handling
    work_max = 640
    w, h = im.size
    if max(w, h) > work_max:
        scale = work_max / max(w, h)
        im = im.resize((int(w * scale), int(h * scale)), Image.Resampling.LANCZOS)
    w, h = im.size
    px = im.load()

    def is_bg_like(r, g, b):
        # White / very light warm-gray paper background (and faint ground shadow near white)
        return r >= threshold and g >= threshold and b >= threshold and (max(r, g, b) - min(r, g, b)) <= 24

    visited = bytearray(w * h)
    q = deque()

    # Seed from all 4 borders
    for x in range(w):
        for y in (0, h - 1):
            idx = y * w + x
            if not visited[idx]:
                r, g, b, _ = px[x, y]
                if is_bg_like(r, g, b):
                    visited[idx] = 1
                    q.append((x, y))
    for y in range(h):
        for x in (0, w - 1):
            idx = y * w + x
            if not visited[idx]:
                r, g, b, _ = px[x, y]
                if is_bg_like(r, g, b):
                    visited[idx] = 1
                    q.append((x, y))

    while q:
        cx, cy = q.popleft()
        px[cx, cy] = (0, 0, 0, 0)
        for nx, ny in ((cx - 1, cy), (cx + 1, cy), (cx, cy - 1), (cx, cy + 1)):
            if 0 <= nx < w and 0 <= ny < h:
                idx = ny * w + nx
                if not visited[idx]:
                    r, g, b, _ = px[nx, ny]
                    if is_bg_like(r, g, b):
                        visited[idx] = 1
                        q.append((nx, ny))

    # Gentle feathering on 1px fringe bordering transparent background to eliminate white halo
    soft_px = []
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if a == 0:
                continue
            # Check if adjacent to transparent pixel
            adj_trans = False
            for nx, ny in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)):
                if 0 <= nx < w and 0 <= ny < h and px[nx, ny][3] == 0:
                    adj_trans = True
                    break
            if adj_trans and r >= (threshold - soft) and g >= (threshold - soft) and b >= (threshold - soft):
                lum = (r + g + b) / 3.0
                if lum >= threshold:
                    na = 0
                else:
                    na = int(max(0, min(255, (threshold - lum) / soft * 255)))
                soft_px.append((x, y, r, g, b, na))

    for x, y, r, g, b, na in soft_px:
        px[x, y] = (r, g, b, na)

    return im


def main():
    for d in (OUT_GENERALS, OUT_ENEMIES, OUT_TITLES, OUT_MAPS, OUT_AUDIO, RAW_DIR):
        d.mkdir(parents=True, exist_ok=True)

    # 1. Generals (48 RGBA PNGs -> 320x320 WebP)
    print("Fetching generals list...")
    gen_files = run_gdrive_ls(FOLDERS["generals"])
    print(f"Found {len(gen_files)} generals.")
    gen_ok = 0
    for f in gen_files:
        name = f["name"]
        m = re.search(r"_([a-z_]+)\.png$", name)
        gid = m.group(1) if m else Path(name).stem
        out_path = OUT_GENERALS / f"{gid}.webp"
        if out_path.exists():
            gen_ok += 1
            continue
        raw_path = RAW_DIR / "generals" / name
        download_file(f["id"], raw_path)
        im = Image.open(raw_path).convert("RGBA")
        im = trim_and_fit(im, 320, bottom_align=True)
        im.save(out_path, "WEBP", quality=86, method=4)
        gen_ok += 1
        print(f"  [gen {gen_ok}/{len(gen_files)}] {gid}.webp")

    # 2. Enemies (18 JPGs -> flood-fill transparent -> 280x280 WebP)
    print("Fetching enemies list...")
    en_files = run_gdrive_ls(FOLDERS["enemies"])
    print(f"Found {len(en_files)} enemies.")
    en_ok = 0
    for f in en_files:
        stem = Path(f["name"]).stem.strip()
        eid = ENEMY_ID_MAP.get(stem, re.sub(r"\W+", "_", stem))
        out_path = OUT_ENEMIES / f"{eid}.webp"
        if out_path.exists():
            en_ok += 1
            continue
        raw_path = RAW_DIR / "enemies" / f["name"]
        download_file(f["id"], raw_path)
        im = Image.open(raw_path)
        im = remove_white_bg_floodfill(im, threshold=236, soft=24)
        im = trim_and_fit(im, 280, bottom_align=True)
        im.save(out_path, "WEBP", quality=86, method=4)
        en_ok += 1
        print(f"  [en {en_ok}/{len(en_files)}] {eid}.webp")

    # 3. Title screens (5 JPGs -> 1920x1080 WebP)
    print("Fetching title screens...")
    t_files = run_gdrive_ls(FOLDERS["titles"])
    for f in t_files:
        stem = Path(f["name"]).stem
        tid = None
        for zh, en in TITLE_ID_MAP.items():
            if zh in stem:
                tid = en
                break
        tid = tid or stem
        out_path = OUT_TITLES / f"{tid}.webp"
        if out_path.exists():
            continue
        raw_path = RAW_DIR / "titles" / f["name"]
        download_file(f["id"], raw_path)
        im = Image.open(raw_path).convert("RGB").resize((1920, 1080), Image.Resampling.LANCZOS)
        im.save(out_path, "WEBP", quality=82, method=4)
        print(f"  [title] {tid}.webp")

    # 4. Maps (Hulao Pass -> 1920x1080 WebP)
    print("Fetching maps...")
    m_files = run_gdrive_ls(FOLDERS["maps"])
    for f in m_files:
        stem = Path(f["name"]).stem
        mid = "hulao_pass" if "Hulao" in stem or "虎牢" in stem else stem
        out_path = OUT_MAPS / f"{mid}.webp"
        if out_path.exists():
            continue
        raw_path = RAW_DIR / "maps" / f["name"]
        download_file(f["id"], raw_path)
        im = Image.open(raw_path).convert("RGB").resize((1920, 1080), Image.Resampling.LANCZOS)
        im.save(out_path, "WEBP", quality=85, method=4)
        print(f"  [map] {mid}.webp")

    # Audio README
    readme = (
        "熱插拔外部音檔說明（選用）：\n"
        "- bgm_title.mp3  : 主畫面背景音樂\n"
        "- bgm_battle.mp3 : 戰場背景音樂\n"
        "- bgm_boss.mp3   : BOSS 波背景音樂\n"
        "- voice_<武將id>.mp3 : 武將無雙大招語音（例：voice_guan_yu.mp3、voice_lu_bu.mp3）\n"
        "沒有放入音檔時，遊戲會自動使用內建 Web Audio 古風合成音樂與音效。\n"
    )
    (OUT_AUDIO / "README.txt").write_text(readme, encoding="utf-8")

    # Print total size summary
    total_bytes = sum(p.stat().st_size for p in (ROOT / "assets").rglob("*") if p.is_file())
    print(f"DONE! Optimized assets total size: {total_bytes / 1024 / 1024:.2f} MB")


if __name__ == "__main__":
    main()
