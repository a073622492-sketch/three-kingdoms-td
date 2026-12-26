// 核心 60fps 戰術塔防遊戲引擎 v2.0（固定邏輯座標 1280×720，自適應縮放渲染）
import { FACTIONS, ROLES, GENERAL_MAP } from './data/generals.js';
import { ENEMIES } from './data/enemies.js';
import { NAMED_BONDS, COMBO_SKILLS, computeActiveBonds } from './data/bonds.js';
import { DECREES, TREASURES, TAIXUE_NODES, CAMPAIGN_REWARD_GENERALS, TRIALS, computeMetaModifiers } from './data/meta.js';
import { buildWavesForDifficulty, generateEndlessWave } from './maps/index.js';
import { VfxSystem } from './vfx.js';
import { audio } from './audio.js';

export const BASE_W = 1280;
export const BASE_H = 720;

export const GRANARY_COST = 90;
export const GRANARY_UPGRADE_COSTS = { 1: 110, 2: 165 };
export const GRANARY_INCOME = { 1: 55, 2: 95, 3: 150 };

export const TARGET_MODES = ['first', 'strong', 'low', 'support'];
export const TARGET_MODE_LABELS = {
  first: '最前',
  strong: '血厚',
  low: '殘血',
  support: '道士優先',
};

const MAX_CHAIN_DEPTH = 2;

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function projectPointToSegment(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-6) return { x: ax, y: ay, t: 0, dist: Math.hypot(px - ax, py - ay) };
  const t = clamp(((px - ax) * dx + (py - ay) * dy) / lenSq, 0, 1);
  const cx = ax + dx * t;
  const cy = ay + dy * t;
  return { x: cx, y: cy, t, dist: Math.hypot(px - cx, py - cy) };
}

function isSupportEnemy(def) {
  return Boolean(
    def.healer ||
    def.auraSpeed ||
    def.auraMagRes ||
    def.id === 'healer' ||
    def.id === 'flag_bearer' ||
    def.id === 'shaman' ||
    def.id === 'yellow_priestess'
  );
}

export class GameEngine {
  constructor(canvas, hooks = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.hooks = hooks; // onHudUpdate, onSlotClick, onTowerClick, onGranaryClick, onClearSelection, onGameOver, onVictory, onOfferDecrees, onComboTriggered, onBossAlert
    this.vfx = new VfxSystem();

    this.imgCache = new Map();
    this.running = false;
    this.paused = false;
    this.speed = 1;
    this.autoUlt = false;
    this.rafId = null;
    this.lastTs = 0;
    this.time = 0;
    this.hitstopTimer = 0;

    this.map = null;
    this.difficulty = null;
    this.options = {};
    this.saveState = null;
    this.metaMods = computeMetaModifiers(null);
    this.trial = null;
    this.trialId = null;

    this.waves = [];
    this.isEndless = false;
    this.waitingForFirstWave = true;
    this.gold = 0;
    this.lives = 20;
    this.score = 0;
    this.waveIndex = -1;
    this.waveCooldown = 0;
    this.waveInProgress = false;
    this.gameEnded = false;

    this.spawnQueue = [];
    this.enemies = [];
    this.towers = [];
    this.granaries = [];
    this.summons = [];
    this.projectiles = [];

    this.selectedSlotId = null;
    this.hoveredSlotId = null;
    this.aimingStratagem = null; // 'fire' | 'bagua' | null
    this.rallyingSlotId = null;
    this.pointerX = BASE_W / 2;
    this.pointerY = BASE_H / 2;
    this.rallyTimer = 0;

    this.activeDecrees = [];
    this.decreeStacks = {};
    this.decreePending = false;
    this.decreeChoices = [];
    this.decreeMod = this.createEmptyDecreeMod();

    this.comboTimers = {};
    this.activeCombos = [];
    this.gimmickState = {};
    this.bossesDefeated = new Set();

    this.stratagems = {
      fire:  { id: 'fire',  name: '火攻計', cd: 0, maxCd: 18, radius: 135 },
      bagua: { id: 'bagua', name: '八卦陣', cd: 0, maxCd: 22, radius: 150 },
      rally: { id: 'rally', name: '鼓舞戰意', cd: 0, maxCd: 24, radius: 0 },
    };

    this.bonds = { badges: [], dmgMult: 1, rateMult: 1, rageMult: 1 };
    this.enemyUid = 1;
    this.summonUid = 1;
    this._hudTick = 0;
    this.bindPointerEvents();
  }

  createEmptyDecreeMod() {
    return {
      dmgMult: 0,
      rateMult: 0,
      rangeMult: 0,
      critChance: 0,
      critMult: 0,
      fireDmgMult: 0,
      magDmgMult: 0,
      physDmgMult: 0,
      aoeBonus: 0,
      armorShredBonus: 0,
      executeBonus: 0,
      vanguardHpMult: 0,
      vanguardBlockBonus: 0,
      vanguardArmorBonus: 0,
      vanguardRageMult: 0,
      respawnMult: 1,
      rageMult: 0,
      interestBonus: 0,
      interestCapBonus: 0,
      granaryMult: 0,
      killGoldBonus: 0,
      waveGoldBonus: 0,
      stratagemCdDelta: 0,
      lightningBounce: 0,
      waveHealPct: 0,
      slowBonus: 0,
      burnMult: 0,
      poisonMult: 0,
      fireChain: 0,
      bossDmgMult: 0,
    };
  }

  getImage(src) {
    if (!src || typeof Image === 'undefined') return null;
    if (this.imgCache.has(src)) return this.imgCache.get(src);
    const img = new Image();
    img.src = src;
    this.imgCache.set(src, img);
    return img;
  }

  nowMs() {
    return typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
  }

  startLevel(map, difficulty, options = {}) {
    this.stop();
    this.map = map;
    this.difficulty = difficulty;
    this.options = options || {};
    this.saveState = this.options.saveState || null;
    this.metaMods = computeMetaModifiers(this.saveState) || computeMetaModifiers(null);
    this.trial =
      this.options.trial ||
      (this.options.trialId && Array.isArray(TRIALS) ? TRIALS.find((t) => t.id === this.options.trialId) : null) ||
      null;
    this.trialId = this.options.trialId || this.trial?.id || null;

    this.isEndless = Boolean(difficulty.isEndless);
    this.waves = buildWavesForDifficulty(map, difficulty, this.trialId);
    if (!Array.isArray(this.waves) || this.waves.length === 0) {
      this.waves = [generateEndlessWave(map, 1)];
    }

    const startGoldBase = Math.round((map.startGold || 320) * (difficulty.goldMult || 1));
    this.gold = startGoldBase + Math.round(this.metaMods.startGoldBonus || 0);
    this.lives = (map.startLives || 20) + Math.round(this.metaMods.livesBonus || 0);
    this.score = 0;

    // Wave 1 MUST wait for manual start!
    this.waveIndex = -1;
    this.waveCooldown = 0;
    this.waitingForFirstWave = true;
    this.waveInProgress = false;
    this.gameEnded = false;

    this.spawnQueue = [];
    this.enemies = [];
    this.towers = [];
    this.granaries = [];
    this.summons = [];
    this.projectiles = [];
    this.selectedSlotId = null;
    this.hoveredSlotId = null;
    this.aimingStratagem = null;
    this.rallyingSlotId = null;
    this.rallyTimer = 0;
    this.hitstopTimer = 0;
    this.paused = false;
    this.speed = 1;
    this.time = 0;
    this._hudTick = 0;

    this.activeDecrees = [];
    this.decreeStacks = {};
    this.decreePending = false;
    this.decreeChoices = [];
    this.decreeMod = this.createEmptyDecreeMod();

    this.comboTimers = {};
    this.activeCombos = [];
    this.bossesDefeated = new Set();
    this.vfx.clear();

    const cdMult = this.metaMods.stratagemCdMult || 1;
    this.stratagems.fire.maxCd = Math.round(18 * cdMult);
    this.stratagems.bagua.maxCd = Math.round(22 * cdMult);
    this.stratagems.rally.maxCd = Math.round(24 * cdMult);
    for (const k of Object.keys(this.stratagems)) this.stratagems[k].cd = 0;

    this.initGimmickState();
    this.recomputeBonds();

    // Preload map + enemies
    this.getImage(map.bgImage);
    Object.values(ENEMIES).forEach((e) => this.getImage(e.img));

    this.running = true;
    this.lastTs = this.nowMs();
    audio.setMapAudio?.(map.audioId || map.id, false);
    this.emitHud();
    if (typeof requestAnimationFrame === 'function') {
      this.rafId = requestAnimationFrame((n) => this.loop(n));
    }
  }

