// 水墨動態 VFX 系統：刀氣半月斬、落雷連鎖、火海、毒霧、砲火震波、殘影、傷害跳字、鏡頭震動

export class VfxSystem {
  constructor() {
    this.particles = [];
    this.slashes = [];
    this.bolts = [];
    this.rings = [];
    this.zones = []; // persistent ground zones (fire_wall, poison_cloud, bagua)
    this.texts = [];
    this.shake = 0;
  }

  clear() {
    this.particles.length = 0;
    this.slashes.length = 0;
    this.bolts.length = 0;
    this.rings.length = 0;
    this.zones.length = 0;
    this.texts.length = 0;
    this.shake = 0;
  }

  addShake(amt) {
    this.shake = Math.min(18, Math.max(this.shake, amt));
  }

  spawnParticles(x, y, count, color, opts = {}) {
    const speed = opts.speed || 130;
    const size = opts.size || 4;
    const life = opts.life || 0.45;
    const spread = opts.spread || Math.PI * 2;
    const dir = opts.dir || 0;
    for (let i = 0; i < count; i++) {
      const ang = dir + (Math.random() - 0.5) * spread;
      const spd = speed * (0.35 + Math.random() * 0.85);
      this.particles.push({
        x, y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - (opts.upward || 0),
        size: size * (0.6 + Math.random() * 0.8),
        color,
        life: life * (0.65 + Math.random() * 0.5),
        maxLife: life,
        gravity: opts.gravity || 0,
      });
    }
  }

  spawnSlash(x, y, angle, radius, color, width = 12, life = 0.24) {
    this.slashes.push({ x, y, angle, radius, color, width, life, maxLife: life });
  }

  spawnBolt(x1, y1, x2, y2, color = '#fde047', width = 3, life = 0.2) {
    const pts = [[x1, y1]];
    const segs = 5;
    for (let i = 1; i < segs; i++) {
      const t = i / segs;
      const jx = (Math.random() - 0.5) * 24;
      const jy = (Math.random() - 0.5) * 20;
      pts.push([x1 + (x2 - x1) * t + jx, y1 + (y2 - y1) * t + jy]);
    }
    pts.push([x2, y2]);
    this.bolts.push({ pts, color, width, life, maxLife: life });
  }

  spawnRing(x, y, maxR, color, life = 0.42, width = 5) {
    this.rings.push({ x, y, r: 8, maxR, color, life, maxLife: life, width });
  }

  spawnZone(type, x, y, radius, duration, color, dps = 0, slow = 0) {
    this.zones.push({ type, x, y, radius, life: duration, maxLife: duration, color, dps, slow, tick: 0 });
  }

  spawnText(x, y, text, color = '#fffbeb', size = 15, life = 0.72) {
    this.texts.push({
      x: x + (Math.random() - 0.5) * 18,
      y,
      vy: -42 - Math.random() * 18,
      text,
      color,
      size,
      life,
      maxLife: life,
    });
  }

  update(dt) {
    this.shake = Math.max(0, this.shake - dt * 36);

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += p.gravity * dt;
      p.vx *= 0.96;
      p.vy *= 0.96;
      p.life -= dt;
      if (p.life <= 0) this.particles.splice(i, 1);
    }

    for (let i = this.slashes.length - 1; i >= 0; i--) {
      this.slashes[i].life -= dt;
      if (this.slashes[i].life <= 0) this.slashes.splice(i, 1);
    }

    for (let i = this.bolts.length - 1; i >= 0; i--) {
      this.bolts[i].life -= dt;
      if (this.bolts[i].life <= 0) this.bolts.splice(i, 1);
    }

    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.life -= dt;
      const t = 1 - Math.max(0, r.life / r.maxLife);
      r.r = 8 + (r.maxR - 8) * (1 - Math.pow(1 - t, 2.5));
      if (r.life <= 0) this.rings.splice(i, 1);
    }

    for (let i = this.texts.length - 1; i >= 0; i--) {
      const t = this.texts[i];
      t.y += t.vy * dt;
      t.vy *= 0.94;
      t.life -= dt;
      if (t.life <= 0) this.texts.splice(i, 1);
    }
  }

  drawZones(ctx, time) {
    for (const z of this.zones) {
      const alpha = Math.min(1, z.life / 0.8);
      ctx.save();
      ctx.translate(z.x, z.y);
      ctx.globalAlpha = alpha;

      if (z.type === 'fire') {
        const grad = ctx.createRadialGradient(0, 0, z.radius * 0.1, 0, 0, z.radius);
        grad.addColorStop(0, 'rgba(255, 190, 60, 0.52)');
        grad.addColorStop(0.55, 'rgba(234, 88, 12, 0.36)');
        grad.addColorStop(1, 'rgba(153, 27, 27, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(0, 0, z.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(251, 146, 60, 0.65)';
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
      } else if (z.type === 'bagua') {
        // Rotating ink-gold Eight Trigrams array
        ctx.rotate(time * 1.15);
        const grad = ctx.createRadialGradient(0, 0, 6, 0, 0, z.radius);
        grad.addColorStop(0, 'rgba(253, 224, 71, 0.28)');
        grad.addColorStop(0.7, 'rgba(167, 139, 250, 0.2)');
        grad.addColorStop(1, 'rgba(99, 102, 241, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(0, 0, z.radius, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = 'rgba(253, 230, 138, 0.85)';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(0, 0, z.radius * 0.92, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, 0, z.radius * 0.56, 0, Math.PI * 2);
        ctx.stroke();

        // 8 trigram dashes
        for (let i = 0; i < 8; i++) {
          ctx.save();
          ctx.rotate((i * Math.PI) / 4);
          ctx.strokeStyle = 'rgba(254, 243, 199, 0.8)';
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
  }

  drawForeground(ctx) {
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
  }
}
