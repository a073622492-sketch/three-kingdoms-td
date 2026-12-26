// 核心 60fps 塔防遊戲引擎（固定邏輯座標 1280×720，自適應縮放渲染）
import { FACTIONS, GENERAL_MAP } from './data/generals.js';
import { ENEMIES } from './data/enemies.js';
import { computeActiveBonds } from './data/bonds.js';
import { buildWavesForDifficulty } from './maps/index.js';
import { VfxSystem } from './vfx.js';
import { audio } from './audio.js';

export const BASE_W = 1280;
export const BASE_H = 720;

export class GameEngine {
  constructor(canvas, hooks = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.hooks = hooks; // onHudUpdate, onSlotClick, onTowerClick, onGameOver, onVictory
    this.vfx = new VfxSystem();

    this.imgCache = new Map();
    this.running = false;
    this.paused = false;
    this.speed = 1;
    this.rafId = null;
    this.lastTs = 0;
    this.time = 0;

    this.map = null;
    this.difficulty = null;
    this.waves = [];
    this.gold = 0;
    this.lives = 20;
    this.score = 0;
    this.waveIndex = -1;
    this.waveCooldown = 5.5;
    this.spawnQueue = [];
    this.enemies = [];
    this.towers = []; // indexed by slot.id
    this.projectiles = [];
    this.selectedSlotId = null;
    this.hoveredSlotId = null;
    this.aimingStratagem = null; // 'fire' | 'bagua' | null
    this.pointerX = BASE_W / 2;
    this.pointerY = BASE_H / 2;
    this.rallyTimer = 0;

    this.stratagems = {
      fire:  { id: 'fire',  name: '火攻計', cd: 0, maxCd: 18, radius: 130 },
      bagua: { id: 'bagua', name: '八卦陣', cd: 0, maxCd: 22, radius: 145 },
      rally: { id: 'rally', name: '鼓舞戰意', cd: 0, maxCd: 24, radius: 0 },
    };

    this.bonds = { badges: [], dmgMult: 1, rateMult: 1, rageMult: 1 };
    this.enemyUid = 1;
    this.bindPointerEvents();
  }

  getImage(src) {
    if (!src) return null;
    if (this.imgCache.has(src)) return this.imgCache.get(src);
    const img = new Image();
    img.src = src;
    this.imgCache.set(src, img);
    return img;
  }

  startLevel(map, difficulty) {
    this.stop();
    this.map = map;
    this.difficulty = difficulty;
    this.waves = buildWavesForDifficulty(map, difficulty);
    this.gold = Math.round(map.startGold * difficulty.goldMult);
    this.lives = map.startLives;
    this.score = 0;
    this.waveIndex = -1;
    this.waveCooldown = 12.0;
    this.spawnQueue = [];
    this.enemies = [];
    this.towers = [];
    this.projectiles = [];
    this.selectedSlotId = null;
    this.aimingStratagem = null;
    this.rallyTimer = 0;
    this.paused = false;
    this.speed = 1;
    this.time = 0;
    this.vfx.clear();

    for (const k of Object.keys(this.stratagems)) this.stratagems[k].cd = 0;
    this.recomputeBonds();

    // Preload map + enemies
    this.getImage(map.bgImage);
    Object.values(ENEMIES).forEach((e) => this.getImage(e.img));

    this.running = true;
    this.lastTs = performance.now();
    audio.setBgmMode('battle');
    this.emitHud();
    this.loop(this.lastTs);
  }