  stop() {
    this.running = false;
    if (this.rafId && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    audio.stopAmbient?.();
  }

  setPaused(p) {
    if (this.decreePending && !p) return; // keep paused while choosing decree
    this.paused = Boolean(p);
    this.emitHud();
  }

  setSpeed(spd) {
    if (spd === 1 || spd === 2 || spd === 3) {
      this.speed = spd;
      this.emitHud();
    }
  }

  toggleSpeed() {
    this.speed = this.speed === 1 ? 2 : this.speed === 2 ? 3 : 1;
    this.emitHud();
  }

  setAutoUlt(enabled) {
    this.autoUlt = Boolean(enabled);
    this.emitHud();
  }

  // ==================== Meta, Decrees & Bonds ====================
  getEquippedTreasure(generalId) {
    const trId = this.saveState?.equippedTreasures?.[generalId];
    if (!trId) return null;
    if (Array.isArray(TREASURES)) {
      return TREASURES.find((t) => t.id === trId) || null;
    }
    return TREASURES?.[trId] || null;
  }

  recomputeDecreeMods() {
    const m = this.createEmptyDecreeMod();
    for (const entry of this.activeDecrees) {
      const eff = entry.def?.effect || entry.def?.mods || {};
      const cnt = entry.count || 1;
      for (const [k, rawVal] of Object.entries(eff)) {
        if (typeof rawVal !== 'number') continue;
        if (k === 'dmgMult' || k === 'dmgBonus' || k === 'allDmg') m.dmgMult += rawVal * cnt;
        else if (k === 'rateMult' || k === 'rateBonus' || k === 'atkSpeed') m.rateMult += rawVal * cnt;
        else if (k === 'rangeMult' || k === 'rangeBonus') m.rangeMult += rawVal * cnt;
        else if (k === 'critBonus' || k === 'critChance' || k === 'crit') m.critChance += rawVal * cnt;
        else if (k === 'critMult' || k === 'critDmg') m.critMult += rawVal * cnt;
        else if (k === 'fireDmg' || k === 'fireDmgMult' || k === 'fireBonus') m.fireDmgMult += rawVal * cnt;
        else if (k === 'magDmg' || k === 'magDmgMult' || k === 'strategistDmg') m.magDmgMult += rawVal * cnt;
        else if (k === 'physDmg' || k === 'physDmgMult') m.physDmgMult += rawVal * cnt;
        else if (k === 'aoeBonus') m.aoeBonus += rawVal * cnt;
        else if (k === 'armorShred' || k === 'armorShredBonus') m.armorShredBonus += rawVal * cnt;
        else if (k === 'executeBonus' || k === 'executeThreshold') m.executeBonus += rawVal * cnt;
        else if (k === 'vanguardHp' || k === 'vanguardHpMult' || k === 'hpMult') m.vanguardHpMult += rawVal * cnt;
        else if (k === 'blockBonus' || k === 'vanguardBlock') m.vanguardBlockBonus += rawVal * cnt;
        else if (k === 'armorBonus' || k === 'vanguardArmor') m.vanguardArmorBonus += rawVal * cnt;
        else if (k === 'vanguardRageMult') m.vanguardRageMult += rawVal * cnt;
        else if (k === 'respawnMult') m.respawnMult *= Math.pow(rawVal, cnt);
        else if (k === 'respawnReduction') m.respawnMult *= Math.pow(Math.max(0.4, 1 - rawVal), cnt);
        else if (k === 'rageMult' || k === 'rageBonus') m.rageMult += rawVal * cnt;
        else if (k === 'interestBonus' || k === 'interest') m.interestBonus += rawVal * cnt;
        else if (k === 'interestCapBonus') m.interestCapBonus += rawVal * cnt;
        else if (k === 'granaryMult' || k === 'granaryBonus') m.granaryMult += rawVal * cnt;
        else if (k === 'killGold' || k === 'killGoldBonus' || k === 'goldPerKill') m.killGoldBonus += rawVal * cnt;
        else if (k === 'waveGold' || k === 'waveGoldBonus') m.waveGoldBonus += rawVal * cnt;
        else if (k === 'stratagemCdMult') m.stratagemCdDelta += (rawVal < 0 ? rawVal : rawVal - 1) * cnt;
        else if (k === 'stratagemCdr' || k === 'cdReduction') m.stratagemCdDelta -= rawVal * cnt;
        else if (k === 'lightningBounce' || k === 'chainBonus') m.lightningBounce += rawVal * cnt;
        else if (k === 'waveHealPct' || k === 'healOnWave') m.waveHealPct += rawVal * cnt;
        else if (k === 'slowBonus' || k === 'slow') m.slowBonus += rawVal * cnt;
        else if (k === 'burnMult' || k === 'burnBonus') m.burnMult += rawVal * cnt;
        else if (k === 'poisonMult' || k === 'poisonBonus') m.poisonMult += rawVal * cnt;
        else if (k === 'fireChain') m.fireChain += rawVal * cnt;
        else if (k === 'bossDmg' || k === 'bossDmgMult') m.bossDmgMult += rawVal * cnt;
      }
    }
    this.decreeMod = m;

    // Update stratagem maxCd cleanly
    const baseCdMult = (this.metaMods.stratagemCdMult || 1) * clamp(1 + m.stratagemCdDelta, 0.4, 1.2);
    this.stratagems.fire.maxCd = Math.max(8, Math.round(18 * baseCdMult));
    this.stratagems.bagua.maxCd = Math.max(10, Math.round(22 * baseCdMult));
    this.stratagems.rally.maxCd = Math.max(11, Math.round(24 * baseCdMult));

    // Refresh vanguard maxHp / blockCap
    for (const t of this.towers) {
      if (t.gen.role === 'vanguard') {
        const st = this.getEffectiveStats(t);
        const delta = st.maxHp - t.maxHp;
        t.maxHp = st.maxHp;
        if (delta > 0 && t.respawnTimer <= 0) t.hp += delta;
        t.hp = Math.min(t.maxHp, t.hp);
        t.blockCap = st.blockCap;
        t.armor = st.armor;
      }
    }
  }

  offerDecrees() {
    if (!Array.isArray(DECREES) || DECREES.length === 0) return [];
    let pool = DECREES.filter((d) => {
      const maxS = d.maxStacks || 1;
      return (this.decreeStacks[d.id] || 0) < maxS;
    });
    if (pool.length < 3) pool = [...DECREES]; // allow repeats in deep endless runs
    const shuffled = [...pool].sort(() => Math.random() - 0.5);
    const choices = shuffled.slice(0, 3);
    if (choices.length === 0) return [];
    this.decreeChoices = choices;
    this.decreePending = true;
    this.paused = true;
    this.hooks.onOfferDecrees?.(choices);
    this.emitHud();
    return choices;
  }

  applyDecree(decreeId) {
    const def =
      this.decreeChoices.find((d) => d.id === decreeId) ||
      (Array.isArray(DECREES) ? DECREES.find((d) => d.id === decreeId) : null);
    if (!def) return false;

    this.decreeStacks[def.id] = (this.decreeStacks[def.id] || 0) + 1;
    const existing = this.activeDecrees.find((e) => e.id === def.id);
    if (existing) existing.count = this.decreeStacks[def.id];
    else this.activeDecrees.push({ id: def.id, count: 1, def });

    // Immediate effects
    const eff = def.effect || def.mods || {};
    if (eff.goldBonus || eff.instantGold) {
      const g = eff.goldBonus || eff.instantGold;
      this.gold += g;
      this.vfx.spawnText(BASE_W / 2, 118, `+${g} 軍餉`, '#fde047', 20, 1.1);
    }
    if (eff.livesHeal || eff.livesBonus || eff.healLives) {
      const lv = eff.livesHeal || eff.livesBonus || eff.healLives;
      this.lives += lv;
      this.vfx.spawnText(BASE_W / 2, 145, `+${lv} 城防`, '#86efac', 20, 1.1);
    }
    if (eff.rageInstant || eff.rageBonusInstant) {
      const r = eff.rageInstant || eff.rageBonusInstant;
      for (const t of this.towers) t.rage = Math.min(t.gen.maxRage, t.rage + r);
    }
    if (eff.resetStratagems) {
      for (const s of Object.values(this.stratagems)) s.cd = 0;
    }

    this.recomputeDecreeMods();
    this.decreePending = false;
    this.decreeChoices = [];
    this.paused = false;

    audio.playDecreePick?.();
    this.vfx.spawnCalligraphy(BASE_W / 2, 185, `詔令・${def.name}`, '#fef08a', '#7c2d12', 32, 1.25);
    this.vfx.spawnScreenFlash('#fde047', 0.2, 0.42);
    this.emitHud();
    return true;
  }

  recomputeBonds() {
    const active = this.towers.map((t) => t.gen);
    this.bonds = computeActiveBonds(active);
    const deployedIds = new Set(active.map((g) => g.id));

    const nextCombos = [];
    if (Array.isArray(COMBO_SKILLS)) {
      for (const c of COMBO_SKILLS) {
        const req = c.min || c.members.length;
        const matched = c.members.filter((id) => deployedIds.has(id));
        if (matched.length >= req) {
          if (this.comboTimers[c.id] === undefined) {
            this.comboTimers[c.id] = Math.min(8, c.cooldown * 0.35);
          }
          nextCombos.push({
            id: c.id,
            name: c.name,
            members: c.members,
            matchedMembers: matched,
            cooldown: c.cooldown || 26,
            cd: this.comboTimers[c.id],
            color: c.color || '#fde047',
            vfxType: c.vfxType || 'shockwave',
            power: c.power || 4.0,
            desc: c.desc || '',
          });
        } else {
          delete this.comboTimers[c.id];
        }
      }
    }
    this.activeCombos = nextCombos;
  }

  updateCombos(dt) {
    if (this.activeCombos.length === 0) return;
    const combatActive = this.enemies.length > 0;
    for (const c of this.activeCombos) {
      if (combatActive || c.cd > 0.1) {
        this.comboTimers[c.id] = Math.max(0, (this.comboTimers[c.id] ?? c.cooldown) - dt);
        c.cd = this.comboTimers[c.id];
      }
      if (c.cd <= 0 && this.enemies.length > 0) {
        this.comboTimers[c.id] = c.cooldown;
        c.cd = c.cooldown;
        this.triggerComboSkill(c);
      }
    }
  }

  triggerComboSkill(combo) {
    const memberTowers = this.towers.filter((t) => combo.members.includes(t.gen.id));
    if (memberTowers.length === 0) return;

    const avgDmg =
      memberTowers.reduce((sum, t) => sum + this.getEffectiveStats(t).dmg, 0) / memberTowers.length;
    const burstDmg = avgDmg * (combo.power || 4.2);

    // Pick densest target cluster or fallback center
    let cx = BASE_W / 2;
    let cy = BASE_H / 2;
    let bestScore = -1;
    for (const e of this.enemies) {
      if (e.dead) continue;
      const cnt = this.getEnemiesInRadius(e.x, e.y, 175).length;
      if (cnt > bestScore) {
        bestScore = cnt;
        cx = e.x;
        cy = e.y;
      }
    }

    audio.playComboSkill?.();
    this.hitstopTimer = Math.max(this.hitstopTimer, 0.045);
    this.vfx.addShake(13);
    this.vfx.spawnComboBannerFlash(combo.color || '#fde047', 0.6);
    this.vfx.spawnCalligraphy(BASE_W / 2, 195, `連攜・${combo.name}！`, combo.color || '#fef08a', '#450a0a', 36, 1.4);

    // Energy beams from each participating hero to the combo epicenter
    for (const t of memberTowers) {
      t.anim = 1;
      t.ultGlow = 1;
      this.vfx.spawnRing(t.x, t.y, 92, combo.color, 0.55, 6);
      this.vfx.spawnBeam(t.x, t.y - 20, cx, cy, combo.color, 10, 0.48);
    }

    const vtype = combo.vfxType || 'shockwave';
    if (vtype === 'chibi_inferno' || vtype === 'wu_crimson_wave' || vtype.includes('fire')) {
      this.vfx.spawnFirestorm(cx, cy, 250);
      this.vfx.spawnZone('fire', cx, cy, 210, 4.8, '#fb923c', avgDmg * 1.2, 0.15);
      if (vtype === 'chibi_inferno') {
        const targets = [...this.enemies].filter((e) => !e.dead).slice(0, 8);
        targets.forEach((e) => this.vfx.spawnBolt(e.x, e.y - 260, e.x, e.y, '#fde047', 4.5, 0.34));
      }
      this.damageArea(cx, cy, 270, burstDmg, 'mag', { id: 'combo_fire', vfx: 'fire', burn: 38, ultColor: '#fb923c' }, { burn: 38, slow: 0.35 });
    } else if (vtype === 'wei_frost_strike') {
      this.vfx.spawnZone('frost', cx, cy, 230, 4.6, '#7dd3fc', avgDmg * 0.7, 0.55);
      this.vfx.spawnShockwave(cx, cy, 280, '#60a5fa', 0.72, 11, true);
      const targets = [...this.enemies].filter((e) => !e.dead).slice(0, 12);
      targets.forEach((e) => {
        this.vfx.spawnBolt(e.x + (Math.random() - 0.5) * 40, e.y - 270, e.x, e.y, '#93c5fd', 5, 0.35);
        if (!e.def.boss && (e.slowTimer > 0 || Math.random() < 0.6)) {
          e.freezeTimer = Math.max(e.freezeTimer, 2.0);
        }
        this.applyDamage(e, burstDmg * 0.95, 'mag', { id: 'combo_frost', armorShred: 0.35, ultColor: '#60a5fa' }, { slow: 0.55, armorShred: 0.35 });
      });
    } else if (vtype === 'peerless_storm') {
      this.vfx.spawnShockwave(cx, cy, 285, '#f472b6', 0.75, 12, true);
      this.vfx.spawnParticles(cx, cy, 34, '#f472b6', { speed: 220, upward: 60, size: 6.5, life: 0.7 });
      const hits = this.getEnemiesInRadius(cx, cy, 275);
      hits.forEach((e) => {
        if (!e.def.boss && Math.random() < 0.45) {
          e.charmTimer = Math.max(e.charmTimer, 3.0);
          this.releaseAllBlockedEnemy(e);
        }
        this.applyDamage(e, burstDmg, 'mag', { id: 'combo_storm', ultColor: '#f472b6' }, { stun: 0.85 });
      });
    } else if (vtype === 'five_tigers_slash' || vtype.includes('beam') || vtype.includes('slash')) {
      for (let i = 0; i < 5; i++) {
        const yOff = (i - 2) * 34;
        this.vfx.spawnBeam(60, clamp(cy + yOff, 60, BASE_H - 60), BASE_W - 60, clamp(cy - yOff * 0.5, 60, BASE_H - 60), i % 2 === 0 ? '#fbbf24' : '#34d399', 16, 0.48);
      }
      this.vfx.spawnSlash(cx, cy, 0, 195, combo.color, 26, 0.46);
      this.vfx.spawnSlash(cx, cy, Math.PI, 195, '#ffffff', 16, 0.38);
      this.vfx.spawnShockwave(cx, cy, 260, combo.color, 0.65, 10, true);
      const hits = this.getEnemiesInRadius(cx, cy, 310);
      hits.forEach((e) => {
        this.knockbackEnemy(e, 48);
        this.applyDamage(e, burstDmg * 1.05, 'phys', { id: 'combo_slash', armorShred: 0.45, ultColor: combo.color }, { armorShred: 0.45, stun: 0.55 });
      });
    } else if (vtype === 'peach_rally' || vtype.includes('rally') || vtype.includes('oath') || vtype.includes('heal')) {
      this.rallyTimer = Math.max(this.rallyTimer, 5.5);
      for (const t of this.towers) {
        t.rage = Math.min(t.gen.maxRage, t.rage + 26);
        if (t.gen.role === 'vanguard' && t.respawnTimer <= 0) {
          t.hp = Math.min(t.maxHp, t.hp + Math.round(t.maxHp * 0.4));
          t.shield = Math.max(t.shield || 0, Math.round(t.maxHp * 0.3));
        }
        this.vfx.spawnBeam(memberTowers[0].homeX, memberTowers[0].homeY - 20, t.x, t.y - 14, '#34d399', 5, 0.36);
      }
      this.vfx.spawnShockwave(cx, cy, 275, combo.color, 0.72, 11, true);
      this.damageArea(cx, cy, 260, burstDmg * 0.88, 'mag', { id: 'combo_rally', ultColor: combo.color }, { stun: 0.55 });
    } else {
      this.vfx.spawnShockwave(cx, cy, 265, combo.color, 0.72, 12, true);
      this.damageArea(cx, cy, 260, burstDmg, 'mag', { id: 'combo_burst', armorShred: 0.3, ultColor: combo.color }, { slow: 0.45, stun: 0.45 });
    }

    this.hooks.onComboTriggered?.(combo);
  }

  // ==================== Economy & Waves ====================
  getInterestPreview() {
    const rate = 0.10 + (this.metaMods.interestBonus || 0) + (this.decreeMod.interestBonus || 0);
    const cap = Math.round(120 + (this.decreeMod.interestCapBonus || 0));
    return Math.min(cap, Math.floor(this.gold * rate));
  }

  getGranaryIncome() {
    const mult = 1 + (this.decreeMod.granaryMult || 0);
    let total = 0;
    for (const g of this.granaries) {
      total += Math.round((GRANARY_INCOME[g.level] || 55) * mult);
    }
    return total;
  }

  canCallEarlyWave() {
    if (!this.running || this.gameEnded) return false;
    if (this.waitingForFirstWave) return true;
    return (
      !this.waveInProgress &&
      this.spawnQueue.length === 0 &&
      this.enemies.length === 0 &&
      (this.isEndless || this.waveIndex < this.waves.length - 1)
    );
  }

  startNextWaveEarly() {
    if (!this.canCallEarlyWave()) return;
    if (this.waitingForFirstWave) {
      this.waitingForFirstWave = false;
      this.vfx.spawnCalligraphy(BASE_W / 2, 155, '戰鼓擂響！', '#fef08a', '#7f1d1d', 34, 1.1);
      this.launchNextWave();
      return;
    }

    const bonus = Math.round(Math.max(15, this.waveCooldown * 6));
    this.gold += bonus;
    for (const t of this.towers) {
      t.rage = Math.min(t.gen.maxRage, t.rage + 20);
    }
    for (const s of Object.values(this.stratagems)) {
      s.cd = Math.max(0, s.cd - 3);
    }
    this.vfx.spawnText(BASE_W * 0.5, 92, `提前迎戰 +${bonus} 軍餉・全軍+20怒氣・計策-3秒`, '#fde047', 19, 1.35);
    audio.playCoin();
    this.launchNextWave();
  }

  launchNextWave() {
    this.waitingForFirstWave = false;
    this.waveIndex++;

    if (this.isEndless && this.waveIndex >= this.waves.length) {
      this.waves.push(generateEndlessWave(this.map, this.waveIndex + 1));
    }
    if (this.waveIndex >= this.waves.length) return;

    const wave = this.waves[this.waveIndex];
    this.waveCooldown = 0;
    this.waveInProgress = true;

    const waveAtkScale = wave.atkScale || Math.max(1, Math.pow(wave.hpScale || 1, 0.8));
    let tOffset = 0;
    for (const grp of wave.groups) {
      const start = grp.delay || 0;
      for (let i = 0; i < grp.count; i++) {
        this.spawnQueue.push({
          type: grp.type,
          pathIdx: Math.min(grp.path || 0, this.map.paths.length - 1),
          time: start + i * (grp.interval || 1.0) + tOffset,
          hpScale: wave.hpScale || 1,
          spdScale: wave.spdScale || 1,
          atkScale: waveAtkScale,
        });
      }
      tOffset += 0.18;
    }

    const mapAudioId = this.map.audioId || this.map.id;
    audio.playWaveStart(wave.isBoss, mapAudioId);
    if (wave.isBoss) {
      audio.setMapAudio?.(mapAudioId, true);
      this.vfx.addShake(11);
      this.vfx.spawnCalligraphy(BASE_W / 2, 168, `第 ${wave.wave} 波・首領壓境！`, '#fca5a5', '#450a0a', 34, 1.6);
      this.hooks.onBossAlert?.({ wave: wave.wave, title: wave.title || '首領來襲' });
    } else {
      this.vfx.spawnText(BASE_W / 2, 145, `第 ${wave.wave} 波・${wave.title || '敵軍來襲！'}`, '#fef3c7', 22, 1.2);
    }

    // Pre-generate next endless wave for preview
    if (this.isEndless && this.waveIndex + 1 >= this.waves.length) {
      this.waves.push(generateEndlessWave(this.map, this.waveIndex + 2));
    }

    this.emitHud();
  }

  handleWaveClear() {
    this.waveInProgress = false;
    const clearedWave = this.waves[this.waveIndex];
    if (!clearedWave) return;

    const reward = (clearedWave.rewardGold || 40) + Math.round(this.decreeMod.waveGoldBonus || 0);
    const interest = this.getInterestPreview();
    const granary = this.getGranaryIncome();
    this.gold += reward + interest + granary;

    const parts = [`+${reward} 賞金`];
    if (interest > 0) parts.push(`+${interest} 利息`);
    if (granary > 0) parts.push(`+${granary} 屯田`);
    this.vfx.spawnText(BASE_W / 2, 128, `第 ${clearedWave.wave} 波肅清！ ${parts.join('・')}`, '#fde047', 19, 1.55);
    audio.playCoin();

    // Gently heal vanguards between waves
    const healPct = 0.28 + (this.decreeMod.waveHealPct || 0);
    for (const t of this.towers) {
      if (t.gen.role === 'vanguard') {
        if (t.respawnTimer > 0) {
          t.respawnTimer = Math.max(0, t.respawnTimer - 4);
        } else {
          t.hp = Math.min(t.maxHp, t.hp + Math.round(t.maxHp * healPct));
        }
      }
    }

    if (clearedWave.isBoss) {
      audio.setMapAudio?.(this.map.audioId || this.map.id, false);
    }

    // Endless queue ahead
    if (this.isEndless && this.waveIndex + 1 >= this.waves.length) {
      this.waves.push(generateEndlessWave(this.map, this.waveIndex + 2));
    }

    // Check campaign victory
    if (!this.isEndless && this.waveIndex >= this.waves.length - 1) {
      this.triggerVictory();
      return;
    }

    // Offer roguelike decrees after marked waves
    if (clearedWave.decreeAfter) {
      this.offerDecrees();
    }
    this.waveCooldown = 11.5;
    this.emitHud();
  }

  computeResult(isVictory) {
    const waveNum = Math.max(0, this.waveIndex + 1);
    const totalWaves = this.waves.length;
    const stars = isVictory ? (this.lives >= 16 ? 3 : this.lives >= 8 ? 2 : 1) : 0;

    const diffMult =
      this.difficulty?.id === 'hell' ? 1.85 :
      this.difficulty?.id === 'hard' ? 1.45 :
      this.difficulty?.id === 'endless' ? 1.5 :
      this.difficulty?.id === 'easy' ? 0.85 : 1.0;

    const trialBonus = isVictory && this.trial?.meritBonus ? this.trial.meritBonus : 0;
    const rawMerit = (waveNum * 14 + stars * 48 + Math.round(this.score * 0.04)) * diffMult + trialBonus;
    const meritEarned = Math.max(10, Math.round(rawMerit * (this.metaMods.meritMult || 1)));

    // Newly captured generals (campaign victory reward pool from meta.js)
    const capturedGenerals = [];
    if (isVictory && !this.isEndless) {
      const unlocked = new Set(this.saveState?.unlockedGenerals || []);
      const rewardIds = CAMPAIGN_REWARD_GENERALS?.[this.map.id];
      if (Array.isArray(rewardIds) && rewardIds.length > 0) {
        for (const gid of rewardIds) {
          if (!unlocked.has(gid) && GENERAL_MAP[gid]) capturedGenerals.push(GENERAL_MAP[gid]);
        }
      } else {
        for (const g of Object.values(GENERAL_MAP)) {
          if (g.unlockMap === this.map.id && !unlocked.has(g.id)) {
            capturedGenerals.push(g);
          }
        }
      }
    }

    // Dropped legendary treasure
    let droppedTreasure = null;
    if (Array.isArray(TREASURES) && TREASURES.length > 0 && (isVictory || this.bossesDefeated.size > 0)) {
      const owned = new Set(this.saveState?.ownedTreasures || []);
      if (this.trial?.rewardTreasureId && !owned.has(this.trial.rewardTreasureId) && isVictory) {
        droppedTreasure = TREASURES.find((t) => t.id === this.trial.rewardTreasureId) || null;
      }
      if (!droppedTreasure) {
        const candidates = TREASURES.filter((t) => {
          if (owned.has(t.id)) return false;
          if (!Array.isArray(t.dropBosses) || t.dropBosses.length === 0) return false;
          return t.dropBosses.some((b) => this.bossesDefeated.has(b));
        });
        if (candidates.length > 0) {
          droppedTreasure = candidates[Math.floor(Math.random() * candidates.length)];
        } else if (isVictory) {
          const fallback = TREASURES.filter((t) => !owned.has(t.id));
          if (fallback.length > 0) {
            droppedTreasure = fallback[Math.floor(Math.random() * fallback.length)];
          }
        }
      }
    }

    return {
      stars,
      lives: this.lives,
      wave: waveNum,
      totalWaves,
      isEndless: this.isEndless,
      score: this.score,
      meritEarned,
      capturedGenerals,
      droppedTreasure,
      map: this.map,
      difficulty: this.difficulty,
      trialId: this.trialId,
    };
  }

  triggerVictory() {
    if (this.gameEnded) return;
    this.gameEnded = true;
    this.running = false;
    audio.stopAmbient?.();
    this.hooks.onVictory?.(this.computeResult(true));
  }

  triggerDefeat() {
    if (this.gameEnded) return;
    this.gameEnded = true;
    this.running = false;
    audio.stopAmbient?.();
    this.hooks.onGameOver?.(this.computeResult(false));
  }

  // ==================== Granaries (軍糧屯田所) ====================
  getGranaryAtSlot(slotId) {
    return this.granaries.find((g) => g.slotId === slotId) || null;
  }

  buildGranary(slotId) {
    const slot = this.map?.slots.find((s) => s.id === slotId);
    if (!slot || this.getTowerAtSlot(slotId) || this.getGranaryAtSlot(slotId)) return false;
    if (this.gold < GRANARY_COST) {
      this.vfx.spawnText(slot.x * BASE_W, slot.y * BASE_H - 36, '軍餉不足', '#fca5a5', 16, 0.9);
      return false;
    }
    this.gold -= GRANARY_COST;
    const gr = {
      slotId,
      x: slot.x * BASE_W,
      y: slot.y * BASE_H,
      level: 1,
      invested: GRANARY_COST,
      bobSeed: Math.random() * Math.PI * 2,
    };
    this.granaries.push(gr);
    this.vfx.spawnRing(gr.x, gr.y, 68, '#fbbf24', 0.45, 5);
    this.vfx.spawnParticles(gr.x, gr.y, 16, '#fde047', { speed: 120, size: 4, life: 0.5 });
    this.vfx.spawnText(gr.x, gr.y - 44, '軍糧屯田所落成！', '#fef08a', 16, 1.0);
    audio.playBuild();
    this.emitHud();
    return true;
  }

  getGranaryUpgradeCost(gr) {
    if (!gr || gr.level >= 3) return null;
    return GRANARY_UPGRADE_COSTS[gr.level] || null;
  }

  upgradeGranary(slotId) {
    const gr = this.getGranaryAtSlot(slotId);
    if (!gr || gr.level >= 3) return false;
    const cost = this.getGranaryUpgradeCost(gr);
    if (this.gold < cost) {
      this.vfx.spawnText(gr.x, gr.y - 42, '軍餉不足', '#fca5a5', 16, 0.9);
      return false;
    }
    this.gold -= cost;
    gr.invested += cost;
    gr.level++;
    this.vfx.spawnRing(gr.x, gr.y, 76, '#facc15', 0.48, 6);
    this.vfx.spawnParticles(gr.x, gr.y, 18, '#fde047', { speed: 130, size: 5, life: 0.5 });
    this.vfx.spawnText(gr.x, gr.y - 48, `屯田所 Lv.${gr.level} (+${GRANARY_INCOME[gr.level]}/波)`, '#fef08a', 16, 1.1);
    audio.playUpgrade();
    this.emitHud();
    return true;
  }

  sellGranary(slotId) {
    const idx = this.granaries.findIndex((g) => g.slotId === slotId);
    if (idx === -1) return false;
    const gr = this.granaries[idx];
    const refund = Math.round(gr.invested * 0.75);
    this.gold += refund;
    this.granaries.splice(idx, 1);
    this.vfx.spawnText(gr.x, gr.y - 26, `+${refund} 軍餉`, '#fde047', 16, 0.85);
    this.vfx.spawnParticles(gr.x, gr.y, 12, '#d6d3d1', { speed: 95, life: 0.4 });
    audio.playCoin();
    this.emitHud();
    return true;
  }

  // ==================== Towers ====================
  isGeneralDeployed(generalId) {
    return this.towers.some((t) => t.gen.id === generalId);
  }

  getTowerAtSlot(slotId) {
    return this.towers.find((t) => t.slotId === slotId) || null;
  }

  computeNearestRoadPoint(px, py, maxDist = Infinity) {
    let best = null;
    for (const path of this.map?.paths || []) {
      for (let i = 0; i < path.length - 1; i++) {
        const ax = path[i][0] * BASE_W;
        const ay = path[i][1] * BASE_H;
        const bx = path[i + 1][0] * BASE_W;
        const by = path[i + 1][1] * BASE_H;
        const proj = projectPointToSegment(px, py, ax, ay, bx, by);
        if (!best || proj.dist < best.dist) {
          best = proj;
        }
      }
    }
    if (!best) return { x: px, y: py };
    if (best.dist > maxDist) {
      const ang = Math.atan2(best.y - py, best.x - px);
      return { x: px + Math.cos(ang) * maxDist, y: py + Math.sin(ang) * maxDist };
    }
    return { x: best.x, y: best.y };
  }

  buildTower(slotId, generalId) {
    const slot = this.map?.slots.find((s) => s.id === slotId);
    const gen = GENERAL_MAP[generalId];
    if (!slot || !gen || this.getTowerAtSlot(slotId) || this.getGranaryAtSlot(slotId)) return false;

    if (this.isGeneralDeployed(generalId)) {
      this.vfx.spawnText(slot.x * BASE_W, slot.y * BASE_H - 36, `${gen.name} 已在陣中`, '#fca5a5', 16, 0.95);
      return false;
    }

    if (this.trial?.allowedFactions?.length && !this.trial.allowedFactions.includes(gen.faction)) {
      this.vfx.spawnText(slot.x * BASE_W, slot.y * BASE_H - 36, '史實試煉禁止此陣營', '#fca5a5', 16, 1.0);
      return false;
    }

    if (this.gold < gen.cost) {
      this.vfx.spawnText(slot.x * BASE_W, slot.y * BASE_H - 36, '軍餉不足', '#fca5a5', 16, 0.9);
      return false;
    }

    this.gold -= gen.cost;
    this.getImage(gen.img);

    const homeX = slot.x * BASE_W;
    const homeY = slot.y * BASE_H;
    const isVanguard = gen.role === 'vanguard';
    const rallyPt = isVanguard ? this.computeNearestRoadPoint(homeX, homeY, gen.range * 0.98) : { x: homeX, y: homeY };

    const tower = {
      slotId,
      slotType: slot.type || 'ground',
      homeX,
      homeY,
      x: rallyPt.x,
      y: rallyPt.y,
      rallyX: rallyPt.x,
      rallyY: rallyPt.y,
      gen,
      level: 1,
      branchId: null,
      branch: null,
      invested: gen.cost,
      cd: 0.12,
      rage: 20,
      facing: -1,
      anim: 0,
      animDirX: -1,
      animDirY: 0,
      ultGlow: 0,
      kills: 0,
      killStacks: 0,
      bobSeed: Math.random() * Math.PI * 2,
      targetMode: 'first',
      // Vanguard vitality
      hp: gen.hp || 760,
      maxHp: gen.hp || 760,
      shield: 0,
      blockCap: gen.blockCap || 2,
      armor: gen.armor || 0.2,
      respawnTimer: 0,
      respawnTotal: (gen.respawnSec || 8) * (this.metaMods.vanguardRespawnMult || 1),
      stunTimer: 0,
      shredTimer: 0,
      armorShred: 0,
      lastHitTime: -10,
      blocking: [],
      // Traits & boss seals
      summonTimer: gen.trait?.type === 'summon' ? Math.min(4.0, (gen.trait.interval || 9) * 0.5) : 0,
      healAllyTimer: gen.trait?.type === 'healer_ally' ? 1.5 : 0,
      sealedClicks: 0,
      sealedTimer: 0,
      sealType: null, // 'rock' | 'fog'
    };

    const st = this.getEffectiveStats(tower);
    if (isVanguard) {
      tower.maxHp = st.maxHp;
      tower.hp = st.maxHp;
      tower.blockCap = st.blockCap;
      tower.armor = st.armor;
    }

    this.towers.push(tower);
    this.recomputeBonds();
    this.vfx.spawnRing(tower.x, tower.y, 68, FACTIONS[gen.faction].light, 0.45, 5);
    this.vfx.spawnParticles(tower.x, tower.y, 16, FACTIONS[gen.faction].light, { speed: 120, size: 4, life: 0.5 });
    audio.playBuild();
    this.emitHud();
    return true;
  }

  getUpgradeCost(tower) {
    if (!tower || tower.level >= 3) return null;
    return Math.round(tower.gen.cost * (tower.level === 1 ? 0.85 : 1.35));
  }

  upgradeTower(slotId, branchId = null) {
    const tower = this.getTowerAtSlot(slotId);
    if (!tower || tower.level >= 3) return false;

    // Lv2 -> Lv3 strictly requires branch 'A' or 'B'!
    let chosenBranch = null;
    if (tower.level === 2) {
      if (branchId !== 'A' && branchId !== 'B') return false;
      chosenBranch = tower.gen.branches?.find((b) => b.id === branchId) || { id: branchId, name: `覺醒${branchId}`, mods: {} };
    }

    const cost = this.getUpgradeCost(tower);
    if (this.gold < cost) {
      this.vfx.spawnText(tower.x, tower.y - 42, '軍餉不足', '#fca5a5', 16, 0.9);
      return false;
    }
    this.gold -= cost;
    tower.invested += cost;
    tower.level++;

    if (tower.level === 3 && chosenBranch) {
      tower.branchId = chosenBranch.id;
      tower.branch = chosenBranch;
      this.vfx.spawnShockwave(tower.x, tower.y, 118, '#fde047', 0.62, 8, true);
      this.vfx.spawnCalligraphy(tower.x, tower.y - 58, `覺醒・${chosenBranch.name}`, '#fef08a', '#7c2d12', 24, 1.2);
    } else {
      this.vfx.spawnRing(tower.x, tower.y, 82, '#fde047', 0.5, 6);
      this.vfx.spawnText(tower.x, tower.y - 54, `${tower.gen.name} Lv.${tower.level}`, '#fef08a', 17, 1.0);
    }

    if (tower.gen.role === 'vanguard') {
      const st = this.getEffectiveStats(tower);
      const gain = Math.max(0, st.maxHp - tower.maxHp);
      tower.maxHp = st.maxHp;
      if (tower.respawnTimer <= 0) tower.hp = Math.min(tower.maxHp, tower.hp + gain + Math.round(st.maxHp * 0.25));
      tower.blockCap = st.blockCap;
      tower.armor = st.armor;
    }

    this.vfx.spawnParticles(tower.x, tower.y, 24, '#fde047', { speed: 155, size: 5, life: 0.55 });
    audio.playUpgrade();
    this.emitHud();
    return true;
  }

  sellTower(slotId) {
    const idx = this.towers.findIndex((t) => t.slotId === slotId);
    if (idx === -1) return false;
    const tower = this.towers[idx];
    this.releaseAllBlocked(tower);
    const refund = Math.round(tower.invested * 0.75);
    this.gold += refund;
    if (this.rallyingSlotId === slotId) this.rallyingSlotId = null;
    this.towers.splice(idx, 1);
    this.recomputeBonds();
    this.vfx.spawnText(tower.homeX, tower.homeY - 26, `+${refund} 軍餉`, '#fde047', 16, 0.85);
    this.vfx.spawnParticles(tower.homeX, tower.homeY, 12, '#d6d3d1', { speed: 95, life: 0.4 });
    audio.playCoin();
    this.emitHud();
    return true;
  }

  releaseAllBlocked(blocker) {
    if (!blocker?.blocking) return;
    for (const e of blocker.blocking) {
      if (e.blockedBy === blocker) e.blockedBy = null;
    }
    blocker.blocking = [];
  }

  cycleTargetMode(slotId) {
    const tower = this.getTowerAtSlot(slotId);
    if (!tower) return null;
    const idx = TARGET_MODES.indexOf(tower.targetMode || 'first');
    tower.targetMode = TARGET_MODES[(idx + 1) % TARGET_MODES.length];
    this.vfx.spawnText(tower.homeX, tower.homeY - 56, `集火：${TARGET_MODE_LABELS[tower.targetMode]}`, '#fef08a', 14, 0.8);
    audio.playUiClick();
    this.emitHud();
    return tower.targetMode;
  }

  startRallyPlacement(slotId) {
    const tower = this.getTowerAtSlot(slotId);
    if (!tower || tower.gen.role !== 'vanguard') return false;
    this.aimingStratagem = null;
    this.rallyingSlotId = slotId;
    audio.playUiClick();
    this.emitHud();
    return true;
  }

  cancelRallyPlacement() {
    if (!this.rallyingSlotId) return;
    this.rallyingSlotId = null;
    this.emitHud();
  }

  setRallyPoint(slotId, x, y) {
    const tower = this.getTowerAtSlot(slotId);
    if (!tower || tower.gen.role !== 'vanguard') return false;
    const st = this.getEffectiveStats(tower);
    const maxR = st.range * 1.05;
    const dx = x - tower.homeX;
    const dy = y - tower.homeY;
    const d = Math.hypot(dx, dy);
    const rx = d > maxR ? tower.homeX + (dx / d) * maxR : x;
    const ry = d > maxR ? tower.homeY + (dy / d) * maxR : y;

    tower.rallyX = clamp(rx, 24, BASE_W - 24);
    tower.rallyY = clamp(ry, 24, BASE_H - 24);
    this.releaseAllBlocked(tower);
    if (tower.respawnTimer <= 0 && this.paused) {
      // Snap cleanly visually so player sees new anchor immediately in pause
      tower.x = tower.rallyX;
      tower.y = tower.rallyY;
    }

    this.rallyingSlotId = null;
    this.vfx.spawnRing(tower.rallyX, tower.rallyY, 44, '#fde047', 0.45, 4);
    this.vfx.spawnText(tower.rallyX, tower.rallyY - 30, '駐守於此！', '#fef08a', 14, 0.85);
    audio.playUiClick();
    this.emitHud();
    return true;
  }

  unsealTowerClick(slotId) {
    const tower = this.getTowerAtSlot(slotId);
    if (!tower || tower.sealedClicks <= 0) return false;
    tower.sealedClicks--;
    if (tower.sealType === 'rock') {
      this.vfx.spawnRockDebris(tower.homeX, tower.homeY - 12, tower.sealedClicks === 0 ? 18 : 8);
    } else {
      this.vfx.spawnParticles(tower.homeX, tower.homeY - 16, tower.sealedClicks === 0 ? 22 : 10, '#a78bfa', { speed: 145, size: 6, life: 0.5 });
    }
    this.vfx.addShake(tower.sealedClicks === 0 ? 7 : 3);

    if (tower.sealedClicks <= 0) {
      tower.sealedTimer = 0;
      tower.sealType = null;
      this.vfx.spawnShockwave(tower.homeX, tower.homeY - 10, 95, '#fef08a', 0.5, 6, false);
      this.vfx.spawnCalligraphy(tower.homeX, tower.homeY - 56, '解封！', '#fef08a', '#312e81', 28, 1.0);
      audio.playCrit?.();
    } else {
      this.vfx.spawnText(tower.homeX, tower.homeY - 52, `再點 ${tower.sealedClicks} 次破封`, '#e9d5ff', 14, 0.7);
      audio.playBlockClash?.();
    }
    this.emitHud();
    return true;
  }

  isPointInBridgeZone(x, y) {
    if (this.map?.gimmick?.id !== 'dangyang_bridge' || !this.map.bridgeZone) return false;
    const bz = this.map.bridgeZone;
    const bx = bz.x <= 1.5 ? bz.x * BASE_W : bz.x;
    const by = bz.y <= 1.5 ? bz.y * BASE_H : bz.y;
    const br = (bz.r || 0.14) <= 1.5 ? (bz.r || 0.14) * BASE_W : bz.r;
    return Math.hypot(x - bx, y - by) <= br;
  }

  getEffectiveStats(tower) {
    const g = tower.gen;
    const lvlDmg = tower.level === 1 ? 1 : tower.level === 2 ? 1.48 : 2.15;
    const lvlRate = tower.level === 1 ? 1 : tower.level === 2 ? 1.12 : 1.25;
    const lvlRange = tower.level === 1 ? 1 : tower.level === 2 ? 1.08 : 1.18;
    const lvlHp = tower.level === 1 ? 1 : tower.level === 2 ? 1.42 : 1.95;

    const br = tower.branch?.mods || {};
    const tr = this.getEquippedTreasure(g.id)?.stats || {};
    const dm = this.decreeMod;
    const mm = this.metaMods;

    // Aura bonus from nearby support generals
    let auraBonus = 0;
    for (const other of this.towers) {
      if (other !== tower && other.sealedClicks <= 0 && other.gen.buffAura > 0) {
        const d = Math.hypot(other.homeX - tower.homeX, other.homeY - tower.homeY);
        if (d <= other.gen.range * 1.18) {
          auraBonus += other.gen.buffAura * (1 + (other.level - 1) * 0.2);
        }
      }
    }

    // Trait: lone_wolf (e.g. 呂布)
    let loneDmgMult = 1;
    let loneRateMult = 1;
    let loneWolfActive = false;
    if (g.trait?.type === 'lone_wolf') {
      const rad = g.trait.radius || 135;
      const hasNeighbor = this.towers.some(
        (other) => other !== tower && Math.hypot(other.homeX - tower.homeX, other.homeY - tower.homeY) <= rad
      );
      if (!hasNeighbor) {
        loneWolfActive = true;
        loneDmgMult = g.trait.dmgMult || 1.38;
        loneRateMult = g.trait.rateMult || 1.30;
      }
    }

    // Execute kill stacks
    const stackPct = g.trait?.killStack ? (g.trait.stackPct || 0.04) * (tower.killStacks || 0) : 0;

    // Map gimmick: high_wall
    const onHighWall = this.map?.gimmick?.id === 'high_wall' && tower.slotType === 'wall';
    const wallRangeMult = onHighWall ? 1.22 : 1;
    const wallCritBonus = onHighWall ? 0.10 : 0;

    // Map gimmick: dangyang_bridge
    const onBridge =
      g.role === 'vanguard' &&
      (this.isPointInBridgeZone(tower.rallyX, tower.rallyY) || this.isPointInBridgeZone(tower.homeX, tower.homeY));

    const rallyMult = this.rallyTimer > 0 ? 1.38 : 1;
    const roleDmgMult = g.role === 'strategist' ? (mm.strategistDmgMult || 1) : 1;
    const roleCritBonus = g.role === 'archer' ? (mm.archerCritBonus || 0) : 0;
    const typeDmgBonus = g.dmgType === 'mag' ? dm.magDmgMult : dm.physDmgMult;

    const dmg =
      g.dmg *
      lvlDmg *
      (br.dmgMult || 1) *
      (tr.dmgMult || 1) *
      (1 + stackPct) *
      loneDmgMult *
      roleDmgMult *
      (mm.dmgMult || 1) *
      (this.bonds.dmgMult + Math.min(auraBonus, 0.65) + dm.dmgMult + typeDmgBonus) +
      (tr.dmg || 0);

    const rate =
      g.rate *
      lvlRate *
      (br.rateMult || 1) *
      (tr.rateMult || 1) *
      loneRateMult *
      (mm.rateMult || 1) *
      (this.bonds.rateMult + dm.rateMult) *
      rallyMult;

    const range =
      g.range *
      lvlRange *
      (br.rangeMult || 1) *
      (tr.rangeMult || 1) *
      wallRangeMult *
      (1 + dm.rangeMult);

    const baseCrit = g.trait?.type === 'snipe_crit' ? (g.trait.critChance || 0.25) : 0.06;
    const critChance = clamp(
      baseCrit + (br.critBonus || 0) + (tr.critBonus || tr.critChance || 0) + roleCritBonus + wallCritBonus + dm.critChance,
      0,
      0.95
    );
    const critMult =
      (g.trait?.type === 'snipe_crit' ? (g.trait.critMult || 2.1) : 1.75) +
      (tr.critMult || 0) +
      dm.critMult;

    const aoe =
      ((g.aoe || 0) + (br.aoeBonus || 0) + (tr.aoeBonus || 0) + (dm.aoeBonus || 0)) *
      (g.role === 'siege' ? (mm.siegeAoeMult || 1) : 1);

    const armorShred = clamp(
      (g.armorShred || 0) + (br.armorShredBonus || 0) + (tr.armorShred || tr.armorShredBonus || 0) + dm.armorShredBonus,
      0,
      0.78
    );

    const maxHp = Math.round(
      ((g.hp || 760) + (tr.hp || 0)) *
      lvlHp *
      (br.hpMult || 1) *
      (tr.hpMult || 1) *
      (mm.vanguardHpMult || 1) *
      (1 + dm.vanguardHpMult)
    );

    const blockCap =
      (g.blockCap || 2) +
      (br.blockBonus || 0) +
      (tr.blockBonus || 0) +
      (dm.vanguardBlockBonus || 0) +
      (onBridge ? 2 : 0);

    const armor = clamp(
      (g.armor || 0.2) + (tr.armor || 0) + dm.vanguardArmorBonus - (tower.armorShred || 0),
      0,
      0.7
    );

    const rageGainMult =
      (this.bonds.rageMult || 1) *
      (mm.rageMult || 1) *
      (tr.rageMult || 1) *
      (1 + dm.rageMult + (g.role === 'vanguard' ? dm.vanguardRageMult : 0)) *
      (this.rallyTimer > 0 ? 1.45 : 1) *
      (onBridge ? 1.45 : 1);

    return {
      dmg,
      rate,
      range,
      aoe,
      critChance,
      critMult,
      armorShred,
      maxHp,
      blockCap,
      armor,
      dmgTakenMult: onBridge ? 0.70 : 1.0,
      rageGainMult,
      onHighWall,
      onBridge,
      loneWolfActive,
      treasure: tr,
      treasureGoldBonus: tr.goldBonus || 0,
      treasureSlowBonus: tr.slowBonus || 0,
      treasureBurnMult: tr.burnMult || 1,
    };
  }

  // ==================== Ultimates ====================
  triggerUltimate(slotId) {
    const tower = this.getTowerAtSlot(slotId);
    if (!tower || tower.sealedClicks > 0 || tower.rage < tower.gen.maxRage) return false;
    const g = tower.gen;
    const stats = this.getEffectiveStats(tower);
    tower.rage = 0;
    tower.ultGlow = 1.0;
    tower.anim = 1.0;

    const range = Math.max(stats.range * 1.25, g.ultRadius);
    const target = this.findBestTarget(tower, range * 1.4);
    const cx = target ? target.x : tower.x;
    const cy = target ? target.y : tower.y;
    const radius = g.ultRadius * (1 + (tower.level - 1) * 0.12);
    const dmg = stats.dmg * g.ultPower;
    const src = { ...g, _tower: tower, armorShred: Math.max(g.armorShred || 0, stats.armorShred) };

    audio.playUltimate(g.id, g.ultType);
    this.vfx.addShake(g.ultType === 'barrage' || g.ultType === 'vortex' ? 12 : 8);
    this.vfx.spawnShockwave(tower.x, tower.y, 125, g.ultColor, 0.55, 8, false);
    this.vfx.spawnCalligraphy(tower.x, tower.y - 68, `【${g.ultName}】`, g.ultColor, '#1c1917', 23, 1.25);

    if (g.ultType === 'rally') {
      this.rallyTimer = Math.max(this.rallyTimer, 5.5);
      for (const ally of this.towers) {
        if (ally !== tower) ally.rage = Math.min(ally.gen.maxRage, ally.rage + 28);
        if (ally.gen.role === 'vanguard' && ally.respawnTimer <= 0) {
          ally.hp = Math.min(ally.maxHp, ally.hp + ally.maxHp * 0.25);
          ally.shield = Math.max(ally.shield || 0, Math.round(ally.maxHp * 0.2));
        }
        this.vfx.spawnRing(ally.x, ally.y, 65, g.ultColor, 0.5, 4);
      }
      this.damageArea(cx, cy, radius, dmg * 0.72, 'mag', src);
      this.vfx.spawnRing(cx, cy, radius, g.ultColor, 0.65, 6);
    } else if (g.ultType === 'fire_wall') {
      this.vfx.spawnZone('fire', cx, cy, radius * 0.85, 4.5, '#fb923c', stats.dmg * 0.95, 0.15);
      this.vfx.spawnFirestorm(cx, cy, radius * 0.92);
      this.damageArea(cx, cy, radius, dmg * 0.7, 'mag', { ...src, vfx: 'fire' }, { burn: 32, _towerStats: stats });
    } else if (g.ultType === 'poison_cloud') {
      this.vfx.spawnZone('poison', cx, cy, radius * 0.9, 5.0, '#4ade80', stats.dmg * 0.85, 0.42);
      this.damageArea(cx, cy, radius, dmg * 0.6, 'mag', src, { poison: 30, slow: 0.45, _towerStats: stats });
      this.vfx.spawnParticles(cx, cy, 32, '#4ade80', { speed: 165, size: 7, life: 0.75 });
    } else if (g.ultType === 'storm') {
      this.vfx.spawnZone('bagua', cx, cy, radius * 0.78, 3.2, '#fde047', 0, 0.55);
      const hits = this.getEnemiesInRadius(cx, cy, radius);
      hits.slice(0, 8 + Math.round(this.decreeMod.lightningBounce || 0)).forEach((e) => {
        this.vfx.spawnBolt(e.x + (Math.random() - 0.5) * 40, e.y - 240, e.x, e.y, g.ultColor, 5, 0.35);
        this.applyDamage(e, dmg, 'mag', src, { slow: 0.5, stun: 0.35 });
      });
      if (hits.length === 0) {
        this.vfx.spawnBolt(cx, cy - 260, cx, cy, g.ultColor, 6, 0.38);
      }
      this.vfx.spawnShockwave(cx, cy, radius, g.ultColor, 0.55, 7, true);
    } else if (g.ultType === 'slash_wave') {
      const ang = Math.atan2(cy - tower.y, cx - tower.x);
      tower.facing = cx >= tower.x ? 1 : -1;
      this.vfx.spawnSlash(tower.x, tower.y, ang, radius * 0.78, g.ultColor, 26, 0.4);
      this.vfx.spawnSlash(cx, cy, ang, radius * 0.55, '#fef9c3', 16, 0.32);
      this.damageArea(cx, cy, radius, dmg, 'phys', src, { armorShred: 0.45, stun: 0.25 });
      this.vfx.spawnParticles(cx, cy, 28, g.ultColor, { speed: 210, size: 6, life: 0.55 });
    } else if (g.ultType === 'arrow_rain') {
      for (let i = 0; i < 14; i++) {
        const rx = cx + (Math.random() - 0.5) * radius * 1.4;
        const ry = cy + (Math.random() - 0.5) * radius * 0.9;
        this.vfx.spawnBolt(rx - 65, ry - 180, rx, ry, g.ultColor, 2.5, 0.28);
        this.vfx.spawnParticles(rx, ry, 4, g.ultColor, { speed: 70, size: 3, life: 0.35 });
      }
      this.damageArea(cx, cy, radius, dmg, 'phys', src, { armorShred: 0.3 });
    } else if (g.ultType === 'pierce') {
      const ang = Math.atan2(cy - tower.y, cx - tower.x);
      this.vfx.spawnBeam(tower.x, tower.y - 12, tower.x + Math.cos(ang) * radius * 1.8, tower.y + Math.sin(ang) * radius * 1.8, g.ultColor, 14, 0.38);
      this.vfx.spawnSlash(cx, cy, ang, 78, '#fef9c3', 16, 0.3);
      this.damageArea(cx, cy, radius, dmg * 1.05, 'phys', src, { armorShred: 0.5, stun: 0.25 });
      this.vfx.spawnParticles(cx, cy, 26, g.ultColor, { speed: 220, size: 5, life: 0.55 });
    } else if (g.ultType === 'barrage') {
      for (let i = 0; i < 6; i++) {
        const rx = cx + (Math.random() - 0.5) * radius * 1.1;
        const ry = cy + (Math.random() - 0.5) * radius * 0.85;
        this.vfx.spawnShockwave(rx, ry, 76, g.ultColor, 0.48, 6, false);
        this.vfx.spawnParticles(rx, ry, 10, '#fb923c', { speed: 150, upward: 45, size: 5, life: 0.55 });
      }
      this.damageArea(cx, cy, radius * 1.05, dmg, 'aoe', src, { stun: 0.42 });
    } else {
      this.vfx.spawnShockwave(cx, cy, radius, g.ultColor, 0.58, 9, true);
      this.vfx.spawnParticles(cx, cy, 30, g.ultColor, { speed: 190, size: 6, life: 0.6 });
      this.damageArea(cx, cy, radius, dmg, g.dmgType, src, { slow: 0.55, armorShred: 0.4, stun: 0.35 });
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
      this.vfx.spawnCalligraphy(BASE_W / 2, 165, '鼓舞戰意！', '#fde047', '#7f1d1d', 30, 1.25);
      for (const t of this.towers) {
        t.rage = Math.min(t.gen.maxRage, t.rage + 30);
        if (t.gen.role === 'vanguard' && t.respawnTimer <= 0) {
          t.shield = Math.max(t.shield || 0, Math.round(t.maxHp * 0.25));
        }
        this.vfx.spawnRing(t.x, t.y, 70, '#fde047', 0.5, 5);
      }
      this.emitHud();
      return;
    }
    this.rallyingSlotId = null;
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
      this.vfx.addShake(11);
      this.vfx.spawnZone('fire', x, y, s.radius, 4.4, '#fb923c', 55 * (1 + Math.max(0, this.waveIndex) * 0.09), 0.1);
      this.vfx.spawnFirestorm(x, y, s.radius);
      const waveDmg = 140 * Math.pow(1.09, Math.max(0, this.waveIndex));
      this.damageArea(x, y, s.radius, waveDmg, 'mag', { id: 'strat_fire', vfx: 'fire', burn: 30, ultColor: '#fb923c' }, { burn: 30 });
      this.vfx.spawnCalligraphy(x, y - 42, '火攻計！', '#fdba74', '#7c2d12', 28, 1.1);
    } else if (id === 'bagua') {
      this.vfx.spawnZone('bagua', x, y, s.radius, 5.4, '#fde047', 14, 0.6);
      this.vfx.spawnShockwave(x, y, s.radius, '#fde047', 0.6, 7, true);
      const hits = this.getEnemiesInRadius(x, y, s.radius);
      for (const e of hits) {
        e.slowTimer = Math.max(e.slowTimer, 4.5);
        e.slowAmt = Math.max(e.slowAmt, 0.62);
        e.stunTimer = Math.max(e.stunTimer, e.def.boss ? 0.5 : 1.15);
      }
      this.vfx.spawnCalligraphy(x, y - 42, '八卦陣！', '#fef08a', '#312e81', 28, 1.1);
    }
    this.emitHud();
  }

