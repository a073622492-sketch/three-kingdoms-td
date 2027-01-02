// 水墨高打擊感 VFX 系統 v2.0
// 支援：刀氣半月斬、落雷連鎖、火海、毒霧、八卦陣、冰霜結界、東風火星流、
//       破甲鐵片、死亡墨濺、治療光束、連攜光柱、震盪衝擊波、書法大字彈出、鏡頭微震與全屏墨韻閃光

export class VfxSystem {
  constructor() {
    this.particles = [];
    this.shards = [];
    this.slashes = [];
    this.bolts = [];
    this.beams = [];
    this.rings = [];
    this.shockwaves = [];
    this.inkSplashes = [];
    this.zones = []; // persistent ground zones: 'fire' | 'poison' | 'bagua' | 'frost' | 'wind' | 'heal'
    this.texts = [];
    this.calligraphies = [];
    this.streaks = []; // ambient drifting wind/ember streaks
    this.moveMarkers = [];
    this.pillars = [];
    this.screenFlash = null; // { color, alpha, life, maxLife }
    this.shake = 0;
  }

  clear() {
    this.particles.length = 0;
    this.shards.length = 0;
    this.slashes.length = 0;
    this.bolts.length = 0;
    this.beams.length = 0;
    this.rings.length = 0;
    this.shockwaves.length = 0;
    this.inkSplashes.length = 0;
    this.zones.length = 0;
    this.texts.length = 0;
    this.calligraphies.length = 0;
    this.streaks.length = 0;
    this.moveMarkers.length = 0;
    this.pillars.length = 0;
    this.screenFlash = null;
    this.shake = 0;
  }

  addShake(amt) {
    this.shake = Math.min(22, Math.max(this.shake, amt));
  }

  spawnScreenFlash(color = '#fde047', alpha = 0.28, life = 0.45) {
    this.screenFlash = { color, alpha, life, maxLife: life };
  }

  spawnComboBannerFlash(color = '#fde047', life = 0.55) {
    this.spawnScreenFlash(color, 0.24, life);
  }