  stop() {
    this.running = false;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  setPaused(p) {
    this.paused = p;
    this.emitHud();
  }

  toggleSpeed() {
    this.speed = this.speed === 1 ? 2 : 1;
    this.emitHud();
  }

  startNextWaveEarly() {
    if (!this.running || this.waveIndex >= this.waves.length - 1) return;
    if (this.waveCooldown > 0.2) {
      const bonus = Math.round(this.waveCooldown * 5);
      this.gold += bonus;
      this.vfx.spawnText(BASE_W * 0.5, 92, `提前迎戰 +${bonus} 軍餉`, '#fde047', 18, 1.1);
      audio.playCoin();
    }
    this.launchNextWave();
  }

  launchNextWave() {
    this.waveIndex++;
    if (this.waveIndex >= this.waves.length) return;
    const wave = this.waves[this.waveIndex];
    this.waveCooldown = 0;

    let tOffset = 0;
    for (const grp of wave.groups) {
      const start = grp.delay || 0;
      for (let i = 0; i < grp.count; i++) {
        this.spawnQueue.push({
          type: grp.type,
          pathIdx: Math.min(grp.path || 0, this.map.paths.length - 1),
          time: start + i * grp.interval + tOffset,
          hpScale: wave.hpScale,
          spdScale: wave.spdScale,
        });
      }
      tOffset += 0.2;
    }

    audio.playWaveStart(wave.isBoss);
    if (wave.isBoss) {
      audio.setBgmMode('boss');
      this.vfx.addShake(9);
      this.vfx.spawnText(BASE_W / 2, 165, `⚠ 第 ${wave.wave} 波・首領壓境！`, '#fca5a5', 28, 1.8);
    } else {
      this.vfx.spawnText(BASE_W / 2, 150, `第 ${wave.wave} 波來襲！`, '#fef3c7', 22, 1.2);
    }
    this.emitHud();
  }

  // ==================== Towers ====================
  recomputeBonds() {
    const active = this.towers.map((t) => t.gen);
    this.bonds = computeActiveBonds(active);
  }

  getTowerAtSlot(slotId) {
    return this.towers.find((t) => t.slotId === slotId) || null;
  }

  buildTower(slotId, generalId) {
    const slot = this.map.slots.find((s) => s.id === slotId);
    const gen = GENERAL_MAP[generalId];
    if (!slot || !gen || this.getTowerAtSlot(slotId)) return false;
    if (this.gold < gen.cost) {
      this.vfx.spawnText(slot.x * BASE_W, slot.y * BASE_H - 36, '軍餉不足', '#fca5a5', 16, 0.9);
      return false;
    }
    this.gold -= gen.cost;
    this.getImage(gen.img);
    const tower = {
      slotId,
      x: slot.x * BASE_W,
      y: slot.y * BASE_H,
      gen,
      level: 1,
      invested: gen.cost,
      cd: 0.15,
      rage: 20, // slight starting rage for fun
      facing: -1, // face left toward approaching enemies by default
      anim: 0,    // 0..1 attack recoil/lunge timer
      animDirX: -1,
      animDirY: 0,
      ultGlow: 0,
      kills: 0,
      bobSeed: Math.random() * Math.PI * 2,
    };
    this.towers.push(tower);
    this.recomputeBonds();
    this.vfx.spawnRing(tower.x, tower.y, 68, FACTIONS[gen.faction].light, 0.45, 5);
    this.vfx.spawnParticles(tower.x, tower.y, 16, FACTIONS[gen.faction].light, { speed: 120, size: 4, life: 0.5 });
    audio.playBuild();
    this.emitHud();
    return true;
  }

  getUpgradeCost(tower) {
    if (tower.level >= 3) return null;
    return Math.round(tower.gen.cost * (tower.level === 1 ? 0.85 : 1.35));
  }

  upgradeTower(slotId) {
    const tower = this.getTowerAtSlot(slotId);
    if (!tower || tower.level >= 3) return false;
    const cost = this.getUpgradeCost(tower);
    if (this.gold < cost) {
      this.vfx.spawnText(tower.x, tower.y - 42, '軍餉不足', '#fca5a5', 16, 0.9);
      return false;
    }
    this.gold -= cost;
    tower.invested += cost;
    tower.level++;
    this.vfx.spawnRing(tower.x, tower.y, 82, '#fde047', 0.5, 6);
    this.vfx.spawnParticles(tower.x, tower.y, 22, '#fde047', { speed: 155, size: 5, life: 0.55 });
    this.vfx.spawnText(tower.x, tower.y - 54, `${tower.gen.name} Lv.${tower.level}`, '#fef08a', 17, 1.0);
    audio.playUpgrade();
    this.emitHud();
    return true;
  }

  sellTower(slotId) {
    const idx = this.towers.findIndex((t) => t.slotId === slotId);
    if (idx === -1) return false;
    const tower = this.towers[idx];
    const refund = Math.round(tower.invested * 0.72);
    this.gold += refund;
    this.towers.splice(idx, 1);
    this.recomputeBonds();
    this.vfx.spawnText(tower.x, tower.y - 26, `+${refund} 軍餉`, '#fde047', 16, 0.85);
    this.vfx.spawnParticles(tower.x, tower.y, 12, '#d6d3d1', { speed: 95, life: 0.4 });
    audio.playCoin();
    this.emitHud();
    return true;
  }

  getEffectiveStats(tower) {
    const g = tower.gen;
    const lvlDmg = tower.level === 1 ? 1 : tower.level === 2 ? 1.48 : 2.15;
    const lvlRate = tower.level === 1 ? 1 : tower.level === 2 ? 1.12 : 1.25;
    const lvlRange = tower.level === 1 ? 1 : tower.level === 2 ? 1.08 : 1.18;

    // Nearby buff aura (劉備, 曹操, 貂蟬, 魯肅, 荀彧, 孫權)
    let auraBonus = 0;
    for (const other of this.towers) {
      if (other !== tower && other.gen.buffAura > 0) {
        const d = Math.hypot(other.x - tower.x, other.y - tower.y);
        if (d <= other.gen.range * 1.15) {
          auraBonus += other.gen.buffAura * (1 + (other.level - 1) * 0.2);
        }
      }
    }

    const rallyMult = this.rallyTimer > 0 ? 1.38 : 1;
    return {
      dmg: g.dmg * lvlDmg * (this.bonds.dmgMult + Math.min(auraBonus, 0.65)),
      rate: g.rate * lvlRate * this.bonds.rateMult * rallyMult,
      range: g.range * lvlRange,
    };
  }

  // ==================== Ultimates (Instant On-Place Burst!) ====================
  triggerUltimate(slotId) {
    const tower = this.getTowerAtSlot(slotId);
    if (!tower || tower.rage < tower.gen.maxRage) return false;
    const g = tower.gen;
    const stats = this.getEffectiveStats(tower);
    tower.rage = 0;
    tower.ultGlow = 1.0;
    tower.anim = 1.0;

    // Pick center: densest target cluster inside enlarged range, fallback to nearest or self
    const range = Math.max(stats.range * 1.25, g.ultRadius);
    let target = this.findBestTarget(tower, range * 1.35);
    const cx = target ? target.x : tower.x;
    const cy = target ? target.y : tower.y;
    const radius = g.ultRadius * (1 + (tower.level - 1) * 0.12);
    const dmg = stats.dmg * g.ultPower;

    audio.playUltimate(g.id, g.ultType);
    this.vfx.addShake(g.ultType === 'barrage' || g.ultType === 'vortex' ? 11 : 7);
    this.vfx.spawnRing(tower.x, tower.y, 115, g.ultColor, 0.55, 7);
    this.vfx.spawnText(tower.x, tower.y - 68, `【${g.ultName}】`, g.ultColor, 20, 1.25);

    if (g.ultType === 'rally') {
      // Buff nearby/all towers + sonic shockwave
      this.rallyTimer = Math.max(this.rallyTimer, 5.5);
      for (const ally of this.towers) {
        if (ally !== tower) ally.rage = Math.min(ally.gen.maxRage, ally.rage + 28);
        this.vfx.spawnRing(ally.x, ally.y, 65, g.ultColor, 0.5, 4);
      }
      this.damageArea(cx, cy, radius, dmg * 0.7, 'mag', g);
      this.vfx.spawnRing(cx, cy, radius, g.ultColor, 0.65, 6);
    } else if (g.ultType === 'fire_wall') {
      this.vfx.spawnZone('fire', cx, cy, radius * 0.85, 4.5, '#fb923c', stats.dmg * 0.95, 0.15);
      this.damageArea(cx, cy, radius, dmg * 0.65, 'mag', g, { burn: 28 });
      this.vfx.spawnParticles(cx, cy, 34, '#f97316', { speed: 190, upward: 60, size: 7, life: 0.7 });
    } else if (g.ultType === 'poison_cloud') {
      this.vfx.spawnZone('poison', cx, cy, radius * 0.9, 5.0, '#4ade80', stats.dmg * 0.85, 0.42);
      this.damageArea(cx, cy, radius, dmg * 0.55, 'mag', g, { poison: 28, slow: 0.45 });
      this.vfx.spawnParticles(cx, cy, 32, '#4ade80', { speed: 165, size: 7, life: 0.75 });
    } else if (g.ultType === 'storm') {
      this.vfx.spawnZone('bagua', cx, cy, radius * 0.78, 3.2, '#fde047', 0, 0.55);
      const hits = this.getEnemiesInRadius(cx, cy, radius);
      hits.slice(0, 8).forEach((e) => {
        this.vfx.spawnBolt(e.x + (Math.random() - 0.5) * 40, e.y - 240, e.x, e.y, g.ultColor, 5, 0.35);
        this.applyDamage(e, dmg, 'mag', g, { slow: 0.5, stun: 0.35 });
      });
      if (hits.length === 0) {
        this.vfx.spawnBolt(cx, cy - 260, cx, cy, g.ultColor, 6, 0.38);
      }
      this.vfx.spawnRing(cx, cy, radius, g.ultColor, 0.55, 6);
    } else if (g.ultType === 'slash_wave') {
      const ang = Math.atan2(cy - tower.y, cx - tower.x);
      tower.facing = cx >= tower.x ? 1 : -1;
      this.vfx.spawnSlash(tower.x, tower.y, ang, radius * 0.78, g.ultColor, 26, 0.4);
      this.vfx.spawnSlash(cx, cy, ang, radius * 0.55, '#fef9c3', 16, 0.32);
      this.damageArea(cx, cy, radius, dmg, 'phys', g, { armorShred: 0.45, stun: 0.25 });
      this.vfx.spawnParticles(cx, cy, 28, g.ultColor, { speed: 210, size: 6, life: 0.55 });
    } else if (g.ultType === 'arrow_rain') {
      for (let i = 0; i < 14; i++) {
        const rx = cx + (Math.random() - 0.5) * radius * 1.4;
        const ry = cy + (Math.random() - 0.5) * radius * 0.9;
        this.vfx.spawnBolt(rx - 65, ry - 180, rx, ry, g.ultColor, 2.5, 0.28);
        this.vfx.spawnParticles(rx, ry, 4, g.ultColor, { speed: 70, size: 3, life: 0.35 });
      }
      this.damageArea(cx, cy, radius, dmg, 'phys', g, { armorShred: 0.3 });
    } else if (g.ultType === 'pierce') {
      const ang = Math.atan2(cy - tower.y, cx - tower.x);
      this.vfx.spawnBolt(tower.x, tower.y, tower.x + Math.cos(ang) * radius * 1.9, tower.y + Math.sin(ang) * radius * 1.9, g.ultColor, 7, 0.36);
      this.vfx.spawnSlash(cx, cy, ang, 75, '#fef9c3', 16, 0.3);
      this.damageArea(cx, cy, radius, dmg * 1.05, 'phys', g, { armorShred: 0.5, stun: 0.25 });
      this.vfx.spawnParticles(cx, cy, 26, g.ultColor, { speed: 220, size: 5, life: 0.55 });
    } else if (g.ultType === 'barrage') {
      for (let i = 0; i < 6; i++) {
        const rx = cx + (Math.random() - 0.5) * radius * 1.1;
        const ry = cy + (Math.random() - 0.5) * radius * 0.85;
        this.vfx.spawnRing(rx, ry, 72, g.ultColor, 0.45, 5);
        this.vfx.spawnParticles(rx, ry, 10, '#fb923c', { speed: 150, upward: 45, size: 5, life: 0.55 });
      }
      this.damageArea(cx, cy, radius * 1.05, dmg, 'aoe', g, { stun: 0.42 });
    } else {
      // vortex
      this.vfx.spawnRing(cx, cy, radius, g.ultColor, 0.55, 8);
      this.vfx.spawnRing(cx, cy, radius * 0.65, '#ffffff', 0.4, 4);
      this.vfx.spawnParticles(cx, cy, 30, g.ultColor, { speed: 190, size: 6, life: 0.6 });
      this.damageArea(cx, cy, radius, dmg, g.dmgType, g, { slow: 0.55, armorShred: 0.4, stun: 0.35 });
    }

    this.emitHud();
    return true;
  }

  // ==================== Stratagems ====================
  activateStratagem(id) {
    const s = this.stratagems[id];
    if (!s || s.cd > 0 || !this.running) return;
    if (id === 'rally') {
      s.cd = s.maxCd;
      this.rallyTimer = 6.5;
      audio.playStratagem('rally');
      this.vfx.spawnText(BASE_W / 2, 165, '鼓舞戰意！全軍攻速暴增', '#fde047', 24, 1.3);
      for (const t of this.towers) {
        t.rage = Math.min(t.gen.maxRage, t.rage + 30);
        this.vfx.spawnRing(t.x, t.y, 70, '#fde047', 0.5, 5);
      }
      this.emitHud();
      return;
    }
    this.aimingStratagem = this.aimingStratagem === id ? null : id;
    this.emitHud();
  }

  castStratagemAt(id, x, y) {
    const s = this.stratagems[id];
    if (!s || s.cd > 0) return;
    s.cd = s.maxCd;
    this.aimingStratagem = null;
    audio.playStratagem(id);
    if (id === 'fire') {
      this.vfx.addShake(10);
      this.vfx.spawnZone('fire', x, y, s.radius, 4.2, '#fb923c', 52 * (1 + this.waveIndex * 0.08), 0.1);
      this.vfx.spawnRing(x, y, s.radius, '#f97316', 0.5, 7);
      this.vfx.spawnParticles(x, y, 36, '#fb923c', { speed: 200, upward: 65, size: 7, life: 0.7 });
      const waveDmg = 135 * Math.pow(1.09, Math.max(0, this.waveIndex));
      this.damageArea(x, y, s.radius, waveDmg, 'mag', { id: 'strat_fire', burn: 28, ultColor: '#fb923c' }, { burn: 28 });
      this.vfx.spawnText(x, y - 40, '火攻計！', '#fdba74', 22, 1.1);
    } else if (id === 'bagua') {
      this.vfx.spawnZone('bagua', x, y, s.radius, 5.2, '#fde047', 12, 0.58);
      this.vfx.spawnRing(x, y, s.radius, '#fde047', 0.55, 5);
      const hits = this.getEnemiesInRadius(x, y, s.radius);
      for (const e of hits) {
        e.slowTimer = Math.max(e.slowTimer, 4.5);
        e.slowAmt = Math.max(e.slowAmt, 0.6);
        e.stunTimer = Math.max(e.stunTimer, 1.1);
      }
      this.vfx.spawnText(x, y - 40, '八卦陣！', '#fef08a', 22, 1.1);
    }
    this.emitHud();
  }

  // ==================== Combat Helpers ====================
  getEnemiesInRadius(x, y, r) {
    return this.enemies.filter((e) => !e.dead && Math.hypot(e.x - x, e.y - y) <= r);
  }

  findBestTarget(tower, range) {
    let best = null;
    let bestProg = -1;
    for (const e of this.enemies) {
      if (e.dead) continue;
      if (Math.hypot(e.x - tower.x, e.y - tower.y) <= range) {
        if (e.progress > bestProg) {
          bestProg = e.progress;
          best = e;
        }
      }
    }
    return best;
  }

  damageArea(x, y, r, rawDmg, dmgType, source, extra = {}) {
    for (const e of this.getEnemiesInRadius(x, y, r)) {
      this.applyDamage(e, rawDmg, dmgType, source, extra);
    }
  }

  applyDamage(enemy, rawDmg, dmgType, source = {}, extra = {}) {
    if (enemy.dead) return;
    const def = enemy.def;

    // Evade check (deadly assassins)
    if (def.evade && dmgType !== 'mag' && dmgType !== 'aoe' && Math.random() < def.evade * 0.7) {
      this.vfx.spawnText(enemy.x, enemy.y - 26, '閃', '#cbd5e1', 13, 0.48);
      return;
    }

    let mult = 1;
    const isFire = source.vfx === 'fire' || source.vfx === 'arrow_fire' || source.ultType === 'fire_wall' || source.id === 'strat_fire';
    if (isFire && def.fireWeak) mult *= def.fireWeak;
    if (def.isCav && source.antiCav) mult *= (1 + source.antiCav);

    const armorShred = Math.max(enemy.armorShred || 0, extra.armorShred || source.armorShred || 0);
    if (armorShred > enemy.armorShred) {
      enemy.armorShred = Math.min(0.6, armorShred);
      enemy.shredTimer = 3.5;
    }

    if (dmgType === 'mag') {
      let res = def.magRes + (enemy.auraMagRes || 0);
      res = Math.min(0.7, Math.max(0, res - enemy.armorShred * 0.4));
      mult *= (1 - res);
    } else {
      const arm = Math.max(0, def.armor - enemy.armorShred);
      mult *= (1 - arm * 0.85);
    }

    const finalDmg = Math.max(3, Math.round(rawDmg * mult));
    enemy.hp -= finalDmg;
    enemy.hitFlash = 0.1;

    // Statuses
    const slowAmt = extra.slow || source.slow || 0;
    if (slowAmt > 0) {
      enemy.slowAmt = Math.max(enemy.slowAmt, slowAmt);
      enemy.slowTimer = Math.max(enemy.slowTimer, 2.2);
    }
    const burnDps = extra.burn || source.burn || 0;
    if (burnDps > 0) {
      enemy.burnDps = Math.max(enemy.burnDps, burnDps * (def.fireWeak ? 1.8 : 1));
      enemy.burnTimer = Math.max(enemy.burnTimer, 3.2);
    }
    const poisonDps = extra.poison || source.poison || 0;
    if (poisonDps > 0) {
      enemy.poisonDps = Math.max(enemy.poisonDps, poisonDps);
      enemy.poisonTimer = Math.max(enemy.poisonTimer, 3.6);
    }
    const stunChance = extra.stun || source.stun || 0;
    if (stunChance > 0 && Math.random() < stunChance && !def.boss) {
      enemy.stunTimer = Math.max(enemy.stunTimer, 0.75);
    }

    if (isFire && def.fireWeak) {
      this.vfx.spawnText(enemy.x, enemy.y - 34, `${finalDmg}!`, '#fb923c', 16, 0.6);
    } else if (finalDmg >= 80 || def.boss) {
      this.vfx.spawnText(enemy.x, enemy.y - 28, `${finalDmg}`, '#fef08a', 14, 0.55);
    }

    if (enemy.hp <= 0 && !enemy.dead) {
      enemy.dead = true;
      this.gold += def.reward;
      this.score += def.reward * (def.boss ? 5 : 1);
      if (source && source._tower) source._tower.kills++;
      this.vfx.spawnParticles(enemy.x, enemy.y, def.boss ? 34 : 9, def.bonus ? '#fde047' : '#d6d3d1', { speed: def.boss ? 210 : 100, size: def.boss ? 6 : 3.5, life: 0.45 });
      if (def.bonus || def.boss) {
        this.vfx.spawnText(enemy.x, enemy.y - 30, `+${def.reward} 軍餉`, '#fde047', 17, 0.95);
        audio.playCoin();
      }
    }
  }

  // ==================== Main Loop ====================
  loop(ts) {
    if (!this.running) return;
    const rawDt = Math.min(0.05, Math.max(0.001, (ts - this.lastTs) / 1000));
    this.lastTs = ts;
    const dt = this.paused ? 0 : rawDt * this.speed;

    if (!this.paused) {
      this.update(dt);
    }
    this.render();
    this.rafId = requestAnimationFrame((n) => this.loop(n));
  }

  update(dt) {
    this.time += dt;
    if (this.rallyTimer > 0) this.rallyTimer = Math.max(0, this.rallyTimer - dt);

    // Cooldowns
    for (const s of Object.values(this.stratagems)) {
      if (s.cd > 0) s.cd = Math.max(0, s.cd - dt);
    }

    // Wave spawning
    if (this.spawnQueue.length > 0) {
      for (let i = this.spawnQueue.length - 1; i >= 0; i--) {
        const q = this.spawnQueue[i];
        q.time -= dt;
        if (q.time <= 0) {
          this.spawnEnemy(q.type, q.pathIdx, q.hpScale, q.spdScale);
          this.spawnQueue.splice(i, 1);
        }
      }
    } else if (this.enemies.length === 0) {
      if (this.waveIndex < this.waves.length - 1) {
        if (this.waveIndex >= 0 && this.waveCooldown <= 0) {
          // Wave clear reward
          const reward = this.waves[this.waveIndex].rewardGold;
          this.gold += reward;
          this.vfx.spawnText(BASE_W / 2, 130, `波次肅清 +${reward} 軍餉`, '#fde047', 19, 1.2);
          audio.playCoin();
          if (audio.bgmMode === 'boss') audio.setBgmMode('battle');
        }
        this.waveCooldown -= dt;
        if (this.waveCooldown <= 0) {
          this.launchNextWave();
        }
      } else {
        // Victory!
        this.running = false;
        const stars = this.lives >= 16 ? 3 : this.lives >= 8 ? 2 : 1;
        this.hooks.onVictory?.({ stars, lives: this.lives, score: this.score, map: this.map, difficulty: this.difficulty });
        return;
      }
    }

    // Persistent zones tick
    for (let i = this.vfx.zones.length - 1; i >= 0; i--) {
      const z = this.vfx.zones[i];
      z.life -= dt;
      z.tick += dt;
      if (z.tick >= 0.35) {
        z.tick = 0;
        const hits = this.getEnemiesInRadius(z.x, z.y, z.radius);
        for (const e of hits) {
          if (z.dps > 0) {
            this.applyDamage(e, z.dps * 0.35, 'mag', { id: z.type === 'fire' ? 'strat_fire' : 'zone_poison' });
          }
          if (z.slow > 0) {
            e.slowAmt = Math.max(e.slowAmt, z.slow);
            e.slowTimer = Math.max(e.slowTimer, 0.8);
          }
        }
      }
      if (z.life <= 0) this.vfx.zones.splice(i, 1);
    }

    // Reset dynamic enemy auras
    for (const e of this.enemies) {
      e.auraSpeed = 1;
      e.auraMagRes = 0;
    }
    // Apply enemy support auras & healing
    for (const e of this.enemies) {
      if (e.dead) continue;
      if (e.def.auraSpeed || e.def.auraMagRes) {
        for (const other of this.enemies) {
          if (other !== e && !other.dead && Math.hypot(other.x - e.x, other.y - e.y) <= 130) {
            if (e.def.auraSpeed) other.auraSpeed = Math.max(other.auraSpeed, e.def.auraSpeed);
            if (e.def.auraMagRes) other.auraMagRes = Math.max(other.auraMagRes, e.def.auraMagRes);
          }
        }
      }
      if (e.def.healer) {
        e.healCd -= dt;
        if (e.healCd <= 0) {
          e.healCd = 2.6;
          this.vfx.spawnRing(e.x, e.y, 92, '#4ade80', 0.45, 3);
          for (const other of this.enemies) {
            if (!other.dead && other.hp < other.maxHp && Math.hypot(other.x - e.x, other.y - e.y) <= 105) {
              other.hp = Math.min(other.maxHp, other.hp + other.maxHp * 0.08);
            }
          }
        }
      }
    }

    // Update enemies
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (e.dead) {
        this.enemies.splice(i, 1);
        continue;
      }

      if (e.hitFlash > 0) e.hitFlash -= dt;
      if (e.shredTimer > 0) {
        e.shredTimer -= dt;
        if (e.shredTimer <= 0) e.armorShred = 0;
      }
      if (e.slowTimer > 0) {
        e.slowTimer -= dt;
        if (e.slowTimer <= 0) e.slowAmt = 0;
      }
      if (e.burnTimer > 0) {
        e.burnTimer -= dt;
        e.hp -= e.burnDps * dt;
        if (Math.random() < 0.25) this.vfx.spawnParticles(e.x, e.y - 12, 1, '#fb923c', { speed: 24, upward: 30, size: 3, life: 0.3 });
      }
      if (e.poisonTimer > 0) {
        e.poisonTimer -= dt;
        e.hp -= e.poisonDps * dt;
        if (Math.random() < 0.2) this.vfx.spawnParticles(e.x, e.y - 12, 1, '#4ade80', { speed: 20, upward: 25, size: 3, life: 0.35 });
      }
      if (e.hp <= 0) {
        e.dead = true;
        this.gold += e.def.reward;
        this.score += e.def.reward;
        this.vfx.spawnParticles(e.x, e.y, 8, '#d6d3d1', { speed: 95, life: 0.4 });
        this.enemies.splice(i, 1);
        continue;
      }

      if (e.stunTimer > 0) {
        e.stunTimer -= dt;
        continue;
      }

      const berserkMult = e.def.berserk && e.hp < e.maxHp * 0.5 ? 1.42 : 1;
      const spd = e.baseSpeed * e.auraSpeed * berserkMult * (1 - e.slowAmt);
      const path = this.map.paths[e.pathIdx];
      const nextPt = path[e.seg + 1];
      if (!nextPt) {
        // Reached camp!
        if (e.def.leak > 0) {
          this.lives = Math.max(0, this.lives - e.def.leak);
          this.vfx.addShake(8);
          this.vfx.spawnText(e.x, e.y - 26, `-${e.def.leak} 城防`, '#fca5a5', 18, 1.0);
          audio.playLeak();
        }
        this.enemies.splice(i, 1);
        if (this.lives <= 0) {
          this.running = false;
          this.hooks.onGameOver?.({ wave: this.waveIndex + 1, totalWaves: this.waves.length, score: this.score, map: this.map, difficulty: this.difficulty });
          return;
        }
        continue;
      }

      const tx = nextPt[0] * BASE_W;
      const ty = nextPt[1] * BASE_H;
      const dx = tx - e.x;
      const dy = ty - e.y;
      const dist = Math.hypot(dx, dy);
      if (dx !== 0) e.facing = dx >= 0 ? 1 : -1;
      if (dist <= spd * dt) {
        e.x = tx;
        e.y = ty;
        e.seg++;
      } else {
        e.x += (dx / dist) * spd * dt;
        e.y += (dy / dist) * spd * dt;
      }
      e.progress += spd * dt;
    }

    // Update towers
    for (const t of this.towers) {
      if (t.anim > 0) t.anim = Math.max(0, t.anim - dt * 3.8);
      if (t.ultGlow > 0) t.ultGlow = Math.max(0, t.ultGlow - dt * 1.4);
      t.cd -= dt;
      if (t.cd > 0) continue;

      const stats = this.getEffectiveStats(t);
      const target = this.findBestTarget(t, stats.range);
      if (!target) {
        t.cd = 0.08;
        continue;
      }

      t.cd = 1 / stats.rate;
      t.facing = target.x >= t.x ? 1 : -1;
      t.anim = 1;
      const ang = Math.atan2(target.y - t.y, target.x - t.x);
      t.animDirX = Math.cos(ang);
      t.animDirY = Math.sin(ang);

      // Gain rage on attack
      t.rage = Math.min(t.gen.maxRage, t.rage + (6.5 + (t.level - 1) * 1.2) * this.bonds.rageMult * (this.rallyTimer > 0 ? 1.45 : 1));
      audio.playAttack(t.gen.role, t.gen.vfx);
      this.performAttack(t, target, stats);
    }

    // Update projectiles
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      const tx = p.target && !p.target.dead ? p.target.x : p.tx;
      const ty = p.target && !p.target.dead ? p.target.y : p.ty;
      p.tx = tx;
      p.ty = ty;
      const dx = tx - p.x;
      const dy = ty - p.y;
      const dist = Math.hypot(dx, dy);
      if (dist <= p.speed * dt + 8) {
        if (p.aoe > 0) {
          this.vfx.spawnRing(tx, ty, p.aoe, p.color, 0.34, 4);
          this.vfx.spawnParticles(tx, ty, 10, p.color, { speed: 120, size: 4, life: 0.4 });
          this.damageArea(tx, ty, p.aoe, p.dmg, p.dmgType, p.source);
        } else if (p.target && !p.target.dead) {
          this.applyDamage(p.target, p.dmg, p.dmgType, p.source);
          this.vfx.spawnParticles(tx, ty, 5, p.color, { speed: 80, size: 3, life: 0.3 });
        }
        this.projectiles.splice(i, 1);
      } else {
        p.x += (dx / dist) * p.speed * dt;
        p.y += (dy / dist) * p.speed * dt;
        p.ang = Math.atan2(dy, dx);
      }
    }