  // ==================== Map Gimmicks ====================
  initGimmickState() {
    const g = this.map?.gimmick;
    if (!g) {
      this.gimmickState = { id: null, name: '', status: '' };
      return;
    }
    if (g.id === 'high_wall') {
      this.gimmickState = { id: 'high_wall', name: g.name, status: '高台 +22% 射程 / +10% 暴擊' };
    } else if (g.id === 'dangyang_bridge') {
      this.gimmickState = { id: 'dangyang_bridge', name: g.name, buffedCount: 0, status: '橋頭猛將阻擋+2 / 減傷30%' };
    } else if (g.id === 'iron_chains_wind') {
      this.gimmickState = {
        id: 'iron_chains_wind',
        name: g.name,
        windActive: false,
        timer: 22,
        cycleCd: 22,
        windDur: 7,
        status: '東南風醞釀中 (22s)',
      };
    } else if (g.id === 'seven_star_altar') {
      this.gimmickState = {
        id: 'seven_star_altar',
        name: g.name,
        charge: 0,
        maxCharge: 100,
        contested: false,
        strikes: 0,
        status: '七星燈充能 0%',
      };
    } else {
      this.gimmickState = { id: g.id, name: g.name, status: g.desc || '' };
    }
  }

  updateGimmicks(dt) {
    const gid = this.map?.gimmick?.id;
    if (!gid) return;

    if (gid === 'dangyang_bridge') {
      let cnt = 0;
      for (const t of this.towers) {
        if (t.gen.role === 'vanguard' && (this.isPointInBridgeZone(t.rallyX, t.rallyY) || this.isPointInBridgeZone(t.homeX, t.homeY))) {
          cnt++;
        }
      }
      this.gimmickState.buffedCount = cnt;
      this.gimmickState.status = cnt > 0 ? `橋頭駐守 ${cnt} 名（阻擋+2・減傷30%）` : '將猛將駐守於橋頭獲巨幅強化';
    } else if (gid === 'iron_chains_wind') {
      const gs = this.gimmickState;
      gs.timer -= dt;
      if (gs.windActive) {
        if (Math.random() < dt * 11) {
          this.vfx.spawnEmberStreaks(2, BASE_W, BASE_H);
        }
        if (gs.timer <= 0) {
          gs.windActive = false;
          gs.timer = gs.cycleCd;
        }
        gs.status = `東風烈燃！火傷 +45% (${Math.ceil(gs.timer)}s)`;
      } else {
        if (gs.timer <= 0 && !this.waitingForFirstWave) {
          gs.windActive = true;
          gs.timer = gs.windDur;
          audio.playNamedSfx?.('east_wind', 0.8);
          this.vfx.spawnCalligraphy(BASE_W / 2, 165, '東風起！', '#fdba74', '#7c2d12', 38, 1.35);
          this.vfx.spawnEmberStreaks(14, BASE_W, BASE_H);
          this.vfx.spawnScreenFlash('#fb923c', 0.2, 0.5);
        }
        if (gs.timer < 0) gs.timer = 0.5;
        gs.status = `東南風醞釀中 (${Math.ceil(gs.timer)}s)`;
      }
    } else if (gid === 'seven_star_altar') {
      const gs = this.gimmickState;
      const ap = this.map.altarPos || { x: 0.5, y: 0.48 };
      const ax = ap.x <= 1.5 ? ap.x * BASE_W : ap.x;
      const ay = ap.y <= 1.5 ? ap.y * BASE_H : ap.y;
      const ar = (this.map.altarRadius || 0.085) <= 1.5 ? (this.map.altarRadius || 0.085) * BASE_W : this.map.altarRadius;

      const enemyInAltar = this.enemies.some((e) => !e.dead && !e.charmTimer && Math.hypot(e.x - ax, e.y - ay) <= ar);
      gs.contested = enemyInAltar;

      if (!this.waitingForFirstWave && (this.enemies.length > 0 || this.spawnQueue.length > 0)) {
        if (!enemyInAltar) {
          gs.charge = Math.min(100, gs.charge + dt * 11.5);
          if (gs.charge >= 100) {
            gs.charge = 0;
            gs.strikes++;
            this.triggerSevenStarStrike(ax, ay);
          }
        }
      }
      gs.status = enemyInAltar ? `祭壇受阻！(充能 ${Math.floor(gs.charge)}%)` : `七星燈充能 ${Math.floor(gs.charge)}%`;
    }
  }