  spawnParticles(x, y, count, color, opts = {}) {
    if (this.particles.length > 420) return;
    const speed = opts.speed || 130;
    const size = opts.size || 4;
    const life = opts.life || 0.45;
    const spread = opts.spread || Math.PI * 2;
    const dir = opts.dir || 0;
    const drag = opts.drag ?? 0.94;
    for (let i = 0; i < count; i++) {
      const ang = dir + (Math.random() - 0.5) * spread;
      const spd = speed * (0.32 + Math.random() * 0.88);
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - (opts.upward || 0),
        size: size * (0.55 + Math.random() * 0.85),
        color,
        life: life * (0.62 + Math.random() * 0.52),
        maxLife: life,
        gravity: opts.gravity || 0,
        drag,
      });
    }
  }

  // 破甲金屬碎片 / 碎石飛濺
  spawnArmorShatter(x, y, count = 8, color = '#94a3b8') {
    if (this.shards.length > 160) return;
    for (let i = 0; i < count; i++) {
      const ang = -Math.PI * 0.95 + Math.random() * Math.PI * 1.9;
      const spd = 95 + Math.random() * 160;
      this.shards.push({
        x,
        y: y - 6,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 70 - Math.random() * 60,
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 14,
        w: 4 + Math.random() * 5,
        h: 3 + Math.random() * 4,
        color,
        life: 0.48 + Math.random() * 0.3,
        maxLife: 0.78,
        gravity: 380,
      });
    }
  }

  spawnRockDebris(x, y, count = 12) {
    this.spawnArmorShatter(x, y, count, '#78716c');
    this.spawnArmorShatter(x, y, Math.max(4, Math.floor(count * 0.5)), '#44403c');
    this.spawnParticles(x, y, count, '#d6d3d1', { speed: 150, upward: 40, size: 5, life: 0.55, gravity: 180 });
  }

  // 擊殺水墨飛濺
  spawnInkSplash(x, y, scale = 1, color = '#1c1917') {
    if (this.inkSplashes.length > 48) this.inkSplashes.shift();
    const drops = [];
    const n = Math.min(10, Math.max(5, Math.round(6 * scale)));
    for (let i = 0; i < n; i++) {
      const ang = (Math.PI * 2 * i) / n + (Math.random() - 0.5) * 0.55;
      const dist = (10 + Math.random() * 20) * scale;
      drops.push({
        ang,
        dist,
        r: (3 + Math.random() * 5.5) * scale,
      });
    }
    this.inkSplashes.push({
      x,
      y,
      scale,
      color,
      drops,
      life: 0.52 + scale * 0.14,
      maxLife: 0.52 + scale * 0.14,
    });
  }

  spawnSlash(x, y, angle, radius, color, width = 12, life = 0.24) {
    this.slashes.push({ x, y, angle, radius, color, width, life, maxLife: life });
  }

  spawnBolt(x1, y1, x2, y2, color = '#fde047', width = 3, life = 0.22) {
    const pts = [[x1, y1]];
    const segs = 6;
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    for (let i = 1; i < segs; i++) {
      const t = i / segs;
      const jitter = (Math.random() - 0.5) * Math.min(34, 14 + len * 0.08);
      pts.push([x1 + dx * t + nx * jitter, y1 + dy * t + ny * jitter]);
    }
    pts.push([x2, y2]);
    this.bolts.push({ pts, color, width, life, maxLife: life });
  }

  // 治療光束 / 連攜長虹 / 貫穿雷束
  spawnBeam(x1, y1, x2, y2, color = '#4ade80', width = 8, life = 0.4) {
    this.beams.push({ x1, y1, x2, y2, color, width, life, maxLife: life });
  }

  spawnRing(x, y, maxR, color, life = 0.42, width = 5) {
    this.rings.push({ x, y, r: 8, maxR, color, life, maxLife: life, width });
  }

  // 戲劇化水墨衝擊波（雙環＋放射墨痕）
  spawnShockwave(x, y, maxR, color = '#fde047', life = 0.62, width = 10, double = true) {
    const streaks = [];
    const cnt = 12;
    for (let i = 0; i < cnt; i++) {
      streaks.push({
        ang: (Math.PI * 2 * i) / cnt + (Math.random() - 0.5) * 0.2,
        len: 0.22 + Math.random() * 0.26,
      });
    }
    this.shockwaves.push({
      x,
      y,
      r: 10,
      maxR,
      color,
      width,
      double,
      streaks,
      life,
      maxLife: life,
    });
  }

  // 赤壁火海風暴連爆
  spawnFirestorm(cx, cy, radius = 180) {
    this.spawnShockwave(cx, cy, radius * 1.12, '#fb923c', 0.68, 12, true);
    this.spawnRing(cx, cy, radius * 0.72, '#fef08a', 0.46, 6);
    this.spawnParticles(cx, cy, 38, '#f97316', { speed: 220, upward: 80, size: 7, life: 0.75 });
    this.spawnParticles(cx, cy, 20, '#fde047', { speed: 165, upward: 95, size: 4.5, life: 0.62 });
    this.spawnInkSplash(cx, cy, 1.5, 'rgba(28, 25, 23, 0.65)');
  }

  // 主將移動令標記（玉金脈衝地環＋向心旗令箭頭，持續 0.75s）
  spawnHeroMoveMarker(x, y, color = '#68d391') {
    if (this.moveMarkers.length > 10) this.moveMarkers.shift();
    this.moveMarkers.push({ x, y, color, life: 0.75, maxLife: 0.75 });
    this.spawnParticles(x, y, 8, color, { speed: 68, upward: 28, size: 3.2, life: 0.42 });
  }

  // 升級／晉升金色衝天光柱＋ rising spark burst＋「升級！」書法大字
  spawnLevelUpPillar(x, y, color = '#fde047') {
    if (this.pillars.length > 12) this.pillars.shift();
    this.pillars.push({ x, y, color, width: 52, height: 220, life: 0.95, maxLife: 0.95 });
    this.spawnRing(x, y, 76, color, 0.56, 5);
    this.spawnParticles(x, y - 10, 22, color, { speed: 120, upward: 170, size: 4.5, life: 0.72 });
    this.spawnParticles(x, y - 24, 12, '#fffbeb', { speed: 85, upward: 210, size: 3.2, life: 0.62 });
    this.spawnCalligraphy(x, y - 62, '升級！', '#fef08a', '#78350f', 30, 1.05);
  }

  // 東南風火星流
  spawnEmberStreaks(count = 6, w = 1280, h = 720) {
    if (this.streaks.length > 75) return;
    for (let i = 0; i < count; i++) {
      const fromBottom = Math.random() < 0.4;
      const sx = fromBottom ? Math.random() * w * 0.9 + w * 0.1 : w + 25 + Math.random() * 60;
      const sy = fromBottom ? h + 20 : Math.random() * h * 0.9;
      this.streaks.push({
        x: sx,
        y: sy,
        vx: -(240 + Math.random() * 260),
        vy: -(75 + Math.random() * 115),
        len: 26 + Math.random() * 44,
        width: 1.8 + Math.random() * 2.5,
        color: Math.random() < 0.35 ? '#fde047' : '#fb923c',
        life: 1.8 + Math.random() * 1.6,
        maxLife: 3.4,
      });
    }
  }

  spawnZone(type, x, y, radius, duration, color, dps = 0, slow = 0) {
    this.zones.push({ type, x, y, radius, life: duration, maxLife: duration, color, dps, slow, tick: 0 });
  }

  spawnText(x, y, text, color = '#fffbeb', size = 19, life = 0.78) {
    if (this.texts.length > 90) this.texts.shift();
    this.texts.push({
      x: x + (Math.random() - 0.5) * 18,
      y,
      vy: -46 - Math.random() * 18,
      text,
      color,
      size,
      life,
      maxLife: life,
    });
  }

  // 書法大字爆發特效（暴擊！、斬殺！、破甲！、魅惑！、連攜！、解封！、東風起！、七星天雷！）
  spawnCalligraphy(x, y, text, color = '#fef08a', stroke = '#7f1d1d', size = 32, life = 1.1) {
    if (this.calligraphies.length > 18) this.calligraphies.shift();
    this.calligraphies.push({
      x,
      y,
      vy: -26,
      text,
      color,
      stroke,
      size,
      life,
      maxLife: life,
      rot: (Math.random() - 0.5) * 0.08,
    });
  }

  update(dt) {
    this.shake = Math.max(0, this.shake - dt * 38);

    if (this.screenFlash) {
      this.screenFlash.life -= dt;
      if (this.screenFlash.life <= 0) this.screenFlash = null;
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += p.gravity * dt;
      p.vx *= p.drag;
      p.vy *= p.drag;
      p.life -= dt;
      if (p.life <= 0) this.particles.splice(i, 1);
    }

    for (let i = this.shards.length - 1; i >= 0; i--) {
      const s = this.shards[i];
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.vy += s.gravity * dt;
      s.rot += s.vrot * dt;
      s.vx *= 0.98;
      s.life -= dt;
      if (s.life <= 0) this.shards.splice(i, 1);
    }

    for (let i = this.inkSplashes.length - 1; i >= 0; i--) {
      this.inkSplashes[i].life -= dt;
      if (this.inkSplashes[i].life <= 0) this.inkSplashes.splice(i, 1);
    }

    for (let i = this.slashes.length - 1; i >= 0; i--) {
      this.slashes[i].life -= dt;
      if (this.slashes[i].life <= 0) this.slashes.splice(i, 1);
    }

    for (let i = this.bolts.length - 1; i >= 0; i--) {
      this.bolts[i].life -= dt;
      if (this.bolts[i].life <= 0) this.bolts.splice(i, 1);
    }

    for (let i = this.beams.length - 1; i >= 0; i--) {
      this.beams[i].life -= dt;
      if (this.beams[i].life <= 0) this.beams.splice(i, 1);
    }

    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.life -= dt;
      const t = 1 - Math.max(0, r.life / r.maxLife);
      r.r = 8 + (r.maxR - 8) * (1 - Math.pow(1 - t, 2.5));
      if (r.life <= 0) this.rings.splice(i, 1);
    }

    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const s = this.shockwaves[i];
      s.life -= dt;
      const t = 1 - Math.max(0, s.life / s.maxLife);
      s.r = 10 + (s.maxR - 10) * (1 - Math.pow(1 - t, 2.9));
      if (s.life <= 0) this.shockwaves.splice(i, 1);
    }

    for (let i = this.streaks.length - 1; i >= 0; i--) {
      const s = this.streaks[i];
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.life -= dt;
      if (s.life <= 0 || s.x < -80 || s.y < -80) this.streaks.splice(i, 1);
    }

    for (let i = this.texts.length - 1; i >= 0; i--) {
      const t = this.texts[i];
      t.y += t.vy * dt;
      t.vy *= 0.94;
      t.life -= dt;
      if (t.life <= 0) this.texts.splice(i, 1);
    }

    for (let i = this.calligraphies.length - 1; i >= 0; i--) {
      const c = this.calligraphies[i];
      c.y += c.vy * dt;
      c.vy *= 0.92;
      c.life -= dt;
      if (c.life <= 0) this.calligraphies.splice(i, 1);
    }

    for (let i = this.moveMarkers.length - 1; i >= 0; i--) {
      this.moveMarkers[i].life -= dt;
      if (this.moveMarkers[i].life <= 0) this.moveMarkers.splice(i, 1);
    }

    for (let i = this.pillars.length - 1; i >= 0; i--) {
      this.pillars[i].life -= dt;
      if (this.pillars[i].life <= 0) this.pillars.splice(i, 1);
    }
  }

  drawZones(ctx, time) {
    // Ink splashes on ground beneath characters
    for (const sp of this.inkSplashes) {
      const a = Math.min(1, (sp.life / sp.maxLife) * 1.5);
      ctx.save();
      ctx.translate(sp.x, sp.y + 4);
      ctx.globalAlpha = a * 0.62;
      ctx.fillStyle = sp.color;
      ctx.beginPath();
      ctx.ellipse(0, 0, 14 * sp.scale, 7 * sp.scale, 0, 0, Math.PI * 2);
      ctx.fill();
      for (const d of sp.drops) {
        ctx.beginPath();
        ctx.arc(Math.cos(d.ang) * d.dist, Math.sin(d.ang) * d.dist * 0.55, d.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    for (const z of this.zones) {
      const alpha = Math.min(1, z.life / 0.8);
      ctx.save();
      ctx.translate(z.x, z.y);
      ctx.globalAlpha = alpha;

      if (z.type === 'fire') {
        const grad = ctx.createRadialGradient(0, 0, z.radius * 0.1, 0, 0, z.radius);
        grad.addColorStop(0, 'rgba(255, 190, 60, 0.54)');
        grad.addColorStop(0.55, 'rgba(234, 88, 12, 0.36)');
        grad.addColorStop(1, 'rgba(153, 27, 27, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(0, 0, z.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(251, 146, 60, 0.68)';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(0, 0, z.radius * (0.9 + Math.sin(time * 9) * 0.04), 0, Math.PI * 2);
        ctx.stroke();
      } else if (z.type === 'poison') {
        const grad = ctx.createRadialGradient(0, 0, z.radius * 0.1, 0, 0, z.radius);
        grad.addColorStop(0, 'rgba(74, 222, 128, 0.45)');
        grad.addColorStop(0.6, 'rgba(22, 101, 52, 0.28)');
        grad.addColorStop(1, 'rgba(20, 83, 45, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(0, 0, z.radius, 0, Math.PI * 2);
        ctx.fill();
      } else if (z.type === 'frost') {
        const grad = ctx.createRadialGradient(0, 0, z.radius * 0.1, 0, 0, z.radius);
        grad.addColorStop(0, 'rgba(186, 230, 253, 0.5)');
        grad.addColorStop(0.65, 'rgba(56, 189, 248, 0.28)');
        grad.addColorStop(1, 'rgba(14, 116, 144, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(0, 0, z.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(125, 211, 252, 0.72)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        for (let i = 0; i < 6; i++) {
          const a = time * 0.4 + (i * Math.PI) / 3;
          const px = Math.cos(a) * z.radius * 0.85;
          const py = Math.sin(a) * z.radius * 0.85;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.stroke();
      } else if (z.type === 'heal') {
        const grad = ctx.createRadialGradient(0, 0, 4, 0, 0, z.radius);
        grad.addColorStop(0, 'rgba(134, 239, 172, 0.42)');
        grad.addColorStop(1, 'rgba(22, 163, 74, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(0, 0, z.radius, 0, Math.PI * 2);
        ctx.fill();
      } else if (z.type === 'bagua') {
        ctx.rotate(time * 1.15);
        const grad = ctx.createRadialGradient(0, 0, 6, 0, 0, z.radius);
        grad.addColorStop(0, 'rgba(253, 224, 71, 0.28)');
        grad.addColorStop(0.7, 'rgba(167, 139, 250, 0.22)');
        grad.addColorStop(1, 'rgba(99, 102, 241, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(0, 0, z.radius, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = 'rgba(253, 230, 138, 0.88)';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(0, 0, z.radius * 0.92, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, 0, z.radius * 0.56, 0, Math.PI * 2);
        ctx.stroke();

        for (let i = 0; i < 8; i++) {
          ctx.save();
          ctx.rotate((i * Math.PI) / 4);
          ctx.strokeStyle = 'rgba(254, 243, 199, 0.82)';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(-12, -z.radius * 0.74);
          ctx.lineTo(12, -z.radius * 0.74);
          ctx.stroke();
          ctx.restore();
        }
      }

      ctx.restore();
    }

    // Hero move markers (pulsing jade-gold ground ring + converging chevrons)
    for (const m of this.moveMarkers) {
      const p = 1 - Math.max(0, m.life / m.maxLife);
      const a = p < 0.72 ? 1 : Math.max(0, (1 - p) / 0.28);
      const rx = 28 - p * 12 + Math.sin(time * 18) * 2.5;
      const ry = rx * 0.48;
      ctx.save();
      ctx.translate(m.x, m.y);
      ctx.globalAlpha = a * 0.92;

      // Expanding outer ripple
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = Math.max(1.2, 2.8 * (1 - p));
      ctx.beginPath();
      ctx.ellipse(0, 0, 14 + p * 34, (14 + p * 34) * 0.48, 0, 0, Math.PI * 2);
      ctx.stroke();

      // Inner jade-gold ground ring
      ctx.strokeStyle = m.color;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(0, 0, Math.max(6, rx), Math.max(3, ry), 0, 0, Math.PI * 2);
      ctx.stroke();

      // 4 converging chevron arrows
      ctx.strokeStyle = '#fef9c3';
      ctx.lineWidth = 2.4;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      const dist = 26 * (1 - p * 0.55) + 6;
      for (let i = 0; i < 4; i++) {
        ctx.save();
        ctx.scale(1, 0.52);
        ctx.rotate((i * Math.PI) / 2 + Math.PI / 4);
        ctx.beginPath();
        ctx.moveTo(dist + 6, -6);
        ctx.lineTo(dist, 0);
        ctx.lineTo(dist + 6, 6);
        ctx.stroke();
        ctx.restore();
      }

      // Small rallying pennant lifting cleanly on click
      const flagRise = Math.min(1, p * 3.5) * 14;
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, -14 - flagRise);
      ctx.stroke();
      ctx.fillStyle = m.color;
      ctx.beginPath();
      ctx.moveTo(0, -14 - flagRise);
      ctx.lineTo(12, -10 - flagRise + Math.sin(time * 20) * 2);
      ctx.lineTo(0, -5 - flagRise);
      ctx.closePath();
      ctx.fill();

      ctx.restore();
    }
  }

  drawForeground(ctx) {
    // Wind / ember streaks
    for (const s of this.streaks) {
      const a = Math.min(0.85, (s.life / 0.8));
      const spd = Math.hypot(s.vx, s.vy) || 1;
      const ux = s.vx / spd;
      const uy = s.vy / spd;
      ctx.save();
      ctx.globalAlpha = a * 0.72;
      ctx.strokeStyle = s.color;
      ctx.lineWidth = s.width;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(s.x, s.y);
      ctx.lineTo(s.x - ux * s.len, s.y - uy * s.len);
      ctx.stroke();
      ctx.restore();
    }

    // Shockwaves (double ring + radial ink streaks)
    for (const sw of this.shockwaves) {
      const a = Math.max(0, sw.life / sw.maxLife);
      ctx.save();
      ctx.translate(sw.x, sw.y);
      ctx.globalAlpha = a * 0.92;
      ctx.strokeStyle = sw.color;
      ctx.lineWidth = sw.width * a + 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, sw.r, 0, Math.PI * 2);
      ctx.stroke();

      if (sw.double) {
        ctx.strokeStyle = '#ffffff';
        ctx.globalAlpha = a * 0.75;
        ctx.lineWidth = Math.max(1.5, sw.width * a * 0.4);
        ctx.beginPath();
        ctx.arc(0, 0, sw.r * 0.74, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.strokeStyle = sw.color;
      ctx.globalAlpha = a * 0.7;
      ctx.lineWidth = Math.max(1.5, 3 * a);
      for (const st of sw.streaks) {
        const r0 = sw.r * (0.68 - st.len * 0.4);
        const r1 = sw.r * (0.98 + st.len * 0.2);
        ctx.beginPath();
        ctx.moveTo(Math.cos(st.ang) * r0, Math.sin(st.ang) * r0);
        ctx.lineTo(Math.cos(st.ang) * r1, Math.sin(st.ang) * r1);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Rings
    for (const r of this.rings) {
      const a = Math.max(0, r.life / r.maxLife);
      ctx.save();
      ctx.globalAlpha = a * 0.9;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = r.width * a + 1;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Beams (healing beams, combo beams, pierce rays)
    for (const b of this.beams) {
      const a = Math.max(0, b.life / b.maxLife);
      ctx.save();
      ctx.globalAlpha = a;
      ctx.lineCap = 'round';
      ctx.strokeStyle = b.color;
      ctx.lineWidth = b.width * (0.55 + a * 0.7);
      ctx.shadowColor = b.color;
      ctx.shadowBlur = 16;
      ctx.beginPath();
      ctx.moveTo(b.x1, b.y1);
      ctx.lineTo(b.x2, b.y2);
      ctx.stroke();

      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = Math.max(1.5, b.width * a * 0.36);
      ctx.beginPath();
      ctx.moveTo(b.x1, b.y1);
      ctx.lineTo(b.x2, b.y2);
      ctx.stroke();
      ctx.restore();
    }

    // Golden level-up / promotion light pillars
    for (const pl of this.pillars) {
      const p = 1 - Math.max(0, pl.life / pl.maxLife);
      const a = p < 0.25 ? p / 0.25 : Math.max(0, (1 - p) / 0.75);
      const w = pl.width * (p < 0.2 ? 0.55 + (p / 0.2) * 0.55 : 1.1 - (p - 0.2) * 0.85);
      const h = pl.height * (0.7 + Math.min(1, p * 2.2) * 0.45);
      ctx.save();
      ctx.translate(pl.x, pl.y);
      ctx.globalAlpha = a * 0.88;

      // Ground golden halo ellipse
      const baseGrad = ctx.createRadialGradient(0, 0, 4, 0, 0, w * 1.15);
      baseGrad.addColorStop(0, 'rgba(255, 251, 235, 0.85)');
      baseGrad.addColorStop(0.55, pl.color);
      baseGrad.addColorStop(1, 'rgba(253, 224, 71, 0)');
      ctx.fillStyle = baseGrad;
      ctx.save();
      ctx.scale(1, 0.42);
      ctx.beginPath();
      ctx.arc(0, 0, w * 1.15, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Soft vertical light column fading upward
      const colGrad = ctx.createLinearGradient(0, 0, 0, -h);
      colGrad.addColorStop(0, pl.color);
      colGrad.addColorStop(0.45, 'rgba(254, 240, 138, 0.52)');
      colGrad.addColorStop(1, 'rgba(254, 240, 138, 0)');
      ctx.fillStyle = colGrad;
      ctx.fillRect(-w * 0.5, -h, w, h);

      // Bright white inner core beam
      const coreGrad = ctx.createLinearGradient(0, 0, 0, -h * 0.9);
      coreGrad.addColorStop(0, 'rgba(255, 255, 255, 0.92)');
      coreGrad.addColorStop(0.6, 'rgba(255, 251, 235, 0.42)');
      coreGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = coreGrad;
      ctx.fillRect(-w * 0.2, -h * 0.9, w * 0.4, h * 0.9);

      ctx.restore();
    }

    // Slashes (crescent ink sword wave)
    for (const s of this.slashes) {
      const a = Math.max(0, s.life / s.maxLife);
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(s.angle);
      ctx.globalAlpha = a;
      ctx.strokeStyle = s.color;
      ctx.lineWidth = s.width * a + 2;
      ctx.lineCap = 'round';
      ctx.shadowColor = s.color;
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.arc(0, 0, s.radius * (1.06 - a * 0.14), -0.95, 0.95);
      ctx.stroke();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = Math.max(1.5, s.width * a * 0.35);
      ctx.beginPath();
      ctx.arc(0, 0, s.radius * (1.06 - a * 0.14), -0.75, 0.75);
      ctx.stroke();
      ctx.restore();
    }

    // Lightning bolts
    for (const b of this.bolts) {
      const a = Math.max(0, b.life / b.maxLife);
      ctx.save();
      ctx.globalAlpha = a;
      ctx.strokeStyle = b.color;
      ctx.lineWidth = b.width * a + 2;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.shadowColor = b.color;
      ctx.shadowBlur = 14;
      ctx.beginPath();
      b.pts.forEach(([px, py], i) => (i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)));
      ctx.stroke();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = Math.max(1, b.width * a * 0.5);
      ctx.stroke();
      ctx.restore();
    }

    // Armor shatter & rock shards
    for (const sh of this.shards) {
      const a = Math.max(0, sh.life / sh.maxLife);
      ctx.save();
      ctx.translate(sh.x, sh.y);
      ctx.rotate(sh.rot);
      ctx.globalAlpha = Math.min(1, a * 1.4);
      ctx.fillStyle = sh.color;
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.75)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(-sh.w, -sh.h * 0.4);
      ctx.lineTo(sh.w * 0.6, -sh.h);
      ctx.lineTo(sh.w, sh.h * 0.6);
      ctx.lineTo(-sh.w * 0.4, sh.h * 0.8);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Particles
    for (const p of this.particles) {
      const a = Math.max(0, p.life / p.maxLife);
      ctx.save();
      ctx.globalAlpha = a;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * a + 0.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Subtle screen flash vignette (combo / altar / boss)
    if (this.screenFlash) {
      const a = (this.screenFlash.life / this.screenFlash.maxLife) * this.screenFlash.alpha;
      ctx.save();
      ctx.globalAlpha = a;
      ctx.fillStyle = this.screenFlash.color;
      ctx.fillRect(0, 0, ctx.canvas?.width || 1280, ctx.canvas?.height || 720);
      ctx.restore();
    }

    // Floating damage / gold texts
    for (const t of this.texts) {
      const a = Math.min(1, (t.life / t.maxLife) * 1.4);
      ctx.save();
      ctx.globalAlpha = a;
      ctx.font = `700 ${t.size}px "Noto Serif TC", "Microsoft JhengHei", serif`;
      ctx.textAlign = 'center';
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = 'rgba(20, 14, 10, 0.85)';
      ctx.strokeText(t.text, t.x, t.y);
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, t.x, t.y);
      ctx.restore();
    }

    // Big calligraphic impact texts with punchy overshoot scale
    for (const c of this.calligraphies) {
      const progress = 1 - Math.max(0, c.life / c.maxLife);
      const alpha = progress < 0.7 ? 1 : Math.max(0, (1 - progress) / 0.3);
      let scale = 1;
      if (progress < 0.14) {
        const k = progress / 0.14;
        scale = 0.55 + Math.sin(k * Math.PI * 0.7) * 0.72; // pops to ~1.27 then settles
      } else if (progress < 0.28) {
        const k = (progress - 0.14) / 0.14;
        scale = 1.24 - k * 0.24;
      }

      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.rotate(c.rot);
      ctx.scale(scale, scale);
      ctx.globalAlpha = alpha;

      // Subtle brush smear behind large calligraphies
      if (c.size >= 24) {
        ctx.fillStyle = 'rgba(20, 12, 8, 0.42)';
        const bw = c.text.length * c.size * 0.62 + 22;
        ctx.beginPath();
        ctx.ellipse(0, -c.size * 0.32, bw * 0.5, c.size * 0.56, -0.04, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.font = `900 ${c.size}px "Noto Serif TC", "DFKai-SB", "BiauKai", serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = Math.max(4.5, c.size * 0.18);
      ctx.strokeStyle = c.stroke;
      ctx.strokeText(c.text, 0, -c.size * 0.3);
      ctx.shadowColor = c.color;
      ctx.shadowBlur = 14;
      ctx.fillStyle = c.color;
      ctx.fillText(c.text, 0, -c.size * 0.3);
      ctx.restore();
    }
  }
}