    this.vfx.update(dt);

    // Throttled HUD update
    if (!this._hudTick || this.time - this._hudTick > 0.14) {
      this._hudTick = this.time;
      this.emitHud();
    }
  }

  performAttack(tower, target, stats) {
    const g = tower.gen;
    const src = { ...g, _tower: tower };
    const color = g.ultColor || FACTIONS[g.faction].light;

    if (g.role === 'vanguard') {
      const ang = Math.atan2(target.y - tower.y, target.x - tower.x);
      this.vfx.spawnSlash(tower.x, tower.y, ang, Math.min(72, stats.range * 0.62), color, 11 + tower.level * 2, 0.24);
      if (g.aoe > 0) {
        this.damageArea(target.x, target.y, g.aoe, stats.dmg, 'phys', src);
      } else if (g.multi > 1) {
        const hits = this.getEnemiesInRadius(tower.x, tower.y, stats.range).slice(0, g.multi);
        hits.forEach((e) => this.applyDamage(e, stats.dmg * 0.85, 'phys', src));
      } else {
        this.applyDamage(target, stats.dmg, 'phys', src);
      }
    } else if (g.role === 'strategist' && g.vfx === 'lightning') {
      // Instant chain lightning!
      const chain = [target];
      if (g.multi > 1) {
        for (const e of this.enemies) {
          if (chain.length >= g.multi) break;
          if (!e.dead && !chain.includes(e) && Math.hypot(e.x - target.x, e.y - target.y) <= 135) {
            chain.push(e);
          }
        }
      }
      let px = tower.x, py = tower.y - 24;
      chain.forEach((e, idx) => {
        this.vfx.spawnBolt(px, py, e.x, e.y, color, idx === 0 ? 3.5 : 2.5, 0.22);
        this.applyDamage(e, stats.dmg * (idx === 0 ? 1 : 0.72), 'mag', src);
        px = e.x;
        py = e.y;
      });
    } else {
      // Projectiles (archer, fire/shadow/poison strategist, siege cannon/music)
      const count = g.role === 'archer' && g.multi > 1 ? g.multi : 1;
      const targets = [target];
      if (count > 1) {
        for (const e of this.enemies) {
          if (targets.length >= count) break;
          if (!e.dead && e !== target && Math.hypot(e.x - tower.x, e.y - tower.y) <= stats.range) {
            targets.push(e);
          }
        }
      }
      targets.forEach((tg) => {
        this.projectiles.push({
          x: tower.x,
          y: tower.y - 22,
          tx: tg.x,
          ty: tg.y,
          target: tg,
          speed: g.role === 'archer' ? 560 : g.role === 'siege' ? 360 : 440,
          dmg: stats.dmg * (targets.length > 1 ? 0.78 : 1),
          dmgType: g.dmgType,
          aoe: g.aoe,
          color,
          style: g.vfx,
          ang: Math.atan2(tg.y - tower.y, tg.x - tower.x),
          source: src,
        });
      });
    }
  }

  spawnEnemy(typeId, pathIdx, hpScale, spdScale) {
    const def = ENEMIES[typeId] || ENEMIES.infantry;
    const path = this.map.paths[pathIdx] || this.map.paths[0];
    const start = path[0];
    const maxHp = Math.round(def.hp * hpScale);
    this.enemies.push({
      uid: this.enemyUid++,
      def,
      pathIdx,
      seg: 0,
      x: start[0] * BASE_W,
      y: start[1] * BASE_H,
      progress: 0,
      hp: maxHp,
      maxHp,
      baseSpeed: def.speed * spdScale,
      facing: 1,
      hitFlash: 0,
      slowAmt: 0,
      slowTimer: 0,
      burnDps: 0,
      burnTimer: 0,
      poisonDps: 0,
      poisonTimer: 0,
      stunTimer: 0,
      armorShred: 0,
      shredTimer: 0,
      auraSpeed: 1,
      auraMagRes: 0,
      healCd: 1.5,
      dead: false,
      bobSeed: Math.random() * Math.PI * 2,
    });
  }

  // ==================== Rendering ====================
  render() {
    const ctx = this.ctx;
    ctx.save();

    // Screen shake
    if (this.vfx.shake > 0.2) {
      const sx = (Math.random() - 0.5) * this.vfx.shake;
      const sy = (Math.random() - 0.5) * this.vfx.shake;
      ctx.translate(sx, sy);
    }

    // Background map
    const mapImg = this.getImage(this.map?.bgImage);
    if (mapImg && mapImg.complete && mapImg.naturalWidth > 0) {
      ctx.drawImage(mapImg, 0, 0, BASE_W, BASE_H);
    } else {
      ctx.fillStyle = '#2d241c';
      ctx.fillRect(0, 0, BASE_W, BASE_H);
    }

    // Subtle marching route indicator chevrons (helps players read lanes immediately!)
    this.drawPathHints(ctx);

    // Persistent zones (fire / poison / bagua)
    this.vfx.drawZones(ctx, this.time);

    // Empty tower slots
    this.drawSlots(ctx);

    // Selected tower range circle
    if (this.selectedSlotId) {
      const selTower = this.getTowerAtSlot(this.selectedSlotId);
      if (selTower) {
        const stats = this.getEffectiveStats(selTower);
        ctx.save();
        ctx.fillStyle = 'rgba(253, 224, 71, 0.08)';
        ctx.strokeStyle = 'rgba(253, 224, 71, 0.65)';
        ctx.lineWidth = 2;
        ctx.setLineDash([7, 5]);
        ctx.beginPath();
        ctx.arc(selTower.x, selTower.y, stats.range, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }

    // Depth-sorted entities (enemies + towers)
    const drawList = [];
    for (const e of this.enemies) drawList.push({ y: e.y, type: 'enemy', obj: e });
    for (const t of this.towers) drawList.push({ y: t.y, type: 'tower', obj: t });
    drawList.sort((a, b) => a.y - b.y);

    for (const item of drawList) {
      if (item.type === 'enemy') this.drawEnemy(ctx, item.obj);
      else this.drawTower(ctx, item.obj);
    }

    // Projectiles
    this.drawProjectiles(ctx);

    // Foreground VFX
    this.vfx.drawForeground(ctx);

    // Stratagem targeting reticle
    if (this.aimingStratagem) {
      const s = this.stratagems[this.aimingStratagem];
      ctx.save();
      ctx.translate(this.pointerX, this.pointerY);
      ctx.fillStyle = this.aimingStratagem === 'fire' ? 'rgba(249,115,22,0.18)' : 'rgba(253,224,71,0.18)';
      ctx.strokeStyle = this.aimingStratagem === 'fire' ? '#fb923c' : '#fde047';
      ctx.lineWidth = 2.5;
      ctx.setLineDash([8, 5]);
      ctx.beginPath();
      ctx.arc(0, 0, s.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();
  }

  drawPathHints(ctx) {
    ctx.save();
    for (const path of this.map.paths) {
      const start = path[0];
      const next = path[1];
      const sx = start[0] * BASE_W, sy = start[1] * BASE_H;
      const pulse = 0.65 + Math.sin(this.time * 4) * 0.25;
      ctx.globalAlpha = pulse;
      ctx.fillStyle = '#dc2626';
      ctx.strokeStyle = '#fef3c7';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(sx, sy, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Tiny arrow toward next point
      const ang = Math.atan2(next[1] * BASE_H - sy, next[0] * BASE_W - sx);
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(ang);
      ctx.fillStyle = '#fef3c7';
      ctx.beginPath();
      ctx.moveTo(5, 0);
      ctx.lineTo(-4, -4);
      ctx.lineTo(-4, 4);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  drawSlots(ctx) {
    for (const s of this.map.slots) {
      if (this.getTowerAtSlot(s.id)) continue;
      const x = s.x * BASE_W;
      const y = s.y * BASE_H;
      const isHover = this.hoveredSlotId === s.id;
      const isSel = this.selectedSlotId === s.id;

      ctx.save();
      ctx.translate(x, y);
      const pulse = 0.8 + Math.sin(this.time * 3 + x) * 0.15;
      ctx.fillStyle = isSel ? 'rgba(253, 224, 71, 0.36)' : isHover ? 'rgba(253, 224, 71, 0.26)' : 'rgba(28, 25, 23, 0.42)';
      ctx.strokeStyle = isSel || isHover ? '#fde047' : `rgba(245, 222, 179, ${pulse})`;
      ctx.lineWidth = isSel || isHover ? 3 : 2;
      ctx.beginPath();
      ctx.ellipse(0, 4, 28, 17, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // "+" seal icon
      ctx.strokeStyle = isSel || isHover ? '#fef08a' : '#fef3c7';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(-7, 4); ctx.lineTo(7, 4);
      ctx.moveTo(0, -3); ctx.lineTo(0, 11);
      ctx.stroke();
      ctx.restore();
    }
  }

  drawTower(ctx, t) {
    const f = FACTIONS[t.gen.faction];
    const ready = t.rage >= t.gen.maxRage;
    const bob = Math.sin(this.time * 2.8 + t.bobSeed) * 2.2;
    const lunge = Math.sin(t.anim * Math.PI) * 14;
    const drawX = t.x + t.animDirX * lunge;
    const drawY = t.y + t.animDirY * (lunge * 0.45) + bob;
    const scaleX = 1 + Math.sin(t.anim * Math.PI) * 0.12;
    const scaleY = 1 - Math.sin(t.anim * Math.PI) * 0.08;

    ctx.save();
    // Faction pedestal ring
    ctx.save();
    ctx.translate(t.x, t.y + 8);
    ctx.fillStyle = ready ? 'rgba(250, 204, 21, 0.34)' : f.bg;
    ctx.strokeStyle = ready ? '#fde047' : f.ring;
    ctx.lineWidth = ready ? 3.5 : 2.5;
    ctx.beginPath();
    ctx.ellipse(0, 0, 30 + (ready ? Math.sin(this.time * 9) * 3 : 0), 18, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Character sprite (high-res Drive WebP!)
    const img = this.getImage(t.gen.img);
    const sz = 78 + (t.level - 1) * 8;
    ctx.save();
    ctx.translate(drawX, drawY + 12);
    if (ready) {
      ctx.shadowColor = '#facc15';
      ctx.shadowBlur = 16;
    }
    ctx.scale(t.facing * scaleX, scaleY);
    if (img && img.complete && img.naturalWidth > 0) {
      ctx.drawImage(img, -sz / 2, -sz * 0.88, sz, sz);
    } else {
      ctx.fillStyle = f.color;
      ctx.beginPath();
      ctx.arc(0, -28, 22, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Level stars badge
    const starText = '★'.repeat(t.level);
    ctx.font = '700 12px "Microsoft JhengHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fde047';
    ctx.strokeStyle = 'rgba(0,0,0,0.85)';
    ctx.lineWidth = 3;
    ctx.strokeText(starText, t.x, t.y + 22);
    ctx.fillText(starText, t.x, t.y + 22);

    // Rage bar under general
    const bw = 46, bh = 5;
    const bx = t.x - bw / 2, by = t.y + 26;
    ctx.fillStyle = 'rgba(15, 12, 10, 0.78)';
    ctx.fillRect(bx - 1, by - 1, bw + 2, bh + 2);
    const pct = Math.min(1, t.rage / t.gen.maxRage);
    ctx.fillStyle = ready ? '#facc15' : f.light;
    ctx.fillRect(bx, by, bw * pct, bh);

    if (ready) {
      ctx.font = '700 11px "Noto Serif TC", sans-serif';
      ctx.fillStyle = '#fef08a';
      ctx.strokeStyle = 'rgba(120, 20, 10, 0.9)';
      ctx.lineWidth = 3;
      const py = t.y - sz * 0.82 - Math.abs(Math.sin(this.time * 6)) * 5;
      ctx.strokeText('無雙', t.x, py);
      ctx.fillText('無雙', t.x, py);
    }
    ctx.restore();
  }

  drawEnemy(ctx, e) {
    const def = e.def;
    const bob = Math.abs(Math.sin(this.time * (def.isCav ? 11 : 7) + e.bobSeed)) * 3.5;
    const sz = 54 * (def.scale || 1);

    ctx.save();
    // Boss aura ring
    if (def.boss) {
      ctx.save();
      ctx.translate(e.x, e.y + 4);
      ctx.fillStyle = 'rgba(220, 38, 38, 0.28)';
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(0, 0, sz * 0.45, sz * 0.22, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    } else if (def.elite) {
      ctx.save();
      ctx.translate(e.x, e.y + 4);
      ctx.strokeStyle = 'rgba(192, 132, 252, 0.7)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(0, 0, sz * 0.36, sz * 0.16, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Shadow
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.beginPath();
    ctx.ellipse(e.x, e.y + 5, sz * 0.28, sz * 0.11, 0, 0, Math.PI * 2);
    ctx.fill();

    const img = this.getImage(def.img);
    ctx.save();
    ctx.translate(e.x, e.y + 6 - bob);
    // Enemy images face LEFT natively -> flip when moving RIGHT!
    ctx.scale(e.facing === 1 ? -1 : 1, 1);
    if (e.hitFlash > 0) ctx.filter = 'brightness(1.7)';
    else if (e.slowTimer > 0) ctx.filter = 'hue-rotate(15deg) saturate(0.85)';
    if (img && img.complete && img.naturalWidth > 0) {
      ctx.drawImage(img, -sz / 2, -sz * 0.88, sz, sz);
    } else {
      ctx.fillStyle = def.boss ? '#b91c1c' : '#78716c';
      ctx.beginPath();
      ctx.arc(0, -18, 16, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // HP bar
    const bw = def.boss ? 76 : 38;
    const bh = def.boss ? 7 : 4.5;
    const bx = e.x - bw / 2;
    const by = e.y - sz * 0.9;
    ctx.fillStyle = 'rgba(0,0,0,0.75)';
    ctx.fillRect(bx - 1, by - 1, bw + 2, bh + 2);
    const pct = Math.max(0, e.hp / e.maxHp);
    ctx.fillStyle = def.bonus ? '#facc15' : def.boss ? '#ef4444' : pct > 0.5 ? '#22c55e' : pct > 0.25 ? '#f59e0b' : '#ef4444';
    ctx.fillRect(bx, by, bw * pct, bh);
    if (def.boss) {
      ctx.font = '700 12px "Noto Serif TC", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fecaca';
      ctx.strokeStyle = 'rgba(0,0,0,0.9)';
      ctx.lineWidth = 3;
      ctx.strokeText(def.name, e.x, by - 5);
      ctx.fillText(def.name, e.x, by - 5);
    }

    ctx.restore();
  }

  drawProjectiles(ctx) {
    for (const p of this.projectiles) {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.ang);
      if (p.style?.startsWith('arrow')) {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(-14, 0);
        ctx.lineTo(10, 0);
        ctx.stroke();
        ctx.fillStyle = '#fffbeb';
        ctx.beginPath();
        ctx.moveTo(13, 0); ctx.lineTo(6, -3.5); ctx.lineTo(6, 3.5);
        ctx.closePath();
        ctx.fill();
      } else if (p.style === 'cannon') {
        ctx.fillStyle = '#1c1917';
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else {
        ctx.fillStyle = p.color;
        ctx.shadowColor = p.color;
        ctx.shadowBlur = 10;
        ctx.beginPath();
        ctx.arc(0, 0, 5.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  // ==================== Input ====================
  toBaseCoords(evt) {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: ((evt.clientX - rect.left) / rect.width) * BASE_W,
      y: ((evt.clientY - rect.top) / rect.height) * BASE_H,
    };
  }

  findSlotAt(x, y) {
    for (const s of this.map.slots) {
      const sx = s.x * BASE_W, sy = s.y * BASE_H;
      if (Math.hypot(x - sx, y - sy) <= 36) return s;
    }
    return null;
  }

  bindPointerEvents() {
    this.canvas.addEventListener('pointermove', (evt) => {
      if (!this.running || !this.map) return;
      const pt = this.toBaseCoords(evt);
      this.pointerX = pt.x;
      this.pointerY = pt.y;
      const s = this.findSlotAt(pt.x, pt.y);
      this.hoveredSlotId = s ? s.id : null;
      this.canvas.style.cursor = this.aimingStratagem ? 'crosshair' : s ? 'pointer' : 'default';
    });

    this.canvas.addEventListener('pointerdown', (evt) => {
      if (!this.running || !this.map) return;
      audio.unlock();
      const pt = this.toBaseCoords(evt);

      if (this.aimingStratagem) {
        this.castStratagemAt(this.aimingStratagem, pt.x, pt.y);
        return;
      }

      const slot = this.findSlotAt(pt.x, pt.y);
      if (!slot) {
        this.selectedSlotId = null;
        this.hooks.onClearSelection?.();
        return;
      }

      this.selectedSlotId = slot.id;
      const existing = this.getTowerAtSlot(slot.id);
      if (existing) {
        // Quick click on ready ultimate fires immediately if user clicks upper aura!
        if (existing.rage >= existing.gen.maxRage && pt.y < existing.y - 18) {
          this.triggerUltimate(slot.id);
          return;
        }
        this.hooks.onTowerClick?.(existing, slot);
      } else {
        this.hooks.onSlotClick?.(slot);
      }
      audio.playUiClick();
    });
  }

  emitHud() {
    this.hooks.onHudUpdate?.({
      gold: this.gold,
      lives: this.lives,
      wave: Math.max(0, this.waveIndex + 1),
      totalWaves: this.waves.length,
      waveCooldown: Math.max(0, Math.ceil(this.waveCooldown)),
      canCallEarly: this.spawnQueue.length === 0 && this.enemies.length === 0 && this.waveIndex < this.waves.length - 1,
      paused: this.paused,
      speed: this.speed,
      bonds: this.bonds.badges,
      stratagems: this.stratagems,
      aiming: this.aimingStratagem,
      score: this.score,
    });
  }
}