  triggerSevenStarStrike(ax, ay) {
    audio.playNamedSfx?.('star_lamp', 0.85);
    this.hitstopTimer = Math.max(this.hitstopTimer, 0.05);
    this.vfx.addShake(14);
    this.vfx.spawnScreenFlash('#fde047', 0.28, 0.52);
    this.vfx.spawnCalligraphy(ax, ay - 52, '七星天雷！', '#fde047', '#312e81', 38, 1.35);
    this.vfx.spawnShockwave(ax, ay, 360, '#fde047', 0.78, 11, true);

    const targets = [...this.enemies]
      .filter((e) => !e.dead)
      .sort((a, b) => (b.def.boss ? 1 : 0) - (a.def.boss ? 1 : 0) || b.hp - a.hp)
      .slice(0, 8);

    const dmg = 185 * Math.pow(1.12, Math.max(0, this.waveIndex));
    for (const e of targets) {
      this.vfx.spawnBolt(e.x + (Math.random() - 0.5) * 35, e.y - 310, e.x, e.y, '#fde047', 6.5, 0.4);
      this.vfx.spawnRing(e.x, e.y, 48, '#fef08a', 0.35, 4);
      this.applyDamage(e, dmg, 'mag', { id: 'seven_star', ultColor: '#fde047' }, { stun: 0.65, slow: 0.4 });
    }

    for (const s of Object.values(this.stratagems)) {
      s.cd = Math.max(0, s.cd - 4);
    }
    for (const t of this.towers) {
      t.rage = Math.min(t.gen.maxRage, t.rage + 20);
    }
  }

  triggerChibiChainExplosion(x, y, baseDmg, chainDepth = 0) {
    if (chainDepth >= MAX_CHAIN_DEPTH) return;
    audio.playNamedSfx?.('fire_ships', 0.65);
    this.vfx.spawnShockwave(x, y, 112, '#fb923c', 0.46, 7, false);
    this.vfx.spawnParticles(x, y, 18, '#f97316', { speed: 170, upward: 50, size: 5.5, life: 0.5 });
    const hits = this.getEnemiesInRadius(x, y, 108);
    for (const other of hits) {
      other.burnDps = Math.max(other.burnDps, 26);
      other.burnTimer = Math.max(other.burnTimer, 3.0);
      this.applyDamage(other, baseDmg, 'mag', { id: 'chibi_chain', vfx: 'fire', _chainDepth: chainDepth + 1 }, { burn: 26 });
    }
  }

  // ==================== Combat Helpers ====================
  getEnemiesInRadius(x, y, r) {
    return this.enemies.filter((e) => !e.dead && Math.hypot(e.x - x, e.y - y) <= r);
  }

  findBestTarget(tower, range) {
    const mode = tower.targetMode || 'first';
    let best = null;
    let bestScore = -Infinity;
    const tx = tower.gen.role === 'vanguard' ? tower.x : tower.homeX;
    const ty = tower.gen.role === 'vanguard' ? tower.y : tower.homeY;

    for (const e of this.enemies) {
      if (e.dead || e.charmTimer > 0) continue;
      if (Math.hypot(e.x - tx, e.y - ty) > range) continue;

      let score = e.progress;
      if (mode === 'strong') {
        score = e.hp * 10 + e.progress * 0.001;
      } else if (mode === 'low') {
        score = -e.hp * 10 + e.progress * 0.001;
      } else if (mode === 'support') {
        score = (isSupportEnemy(e.def) ? 1e6 : 0) + e.progress;
      }

      if (score > bestScore) {
        bestScore = score;
        best = e;
      }
    }
    return best;
  }

  knockbackEnemy(enemy, distance) {
    if (!enemy || enemy.dead) return;
    const path = this.map?.paths[enemy.pathIdx];
    if (!path) return;
    let remaining = enemy.def.boss ? distance * 0.22 : distance;

    while (remaining > 0 && enemy.seg >= 0) {
      const currPt = path[enemy.seg];
      const bx = currPt[0] * BASE_W;
      const by = currPt[1] * BASE_H;
      const dx = bx - enemy.x;
      const dy = by - enemy.y;
      const d = Math.hypot(dx, dy);
      if (d <= remaining) {
        enemy.x = bx;
        enemy.y = by;
        enemy.progress = Math.max(0, enemy.progress - d);
        remaining -= d;
        if (enemy.seg > 0) enemy.seg--;
        else break;
      } else {
        enemy.x += (dx / d) * remaining;
        enemy.y += (dy / d) * remaining;
        enemy.progress = Math.max(0, enemy.progress - remaining);
        break;
      }
    }
    enemy.hitFlash = 0.14;
    this.vfx.spawnParticles(enemy.x, enemy.y, 6, '#e7e5e4', { speed: 90, size: 3.5, life: 0.35 });
  }

  damageArea(x, y, r, rawDmg, dmgType, source = {}, extra = {}) {
    for (const e of this.getEnemiesInRadius(x, y, r)) {
      this.applyDamage(e, rawDmg, dmgType, source, extra);
    }
  }

  applyDamage(enemy, rawDmg, dmgType, source = {}, extra = {}) {
    if (enemy.dead) return;
    const def = enemy.def;
    const chainDepth = source._chainDepth || 0;
    const tower = source._tower || null;
    const trait = tower?.gen?.trait || null;

    // Evade check (deadly assassins)
    if (def.evade && dmgType !== 'mag' && dmgType !== 'aoe' && Math.random() < def.evade * 0.7) {
      this.vfx.spawnText(enemy.x, enemy.y - 26, '閃', '#cbd5e1', 13, 0.48);
      return;
    }

    let mult = 1;
    const isFire =
      source.vfx === 'fire' ||
      source.vfx === 'arrow_fire' ||
      source.ultType === 'fire_wall' ||
      source.id === 'strat_fire' ||
      source.id === 'chibi_chain' ||
      source.id === 'combo_fire' ||
      source.id === 'fire_detonate';

    if (isFire) {
      if (def.fireWeak) mult *= def.fireWeak;
      if (this.decreeMod.fireDmgMult) mult *= (1 + this.decreeMod.fireDmgMult);
      if (this.map?.gimmick?.id === 'iron_chains_wind' && this.gimmickState.windActive) mult *= 1.45;
    }
    if (def.isCav && source.antiCav) mult *= (1 + source.antiCav);
    if (def.boss && this.decreeMod.bossDmgMult) mult *= (1 + this.decreeMod.bossDmgMult);

    // Armor shred & metallic shatter visual
    const prevShred = enemy.armorShred || 0;
    const armorShred = Math.max(prevShred, extra.armorShred || source.armorShred || 0);
    if (armorShred > prevShred) {
      enemy.armorShred = Math.min(0.75, armorShred);
      enemy.shredTimer = 3.8;
      if (prevShred < 0.05 && def.armor >= 0.25) {
        this.vfx.spawnArmorShatter(enemy.x, enemy.y, 8, '#94a3b8');
        this.vfx.spawnCalligraphy(enemy.x, enemy.y - 44, '破甲！', '#e2e8f0', '#334155', 18, 0.72);
      }
    }

    // Effective mitigation
    if (dmgType === 'mag') {
      let res = def.magRes + (enemy.auraMagRes || 0) + (enemy.buffArmorTimer > 0 ? 0.18 : 0);
      res = Math.min(0.72, Math.max(0, res - enemy.armorShred * 0.4));
      mult *= (1 - res);
    } else {
      const arm = Math.max(0, def.armor + (enemy.buffArmorTimer > 0 ? 0.18 : 0) - enemy.armorShred);
      mult *= (1 - arm * 0.85);
    }

    // Crit check (snipe_crit, high_wall, frost_shatter, decrees, treasures)
    let isCrit = false;
    if (extra._towerStats) {
      let cc = extra._towerStats.critChance || 0;
      let cm = extra._towerStats.critMult || 1.75;
      if (trait?.type === 'frost_shatter' && (enemy.slowTimer > 0 || enemy.freezeTimer > 0)) {
        cc += trait.critVsSlow || 0.35;
        cm += 0.4;
      }
      if (Math.random() < cc) {
        isCrit = true;
        mult *= cm;
      }
    }

    let finalDmg = Math.max(3, Math.round(rawDmg * mult));

    // Enemy shield (from boss_xiahou_dun / boss_cao_cao)
    if (enemy.shield > 0) {
      const absorbed = Math.min(enemy.shield, finalDmg);
      enemy.shield -= absorbed;
      finalDmg -= absorbed;
      if (absorbed > 0 && finalDmg <= 0) {
        this.vfx.spawnText(enemy.x, enemy.y - 26, `抵擋`, '#93c5fd', 12, 0.45);
      }
    }

    enemy.hp -= finalDmg;
    enemy.hitFlash = 0.11;

    if (isCrit && finalDmg > 0) {
      this.hitstopTimer = Math.max(this.hitstopTimer, 0.024);
      this.vfx.addShake(3.5);
      this.vfx.spawnCalligraphy(enemy.x, enemy.y - 42, `暴擊 ${finalDmg}!`, '#fde047', '#7f1d1d', 20, 0.72);
      audio.playCrit?.();
    } else if (isFire && def.fireWeak && finalDmg > 0) {
      this.vfx.spawnText(enemy.x, enemy.y - 34, `${finalDmg}!`, '#fb923c', 16, 0.6);
    } else if ((finalDmg >= 85 || def.boss) && finalDmg > 0) {
      this.vfx.spawnText(enemy.x, enemy.y - 28, `${finalDmg}`, '#fef08a', 14, 0.55);
    }

    // Status effects
    const trSlow = extra._towerStats?.treasureSlowBonus || 0;
    const baseSlow = extra.slow || source.slow || 0;
    if (baseSlow > 0 || trSlow > 0) {
      const slowAmt = baseSlow + trSlow + (this.decreeMod.slowBonus || 0);
      enemy.slowAmt = Math.max(enemy.slowAmt, clamp(slowAmt, 0, 0.72));
      enemy.slowTimer = Math.max(enemy.slowTimer, 2.3);
    }
    const burnDps = extra.burn || source.burn || 0;
    if (burnDps > 0) {
      const bMult = (1 + (this.decreeMod.burnMult || 0)) * (extra._towerStats?.treasureBurnMult || 1) * (def.fireWeak ? 1.8 : 1);
      enemy.burnDps = Math.max(enemy.burnDps, burnDps * bMult);
      enemy.burnTimer = Math.max(enemy.burnTimer, 3.4);
    }
    const poisonDps = extra.poison || source.poison || 0;
    if (poisonDps > 0) {
      const pMult = 1 + (this.decreeMod.poisonMult || 0);
      enemy.poisonDps = Math.max(enemy.poisonDps, poisonDps * pMult);
      enemy.poisonTimer = Math.max(enemy.poisonTimer, 3.8);
    }
    const stunChance = extra.stun || source.stun || 0;
    if (stunChance > 0 && Math.random() < stunChance && !def.boss) {
      enemy.stunTimer = Math.max(enemy.stunTimer, 0.8);
    }

    // ==================== General Traits On-Hit ====================
    if (trait && !enemy.dead && enemy.hp > 0) {
      if (trait.type === 'frost_shatter' && trait.freezeChance && !def.boss && Math.random() < trait.freezeChance) {
        enemy.freezeTimer = Math.max(enemy.freezeTimer, trait.freezeSec || 1.4);
        this.vfx.spawnParticles(enemy.x, enemy.y - 10, 7, '#7dd3fc', { speed: 75, size: 4, life: 0.45 });
        this.vfx.spawnText(enemy.x, enemy.y - 38, '冰封!', '#bae6fd', 14, 0.65);
      }
      if (trait.type === 'knockback' && trait.chance && Math.random() < trait.chance) {
        this.knockbackEnemy(enemy, trait.distance || 42);
        if (!def.boss) enemy.stunTimer = Math.max(enemy.stunTimer, trait.stunSec || 0.75);
      }
      if (trait.type === 'charm' && !enemy.charmTimer && Math.random() < (trait.chance || 0.14)) {
        if (!def.boss) {
          enemy.charmTimer = trait.duration || 3.5;
          this.releaseAllBlockedEnemy(enemy);
          this.vfx.spawnCalligraphy(enemy.x, enemy.y - 44, '魅惑！', '#f472b6', '#500724', 22, 0.85);
          this.vfx.spawnParticles(enemy.x, enemy.y - 14, 10, '#f472b6', { speed: 80, upward: 45, size: 4.5, life: 0.6 });
        } else {
          enemy.slowAmt = Math.max(enemy.slowAmt, 0.3);
          enemy.slowTimer = Math.max(enemy.slowTimer, 1.5);
        }
      }
      if (trait.type === 'bounty' && !enemy.bountyGold && Math.random() < (trait.markChance || 0.45)) {
        enemy.bountyGold = trait.goldBonus || 12;
        this.vfx.spawnText(enemy.x, enemy.y - 40, '賞金印', '#fde047', 12, 0.6);
      }
      if (trait.type === 'fire_detonate' && enemy.burnTimer > 0 && chainDepth < MAX_CHAIN_DEPTH && source.id !== 'fire_detonate') {
        const detDmg = rawDmg * (trait.detonateMult || 1.15);
        const detR = trait.spreadRadius || 85;
        this.vfx.spawnRing(enemy.x, enemy.y, detR, '#fb923c', 0.38, 5);
        this.vfx.spawnParticles(enemy.x, enemy.y, 12, '#f97316', { speed: 140, upward: 40, size: 5, life: 0.45 });
        this.damageArea(enemy.x, enemy.y, detR, detDmg, 'mag', { id: 'fire_detonate', vfx: 'fire', _chainDepth: chainDepth + 1 }, { burn: 22 });
        if (this.map?.gimmick?.id === 'iron_chains_wind' || this.decreeMod.fireChain > 0) {
          this.triggerChibiChainExplosion(enemy.x, enemy.y, detDmg * 0.72, chainDepth + 1);
        }
      }
      if (trait.type === 'execute' && !def.boss && enemy.hp > 0) {
        const thresh = (trait.threshold || 0.2) + (this.decreeMod.executeBonus || 0);
        if (enemy.hp / enemy.maxHp <= thresh) {
          enemy.hp = 0;
          this.hitstopTimer = Math.max(this.hitstopTimer, 0.045);
          this.vfx.addShake(7);
          this.vfx.spawnShockwave(enemy.x, enemy.y, 76, '#ef4444', 0.42, 7, false);
          this.vfx.spawnCalligraphy(enemy.x, enemy.y - 48, '斬殺！', '#fecaca', '#7f1d1d', 28, 0.92);
          audio.playExecute?.();
          if (trait.killStack && tower) {
            tower.killStacks = Math.min(trait.maxStacks || 10, (tower.killStacks || 0) + 1);
          }
        }
      }
    }

    // Handle enemy death
    if (enemy.hp <= 0 && !enemy.dead) {
      this.killEnemy(enemy, tower, chainDepth, isFire);
    }
  }

