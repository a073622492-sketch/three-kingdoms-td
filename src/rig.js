// 2D 骨骼關節分件動作引擎 v3.0（《三國守城錄：墨卷群雄》）
// 支援：離屏分件切割與軟邊羽化（頭／軀幹／持武手臂／雙腿／車輪）、
//       7 態動作狀態機（idle / run / attack / skill / ult / hurt / die）、
//       Q 版多關節三國親兵與義兵、Lv.1–Lv.4 四大兵種水墨防禦塔建築、孔明天燈飛兵裝備。
// 瀏覽器 Canvas2D 完整運作；無頭 Node.js 環境安全降級。

import { getRigProfile } from './data/rig_profiles.js';

const PART_SIZE = 240;

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function easeOutCubic(t) {
  const k = 1 - clamp(t, 0, 1);
  return 1 - k * k * k;
}

function easeInOutQuad(t) {
  const k = clamp(t, 0, 1);
  return k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
}

function makeCanvas(w, h) {
  if (typeof document === 'undefined' || !document.createElement) return null;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function sampleEdgeColor(ctx, x, y, fallback = '#2f241c') {
  try {
    const px = ctx.getImageData(clamp(Math.round(x), 0, PART_SIZE - 1), clamp(Math.round(y), 0, PART_SIZE - 1), 1, 1).data;
    if (px[3] > 80) {
      return `rgba(${Math.round(px[0] * 0.72)}, ${Math.round(px[1] * 0.72)}, ${Math.round(px[2] * 0.72)}, 0.85)`;
    }
  } catch {
    // Canvas tainted or headless; fall through cleanly.
  }
  return fallback;
}

function applyVerticalFeather(ctx, w, h, topStart, topEnd, botStart, botEnd) {
  ctx.save();
  ctx.globalCompositeOperation = 'destination-in';
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  const ts = clamp(topStart, 0, 1);
  const te = clamp(Math.max(ts + 0.001, topEnd), 0, 1);
  const bs = clamp(Math.max(te, botStart), 0, 1);
  const be = clamp(Math.max(bs + 0.001, botEnd), 0, 1);
  if (ts > 0) {
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(ts, 'rgba(0,0,0,0)');
  } else {
    grad.addColorStop(0, 'rgba(0,0,0,1)');
  }
  if (te > 0 && ts > 0) grad.addColorStop(te, 'rgba(0,0,0,1)');
  grad.addColorStop(bs, 'rgba(0,0,0,1)');
  if (be < 1) {
    grad.addColorStop(be, 'rgba(0,0,0,0)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
  } else {
    grad.addColorStop(1, 'rgba(0,0,0,0)');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();
}

function applyHorizontalKeep(ctx, w, h, keepSide, cutX, featherPx) {
  ctx.save();
  ctx.globalCompositeOperation = 'destination-in';
  const f = featherPx / w;
  const cx = clamp(cutX, 0.02, 0.98);
  const grad = ctx.createLinearGradient(0, 0, w, 0);
  if (keepSide === 'right') {
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(clamp(cx - f, 0, 1), 'rgba(0,0,0,0)');
    grad.addColorStop(clamp(cx + f, 0, 1), 'rgba(0,0,0,1)');
    grad.addColorStop(1, 'rgba(0,0,0,1)');
  } else {
    grad.addColorStop(0, 'rgba(0,0,0,1)');
    grad.addColorStop(clamp(cx - f, 0, 1), 'rgba(0,0,0,1)');
    grad.addColorStop(clamp(cx + f, 0, 1), 'rgba(0,0,0,0)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();
}

function eraseOuterStrip(ctx, w, h, side, cutX, y0, y1, featherPx) {
  ctx.save();
  ctx.globalCompositeOperation = 'destination-out';
  const f = featherPx / w;
  const cx = clamp(cutX, 0.04, 0.96);
  const grad = ctx.createLinearGradient(0, 0, w, 0);
  if (side === 'right') {
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(clamp(cx - f * 0.4, 0, 1), 'rgba(0,0,0,0)');
    grad.addColorStop(clamp(cx + f * 1.1, 0, 1), 'rgba(0,0,0,1)');
    grad.addColorStop(1, 'rgba(0,0,0,1)');
  } else {
    grad.addColorStop(0, 'rgba(0,0,0,1)');
    grad.addColorStop(clamp(cx - f * 1.1, 0, 1), 'rgba(0,0,0,1)');
    grad.addColorStop(clamp(cx + f * 0.4, 0, 1), 'rgba(0,0,0,0)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, y0 * h, w, Math.max(1, (y1 - y0) * h));
  ctx.restore();
}

export class RigSystem {
  constructor() {
    this._cache = new Map();
  }

  clearCache() {
    this._cache.clear();
  }

  /**
   * 離屏切割立繪為可獨立旋轉的關節部件（240x240 快取）。
   * 無頭環境或圖片未載入時安全回傳 null。
   */
  getPartRig(imgSrc, img, profile = null) {
    if (typeof document === 'undefined' || !img || !img.complete || !img.naturalWidth) {
      return null;
    }
    const key = imgSrc || img.src || '';
    if (key && this._cache.has(key)) {
      return this._cache.get(key);
    }

    const prof = profile || getRigProfile(key);
    const S = PART_SIZE;
    const base = makeCanvas(S, S);
    if (!base) return null;
    const bctx = base.getContext('2d');
    if (!bctx) return null;

    bctx.clearRect(0, 0, S, S);
    bctx.drawImage(img, 0, 0, S, S);

    if (prof.rigType === 'vehicle') {
      const wheels = (prof.wheelCenters || [[0.445, 0.855, 0.088], [0.705, 0.80, 0.082]]).map(([wx, wy, wr]) => {
        const rx = Math.max(10, Math.round(wr * 0.80 * S));
        const ry = Math.max(10, Math.round(wr * 1.00 * S));
        const size = ry * 2;
        const wc = makeCanvas(size, size);
        const wctx = wc?.getContext('2d');
        if (wc && wctx) {
          wctx.save();
          wctx.beginPath();
          wctx.arc(ry, ry, ry - 1, 0, Math.PI * 2);
          wctx.clip();
          // Un-squash elliptical 3/4 wheel into circular sprite for smooth rotation.
          wctx.drawImage(
            base,
            wx * S - rx,
            wy * S - ry,
            rx * 2,
            ry * 2,
            0,
            0,
            size,
            size,
          );
          wctx.restore();
          // Soft rim vignette so rotated hub blends into wheel well.
          const rim = wctx.createRadialGradient(ry, ry, ry * 0.65, ry, ry, ry);
          rim.addColorStop(0, 'rgba(0,0,0,0)');
          rim.addColorStop(1, 'rgba(20,14,10,0.28)');
          wctx.fillStyle = rim;
          wctx.globalCompositeOperation = 'source-atop';
          wctx.fillRect(0, 0, size, size);
        }
        return { canvas: wc, wx, wy, wr, rxRatio: 0.80 };
      });

      const chassis = makeCanvas(S, S);
      const cctx = chassis.getContext('2d');
      cctx.drawImage(base, 0, 0);
      // Softly darken wheel interiors on chassis so spinning wheels leave no bright gap.
      for (const w of wheels) {
        cctx.save();
        cctx.globalCompositeOperation = 'destination-out';
        const gr = w.wr * S * 0.92;
        const grad = cctx.createRadialGradient(w.wx * S, w.wy * S, gr * 0.25, w.wx * S, w.wy * S, gr);
        grad.addColorStop(0, 'rgba(0,0,0,0.92)');
        grad.addColorStop(0.75, 'rgba(0,0,0,0.75)');
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        cctx.fillStyle = grad;
        cctx.translate(w.wx * S, w.wy * S);
        cctx.scale(w.rxRatio, 1);
        cctx.beginPath();
        cctx.arc(0, 0, gr, 0, Math.PI * 2);
        cctx.fill();
        cctx.restore();

        // Dark recessed wheel-well backing underneath.
        cctx.save();
        cctx.globalCompositeOperation = 'destination-over';
        cctx.fillStyle = 'rgba(28, 20, 14, 0.72)';
        cctx.translate(w.wx * S, w.wy * S);
        cctx.scale(w.rxRatio, 1);
        cctx.beginPath();
        cctx.arc(0, 0, w.wr * S * 0.86, 0, Math.PI * 2);
        cctx.fill();
        cctx.restore();
      }

      const rig = { type: 'vehicle', size: S, profile: prof, base, chassis, wheels };
      if (key) this._cache.set(key, rig);
      return rig;
    }

    const [bx0, , bx1] = prof.bbox || [0.16, 0.08, 0.84, 0.92];
    const bw = Math.max(0.22, bx1 - bx0);
    const headSplitY = clamp(prof.headSplitY ?? 0.43, 0.36, 0.50);
    const hipSplitY = clamp(prof.hipSplitY ?? 0.73, 0.64, 0.80);
    const [shX, shY] = prof.shoulderPivot || [0.58, 0.48];
    const [lhX, lhY] = prof.leftHip || [0.42, hipSplitY - 0.01];
    const [rhX, rhY] = prof.rightHip || [0.58, hipSplitY - 0.01];
    const cx = (lhX + rhX) * 0.5;
    const weaponSide = prof.weaponSide === 'left' ? 'left' : 'right';

    // Outer ~34% of bbox width relative to shoulder socket so the full arm + weapon come off cleanly.
    const armCutX = weaponSide === 'right'
      ? clamp(Math.min(shX + 0.015, bx1 - bw * 0.34), 0.32, 0.82)
      : clamp(Math.max(shX - 0.015, bx0 + bw * 0.34), 0.18, 0.68);
    const armY0 = 0.04;
    const armY1 = clamp(prof.weaponArmMaxY ?? Math.min(0.84, hipSplitY + 0.06), 0.52, 0.86);

    // 1. weaponArm (lateral weapon + arm, softly feathered inward toward shoulderPivot)
    const weaponArm = makeCanvas(S, S);
    const wactx = weaponArm.getContext('2d');
    wactx.drawImage(base, 0, 0);
    applyHorizontalKeep(wactx, S, S, weaponSide, armCutX, 10);
    applyVerticalFeather(wactx, S, S, armY0, armY0 + 0.035, armY1 - (prof.weaponArmMaxY ? 0.06 : 0.03), armY1 + 0.015);

    // 2. head (0 .. headSplitY + 0.045, remove overlapping outer weapon shaft so no ghost weapon stays behind)
    const head = makeCanvas(S, S);
    const hctx = head.getContext('2d');
    hctx.drawImage(base, 0, 0);
    applyVerticalFeather(hctx, S, S, 0, 0, headSplitY - 0.01, headSplitY + 0.045);
    // Only erase weapon shaft outside head cheek radius so tall hair/helmets remain completely intact.
    const headGuardX = weaponSide === 'right' ? Math.max(armCutX + 0.025, cx + bw * 0.18) : Math.min(armCutX - 0.025, cx - bw * 0.18);
    eraseOuterStrip(hctx, S, S, weaponSide, headGuardX, 0.0, headSplitY + 0.05, 8);

    // 3. torso (headSplitY - 0.03 .. hipSplitY + 0.045) with softly feathered/inpainted shoulder socket
    const torso = makeCanvas(S, S);
    const tctx = torso.getContext('2d');
    const socketColor = sampleEdgeColor(bctx, shX * S, shY * S, '#2b211a');
    tctx.drawImage(base, 0, 0);
    applyVerticalFeather(tctx, S, S, Math.max(0, headSplitY - 0.035), headSplitY + 0.01, hipSplitY - 0.01, hipSplitY + 0.045);
    // Remove outer weapon strip cleanly while keeping inner shoulder mass intact.
    const torsoEraseX = weaponSide === 'right' ? Math.max(armCutX + 0.02, shX + 0.035) : Math.min(armCutX - 0.02, shX - 0.035);
    eraseOuterStrip(tctx, S, S, weaponSide, torsoEraseX, Math.max(0, armY0 - 0.02), armY1, 10);
    // Subtle soft shoulder-socket patch behind seam so high overhead swings never show a hard rectangular hole.
    tctx.save();
    tctx.globalCompositeOperation = 'destination-over';
    tctx.fillStyle = socketColor;
    tctx.beginPath();
    tctx.ellipse(shX * S, shY * S + 4, 14, 16, 0, 0, Math.PI * 2);
    tctx.fill();
    tctx.restore();

    // 4. leftLeg & rightLeg (hipSplitY - 0.04 .. 1.0, split around torso center cx with feathered seam)
    const leftLeg = makeCanvas(S, S);
    const llctx = leftLeg.getContext('2d');
    llctx.drawImage(base, 0, 0);
    applyVerticalFeather(llctx, S, S, hipSplitY - 0.04, hipSplitY + 0.015, 0.99, 1.0);
    applyHorizontalKeep(llctx, S, S, 'left', cx + 0.015, 9);

    const rightLeg = makeCanvas(S, S);
    const rlctx = rightLeg.getContext('2d');
    rlctx.drawImage(base, 0, 0);
    applyVerticalFeather(rlctx, S, S, hipSplitY - 0.04, hipSplitY + 0.015, 0.99, 1.0);
    applyHorizontalKeep(rlctx, S, S, 'right', cx - 0.015, 9);

    const rig = {
      type: 'biped',
      size: S,
      profile: prof,
      base,
      head,
      torso,
      weaponArm,
      leftLeg,
      rightLeg,
      neckPivot: [cx, headSplitY],
      shoulderPivot: [shX, shY],
      leftHip: [lhX, lhY],
      rightHip: [rhX, rhY],
      cx,
      hipSplitY,
      weaponSide,
    };

    if (key) this._cache.set(key, rig);
    return rig;
  }

  /**
   * 繪製全角色 2D 骨骼關節動作精靈。
   * (x, y) 為地面腳底基準點，與 game.js 既有 drawImage(-sz/2, -sz*0.88, sz, sz) 完全對齊。
   */
  drawRiggedSprite(ctx, img, imgSrc, opts = {}) {
    if (!ctx) return;
    const {
      x = 0,
      y = 0,
      size = 80,
      facing = 1,
      state = 'idle',
      time = 0,
      seed = 0,
      speedRatio = 1,
      attackProgress = 0,
      skillProgress = 0,
      ultProgress = 0,
      hurtProgress = 0,
      deathProgress = 0,
      factionColor = '#fde047',
      role = 'vanguard',
      airOffset = 0,
      filter = '',
      alpha = 1,
    } = opts;

    const prof = getRigProfile(imgSrc, role);
    const rig = this.getPartRig(imgSrc, img, prof);
    const rigType = prof.rigType || 'infantry';
    const scaleUnit = size / 100;
    const dirSign = prof.naturalFacing || 1; // +1: forward is local +X; -1: forward is local -X
    const flipX = (facing >= 0 ? 1 : -1) * dirSign;

    // 預先計算狀態姿勢參數（先算躍起高度以同步縮放地面陰影）
    let bodyX = 0;
    let bodyY = 0;
    let bodyRot = 0;
    let torsoScaleX = 1;
    let torsoScaleY = 1;
    let headRot = 0;
    let headBobY = 0;
    let armRot = 0;
    let armScaleX = 1;
    let leftLegRot = 0;
    let rightLegRot = 0;
    let leftLegLift = 0;
    let rightLegLift = 0;
    let wheelAngle = time * 4.5 * clamp(speedRatio, 0.5, 2.0) + seed;
    let leapY = 0;
    let smearAlpha = 0;
    let smearAngle = 0;
    let chargeAlpha = 0;
    let ultAura = 0;
    let deathAlpha = 1;
    let bowDraw = 0;

    if (state === 'idle') {
      const b = Math.sin(time * 2.6 + seed * 1.7);
      torsoScaleY = 1 + b * 0.026;
      torsoScaleX = 1 - b * 0.014;
      headRot = Math.sin(time * 1.8 + seed) * 0.05 * dirSign;
      headBobY = b * 1.2 * scaleUnit;
      armRot = Math.sin(time * 2.2 + seed * 0.8) * 0.09 * dirSign;
      wheelAngle = Math.sin(time * 0.8 + seed) * 0.05;
    } else if (state === 'run') {
      const freq = rigType === 'cavalry' ? 14 : 11;
      const phase = time * freq * clamp(speedRatio, 0.6, 1.8) + seed;
      const s = Math.sin(phase);
      const bounce = Math.abs(s);

      if (rigType === 'vehicle') {
        bodyY = -bounce * 2.4 * scaleUnit;
        bodyRot = Math.sin(phase * 0.5) * 0.025 * dirSign;
        wheelAngle = phase * 1.4;
      } else if (rigType === 'cavalry') {
        bodyY = -bounce * 6.5 * scaleUnit;
        bodyRot = (0.04 + Math.cos(phase) * 0.08) * dirSign;
        leftLegRot = s * 0.44 * dirSign;
        rightLegRot = -s * 0.44 * dirSign;
        leftLegLift = Math.max(0, -s) * 7.5 * scaleUnit;
        rightLegLift = Math.max(0, s) * 7.5 * scaleUnit;
        armRot = (-s * 0.24 - 0.06) * dirSign;
        headRot = (s * 0.05 + 0.04) * dirSign;
      } else if (rigType === 'beast') {
        bodyY = -bounce * 3.8 * scaleUnit;
        bodyRot = Math.cos(phase) * 0.045 * dirSign;
        leftLegRot = s * 0.30 * dirSign;
        rightLegRot = -s * 0.30 * dirSign;
        leftLegLift = Math.max(0, -s) * 5.0 * scaleUnit;
        rightLegLift = Math.max(0, s) * 5.0 * scaleUnit;
        armRot = -s * 0.18 * dirSign;
      } else {
        bodyY = -bounce * 5.5 * scaleUnit;
        bodyRot = (0.13 + Math.cos(phase) * 0.03) * dirSign;
        leftLegRot = s * 0.48 * dirSign;
        rightLegRot = -s * 0.48 * dirSign;
        leftLegLift = Math.max(0, -s) * 7.0 * scaleUnit;
        rightLegLift = Math.max(0, s) * 7.0 * scaleUnit;
        armRot = -s * 0.26 * dirSign;
        headRot = (-0.05 + Math.sin(phase + 0.5) * 0.04) * dirSign;
      }
    } else if (state === 'attack') {
      const p = clamp(attackProgress, 0, 1);
      if (rigType === 'vehicle') {
        if (p < 0.36) {
          const k = easeOutCubic(p / 0.36);
          bodyX = -10 * k * scaleUnit * dirSign;
          wheelAngle = -k * 0.8;
        } else if (p < 0.68) {
          const k = easeOutCubic((p - 0.36) / 0.32);
          bodyX = (-10 + 28 * k) * scaleUnit * dirSign;
          smearAlpha = Math.sin(k * Math.PI) * 0.8;
          wheelAngle = -0.8 + k * 2.1;
        } else {
          const k = easeInOutQuad((p - 0.68) / 0.32);
          bodyX = 18 * (1 - k) * scaleUnit * dirSign;
          wheelAngle = 1.3 * (1 - k);
        }
      } else if (rigType === 'archer') {
        if (p < 0.36) {
          const k = easeOutCubic(p / 0.36);
          armRot = -0.32 * k * dirSign;
          bodyRot = -0.07 * k * dirSign;
          armScaleX = 1 - k * 0.08;
          bowDraw = k;
        } else if (p < 0.68) {
          const k = easeOutCubic((p - 0.36) / 0.32);
          armRot = (-0.32 + 0.52 * k) * dirSign;
          bodyRot = (-0.07 + 0.14 * k) * dirSign;
          bodyX = 5 * k * scaleUnit * dirSign;
          armScaleX = 0.92 + k * 0.12;
          smearAlpha = Math.sin(k * Math.PI) * 0.95;
          bowDraw = 1 - k;
        } else {
          const k = easeInOutQuad((p - 0.68) / 0.32);
          armRot = 0.20 * (1 - k) * dirSign;
          bodyRot = 0.07 * (1 - k) * dirSign;
          bodyX = 5 * (1 - k) * scaleUnit * dirSign;
        }
      } else if (rigType === 'mage') {
        if (p < 0.36) {
          const k = easeOutCubic(p / 0.36);
          armRot = -0.98 * k * dirSign;
          bodyRot = -0.10 * k * dirSign;
          headRot = -0.10 * k * dirSign;
          chargeAlpha = k * 0.7;
        } else if (p < 0.68) {
          const k = easeOutCubic((p - 0.36) / 0.32);
          armRot = (-0.98 + 1.72 * k) * dirSign;
          bodyRot = (-0.10 + 0.24 * k) * dirSign;
          bodyX = 9 * k * scaleUnit * dirSign;
          smearAlpha = Math.sin(k * Math.PI) * 0.95;
          smearAngle = (-0.2 + k * 0.75) * dirSign;
        } else {
          const k = easeInOutQuad((p - 0.68) / 0.32);
          armRot = 0.74 * (1 - k) * dirSign;
          bodyRot = 0.14 * (1 - k) * dirSign;
          bodyX = 9 * (1 - k) * scaleUnit * dirSign;
        }
      } else {
        // melee / cavalry / beast heavy slash
        if (p < 0.36) {
          const k = easeOutCubic(p / 0.36);
          armRot = -1.18 * k * dirSign;
          bodyRot = -0.12 * k * dirSign;
          headRot = -0.14 * k * dirSign;
          bodyX = -4 * k * scaleUnit * dirSign;
          torsoScaleY = 1 + k * 0.04;
          leftLegRot = -0.12 * k * dirSign;
          rightLegRot = 0.12 * k * dirSign;
        } else if (p < 0.68) {
          const k = easeOutCubic((p - 0.36) / 0.32);
          armRot = (-1.18 + 2.13 * k) * dirSign; // -> +0.95 rad
          bodyRot = (-0.12 + 0.28 * k) * dirSign; // -> +0.16 rad
          headRot = (-0.14 + 0.22 * k) * dirSign;
          bodyX = (-4 + 15 * k) * scaleUnit * dirSign; // -> +11px
          leftLegRot = 0.22 * k * dirSign;
          rightLegRot = -0.24 * k * dirSign;
          smearAlpha = Math.sin(k * Math.PI);
          smearAngle = (-0.4 + k * 1.1) * dirSign;
        } else {
          const k = easeInOutQuad((p - 0.68) / 0.32);
          armRot = 0.95 * (1 - k) * dirSign;
          bodyRot = 0.16 * (1 - k) * dirSign;
          headRot = 0.08 * (1 - k) * dirSign;
          bodyX = 11 * (1 - k) * scaleUnit * dirSign;
          leftLegRot = 0.22 * (1 - k) * dirSign;
          rightLegRot = -0.24 * (1 - k) * dirSign;
        }
      }
    } else if (state === 'skill') {
      const p = clamp(skillProgress, 0, 1);
      if (p < 0.42) {
        const k = easeOutCubic(p / 0.42);
        armRot = -1.25 * k * dirSign;
        bodyRot = -0.14 * k * dirSign;
        headRot = -0.12 * k * dirSign;
        bodyY = -4 * k * scaleUnit;
        chargeAlpha = k;
        torsoScaleX = 1 - k * 0.04;
        torsoScaleY = 1 + k * 0.06;
      } else if (p < 0.72) {
        const k = easeOutCubic((p - 0.42) / 0.30);
        armRot = (-1.25 + 2.25 * k) * dirSign;
        bodyRot = (-0.14 + 0.32 * k) * dirSign;
        bodyX = 15 * k * scaleUnit * dirSign;
        bodyY = -4 * (1 - k) * scaleUnit;
        chargeAlpha = 1 - k * 0.65;
        smearAlpha = Math.min(1, Math.sin(k * Math.PI) * 1.15);
        smearAngle = (-0.45 + k * 1.25) * dirSign;
        ultAura = Math.sin(k * Math.PI) * 0.55;
      } else {
        const k = easeInOutQuad((p - 0.72) / 0.28);
        armRot = 1.0 * (1 - k) * dirSign;
        bodyRot = 0.18 * (1 - k) * dirSign;
        bodyX = 15 * (1 - k) * scaleUnit * dirSign;
      }
    } else if (state === 'ult') {
      const p = clamp(ultProgress, 0, 1);
      if (p < 0.20) {
        // Deep crouch & power gather
        const k = easeOutCubic(p / 0.20);
        bodyY = 7 * k * scaleUnit;
        torsoScaleX = 1 + 0.12 * k;
        torsoScaleY = 1 - 0.12 * k;
        armRot = -0.45 * k * dirSign;
        chargeAlpha = k * 0.85;
        ultAura = k * 0.6;
      } else if (p < 0.58) {
        // Heroic Leap 34px into air (or mage levitation with Bagua halo)
        const k = (p - 0.20) / 0.38;
        const arc = Math.sin(k * Math.PI);
        leapY = (rigType === 'mage' ? 28 + Math.sin(k * Math.PI * 2) * 3 : 34 * arc) * scaleUnit;
        bodyY = 7 * (1 - k) * scaleUnit - leapY;
        torsoScaleX = 1 - 0.06 * arc;
        torsoScaleY = 1 + 0.08 * arc;
        armRot = (-0.45 - 0.97 * easeOutCubic(Math.min(1, k * 1.2))) * dirSign; // -> -1.42 rad
        bodyRot = -0.14 * arc * dirSign;
        headRot = -0.15 * arc * dirSign;
        leftLegRot = -0.28 * arc * dirSign;
        rightLegRot = 0.32 * arc * dirSign;
        chargeAlpha = 1;
        ultAura = 0.85 + 0.15 * Math.sin(time * 24);
      } else {
        // Slam cleave down to y = 0
        const k = easeOutCubic((p - 0.58) / 0.24);
        const settle = clamp((p - 0.82) / 0.18, 0, 1);
        leapY = (rigType === 'mage' ? 28 * (1 - k) : 0);
        bodyY = -leapY + Math.sin(k * Math.PI) * 3.5 * scaleUnit * (1 - settle);
        armRot = (-1.42 + 2.47 * k) * (1 - settle * 0.7) * dirSign; // -> +1.05 rad
        bodyRot = (0.20 * k) * (1 - settle * 0.7) * dirSign;
        bodyX = (14 * k) * (1 - settle * 0.65) * scaleUnit * dirSign;
        torsoScaleX = 1 + 0.10 * Math.sin(k * Math.PI) * (1 - settle);
        torsoScaleY = 1 - 0.09 * Math.sin(k * Math.PI) * (1 - settle);
        smearAlpha = Math.max(0, 1 - settle) * Math.min(1, k * 1.4);
        smearAngle = (-0.55 + k * 1.35) * dirSign;
        ultAura = (1 - settle) * 0.85;
      }
    } else if (state === 'hurt') {
      const p = hurtProgress > 0 ? clamp(hurtProgress, 0, 1) : 0.65;
      const flinch = Math.sin(p * Math.PI);
      bodyRot = -0.22 * flinch * dirSign;
      bodyX = -9 * flinch * scaleUnit * dirSign;
      headRot = -0.14 * flinch * dirSign;
      armRot = -0.26 * flinch * dirSign;
    } else if (state === 'die') {
      const p = clamp(deathProgress, 0, 1);
      const ep = easeOutCubic(p);
      bodyX = -24 * ep * scaleUnit * dirSign;
      bodyY = 6 * ep * scaleUnit;
      bodyRot = -1.45 * ep * dirSign;
      armRot = -0.5 * ep * dirSign;
      deathAlpha = clamp(1 - p * 0.85, 0.12, 1);
    }

    const totalAir = Math.max(0, airOffset) + leapY;
    const shadowScale = clamp(1 - totalAir / (size * 1.9 + 40), 0.42, 1);
    const shadowAlpha = clamp((0.36 - totalAir / (size * 3.8 + 80)) * alpha * deathAlpha, 0.1, 0.42);

    ctx.save();
    ctx.globalAlpha = clamp(alpha * deathAlpha, 0, 1);

    // 1. 地面水墨柔影（浮空或躍起時自動縮小淡化）
    ctx.save();
    ctx.fillStyle = `rgba(18, 12, 8, ${shadowAlpha.toFixed(3)})`;
    ctx.beginPath();
    ctx.ellipse(x, y + 4, size * 0.29 * shadowScale, size * 0.105 * shadowScale, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // 2. 大招浮空／無雙放射光芒（位於角色身後）
    if (ultAura > 0.02) {
      const auraY = y - size * 0.46 - airOffset - leapY;
      ctx.save();
      ctx.translate(x, auraY);
      ctx.globalAlpha = clamp(ultAura * alpha, 0, 0.92);
      const rad = size * (rigType === 'mage' ? 0.72 : 0.64);
      const grad = ctx.createRadialGradient(0, 0, rad * 0.12, 0, 0, rad);
      grad.addColorStop(0, `${factionColor}`);
      grad.addColorStop(0.55, 'rgba(253, 224, 71, 0.28)');
      grad.addColorStop(1, 'rgba(253, 224, 71, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, rad, 0, Math.PI * 2);
      ctx.fill();

      if (rigType === 'mage') {
        // 軍師浮空旋轉八卦金環
        ctx.rotate(time * 2.6);
        ctx.strokeStyle = factionColor;
        ctx.lineWidth = Math.max(2, size * 0.028);
        ctx.beginPath();
        ctx.arc(0, 0, size * 0.48, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = '#fef08a';
        ctx.lineWidth = Math.max(1.5, size * 0.018);
        for (let i = 0; i < 8; i++) {
          const a = (i * Math.PI) / 4;
          ctx.beginPath();
          ctx.moveTo(Math.cos(a) * size * 0.36, Math.sin(a) * size * 0.36);
          ctx.lineTo(Math.cos(a) * size * 0.56, Math.sin(a) * size * 0.56);
          ctx.stroke();
        }
      } else {
        // 猛將無雙放射光束
        ctx.rotate(time * 1.4);
        ctx.strokeStyle = '#fef9c3';
        ctx.lineWidth = Math.max(2, size * 0.032);
        for (let i = 0; i < 8; i++) {
          const a = (i * Math.PI) / 4;
          ctx.beginPath();
          ctx.moveTo(Math.cos(a) * size * 0.20, Math.sin(a) * size * 0.20);
          ctx.lineTo(Math.cos(a) * size * (0.58 + (i % 2) * 0.14), Math.sin(a) * size * (0.58 + (i % 2) * 0.14));
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    // 3. 套用角色世界座標、浮空偏移、朝向翻轉與濾鏡
    ctx.save();
    ctx.translate(x + bodyX, y - Math.max(0, airOffset) + bodyY);
    ctx.scale(flipX, 1);

    if (filter && 'filter' in ctx) {
      ctx.filter = filter;
    }

    const drawX = -size * 0.5;
    const drawY = -size * 0.88;
    const S = size;

    if (!rig) {
      // 無頭或圖片尚未載入：程序化剪影降級，確保絕不拋錯
      this._drawProceduralFallback(ctx, {
        size: S,
        rigType,
        dirSign,
        bodyRot,
        armRot,
        leftLegRot,
        rightLegRot,
        factionColor,
      });
    } else if (rig.type === 'vehicle') {
      // 攻城器械／運糧車：車身震盪＋雙輪連續旋轉
      ctx.save();
      ctx.rotate(bodyRot);
      ctx.drawImage(rig.chassis, drawX, drawY, S, S);
      for (const w of rig.wheels) {
        const wcx = drawX + w.wx * S;
        const wcy = drawY + w.wy * S;
        const wr = w.wr * S;
        ctx.save();
        ctx.translate(wcx, wcy);
        ctx.scale(w.rxRatio, 1);
        ctx.rotate(wheelAngle * dirSign);
        if (w.canvas) {
          ctx.drawImage(w.canvas, -wr, -wr, wr * 2, wr * 2);
        }
        // Subtle inked spoke motion lines so wheel rotation reads vividly in combat.
        ctx.strokeStyle = 'rgba(255, 240, 200, 0.28)';
        ctx.lineWidth = Math.max(1.2, S * 0.014);
        for (let i = 0; i < 4; i++) {
          const a = (i * Math.PI) / 2;
          ctx.beginPath();
          ctx.moveTo(Math.cos(a) * wr * 0.22, Math.sin(a) * wr * 0.22);
          ctx.lineTo(Math.cos(a) * wr * 0.82, Math.sin(a) * wr * 0.82);
          ctx.stroke();
        }
        ctx.restore();
      }
      ctx.restore();
    } else {
      // 雙足／騎兵／巨獸：完整分件關節階層
      const hipPxY = drawY + rig.hipSplitY * S;
      const pivotHipX = drawX + rig.cx * S;
      const lhPxX = drawX + rig.leftHip[0] * S;
      const lhPxY = drawY + rig.leftHip[1] * S;
      const rhPxX = drawX + rig.rightHip[0] * S;
      const rhPxY = drawY + rig.rightHip[1] * S;
      const shPxX = drawX + rig.shoulderPivot[0] * S;
      const shPxY = drawY + rig.shoulderPivot[1] * S;
      const nkPxX = drawX + rig.neckPivot[0] * S;
      const nkPxY = drawY + rig.neckPivot[1] * S;

      // Whole-body pitch pivot near hip/ground center for natural die/leap/run lean
      ctx.save();
      if (state === 'die') {
        ctx.translate(0, -S * 0.14);
        ctx.rotate(bodyRot);
        ctx.translate(0, S * 0.14);
      }

      // Layer A: Legs (rear-swinging slightly behind torso)
      ctx.save();
      ctx.translate(lhPxX, lhPxY - leftLegLift);
      ctx.rotate(leftLegRot);
      ctx.drawImage(rig.leftLeg, drawX - lhPxX, drawY - lhPxY, S, S);
      ctx.restore();

      ctx.save();
      ctx.translate(rhPxX, rhPxY - rightLegLift);
      ctx.rotate(rightLegRot);
      ctx.drawImage(rig.rightLeg, drawX - rhPxX, drawY - rhPxY, S, S);
      ctx.restore();

      // Layer B: Upper Body Hierarchy (torso -> head + weaponArm)
      ctx.save();
      ctx.translate(pivotHipX, hipPxY);
      if (state !== 'die') ctx.rotate(bodyRot);
      ctx.scale(torsoScaleX, torsoScaleY);
      ctx.translate(-pivotHipX, -hipPxY);

      // Torso
      ctx.drawImage(rig.torso, drawX, drawY, S, S);

      // Head anchored at neck
      ctx.save();
      ctx.translate(nkPxX, nkPxY + headBobY);
      ctx.rotate(headRot);
      ctx.drawImage(rig.head, drawX - nkPxX, drawY - nkPxY, S, S);
      ctx.restore();

      // Weapon arm + actual weapon anchored at shoulderPivot
      ctx.save();
      ctx.translate(shPxX, shPxY);
      ctx.rotate(armRot);
      ctx.scale(armScaleX, 1);
      ctx.drawImage(rig.weaponArm, drawX - shPxX, drawY - shPxY, S, S);

      // Charge ring / glow around raised weapon tip during skill/ult
      if (chargeAlpha > 0.05) {
        const tipX = (rig.weaponSide === 'left' ? -1 : 1) * S * 0.14;
        const tipY = -S * 0.24;
        ctx.save();
        ctx.globalAlpha = clamp(chargeAlpha, 0, 0.95);
        ctx.strokeStyle = factionColor;
        ctx.lineWidth = Math.max(2, S * 0.032);
        ctx.beginPath();
        ctx.arc(tipX, tipY, S * (0.14 + Math.sin(time * 22) * 0.03), 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = 'rgba(255, 250, 220, 0.6)';
        ctx.beginPath();
        ctx.arc(tipX, tipY, S * 0.06, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();

      ctx.restore(); // end upper body
      ctx.restore(); // end die pivot
    }

    // Remove filter before drawing crisp glowing weapon smears & bow flashes
    if (filter && 'filter' in ctx) {
      ctx.filter = 'none';
    }

    // 4. 揮擊水墨刀氣半月斬／弓弦彈射／折扇風壓殘影
    if (smearAlpha > 0.04) {
      ctx.save();
      ctx.translate(dirSign * S * 0.14, -S * 0.44);
      ctx.globalAlpha = clamp(smearAlpha * 0.9, 0, 1);

      if (rigType === 'archer') {
        // Bow-draw tension snap & golden arrow glint
        ctx.strokeStyle = '#fef08a';
        ctx.lineWidth = Math.max(2, S * 0.025);
        ctx.beginPath();
        ctx.moveTo(dirSign * S * 0.12, -S * 0.20);
        ctx.quadraticCurveTo(dirSign * S * (0.28 - bowDraw * 0.1), 0, dirSign * S * 0.12, S * 0.20);
        ctx.stroke();
        ctx.strokeStyle = factionColor;
        ctx.lineWidth = Math.max(2.5, S * 0.034);
        ctx.beginPath();
        ctx.moveTo(dirSign * S * 0.05, 0);
        ctx.lineTo(dirSign * S * 0.46, 0);
        ctx.stroke();
      } else if (rigType === 'mage') {
        // Swirling fan-gust ink wave
        ctx.scale(dirSign, 1);
        ctx.rotate(smearAngle * 0.5);
        ctx.strokeStyle = factionColor;
        ctx.lineWidth = Math.max(3, S * 0.065 * smearAlpha);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(0, 0, S * 0.44, -0.85, 0.85);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.82)';
        ctx.lineWidth = Math.max(1.5, S * 0.022 * smearAlpha);
        ctx.beginPath();
        ctx.arc(0, 0, S * 0.36, -0.65, 0.65);
        ctx.stroke();
      } else if (rigType === 'vehicle') {
        // Heavy ram shock chevron
        ctx.scale(dirSign, 1);
        ctx.strokeStyle = '#fef3c7';
        ctx.lineWidth = Math.max(3, S * 0.055 * smearAlpha);
        ctx.beginPath();
        ctx.arc(S * 0.22, S * 0.08, S * 0.28, -0.7, 0.7);
        ctx.stroke();
      } else {
        // Vibrant ink-wash crescent weapon smear along cleave arc
        ctx.scale(dirSign, 1);
        ctx.rotate(smearAngle * dirSign);
        ctx.strokeStyle = 'rgba(28, 22, 16, 0.68)';
        ctx.lineWidth = Math.max(5, S * 0.13 * smearAlpha);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(-S * 0.08, 0, S * 0.48, -1.05, 0.88);
        ctx.stroke();

        ctx.strokeStyle = factionColor;
        ctx.lineWidth = Math.max(3, S * 0.075 * smearAlpha);
        ctx.beginPath();
        ctx.arc(-S * 0.08, 0, S * 0.47, -0.95, 0.82);
        ctx.stroke();

        ctx.strokeStyle = '#fffbeb';
        ctx.lineWidth = Math.max(1.5, S * 0.026 * smearAlpha);
        ctx.beginPath();
        ctx.arc(-S * 0.08, 0, S * 0.46, -0.72, 0.65);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 5. 大招砸地地面震波弧
    if (state === 'ult' && ultProgress >= 0.58 && ultProgress < 0.92) {
      const k = (ultProgress - 0.58) / 0.34;
      ctx.save();
      ctx.scale(dirSign, 1);
      ctx.globalAlpha = (1 - k) * 0.85;
      ctx.strokeStyle = factionColor;
      ctx.lineWidth = Math.max(2, S * 0.05 * (1 - k));
      ctx.beginPath();
      ctx.ellipse(S * 0.18, 2, S * (0.28 + k * 0.55), S * (0.10 + k * 0.16), 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();
    ctx.restore();
  }

  _drawProceduralFallback(ctx, { size, rigType, dirSign, bodyRot, armRot, leftLegRot, rightLegRot, factionColor }) {
    const ink = '#1e1610';
    ctx.save();
    ctx.translate(0, -size * 0.25);
    // Legs
    ctx.save();
    ctx.rotate(leftLegRot);
    ctx.fillStyle = ink;
    ctx.fillRect(-size * 0.11, 0, size * 0.09, size * 0.26);
    ctx.restore();
    ctx.save();
    ctx.rotate(rightLegRot);
    ctx.fillStyle = ink;
    ctx.fillRect(size * 0.02, 0, size * 0.09, size * 0.26);
    ctx.restore();

    // Torso
    ctx.rotate(bodyRot);
    ctx.fillStyle = factionColor;
    ctx.strokeStyle = ink;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(-size * 0.16, -size * 0.32, size * 0.32, size * 0.34, size * 0.08);
    ctx.fill();
    ctx.stroke();

    // Head
    ctx.fillStyle = '#f3d9b8';
    ctx.beginPath();
    ctx.arc(0, -size * 0.44, size * 0.14, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Weapon arm
    ctx.save();
    ctx.translate(dirSign * size * 0.15, -size * 0.24);
    ctx.rotate(armRot);
    ctx.strokeStyle = rigType === 'mage' ? '#fef08a' : '#cbd5e1';
    ctx.lineWidth = Math.max(2.5, size * 0.05);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(dirSign * size * 0.22, -size * 0.26);
    ctx.stroke();
    ctx.restore();
    ctx.restore();
  }

  /**
   * 繪製多關節 Q 版三國士兵（兵營親兵／義兵／箭樓射手／法壇門生／砲台裝填手）。
   */
  drawSoldierPuppet(ctx, opts = {}) {
    if (!ctx) return;
    const {
      x = 0,
      y = 0,
      size = 46,
      kind = 'barracks',
      tier = 1,
      factionColor = '#38a169',
      facing = 1,
      state = 'idle',
      time = 0,
      seed = 0,
      attackProgress = 0,
      hurtProgress = 0,
      deathProgress = 0,
      armorColor = null,
      hpPct = 1,
      showHpBar = false,
    } = opts;

    const ink = '#1e1610';
    const s = size;
    const f = facing >= 0 ? 1 : -1;
    const isElite = tier >= 3;
    const isMid = tier >= 2;

    const primaryArmor = armorColor || (
      kind === 'militia' ? '#6b705c'
      : kind === 'archer_crew' ? '#4a6b52'
      : kind === 'mage_crew' ? '#4c3f7a'
      : kind === 'siege_crew' ? '#5c4d42'
      : isElite ? '#8a2c24'
      : isMid ? '#475569'
      : '#5a5248'
    );
    const helmColor = isElite ? '#d9a441' : (isMid ? '#64748b' : '#4a4138');

    let legSwing = 0;
    let bodyBob = 0;
    let bodyLean = 0;
    let armSwing = 0;
    let offArmSwing = 0;
    let deathRot = 0;
    let alpha = 1;
    let smear = 0;

    if (state === 'idle') {
      bodyBob = Math.sin(time * 3.0 + seed) * s * 0.025;
      armSwing = Math.sin(time * 2.2 + seed) * 0.08;
    } else if (state === 'run') {
      const ph = time * 12 + seed;
      legSwing = Math.sin(ph) * 0.52;
      bodyBob = -Math.abs(Math.sin(ph)) * s * 0.075;
      bodyLean = 0.14;
      armSwing = -Math.sin(ph) * 0.3;
      offArmSwing = Math.sin(ph) * 0.22;
    } else if (state === 'attack') {
      const p = clamp(attackProgress, 0, 1);
      if (kind === 'archer_crew') {
        armSwing = p < 0.45 ? -0.35 * (p / 0.45) : -0.35 + 0.55 * ((p - 0.45) / 0.55);
        bodyLean = p < 0.45 ? -0.06 : 0.08;
        smear = p > 0.42 && p < 0.7 ? 1 : 0;
      } else {
        if (p < 0.36) {
          const k = easeOutCubic(p / 0.36);
          armSwing = -1.25 * k;
          bodyLean = -0.14 * k;
        } else if (p < 0.68) {
          const k = easeOutCubic((p - 0.36) / 0.32);
          armSwing = -1.25 + 2.25 * k;
          bodyLean = -0.14 + 0.32 * k;
          smear = Math.sin(k * Math.PI);
        } else {
          const k = easeInOutQuad((p - 0.68) / 0.32);
          armSwing = 1.0 * (1 - k);
          bodyLean = 0.18 * (1 - k);
        }
      }
    } else if (state === 'hurt') {
      const fl = Math.sin(clamp(hurtProgress || 0.5, 0, 1) * Math.PI);
      bodyLean = -0.24 * fl;
      armSwing = -0.3 * fl;
    } else if (state === 'die') {
      const p = easeOutCubic(clamp(deathProgress, 0, 1));
      deathRot = -1.45 * p;
      alpha = clamp(1 - p * 0.85, 0.1, 1);
    }

    ctx.save();
    ctx.globalAlpha = alpha;

    // 地面陰影
    ctx.fillStyle = 'rgba(18, 12, 8, 0.34)';
    ctx.beginPath();
    ctx.ellipse(x, y + 2, s * 0.28, s * 0.10, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.translate(x, y + bodyBob);
    ctx.scale(f, 1);
    if (state === 'die') {
      ctx.rotate(deathRot);
    }

    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    // 左腿（後腿）
    ctx.save();
    ctx.translate(-s * 0.08, -s * 0.24);
    ctx.rotate(-legSwing);
    ctx.fillStyle = '#362e29';
    ctx.strokeStyle = ink;
    ctx.lineWidth = Math.max(1.2, s * 0.036);
    ctx.beginPath();
    ctx.roundRect(-s * 0.055, 0, s * 0.11, s * 0.24, s * 0.04);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // 右腿（前腿）
    ctx.save();
    ctx.translate(s * 0.08, -s * 0.24);
    ctx.rotate(legSwing);
    ctx.fillStyle = '#4a3f37';
    ctx.strokeStyle = ink;
    ctx.lineWidth = Math.max(1.2, s * 0.036);
    ctx.beginPath();
    ctx.roundRect(-s * 0.055, 0, s * 0.11, s * 0.24, s * 0.04);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // 上半身傾斜
    ctx.save();
    ctx.translate(0, -s * 0.24);
    ctx.rotate(bodyLean);

    // 披風（菁英或陣營兵）
    if (kind === 'retinue' || kind === 'barracks' || isMid) {
      ctx.fillStyle = factionColor;
      ctx.strokeStyle = ink;
      ctx.lineWidth = Math.max(1, s * 0.028);
      ctx.beginPath();
      ctx.moveTo(-s * 0.12, -s * 0.28);
      ctx.quadraticCurveTo(-s * 0.28 - Math.sin(time * 5 + seed) * s * 0.05, -s * 0.06, -s * 0.22, s * 0.04);
      ctx.lineTo(-s * 0.06, -s * 0.04);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // 札甲軀幹
    ctx.fillStyle = primaryArmor;
    ctx.strokeStyle = ink;
    ctx.lineWidth = Math.max(1.3, s * 0.038);
    ctx.beginPath();
    ctx.roundRect(-s * 0.17, -s * 0.31, s * 0.34, s * 0.32, s * 0.07);
    ctx.fill();
    ctx.stroke();

    // 札甲橫紋＋腰帶
    ctx.strokeStyle = 'rgba(255, 232, 180, 0.35)';
    ctx.lineWidth = Math.max(1, s * 0.02);
    ctx.beginPath();
    ctx.moveTo(-s * 0.15, -s * 0.19);
    ctx.lineTo(s * 0.15, -s * 0.19);
    ctx.moveTo(-s * 0.15, -s * 0.11);
    ctx.lineTo(s * 0.15, -s * 0.11);
    ctx.stroke();
    ctx.fillStyle = factionColor;
    ctx.fillRect(-s * 0.16, -s * 0.06, s * 0.32, s * 0.055);

    // Q 版大頭
    ctx.fillStyle = '#f2d3b0';
    ctx.strokeStyle = ink;
    ctx.lineWidth = Math.max(1.4, s * 0.04);
    ctx.beginPath();
    ctx.arc(0, -s * 0.48, s * 0.185, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // 雙眼與剛毅眉
    ctx.fillStyle = ink;
    ctx.beginPath();
    ctx.arc(s * 0.045, -s * 0.46, s * 0.022, 0, Math.PI * 2);
    ctx.arc(s * 0.115, -s * 0.46, s * 0.022, 0, Math.PI * 2);
    ctx.fill();

    // 頭盔 / 頭巾 / 道冠
    if (kind === 'militia') {
      ctx.fillStyle = factionColor;
      ctx.beginPath();
      ctx.roundRect(-s * 0.19, -s * 0.62, s * 0.38, s * 0.09, s * 0.03);
      ctx.fill();
      ctx.stroke();
      // 髮髻
      ctx.fillStyle = '#29221e';
      ctx.beginPath();
      ctx.arc(-s * 0.02, -s * 0.66, s * 0.075, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (kind === 'mage_crew') {
      ctx.fillStyle = '#312e81';
      ctx.beginPath();
      ctx.moveTo(-s * 0.17, -s * 0.56);
      ctx.lineTo(-s * 0.12, -s * 0.74);
      ctx.lineTo(s * 0.12, -s * 0.74);
      ctx.lineTo(s * 0.17, -s * 0.56);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fde047';
      ctx.fillRect(-s * 0.03, -s * 0.69, s * 0.06, s * 0.06);
    } else {
      // 戰盔與紅纓
      ctx.fillStyle = helmColor;
      ctx.beginPath();
      ctx.arc(0, -s * 0.54, s * 0.195, Math.PI, 0);
      ctx.lineTo(s * 0.21, -s * 0.51);
      ctx.lineTo(-s * 0.21, -s * 0.51);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      if (kind !== 'siege_crew' || isMid) {
        ctx.fillStyle = '#c53030';
        ctx.beginPath();
        ctx.moveTo(0, -s * 0.73);
        ctx.quadraticCurveTo(-s * 0.14, -s * 0.85, -s * 0.18 + Math.sin(time * 7 + seed) * s * 0.04, -s * 0.68);
        ctx.quadraticCurveTo(-s * 0.05, -s * 0.72, 0, -s * 0.73);
        ctx.fill();
        ctx.stroke();
      }
    }

    // 副手圓盾 / 副臂
    ctx.save();
    ctx.translate(-s * 0.13, -s * 0.19);
    ctx.rotate(offArmSwing);
    if (kind === 'barracks' || kind === 'retinue' || kind === 'militia') {
      ctx.fillStyle = isElite ? '#991b1b' : '#7c5c3e';
      ctx.strokeStyle = ink;
      ctx.lineWidth = Math.max(1.2, s * 0.035);
      ctx.beginPath();
      ctx.arc(-s * 0.03, s * 0.03, s * 0.13, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#d4af37';
      ctx.beginPath();
      ctx.arc(-s * 0.03, s * 0.03, s * 0.04, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // 持武主臂
    ctx.save();
    ctx.translate(s * 0.15, -s * 0.23);
    ctx.rotate(armSwing);
    ctx.strokeStyle = ink;
    ctx.lineWidth = Math.max(1.2, s * 0.036);
    ctx.fillStyle = primaryArmor;
    ctx.beginPath();
    ctx.roundRect(-s * 0.045, -s * 0.04, s * 0.09, s * 0.20, s * 0.04);
    ctx.fill();
    ctx.stroke();

    if (kind === 'archer_crew') {
      // 反曲木弓
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = Math.max(1.8, s * 0.045);
      ctx.beginPath();
      ctx.arc(s * 0.06, 0, s * 0.19, -Math.PI * 0.45, Math.PI * 0.45);
      ctx.stroke();
      ctx.strokeStyle = '#fef3c7';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(s * 0.08, -s * 0.18);
      ctx.lineTo(smear > 0 ? s * 0.02 : s * 0.08, 0);
      ctx.lineTo(s * 0.08, s * 0.18);
      ctx.stroke();
    } else if (kind === 'mage_crew') {
      // 八卦羽扇 / 法杖
      ctx.strokeStyle = '#92400e';
      ctx.lineWidth = Math.max(1.5, s * 0.04);
      ctx.beginPath();
      ctx.moveTo(0, s * 0.06);
      ctx.lineTo(s * 0.06, -s * 0.36);
      ctx.stroke();
      ctx.fillStyle = factionColor;
      ctx.beginPath();
      ctx.arc(s * 0.06, -s * 0.39, s * 0.08, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (kind === 'siege_crew') {
      // 砲兵點火棒
      ctx.strokeStyle = '#5c4033';
      ctx.lineWidth = Math.max(1.5, s * 0.04);
      ctx.beginPath();
      ctx.moveTo(0, s * 0.04);
      ctx.lineTo(s * 0.16, -s * 0.22);
      ctx.stroke();
      ctx.fillStyle = '#fb923c';
      ctx.beginPath();
      ctx.arc(s * 0.17, -s * 0.23, s * 0.055, 0, Math.PI * 2);
      ctx.fill();
    } else if (kind === 'militia') {
      // 義兵投矛 / 紅纓短槍
      ctx.strokeStyle = '#713f12';
      ctx.lineWidth = Math.max(1.6, s * 0.036);
      ctx.beginPath();
      ctx.moveTo(0, s * 0.16);
      ctx.lineTo(s * 0.10, -s * 0.42);
      ctx.stroke();
      ctx.fillStyle = '#cbd5e1';
      ctx.strokeStyle = ink;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(s * 0.10, -s * 0.56);
      ctx.lineTo(s * 0.055, -s * 0.38);
      ctx.lineTo(s * 0.145, -s * 0.38);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else {
      // 兵營／親兵環首刀或長矛
      ctx.fillStyle = isElite ? '#fef08a' : '#d6d3d1';
      ctx.strokeStyle = ink;
      ctx.lineWidth = Math.max(1.2, s * 0.03);
      ctx.beginPath();
      ctx.moveTo(-s * 0.02, -s * 0.02);
      ctx.lineTo(s * 0.08, -s * 0.44);
      ctx.quadraticCurveTo(s * 0.18, -s * 0.32, s * 0.06, -s * 0.02);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();

    // 揮砍刀弧
    if (smear > 0.1 && kind !== 'archer_crew') {
      ctx.strokeStyle = factionColor;
      ctx.globalAlpha = alpha * smear * 0.85;
      ctx.lineWidth = Math.max(2, s * 0.075 * smear);
      ctx.beginPath();
      ctx.arc(s * 0.10, -s * 0.22, s * 0.44, -0.9, 0.75);
      ctx.stroke();
    }

    ctx.restore(); // end upper body
    ctx.restore(); // end soldier transform

    // 迷你血條（需要時顯示）
    if (showHpBar && hpPct < 0.999 && state !== 'die') {
      const bw = s * 0.68;
      const bh = Math.max(3.5, s * 0.09);
      const bx = x - bw * 0.5;
      const by = y - s * 0.95;
      ctx.save();
      ctx.fillStyle = 'rgba(15, 12, 10, 0.78)';
      ctx.fillRect(bx - 1, by - 1, bw + 2, bh + 2);
      ctx.fillStyle = hpPct > 0.45 ? '#4ade80' : hpPct > 0.22 ? '#facc15' : '#ef4444';
      ctx.fillRect(bx, by, bw * clamp(hpPct, 0, 1), bh);
      ctx.restore();
    }
  }

  /**
   * 繪製 Lv.1 / Lv.2 水墨兵種防禦建築（亦作為 Lv.3–4 名將坐鎮底座）。
   */
  drawBaseTowerStructure(ctx, opts = {}) {
    if (!ctx) return;
    const {
      x = 0,
      y = 0,
      role = 'vanguard',
      level = 1,
      time = 0,
      facing = -1,
      attackProgress = 0,
      doorOpen = 0,
      factionColor = '#fde047',
      accentColor = null,
    } = opts;

    const ink = '#1e1610';
    const isLv2 = level >= 2;
    const isPromoted = level >= 3;
    const trim = accentColor || factionColor;

    ctx.save();
    ctx.translate(x, y);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    // 1. 共同青石地基與水墨柔影
    ctx.fillStyle = 'rgba(20, 14, 8, 0.32)';
    ctx.beginPath();
    ctx.ellipse(0, 8, isPromoted ? 48 : 42, isPromoted ? 21 : 17, 0, 0, Math.PI * 2);
    ctx.fill();

    const baseGrad = ctx.createLinearGradient(0, -14, 0, 14);
    baseGrad.addColorStop(0, '#9c9282');
    baseGrad.addColorStop(1, '#5d5548');
    ctx.fillStyle = baseGrad;
    ctx.strokeStyle = ink;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.ellipse(0, 4, isPromoted ? 44 : 38, isPromoted ? 18 : 15, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // 晉升台階金邊（Lv.3–4 名將坐鎮時自動顯示豪華八卦／校場底座）
    if (isPromoted) {
      ctx.strokeStyle = trim;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.ellipse(0, 3, 40, 15.5, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      return;
    }

    if (role === 'vanguard') {
      // 刀盾兵營：木石城寨＋雙扇開啟大門＋紅旗
      const w = isLv2 ? 68 : 60;
      const h = isLv2 ? 48 : 40;
      ctx.fillStyle = '#7c7060';
      ctx.strokeStyle = ink;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-w * 0.5, -h, w, h + 4, 4);
      ctx.fill();
      ctx.stroke();

      // 城垛
      for (let i = -2; i <= 2; i++) {
        ctx.fillStyle = isLv2 ? '#9ca3af' : '#8a7e6e';
        ctx.fillRect(i * (w * 0.19) - 5, -h - 8, 10, 9);
        ctx.strokeRect(i * (w * 0.19) - 5, -h - 8, 10, 9);
      }

      // 黛瓦飛簷屋頂
      ctx.fillStyle = isLv2 ? '#7f1d1d' : '#4a433d';
      ctx.beginPath();
      ctx.moveTo(-w * 0.58, -h + 2);
      ctx.quadraticCurveTo(0, -h - (isLv2 ? 28 : 20), w * 0.58, -h + 2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // 雙扇大門（依 doorOpen 打開）
      const dw = 26;
      const dh = 24;
      ctx.fillStyle = '#1f1712';
      ctx.fillRect(-dw * 0.5, -dh + 4, dw, dh);
      const openAmt = clamp(doorOpen, 0, 1);
      const leafW = (dw * 0.5) * (1 - openAmt * 0.72);
      ctx.fillStyle = '#7c3f22';
      ctx.fillRect(-dw * 0.5, -dh + 4, leafW, dh);
      ctx.strokeRect(-dw * 0.5, -dh + 4, leafW, dh);
      ctx.fillRect(dw * 0.5 - leafW, -dh + 4, leafW, dh);
      ctx.strokeRect(dw * 0.5 - leafW, -dh + 4, leafW, dh);

      // 迎風戰旗
      const flagX = w * 0.34;
      const wave = Math.sin(time * 5.2) * 5;
      ctx.strokeStyle = '#3b2416';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(flagX, -h + 2);
      ctx.lineTo(flagX, -h - 32);
      ctx.stroke();
      ctx.fillStyle = '#b91c1c';
      ctx.beginPath();
      ctx.moveTo(flagX, -h - 31);
      ctx.quadraticCurveTo(flagX + 12, -h - 28 + wave, flagX + 24, -h - 22 - wave * 0.5);
      ctx.lineTo(flagX, -h - 14);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (role === 'archer') {
      // 神弓箭樓：高架木樓＋飛簷＋2 名動態拉弓弓手
      const legH = isLv2 ? 42 : 34;
      ctx.strokeStyle = '#5a3a22';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(-22, 4); ctx.lineTo(-18, -legH);
      ctx.moveTo(22, 4); ctx.lineTo(18, -legH);
      ctx.moveTo(-19, -legH * 0.45); ctx.lineTo(19, -legH * 0.45);
      ctx.stroke();

      // 觀敵平台與護欄
      ctx.fillStyle = '#8b5a34';
      ctx.strokeStyle = ink;
      ctx.lineWidth = 2;
      ctx.fillRect(-30, -legH - 12, 60, 14);
      ctx.strokeRect(-30, -legH - 12, 60, 14);
      ctx.fillStyle = isLv2 ? '#78350f' : '#6b4226';
      ctx.fillRect(-32, -legH - 2, 64, 6);
      ctx.strokeRect(-32, -legH - 2, 64, 6);

      // 兩名樓上動態弓手
      const archerState = attackProgress > 0.02 ? 'attack' : 'idle';
      this.drawSoldierPuppet(ctx, {
        x: -11,
        y: -legH - 6,
        size: 28,
        kind: 'archer_crew',
        tier: level,
        facing,
        factionColor: trim,
        state: archerState,
        time,
        seed: 0.7,
        attackProgress,
      });
      this.drawSoldierPuppet(ctx, {
        x: 11,
        y: -legH - 6,
        size: 28,
        kind: 'archer_crew',
        tier: level,
        facing,
        factionColor: trim,
        state: archerState,
        time,
        seed: 2.3,
        attackProgress,
      });

      // 木亭飛簷
      const roofY = -legH - 30;
      ctx.fillStyle = isLv2 ? '#14532d' : '#3f3832';
      ctx.beginPath();
      ctx.moveTo(-36, roofY);
      ctx.quadraticCurveTo(0, roofY - 22, 36, roofY);
      ctx.lineTo(26, roofY + 5);
      ctx.lineTo(-26, roofY + 5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // 箭樓尖旗
      ctx.fillStyle = '#d97706';
      ctx.beginPath();
      ctx.moveTo(0, roofY - 17);
      ctx.lineTo(0, roofY - 34);
      ctx.lineTo(14 + Math.sin(time * 6) * 3, roofY - 27);
      ctx.lineTo(0, roofY - 22);
      ctx.fill();
    } else if (role === 'strategist') {
      // 奇門法壇：八角石壇＋浮空符柱＋旋轉八卦玉環＋施法門生
      ctx.save();
      ctx.translate(0, -4);
      ctx.fillStyle = '#475569';
      ctx.strokeStyle = ink;
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4 + Math.PI / 8;
        const px = Math.cos(a) * 34;
        const py = Math.sin(a) * 14;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // 旋轉八卦玉金符環
      ctx.save();
      ctx.translate(0, -14);
      ctx.scale(1, 0.42);
      ctx.rotate(time * (isLv2 ? 2.2 : 1.3));
      ctx.strokeStyle = trim;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, 28, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = '#6ee7b7';
      ctx.lineWidth = 2;
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * 20, Math.sin(a) * 20);
        ctx.lineTo(Math.cos(a) * 31, Math.sin(a) * 31);
        ctx.stroke();
      }
      ctx.restore();

      // 兩根浮空符石柱
      for (const side of [-1, 1]) {
        const fy = -22 + Math.sin(time * 3.1 + side) * 4;
        ctx.fillStyle = isLv2 ? '#c4b5fd' : '#cbd5e1';
        ctx.strokeStyle = ink;
        ctx.lineWidth = 1.6;
        ctx.fillRect(side * 25 - 4, fy - 18, 8, 22);
        ctx.strokeRect(side * 25 - 4, fy - 18, 8, 22);
        ctx.fillStyle = '#fde047';
        ctx.fillRect(side * 25 - 1.5, fy - 13, 3, 12);
      }

      // 施法門生
      this.drawSoldierPuppet(ctx, {
        x: 0,
        y: -4,
        size: 32,
        kind: 'mage_crew',
        tier: level,
        facing,
        factionColor: trim,
        state: attackProgress > 0.02 ? 'attack' : 'idle',
        time,
        seed: 1.5,
        attackProgress,
      });

      // 浮空乾坤寶珠
      const orbY = -48 + Math.sin(time * 3.8) * 4;
      const orbGrad = ctx.createRadialGradient(0, orbY, 2, 0, orbY, 13);
      orbGrad.addColorStop(0, '#fffbeb');
      orbGrad.addColorStop(0.5, trim);
      orbGrad.addColorStop(1, 'rgba(99,102,241,0)');
      ctx.fillStyle = orbGrad;
      ctx.beginPath();
      ctx.arc(0, orbY, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else if (role === 'siege') {
      // 霹靂砲台：石造砲台＋後座力拋石車／青銅龍頭火砲＋裝填兵
      ctx.fillStyle = '#6b655c';
      ctx.strokeStyle = ink;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.roundRect(-30, -24, 60, 26, 6);
      ctx.fill();
      ctx.stroke();

      // 砲手裝填員
      this.drawSoldierPuppet(ctx, {
        x: -facing * 15,
        y: -16,
        size: 29,
        kind: 'siege_crew',
        tier: level,
        facing,
        factionColor: trim,
        state: attackProgress > 0.02 ? 'attack' : 'idle',
        time,
        seed: 3.1,
        attackProgress,
      });

      const recoil = attackProgress > 0.35 && attackProgress < 0.72
        ? Math.sin(((attackProgress - 0.35) / 0.37) * Math.PI) * 9
        : 0;

      const sf = facing >= 0 ? 1 : -1;
      ctx.save();
      ctx.translate(-sf * recoil, -26);
      ctx.scale(sf, 1);

      if (isLv2) {
        // Lv.2 青銅龍頭火砲
        ctx.fillStyle = '#3f6212';
        ctx.strokeStyle = ink;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(-16, -11, 38, 15, 5);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#d4af37';
        ctx.fillRect(14, -12, 8, 17);
        ctx.strokeRect(14, -12, 8, 17);
        // 砲車木輪
        ctx.fillStyle = '#5c3a21';
        ctx.beginPath();
        ctx.arc(-4, 6, 9, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else {
        // Lv.1 木造霹靂拋石車
        ctx.strokeStyle = '#6b4226';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(-14, 4); ctx.lineTo(0, -14); ctx.lineTo(14, 4);
        ctx.stroke();
        const armAng = -0.35 + (attackProgress > 0 ? Math.sin(attackProgress * Math.PI) * 1.15 : 0);
        ctx.save();
        ctx.translate(0, -13);
        ctx.rotate(armAng);
        ctx.strokeStyle = '#78350f';
        ctx.lineWidth = 4.5;
        ctx.beginPath();
        ctx.moveTo(-18, 0);
        ctx.lineTo(16, 0);
        ctx.stroke();
        ctx.fillStyle = '#9ca3af';
        ctx.strokeStyle = ink;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(-18, -2, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
      ctx.restore();
    }

    ctx.restore();
  }

  /**
   * 繪製天燈奇兵（sky_scout）頭頂孔明天燈／風箏竹架與絲帶火焰。
   */
  drawAirborneGear(ctx, opts = {}) {
    if (!ctx) return;
    const { x = 0, y = 0, size = 64, time = 0, seed = 0 } = opts;
    const sway = Math.sin(time * 3.1 + seed) * 0.12;
    const flicker = 0.85 + Math.sin(time * 16 + seed * 3) * 0.15;
    const s = size;

    ctx.save();
    ctx.translate(x, y - s * 0.56);
    ctx.rotate(sway);

    // 垂掛絲繩與竹框
    ctx.strokeStyle = '#3b2416';
    ctx.lineWidth = Math.max(1.2, s * 0.025);
    ctx.beginPath();
    ctx.moveTo(-s * 0.16, -s * 0.02);
    ctx.lineTo(-s * 0.10, s * 0.24);
    ctx.moveTo(s * 0.16, -s * 0.02);
    ctx.lineTo(s * 0.10, s * 0.24);
    ctx.stroke();

    // 飄揚紅金絲帶
    const w1 = Math.sin(time * 6.5 + seed) * s * 0.08;
    const w2 = Math.cos(time * 5.2 + seed) * s * 0.08;
    ctx.strokeStyle = '#dc2626';
    ctx.lineWidth = Math.max(2, s * 0.042);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-s * 0.22, -s * 0.06);
    ctx.quadraticCurveTo(-s * 0.34, s * 0.06 + w1, -s * 0.42, s * 0.18 + w2);
    ctx.moveTo(s * 0.22, -s * 0.06);
    ctx.quadraticCurveTo(s * 0.34, s * 0.06 - w1, s * 0.40, s * 0.18 - w2);
    ctx.stroke();

    // 天燈暖光暈
    const glow = ctx.createRadialGradient(0, -s * 0.22, s * 0.04, 0, -s * 0.22, s * 0.42 * flicker);
    glow.addColorStop(0, 'rgba(255, 241, 168, 0.72)');
    glow.addColorStop(0.55, 'rgba(251, 146, 60, 0.32)');
    glow.addColorStop(1, 'rgba(251, 146, 60, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, -s * 0.22, s * 0.42 * flicker, 0, Math.PI * 2);
    ctx.fill();

    // 竹紙孔明天燈本體
    const bodyGrad = ctx.createLinearGradient(0, -s * 0.56, 0, -s * 0.02);
    bodyGrad.addColorStop(0, '#dc2626');
    bodyGrad.addColorStop(0.45, '#f59e0b');
    bodyGrad.addColorStop(1, '#fef08a');
    ctx.fillStyle = bodyGrad;
    ctx.strokeStyle = '#1e1610';
    ctx.lineWidth = Math.max(1.5, s * 0.03);
    ctx.beginPath();
    ctx.moveTo(-s * 0.22, -s * 0.04);
    ctx.lineTo(-s * 0.29, -s * 0.38);
    ctx.quadraticCurveTo(0, -s * 0.62, s * 0.29, -s * 0.38);
    ctx.lineTo(s * 0.22, -s * 0.04);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // 竹骨紋路
    ctx.strokeStyle = 'rgba(60, 26, 12, 0.55)';
    ctx.lineWidth = Math.max(1, s * 0.018);
    ctx.beginPath();
    ctx.moveTo(-s * 0.09, -s * 0.04);
    ctx.quadraticCurveTo(-s * 0.12, -s * 0.30, -s * 0.04, -s * 0.50);
    ctx.moveTo(s * 0.09, -s * 0.04);
    ctx.quadraticCurveTo(s * 0.12, -s * 0.30, s * 0.04, -s * 0.50);
    ctx.stroke();

    // 底部燈口與跳動火苗
    ctx.fillStyle = '#451a03';
    ctx.beginPath();
    ctx.ellipse(0, -s * 0.04, s * 0.21, s * 0.05, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#fffbeb';
    ctx.beginPath();
    ctx.arc(0, -s * 0.03, s * 0.065 * flicker, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }
}

export const rigSystem = new RigSystem();