  killEnemy(enemy, killerTower = null, chainDepth = 0, diedToFire = false) {
    if (enemy.dead) return;
    enemy.dead = true;
    const def = enemy.def;
    this.releaseAllBlockedEnemy(enemy);

    const trGold = killerTower ? (this.getEquippedTreasure(killerTower.gen.id)?.stats?.goldBonus || 0) : 0;
    const goldEarned = def.reward + (enemy.bountyGold || 0) + Math.round(this.decreeMod.killGoldBonus || 0) + trGold;
    this.gold += goldEarned;
    this.score += def.reward * (def.boss ? 6 : 1);
    if (killerTower) {
      killerTower.kills++;
      if (killerTower.gen.trait?.type === 'execute' && killerTower.gen.trait.killStack) {
        killerTower.killStacks = Math.min(killerTower.gen.trait.maxStacks || 10, (killerTower.killStacks || 0) + 1);
      }
    }

    if (def.boss) {
      this.bossesDefeated.add(def.id);
      this.hitstopTimer = Math.max(this.hitstopTimer, 0.065);
      this.vfx.addShake(15);
      this.vfx.spawnShockwave(enemy.x, enemy.y, 185, '#ef4444', 0.72, 12, true);
      this.vfx.spawnCalligraphy(enemy.x, enemy.y - 54, `${def.name}・討伐！`, '#fef08a', '#7f1d1d', 30, 1.5);
      this.vfx.spawnInkSplash(enemy.x, enemy.y, 2.2, 'rgba(28, 25, 23, 0.8)');
      audio.playExecute?.();
    } else {
      this.vfx.spawnInkSplash(enemy.x, enemy.y, def.elite ? 1.3 : 0.85, 'rgba(28, 25, 23, 0.72)');
    }

    this.vfx.spawnParticles(enemy.x, enemy.y, def.boss ? 36 : 10, def.bonus || enemy.bountyGold ? '#fde047' : '#d6d3d1', {
      speed: def.boss ? 220 : 108,
      size: def.boss ? 6 : 3.6,
      life: 0.45,
    });
    if (def.bonus || def.boss || enemy.bountyGold) {
      this.vfx.spawnText(enemy.x, enemy.y - 30, `+${goldEarned} 軍餉`, '#fde047', 17, 0.95);
      audio.playCoin();
    }

    // Chibi gimmick OR fire_chain decree: burning deaths chain-explode nearby enemies!
    if (
      (this.map?.gimmick?.id === 'iron_chains_wind' || this.decreeMod.fireChain > 0) &&
      (enemy.burnTimer > 0 || diedToFire) &&
      chainDepth < MAX_CHAIN_DEPTH
    ) {
      const chainDmg = enemy.maxHp * 0.22 + 45 + Math.max(0, this.waveIndex) * 14;
      this.triggerChibiChainExplosion(enemy.x, enemy.y, chainDmg, chainDepth + 1);
    }
  }

  releaseAllBlockedEnemy(enemy) {
    if (!enemy.blockedBy) return;
    const b = enemy.blockedBy;
    if (Array.isArray(b.blocking)) {
      b.blocking = b.blocking.filter((e) => e !== enemy);
    }
    enemy.blockedBy = null;
  }

  // ==================== Allied Summons ====================
  spawnSummon(tower) {
    const tr = tower.gen.trait;
    if (!tr || tr.type !== 'summon') return;
    const uType = tr.unitType || 'wooden_ox';
    const maxPerTower = tr.maxCount || (uType === 'trapped_camp' ? 2 : 3);
    const existing = this.summons.filter((s) => s.ownerId === tower.slotId);
    if (existing.length >= maxPerTower) return;

    const roadPt = this.computeNearestRoadPoint(tower.homeX, tower.homeY, tower.gen.range * 1.4);
    // Find nearest path & segment to roadPt
    let bestPathIdx = 0;
    let bestSeg = 0;
    let bestDist = Infinity;
    for (let pi = 0; pi < (this.map?.paths || []).length; pi++) {
      const path = this.map.paths[pi];
      for (let si = 0; si < path.length - 1; si++) {
        const pr = projectPointToSegment(
          roadPt.x, roadPt.y,
          path[si][0] * BASE_W, path[si][1] * BASE_H,
          path[si + 1][0] * BASE_W, path[si + 1][1] * BASE_H
        );
        if (pr.dist < bestDist) {
          bestDist = pr.dist;
          bestPathIdx = pi;
          bestSeg = si;
        }
      }
    }

    const st = this.getEffectiveStats(tower);
    const summon = {
      uid: this.summonUid++,
      ownerId: tower.slotId,
      ownerTower: tower,
      unitType: uType,
      x: roadPt.x,
      y: roadPt.y,
      pathIdx: bestPathIdx,
      seg: bestSeg,
      hp: tr.hp || Math.round(st.maxHp * 0.7),
      maxHp: tr.hp || Math.round(st.maxHp * 0.7),
      shield: uType === 'trapped_camp' ? Math.round((tr.hp || 420) * 0.35) : 0,
      blockCap: uType === 'trapped_camp' ? 2 : 0,
      armor: uType === 'trapped_camp' ? 0.32 : 0.1,
      dmg: tr.dmg || st.dmg * (uType === 'wooden_ox' ? 3.2 : uType === 'boulder' ? 2.4 : 1.15),
      speed: uType === 'boulder' ? 165 : uType === 'wooden_ox' ? 105 : 140,
      life: tr.duration || (uType === 'trapped_camp' ? 18 : uType === 'phantom' ? 9 : 10),
      maxLife: tr.duration || (uType === 'trapped_camp' ? 18 : uType === 'phantom' ? 9 : 10),
      atkCd: 0.25,
      hitIds: new Set(),
      blocking: [],
      rot: 0,
      dead: false,
    };
    this.summons.push(summon);
    this.vfx.spawnRing(summon.x, summon.y, 42, tower.gen.ultColor || '#fde047', 0.38, 4);
  }

  updateSummons(dt) {
    for (let i = this.summons.length - 1; i >= 0; i--) {
      const s = this.summons[i];
      s.life -= dt;
      if (s.dead || s.hp <= 0 || s.life <= 0) {
        this.releaseAllBlocked(s);
        this.summons.splice(i, 1);
        continue;
      }

      if (s.unitType === 'wooden_ox') {
        // March backward along path; explode on contact or end
        const path = this.map?.paths[s.pathIdx];
        if (path && s.seg >= 0) {
          const tx = path[s.seg][0] * BASE_W;
          const ty = path[s.seg][1] * BASE_H;
          const dx = tx - s.x;
          const dy = ty - s.y;
          const dist = Math.hypot(dx, dy);
          if (dist <= s.speed * dt) {
            s.x = tx;
            s.y = ty;
            s.seg--;
          } else {
            s.x += (dx / dist) * s.speed * dt;
            s.y += (dy / dist) * s.speed * dt;
          }
        } else {
          s.dead = true;
        }
        const hit = this.enemies.find((e) => !e.dead && !e.charmTimer && Math.hypot(e.x - s.x, e.y - s.y) <= 34);
        if (hit) {
          s.dead = true;
          this.vfx.spawnShockwave(s.x, s.y, 92, '#fb923c', 0.48, 7, false);
          this.vfx.spawnParticles(s.x, s.y, 20, '#f97316', { speed: 165, upward: 45, size: 5.5, life: 0.5 });
          this.damageArea(s.x, s.y, 92, s.dmg, 'aoe', { id: 'wooden_ox', vfx: 'fire', _tower: s.ownerTower }, { burn: 22, stun: 0.5 });
          audio.playBlockClash?.();
        }
      } else if (s.unitType === 'boulder') {
        s.rot -= dt * 8;
        const path = this.map?.paths[s.pathIdx];
        if (path && s.seg >= 0) {
          const tx = path[s.seg][0] * BASE_W;
          const ty = path[s.seg][1] * BASE_H;
          const dx = tx - s.x;
          const dy = ty - s.y;
          const dist = Math.hypot(dx, dy);
          if (dist <= s.speed * dt) {
            s.x = tx;
            s.y = ty;
            s.seg--;
          } else {
            s.x += (dx / dist) * s.speed * dt;
            s.y += (dy / dist) * s.speed * dt;
          }
        } else {
          s.dead = true;
        }
        for (const e of this.enemies) {
          if (e.dead || e.charmTimer > 0 || s.hitIds.has(e.uid)) continue;
          if (Math.hypot(e.x - s.x, e.y - s.y) <= 38) {
            s.hitIds.add(e.uid);
            this.knockbackEnemy(e, 46);
            this.applyDamage(e, s.dmg, 'phys', { id: 'boulder', _tower: s.ownerTower }, { stun: 0.7 });
          }
        }
      } else if (s.unitType === 'trapped_camp') {
        s.atkCd -= dt;
        if (s.atkCd <= 0 && s.blocking.length > 0) {
          s.atkCd = 0.95;
          const tg = s.blocking.find((e) => !e.dead);
          if (tg) {
            this.vfx.spawnSlash(s.x, s.y, Math.atan2(tg.y - s.y, tg.x - s.x), 42, '#f87171', 8, 0.2);
            this.applyDamage(tg, s.dmg, 'phys', { id: 'trapped_camp', _tower: s.ownerTower });
          }
        }
      } else if (s.unitType === 'phantom') {
        const tg = this.enemies
          .filter((e) => !e.dead && !e.charmTimer)
          .sort((a, b) => Math.hypot(a.x - s.x, a.y - s.y) - Math.hypot(b.x - s.x, b.y - s.y))[0];
        if (tg) {
          const dx = tg.x - s.x;
          const dy = tg.y - s.y;
          const dist = Math.hypot(dx, dy);
          if (dist > 28) {
            s.x += (dx / dist) * s.speed * dt;
            s.y += (dy / dist) * s.speed * dt;
          } else {
            s.atkCd -= dt;
            if (s.atkCd <= 0) {
              s.atkCd = 0.52;
              this.vfx.spawnSlash(s.x, s.y, Math.atan2(dy, dx), 34, '#c084fc', 7, 0.18);
              this.applyDamage(tg, s.dmg, 'mag', { id: 'phantom', _tower: s.ownerTower });
            }
          }
        }
      }
    }
  }

  // ==================== Boss Skills ====================
  updateBossSkill(boss, dt) {
    if (!boss.def.boss || boss.dead) return;
    boss.bossSkillTimer -= dt;
    if (boss.bossSkillTimer > 0) return;
    boss.bossSkillTimer = 10.5 + Math.random() * 2.5;
    const skill = boss.def.bossSkill;
    audio.playBossSkill?.();

    const bAtk = boss.atkScale || 1;
    if (skill === 'red_hare_charge') {
      audio.playNamedSfx?.('bridge_roar', 0.78);
      this.vfx.addShake(11);
      this.vfx.spawnShockwave(boss.x, boss.y, 155, '#ef4444', 0.55, 9, true);
      this.vfx.spawnCalligraphy(boss.x, boss.y - 68, '赤兔奔襲！', '#fecaca', '#7f1d1d', 30, 1.15);
      this.releaseAllBlockedEnemy(boss);
      for (const t of this.towers) {
        if (t.gen.role === 'vanguard' && t.respawnTimer <= 0 && Math.hypot(t.x - boss.x, t.y - boss.y) <= 155) {
          t.stunTimer = Math.max(t.stunTimer, 2.0);
          this.damageVanguard(t, (boss.def.meleeDmg || 55) * 1.45 * bAtk);
        }
      }
    } else if (skill === 'cleave_roar') {
      this.vfx.addShake(8);
      this.vfx.spawnSlash(boss.x, boss.y, boss.facing === 1 ? 0 : Math.PI, 105, '#f97316', 18, 0.35);
      this.vfx.spawnCalligraphy(boss.x, boss.y - 66, '碎甲重斬！', '#fdba74', '#7c2d12', 28, 1.0);
      for (const t of this.towers) {
        if (t.gen.role === 'vanguard' && t.respawnTimer <= 0 && Math.hypot(t.x - boss.x, t.y - boss.y) <= 115) {
          t.armorShred = 0.25;
          t.shredTimer = 4.5;
          this.damageVanguard(t, (boss.def.meleeDmg || 48) * 2.1 * bAtk);
        }
      }
    } else if (skill === 'unyielding_shield') {
      boss.shield = Math.max(boss.shield || 0, Math.round(boss.maxHp * 0.16));
      this.vfx.spawnRing(boss.x, boss.y, 118, '#60a5fa', 0.52, 7);
      this.vfx.spawnCalligraphy(boss.x, boss.y - 66, '剛烈護體！', '#bfdbfe', '#1e3a8a', 28, 1.05);
      for (const t of this.towers) {
        if (t.gen.role === 'vanguard' && t.respawnTimer <= 0 && Math.hypot(t.x - boss.x, t.y - boss.y) <= 120) {
          this.damageVanguard(t, (boss.def.meleeDmg || 42) * 1.1 * bAtk);
        }
      }
    } else if (skill === 'tiger_leopard_rush') {
      audio.playNamedSfx?.('cavalry_charge', 0.8);
      this.vfx.spawnShockwave(boss.x, boss.y, 145, '#60a5fa', 0.5, 7, false);
      this.vfx.spawnCalligraphy(boss.x, boss.y - 66, '虎豹突擊！', '#bae6fd', '#1e3a8a', 29, 1.15);
      for (let k = 0; k < 2; k++) {
        this.spawnEnemy('iron_cavalry', boss.pathIdx, Math.max(1, this.waveIndex * 0.12 + 0.9), 1.08, boss.x + (k ? -18 : 18), boss.y + (k ? 10 : -10), boss.seg, bAtk);
      }
      boss.hasteTimer = 5.0;
    } else if (skill === 'iron_chain_formation') {
      audio.playNamedSfx?.('naval_horn', 0.78);
      this.vfx.spawnRing(boss.x, boss.y, 220, '#93c5fd', 0.65, 6);
      this.vfx.spawnCalligraphy(boss.x, boss.y - 66, '鐵索連陣！', '#dbeafe', '#1e3a8a', 29, 1.15);
      for (const e of this.getEnemiesInRadius(boss.x, boss.y, 220)) {
        e.buffArmorTimer = 5.5;
      }
    } else if (skill === 'wei_emperor_decree') {
      this.vfx.spawnScreenFlash('#3b82f6', 0.16, 0.4);
      this.vfx.spawnCalligraphy(boss.x, boss.y - 66, '魏武號令！', '#93c5fd', '#172554', 32, 1.25);
      for (const e of this.enemies) {
        if (!e.dead && !e.charmTimer) {
          e.shield = Math.max(e.shield || 0, Math.round(e.maxHp * 0.12));
          e.hasteTimer = 5.0;
        }
      }
    } else if (skill === 'boulder_bombard') {
      const candidates = this.towers.filter((t) => t.sealedClicks <= 0);
      if (candidates.length > 0) {
        const tg = candidates[Math.floor(Math.random() * candidates.length)];
        tg.sealedClicks = 2;
        tg.sealType = 'rock';
        tg.sealedTimer = 8.0;
        this.vfx.spawnRockDebris(tg.homeX, tg.homeY - 10, 12);
        this.vfx.spawnCalligraphy(tg.homeX, tg.homeY - 58, '落石封陣！', '#e7e5e4', '#44403c', 26, 1.2);
        this.hooks.onBossAlert?.({ title: `${boss.def.name} 巨石壓封了 ${tg.gen.name}！（點擊 2 次碎石）` });
      }
    } else if (skill === 'dark_seal_fog') {
      audio.playNamedSfx?.('sima_arrive', 0.85);
      const candidates = this.towers.filter((t) => t.sealedClicks <= 0);
      if (candidates.length > 0) {
        candidates.sort((a, b) => {
          const sa = this.getEffectiveStats(a);
          const sb = this.getEffectiveStats(b);
          return sb.dmg * sb.rate - sa.dmg * sa.rate;
        });
        const tg = candidates[0];
        tg.sealedClicks = 3;
        tg.sealType = 'fog';
        tg.sealedTimer = 7.0;
        this.vfx.spawnRing(tg.homeX, tg.homeY, 85, '#7c3aed', 0.6, 6);
        this.vfx.spawnCalligraphy(tg.homeX, tg.homeY - 58, '陰謀暗封！', '#ddd6fe', '#2e1065', 26, 1.2);
        this.hooks.onBossAlert?.({ title: `${boss.def.name} 迷霧封印了 ${tg.gen.name}！（點擊 3 次驅散）` });
      }
    }
  }

  damageVanguard(tower, rawDmg) {
    if (!tower || tower.respawnTimer > 0) return;
    tower.lastHitTime = this.time;
    const st = this.getEffectiveStats(tower);
    let dmg = Math.max(4, Math.round(rawDmg * (1 - st.armor) * st.dmgTakenMult));
    const totalHit = dmg;
    if (tower.shield > 0) {
      const ab = Math.min(tower.shield, dmg);
      tower.shield -= ab;
      dmg -= ab;
    }
    tower.hp -= dmg;
    this.vfx.spawnParticles(tower.x, tower.y - 10, 4, '#fca5a5', { speed: 75, size: 3, life: 0.3 });

    // Heavy single hit indicator on vanguard
    if (totalHit >= tower.maxHp * 0.08) {
      this.vfx.spawnText(tower.x, tower.y - 62, `-${totalHit}`, '#f87171', 19, 0.85);
    }

    if (tower.hp <= 0) {
      tower.hp = 0;
      tower.shield = 0;
      this.releaseAllBlocked(tower);
      tower.respawnTotal = Math.max(
        2,
        (tower.gen.respawnSec || 8) * (this.metaMods.vanguardRespawnMult || 1) * (this.decreeMod.respawnMult || 1)
      );
      tower.respawnTimer = tower.respawnTotal;
      tower.x = tower.homeX;
      tower.y = tower.homeY;
      this.vfx.spawnCalligraphy(tower.homeX, tower.homeY - 40, '暫退重整', '#fca5a5', '#450a0a', 22, 1.0);
      this.vfx.spawnInkSplash(tower.x, tower.y, 1.0, 'rgba(127, 29, 29, 0.45)');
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
    } else {
      // Keep HUD smooth during pause if needed, never freeze rendering
      this.time += rawDt * 0.15; // subtle breathing glow on pause
    }
    this.render();
    if (typeof requestAnimationFrame === 'function') {
      this.rafId = requestAnimationFrame((n) => this.loop(n));
    }
  }

  update(dt) {
    this.time += dt;

    // Micro-hitstop: shake & particles keep ticking slightly, combat pauses cleanly
    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      this.vfx.shake = Math.max(0, this.vfx.shake - dt * 16);
      return;
    }

    if (this.rallyTimer > 0) this.rallyTimer = Math.max(0, this.rallyTimer - dt);
    for (const s of Object.values(this.stratagems)) {
      if (s.cd > 0) s.cd = Math.max(0, s.cd - dt);
    }

    // Wait for manual Wave 1 start!
    if (!this.waitingForFirstWave) {
      if (this.spawnQueue.length > 0) {
        for (let i = this.spawnQueue.length - 1; i >= 0; i--) {
          const q = this.spawnQueue[i];
          q.time -= dt;
          if (q.time <= 0) {
            this.spawnEnemy(q.type, q.pathIdx, q.hpScale, q.spdScale, null, null, 0, q.atkScale);
            this.spawnQueue.splice(i, 1);
          }
        }
      } else if (this.enemies.length === 0) {
        if (this.waveInProgress) {
          this.handleWaveClear();
          if (!this.running || this.decreePending) return;
        } else if (this.isEndless || this.waveIndex < this.waves.length - 1) {
          this.waveCooldown -= dt;
          if (this.waveCooldown <= 0) {
            this.launchNextWave();
          }
        }
      }
    }

    this.updateGimmicks(dt);
    this.updateZones(dt);
    this.updateEnemyAuras(dt);
    this.updateEnemies(dt);
    if (!this.running) return;
    this.updateSummons(dt);
    this.updateBlockingAndMelee(dt);
    this.updateTowers(dt);
    this.updateProjectiles(dt);
    this.updateCombos(dt);
    this.vfx.update(dt);

    if (!this._hudTick || this.time - this._hudTick > 0.14) {
      this._hudTick = this.time;
      this.emitHud();
    }
  }

  updateZones(dt) {
    for (let i = this.vfx.zones.length - 1; i >= 0; i--) {
      const z = this.vfx.zones[i];
      z.life -= dt;
      z.tick += dt;
      if (z.tick >= 0.35) {
        z.tick = 0;
        const hits = this.getEnemiesInRadius(z.x, z.y, z.radius);
        for (const e of hits) {
          if (z.dps > 0) {
            this.applyDamage(e, z.dps * 0.35, 'mag', { id: z.type === 'fire' ? 'strat_fire' : 'zone_poison', vfx: z.type === 'fire' ? 'fire' : '' });
          }
          if (z.slow > 0) {
            e.slowAmt = Math.max(e.slowAmt, z.slow);
            e.slowTimer = Math.max(e.slowTimer, 0.85);
          }
        }
      }
      if (z.life <= 0) this.vfx.zones.splice(i, 1);
    }
  }

  updateEnemyAuras(dt) {
    for (const e of this.enemies) {
      e.auraSpeed = 1;
      e.auraMagRes = 0;
    }
    for (const e of this.enemies) {
      if (e.dead || e.charmTimer > 0) continue;
      if (e.def.auraSpeed || e.def.auraMagRes) {
        for (const other of this.enemies) {
          if (other !== e && !other.dead && !other.charmTimer && Math.hypot(other.x - e.x, other.y - e.y) <= 135) {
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
            if (!other.dead && !other.charmTimer && other.hp < other.maxHp && Math.hypot(other.x - e.x, other.y - e.y) <= 105) {
              other.hp = Math.min(other.maxHp, other.hp + other.maxHp * 0.08);
              this.vfx.spawnBeam(e.x, e.y - 10, other.x, other.y - 10, '#4ade80', 3, 0.25);
            }
          }
        }
      }
    }
  }

  updateEnemies(dt) {
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (e.dead) {
        this.enemies.splice(i, 1);
        continue;
      }

      if (e.hitFlash > 0) e.hitFlash -= dt;
      if (e.hasteTimer > 0) e.hasteTimer -= dt;
      if (e.buffArmorTimer > 0) e.buffArmorTimer -= dt;
      if (e.shredTimer > 0) {
        e.shredTimer -= dt;
        if (e.shredTimer <= 0) e.armorShred = 0;
      }
      if (e.slowTimer > 0) {
        e.slowTimer -= dt;
        if (e.slowTimer <= 0) e.slowAmt = 0;
      }

      // DoT ticks
      let diedToFire = false;
      if (e.burnTimer > 0) {
        e.burnTimer -= dt;
        const windBonus = this.map?.gimmick?.id === 'iron_chains_wind' && this.gimmickState.windActive ? 1.45 : 1;
        e.hp -= e.burnDps * windBonus * dt;
        if (e.hp <= 0) diedToFire = true;
        if (Math.random() < 0.24) this.vfx.spawnParticles(e.x, e.y - 12, 1, '#fb923c', { speed: 24, upward: 30, size: 3, life: 0.3 });
      }
      if (e.poisonTimer > 0) {
        e.poisonTimer -= dt;
        e.hp -= e.poisonDps * dt;
        if (Math.random() < 0.2) this.vfx.spawnParticles(e.x, e.y - 12, 1, '#4ade80', { speed: 20, upward: 25, size: 3, life: 0.35 });
      }
      if (e.bleedTimer > 0) {
        e.bleedTimer -= dt;
        e.hp -= e.bleedDps * dt;
        if (Math.random() < 0.22) this.vfx.spawnParticles(e.x, e.y - 10, 1, '#ef4444', { speed: 28, upward: 12, size: 2.6, life: 0.28 });
      }
      if (e.hp <= 0) {
        this.killEnemy(e, null, 0, diedToFire);
        this.enemies.splice(i, 1);
        continue;
      }

      // Boss special skill timer
      if (e.def.boss) this.updateBossSkill(e, dt);

      // Freeze / stun lock movement
      if (e.freezeTimer > 0) {
        e.freezeTimer -= dt;
        continue;
      }
      if (e.stunTimer > 0) {
        e.stunTimer -= dt;
        continue;
      }

      // Charmed enemy: walks back toward spawn & fights nearby enemies!
      if (e.charmTimer > 0) {
        e.charmTimer -= dt;
        e.charmAtkCd = (e.charmAtkCd || 0) - dt;
        const foe = this.enemies.find((o) => o !== e && !o.dead && !o.charmTimer && Math.hypot(o.x - e.x, o.y - e.y) <= 58);
        if (foe) {
          e.facing = foe.x >= e.x ? 1 : -1;
          if (e.charmAtkCd <= 0) {
            e.charmAtkCd = 0.72;
            const cDmg = Math.max(24, (e.def.meleeDmg || 22) * 1.45 * (e.atkScale || 1));
            this.vfx.spawnSlash(e.x, e.y, Math.atan2(foe.y - e.y, foe.x - e.x), 30, '#f472b6', 6, 0.16);
            this.applyDamage(foe, cDmg, 'phys', { id: 'charm_ally' });
          }
          continue;
        }
        // Otherwise march backward along path
        const path = this.map.paths[e.pathIdx];
        if (path && e.seg >= 0) {
          const prevPt = path[e.seg];
          const tx = prevPt[0] * BASE_W;
          const ty = prevPt[1] * BASE_H;
          const dx = tx - e.x;
          const dy = ty - e.y;
          const dist = Math.hypot(dx, dy);
          const spd = e.baseSpeed * 0.9;
          if (dx !== 0) e.facing = dx >= 0 ? 1 : -1;
          if (dist <= spd * dt) {
            e.x = tx;
            e.y = ty;
            if (e.seg > 0) e.seg--;
          } else {
            e.x += (dx / dist) * spd * dt;
            e.y += (dy / dist) * spd * dt;
          }
        }
        continue;
      }

      // Ranged enemy harassment (archer / shaman / yellow_priestess) while marching or stopped
      if (e.def.id === 'archer' || e.def.id === 'shaman' || e.def.id === 'yellow_priestess') {
        e.rangedCd = (e.rangedCd ?? 1.6) - dt;
        if (e.rangedCd <= 0) {
          let closestV = null;
          let closestD = 180;
          for (const t of this.towers) {
            if (t.gen.role !== 'vanguard' || t.respawnTimer > 0 || t.sealedClicks > 0) continue;
            const d = Math.hypot(t.x - e.x, t.y - e.y);
            if (d <= closestD) {
              closestD = d;
              closestV = t;
            }
          }
          if (closestV) {
            e.rangedCd = 2.2;
            const isArrow = e.def.id === 'archer';
            this.projectiles.push({
              isEnemy: true,
              x: e.x,
              y: e.y - 18,
              tx: closestV.x,
              ty: closestV.y - 16,
              targetTower: closestV,
              speed: isArrow ? 410 : 330,
              dmg: 0.52 * (e.def.meleeDmg || 28) * (e.atkScale || 1),
              color: isArrow ? '#fb7185' : '#c084fc',
              style: isArrow ? 'enemy_arrow' : 'enemy_orb',
              ang: Math.atan2(closestV.y - e.y, closestV.x - e.x),
            });
          } else {
            e.rangedCd = 0.25;
          }
        }
      }

      // Blocked enemies fight their blocker instead of marching
      if (e.blockedBy) continue;

      const berserkMult = e.def.berserk && e.hp < e.maxHp * 0.5 ? 1.42 : 1;
      const hasteMult = e.hasteTimer > 0 ? 1.35 : 1;
      const spd = e.baseSpeed * e.auraSpeed * berserkMult * hasteMult * (1 - e.slowAmt);
      const path = this.map.paths[e.pathIdx];
      const nextPt = path[e.seg + 1];
      if (!nextPt) {
        this.releaseAllBlockedEnemy(e);
        if (e.def.leak > 0) {
          this.lives = Math.max(0, this.lives - e.def.leak);
          this.vfx.addShake(8);
          this.vfx.spawnText(e.x, e.y - 26, `-${e.def.leak} 城防`, '#fca5a5', 21, 1.0);
          audio.playLeak();
        }
        this.enemies.splice(i, 1);
        if (this.lives <= 0) {
          this.triggerDefeat();
          return;
        }
        continue;
      }

      const prevPt = path[e.seg];
      const sx0 = prevPt[0] * BASE_W;
      const sy0 = prevPt[1] * BASE_H;
      const nx0 = nextPt[0] * BASE_W;
      const ny0 = nextPt[1] * BASE_H;
      const sdx = nx0 - sx0;
      const sdy = ny0 - sy0;
      const slen = Math.hypot(sdx, sdy) || 1;
      const normX = -sdy / slen;
      const normY = sdx / slen;
      const wobble = Math.sin(this.time * 2.5 + e.bobSeed) * 2.0;

      const tx = nx0 + normX * (e.laneOffset + wobble);
      const ty = ny0 + normY * (e.laneOffset + wobble);
      const dx = tx - e.x;
      const dy = ty - e.y;
      const dist = Math.hypot(dx, dy);

      if (dx !== 0) e.facing = dx >= 0 ? 1 : -1;
      if (dist <= spd * dt + 1) {
        e.x = tx;
        e.y = ty;
        e.seg++;
      } else {
        e.x += (dx / dist) * spd * dt;
        e.y += (dy / dist) * spd * dt;
      }
      e.progress += spd * dt;
    }

    // Soft organic crowd separation for unblocked nearby enemies
    const len = this.enemies.length;
    if (len > 1 && len <= 75) {
      for (let i = 0; i < len; i++) {
        const a = this.enemies[i];
        if (a.dead || a.blockedBy || a.def.boss) continue;
        for (let j = i + 1; j < len; j++) {
          const b = this.enemies[j];
          if (b.dead || b.blockedBy || b.def.boss) continue;
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const d = Math.hypot(dx, dy);
          if (d > 0.1 && d < 18) {
            const push = (18 - d) * 0.12;
            const ux = dx / d;
            const uy = dy / d;
            a.x -= ux * push;
            a.y -= uy * push;
            b.x += ux * push;
            b.y += uy * push;
          }
        }
      }
    }
  }

  updateBlockingAndMelee(dt) {
    const blockers = [
      ...this.towers.filter((t) => t.gen.role === 'vanguard'),
      ...this.summons.filter((s) => s.unitType === 'trapped_camp' && !s.dead),
    ];

    // Prune stale links
    for (const b of blockers) {
      if (!Array.isArray(b.blocking)) b.blocking = [];
      const isDown = (b.respawnTimer || 0) > 0 || (b.sealedClicks || 0) > 0 || b.hp <= 0 || b.dead;
      if (isDown) {
        this.releaseAllBlocked(b);
        continue;
      }
      b.blocking = b.blocking.filter((e) => {
        const valid = !e.dead && !e.charmTimer && e.blockedBy === b && Math.hypot(e.x - b.x, e.y - b.y) <= 84;
        if (!valid && e.blockedBy === b) e.blockedBy = null;
        return valid;
      });
    }

    // Intercept unblocked enemies near active blockers
    for (const e of this.enemies) {
      if (e.dead || e.charmTimer > 0 || e.blockedBy) continue;
      const eCost = e.def.blockCost || 1;
      const isBoss = Boolean(e.def.boss || eCost >= 99);

      let chosen = null;
      let bestDist = 58;
      for (const b of blockers) {
        if ((b.respawnTimer || 0) > 0 || (b.sealedClicks || 0) > 0 || (b.stunTimer || 0) > 0 || b.hp <= 0) continue;
        const cap = b.gen ? this.getEffectiveStats(b).blockCap : (b.blockCap || 2);
        const used = b.blocking.reduce((s, o) => s + (o.def.boss ? cap : (o.def.blockCost || 1)), 0);
        const canFit = isBoss
          ? (b.blocking.length === 0 || (used < cap && !b.blocking.some((o) => o.def.boss)))
          : (used + eCost <= cap || (b.blocking.length === 0 && !b.blocking.some((o) => o.def.boss)));
        if (!canFit) continue;
        const d = Math.hypot(e.x - b.x, e.y - b.y);
        if (d < bestDist) {
          bestDist = d;
          chosen = b;
        }
      }
      if (chosen) {
        e.blockedBy = chosen;
        chosen.blocking.push(e);
      }
    }

    // Arrange blocked enemies organically in semicircle & process enemy melee swings
    for (const b of blockers) {
      if (b.blocking.length === 0) continue;
      const cnt = b.blocking.length;
      b.blocking.forEach((e, idx) => {
        const angle = cnt === 1 ? Math.PI : Math.PI * (0.68 + (0.64 * idx) / Math.max(1, cnt - 1));
        const faceSign = b.facing === -1 ? 1 : -1;
        const tx = b.x + Math.cos(angle) * 26 * faceSign;
        const ty = b.y + Math.sin(angle) * 16;
        e.x += (tx - e.x) * Math.min(1, dt * 10);
        e.y += (ty - e.y) * Math.min(1, dt * 10);
        e.facing = b.x >= e.x ? 1 : -1;

        if (e.freezeTimer > 0 || e.stunTimer > 0 || (e.def.meleeDmg || 0) <= 0) return;
        e.meleeCd = (e.meleeCd || 0.3) - dt;
        if (e.meleeCd <= 0) {
          e.meleeCd = 1 / (e.def.meleeRate || 1.0);
          const dmg = (e.def.meleeDmg || 18) * (e.atkScale || 1);
          this.vfx.spawnParticles((e.x + b.x) / 2, (e.y + b.y) / 2 - 8, 5, '#fef08a', { speed: 105, size: 2.8, life: 0.25 });
          audio.playBlockClash?.();
          if (b.gen) {
            this.damageVanguard(b, dmg);
          } else {
            let rem = Math.round(dmg * (1 - (b.armor || 0.25)));
            if (b.shield > 0) {
              const ab = Math.min(b.shield, rem);
              b.shield -= ab;
              rem -= ab;
            }
            b.hp -= rem;
          }
        }
      });
    }
  }

  updateTowers(dt) {
    for (const t of this.towers) {
      if (t.anim > 0) t.anim = Math.max(0, t.anim - dt * 3.8);
      if (t.ultGlow > 0) t.ultGlow = Math.max(0, t.ultGlow - dt * 1.4);
      if (t.shredTimer > 0) {
        t.shredTimer -= dt;
        if (t.shredTimer <= 0) t.armorShred = 0;
      }

      // Boss seal countdown
      if (t.sealedClicks > 0) {
        t.sealedTimer -= dt;
        if (t.sealedTimer <= 0) {
          t.sealedClicks = 0;
          t.sealType = null;
          this.vfx.spawnParticles(t.homeX, t.homeY - 14, 14, '#cbd5e1', { speed: 110, life: 0.4 });
        } else {
          continue;
        }
      }

      // Vanguard respawn recovery & rally movement
      if (t.gen.role === 'vanguard') {
        if (t.respawnTimer > 0) {
          t.respawnTimer -= dt;
          if (t.respawnTimer <= 0) {
            t.respawnTimer = 0;
            const st = this.getEffectiveStats(t);
            t.maxHp = st.maxHp;
            t.hp = st.maxHp;
            t.shield = 0;
            t.lastHitTime = -10;
            t.x = t.rallyX;
            t.y = t.rallyY;
            this.vfx.spawnShockwave(t.x, t.y, 78, FACTIONS[t.gen.faction].light, 0.45, 5, false);
            this.vfx.spawnCalligraphy(t.x, t.y - 48, '重返戰線！', '#fef08a', '#1c1917', 22, 0.9);
            audio.playBuild();
          }
          continue;
        }

        // Out-of-combat regen strictly after 3.0s since last hit AND not blocking
        if (t.blocking.length === 0 && (this.time - (t.lastHitTime ?? -10)) >= 3.0 && t.hp < t.maxHp) {
          t.hp = Math.min(t.maxHp, t.hp + t.maxHp * 0.035 * dt);
        }

        if (t.stunTimer > 0) {
          t.stunTimer -= dt;
          continue;
        }

        // Move back toward rally point when idle
        if (t.blocking.length === 0) {
          const dx = t.rallyX - t.x;
          const dy = t.rallyY - t.y;
          const dist = Math.hypot(dx, dy);
          if (dist > 2) {
            const step = Math.min(dist, 210 * dt);
            t.x += (dx / dist) * step;
            t.y += (dy / dist) * step;
            if (Math.abs(dx) > 0.5) t.facing = dx >= 0 ? 1 : -1;
          }
        }
      }

      // Trait: summon
      if (t.gen.trait?.type === 'summon') {
        t.summonTimer -= dt;
        if (t.summonTimer <= 0 && !this.waitingForFirstWave && (this.enemies.length > 0 || t.gen.trait.unitType === 'trapped_camp')) {
          t.summonTimer = t.gen.trait.interval || 9.5;
          this.spawnSummon(t);
        }
      }

      // Trait: healer_ally
      if (t.gen.trait?.type === 'healer_ally') {
        t.healAllyTimer -= dt;
        if (t.healAllyTimer <= 0) {
          t.healAllyTimer = t.gen.trait.interval || 2.2;
          const allies = this.towers.filter(
            (a) => a.gen.role === 'vanguard' && a.respawnTimer <= 0 && Math.hypot(a.x - t.homeX, a.y - t.homeY) <= t.gen.range * 1.45
          );
          const needHeal = allies.sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
          if (needHeal && (needHeal.hp < needHeal.maxHp || (t.gen.trait.shieldAmt || 0) > 0)) {
            const healAmt = Math.round(needHeal.maxHp * (t.gen.trait.healPct || 0.14));
            needHeal.hp = Math.min(needHeal.maxHp, needHeal.hp + healAmt);
            if (t.gen.trait.shieldAmt) {
              needHeal.shield = Math.min(Math.round(needHeal.maxHp * 0.5), (needHeal.shield || 0) + t.gen.trait.shieldAmt);
            }
            this.vfx.spawnBeam(t.homeX, t.homeY - 22, needHeal.x, needHeal.y - 16, '#4ade80', 6, 0.36);
            this.vfx.spawnRing(needHeal.x, needHeal.y, 44, '#86efac', 0.38, 3.5);
            if (healAmt > 0) this.vfx.spawnText(needHeal.x, needHeal.y - 38, `+${healAmt}`, '#86efac', 13, 0.65);
          }
        }
      }

      const stats = this.getEffectiveStats(t);

      // Auto-ult trigger
      if (this.autoUlt && t.rage >= t.gen.maxRage) {
        const hasTarget = this.findBestTarget(t, Math.max(stats.range * 1.15, t.gen.ultRadius));
        if (hasTarget) {
          this.triggerUltimate(t.slotId);
          continue;
        }
      }

      t.cd -= dt;
      if (t.cd > 0) continue;

      let target = null;
      if (t.gen.role === 'vanguard' && t.blocking.length > 0) {
        target = t.blocking.find((e) => !e.dead && !e.charmTimer) || null;
      }
      if (!target) {
        target = this.findBestTarget(t, t.gen.role === 'vanguard' ? Math.max(68, stats.range * 0.68) : stats.range);
      }
      if (!target) {
        t.cd = 0.08;
        continue;
      }

      t.cd = 1 / Math.max(0.2, stats.rate);
      t.facing = target.x >= t.x ? 1 : -1;
      t.anim = 1;
      const ang = Math.atan2(target.y - t.y, target.x - t.x);
      t.animDirX = Math.cos(ang);
      t.animDirY = Math.sin(ang);

      t.rage = Math.min(t.gen.maxRage, t.rage + (6.8 + (t.level - 1) * 1.2) * stats.rageGainMult);
      audio.playAttack(t.gen.role, t.gen.vfx, t.gen.id);
      this.performAttack(t, target, stats);
    }
  }

  performAttack(tower, target, stats) {
    const g = tower.gen;
    const src = {
      ...g,
      _tower: tower,
      armorShred: Math.max(g.armorShred || 0, stats.armorShred),
      burn: Math.max(g.burn || 0, stats.treasure?.burn || 0),
      slow: Math.max(g.slow || 0, stats.treasure?.slow || 0),
    };
    const extra = { _towerStats: stats };
    const color = g.ultColor || FACTIONS[g.faction].light;

    // Trait: shuttle (dash-slash cluster + bleed!)
    if (g.role === 'vanguard' && g.trait?.type === 'shuttle') {
      const hits = this.getEnemiesInRadius(tower.x, tower.y, Math.max(96, stats.range * 0.85))
        .filter((e) => !e.charmTimer)
        .slice(0, g.trait.hits || 3);
      if (hits.length > 0) {
        let px = tower.x;
        let py = tower.y;
        hits.forEach((e) => {
          this.vfx.spawnBeam(px, py - 12, e.x, e.y - 12, color, 5, 0.22);
          this.vfx.spawnSlash(e.x, e.y, Math.atan2(e.y - py, e.x - px), 38, color, 9, 0.22);
          e.bleedDps = Math.max(e.bleedDps || 0, g.trait.bleedDps || 24);
          e.bleedTimer = Math.max(e.bleedTimer || 0, 3.0);
          this.applyDamage(e, stats.dmg * (hits.length > 1 ? 0.82 : 1), 'phys', src, extra);
          px = e.x;
          py = e.y;
        });
        return;
      }
    }

    if (g.role === 'vanguard') {
      const ang = Math.atan2(target.y - tower.y, target.x - tower.x);
      this.vfx.spawnSlash(tower.x, tower.y, ang, Math.min(72, Math.max(46, stats.range * 0.56)), color, 11 + tower.level * 2, 0.24);
      if (stats.aoe > 0) {
        this.damageArea(target.x, target.y, stats.aoe, stats.dmg, 'phys', src, extra);
      } else if (g.multi > 1) {
        const hits = this.getEnemiesInRadius(tower.x, tower.y, Math.max(85, stats.range * 0.72)).slice(0, g.multi);
        hits.forEach((e) => this.applyDamage(e, stats.dmg * 0.85, 'phys', src, extra));
      } else {
        this.applyDamage(target, stats.dmg, 'phys', src, extra);
      }
    } else if (g.role === 'strategist' && g.vfx === 'lightning') {
      const chain = [target];
      const maxChain = (g.multi || 1) + Math.round(this.decreeMod.lightningBounce || 0);
      if (maxChain > 1) {
        for (const e of this.enemies) {
          if (chain.length >= maxChain) break;
          if (!e.dead && !e.charmTimer && !chain.includes(e) && Math.hypot(e.x - target.x, e.y - target.y) <= 145) {
            chain.push(e);
          }
        }
      }
      let px = tower.homeX;
      let py = tower.homeY - 24;
      chain.forEach((e, idx) => {
        this.vfx.spawnBolt(px, py, e.x, e.y, color, idx === 0 ? 3.5 : 2.5, 0.22);
        this.applyDamage(e, stats.dmg * (idx === 0 ? 1 : 0.74), 'mag', src, extra);
        px = e.x;
        py = e.y;
      });
    } else {
      const count = g.role === 'archer' && g.multi > 1 ? g.multi : 1;
      const targets = [target];
      if (count > 1) {
        for (const e of this.enemies) {
          if (targets.length >= count) break;
          if (!e.dead && !e.charmTimer && e !== target && Math.hypot(e.x - tower.homeX, e.y - tower.homeY) <= stats.range) {
            targets.push(e);
          }
        }
      }
      targets.forEach((tg) => {
        this.projectiles.push({
          x: tower.homeX,
          y: tower.homeY - 22,
          tx: tg.x,
          ty: tg.y,
          target: tg,
          speed: g.role === 'archer' ? 580 : g.role === 'siege' ? 365 : 450,
          dmg: stats.dmg * (targets.length > 1 ? 0.78 : 1),
          dmgType: g.dmgType,
          aoe: stats.aoe,
          color,
          style: g.vfx,
          ang: Math.atan2(tg.y - tower.homeY, tg.x - tower.homeX),
          source: src,
          extra,
        });
      });
    }
  }

  updateProjectiles(dt) {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      if (p.isEnemy) {
        const tgt = p.targetTower;
        if (!tgt || tgt.respawnTimer > 0 || !this.towers.includes(tgt)) {
          this.projectiles.splice(i, 1);
          continue;
        }
        const tx = tgt.x;
        const ty = tgt.y - 16;
        p.tx = tx;
        p.ty = ty;
        const dx = tx - p.x;
        const dy = ty - p.y;
        const dist = Math.hypot(dx, dy);
        if (dist <= p.speed * dt + 10) {
          this.damageVanguard(tgt, p.dmg);
          const impactColor = p.style === 'enemy_orb' ? '#c084fc' : '#fb7185';
          this.vfx.spawnParticles(tx, ty, 6, impactColor, { speed: 95, size: 3.4, life: 0.34 });
          if (p.style === 'enemy_orb') {
            this.vfx.spawnRing(tx, ty, 20, '#9333ea', 0.24, 3);
          }
          this.projectiles.splice(i, 1);
        } else {
          p.x += (dx / dist) * p.speed * dt;
          p.y += (dy / dist) * p.speed * dt;
          p.ang = Math.atan2(dy, dx);
        }
        continue;
      }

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
          this.damageArea(tx, ty, p.aoe, p.dmg, p.dmgType, p.source, p.extra || {});
        } else if (p.target && !p.target.dead) {
          this.applyDamage(p.target, p.dmg, p.dmgType, p.source, p.extra || {});
          this.vfx.spawnParticles(tx, ty, 5, p.color, { speed: 80, size: 3, life: 0.3 });
        }
        this.projectiles.splice(i, 1);
      } else {
        p.x += (dx / dist) * p.speed * dt;
        p.y += (dy / dist) * p.speed * dt;
        p.ang = Math.atan2(dy, dx);
      }
    }
  }

  spawnEnemy(typeId, pathIdx, hpScale = 1, spdScale = 1, customX = null, customY = null, customSeg = 0, atkScale = null) {
    const def = ENEMIES[typeId] || ENEMIES.infantry;
    const path = this.map.paths[pathIdx] || this.map.paths[0];
    const start = path[0];
    const maxHp = Math.round(def.hp * hpScale);
    const resolvedAtkScale = atkScale ?? Math.max(1, Math.pow(hpScale, 0.8));
    const laneOffset = def.boss || def.scale >= 1.25 ? (Math.random() - 0.5) * 12 : (Math.random() - 0.5) * 34;

    this.enemies.push({
      uid: this.enemyUid++,
      def,
      pathIdx,
      seg: customSeg,
      x: customX !== null ? customX : start[0] * BASE_W,
      y: customY !== null ? customY : start[1] * BASE_H + laneOffset * 0.4,
      laneOffset,
      progress: customSeg * 100,
      hp: maxHp,
      maxHp,
      shield: 0,
      baseSpeed: def.speed * spdScale,
      atkScale: resolvedAtkScale,
      facing: 1,
      hitFlash: 0,
      slowAmt: 0,
      slowTimer: 0,
      freezeTimer: 0,
      burnDps: 0,
      burnTimer: 0,
      poisonDps: 0,
      poisonTimer: 0,
      bleedDps: 0,
      bleedTimer: 0,
      stunTimer: 0,
      charmTimer: 0,
      charmAtkCd: 0,
      armorShred: 0,
      shredTimer: 0,
      auraSpeed: 1,
      auraMagRes: 0,
      hasteTimer: 0,
      buffArmorTimer: 0,
      bountyGold: 0,
      healCd: 1.5,
      meleeCd: 0.25,
      bossSkillTimer: 6.0,
      blockedBy: null,
      dead: false,
      bobSeed: Math.random() * Math.PI * 2,
    });
  }

  // ==================== Rendering ====================
  render() {
    const ctx = this.ctx;
    if (!ctx) return;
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

    // Map gimmick underlay (bridge aura, iron chains, seven-star altar)
    this.drawGimmickUnderlay(ctx);

    // Subtle marching route indicator chevrons
    this.drawPathHints(ctx);

    // Persistent zones + ink splashes
    this.vfx.drawZones(ctx, this.time);

    // Empty tower/granary slots
    this.drawSlots(ctx);

    // Selected tower range & rally leash circle
    if (this.selectedSlotId) {
      const selTower = this.getTowerAtSlot(this.selectedSlotId);
      if (selTower) {
        const stats = this.getEffectiveStats(selTower);
        ctx.save();
        ctx.fillStyle = 'rgba(253, 224, 71, 0.08)';
        ctx.strokeStyle = 'rgba(253, 224, 71, 0.65)';
        ctx.lineWidth = 2;
        ctx.setLineDash?.([7, 5]);
        ctx.beginPath();
        ctx.arc(selTower.homeX, selTower.homeY, stats.range, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }

    // Active rally placement leash & live preview flag
    this.drawRallyOverlay(ctx);

    // Clickable spawn gate battle flag
    this.drawSpawnGateFlags(ctx);

    // Depth-sorted entities (granaries + summons + enemies + towers)
    const drawList = [];
    for (const gr of this.granaries) drawList.push({ y: gr.y, type: 'granary', obj: gr });
    for (const sm of this.summons) drawList.push({ y: sm.y, type: 'summon', obj: sm });
    for (const e of this.enemies) drawList.push({ y: e.y, type: 'enemy', obj: e });
    for (const t of this.towers) drawList.push({ y: t.y, type: 'tower', obj: t });
    drawList.sort((a, b) => a.y - b.y);

    for (const item of drawList) {
      if (item.type === 'granary') this.drawGranary(ctx, item.obj);
      else if (item.type === 'summon') this.drawSummon(ctx, item.obj);
      else if (item.type === 'enemy') this.drawEnemy(ctx, item.obj);
      else this.drawTower(ctx, item.obj);
    }

    // Projectiles
    this.drawProjectiles(ctx);

    // Foreground VFX + calligraphies
    this.vfx.drawForeground(ctx);

    // Stratagem targeting reticle
    if (this.aimingStratagem) {
      const s = this.stratagems[this.aimingStratagem];
      ctx.save();
      ctx.translate(this.pointerX, this.pointerY);
      ctx.fillStyle = this.aimingStratagem === 'fire' ? 'rgba(249,115,22,0.18)' : 'rgba(253,224,71,0.18)';
      ctx.strokeStyle = this.aimingStratagem === 'fire' ? '#fb923c' : '#fde047';
      ctx.lineWidth = 2.5;
      ctx.setLineDash?.([8, 5]);
      ctx.beginPath();
      ctx.arc(0, 0, s.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Tactical Pause warm ink vignette border
    if (this.paused && !this.decreePending) {
      ctx.save();
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.45)';
      ctx.lineWidth = 8;
      ctx.strokeRect(4, 4, BASE_W - 8, BASE_H - 8);
      ctx.restore();
    }

    ctx.restore();
  }

  drawGimmickUnderlay(ctx) {
    const gid = this.map?.gimmick?.id;
    if (!gid) return;

    if (gid === 'dangyang_bridge' && this.map.bridgeZone) {
      const bz = this.map.bridgeZone;
      const bx = bz.x <= 1.5 ? bz.x * BASE_W : bz.x;
      const by = bz.y <= 1.5 ? bz.y * BASE_H : bz.y;
      const br = (bz.r || 0.14) <= 1.5 ? (bz.r || 0.14) * BASE_W : bz.r;
      ctx.save();
      ctx.fillStyle = 'rgba(251, 191, 36, 0.09)';
      ctx.strokeStyle = 'rgba(253, 224, 71, 0.45)';
      ctx.lineWidth = 2.5;
      ctx.setLineDash?.([8, 6]);
      ctx.beginPath();
      ctx.arc(bx, by, br, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.font = '700 15px "Noto Serif TC", sans-serif';
      ctx.textAlign = 'center';
      ctx.strokeStyle = 'rgba(0,0,0,0.88)';
      ctx.lineWidth = 3.5;
      ctx.strokeText('當陽橋隘・阻擋+2', bx, by - br + 20);
      ctx.fillStyle = '#fef08a';
      ctx.fillText('當陽橋隘・阻擋+2', bx, by - br + 20);
      ctx.restore();
    } else if (gid === 'iron_chains_wind' && Array.isArray(this.map.chainNodes) && this.map.chainNodes.length >= 2) {
      const hot = this.gimmickState.windActive;
      ctx.save();
      ctx.strokeStyle = hot ? 'rgba(251, 146, 60, 0.72)' : 'rgba(148, 163, 184, 0.42)';
      ctx.lineWidth = hot ? 4 : 3;
      ctx.setLineDash?.([10, 6]);
      ctx.beginPath();
      this.map.chainNodes.forEach((n, i) => {
        const nx = n.x ?? n[0];
        const ny = n.y ?? n[1];
        const px = nx <= 1.5 ? nx * BASE_W : nx;
        const py = ny <= 1.5 ? ny * BASE_H : ny;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();
      ctx.restore();
    } else if (gid === 'seven_star_altar' && this.map.altarPos) {
      const ap = this.map.altarPos;
      const ax = ap.x <= 1.5 ? ap.x * BASE_W : ap.x;
      const ay = ap.y <= 1.5 ? ap.y * BASE_H : ap.y;
      const ar = (this.map.altarRadius || 0.085) <= 1.5 ? (this.map.altarRadius || 0.085) * BASE_W : this.map.altarRadius;
      const pct = clamp((this.gimmickState.charge || 0) / 100, 0, 1);

      ctx.save();
      ctx.translate(ax, ay);
      ctx.fillStyle = this.gimmickState.contested ? 'rgba(239, 68, 68, 0.16)' : 'rgba(253, 224, 71, 0.1)';
      ctx.strokeStyle = this.gimmickState.contested ? '#ef4444' : 'rgba(253, 224, 71, 0.65)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, ar, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Charge arc
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(0, 0, ar + 5, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * pct);
      ctx.stroke();

      // 7 star lamps
      const lit = Math.floor(pct * 7);
      for (let i = 0; i < 7; i++) {
        const ang = -Math.PI / 2 + (i * Math.PI * 2) / 7;
        const lx = Math.cos(ang) * (ar * 0.65);
        const ly = Math.sin(ang) * (ar * 0.65);
        ctx.fillStyle = i < lit ? '#fef08a' : 'rgba(71, 85, 105, 0.6)';
        ctx.beginPath();
        ctx.arc(lx, ly, i < lit ? 7 : 5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.font = '700 15px "Noto Serif TC", sans-serif';
      ctx.textAlign = 'center';
      ctx.strokeStyle = 'rgba(0,0,0,0.88)';
      ctx.lineWidth = 3.5;
      ctx.strokeText(`七星燈 ${Math.floor(pct * 100)}%`, 0, 5);
      ctx.fillStyle = '#fef3c7';
      ctx.fillText(`七星燈 ${Math.floor(pct * 100)}%`, 0, 5);
      ctx.restore();
    }
  }

  drawPathHints(ctx) {
    ctx.save();
    for (const path of this.map?.paths || []) {
      const start = path[0];
      const next = path[1];
      if (!start || !next) continue;
      const sx = start[0] * BASE_W;
      const sy = start[1] * BASE_H;
      const pulse = 0.68 + Math.sin(this.time * 4) * 0.25;
      ctx.globalAlpha = pulse;
      ctx.fillStyle = '#dc2626';
      ctx.strokeStyle = '#fef3c7';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(sx, sy, 16, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      const ang = Math.atan2(next[1] * BASE_H - sy, next[0] * BASE_W - sx);
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(ang);
      ctx.fillStyle = '#fef3c7';
      ctx.beginPath();
      ctx.moveTo(7, 0);
      ctx.lineTo(-5, -5.5);
      ctx.lineTo(-5, 5.5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  drawSpawnGateFlags(ctx) {
    if (!this.canCallEarlyWave() || !this.map?.paths?.length) return;
    const seen = new Set();
    for (const path of this.map.paths) {
      const start = path[0];
      const fx = clamp(start[0] * BASE_W, 48, BASE_W - 48);
      const fy = clamp(start[1] * BASE_H, 58, BASE_H - 48);
      const key = `${Math.round(fx / 40)}_${Math.round(fy / 40)}`;
      if (seen.has(key)) continue;
      seen.add(key);

      const pulse = 1 + Math.sin(this.time * 6) * 0.08;
      ctx.save();
      ctx.translate(fx, fy - 32);
      ctx.scale(pulse, pulse);
      ctx.fillStyle = this.waitingForFirstWave ? '#dc2626' : '#d97706';
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.arc(0, 0, 29, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.font = '700 16px "Noto Serif TC", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.strokeStyle = 'rgba(0,0,0,0.85)';
      ctx.lineWidth = 3;
      const label = this.waitingForFirstWave ? '開戰' : '迎戰';
      ctx.strokeText(label, 0, 1);
      ctx.fillStyle = '#fffbeb';
      ctx.fillText(label, 0, 1);
      ctx.restore();
    }
  }

  drawRallyOverlay(ctx) {
    const activeId = this.rallyingSlotId || this.selectedSlotId;
    if (!activeId) return;
    const t = this.getTowerAtSlot(activeId);
    if (!t || t.gen.role !== 'vanguard') return;

    const st = this.getEffectiveStats(t);
    // Dashed leash circle when placing
    if (this.rallyingSlotId === activeId) {
      ctx.save();
      ctx.fillStyle = 'rgba(253, 224, 71, 0.1)';
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 2.5;
      ctx.setLineDash?.([8, 6]);
      ctx.beginPath();
      ctx.arc(t.homeX, t.homeY, st.range * 1.05, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Current rally flag & dashed leash line
    ctx.save();
    ctx.strokeStyle = 'rgba(254, 240, 138, 0.65)';
    ctx.lineWidth = 2;
    ctx.setLineDash?.([5, 5]);
    ctx.beginPath();
    ctx.moveTo(t.homeX, t.homeY);
    ctx.lineTo(t.rallyX, t.rallyY);
    ctx.stroke();
    ctx.restore();

    this.drawFlagIcon(ctx, t.rallyX, t.rallyY, '#ef4444', '#fef08a');

    if (this.rallyingSlotId === activeId) {
      const dx = this.pointerX - t.homeX;
      const dy = this.pointerY - t.homeY;
      const d = Math.hypot(dx, dy);
      const maxR = st.range * 1.05;
      const gx = d > maxR ? t.homeX + (dx / d) * maxR : this.pointerX;
      const gy = d > maxR ? t.homeY + (dy / d) * maxR : this.pointerY;
      ctx.save();
      ctx.globalAlpha = 0.72;
      this.drawFlagIcon(ctx, gx, gy, '#fde047', '#ffffff');
      ctx.restore();
    }
  }

  drawFlagIcon(ctx, x, y, fill, stroke) {
    ctx.save();
    ctx.translate(x, y);
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(0, 6);
    ctx.lineTo(0, -24);
    ctx.stroke();
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.moveTo(0, -24);
    ctx.lineTo(18, -17);
    ctx.lineTo(0, -9);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  drawSlots(ctx) {
    for (const s of this.map?.slots || []) {
      if (this.getTowerAtSlot(s.id) || this.getGranaryAtSlot(s.id)) continue;
      const x = s.x * BASE_W;
      const y = s.y * BASE_H;
      const isHover = this.hoveredSlotId === s.id;
      const isSel = this.selectedSlotId === s.id;
      const isWall = this.map?.gimmick?.id === 'high_wall' && s.type === 'wall';

      ctx.save();
      ctx.translate(x, y);
      const pulse = 0.8 + Math.sin(this.time * 3 + x) * 0.15;
      ctx.fillStyle = isSel
        ? 'rgba(253, 224, 71, 0.36)'
        : isHover
          ? 'rgba(253, 224, 71, 0.26)'
          : isWall
            ? 'rgba(120, 53, 15, 0.45)'
            : 'rgba(28, 25, 23, 0.42)';
      ctx.strokeStyle = isSel || isHover ? '#fde047' : isWall ? '#fbbf24' : `rgba(245, 222, 179, ${pulse})`;
      ctx.lineWidth = isSel || isHover ? 3.5 : 2.6;
      ctx.beginPath();
      ctx.ellipse(0, 4, 38, 23, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // "+" seal icon
      ctx.strokeStyle = isSel || isHover ? '#fef08a' : '#fef3c7';
      ctx.lineWidth = 3.6;
      ctx.beginPath();
      ctx.moveTo(-10, 4);
      ctx.lineTo(10, 4);
      ctx.moveTo(0, -6);
      ctx.lineTo(0, 14);
      ctx.stroke();

      if (isWall) {
        ctx.font = '700 15px "Noto Serif TC", sans-serif';
        ctx.textAlign = 'center';
        ctx.strokeStyle = 'rgba(0,0,0,0.9)';
        ctx.lineWidth = 3.5;
        ctx.strokeText('高台', 0, -24);
        ctx.fillStyle = '#fde047';
        ctx.fillText('高台', 0, -24);
      }
      ctx.restore();
    }
  }

  drawGranary(ctx, gr) {
    const bob = Math.sin(this.time * 2.2 + gr.bobSeed) * 1.6;
    ctx.save();
    ctx.translate(gr.x, gr.y + bob);

    // Base pad
    ctx.fillStyle = 'rgba(180, 83, 9, 0.35)';
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(0, 8, 39, 22, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Barn body
    ctx.fillStyle = '#92400e';
    ctx.strokeStyle = '#451a03';
    ctx.lineWidth = 2.6;
    ctx.fillRect(-24, -24, 48, 29);
    ctx.strokeRect(-24, -24, 48, 29);

    // Roof
    ctx.fillStyle = gr.level === 3 ? '#f59e0b' : gr.level === 2 ? '#b45309' : '#78350f';
    ctx.beginPath();
    ctx.moveTo(-33, -21);
    ctx.lineTo(0, -44);
    ctx.lineTo(33, -21);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Grain bags
    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.arc(-10, 2, 7.2, 0, Math.PI * 2);
    ctx.arc(5, 3, 7.2, 0, Math.PI * 2);
    ctx.arc(-2.5, -5, 6.5, 0, Math.PI * 2);
    ctx.fill();

    // Income label
    ctx.font = '700 15px "Noto Serif TC", sans-serif';
    ctx.textAlign = 'center';
    ctx.strokeStyle = 'rgba(0,0,0,0.9)';
    ctx.lineWidth = 3.5;
    const inc = Math.round((GRANARY_INCOME[gr.level] || 55) * (1 + (this.decreeMod.granaryMult || 0)));
    ctx.strokeText(`屯田+${inc}`, 0, 35);
    ctx.fillStyle = '#fef08a';
    ctx.fillText(`屯田+${inc}`, 0, 35);

    ctx.strokeText('★'.repeat(gr.level), 0, -50);
    ctx.fillStyle = '#fde047';
    ctx.fillText('★'.repeat(gr.level), 0, -50);
    ctx.restore();
  }

  drawSummon(ctx, s) {
    ctx.save();
    ctx.translate(s.x, s.y);
    if (s.unitType === 'wooden_ox') {
      ctx.fillStyle = '#b45309';
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.ellipse(0, -8, 20, 14, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.font = '700 14px "Noto Serif TC", sans-serif';
      ctx.textAlign = 'center';
      ctx.strokeStyle = 'rgba(0,0,0,0.88)';
      ctx.lineWidth = 3;
      ctx.strokeText('木牛', 0, -3);
      ctx.fillStyle = '#fef08a';
      ctx.fillText('木牛', 0, -3);
    } else if (s.unitType === 'trapped_camp') {
      ctx.fillStyle = '#b91c1c';
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, -13, 18, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.font = '700 14px "Noto Serif TC", serif';
      ctx.textAlign = 'center';
      ctx.strokeStyle = 'rgba(0,0,0,0.88)';
      ctx.lineWidth = 3;
      ctx.strokeText('陷陣', 0, -8);
      ctx.fillStyle = '#fffbeb';
      ctx.fillText('陷陣', 0, -8);
      if (s.shield > 0) {
        ctx.strokeStyle = 'rgba(125, 211, 252, 0.85)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, -13, 25, 0, Math.PI * 2);
        ctx.stroke();
      }
    } else if (s.unitType === 'boulder') {
      ctx.rotate(s.rot);
      ctx.fillStyle = '#57534e';
      ctx.strokeStyle = '#d6d3d1';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(0, -10, 20, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.globalAlpha = 0.78;
      ctx.fillStyle = '#7e22ce';
      ctx.strokeStyle = '#e9d5ff';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(0, -16, 17, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  drawTower(ctx, t) {
    const f = FACTIONS[t.gen.faction];
    const ready = t.rage >= t.gen.maxRage;
    const isVanguard = t.gen.role === 'vanguard';
    const respawning = isVanguard && t.respawnTimer > 0;
    const stats = this.getEffectiveStats(t);

    // Pedestal always rendered at home slot
    ctx.save();
    ctx.translate(t.homeX, t.homeY + 10);
    ctx.fillStyle = ready ? 'rgba(250, 204, 21, 0.34)' : f.bg;
    ctx.strokeStyle = ready ? '#fde047' : stats.loneWolfActive ? '#c084fc' : f.ring;
    ctx.lineWidth = ready ? 4 : 3;
    ctx.beginPath();
    ctx.ellipse(0, 0, 40 + (ready ? Math.sin(this.time * 9) * 4 : 0), 23, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Respawn recovery arc
    if (respawning) {
      const pct = 1 - t.respawnTimer / Math.max(1, t.respawnTotal);
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(0, -13, 34, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * pct);
      ctx.stroke();
      ctx.font = '700 16px sans-serif';
      ctx.textAlign = 'center';
      ctx.strokeStyle = 'rgba(0,0,0,0.88)';
      ctx.lineWidth = 3.5;
      ctx.strokeText(`${Math.ceil(t.respawnTimer)}s`, 0, -8);
      ctx.fillStyle = '#fef08a';
      ctx.fillText(`${Math.ceil(t.respawnTimer)}s`, 0, -8);
    }
    ctx.restore();

    const bob = Math.sin(this.time * 2.8 + t.bobSeed) * 2.6;
    const lunge = Math.sin(t.anim * Math.PI) * 16;
    const drawX = (respawning ? t.homeX : t.x) + t.animDirX * lunge;
    const drawY = (respawning ? t.homeY : t.y) + t.animDirY * (lunge * 0.45) + bob;
    const scaleX = 1 + Math.sin(t.anim * Math.PI) * 0.12;
    const scaleY = 1 - Math.sin(t.anim * Math.PI) * 0.08;

    ctx.save();
    // Vanguard live HP ring / shield bubble
    if (isVanguard && !respawning && t.shield > 0) {
      ctx.strokeStyle = 'rgba(125, 211, 252, 0.85)';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(drawX, drawY - 24, 47, 0, Math.PI * 2);
      ctx.stroke();
    }

    const img = this.getImage(t.gen.img);
    const sz = 102 + (t.level - 1) * 10;
    ctx.save();
    ctx.translate(drawX, drawY + 14);
    if (respawning) ctx.globalAlpha = 0.35;
    if (ready && !respawning) {
      ctx.shadowColor = '#facc15';
      ctx.shadowBlur = 18;
    }
    ctx.scale(t.facing * scaleX, scaleY);
    if (img && img.complete && img.naturalWidth > 0) {
      ctx.drawImage(img, -sz / 2, -sz * 0.88, sz, sz);
    } else {
      ctx.fillStyle = f.color;
      ctx.beginPath();
      ctx.arc(0, -36, 29, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Vanguard HP bar above sprite
    if (isVanguard && !respawning) {
      const hbw = 64;
      const hbh = 8;
      const hbx = drawX - hbw / 2;
      const hby = drawY - sz * 0.84;
      ctx.fillStyle = 'rgba(0,0,0,0.8)';
      ctx.fillRect(hbx - 1.5, hby - 1.5, hbw + 3, hbh + 3);
      const hpPct = clamp(t.hp / Math.max(1, t.maxHp), 0, 1);
      ctx.fillStyle = hpPct > 0.5 ? '#22c55e' : hpPct > 0.25 ? '#f59e0b' : '#ef4444';
      ctx.fillRect(hbx, hby, hbw * hpPct, hbh);
      if (t.shield > 0) {
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(hbx, hby - 4.5, hbw * clamp(t.shield / Math.max(1, t.maxHp), 0, 1), 3.5);
      }
    }

    // Level stars & branch badge
    const starText = '★'.repeat(t.level) + (t.branchId ? t.branchId : '');
    ctx.font = '700 15px "Microsoft JhengHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = t.branchId ? '#fef08a' : '#fde047';
    ctx.strokeStyle = 'rgba(0,0,0,0.9)';
    ctx.lineWidth = 3.5;
    ctx.strokeText(starText, t.homeX, t.homeY + 28);
    ctx.fillText(starText, t.homeX, t.homeY + 28);

    // Rage bar
    const bw = 64;
    const bh = 8;
    const bx = t.homeX - bw / 2;
    const by = t.homeY + 33;
    ctx.fillStyle = 'rgba(15, 12, 10, 0.82)';
    ctx.fillRect(bx - 1.5, by - 1.5, bw + 3, bh + 3);
    const pct = Math.min(1, t.rage / t.gen.maxRage);
    ctx.fillStyle = ready ? '#facc15' : f.light;
    ctx.fillRect(bx, by, bw * pct, bh);

    if (ready && !respawning && t.sealedClicks <= 0) {
      ctx.font = '700 16px "Noto Serif TC", sans-serif';
      ctx.fillStyle = '#fef08a';
      ctx.strokeStyle = 'rgba(120, 20, 10, 0.92)';
      ctx.lineWidth = 3.8;
      const py = drawY - sz * 0.86 - Math.abs(Math.sin(this.time * 6)) * 6 - (isVanguard ? 12 : 2);
      ctx.strokeText('無雙', drawX, py);
      ctx.fillText('無雙', drawX, py);
    }

    // Boss Seal overlay (rock / dark fog)
    if (t.sealedClicks > 0) {
      ctx.save();
      ctx.translate(t.homeX, t.homeY - 14);
      if (t.sealType === 'rock') {
        ctx.fillStyle = 'rgba(87, 83, 78, 0.9)';
        ctx.strokeStyle = '#d6d3d1';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(-39, 23);
        ctx.lineTo(-31, -23);
        ctx.lineTo(0, -42);
        ctx.lineTo(36, -18);
        ctx.lineTo(39, 23);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else {
        ctx.fillStyle = 'rgba(46, 16, 101, 0.84)';
        ctx.strokeStyle = '#a78bfa';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, -5, 44, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.font = '700 17px "Noto Serif TC", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fef08a';
      ctx.strokeStyle = '#000000';
      ctx.lineWidth = 4;
      ctx.strokeText(`點擊解封 ×${t.sealedClicks}`, 0, -52);
      ctx.fillText(`點擊解封 ×${t.sealedClicks}`, 0, -52);
      ctx.restore();
    }

    // Bridge buff badge
    if (stats.onBridge && !respawning) {
      ctx.font = '700 14px "Noto Serif TC", sans-serif';
      ctx.textAlign = 'center';
      ctx.strokeStyle = 'rgba(0,0,0,0.9)';
      ctx.lineWidth = 3.5;
      ctx.strokeText('橋隘', drawX, drawY + 26);
      ctx.fillStyle = '#fde047';
      ctx.fillText('橋隘', drawX, drawY + 26);
    }
    ctx.restore();
  }

  drawEnemy(ctx, e) {
    const def = e.def;
    const bob = e.freezeTimer > 0 ? 0 : Math.abs(Math.sin(this.time * (def.isCav ? 11 : 7) + e.bobSeed)) * 4;
    const sz = 70 * (def.scale || 1);

    ctx.save();
    if (def.boss) {
      ctx.save();
      ctx.translate(e.x, e.y + 5);
      ctx.fillStyle = 'rgba(220, 38, 38, 0.28)';
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.ellipse(0, 0, sz * 0.45, sz * 0.22, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    } else if (def.elite) {
      ctx.save();
      ctx.translate(e.x, e.y + 5);
      ctx.strokeStyle = 'rgba(192, 132, 252, 0.72)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.ellipse(0, 0, sz * 0.36, sz * 0.16, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Shield bubble (boss_xiahou_dun / boss_cao_cao)
    if (e.shield > 0) {
      ctx.save();
      ctx.strokeStyle = 'rgba(147, 197, 253, 0.85)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(e.x, e.y - sz * 0.38, sz * 0.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Shadow
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath();
    ctx.ellipse(e.x, e.y + 6, sz * 0.28, sz * 0.11, 0, 0, Math.PI * 2);
    ctx.fill();

    const img = this.getImage(def.img);
    ctx.save();
    ctx.translate(e.x, e.y + 7 - bob);
    ctx.scale(e.facing === 1 ? -1 : 1, 1);
    if (e.hitFlash > 0) ctx.filter = 'brightness(1.7)';
    else if (e.charmTimer > 0) ctx.filter = 'hue-rotate(285deg) saturate(1.4)';
    else if (e.freezeTimer > 0) ctx.filter = 'hue-rotate(165deg) brightness(1.25)';
    else if (e.slowTimer > 0) ctx.filter = 'hue-rotate(15deg) saturate(0.85)';
    if (img && img.complete && img.naturalWidth > 0) {
      ctx.drawImage(img, -sz / 2, -sz * 0.88, sz, sz);
    } else {
      ctx.fillStyle = def.boss ? '#b91c1c' : '#78716c';
      ctx.beginPath();
      ctx.arc(0, -24, 21, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Status icon strip above HP bar
    const badges = [];
    if (e.burnTimer > 0) badges.push('🔥');
    if (e.poisonTimer > 0) badges.push('☠');
    if (e.freezeTimer > 0) badges.push('❄');
    if (e.charmTimer > 0) badges.push('❤');
    if (e.bountyGold > 0) badges.push('💰');
    if (e.armorShred > 0.05) badges.push('破');

    // HP bar
    const bw = def.boss ? 110 : 52;
    const bh = def.boss ? 10 : 7;
    const bx = e.x - bw / 2;
    const by = e.y - sz * 0.88;
    ctx.fillStyle = 'rgba(0,0,0,0.8)';
    ctx.fillRect(bx - 1.5, by - 1.5, bw + 3, bh + 3);
    const pct = Math.max(0, e.hp / e.maxHp);
    ctx.fillStyle = e.charmTimer > 0 ? '#f472b6' : def.bonus ? '#facc15' : def.boss ? '#ef4444' : pct > 0.5 ? '#22c55e' : pct > 0.25 ? '#f59e0b' : '#ef4444';
    ctx.fillRect(bx, by, bw * pct, bh);
    if (e.shield > 0) {
      ctx.fillStyle = '#60a5fa';
      ctx.fillRect(bx, by - 4.5, bw * clamp(e.shield / e.maxHp, 0, 1), 3.5);
    }

    if (badges.length > 0) {
      ctx.font = '700 15px sans-serif';
      ctx.textAlign = 'center';
      ctx.strokeStyle = 'rgba(0,0,0,0.88)';
      ctx.lineWidth = 3;
      const badgeStr = badges.join('');
      const badgeY = by - (def.boss ? 24 : 6);
      ctx.strokeText(badgeStr, e.x, badgeY);
      ctx.fillStyle = '#fef08a';
      ctx.fillText(badgeStr, e.x, badgeY);
    }

    if (def.boss) {
      ctx.font = '700 16px "Noto Serif TC", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fecaca';
      ctx.strokeStyle = 'rgba(0,0,0,0.92)';
      ctx.lineWidth = 3.8;
      ctx.strokeText(def.name, e.x, by - 7);
      ctx.fillText(def.name, e.x, by - 7);
    }
    ctx.restore();
  }

  drawProjectiles(ctx) {
    for (const p of this.projectiles) {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.ang);
      if (p.style === 'enemy_arrow') {
        ctx.shadowColor = '#e11d48';
        ctx.shadowBlur = 10;
        ctx.strokeStyle = '#4c0519';
        ctx.lineWidth = 5.5;
        ctx.beginPath();
        ctx.moveTo(-18, 0);
        ctx.lineTo(12, 0);
        ctx.stroke();
        ctx.strokeStyle = '#fb7185';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(-16, 0);
        ctx.lineTo(12, 0);
        ctx.stroke();
        ctx.fillStyle = '#ffe4e6';
        ctx.beginPath();
        ctx.moveTo(16, 0);
        ctx.lineTo(6, -5);
        ctx.lineTo(6, 5);
        ctx.closePath();
        ctx.fill();
      } else if (p.style === 'enemy_orb') {
        ctx.shadowColor = '#a855f7';
        ctx.shadowBlur = 14;
        ctx.fillStyle = 'rgba(88, 28, 135, 0.9)';
        ctx.strokeStyle = '#d8b4fe';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(0, 0, 8.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#f5d0fe';
        ctx.beginPath();
        ctx.arc(2, 0, 3.6, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.style?.startsWith('arrow')) {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.moveTo(-16, 0);
        ctx.lineTo(12, 0);
        ctx.stroke();
        ctx.fillStyle = '#fffbeb';
        ctx.beginPath();
        ctx.moveTo(15, 0);
        ctx.lineTo(7, -4);
        ctx.lineTo(7, 4);
        ctx.closePath();
        ctx.fill();
      } else if (p.style === 'cannon') {
        ctx.fillStyle = '#1c1917';
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.arc(0, 0, 8.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else {
        ctx.fillStyle = p.color;
        ctx.shadowColor = p.color;
        ctx.shadowBlur = 11;
        ctx.beginPath();
        ctx.arc(0, 0, 6.5, 0, Math.PI * 2);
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
    for (const s of this.map?.slots || []) {
      const sx = s.x * BASE_W;
      const sy = s.y * BASE_H;
      if (Math.hypot(x - sx, y - sy) <= 46) return s;
    }
    // Also allow clicking live vanguard body on road!
    for (const t of this.towers) {
      if (t.gen.role === 'vanguard' && t.respawnTimer <= 0 && Math.hypot(x - t.x, y - t.y) <= 44) {
        return this.map?.slots.find((s) => s.id === t.slotId) || null;
      }
    }
    return null;
  }

  findSpawnGateAt(x, y) {
    if (!this.canCallEarlyWave()) return false;
    for (const path of this.map?.paths || []) {
      const start = path[0];
      const fx = clamp(start[0] * BASE_W, 48, BASE_W - 48);
      const fy = clamp(start[1] * BASE_H, 58, BASE_H - 48) - 32;
      if (Math.hypot(x - fx, y - fy) <= 44) return true;
    }
    return false;
  }

  bindPointerEvents() {
    if (!this.canvas?.addEventListener) return;

    this.canvas.addEventListener('pointermove', (evt) => {
      if (!this.running || !this.map) return;
      const pt = this.toBaseCoords(evt);
      this.pointerX = pt.x;
      this.pointerY = pt.y;
      const s = this.findSlotAt(pt.x, pt.y);
      this.hoveredSlotId = s ? s.id : null;
      const onGate = this.findSpawnGateAt(pt.x, pt.y);
      this.canvas.style.cursor = this.aimingStratagem || this.rallyingSlotId ? 'crosshair' : s || onGate ? 'pointer' : 'default';
    });

    this.canvas.addEventListener('pointerdown', (evt) => {
      if (!this.running || !this.map) return;
      audio.unlock();
      const pt = this.toBaseCoords(evt);

      if (this.aimingStratagem) {
        this.castStratagemAt(this.aimingStratagem, pt.x, pt.y);
        return;
      }

      if (this.rallyingSlotId) {
        this.setRallyPoint(this.rallyingSlotId, pt.x, pt.y);
        return;
      }

      if (this.findSpawnGateAt(pt.x, pt.y)) {
        this.startNextWaveEarly();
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
        if (existing.sealedClicks > 0) {
          this.unsealTowerClick(slot.id);
          return;
        }
        if (existing.rage >= existing.gen.maxRage && existing.respawnTimer <= 0 && pt.y < (existing.y - 24)) {
          this.triggerUltimate(slot.id);
          return;
        }
        this.hooks.onTowerClick?.(existing, slot);
      } else {
        const granary = this.getGranaryAtSlot(slot.id);
        if (granary) {
          this.hooks.onGranaryClick?.(granary, slot);
        } else {
          this.hooks.onSlotClick?.(slot);
        }
      }
      audio.playUiClick();
    });
  }

  emitHud() {
    const nextWave = this.waves[this.waveIndex + 1] || null;
    this.hooks.onHudUpdate?.({
      gold: this.gold,
      interestPreview: this.getInterestPreview(),
      granaryIncome: this.getGranaryIncome(),
      lives: this.lives,
      wave: Math.max(0, this.waveIndex + 1),
      totalWaves: this.waves.length,
      isEndless: this.isEndless,
      waitingForFirstWave: this.waitingForFirstWave,
      canCallEarly: this.canCallEarlyWave(),
      waveCooldown: Math.max(0, Math.ceil(this.waveCooldown)),
      nextWavePreview: nextWave
        ? {
            wave: nextWave.wave,
            title: nextWave.title || `第 ${nextWave.wave} 波`,
            hint: nextWave.hint || '',
            isBoss: Boolean(nextWave.isBoss),
            preview: nextWave.preview || [],
          }
        : null,
      paused: this.paused,
      speed: this.speed,
      autoUlt: this.autoUlt,
      bonds: this.bonds.badges,
      stratagems: this.stratagems,
      aiming: this.aimingStratagem,
      rallyingSlotId: this.rallyingSlotId,
      score: this.score,
      decreePending: this.decreePending,
      deployedTowers: this.towers.map((t) => ({
        slotId: t.slotId,
        id: t.gen.id,
        name: t.gen.name,
        img: t.gen.img,
        role: t.gen.role,
        level: t.level,
        hp: Math.round(t.hp),
        maxHp: Math.round(t.maxHp),
        shield: Math.round(t.shield || 0),
        rage: Math.round(t.rage),
        maxRage: t.gen.maxRage,
        respawnTimer: Math.max(0, Math.ceil(t.respawnTimer || 0)),
        sealedClicks: t.sealedClicks || 0,
        kills: t.kills || 0,
        targetMode: t.targetMode || 'first',
        branchId: t.branchId || null,
        branchName: t.branch?.name || null,
        treasureId: this.saveState?.equippedTreasures?.[t.gen.id] || null,
      })),
      activeDecrees: this.activeDecrees.map((d) => ({
        id: d.id,
        count: d.count,
        name: d.def?.name || d.id,
        icon: d.def?.icon || '📜',
        tag: d.def?.tag || '',
        desc: d.def?.desc || '',
      })),
      gimmickState: { ...this.gimmickState },
      activeCombos: this.activeCombos.map((c) => ({
        id: c.id,
        name: c.name,
        cd: Math.max(0, Math.ceil(c.cd)),
        maxCd: c.cooldown,
        color: c.color,
        desc: c.desc,
      })),
    });
  }
}
