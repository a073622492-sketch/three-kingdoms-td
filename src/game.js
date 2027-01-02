// 核心 60fps 戰術塔防遊戲引擎 v3.0（Kingdom Rush 四階塔防 × 3人親兵小隊 × 親征主將 × 2D骨骼關節動畫）
import { DEFAULT_SQUAD, FACTIONS, ROLES, GENERAL_MAP } from './data/generals.js';
import { BASE_TOWERS, BASE_TOWER_ORDER, getPromotionCost, getAwakeningCost, resolveAutoSkillSpec } from './data/towers.js';
import { ENEMIES } from './data/enemies.js';
import { NAMED_BONDS, COMBO_SKILLS, computeActiveBonds } from './data/bonds.js';
import { DECREES, TREASURES, TAIXUE_NODES, CAMPAIGN_REWARD_GENERALS, TRIALS, computeMetaModifiers } from './data/meta.js';
import { buildWavesForDifficulty, generateEndlessWave } from './maps/index.js';
import { rigSystem } from './rig.js';
import { VfxSystem } from './vfx.js';
import { audio } from './audio.js';

export { BASE_TOWERS, BASE_TOWER_ORDER, getPromotionCost, getAwakeningCost };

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

const SQUAD_OFFSETS = [
  { dx: 0, dy: 6 },
  { dx: -24, dy: -11 },
  { dx: 24, dy: -11 },
  { dx: 0, dy: -26 },
];

const MILITIA_OFFSETS = [
  { dx: 0, dy: 8 },
  { dx: -22, dy: -10 },
  { dx: 22, dy: -10 },
];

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
    this.dyingEnemies = [];
    this.towers = [];
    this.granaries = [];
    this.summons = [];
    this.militia = [];
    this.interactables = [];
    this.projectiles = [];
    this.hero = null;

    this.selectedSlotId = null;
    this.hoveredSlotId = null;
    this.aimingStratagem = null; // 'reinforce' | 'fire' | 'bagua' | null
    this.aimingHeroMove = false;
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
      reinforce: { id: 'reinforce', name: '召集義兵', cd: 0, maxCd: 12, radius: 56 },
      fire:      { id: 'fire',      name: '火攻計',   cd: 0, maxCd: 18, radius: 135 },
      bagua:     { id: 'bagua',     name: '八卦陣',   cd: 0, maxCd: 22, radius: 150 },
      rally:     { id: 'rally',     name: '鼓舞戰意', cd: 0, maxCd: 24, radius: 0 },
    };

    this.bonds = { badges: [], dmgMult: 1, rateMult: 1, rageMult: 1 };
    this.enemyUid = 1;
    this.summonUid = 1;
    this.soldierUid = 1;
    this.militiaUid = 1;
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
    this.dyingEnemies = [];
    this.towers = [];
    this.granaries = [];
    this.summons = [];
    this.militia = [];
    this.interactables = (map.interactables || []).map((it) => ({
      ...it,
      px: it.x <= 1.5 ? it.x * BASE_W : it.x,
      py: it.y <= 1.5 ? it.y * BASE_H : it.y,
      cd: 0,
      maxCd: it.cooldown || 20,
    }));
    this.projectiles = [];
    this.selectedSlotId = null;
    this.hoveredSlotId = null;
    this.aimingStratagem = null;
    this.aimingHeroMove = false;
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
    this.stratagems.reinforce.maxCd = Math.max(6, Math.round(12 * cdMult));
    this.stratagems.fire.maxCd = Math.round(18 * cdMult);
    this.stratagems.bagua.maxCd = Math.round(22 * cdMult);
    this.stratagems.rally.maxCd = Math.round(24 * cdMult);
    for (const k of Object.keys(this.stratagems)) this.stratagems[k].cd = 0;

    this.hero = this.createFieldHero();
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
    this.stratagems.reinforce.maxCd = Math.max(6, Math.round(12 * baseCdMult));
    this.stratagems.fire.maxCd = Math.max(8, Math.round(18 * baseCdMult));
    this.stratagems.bagua.maxCd = Math.max(10, Math.round(22 * baseCdMult));
    this.stratagems.rally.maxCd = Math.max(11, Math.round(24 * baseCdMult));

    // Refresh vanguard squads & stats
    for (const t of this.towers) {
      if (t.role === 'vanguard') {
        this.syncBarracksSquad(t, { healGain: true });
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
      for (const t of this.towers) {
        if (t.gen) t.rage = Math.min(t.gen.maxRage, t.rage + r);
      }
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
    const active = this.towers.filter((t) => t.gen).map((t) => t.gen);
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
    const memberTowers = this.towers.filter((t) => t.gen && combo.members.includes(t.gen.id));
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
      t.ultAnim = 0.85;
      if (t.role === 'vanguard' && t.soldiers?.[0]) t.soldiers[0].ultAnim = 0.85;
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
        if (t.gen) t.rage = Math.min(t.gen.maxRage, t.rage + 26);
        if (t.role === 'vanguard') {
          for (const s of t.soldiers || []) {
            if (s.respawnTimer <= 0 && s.hp > 0) {
              s.hp = Math.min(s.maxHp, s.hp + Math.round(s.maxHp * 0.4));
              s.shield = Math.max(s.shield || 0, Math.round(s.maxHp * 0.3));
            }
          }
          this.syncTowerSquadSummary(t);
        }
        this.vfx.spawnBeam(memberTowers[0].homeX, memberTowers[0].homeY - 20, t.x, t.y - 14, '#34d399', 5, 0.36);
      }
      if (this.hero && this.hero.respawnTimer <= 0) {
        this.hero.hp = Math.min(this.hero.maxHp, this.hero.hp + Math.round(this.hero.maxHp * 0.4));
        this.hero.shield = Math.max(this.hero.shield || 0, Math.round(this.hero.maxHp * 0.3));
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
      if (t.gen) t.rage = Math.min(t.gen.maxRage, t.rage + 20);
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

    // Gently heal vanguard squads and field hero between waves
    const healPct = 0.28 + (this.decreeMod.waveHealPct || 0);
    for (const t of this.towers) {
      if (t.role === 'vanguard') {
        for (const s of t.soldiers || []) {
          if (s.respawnTimer > 0) {
            s.respawnTimer = Math.max(0, s.respawnTimer - 4);
          } else {
            s.hp = Math.min(s.maxHp, s.hp + Math.round(s.maxHp * healPct));
          }
        }
        this.syncTowerSquadSummary(t);
      }
    }
    if (this.hero) {
      if (this.hero.respawnTimer > 0) {
        this.hero.respawnTimer = Math.max(0, this.hero.respawnTimer - 5);
      } else {
        this.hero.hp = Math.min(this.hero.maxHp, this.hero.hp + Math.round(this.hero.maxHp * healPct));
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

  // ==================== Towers (Kingdom Rush 4-Tier Scheme A) ====================
  isGeneralDeployed(generalId) {
    return (
      this.towers.some((t) => t.gen?.id === generalId) ||
      this.hero?.gen?.id === generalId
    );
  }

  getPromotionCostFor(gen) {
    return getPromotionCost(gen);
  }

  getPromotionCandidates(tower) {
    if (!tower || !tower.role) return [];
    const role = tower.role;
    const isUnlocked = (g) => Boolean(
      this.saveState?.sandboxAllUnlocked ||
      !this.saveState?.unlockedGenerals ||
      this.saveState.unlockedGenerals.includes(g.id)
    );
    const notUsed = (g) => !this.isGeneralDeployed(g.id);
    const allowedFaction = (g) => (
      !this.trial?.allowedFactions?.length ||
      this.trial.allowedFactions.includes(g.faction)
    );
    const dedupe = (arr) => {
      const seen = new Set();
      const out = [];
      for (const g of arr) {
        if (g && !seen.has(g.id)) {
          seen.add(g.id);
          out.push(g);
        }
      }
      return out;
    };

    const allGens = Object.values(GENERAL_MAP);
    const squadIds = Array.isArray(this.saveState?.squad) && this.saveState.squad.length > 0
      ? this.saveState.squad
      : DEFAULT_SQUAD;

    // 1. Unlocked generals from player's active squad matching role & trial
    let pool = dedupe(
      squadIds
        .map((id) => GENERAL_MAP[id])
        .filter((g) => g && g.role === role && isUnlocked(g) && notUsed(g) && allowedFaction(g))
    );
    // 2. Any unlocked general matching role & trial
    if (pool.length === 0) {
      pool = allGens.filter((g) => g.role === role && isUnlocked(g) && notUsed(g) && allowedFaction(g));
    }
    // 3. Fallback to DEFAULT_SQUAD matching role & trial (relax unlocked)
    if (pool.length === 0) {
      pool = dedupe(
        DEFAULT_SQUAD
          .map((id) => GENERAL_MAP[id])
          .filter((g) => g && g.role === role && notUsed(g) && allowedFaction(g))
      );
    }
    // 4. Fallback to any general matching role & trial (relax unlocked)
    if (pool.length === 0) {
      pool = allGens.filter((g) => g.role === role && notUsed(g) && allowedFaction(g));
    }
    // 5. Extreme anti-deadlock fallback: relax trial faction filter
    if (pool.length === 0) {
      pool = allGens.filter((g) => g.role === role && notUsed(g));
    }
    return pool.slice(0, 4);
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

  syncBarracksSquad(tower, opts = {}) {
    if (!tower || tower.role !== 'vanguard') return;
    const st = this.getEffectiveStats(tower);
    const desiredCount = 3;
    if (!Array.isArray(tower.soldiers)) tower.soldiers = [];

    const baseRespawn = tower.gen
      ? (tower.gen.respawnSec || 8)
      : (tower.baseDef?.levels?.[tower.level]?.respawnSec || 6.5);
    const respMult = (this.metaMods.vanguardRespawnMult || 1) * (this.decreeMod.respawnMult || 1);

    for (let i = 0; i < desiredCount; i++) {
      const off = SQUAD_OFFSETS[i] || { dx: 0, dy: 0 };
      const isPromoted = Boolean(tower.gen && tower.level >= 3);
      const isGenLead = isPromoted && i === 0;
      const kind = isPromoted ? 'retinue' : 'barracks';
      const maxHp = isPromoted
        ? (isGenLead ? st.maxHp : Math.max(120, Math.round(st.maxHp * 0.42)))
        : st.maxHp;
      const dmg = isPromoted
        ? (isGenLead ? st.dmg : Math.max(10, Math.round(st.dmg * 0.36)))
        : st.dmg;
      const armor = isPromoted
        ? (isGenLead ? st.armor : Math.min(0.65, st.armor * 0.9))
        : st.armor;
      const rate = isPromoted
        ? (isGenLead ? st.rate : Math.max(0.8, st.rate * 0.95))
        : st.rate;
      const blockCap = isPromoted
        ? (isGenLead ? Math.max(1, st.blockCap - 2) : 1)
        : 1;
      const respawnTotal = Math.max(2, (isGenLead ? baseRespawn : Math.min(baseRespawn, 5.8)) * respMult);

      let s = tower.soldiers[i];
      if (!s) {
        const fx = clamp(tower.rallyX + off.dx, 24, BASE_W - 24);
        const fy = clamp(tower.rallyY + off.dy, 40, BASE_H - 24);
        s = {
          uid: this.soldierUid++,
          tower,
          isGeneral: isGenLead,
          kind,
          offsetX: off.dx,
          offsetY: off.dy,
          x: opts.initial ? tower.homeX + off.dx * 0.2 : fx,
          y: opts.initial ? tower.homeY + 6 : fy,
          hp: maxHp,
          maxHp,
          shield: 0,
          armor,
          dmg,
          rate,
          blockCap,
          cd: 0.1 + i * 0.08,
          respawnTimer: 0,
          respawnTotal,
          blocking: [],
          facing: -1,
          state: opts.initial ? 'run' : 'idle',
          attackAnim: 0,
          hurtAnim: 0,
          skillAnim: 0,
          ultAnim: 0,
          stunTimer: 0,
          armorShred: 0,
          shredTimer: 0,
          lastHitTime: -10,
          seed: Math.random() * Math.PI * 2,
        };
        tower.soldiers.push(s);
        if (opts.initial) tower.doorOpen = 1.0;
      } else {
        const prevMax = s.maxHp;
        s.isGeneral = isGenLead;
        s.kind = kind;
        s.offsetX = off.dx;
        s.offsetY = off.dy;
        s.maxHp = maxHp;
        s.dmg = dmg;
        s.armor = armor;
        s.rate = rate;
        s.blockCap = blockCap;
        s.respawnTotal = respawnTotal;
        if (opts.promoteGeneral && i === 0) {
          s.respawnTimer = 0;
          s.hp = maxHp;
          s.shield = Math.max(s.shield || 0, Math.round(maxHp * 0.2));
          s.state = 'idle';
          s.x = clamp(tower.rallyX + off.dx, 24, BASE_W - 24);
          s.y = clamp(tower.rallyY + off.dy, 40, BASE_H - 24);
          this.vfx.spawnRing(s.x, s.y, 68, FACTIONS[tower.gen.faction].light, 0.5, 5);
        } else if (opts.healFull) {
          if (s.respawnTimer > 0) {
            s.respawnTimer = 0;
            s.x = tower.homeX;
            s.y = tower.homeY + 6;
            s.state = 'run';
            tower.doorOpen = 1.0;
          }
          s.hp = maxHp;
        } else if (opts.healGain && maxHp > prevMax && s.respawnTimer <= 0) {
          s.hp = Math.min(maxHp, s.hp + (maxHp - prevMax));
        } else {
          s.hp = Math.min(maxHp, s.hp);
        }
      }
    }

    tower.blockCap = st.blockCap;
    tower.armor = st.armor;
    this.syncTowerSquadSummary(tower);
  }

  syncTowerSquadSummary(tower) {
    if (!tower || tower.role !== 'vanguard') return;
    const soldiers = tower.soldiers || [];
    const alive = soldiers.filter((s) => s.respawnTimer <= 0 && s.hp > 0);
    tower.aliveSoldiers = alive.length;
    tower.blocking = soldiers.flatMap((s) => s.blocking || []);

    if (tower.gen && tower.level >= 3 && soldiers[0]) {
      const lead = soldiers[0];
      tower.x = lead.x;
      tower.y = lead.y;
      tower.hp = Math.max(0, lead.hp);
      tower.maxHp = lead.maxHp;
      tower.shield = lead.shield || 0;
      tower.respawnTimer = lead.respawnTimer || 0;
      tower.respawnTotal = lead.respawnTotal || 8;
      tower.facing = lead.facing;
    } else {
      tower.hp = Math.max(0, alive.reduce((sum, s) => sum + s.hp, 0));
      tower.maxHp = Math.max(1, soldiers.reduce((sum, s) => sum + s.maxHp, 0));
      tower.shield = alive.reduce((sum, s) => sum + (s.shield || 0), 0);
      tower.respawnTimer = alive.length === 0 && soldiers.length > 0
        ? Math.min(...soldiers.map((s) => s.respawnTimer))
        : 0;
      tower.respawnTotal = soldiers[0]?.respawnTotal || 6.5;
      if (alive.length > 0) {
        tower.x = alive.reduce((sum, s) => sum + s.x, 0) / alive.length;
        tower.y = alive.reduce((sum, s) => sum + s.y, 0) / alive.length;
      } else {
        tower.x = tower.rallyX;
        tower.y = tower.rallyY;
      }
    }
  }

  buildBaseTower(slotId, baseRole) {
    const baseDef = BASE_TOWERS[baseRole];
    const slot = this.map?.slots.find((s) => s.id === slotId);
    if (!slot || !baseDef || this.getTowerAtSlot(slotId) || this.getGranaryAtSlot(slotId)) return false;

    if (this.gold < baseDef.buildCost) {
      this.vfx.spawnText(slot.x * BASE_W, slot.y * BASE_H - 36, '軍餉不足', '#fca5a5', 16, 0.9);
      return false;
    }

    this.gold -= baseDef.buildCost;
    const homeX = slot.x * BASE_W;
    const homeY = slot.y * BASE_H;
    const isVanguard = baseRole === 'vanguard';
    const lv1 = baseDef.levels[1];
    const rallyPt = isVanguard
      ? this.computeNearestRoadPoint(homeX, homeY, (lv1.range || 135) * 0.98)
      : { x: homeX, y: homeY };

    const tower = {
      slotId,
      slotType: slot.type || 'ground',
      role: baseRole,
      baseDef,
      gen: null,
      level: 1,
      branchId: null,
      branch: null,
      invested: baseDef.buildCost,
      homeX,
      homeY,
      x: isVanguard ? rallyPt.x : homeX,
      y: isVanguard ? rallyPt.y : homeY,
      rallyX: rallyPt.x,
      rallyY: rallyPt.y,
      cd: 0.12,
      rage: 0,
      facing: -1,
      anim: 0,
      animDirX: -1,
      animDirY: 0,
      attackAnim: 0,
      skillAnim: 0,
      ultAnim: 0,
      hurtAnim: 0,
      ultGlow: 0,
      doorOpen: isVanguard ? 1.0 : 0,
      kills: 0,
      killStacks: 0,
      bobSeed: Math.random() * Math.PI * 2,
      targetMode: 'first',
      // Auto skill (unlocked on Lv.3 promotion)
      autoSkill: null,
      autoSkillTimer: 0,
      // Vanguard vitality & squad
      soldiers: [],
      aliveSoldiers: isVanguard ? 3 : 0,
      hp: lv1.hp || 230,
      maxHp: lv1.hp || 230,
      shield: 0,
      blockCap: lv1.blockCap || 3,
      armor: lv1.armor || 0.22,
      respawnTimer: 0,
      respawnTotal: (lv1.respawnSec || 6.5) * (this.metaMods.vanguardRespawnMult || 1),
      stunTimer: 0,
      shredTimer: 0,
      armorShred: 0,
      lastHitTime: -10,
      blocking: [],
      // Traits & boss seals
      summonTimer: 0,
      healAllyTimer: 0,
      sealedClicks: 0,
      sealedTimer: 0,
      sealType: null,
    };

    if (isVanguard) {
      this.syncBarracksSquad(tower, { initial: true });
    }

    this.towers.push(tower);
    this.vfx.spawnRing(homeX, homeY, 68, baseDef.color || '#fde047', 0.45, 5);
    this.vfx.spawnParticles(homeX, homeY, 16, baseDef.color || '#fde047', { speed: 120, size: 4, life: 0.5 });
    this.vfx.spawnText(homeX, homeY - 46, `${baseDef.name} 落成！`, '#fef08a', 16, 1.0);
    audio.playBuild();
    this.emitHud();
    return true;
  }

  buildTower(slotId, roleOrGenId) {
    if (BASE_TOWERS[roleOrGenId]) {
      return this.buildBaseTower(slotId, roleOrGenId);
    }
    return false;
  }

  getUpgradeCost(tower) {
    if (!tower || tower.level >= 4) return null;
    if (tower.level === 1) return tower.baseDef?.lv2Cost || 95;
    if (tower.level === 2) {
      const cands = this.getPromotionCandidates(tower);
      if (cands.length > 0) return Math.min(...cands.map((c) => getPromotionCost(c)));
      return 140;
    }
    if (tower.level === 3) return getAwakeningCost(tower.gen);
    return null;
  }

  upgradeTower(slotId, choiceId = null) {
    const tower = this.getTowerAtSlot(slotId);
    if (!tower || tower.level >= 4) return false;

    if (tower.level === 1) {
      const cost = tower.baseDef?.lv2Cost || 95;
      if (this.gold < cost) {
        this.vfx.spawnText(tower.homeX, tower.homeY - 42, '軍餉不足', '#fca5a5', 16, 0.9);
        return false;
      }
      this.gold -= cost;
      tower.invested += cost;
      tower.level = 2;
      if (tower.role === 'vanguard') {
        this.syncBarracksSquad(tower, { healFull: true });
      }
      this.vfx.spawnRing(tower.homeX, tower.homeY, 82, '#fde047', 0.5, 6);
      this.vfx.spawnText(tower.homeX, tower.homeY - 54, `${tower.baseDef.name} Lv.2`, '#fef08a', 17, 1.0);
      this.vfx.spawnParticles(tower.homeX, tower.homeY, 22, '#fde047', { speed: 145, size: 4.5, life: 0.5 });
      audio.playUpgrade();
      this.emitHud();
      return true;
    }

    if (tower.level === 2) {
      const gen = choiceId ? GENERAL_MAP[choiceId] : null;
      if (!gen || gen.role !== tower.role) return false;
      if (this.isGeneralDeployed(gen.id)) {
        this.vfx.spawnText(tower.homeX, tower.homeY - 42, `${gen.name} 已在陣中`, '#fca5a5', 16, 0.95);
        return false;
      }
      if (this.trial?.allowedFactions?.length && !this.trial.allowedFactions.includes(gen.faction)) {
        const eligibleFallback = this.getPromotionCandidates(tower).some((c) => c.id === gen.id);
        if (!eligibleFallback) {
          this.vfx.spawnText(tower.homeX, tower.homeY - 42, '史實試煉禁止此陣營', '#fca5a5', 16, 1.0);
          return false;
        }
      }
      const cost = getPromotionCost(gen);
      if (this.gold < cost) {
        this.vfx.spawnText(tower.homeX, tower.homeY - 42, '軍餉不足', '#fca5a5', 16, 0.9);
        return false;
      }

      this.gold -= cost;
      tower.invested += cost;
      tower.gen = gen;
      tower.level = 3;
      tower.autoSkill = resolveAutoSkillSpec(gen);
      tower.autoSkillTimer = 3.5;
      tower.rage = 25;
      tower.summonTimer = gen.trait?.type === 'summon' ? Math.min(4.0, (gen.trait.interval || 9) * 0.5) : 0;
      tower.healAllyTimer = gen.trait?.type === 'healer_ally' ? 1.5 : 0;
      this.getImage(gen.img);

      if (tower.role === 'vanguard') {
        this.syncBarracksSquad(tower, { healFull: true, promoteGeneral: true });
      }

      const fColor = FACTIONS[gen.faction]?.light || '#fde047';
      this.vfx.spawnLevelUpPillar(tower.homeX, tower.homeY, fColor);
      this.vfx.spawnShockwave(tower.homeX, tower.homeY, 118, fColor, 0.62, 8, true);
      this.vfx.spawnCalligraphy(tower.homeX, tower.homeY - 76, `${gen.name} 親臨坐鎮！`, '#fef08a', '#7c2d12', 26, 1.35);
      this.vfx.spawnParticles(tower.homeX, tower.homeY, 26, fColor, { speed: 165, size: 5, life: 0.58 });
      this.recomputeBonds();
      audio.playUpgrade();
      this.emitHud();
      return true;
    }

    if (tower.level === 3) {
      if (!tower.gen || (choiceId !== 'A' && choiceId !== 'B')) return false;
      const chosenBranch = tower.gen.branches?.find((b) => b.id === choiceId) || { id: choiceId, name: `覺醒${choiceId}`, mods: {} };
      const cost = getAwakeningCost(tower.gen);
      if (this.gold < cost) {
        this.vfx.spawnText(tower.homeX, tower.homeY - 42, '軍餉不足', '#fca5a5', 16, 0.9);
        return false;
      }

      this.gold -= cost;
      tower.invested += cost;
      tower.branchId = chosenBranch.id;
      tower.branch = chosenBranch;
      tower.level = 4;

      if (tower.role === 'vanguard') {
        this.syncBarracksSquad(tower, { healFull: true });
      }

      this.vfx.spawnShockwave(tower.homeX, tower.homeY, 132, '#fde047', 0.68, 9, true);
      this.vfx.spawnLevelUpPillar(tower.homeX, tower.homeY, '#fde047');
      this.vfx.spawnCalligraphy(tower.homeX, tower.homeY - 76, `神將覺醒・${chosenBranch.name}`, '#fef08a', '#7c2d12', 26, 1.3);
      this.vfx.spawnParticles(tower.homeX, tower.homeY, 28, '#fde047', { speed: 175, size: 5.2, life: 0.6 });
      audio.playUpgrade();
      this.emitHud();
      return true;
    }

    return false;
  }

  sellTower(slotId) {
    const idx = this.towers.findIndex((t) => t.slotId === slotId);
    if (idx === -1) return false;
    const tower = this.towers[idx];
    this.releaseAllBlocked(tower);
    for (const s of tower.soldiers || []) {
      this.releaseAllBlocked(s);
    }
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
    if (!tower || tower.role !== 'vanguard') return false;
    this.aimingStratagem = null;
    this.aimingHeroMove = false;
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
    if (!tower || tower.role !== 'vanguard') return false;
    const st = this.getEffectiveStats(tower);
    const maxR = st.range * 1.05;
    const dx = x - tower.homeX;
    const dy = y - tower.homeY;
    const d = Math.hypot(dx, dy);
    const rx = d > maxR ? tower.homeX + (dx / d) * maxR : x;
    const ry = d > maxR ? tower.homeY + (dy / d) * maxR : y;

    tower.rallyX = clamp(rx, 24, BASE_W - 24);
    tower.rallyY = clamp(ry, 40, BASE_H - 24);
    this.releaseAllBlocked(tower);
    for (const s of tower.soldiers || []) {
      this.releaseAllBlocked(s);
      if (s.respawnTimer <= 0 && this.paused) {
        s.x = clamp(tower.rallyX + (s.offsetX || 0), 24, BASE_W - 24);
        s.y = clamp(tower.rallyY + (s.offsetY || 0), 40, BASE_H - 24);
      }
    }
    this.syncTowerSquadSummary(tower);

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
    const dm = this.decreeMod;
    const mm = this.metaMods;
    const role = tower.role || tower.gen?.role || 'vanguard';
    const antiAir = role === 'archer' || role === 'strategist';

    // Aura bonus from nearby promoted support generals
    let auraBonus = 0;
    for (const other of this.towers) {
      if (other !== tower && other.sealedClicks <= 0 && other.gen?.buffAura > 0) {
        const d = Math.hypot(other.homeX - tower.homeX, other.homeY - tower.homeY);
        if (d <= other.gen.range * 1.18) {
          auraBonus += other.gen.buffAura * (1 + (other.level - 1) * 0.2);
        }
      }
    }

    // Map gimmick: high_wall
    const onHighWall = this.map?.gimmick?.id === 'high_wall' && tower.slotType === 'wall';
    const wallRangeMult = onHighWall ? 1.22 : 1;
    const wallCritBonus = onHighWall ? 0.10 : 0;

    // Map gimmick: dangyang_bridge
    const onBridge =
      role === 'vanguard' &&
      (this.isPointInBridgeZone(tower.rallyX, tower.rallyY) || this.isPointInBridgeZone(tower.homeX, tower.homeY));

    const rallyMult = this.rallyTimer > 0 ? 1.38 : 1;
    const roleDmgMult = role === 'strategist' ? (mm.strategistDmgMult || 1) : 1;
    const roleCritBonus = role === 'archer' ? (mm.archerCritBonus || 0) : 0;

    // Lv.1 / Lv.2 base tower (no general assigned yet)
    if (!tower.gen) {
      const baseDef = tower.baseDef || BASE_TOWERS[role] || BASE_TOWERS.vanguard;
      const lv = baseDef.levels[tower.level] || baseDef.levels[1];
      const dmgType = lv.dmgType || ROLES[role]?.dmgType || 'phys';
      const typeDmgBonus = dmgType === 'mag' ? dm.magDmgMult : dm.physDmgMult;

      const dmg =
        lv.dmg *
        roleDmgMult *
        (mm.dmgMult || 1) *
        (1 + Math.min(auraBonus, 0.65) + dm.dmgMult + typeDmgBonus);

      const rate = lv.rate * (mm.rateMult || 1) * (1 + dm.rateMult) * rallyMult;
      const range = lv.range * wallRangeMult * (1 + dm.rangeMult);
      const aoe = ((lv.aoe || 0) + (dm.aoeBonus || 0)) * (role === 'siege' ? (mm.siegeAoeMult || 1) : 1);
      const critChance = clamp(0.05 + roleCritBonus + wallCritBonus + dm.critChance, 0, 0.95);
      const critMult = 1.65 + dm.critMult;
      const armorShred = clamp((lv.armorShred || 0) + dm.armorShredBonus, 0, 0.78);
      const maxHp = Math.round((lv.hp || 230) * (mm.vanguardHpMult || 1) * (1 + dm.vanguardHpMult));
      const blockCap = (lv.blockCap || 3) + (dm.vanguardBlockBonus || 0) + (onBridge ? 2 : 0);
      const armor = clamp((lv.armor || 0.22) + dm.vanguardArmorBonus - (tower.armorShred || 0), 0, 0.7);

      return {
        dmg,
        rate,
        range,
        aoe,
        dmgType,
        antiAir,
        antiCav: lv.antiCav || 0,
        slow: lv.slow || 0,
        multi: lv.multi || 1,
        critChance,
        critMult,
        armorShred,
        maxHp,
        blockCap,
        armor,
        dmgTakenMult: onBridge ? 0.70 : 1.0,
        rageGainMult: 1,
        onHighWall,
        onBridge,
        loneWolfActive: false,
        treasure: {},
        treasureGoldBonus: 0,
        treasureSlowBonus: 0,
        treasureBurnMult: 1,
      };
    }

    // Lv.3 / Lv.4 promoted & awakened general tower
    const g = tower.gen;
    const lvlDmg = tower.level === 3 ? 1.85 : 2.55;
    const lvlRate = tower.level === 3 ? 1.15 : 1.28;
    const lvlRange = tower.level === 3 ? 1.10 : 1.20;
    const lvlHp = tower.level === 3 ? 1.55 : 2.15;

    const br = tower.branch?.mods || {};
    const tr = this.getEquippedTreasure(g.id)?.stats || {};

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

    const stackPct = g.trait?.killStack ? (g.trait.stackPct || 0.04) * (tower.killStacks || 0) : 0;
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
      (g.blockCap || 3) +
      (br.blockBonus || 0) +
      (tr.blockBonus || 0) +
      (dm.vanguardBlockBonus || 0) +
      (onBridge ? 2 : 0);

    const armor = clamp(
      (g.armor || 0.22) + (tr.armor || 0) + dm.vanguardArmorBonus - (tower.armorShred || 0),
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
      dmgType: g.dmgType,
      antiAir,
      antiCav: g.antiCav || 0,
      slow: g.slow || 0,
      multi: g.multi || 1,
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

  // ==================== Ultimates & Auto Skills ====================
  executeUltimateEffect(cx, cy, g, dmg, radius, originX, originY, towerRef = null, towerStats = null) {
    const src = { ...g, _tower: towerRef, armorShred: Math.max(g.armorShred || 0, towerStats?.armorShred || 0) };
    audio.playUltimate(g.id, g.ultType);
    this.vfx.addShake(g.ultType === 'barrage' || g.ultType === 'vortex' ? 12 : 8);
    this.vfx.spawnShockwave(originX, originY, 125, g.ultColor || '#fde047', 0.55, 8, false);
    this.vfx.spawnCalligraphy(originX, originY - 68, `【${g.ultName}】`, g.ultColor || '#fde047', '#1c1917', 23, 1.25);

    if (g.ultType === 'rally') {
      this.rallyTimer = Math.max(this.rallyTimer, 5.5);
      for (const ally of this.towers) {
        if (ally !== towerRef && ally.gen) ally.rage = Math.min(ally.gen.maxRage, ally.rage + 28);
        if (ally.role === 'vanguard') {
          for (const s of ally.soldiers || []) {
            if (s.respawnTimer <= 0 && s.hp > 0) {
              s.hp = Math.min(s.maxHp, s.hp + Math.round(s.maxHp * 0.25));
              s.shield = Math.max(s.shield || 0, Math.round(s.maxHp * 0.2));
            }
          }
          this.syncTowerSquadSummary(ally);
        }
        this.vfx.spawnRing(ally.x, ally.y, 65, g.ultColor || '#fde047', 0.5, 4);
      }
      if (this.hero && this.hero.respawnTimer <= 0) {
        this.hero.hp = Math.min(this.hero.maxHp, this.hero.hp + Math.round(this.hero.maxHp * 0.25));
        this.hero.shield = Math.max(this.hero.shield || 0, Math.round(this.hero.maxHp * 0.2));
      }
      this.damageArea(cx, cy, radius, dmg * 0.72, 'mag', src);
      this.vfx.spawnRing(cx, cy, radius, g.ultColor || '#fde047', 0.65, 6);
    } else if (g.ultType === 'fire_wall') {
      this.vfx.spawnZone('fire', cx, cy, radius * 0.85, 4.5, '#fb923c', (towerStats?.dmg || dmg / 4) * 0.95, 0.15);
      this.vfx.spawnFirestorm(cx, cy, radius * 0.92);
      this.damageArea(cx, cy, radius, dmg * 0.7, 'mag', { ...src, vfx: 'fire' }, { burn: 32, _towerStats: towerStats || undefined });
    } else if (g.ultType === 'poison_cloud') {
      this.vfx.spawnZone('poison', cx, cy, radius * 0.9, 5.0, '#4ade80', (towerStats?.dmg || dmg / 4) * 0.85, 0.42);
      this.damageArea(cx, cy, radius, dmg * 0.6, 'mag', src, { poison: 30, slow: 0.45, _towerStats: towerStats || undefined });
      this.vfx.spawnParticles(cx, cy, 32, '#4ade80', { speed: 165, size: 7, life: 0.75 });
    } else if (g.ultType === 'storm') {
      this.vfx.spawnZone('bagua', cx, cy, radius * 0.78, 3.2, '#fde047', 0, 0.55);
      const hits = this.getEnemiesInRadius(cx, cy, radius);
      hits.slice(0, 8 + Math.round(this.decreeMod.lightningBounce || 0)).forEach((e) => {
        this.vfx.spawnBolt(e.x + (Math.random() - 0.5) * 40, e.y - 240, e.x, e.y, g.ultColor || '#fde047', 5, 0.35);
        this.applyDamage(e, dmg, 'mag', src, { slow: 0.5, stun: 0.35 });
      });
      if (hits.length === 0) {
        this.vfx.spawnBolt(cx, cy - 260, cx, cy, g.ultColor || '#fde047', 6, 0.38);
      }
      this.vfx.spawnShockwave(cx, cy, radius, g.ultColor || '#fde047', 0.55, 7, true);
    } else if (g.ultType === 'slash_wave') {
      const ang = Math.atan2(cy - originY, cx - originX);
      if (towerRef) towerRef.facing = cx >= originX ? 1 : -1;
      this.vfx.spawnSlash(originX, originY, ang, radius * 0.78, g.ultColor || '#fde047', 26, 0.4);
      this.vfx.spawnSlash(cx, cy, ang, radius * 0.55, '#fef9c3', 16, 0.32);
      this.damageArea(cx, cy, radius, dmg, 'phys', src, { armorShred: 0.45, stun: 0.25 });
      this.vfx.spawnParticles(cx, cy, 28, g.ultColor || '#fde047', { speed: 210, size: 6, life: 0.55 });
    } else if (g.ultType === 'arrow_rain') {
      for (let i = 0; i < 14; i++) {
        const rx = cx + (Math.random() - 0.5) * radius * 1.4;
        const ry = cy + (Math.random() - 0.5) * radius * 0.9;
        this.vfx.spawnBolt(rx - 65, ry - 180, rx, ry, g.ultColor || '#fde047', 2.5, 0.28);
        this.vfx.spawnParticles(rx, ry, 4, g.ultColor || '#fde047', { speed: 70, size: 3, life: 0.35 });
      }
      this.damageArea(cx, cy, radius, dmg, 'phys', src, { armorShred: 0.3 });
    } else if (g.ultType === 'pierce') {
      const ang = Math.atan2(cy - originY, cx - originX);
      this.vfx.spawnBeam(originX, originY - 12, originX + Math.cos(ang) * radius * 1.8, originY + Math.sin(ang) * radius * 1.8, g.ultColor || '#fde047', 14, 0.38);
      this.vfx.spawnSlash(cx, cy, ang, 78, '#fef9c3', 16, 0.3);
      this.damageArea(cx, cy, radius, dmg * 1.05, 'phys', src, { armorShred: 0.5, stun: 0.25 });
      this.vfx.spawnParticles(cx, cy, 26, g.ultColor || '#fde047', { speed: 220, size: 5, life: 0.55 });
    } else if (g.ultType === 'barrage') {
      for (let i = 0; i < 6; i++) {
        const rx = cx + (Math.random() - 0.5) * radius * 1.1;
        const ry = cy + (Math.random() - 0.5) * radius * 0.85;
        this.vfx.spawnShockwave(rx, ry, 76, g.ultColor || '#fb923c', 0.48, 6, false);
        this.vfx.spawnParticles(rx, ry, 10, '#fb923c', { speed: 150, upward: 45, size: 5, life: 0.55 });
      }
      this.damageArea(cx, cy, radius * 1.05, dmg, 'aoe', src, { stun: 0.42 });
    } else {
      this.vfx.spawnShockwave(cx, cy, radius, g.ultColor || '#fde047', 0.58, 9, true);
      this.vfx.spawnParticles(cx, cy, 30, g.ultColor || '#fde047', { speed: 190, size: 6, life: 0.6 });
      this.damageArea(cx, cy, radius, dmg, g.dmgType || 'mag', src, { slow: 0.55, armorShred: 0.4, stun: 0.35 });
    }
  }

  triggerUltimate(slotId) {
    const tower = this.getTowerAtSlot(slotId);
    if (!tower || !tower.gen || tower.level < 3 || tower.sealedClicks > 0 || tower.rage < tower.gen.maxRage) {
      return false;
    }
    const g = tower.gen;
    const stats = this.getEffectiveStats(tower);
    tower.rage = 0;
    tower.ultGlow = 1.0;
    tower.anim = 1.0;
    tower.ultAnim = 0.85;
    if (tower.role === 'vanguard' && tower.soldiers?.[0]) {
      tower.soldiers[0].ultAnim = 0.85;
    }

    const range = Math.max(stats.range * 1.25, g.ultRadius);
    const target = this.findBestTarget(tower, range * 1.4, stats.antiAir);
    const cx = target ? target.x : tower.x;
    const cy = target ? target.y : tower.y;
    const radius = g.ultRadius * (1 + (tower.level - 1) * 0.12);
    const dmg = stats.dmg * g.ultPower;

    this.executeUltimateEffect(cx, cy, g, dmg, radius, tower.x, tower.y, tower, stats);
    this.emitHud();
    return true;
  }

  triggerAutoSkill(tower, target, stats) {
    const spec = tower?.autoSkill;
    const g = tower?.gen;
    if (!spec || !g) return;

    tower.autoSkillTimer = spec.cd;
    tower.skillAnim = 0.65;
    tower.anim = 0.85;
    if (tower.role === 'vanguard' && tower.soldiers?.[0]) {
      tower.soldiers[0].skillAnim = 0.65;
    }

    const color = g.ultColor || FACTIONS[g.faction]?.light || '#fde047';
    const powerDmg = stats.dmg * (spec.powerMult || 2.1);
    const tx = target ? target.x : tower.x;
    const ty = target ? target.y : tower.y;
    const originX = tower.role === 'vanguard' ? tower.x : tower.homeX;
    const originY = tower.role === 'vanguard' ? tower.y : tower.homeY - 22;
    const src = {
      ...g,
      _tower: tower,
      id: `autoskill_${spec.id}`,
      armorShred: Math.max(g.armorShred || 0, stats.armorShred),
      hitAir: spec.kind === 'cluster_bomb' ? false : stats.antiAir,
    };

    this.vfx.spawnText(originX, originY - 52, `「${spec.name}」`, color, 17, 1.05);
    this.vfx.spawnRing(originX, originY, 54, color, 0.42, 4);

    switch (spec.kind) {
      case 'sniper': {
        if (!target) break;
        this.vfx.spawnBeam(originX, originY, tx, ty, '#fef08a', 6, 0.28);
        this.vfx.spawnArmorShatter(tx, ty, 6, '#e2e8f0');
        const critDmg = powerDmg * Math.max(2.5, stats.critMult || 2.5);
        this.applyDamage(target, critDmg, 'phys', { ...src, armorShred: 0.45 }, { armorShred: 0.45 });
        this.vfx.spawnCalligraphy(tx, ty - 42, '狙殺！', '#fef08a', '#7f1d1d', 20, 0.8);
        audio.playCrit?.();
        break;
      }
      case 'cleave': {
        const ang = Math.atan2(ty - originY, tx - originX);
        this.vfx.spawnSlash(originX, originY, ang, 105, color, 20, 0.34);
        this.vfx.spawnShockwave(originX, originY, 105, color, 0.42, 6, false);
        this.damageArea(originX, originY, 108, powerDmg, 'phys', src, { armorShred: 0.3, hitAir: false });
        break;
      }
      case 'shield_bash': {
        this.vfx.spawnShockwave(originX, originY, 110, color, 0.48, 7, false);
        const hits = this.getEnemiesInRadius(originX, originY, 112).filter((e) => !e.def.flying);
        for (const e of hits) {
          this.knockbackEnemy(e, 48);
          this.applyDamage(e, powerDmg, 'phys', src, { stun: 0.9, armorShred: 0.3 });
        }
        if (tower.role === 'vanguard') {
          for (const s of tower.soldiers || []) {
            if (s.respawnTimer <= 0 && s.hp > 0) {
              s.shield = Math.max(s.shield || 0, Math.round(s.maxHp * 0.25));
            }
          }
          this.syncTowerSquadSummary(tower);
        }
        break;
      }
      case 'lightning_chain': {
        if (!target) break;
        const chain = [target];
        for (const e of this.enemies) {
          if (chain.length >= 4) break;
          if (!e.dead && !e.charmTimer && !chain.includes(e) && Math.hypot(e.x - target.x, e.y - target.y) <= 165) {
            chain.push(e);
          }
        }
        let px = originX;
        let py = originY;
        chain.forEach((e, idx) => {
          this.vfx.spawnBolt(px, py, e.x, e.y, color, idx === 0 ? 4.5 : 3, 0.28);
          this.applyDamage(e, powerDmg * Math.pow(0.84, idx), 'mag', src, { slow: 0.35 });
          px = e.x;
          py = e.y;
        });
        break;
      }
      case 'fire_burst': {
        this.vfx.spawnZone('fire', tx, ty, 75, 3.2, '#fb923c', stats.dmg * 0.72, 0.1);
        this.vfx.spawnShockwave(tx, ty, 88, '#fb923c', 0.45, 7, false);
        this.damageArea(tx, ty, 88, powerDmg, 'mag', { ...src, vfx: 'fire', burn: 28 }, { burn: 28 });
        break;
      }
      case 'frost_nova': {
        this.vfx.spawnZone('frost', tx, ty, 92, 3.0, '#7dd3fc', stats.dmg * 0.35, 0.55);
        this.vfx.spawnRing(tx, ty, 96, '#bae6fd', 0.45, 6);
        const hits = this.getEnemiesInRadius(tx, ty, 96);
        for (const e of hits) {
          if (!e.def.boss) e.freezeTimer = Math.max(e.freezeTimer, 1.4);
          this.applyDamage(e, powerDmg, 'mag', src, { slow: 0.55 });
        }
        break;
      }
      case 'charm_wave': {
        this.vfx.spawnRing(tx, ty, 92, '#f472b6', 0.48, 5);
        const nonBoss = this.getEnemiesInRadius(tx, ty, 110).find((e) => !e.def.boss && !e.charmTimer);
        if (nonBoss) {
          nonBoss.charmTimer = Math.max(nonBoss.charmTimer, 2.8);
          this.releaseAllBlockedEnemy(nonBoss);
          this.vfx.spawnCalligraphy(nonBoss.x, nonBoss.y - 44, '惑！', '#f472b6', '#500724', 22, 0.85);
        } else if (target) {
          target.slowAmt = Math.max(target.slowAmt, 0.4);
          target.slowTimer = Math.max(target.slowTimer, 2.4);
        }
        this.damageArea(tx, ty, 96, powerDmg * 0.85, 'mag', src);
        break;
      }
      case 'heal_ward': {
        this.vfx.spawnZone('heal', originX, originY, 130, 2.2, '#4ade80', 0, 0);
        for (const ally of this.towers) {
          if (ally.role !== 'vanguard') continue;
          for (const s of ally.soldiers || []) {
            if (s.respawnTimer <= 0 && s.hp > 0 && Math.hypot(s.x - originX, s.y - originY) <= stats.range * 1.45) {
              s.hp = Math.min(s.maxHp, s.hp + Math.round(s.maxHp * 0.22));
              s.shield = Math.max(s.shield || 0, Math.round(s.maxHp * 0.2));
              this.vfx.spawnBeam(originX, originY, s.x, s.y - 12, '#4ade80', 4, 0.3);
            }
          }
          this.syncTowerSquadSummary(ally);
        }
        if (this.hero && this.hero.respawnTimer <= 0) {
          this.hero.hp = Math.min(this.hero.maxHp, this.hero.hp + Math.round(this.hero.maxHp * 0.22));
          this.hero.shield = Math.max(this.hero.shield || 0, Math.round(this.hero.maxHp * 0.2));
          this.vfx.spawnBeam(originX, originY, this.hero.x, this.hero.y - 16, '#4ade80', 5, 0.34);
        }
        if (target) this.damageArea(tx, ty, 78, powerDmg * 0.65, 'mag', src);
        break;
      }
      case 'cluster_bomb': {
        if (!target) break;
        this.vfx.spawnShockwave(tx, ty, 78, '#fb923c', 0.45, 7, false);
        this.damageArea(tx, ty, 78, powerDmg * 0.85, 'aoe', src, { hitAir: false, stun: 0.45 });
        for (let k = 0; k < 4; k++) {
          const ang = (Math.PI * 2 * k) / 4 + Math.random() * 0.4;
          const bx = tx + Math.cos(ang) * 48;
          const by = ty + Math.sin(ang) * 34;
          this.vfx.spawnRing(bx, by, 54, '#f97316', 0.38, 4.5);
          this.vfx.spawnParticles(bx, by, 8, '#fb923c', { speed: 120, upward: 30, size: 4, life: 0.42 });
          this.damageArea(bx, by, 62, powerDmg * 0.45, 'aoe', src, { hitAir: false });
        }
        break;
      }
      case 'multi_shot': {
        const targets = this.enemies
          .filter((e) => !e.dead && !e.charmTimer && Math.hypot(e.x - originX, e.y - originY) <= stats.range * 1.15)
          .sort((a, b) => (b.def.flying ? 1 : 0) - (a.def.flying ? 1 : 0) || b.progress - a.progress)
          .slice(0, 4);
        if (targets.length === 0 && target) targets.push(target);
        for (const tg of targets) {
          this.projectiles.push({
            x: originX,
            y: originY,
            tx: tg.x,
            ty: tg.y,
            target: tg,
            speed: 620,
            dmg: powerDmg * 0.65,
            dmgType: 'phys',
            aoe: 0,
            color,
            style: 'arrow',
            ang: Math.atan2(tg.y - originY, tg.x - originX),
            source: src,
            extra: { _towerStats: stats },
          });
        }
        break;
      }
      case 'poison_mist': {
        this.vfx.spawnZone('poison', tx, ty, 78, 3.8, '#4ade80', stats.dmg * 0.68, 0.38);
        this.vfx.spawnParticles(tx, ty, 18, '#4ade80', { speed: 120, size: 5.5, life: 0.6 });
        this.damageArea(tx, ty, 82, powerDmg * 0.85, 'mag', src, { poison: 28, slow: 0.38 });
        break;
      }
      default:
        this.damageArea(originX, originY, 96, powerDmg, g.dmgType || 'phys', src);
    }
  }

  // ==================== Field Hero (親征主將) ====================
  createFieldHero() {
    const allowedF = this.trial?.allowedFactions?.length ? this.trial.allowedFactions : null;
    const isAllowed = (g) => g && (!allowedF || allowedF.includes(g.faction));

    let gen = this.saveState?.heroId ? GENERAL_MAP[this.saveState.heroId] : null;
    if (!isAllowed(gen)) {
      const squadIds = Array.isArray(this.saveState?.squad) ? this.saveState.squad : DEFAULT_SQUAD;
      gen = squadIds.map((id) => GENERAL_MAP[id]).find((g) => isAllowed(g)) || null;
    }
    if (!isAllowed(gen)) {
      gen = Object.values(GENERAL_MAP).find((g) => isAllowed(g)) || GENERAL_MAP.zhao_yun;
    }
    if (!gen) return null;

    this.getImage(gen.img);

    // Spawn at ~32% along map.paths[0]
    let sx = BASE_W * 0.45;
    let sy = BASE_H * 0.50;
    const path = this.map?.paths?.[0];
    if (Array.isArray(path) && path.length >= 2) {
      let total = 0;
      const lens = [];
      for (let i = 0; i < path.length - 1; i++) {
        const d = Math.hypot((path[i + 1][0] - path[i][0]) * BASE_W, (path[i + 1][1] - path[i][1]) * BASE_H);
        lens.push(d);
        total += d;
      }
      let targetDist = total * 0.32;
      for (let i = 0; i < lens.length; i++) {
        if (targetDist <= lens[i] || i === lens.length - 1) {
          const t = lens[i] > 1e-4 ? clamp(targetDist / lens[i], 0, 1) : 0;
          sx = (path[i][0] + (path[i + 1][0] - path[i][0]) * t) * BASE_W;
          sy = (path[i][1] + (path[i + 1][1] - path[i][1]) * t) * BASE_H;
          break;
        }
        targetDist -= lens[i];
      }
    }
    sx = clamp(sx, 60, BASE_W - 60);
    sy = clamp(sy, 80, BASE_H - 60);

    const isVanguard = gen.role === 'vanguard';
    const maxHp = isVanguard ? Math.max(760, gen.hp || 900) : 520;
    return {
      gen,
      x: sx,
      y: sy,
      targetX: sx,
      targetY: sy,
      moving: false,
      level: 1,
      xp: 0,
      nextXp: 100,
      hp: maxHp,
      maxHp,
      shield: 0,
      armor: isVanguard ? 0.34 : 0.18,
      dmg: Math.round(gen.dmg * 1.12),
      rate: gen.rate * 1.15,
      range: isVanguard ? 76 : 210,
      cd: 0,
      skillCd: 0,
      skillMaxCd: 10,
      ultCd: 0,
      ultMaxCd: 22,
      respawnTimer: 0,
      respawnTotal: 14,
      blocking: [],
      facing: -1,
      animState: 'idle',
      attackAnim: 0,
      skillAnim: 0,
      ultAnim: 0,
      hurtAnim: 0,
      lastHitTime: -10,
      seed: 1.7,
    };
  }

  startHeroMoveMode() {
    if (!this.hero || this.hero.respawnTimer > 0) return false;
    this.aimingHeroMove = true;
    this.aimingStratagem = null;
    this.rallyingSlotId = null;
    audio.playUiClick();
    this.emitHud();
    return true;
  }

  cancelHeroMoveMode() {
    if (!this.aimingHeroMove) return;
    this.aimingHeroMove = false;
    this.emitHud();
  }

  commandHeroMove(x, y) {
    if (!this.hero) return false;
    const cx = clamp(x, 36, BASE_W - 36);
    const cy = clamp(y, 56, BASE_H - 36);
    this.releaseAllBlocked(this.hero);
    this.hero.moving = true;
    this.hero.targetX = cx;
    this.hero.targetY = cy;
    this.aimingHeroMove = false;
    this.vfx.spawnHeroMoveMarker(cx, cy, FACTIONS[this.hero.gen.faction]?.light || '#68d391');
    audio.playUiClick();
    this.emitHud();
    return true;
  }

  gainHeroXp(amt) {
    const h = this.hero;
    if (!h || h.level >= 10 || amt <= 0) return;
    h.xp += amt;
    let leveled = false;
    while (h.level < 10 && h.xp >= h.nextXp) {
      h.xp -= h.nextXp;
      h.level++;
      h.nextXp = Math.round(h.nextXp * 1.28);
      h.maxHp = Math.round(h.maxHp * 1.10);
      h.dmg = Math.round(h.dmg * 1.09);
      h.hp = Math.min(h.maxHp, h.hp + Math.round(h.maxHp * 0.45));
      leveled = true;
    }
    if (leveled) {
      this.vfx.spawnLevelUpPillar(h.x, h.y, '#fde047');
      audio.playUpgrade();
    }
  }

  damageHero(rawDmg) {
    const h = this.hero;
    if (!h || h.respawnTimer > 0) return;
    h.lastHitTime = this.time;
    h.hurtAnim = 0.25;
    let dmg = Math.max(4, Math.round(rawDmg * (1 - h.armor)));
    if (h.shield > 0) {
      const ab = Math.min(h.shield, dmg);
      h.shield -= ab;
      dmg -= ab;
    }
    h.hp -= dmg;
    this.vfx.spawnParticles(h.x, h.y - 12, 4, '#fca5a5', { speed: 75, size: 3, life: 0.3 });
    if (h.hp <= 0) {
      h.hp = 0;
      h.shield = 0;
      h.moving = false;
      this.releaseAllBlocked(h);
      h.respawnTimer = h.respawnTotal;
      h.animState = 'die';
      this.vfx.spawnCalligraphy(h.x, h.y - 44, '主將暫退', '#fca5a5', '#450a0a', 24, 1.1);
      this.vfx.spawnInkSplash(h.x, h.y, 1.1, 'rgba(127, 29, 29, 0.5)');
    }
  }

  triggerHeroSkill() {
    const h = this.hero;
    if (!h || h.respawnTimer > 0 || h.skillCd > 0) return false;
    h.skillCd = h.skillMaxCd;
    h.skillAnim = 0.65;
    h.animState = 'skill';
    const g = h.gen;
    const color = g.ultColor || FACTIONS[g.faction]?.light || '#fde047';
    const src = { ...g, id: `hero_skill_${g.id}`, antiAir: g.role !== 'vanguard' && g.role !== 'siege' };

    this.vfx.spawnShockwave(h.x, h.y, 118, color, 0.5, 7, false);
    this.vfx.spawnCalligraphy(h.x, h.y - 62, `${g.name}・無雙技！`, color, '#1c1917', 24, 1.05);
    audio.playCrit?.();

    if (g.role === 'vanguard') {
      h.shield = Math.max(h.shield || 0, Math.round(h.maxHp * 0.25));
      const hits = this.getEnemiesInRadius(h.x, h.y, 125).filter((e) => !e.def.flying);
      for (const e of hits) {
        this.knockbackEnemy(e, 45);
        this.applyDamage(e, h.dmg * 2.6, 'phys', src, { stun: 0.8, armorShred: 0.35 });
      }
    } else if (g.role === 'archer') {
      const targets = this.enemies
        .filter((e) => !e.dead && !e.charmTimer && Math.hypot(e.x - h.x, e.y - h.y) <= h.range * 1.3)
        .sort((a, b) => (b.def.flying ? 1 : 0) - (a.def.flying ? 1 : 0) || b.progress - a.progress)
        .slice(0, 5);
      for (const tg of targets) {
        this.projectiles.push({
          x: h.x,
          y: h.y - 22,
          tx: tg.x,
          ty: tg.y,
          target: tg,
          speed: 620,
          dmg: h.dmg * 1.85,
          dmgType: 'phys',
          aoe: 0,
          color,
          style: 'arrow',
          ang: Math.atan2(tg.y - h.y, tg.x - h.x),
          source: src,
          extra: { armorShred: 0.3 },
        });
      }
    } else if (g.role === 'strategist') {
      this.vfx.spawnZone('frost', h.x, h.y, 145, 2.8, '#7dd3fc', h.dmg * 0.45, 0.55);
      const hits = this.getEnemiesInRadius(h.x, h.y, 145);
      for (const e of hits) {
        this.vfx.spawnBolt(h.x, h.y - 22, e.x, e.y, color, 4, 0.28);
        this.applyDamage(e, h.dmg * 2.4, 'mag', src, { slow: 0.55, stun: 0.7 });
      }
    } else {
      this.vfx.spawnFirestorm(h.x, h.y, 128);
      this.damageArea(h.x, h.y, 140, h.dmg * 2.8, 'aoe', src, { armorShred: 0.4, stun: 0.6, hitAir: false });
    }

    this.gainHeroXp(15);
    this.emitHud();
    return true;
  }

  triggerHeroUltimate() {
    const h = this.hero;
    if (!h || h.respawnTimer > 0 || h.ultCd > 0) return false;
    h.ultCd = h.ultMaxCd;
    h.ultAnim = 0.85;
    h.animState = 'ult';
    const g = h.gen;
    const target = this.enemies
      .filter((e) => !e.dead && !e.charmTimer && Math.hypot(e.x - h.x, e.y - h.y) <= 240)
      .sort((a, b) => b.progress - a.progress)[0];
    const cx = target ? target.x : h.x;
    const cy = target ? target.y : h.y;
    const dmg = h.dmg * Math.min(4.8, g.ultPower || 4.0);
    const radius = g.ultRadius || 165;

    this.executeUltimateEffect(cx, cy, g, dmg, radius, h.x, h.y, null, null);
    this.gainHeroXp(25);
    this.emitHud();
    return true;
  }

  updateHero(dt) {
    const h = this.hero;
    if (!h) return;
    if (h.attackAnim > 0) h.attackAnim = Math.max(0, h.attackAnim - dt);
    if (h.skillAnim > 0) h.skillAnim = Math.max(0, h.skillAnim - dt);
    if (h.ultAnim > 0) h.ultAnim = Math.max(0, h.ultAnim - dt);
    if (h.hurtAnim > 0) h.hurtAnim = Math.max(0, h.hurtAnim - dt);
    if (h.skillCd > 0) h.skillCd = Math.max(0, h.skillCd - dt);
    if (h.ultCd > 0) h.ultCd = Math.max(0, h.ultCd - dt);
    if (h.cd > 0) h.cd = Math.max(0, h.cd - dt);

    if (h.respawnTimer > 0) {
      h.respawnTimer = Math.max(0, h.respawnTimer - dt);
      h.animState = 'die';
      if (h.respawnTimer <= 0) {
        h.x = h.targetX;
        h.y = h.targetY;
        h.hp = h.maxHp;
        h.shield = 0;
        h.animState = 'idle';
        h.lastHitTime = -10;
        this.vfx.spawnShockwave(h.x, h.y, 92, FACTIONS[h.gen.faction]?.light || '#fde047', 0.55, 6, false);
        this.vfx.spawnCalligraphy(h.x, h.y - 54, '主將再臨！', '#fef08a', '#1c1917', 24, 1.0);
        audio.playBuild();
      }
      return;
    }

    if (h.moving) {
      const dx = h.targetX - h.x;
      const dy = h.targetY - h.y;
      const dist = Math.hypot(dx, dy);
      const step = 235 * dt;
      if (Math.abs(dx) > 0.5) h.facing = dx >= 0 ? 1 : -1;
      if (dist <= step + 2) {
        h.x = h.targetX;
        h.y = h.targetY;
        h.moving = false;
      } else {
        h.x += (dx / dist) * step;
        h.y += (dy / dist) * step;
        if (Math.random() < dt * 14) {
          this.vfx.spawnParticles(h.x, h.y + 2, 1, '#d6d3d1', { speed: 24, size: 3.2, life: 0.28 });
        }
      }
    } else if (h.blocking.length === 0 && (this.time - h.lastHitTime) >= 2.8 && h.hp < h.maxHp) {
      h.hp = Math.min(h.maxHp, h.hp + h.maxHp * 0.045 * dt);
    }

    // Combat attack
    if (h.cd <= 0 && !h.moving) {
      const isVanguard = h.gen.role === 'vanguard';
      let target = h.blocking.find((e) => !e.dead && !e.charmTimer) || null;
      if (!target) {
        const searchR = isVanguard ? 82 : h.range;
        target = this.enemies
          .filter((e) => !e.dead && !e.charmTimer && (!isVanguard || !e.def.flying) && Math.hypot(e.x - h.x, e.y - h.y) <= searchR)
          .sort((a, b) => (b.def.flying && !isVanguard ? 0.5 : 0) - (a.def.flying && !isVanguard ? 0.5 : 0) || b.progress - a.progress)[0] || null;
      }
      if (target) {
        h.cd = 1 / Math.max(0.25, h.rate);
        h.facing = target.x >= h.x ? 1 : -1;
        h.attackAnim = 0.45;
        const color = h.gen.ultColor || FACTIONS[h.gen.faction]?.light || '#fde047';
        const src = { ...h.gen, id: `hero_${h.gen.id}`, antiAir: !isVanguard };
        if (isVanguard || Math.hypot(target.x - h.x, target.y - h.y) <= 78) {
          this.vfx.spawnSlash(h.x, h.y, Math.atan2(target.y - h.y, target.x - h.x), 52, color, 11, 0.22);
          this.applyDamage(target, h.dmg, 'phys', src);
        } else {
          this.projectiles.push({
            x: h.x,
            y: h.y - 22,
            tx: target.x,
            ty: target.y,
            target,
            speed: h.gen.role === 'archer' ? 580 : 470,
            dmg: h.dmg,
            dmgType: h.gen.role === 'strategist' ? 'mag' : 'phys',
            aoe: h.gen.role === 'siege' ? 56 : 0,
            color,
            style: h.gen.role === 'archer' ? 'arrow' : h.gen.role === 'siege' ? 'cannon' : 'orb',
            ang: Math.atan2(target.y - h.y, target.x - h.x),
            source: src,
            extra: { hitAir: true },
          });
        }
        this.gainHeroXp(8);
        audio.playAttack(h.gen.role, h.gen.vfx, h.gen.id);
      } else {
        h.cd = 0.08;
      }
    }

    if (h.ultAnim > 0) h.animState = 'ult';
    else if (h.skillAnim > 0) h.animState = 'skill';
    else if (h.attackAnim > 0) h.animState = 'attack';
    else if (h.hurtAnim > 0) h.animState = 'hurt';
    else if (h.moving) h.animState = 'run';
    else h.animState = 'idle';
  }

  // ==================== Stratagems & Reinforcements (義兵) ====================
  activateStratagem(id) {
    const s = this.stratagems[id];
    if (!s || s.cd > 0 || !this.running) return;
    if (id === 'rally') {
      s.cd = s.maxCd;
      this.rallyTimer = 6.5;
      audio.playStratagem('rally');
      this.vfx.spawnCalligraphy(BASE_W / 2, 165, '鼓舞戰意！', '#fde047', '#7f1d1d', 30, 1.25);
      for (const t of this.towers) {
        if (t.gen) t.rage = Math.min(t.gen.maxRage, t.rage + 30);
        if (t.role === 'vanguard') {
          for (const sol of t.soldiers || []) {
            if (sol.respawnTimer <= 0 && sol.hp > 0) {
              sol.shield = Math.max(sol.shield || 0, Math.round(sol.maxHp * 0.25));
            }
          }
          this.syncTowerSquadSummary(t);
        }
        this.vfx.spawnRing(t.x, t.y, 70, '#fde047', 0.5, 5);
      }
      if (this.hero && this.hero.respawnTimer <= 0) {
        this.hero.shield = Math.max(this.hero.shield || 0, Math.round(this.hero.maxHp * 0.25));
      }
      this.emitHud();
      return;
    }
    this.rallyingSlotId = null;
    this.aimingHeroMove = false;
    this.aimingStratagem = this.aimingStratagem === id ? null : id;
    this.emitHud();
  }

  castStratagemAt(id, x, y) {
    const s = this.stratagems[id];
    if (!s || s.cd > 0) return;
    s.cd = s.maxCd;
    this.aimingStratagem = null;
    audio.playStratagem(id);
    if (id === 'reinforce') {
      const roadPt = this.computeNearestRoadPoint(x, y, Infinity);
      const distToRoad = Math.hypot(roadPt.x - x, roadPt.y - y);
      const sx = clamp(distToRoad <= 48 ? roadPt.x : x, 36, BASE_W - 36);
      const sy = clamp(distToRoad <= 48 ? roadPt.y : y, 56, BASE_H - 36);
      const wIdx = Math.max(0, this.waveIndex);
      const maxHp = Math.round(195 + wIdx * 32);
      const dmg = Math.round(20 + wIdx * 3.5);
      for (const off of MILITIA_OFFSETS) {
        const mx = clamp(sx + off.dx, 28, BASE_W - 28);
        const my = clamp(sy + off.dy, 48, BASE_H - 28);
        this.militia.push({
          uid: this.militiaUid++,
          kind: 'militia',
          x: mx,
          y: my,
          homeX: mx,
          homeY: my,
          hp: maxHp,
          maxHp,
          shield: 0,
          armor: 0.14,
          dmg,
          rate: 0.95,
          range: 150,
          cd: 0.15,
          lifeTimer: 18,
          maxLife: 18,
          blockCap: 1,
          blocking: [],
          facing: -1,
          state: 'idle',
          attackAnim: 0,
          hurtAnim: 0,
          lastHitTime: -10,
          seed: Math.random() * Math.PI * 2,
        });
      }
      this.vfx.spawnRing(sx, sy, 62, '#68d391', 0.48, 5);
      this.vfx.spawnParticles(sx, sy, 18, '#d6d3d1', { speed: 120, upward: 25, size: 4, life: 0.45 });
      this.vfx.spawnCalligraphy(sx, sy - 46, '義兵來援！', '#86efac', '#14532d', 26, 1.05);
    } else if (id === 'fire') {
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

  damageMilitia(m, rawDmg) {
    if (!m || m.hp <= 0 || m.lifeTimer <= 0) return;
    m.lastHitTime = this.time;
    m.hurtAnim = 0.22;
    let dmg = Math.max(3, Math.round(rawDmg * (1 - (m.armor || 0.14))));
    if (m.shield > 0) {
      const ab = Math.min(m.shield, dmg);
      m.shield -= ab;
      dmg -= ab;
    }
    m.hp -= dmg;
    this.vfx.spawnParticles(m.x, m.y - 8, 3, '#fca5a5', { speed: 60, size: 2.5, life: 0.24 });
    if (m.hp <= 0) {
      m.hp = 0;
      this.releaseAllBlocked(m);
    }
  }

  updateMilitia(dt) {
    for (let i = this.militia.length - 1; i >= 0; i--) {
      const m = this.militia[i];
      m.lifeTimer -= dt;
      if (m.attackAnim > 0) m.attackAnim = Math.max(0, m.attackAnim - dt);
      if (m.hurtAnim > 0) m.hurtAnim = Math.max(0, m.hurtAnim - dt);
      if (m.cd > 0) m.cd -= dt;

      if (m.lifeTimer <= 0 || m.hp <= 0) {
        this.releaseAllBlocked(m);
        this.vfx.spawnParticles(m.x, m.y - 8, 6, '#d6d3d1', { speed: 65, size: 3, life: 0.35 });
        this.militia.splice(i, 1);
        continue;
      }

      if (m.cd <= 0) {
        const blockedFoe = m.blocking.find((e) => !e.dead && !e.charmTimer);
        if (blockedFoe) {
          m.cd = 1 / m.rate;
          m.facing = blockedFoe.x >= m.x ? 1 : -1;
          m.attackAnim = 0.42;
          this.vfx.spawnSlash(m.x, m.y, Math.atan2(blockedFoe.y - m.y, blockedFoe.x - m.x), 30, '#86efac', 6, 0.16);
          this.applyDamage(blockedFoe, m.dmg, 'phys', { id: 'militia_spear' });
        } else {
          // Throw ranged javelin at nearest ground OR flying enemy!
          const tg = this.enemies
            .filter((e) => !e.dead && !e.charmTimer && Math.hypot(e.x - m.x, e.y - m.y) <= m.range)
            .sort((a, b) => (b.def.flying ? 1 : 0) - (a.def.flying ? 1 : 0) || Math.hypot(a.x - m.x, a.y - m.y) - Math.hypot(b.x - m.x, b.y - m.y))[0];
          if (tg) {
            m.cd = 1 / m.rate;
            m.facing = tg.x >= m.x ? 1 : -1;
            m.attackAnim = 0.42;
            this.projectiles.push({
              x: m.x,
              y: m.y - 18,
              tx: tg.x,
              ty: tg.y,
              target: tg,
              speed: 470,
              dmg: m.dmg,
              dmgType: 'phys',
              aoe: 0,
              color: '#fef08a',
              style: 'javelin',
              antiAir: true,
              ang: Math.atan2(tg.y - m.y, tg.x - m.x),
              source: { id: 'militia_javelin', antiAir: true },
              extra: { hitAir: true },
            });
          } else {
            m.cd = 0.1;
          }
        }
      }

      if (m.attackAnim > 0) m.state = 'attack';
      else if (m.hurtAnim > 0) m.state = 'hurt';
      else m.state = 'idle';
    }
  }

  // ==================== Map Interactables ====================
  findInteractableAt(x, y) {
    for (const it of this.interactables) {
      if (Math.hypot(x - it.px, y - it.py) <= 38) return it;
    }
    return null;
  }

  triggerInteractable(id) {
    const it = this.interactables.find((x) => x.id === id);
    if (!it || it.cd > 0) return false;
    if ((it.cost || 0) > 0 && this.gold < it.cost) {
      this.vfx.spawnText(it.px, it.py - 32, '軍餉不足', '#fca5a5', 16, 0.9);
      return false;
    }
    if (it.cost > 0) this.gold -= it.cost;
    it.cd = it.maxCd;

    const wMult = Math.pow(1.1, Math.max(0, this.waveIndex));
    const rad = it.radius || 120;

    if (it.effectType === 'rockslide') {
      const hits = this.getEnemiesInRadius(it.px, it.py, rad).filter((e) => !e.def.flying);
      for (const e of hits) {
        this.knockbackEnemy(e, 48);
        e.stunTimer = Math.max(e.stunTimer, e.def.boss ? 0.65 : 1.6);
        this.applyDamage(e, 160 * wMult, 'aoe', { id: 'int_rock', hitAir: false }, { hitAir: false });
      }
      this.vfx.spawnRockDebris(it.px, it.py, 18);
      this.vfx.spawnShockwave(it.px, it.py, rad, '#d6d3d1', 0.56, 8, false);
      this.vfx.addShake(11);
      this.vfx.spawnCalligraphy(it.px, it.py - 44, '滾木礌石！', '#fef08a', '#44403c', 28, 1.1);
      audio.playExecute?.();
    } else if (it.effectType === 'bridge_roar') {
      const hits = this.getEnemiesInRadius(it.px, it.py, rad);
      for (const e of hits) {
        this.knockbackEnemy(e, 85);
        e.stunTimer = Math.max(e.stunTimer, e.def.boss ? 0.55 : 1.4);
        this.applyDamage(e, 110 * wMult, 'phys', { id: 'int_roar', armorShred: 0.35 }, { armorShred: 0.35 });
      }
      this.vfx.spawnShockwave(it.px, it.py, rad, '#fde047', 0.65, 9, true);
      this.vfx.addShake(12);
      this.vfx.spawnCalligraphy(it.px, it.py - 46, '斷橋喝退！', '#fef08a', '#7c2d12', 30, 1.15);
      audio.playNamedSfx?.('bridge_roar', 0.85);
    } else if (it.effectType === 'fire_ship') {
      this.vfx.spawnFirestorm(it.px, it.py, rad);
      this.vfx.spawnZone('fire', it.px, it.py, rad, 4.8, '#fb923c', 55 * wMult, 0.15);
      this.damageArea(it.px, it.py, rad, 185 * wMult, 'mag', { id: 'strat_fire', vfx: 'fire', burn: 32 }, { burn: 32 });
      this.triggerChibiChainExplosion(it.px, it.py, 100 * wMult, 0);
      this.vfx.addShake(12);
      this.vfx.spawnCalligraphy(it.px, it.py - 46, '火船連環！', '#fdba74', '#7c2d12', 30, 1.15);
      audio.playNamedSfx?.('fire_ships', 0.85);
    } else if (it.effectType === 'star_lantern') {
      if (this.gimmickState?.id === 'seven_star_altar') {
        this.gimmickState.charge = (this.gimmickState.charge || 0) + 28;
        if (this.gimmickState.charge >= 100) {
          this.gimmickState.charge = 0;
          this.gimmickState.strikes = (this.gimmickState.strikes || 0) + 1;
          this.triggerSevenStarStrike(it.px, it.py);
        }
      }
      const targets = [...this.enemies]
        .filter((e) => !e.dead && !e.charmTimer)
        .sort((a, b) => (b.def.flying ? 1 : 0) - (a.def.flying ? 1 : 0) || b.progress - a.progress)
        .slice(0, 3);
      for (const e of targets) {
        this.vfx.spawnBolt(e.x, e.y - 260, e.x, e.y, '#fde047', 5.5, 0.36);
        this.applyDamage(e, 145 * wMult, 'mag', { id: 'int_star', ultColor: '#fde047' }, { stun: 0.5 });
      }
      this.vfx.spawnRing(it.px, it.py, 90, '#fde047', 0.5, 5);
      this.vfx.spawnCalligraphy(it.px, it.py - 46, '祈風七星！', '#fde047', '#312e81', 28, 1.1);
      audio.playNamedSfx?.('star_lamp', 0.85);
    }

    this.emitHud();
    return true;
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
        if (t.role === 'vanguard' && (this.isPointInBridgeZone(t.rallyX, t.rallyY) || this.isPointInBridgeZone(t.homeX, t.homeY))) {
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
      if (t.gen) t.rage = Math.min(t.gen.maxRage, t.rage + 20);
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

  findBestTarget(tower, range, allowAir = true) {
    const mode = tower.targetMode || 'first';
    let best = null;
    let bestScore = -Infinity;
    const tx = tower.role === 'vanguard' ? tower.x : tower.homeX;
    const ty = tower.role === 'vanguard' ? tower.y : tower.homeY;

    for (const e of this.enemies) {
      if (e.dead || e.charmTimer > 0) continue;
      if (!allowAir && e.def.flying) continue;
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

  advanceEnemyAlongPath(enemy, distance) {
    if (!enemy || !this.map?.paths?.[enemy.pathIdx]) return { x: enemy?.x || 0, y: enemy?.y || 0, seg: enemy?.seg || 0 };
    const path = this.map.paths[enemy.pathIdx];
    let x = enemy.x;
    let y = enemy.y;
    let seg = enemy.seg;
    let remaining = distance;
    while (remaining > 0 && seg + 1 < path.length) {
      const nextPt = path[seg + 1];
      const tx = nextPt[0] * BASE_W;
      const ty = nextPt[1] * BASE_H;
      const dx = tx - x;
      const dy = ty - y;
      const d = Math.hypot(dx, dy);
      if (d <= remaining) {
        x = tx;
        y = ty;
        remaining -= d;
        seg++;
      } else {
        x += (dx / d) * remaining;
        y += (dy / d) * remaining;
        remaining = 0;
      }
    }
    return { x, y, seg };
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
    const blockAir = extra.hitAir === false || source.hitAir === false;
    for (const e of this.getEnemiesInRadius(x, y, r)) {
      if (blockAir && e.def.flying) continue;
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

    // Record articulated death animation entry (cap max 40)
    if (this.dyingEnemies.length >= 40) this.dyingEnemies.shift();
    this.dyingEnemies.push({
      def,
      img: def.img,
      x: enemy.x,
      y: enemy.y,
      facing: enemy.facing || 1,
      seed: enemy.bobSeed || 0,
      timer: 0,
      maxTimer: 0.52,
      scale: def.scale || 1,
      airOffset: def.flying ? 38 : 0,
    });

    const trGold = killerTower?.gen ? (this.getEquippedTreasure(killerTower.gen.id)?.stats?.goldBonus || 0) : 0;
    const goldEarned = def.reward + (enemy.bountyGold || 0) + Math.round(this.decreeMod.killGoldBonus || 0) + trGold;
    this.gold += goldEarned;
    this.score += def.reward * (def.boss ? 6 : 1);
    if (killerTower) {
      killerTower.kills++;
      if (killerTower.gen?.trait?.type === 'execute' && killerTower.gen.trait.killStack) {
        killerTower.killStacks = Math.min(killerTower.gen.trait.maxStacks || 10, (killerTower.killStacks || 0) + 1);
      }
    }

    // Award field hero XP if alive (global for bosses, <=260px otherwise)
    if (this.hero && this.hero.respawnTimer <= 0) {
      if (def.boss || Math.hypot(enemy.x - this.hero.x, enemy.y - this.hero.y) <= 260) {
        this.gainHeroXp(def.boss ? 120 : def.elite ? 32 : 18);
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
    const tr = tower?.gen?.trait;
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

    const hitMeleeTargetsInRadius = (cx, cy, r, dmgAmt, stunSec = 0, shredAmt = 0) => {
      for (const t of this.towers) {
        if (t.role !== 'vanguard') continue;
        for (const s of t.soldiers || []) {
          if (s.respawnTimer <= 0 && s.hp > 0 && Math.hypot(s.x - cx, s.y - cy) <= r) {
            if (stunSec > 0) s.stunTimer = Math.max(s.stunTimer || 0, stunSec);
            if (shredAmt > 0) {
              s.armorShred = shredAmt;
              s.shredTimer = 4.5;
            }
            this.damageSoldier(s, dmgAmt);
          }
        }
        this.syncTowerSquadSummary(t);
      }
      for (const m of this.militia) {
        if (m.lifeTimer > 0 && m.hp > 0 && Math.hypot(m.x - cx, m.y - cy) <= r) {
          this.damageMilitia(m, dmgAmt);
        }
      }
      if (this.hero && this.hero.respawnTimer <= 0 && Math.hypot(this.hero.x - cx, this.hero.y - cy) <= r) {
        this.damageHero(dmgAmt);
      }
    };

    const bAtk = boss.atkScale || 1;
    if (skill === 'red_hare_charge') {
      audio.playNamedSfx?.('bridge_roar', 0.78);
      this.vfx.addShake(11);
      this.vfx.spawnShockwave(boss.x, boss.y, 155, '#ef4444', 0.55, 9, true);
      this.vfx.spawnCalligraphy(boss.x, boss.y - 68, '赤兔奔襲！', '#fecaca', '#7f1d1d', 30, 1.15);
      this.releaseAllBlockedEnemy(boss);
      hitMeleeTargetsInRadius(boss.x, boss.y, 155, (boss.def.meleeDmg || 55) * 1.45 * bAtk, 2.0, 0);
    } else if (skill === 'cleave_roar') {
      this.vfx.addShake(8);
      this.vfx.spawnSlash(boss.x, boss.y, boss.facing === 1 ? 0 : Math.PI, 105, '#f97316', 18, 0.35);
      this.vfx.spawnCalligraphy(boss.x, boss.y - 66, '碎甲重斬！', '#fdba74', '#7c2d12', 28, 1.0);
      hitMeleeTargetsInRadius(boss.x, boss.y, 115, (boss.def.meleeDmg || 48) * 2.1 * bAtk, 0, 0.25);
    } else if (skill === 'unyielding_shield') {
      boss.shield = Math.max(boss.shield || 0, Math.round(boss.maxHp * 0.16));
      this.vfx.spawnRing(boss.x, boss.y, 118, '#60a5fa', 0.52, 7);
      this.vfx.spawnCalligraphy(boss.x, boss.y - 66, '剛烈護體！', '#bfdbfe', '#1e3a8a', 28, 1.05);
      hitMeleeTargetsInRadius(boss.x, boss.y, 120, (boss.def.meleeDmg || 42) * 1.1 * bAtk, 0, 0);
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
        const label = tg.gen?.name || tg.baseDef?.name || '兵塔';
        tg.sealedClicks = 2;
        tg.sealType = 'rock';
        tg.sealedTimer = 8.0;
        this.vfx.spawnRockDebris(tg.homeX, tg.homeY - 10, 12);
        this.vfx.spawnCalligraphy(tg.homeX, tg.homeY - 58, '落石封陣！', '#e7e5e4', '#44403c', 26, 1.2);
        this.hooks.onBossAlert?.({ title: `${boss.def.name} 巨石壓封了 ${label}！（點擊 2 次碎石）` });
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
        const label = tg.gen?.name || tg.baseDef?.name || '兵塔';
        tg.sealedClicks = 3;
        tg.sealType = 'fog';
        tg.sealedTimer = 7.0;
        this.vfx.spawnRing(tg.homeX, tg.homeY, 85, '#7c3aed', 0.6, 6);
        this.vfx.spawnCalligraphy(tg.homeX, tg.homeY - 58, '陰謀暗封！', '#ddd6fe', '#2e1065', 26, 1.2);
        this.hooks.onBossAlert?.({ title: `${boss.def.name} 迷霧封印了 ${label}！（點擊 3 次驅散）` });
      }
    }
  }

  damageSoldier(soldier, rawDmg) {
    if (!soldier || soldier.respawnTimer > 0 || soldier.hp <= 0) return;
    const tower = soldier.tower;
    soldier.lastHitTime = this.time;
    soldier.hurtAnim = 0.24;
    const st = tower ? this.getEffectiveStats(tower) : { dmgTakenMult: 1 };
    const arm = clamp((soldier.armor || 0.2) - (soldier.armorShred || 0), 0, 0.72);
    let dmg = Math.max(4, Math.round(rawDmg * (1 - arm) * (st.dmgTakenMult || 1)));
    const totalHit = dmg;
    if (soldier.shield > 0) {
      const ab = Math.min(soldier.shield, dmg);
      soldier.shield -= ab;
      dmg -= ab;
    }
    soldier.hp -= dmg;
    this.vfx.spawnParticles(soldier.x, soldier.y - 10, 4, '#fca5a5', { speed: 75, size: 3, life: 0.3 });

    if (soldier.isGeneral && totalHit >= soldier.maxHp * 0.08) {
      this.vfx.spawnText(soldier.x, soldier.y - 62, `-${totalHit}`, '#f87171', 18, 0.8);
    }

    if (soldier.hp <= 0) {
      soldier.hp = 0;
      soldier.shield = 0;
      this.releaseAllBlocked(soldier);
      soldier.respawnTimer = soldier.respawnTotal || 6.5;
      soldier.state = 'die';
      if (tower) {
        soldier.x = tower.homeX;
        soldier.y = tower.homeY;
        if (soldier.isGeneral) {
          this.vfx.spawnCalligraphy(tower.homeX, tower.homeY - 40, '暫退重整', '#fca5a5', '#450a0a', 22, 1.0);
        }
        this.vfx.spawnInkSplash(soldier.x, soldier.y, soldier.isGeneral ? 1.0 : 0.65, 'rgba(127, 29, 29, 0.45)');
      }
    }
    if (tower) this.syncTowerSquadSummary(tower);
  }

  damageVanguard(tower, rawDmg) {
    if (!tower || tower.role !== 'vanguard') return;
    const targetSol = (tower.soldiers || []).find((s) => s.respawnTimer <= 0 && s.hp > 0);
    if (targetSol) {
      this.damageSoldier(targetSol, rawDmg);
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
    for (const it of this.interactables) {
      if (it.cd > 0) it.cd = Math.max(0, it.cd - dt);
    }
    for (let i = this.dyingEnemies.length - 1; i >= 0; i--) {
      const d = this.dyingEnemies[i];
      d.timer += dt;
      if (d.timer >= d.maxTimer) this.dyingEnemies.splice(i, 1);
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
    this.updateMilitia(dt);
    this.updateHero(dt);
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
      if (e.attackAnim > 0) e.attackAnim = Math.max(0, e.attackAnim - dt);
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
        e.shooting = false;
        continue;
      }
      if (e.stunTimer > 0) {
        e.stunTimer -= dt;
        e.shooting = false;
        continue;
      }

      // Shadow assassin vault leap parabola
      if (e.vaultTimer > 0) {
        e.vaultTimer = Math.max(0, e.vaultTimer - dt);
        const p = clamp(1 - e.vaultTimer / 0.45, 0, 1);
        e.x = e.vaultStartX + (e.vaultTargetX - e.vaultStartX) * p;
        e.y = e.vaultStartY + (e.vaultTargetY - e.vaultStartY) * p;
        if (Math.abs(e.vaultTargetX - e.vaultStartX) > 0.5) e.facing = e.vaultTargetX >= e.vaultStartX ? 1 : -1;
        if (Math.random() < dt * 28) {
          this.vfx.spawnParticles(e.x, e.y - 16, 1, '#6b21a8', { speed: 32, size: 4.5, life: 0.28 });
        }
        if (e.vaultTimer <= 0) {
          e.seg = e.vaultTargetSeg;
          e.progress += 68;
        }
        continue;
      }

      // Charmed enemy: walks back toward spawn & fights nearby enemies!
      if (e.charmTimer > 0) {
        e.shooting = false;
        e.charmTimer -= dt;
        e.charmAtkCd = (e.charmAtkCd || 0) - dt;
        const foe = this.enemies.find((o) => o !== e && !o.dead && !o.charmTimer && Math.hypot(o.x - e.x, o.y - e.y) <= 58);
        if (foe) {
          e.facing = foe.x >= e.x ? 1 : -1;
          if (e.charmAtkCd <= 0) {
            e.charmAtkCd = 0.72;
            e.attackAnim = 0.42;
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

      // Ranged enemy stop-and-shoot (archer / shaman / yellow_priestess) targeting soldiers / militia / hero
      e.shooting = false;
      if (e.def.stopAndShoot || e.def.id === 'archer' || e.def.id === 'shaman' || e.def.id === 'yellow_priestess') {
        const shootRange = e.def.shootRange || 168;
        let closest = null;
        let closestD = shootRange;
        let closestKind = null;

        for (const t of this.towers) {
          if (t.role !== 'vanguard' || t.sealedClicks > 0) continue;
          for (const sol of t.soldiers || []) {
            if (sol.respawnTimer > 0 || sol.hp <= 0) continue;
            const d = Math.hypot(sol.x - e.x, sol.y - e.y);
            if (d <= closestD) {
              closestD = d;
              closest = sol;
              closestKind = 'soldier';
            }
          }
        }
        for (const m of this.militia) {
          if (m.lifeTimer <= 0 || m.hp <= 0) continue;
          const d = Math.hypot(m.x - e.x, m.y - e.y);
          if (d <= closestD) {
            closestD = d;
            closest = m;
            closestKind = 'militia';
          }
        }
        if (this.hero && this.hero.respawnTimer <= 0) {
          const d = Math.hypot(this.hero.x - e.x, this.hero.y - e.y);
          if (d <= closestD) {
            closestD = d;
            closest = this.hero;
            closestKind = 'hero';
          }
        }

        if (closest && !e.blockedBy) {
          e.rangedCd = (e.rangedCd ?? 0.6) - dt;
          e.facing = closest.x >= e.x ? 1 : -1;
          if (e.rangedCd <= 0) {
            e.rangedCd = 2.0;
            e.attackAnim = 0.45;
            const isArrow = e.def.id === 'archer';
            this.projectiles.push({
              isEnemy: true,
              x: e.x,
              y: e.y - 18,
              tx: closest.x,
              ty: closest.y - 16,
              targetSoldier: closestKind === 'soldier' ? closest : null,
              targetMilitia: closestKind === 'militia' ? closest : null,
              targetHero: closestKind === 'hero' ? closest : null,
              targetTower: closestKind === 'soldier' ? closest.tower : null,
              speed: isArrow ? 410 : 330,
              dmg: 0.52 * (e.def.meleeDmg || 28) * (e.atkScale || 1),
              color: isArrow ? '#fb7185' : '#c084fc',
              style: isArrow ? 'enemy_arrow' : 'enemy_orb',
              ang: Math.atan2(closest.y - e.y, closest.x - e.x),
            });
          }
          if (e.def.stopAndShoot) {
            e.shooting = true;
            continue;
          }
        } else {
          e.rangedCd = Math.max(0.2, (e.rangedCd ?? 0.6) - dt);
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
    const blockers = [];
    for (const t of this.towers) {
      if (t.role !== 'vanguard' || t.sealedClicks > 0) continue;
      for (const s of t.soldiers || []) blockers.push(s);
    }
    if (this.hero && this.hero.respawnTimer <= 0 && !this.hero.moving) {
      blockers.push(this.hero);
    }
    for (const m of this.militia) {
      if (m.lifeTimer > 0 && m.hp > 0) blockers.push(m);
    }
    for (const sm of this.summons) {
      if (sm.unitType === 'trapped_camp' && !sm.dead) blockers.push(sm);
    }

    // Prune stale links
    for (const b of blockers) {
      if (!Array.isArray(b.blocking)) b.blocking = [];
      const isDown = (b.respawnTimer || 0) > 0 || (b.tower?.sealedClicks || 0) > 0 || b.hp <= 0 || b.dead || (b.kind === 'militia' && b.lifeTimer <= 0);
      if (isDown) {
        this.releaseAllBlocked(b);
        continue;
      }
      b.blocking = b.blocking.filter((e) => {
        const valid = !e.dead && !e.charmTimer && !e.def.flying && e.blockedBy === b && Math.hypot(e.x - b.x, e.y - b.y) <= 84;
        if (!valid && e.blockedBy === b) e.blockedBy = null;
        return valid;
      });
    }

    // Intercept unblocked ground enemies near active blockers
    for (const e of this.enemies) {
      if (e.dead || e.charmTimer > 0 || e.blockedBy || e.def.flying || e.vaultTimer > 0) continue;
      const eCost = e.def.blockCost || 1;
      const isBoss = Boolean(e.def.boss || eCost >= 99);

      let chosen = null;
      let bestDist = 62;
      for (const b of blockers) {
        if ((b.respawnTimer || 0) > 0 || (b.tower?.sealedClicks || 0) > 0 || (b.stunTimer || 0) > 0 || b.hp <= 0 || b.moving) continue;
        const cap = b.gen && !b.tower
          ? (b.gen.role === 'vanguard' ? 2 : 1)
          : (b.blockCap || 1);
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
        if (e.def.vaultLeap && !e.hasVaulted) {
          e.hasVaulted = true;
          e.vaultTimer = 0.45;
          e.vaultStartX = e.x;
          e.vaultStartY = e.y;
          const dest = this.advanceEnemyAlongPath(e, 68);
          e.vaultTargetX = dest.x;
          e.vaultTargetY = dest.y;
          e.vaultTargetSeg = dest.seg;
          e.shooting = false;
          this.vfx.spawnParticles(e.x, e.y - 14, 10, '#a855f7', { speed: 95, upward: 35, size: 4, life: 0.38 });
          this.vfx.spawnText(e.x, e.y - 36, '影躍！', '#d8b4fe', 14, 0.72);
          continue;
        }
        e.blockedBy = chosen;
        chosen.blocking.push(e);
      }
    }

    // Arrange blocked enemies at 24px duel spacing facing blocker & process enemy melee swings
    for (const b of blockers) {
      if (b.blocking.length === 0) continue;
      const cnt = b.blocking.length;
      if (b.blocking[0]) {
        b.facing = b.blocking[0].x >= b.x ? 1 : -1;
      }
      b.blocking.forEach((e, idx) => {
        const angle = cnt === 1 ? Math.PI : Math.PI * (0.68 + (0.64 * idx) / Math.max(1, cnt - 1));
        const faceSign = b.facing === -1 ? 1 : -1;
        const tx = b.x + Math.cos(angle) * 24 * faceSign;
        const ty = b.y + Math.sin(angle) * 14;
        e.x += (tx - e.x) * Math.min(1, dt * 10);
        e.y += (ty - e.y) * Math.min(1, dt * 10);
        e.facing = b.x >= e.x ? 1 : -1;

        if (e.freezeTimer > 0 || e.stunTimer > 0 || (e.def.meleeDmg || 0) <= 0) return;
        e.meleeCd = (e.meleeCd || 0.3) - dt;
        if (e.meleeCd <= 0) {
          e.meleeCd = 1 / (e.def.meleeRate || 1.0);
          e.attackAnim = 0.42;
          const dmg = (e.def.meleeDmg || 18) * (e.atkScale || 1);
          this.vfx.spawnParticles((e.x + b.x) / 2, (e.y + b.y) / 2 - 8, 5, '#fef08a', { speed: 105, size: 2.8, life: 0.25 });
          audio.playBlockClash?.();
          if (b.tower) {
            this.damageSoldier(b, dmg);
          } else if (b.gen) {
            this.damageHero(dmg);
          } else if (b.kind === 'militia') {
            this.damageMilitia(b, dmg);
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

  updateBarracksSquad(tower, dt, stats) {
    if (tower.doorOpen > 0) tower.doorOpen = Math.max(0, tower.doorOpen - dt * 1.4);
    if (!Array.isArray(tower.soldiers) || tower.soldiers.length === 0) {
      this.syncBarracksSquad(tower);
    }

    for (const s of tower.soldiers || []) {
      if (s.attackAnim > 0) s.attackAnim = Math.max(0, s.attackAnim - dt);
      if (s.hurtAnim > 0) s.hurtAnim = Math.max(0, s.hurtAnim - dt);
      if (s.skillAnim > 0) s.skillAnim = Math.max(0, s.skillAnim - dt);
      if (s.ultAnim > 0) s.ultAnim = Math.max(0, s.ultAnim - dt);
      if (s.shredTimer > 0) {
        s.shredTimer -= dt;
        if (s.shredTimer <= 0) s.armorShred = 0;
      }

      if (s.respawnTimer > 0) {
        s.respawnTimer = Math.max(0, s.respawnTimer - dt);
        s.state = 'die';
        if (s.respawnTimer <= 0) {
          s.hp = s.maxHp;
          s.shield = 0;
          s.lastHitTime = -10;
          s.x = tower.homeX;
          s.y = tower.homeY + 6;
          s.state = 'run';
          tower.doorOpen = 1.0;
          if (s.isGeneral && tower.gen) {
            this.vfx.spawnShockwave(tower.homeX, tower.homeY, 76, FACTIONS[tower.gen.faction]?.light || '#fde047', 0.45, 5, false);
            this.vfx.spawnCalligraphy(tower.homeX, tower.homeY - 48, '重返戰線！', '#fef08a', '#1c1917', 22, 0.9);
            audio.playBuild();
          }
        }
        continue;
      }

      if (s.blocking.length === 0 && (this.time - (s.lastHitTime ?? -10)) >= 3.0 && s.hp < s.maxHp) {
        s.hp = Math.min(s.maxHp, s.hp + s.maxHp * 0.035 * dt);
      }

      if (s.stunTimer > 0) {
        s.stunTimer = Math.max(0, s.stunTimer - dt);
        s.state = 'hurt';
        continue;
      }

      const fx = clamp(tower.rallyX + (s.offsetX || 0), 24, BASE_W - 24);
      const fy = clamp(tower.rallyY + (s.offsetY || 0), 40, BASE_H - 24);
      let moving = false;
      if (s.blocking.length === 0) {
        const dx = fx - s.x;
        const dy = fy - s.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 2) {
          const step = Math.min(dist, 190 * dt);
          s.x += (dx / dist) * step;
          s.y += (dy / dist) * step;
          if (Math.abs(dx) > 0.5) s.facing = dx >= 0 ? 1 : -1;
          moving = true;
        }
      }

      s.cd -= dt;
      if (s.cd <= 0) {
        let target = s.blocking.find((e) => !e.dead && !e.charmTimer) || null;
        if (!target) {
          const reach = s.isGeneral ? Math.max(68, stats.range * 0.52) : 54;
          target = this.enemies
            .filter((e) => !e.dead && !e.charmTimer && !e.def.flying && Math.hypot(e.x - s.x, e.y - s.y) <= reach)
            .sort((a, b) => b.progress - a.progress)[0] || null;
        }
        if (target) {
          s.cd = 1 / Math.max(0.25, s.rate || 0.95);
          s.facing = target.x >= s.x ? 1 : -1;
          s.attackAnim = 0.45;
          if (s.isGeneral && tower.gen) {
            tower.x = s.x;
            tower.y = s.y;
            tower.facing = s.facing;
            tower.anim = 1;
            tower.rage = Math.min(tower.gen.maxRage, tower.rage + (6.8 + (tower.level - 1) * 1.2) * stats.rageGainMult);
            audio.playAttack('vanguard', tower.gen.vfx, tower.gen.id);
            this.performAttack(tower, target, stats);
          } else {
            const ang = Math.atan2(target.y - s.y, target.x - s.x);
            const slashColor = tower.gen ? (FACTIONS[tower.gen.faction]?.light || '#fde047') : '#d6d3d1';
            this.vfx.spawnSlash(s.x, s.y, ang, 34, slashColor, 7, 0.18);
            if (tower.gen && tower.level >= 3) {
              tower.rage = Math.min(tower.gen.maxRage, tower.rage + 2.0 * stats.rageGainMult);
            }
            this.applyDamage(target, s.dmg, 'phys', {
              id: s.kind === 'retinue' ? 'retinue_blade' : 'barracks_soldier',
              _tower: tower,
              armorShred: tower.gen ? 0 : stats.armorShred,
            });
          }
        } else {
          s.cd = 0.08;
        }
      }

      if (s.ultAnim > 0) s.state = 'ult';
      else if (s.skillAnim > 0) s.state = 'skill';
      else if (s.attackAnim > 0) s.state = 'attack';
      else if (s.hurtAnim > 0) s.state = 'hurt';
      else if (moving) s.state = 'run';
      else s.state = 'idle';
    }

    this.syncTowerSquadSummary(tower);
  }

  updateTowers(dt) {
    for (const t of this.towers) {
      if (t.anim > 0) t.anim = Math.max(0, t.anim - dt * 3.8);
      if (t.attackAnim > 0) t.attackAnim = Math.max(0, t.attackAnim - dt);
      if (t.skillAnim > 0) t.skillAnim = Math.max(0, t.skillAnim - dt);
      if (t.ultAnim > 0) t.ultAnim = Math.max(0, t.ultAnim - dt);
      if (t.hurtAnim > 0) t.hurtAnim = Math.max(0, t.hurtAnim - dt);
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

      const stats = this.getEffectiveStats(t);

      // Vanguard 3-soldier squad combat
      if (t.role === 'vanguard') {
        this.updateBarracksSquad(t, dt, stats);
      }

      // Trait: summon (promoted Lv.3-4 generals only)
      if (t.gen?.trait?.type === 'summon') {
        t.summonTimer -= dt;
        if (t.summonTimer <= 0 && !this.waitingForFirstWave && (this.enemies.length > 0 || t.gen.trait.unitType === 'trapped_camp')) {
          t.summonTimer = t.gen.trait.interval || 9.5;
          this.spawnSummon(t);
        }
      }

      // Trait: healer_ally (heals injured barracks soldiers and field hero)
      if (t.gen?.trait?.type === 'healer_ally') {
        t.healAllyTimer -= dt;
        if (t.healAllyTimer <= 0) {
          t.healAllyTimer = t.gen.trait.interval || 2.2;
          const allyUnits = [];
          for (const ally of this.towers) {
            if (ally.role !== 'vanguard') continue;
            for (const sol of ally.soldiers || []) {
              if (sol.respawnTimer <= 0 && sol.hp > 0 && Math.hypot(sol.x - t.homeX, sol.y - t.homeY) <= t.gen.range * 1.45) {
                allyUnits.push(sol);
              }
            }
          }
          if (this.hero && this.hero.respawnTimer <= 0 && Math.hypot(this.hero.x - t.homeX, this.hero.y - t.homeY) <= t.gen.range * 1.45) {
            allyUnits.push(this.hero);
          }
          const needHeal = allyUnits.sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
          if (needHeal && (needHeal.hp < needHeal.maxHp || (t.gen.trait.shieldAmt || 0) > 0)) {
            const healAmt = Math.round(needHeal.maxHp * (t.gen.trait.healPct || 0.14));
            needHeal.hp = Math.min(needHeal.maxHp, needHeal.hp + healAmt);
            if (t.gen.trait.shieldAmt) {
              needHeal.shield = Math.min(Math.round(needHeal.maxHp * 0.5), (needHeal.shield || 0) + t.gen.trait.shieldAmt);
            }
            if (needHeal.tower) this.syncTowerSquadSummary(needHeal.tower);
            this.vfx.spawnBeam(t.homeX, t.homeY - 22, needHeal.x, needHeal.y - 16, '#4ade80', 6, 0.36);
            this.vfx.spawnRing(needHeal.x, needHeal.y, 44, '#86efac', 0.38, 3.5);
            if (healAmt > 0) this.vfx.spawnText(needHeal.x, needHeal.y - 38, `+${healAmt}`, '#86efac', 13, 0.65);
          }
        }
      }

      // Periodic KR Auto Signature Skill (Lv.3-4 promoted generals)
      const vanguardReady = t.role !== 'vanguard' || (t.soldiers?.[0] && t.soldiers[0].respawnTimer <= 0 && t.soldiers[0].hp > 0);
      if (t.level >= 3 && t.gen && t.autoSkill && vanguardReady) {
        const skillTarget = this.findBestTarget(t, stats.range * 1.1, stats.antiAir);
        const canHeal = t.autoSkill.kind === 'heal_ward' && (
          this.towers.some((a) => a.role === 'vanguard' && a.soldiers?.some((s) => s.respawnTimer <= 0 && s.hp < s.maxHp)) ||
          (this.hero && this.hero.respawnTimer <= 0 && this.hero.hp < this.hero.maxHp)
        );
        if (skillTarget || canHeal) {
          t.autoSkillTimer -= dt;
          if (t.autoSkillTimer <= 0) {
            this.triggerAutoSkill(t, skillTarget, stats);
          }
        } else {
          t.autoSkillTimer = Math.max(0.1, t.autoSkillTimer - dt);
        }
      }

      // Auto-ult trigger (Lv.3-4 promoted generals only)
      if (this.autoUlt && t.gen && t.level >= 3 && t.rage >= t.gen.maxRage) {
        const hasTarget = this.findBestTarget(t, Math.max(stats.range * 1.15, t.gen.ultRadius), stats.antiAir);
        if (hasTarget) {
          this.triggerUltimate(t.slotId);
          continue;
        }
      }

      // Non-vanguard towers attack here
      if (t.role === 'vanguard') continue;

      t.cd -= dt;
      if (t.cd > 0) continue;

      const target = this.findBestTarget(t, stats.range, stats.antiAir);
      if (!target) {
        t.cd = 0.08;
        continue;
      }

      t.cd = 1 / Math.max(0.2, stats.rate);
      t.facing = target.x >= t.homeX ? 1 : -1;
      t.anim = 1;
      t.attackAnim = 0.45;
      const ang = Math.atan2(target.y - t.homeY, target.x - t.homeX);
      t.animDirX = Math.cos(ang);
      t.animDirY = Math.sin(ang);

      if (t.gen && t.level >= 3) {
        t.rage = Math.min(t.gen.maxRage, t.rage + (6.8 + (t.level - 1) * 1.2) * stats.rageGainMult);
      }
      audio.playAttack(t.role, t.gen?.vfx || (t.role === 'archer' ? 'arrow' : t.role === 'siege' ? 'cannon' : 'magic'), t.gen?.id || '');
      this.performAttack(t, target, stats);
    }
  }

  performAttack(tower, target, stats) {
    const g = tower.gen;
    const role = tower.role;
    const vfxStyle = g?.vfx || (role === 'archer' ? 'arrow' : role === 'strategist' ? 'magic' : role === 'siege' ? 'cannon' : 'slash');
    const dmgType = g?.dmgType || stats.dmgType || 'phys';
    const multiCount = g?.multi || stats.multi || 1;
    const src = g
      ? {
          ...g,
          _tower: tower,
          antiAir: stats.antiAir,
          armorShred: Math.max(g.armorShred || 0, stats.armorShred),
          burn: Math.max(g.burn || 0, stats.treasure?.burn || 0),
          slow: Math.max(g.slow || 0, stats.treasure?.slow || 0),
        }
      : {
          id: `base_${role}`,
          role,
          dmgType,
          antiAir: stats.antiAir,
          antiCav: stats.antiCav || 0,
          slow: stats.slow || 0,
          armorShred: stats.armorShred || 0,
          vfx: vfxStyle,
          _tower: tower,
        };
    const extra = { _towerStats: stats, hitAir: stats.antiAir };
    const color = g ? (g.ultColor || FACTIONS[g.faction]?.light || '#fde047') : (tower.baseDef?.color || '#fde047');

    // Trait: shuttle (dash-slash cluster + bleed!)
    if (g && role === 'vanguard' && g.trait?.type === 'shuttle') {
      const hits = this.getEnemiesInRadius(tower.x, tower.y, Math.max(96, stats.range * 0.85))
        .filter((e) => !e.charmTimer && !e.def.flying)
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

    if (role === 'vanguard') {
      const ang = Math.atan2(target.y - tower.y, target.x - tower.x);
      this.vfx.spawnSlash(tower.x, tower.y, ang, Math.min(72, Math.max(46, stats.range * 0.56)), color, 11 + tower.level * 2, 0.24);
      if (stats.aoe > 0) {
        this.damageArea(target.x, target.y, stats.aoe, stats.dmg, 'phys', src, { ...extra, hitAir: false });
      } else if (multiCount > 1) {
        const hits = this.getEnemiesInRadius(tower.x, tower.y, Math.max(85, stats.range * 0.72))
          .filter((e) => !e.def.flying)
          .slice(0, multiCount);
        hits.forEach((e) => this.applyDamage(e, stats.dmg * 0.85, 'phys', src, extra));
      } else {
        this.applyDamage(target, stats.dmg, 'phys', src, extra);
      }
    } else if (role === 'strategist' && (vfxStyle === 'lightning' || (!g && multiCount > 1))) {
      const chain = [target];
      const maxChain = multiCount + Math.round(this.decreeMod.lightningBounce || 0);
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
      const count = role === 'archer' && multiCount > 1 ? multiCount : 1;
      const targets = [target];
      if (count > 1) {
        for (const e of this.enemies) {
          if (targets.length >= count) break;
          if (!e.dead && !e.charmTimer && e !== target && (stats.antiAir || !e.def.flying) && Math.hypot(e.x - tower.homeX, e.y - tower.homeY) <= stats.range) {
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
          speed: role === 'archer' ? 580 : role === 'siege' ? 365 : 450,
          dmg: stats.dmg * (targets.length > 1 ? 0.78 : 1),
          dmgType,
          aoe: stats.aoe,
          color,
          style: vfxStyle,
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
        let tx = p.tx;
        let ty = p.ty;
        let alive = false;
        let onHit = null;

        if (p.targetSoldier) {
          const sol = p.targetSoldier;
          if (sol.respawnTimer <= 0 && sol.hp > 0 && sol.tower && this.towers.includes(sol.tower)) {
            alive = true;
            tx = sol.x;
            ty = sol.y - 14;
            onHit = () => this.damageSoldier(sol, p.dmg);
          }
        } else if (p.targetMilitia) {
          const mil = p.targetMilitia;
          if (mil.lifeTimer > 0 && mil.hp > 0 && this.militia.includes(mil)) {
            alive = true;
            tx = mil.x;
            ty = mil.y - 14;
            onHit = () => this.damageMilitia(mil, p.dmg);
          }
        } else if (p.targetHero) {
          const h = p.targetHero;
          if (h === this.hero && h.respawnTimer <= 0 && h.hp > 0) {
            alive = true;
            tx = h.x;
            ty = h.y - 18;
            onHit = () => this.damageHero(p.dmg);
          }
        } else if (p.targetTower) {
          const tgt = p.targetTower;
          if (tgt.respawnTimer <= 0 && this.towers.includes(tgt)) {
            alive = true;
            tx = tgt.x;
            ty = tgt.y - 16;
            onHit = () => this.damageVanguard(tgt, p.dmg);
          }
        }

        if (!alive) {
          this.projectiles.splice(i, 1);
          continue;
        }
        p.tx = tx;
        p.ty = ty;
        const dx = tx - p.x;
        const dy = ty - p.y;
        const dist = Math.hypot(dx, dy);
        if (dist <= p.speed * dt + 10) {
          onHit();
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
      attackAnim: 0,
      shooting: false,
      hasVaulted: false,
      vaultTimer: 0,
      vaultStartX: 0,
      vaultStartY: 0,
      vaultTargetX: 0,
      vaultTargetY: 0,
      vaultTargetSeg: 0,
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

    // Clickable map interactables
    this.drawInteractables(ctx);

    // Clickable spawn gate battle flag
    this.drawSpawnGateFlags(ctx);

    // Depth-sorted entities (granaries + summons + dyingEnemies + militia + soldiers + hero + enemies + towers)
    const drawList = [];
    for (const gr of this.granaries) drawList.push({ y: gr.y, type: 'granary', obj: gr });
    for (const sm of this.summons) drawList.push({ y: sm.y, type: 'summon', obj: sm });
    for (const d of this.dyingEnemies) drawList.push({ y: d.y - 2, type: 'dying', obj: d });
    for (const m of this.militia) drawList.push({ y: m.y, type: 'militia', obj: m });
    for (const t of this.towers) {
      drawList.push({ y: t.homeY - 1, type: 'tower', obj: t });
      if (t.role === 'vanguard') {
        for (const s of t.soldiers || []) {
          drawList.push({ y: s.y, type: 'soldier', obj: s });
        }
      }
    }
    if (this.hero) drawList.push({ y: this.hero.y, type: 'hero', obj: this.hero });
    for (const e of this.enemies) drawList.push({ y: e.y + (e.def.flying ? 12 : 0), type: 'enemy', obj: e });
    drawList.sort((a, b) => a.y - b.y);

    for (const item of drawList) {
      if (item.type === 'granary') this.drawGranary(ctx, item.obj);
      else if (item.type === 'summon') this.drawSummon(ctx, item.obj);
      else if (item.type === 'dying') this.drawDyingEnemy(ctx, item.obj);
      else if (item.type === 'militia') this.drawMilitia(ctx, item.obj);
      else if (item.type === 'soldier') this.drawSoldier(ctx, item.obj);
      else if (item.type === 'hero') this.drawHero(ctx, item.obj);
      else if (item.type === 'enemy') this.drawEnemy(ctx, item.obj);
      else this.drawTower(ctx, item.obj);
    }

    // Projectiles
    this.drawProjectiles(ctx);

    // Foreground VFX + calligraphies
    this.vfx.drawForeground(ctx);

    // Stratagem / hero-move targeting reticle
    if (this.aimingStratagem) {
      const s = this.stratagems[this.aimingStratagem];
      ctx.save();
      ctx.translate(this.pointerX, this.pointerY);
      ctx.fillStyle = this.aimingStratagem === 'fire'
        ? 'rgba(249,115,22,0.18)'
        : this.aimingStratagem === 'reinforce'
          ? 'rgba(104,211,145,0.20)'
          : 'rgba(253,224,71,0.18)';
      ctx.strokeStyle = this.aimingStratagem === 'fire'
        ? '#fb923c'
        : this.aimingStratagem === 'reinforce'
          ? '#68d391'
          : '#fde047';
      ctx.lineWidth = 2.5;
      ctx.setLineDash?.([8, 5]);
      ctx.beginPath();
      ctx.arc(0, 0, s.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    } else if (this.aimingHeroMove) {
      const pulse = 26 + Math.sin(this.time * 10) * 5;
      ctx.save();
      ctx.translate(this.pointerX, this.pointerY);
      ctx.strokeStyle = '#68d391';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(0, 0, pulse, pulse * 0.48, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 2;
      ctx.setLineDash?.([6, 4]);
      ctx.beginPath();
      ctx.arc(0, 0, 14, 0, Math.PI * 2);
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

  drawInteractables(ctx) {
    for (const it of this.interactables) {
      const ready = it.cd <= 0;
      const pulse = ready ? 1 + Math.sin(this.time * 4.5 + it.px) * 0.06 : 1;
      ctx.save();
      ctx.translate(it.px, it.py);
      ctx.scale(pulse, pulse);

      // Parchment seal disc
      ctx.fillStyle = ready ? 'rgba(180, 83, 9, 0.85)' : 'rgba(41, 37, 36, 0.72)';
      ctx.strokeStyle = ready ? '#fde047' : '#78716c';
      ctx.lineWidth = ready ? 3 : 2;
      ctx.beginPath();
      ctx.arc(0, 0, 24, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Radial cooldown sweep
      if (!ready) {
        const pct = clamp(it.cd / Math.max(1, it.maxCd), 0, 1);
        ctx.fillStyle = 'rgba(0, 0, 0, 0.56)';
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.arc(0, 0, 23, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * pct);
        ctx.closePath();
        ctx.fill();
      }

      ctx.font = '700 20px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.globalAlpha = ready ? 1 : 0.55;
      ctx.fillText(it.icon || '⚡', 0, 1);

      ctx.globalAlpha = 1;
      ctx.font = '700 13px "Noto Serif TC", sans-serif';
      ctx.strokeStyle = 'rgba(0,0,0,0.9)';
      ctx.lineWidth = 3.2;
      const tag = ready ? it.name : `${Math.ceil(it.cd)}s`;
      ctx.strokeText(tag, 0, 34);
      ctx.fillStyle = ready ? '#fef08a' : '#cbd5e1';
      ctx.fillText(tag, 0, 34);
      ctx.restore();
    }
  }

  drawSpawnGateFlags(ctx) {
    if (!this.canCallEarlyWave() || !this.map?.paths?.length) return;
    const nextWave = this.waves[this.waveIndex + 1] || null;
    const hasAir = Boolean(nextWave?.preview?.some((p) => p.type === 'sky_scout'));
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

      if (hasAir) {
        ctx.font = '700 15px sans-serif';
        ctx.fillText('🪁', 22, -22);
      }
      ctx.restore();
    }
  }

  drawRallyOverlay(ctx) {
    const activeId = this.rallyingSlotId || this.selectedSlotId;
    if (!activeId) return;
    const t = this.getTowerAtSlot(activeId);
    if (!t || t.role !== 'vanguard') return;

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
    const isPromoted = Boolean(t.gen && t.level >= 3);
    const f = isPromoted ? FACTIONS[t.gen.faction] : null;
    const ready = isPromoted && t.rage >= t.gen.maxRage;
    const isVanguard = t.role === 'vanguard';
    const stats = this.getEffectiveStats(t);
    const trimColor = isPromoted ? f.light : (t.baseDef?.color || '#fde047');

    // Pedestal / Lv.1-2 fortified base structure rendered at home slot
    rigSystem.drawBaseTowerStructure(ctx, {
      x: t.homeX,
      y: t.homeY + 8,
      role: t.role,
      level: t.level,
      time: this.time,
      facing: t.facing,
      attackProgress: t.attackAnim > 0 ? clamp(1 - t.attackAnim / 0.45, 0, 1) : 0,
      doorOpen: t.doorOpen || 0,
      factionColor: trimColor,
      accentColor: ready ? '#fde047' : stats.loneWolfActive ? '#c084fc' : null,
    });

    // Subtle glowing ring on pedestal when promoted general ultimate is ready
    if (ready && t.sealedClicks <= 0) {
      ctx.save();
      ctx.translate(t.homeX, t.homeY + 10);
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.ellipse(0, 0, 44 + Math.sin(this.time * 9) * 4, 21, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // For Lv.3-4 non-vanguard towers, render the General standing atop the pedestal via rigSystem
    const sz = isPromoted ? (t.level >= 4 ? 114 : 104) : 84;
    if (isPromoted && !isVanguard) {
      let state = 'idle';
      if (t.ultAnim > 0) state = 'ult';
      else if (t.skillAnim > 0) state = 'skill';
      else if (t.attackAnim > 0) state = 'attack';
      else if (t.hurtAnim > 0) state = 'hurt';

      const img = this.getImage(t.gen.img);
      ctx.save();
      if (ready && t.sealedClicks <= 0) {
        ctx.shadowColor = '#facc15';
        ctx.shadowBlur = 16;
      }
      rigSystem.drawRiggedSprite(ctx, img, t.gen.img, {
        x: t.homeX,
        y: t.homeY + 6,
        size: sz,
        facing: t.facing,
        state,
        time: this.time,
        seed: t.bobSeed,
        attackProgress: t.attackAnim > 0 ? clamp(1 - t.attackAnim / 0.45, 0, 1) : 0,
        skillProgress: t.skillAnim > 0 ? clamp(1 - t.skillAnim / 0.65, 0, 1) : 0,
        ultProgress: t.ultAnim > 0 ? clamp(1 - t.ultAnim / 0.85, 0, 1) : 0,
        hurtProgress: t.hurtAnim > 0 ? clamp(1 - t.hurtAnim / 0.25, 0, 1) : 0,
        factionColor: f.light,
        role: t.role,
      });
      ctx.restore();
    }

    // For promoted vanguard, show respawn ring on barracks door when General lead is down
    if (isPromoted && isVanguard && t.soldiers?.[0]?.respawnTimer > 0) {
      const lead = t.soldiers[0];
      const pct = 1 - lead.respawnTimer / Math.max(1, lead.respawnTotal || 8);
      ctx.save();
      ctx.translate(t.homeX, t.homeY - 12);
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 5.5;
      ctx.beginPath();
      ctx.arc(0, 0, 26, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * pct);
      ctx.stroke();
      ctx.font = '700 15px sans-serif';
      ctx.textAlign = 'center';
      ctx.strokeStyle = 'rgba(0,0,0,0.9)';
      ctx.lineWidth = 3.2;
      ctx.strokeText(`${Math.ceil(lead.respawnTimer)}s`, 0, 5);
      ctx.fillStyle = '#fef08a';
      ctx.fillText(`${Math.ceil(lead.respawnTimer)}s`, 0, 5);
      ctx.restore();
    }

    // Level stars & branch badge
    const starText = '★'.repeat(t.level) + (t.branchId ? t.branchId : '');
    ctx.save();
    ctx.font = '700 15px "Microsoft JhengHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = t.branchId ? '#fef08a' : isPromoted ? '#fde047' : '#e7e5e4';
    ctx.strokeStyle = 'rgba(0,0,0,0.9)';
    ctx.lineWidth = 3.5;
    ctx.strokeText(starText, t.homeX, t.homeY + 28);
    ctx.fillText(starText, t.homeX, t.homeY + 28);

    // Alive soldiers label for Lv.1-2 barracks
    if (isVanguard && !isPromoted) {
      const alive = t.aliveSoldiers ?? (t.soldiers?.filter((s) => s.respawnTimer <= 0 && s.hp > 0).length || 0);
      ctx.font = '700 13px "Noto Serif TC", sans-serif';
      ctx.strokeText(`親兵 ${alive}/3`, t.homeX, t.homeY + 44);
      ctx.fillStyle = '#86efac';
      ctx.fillText(`親兵 ${alive}/3`, t.homeX, t.homeY + 44);
    }

    // Rage bar & auto-skill glint (promoted Lv.3-4 generals only)
    if (isPromoted) {
      const bw = 64;
      const bh = 8;
      const bx = t.homeX - bw / 2;
      const by = t.homeY + 33;
      ctx.fillStyle = 'rgba(15, 12, 10, 0.82)';
      ctx.fillRect(bx - 1.5, by - 1.5, bw + 3, bh + 3);
      const pct = Math.min(1, t.rage / t.gen.maxRage);
      ctx.fillStyle = ready ? '#facc15' : f.light;
      ctx.fillRect(bx, by, bw * pct, bh);

      if (t.autoSkill && t.autoSkillTimer > 0 && t.autoSkillTimer < 0.8 && t.sealedClicks <= 0) {
        ctx.strokeStyle = 'rgba(254, 240, 138, 0.85)';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(t.homeX, t.homeY - 26, 36 + Math.sin(this.time * 18) * 3, 0, Math.PI * 2);
        ctx.stroke();
      }

      if (ready && (!isVanguard || t.respawnTimer <= 0) && t.sealedClicks <= 0) {
        ctx.font = '700 16px "Noto Serif TC", sans-serif';
        ctx.fillStyle = '#fef08a';
        ctx.strokeStyle = 'rgba(120, 20, 10, 0.92)';
        ctx.lineWidth = 3.8;
        const ux = isVanguard ? t.x : t.homeX;
        const uy = (isVanguard ? t.y : t.homeY) - sz * 0.86 - Math.abs(Math.sin(this.time * 6)) * 6 - (isVanguard ? 12 : 2);
        ctx.strokeText('無雙', ux, uy);
        ctx.fillText('無雙', ux, uy);
      }
    }
    ctx.restore();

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
  }

  drawSoldier(ctx, s) {
    if (!s || s.respawnTimer > 0 || s.hp <= 0) return;
    const t = s.tower;
    const fColor = t?.gen ? (FACTIONS[t.gen.faction]?.light || '#fde047') : '#38a169';

    if (s.shield > 0) {
      ctx.save();
      ctx.strokeStyle = 'rgba(125, 211, 252, 0.82)';
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.arc(s.x, s.y - (s.isGeneral ? 32 : 20), s.isGeneral ? 44 : 26, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    if (s.isGeneral && t?.gen) {
      const sz = t.level >= 4 ? 104 : 94;
      const img = this.getImage(t.gen.img);
      rigSystem.drawRiggedSprite(ctx, img, t.gen.img, {
        x: s.x,
        y: s.y,
        size: sz,
        facing: s.facing,
        state: s.state || 'idle',
        time: this.time,
        seed: s.seed,
        attackProgress: s.attackAnim > 0 ? clamp(1 - s.attackAnim / 0.45, 0, 1) : 0,
        skillProgress: s.skillAnim > 0 ? clamp(1 - s.skillAnim / 0.65, 0, 1) : 0,
        ultProgress: s.ultAnim > 0 ? clamp(1 - s.ultAnim / 0.85, 0, 1) : 0,
        hurtProgress: s.hurtAnim > 0 ? clamp(1 - s.hurtAnim / 0.24, 0, 1) : 0,
        factionColor: fColor,
        role: 'vanguard',
      });

      const hbw = 62;
      const hbh = 7.5;
      const hbx = s.x - hbw / 2;
      const hby = s.y - sz * 0.88;
      ctx.save();
      ctx.fillStyle = 'rgba(0,0,0,0.8)';
      ctx.fillRect(hbx - 1.5, hby - 1.5, hbw + 3, hbh + 3);
      const hpPct = clamp(s.hp / Math.max(1, s.maxHp), 0, 1);
      ctx.fillStyle = hpPct > 0.5 ? '#22c55e' : hpPct > 0.25 ? '#f59e0b' : '#ef4444';
      ctx.fillRect(hbx, hby, hbw * hpPct, hbh);
      if (s.shield > 0) {
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(hbx, hby - 4, hbw * clamp(s.shield / Math.max(1, s.maxHp), 0, 1), 3);
      }
      if (this.isPointInBridgeZone(t.rallyX, t.rallyY) || this.isPointInBridgeZone(t.homeX, t.homeY)) {
        ctx.font = '700 13px "Noto Serif TC", sans-serif';
        ctx.textAlign = 'center';
        ctx.strokeStyle = 'rgba(0,0,0,0.9)';
        ctx.lineWidth = 3.2;
        ctx.strokeText('橋隘', s.x, s.y + 18);
        ctx.fillStyle = '#fde047';
        ctx.fillText('橋隘', s.x, s.y + 18);
      }
      ctx.restore();
    } else {
      rigSystem.drawSoldierPuppet(ctx, {
        x: s.x,
        y: s.y,
        size: s.kind === 'retinue' ? 48 : 44,
        kind: s.kind || 'barracks',
        tier: t?.level || 1,
        factionColor: fColor,
        facing: s.facing,
        state: s.state || 'idle',
        time: this.time,
        seed: s.seed,
        attackProgress: s.attackAnim > 0 ? clamp(1 - s.attackAnim / 0.45, 0, 1) : 0,
        hurtProgress: s.hurtAnim > 0 ? clamp(1 - s.hurtAnim / 0.24, 0, 1) : 0,
        hpPct: clamp(s.hp / Math.max(1, s.maxHp), 0, 1),
        showHpBar: true,
      });
    }
  }

  drawMilitia(ctx, m) {
    if (!m || m.hp <= 0 || m.lifeTimer <= 0) return;
    rigSystem.drawSoldierPuppet(ctx, {
      x: m.x,
      y: m.y,
      size: 42,
      kind: 'militia',
      tier: 2,
      factionColor: '#86efac',
      facing: m.facing,
      state: m.state || 'idle',
      time: this.time,
      seed: m.seed,
      attackProgress: m.attackAnim > 0 ? clamp(1 - m.attackAnim / 0.42, 0, 1) : 0,
      hurtProgress: m.hurtAnim > 0 ? clamp(1 - m.hurtAnim / 0.22, 0, 1) : 0,
      hpPct: clamp(m.hp / Math.max(1, m.maxHp), 0, 1),
      showHpBar: true,
    });
    // Tiny lifetime bar underneath feet
    const lw = 28;
    const lp = clamp(m.lifeTimer / Math.max(1, m.maxLife || 18), 0, 1);
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillRect(m.x - lw / 2, m.y + 4, lw, 3);
    ctx.fillStyle = '#fde047';
    ctx.fillRect(m.x - lw / 2, m.y + 4, lw * lp, 3);
    ctx.restore();
  }

  drawHero(ctx, h) {
    if (!h) return;
    const f = FACTIONS[h.gen.faction] || FACTIONS.shu;
    if (h.respawnTimer > 0) {
      const pct = 1 - h.respawnTimer / Math.max(1, h.respawnTotal || 14);
      ctx.save();
      ctx.translate(h.targetX, h.targetY);
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.arc(0, -14, 24, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * pct);
      ctx.stroke();
      ctx.font = '700 14px "Noto Serif TC", sans-serif';
      ctx.textAlign = 'center';
      ctx.strokeStyle = 'rgba(0,0,0,0.9)';
      ctx.lineWidth = 3.2;
      ctx.strokeText(`主將 ${Math.ceil(h.respawnTimer)}s`, 0, -9);
      ctx.fillStyle = '#fef08a';
      ctx.fillText(`主將 ${Math.ceil(h.respawnTimer)}s`, 0, -9);
      ctx.restore();
      return;
    }

    // Golden crown aura ring under field hero feet
    ctx.save();
    ctx.translate(h.x, h.y + 4);
    ctx.strokeStyle = this.aimingHeroMove ? '#68d391' : '#fde047';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.ellipse(0, 0, 34 + Math.sin(this.time * 6) * 3, 15, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(253, 224, 71, 0.16)';
    ctx.fill();
    ctx.restore();

    if (h.shield > 0) {
      ctx.save();
      ctx.strokeStyle = 'rgba(125, 211, 252, 0.85)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(h.x, h.y - 38, 48, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    const sz = 104;
    const img = this.getImage(h.gen.img);
    rigSystem.drawRiggedSprite(ctx, img, h.gen.img, {
      x: h.x,
      y: h.y,
      size: sz,
      facing: h.facing,
      state: h.animState || 'idle',
      time: this.time,
      seed: h.seed,
      speedRatio: 1.25,
      attackProgress: h.attackAnim > 0 ? clamp(1 - h.attackAnim / 0.45, 0, 1) : 0,
      skillProgress: h.skillAnim > 0 ? clamp(1 - h.skillAnim / 0.65, 0, 1) : 0,
      ultProgress: h.ultAnim > 0 ? clamp(1 - h.ultAnim / 0.85, 0, 1) : 0,
      hurtProgress: h.hurtAnim > 0 ? clamp(1 - h.hurtAnim / 0.25, 0, 1) : 0,
      factionColor: f.light,
      role: h.gen.role,
    });

    // Hero HP bar + level badge
    const hbw = 66;
    const hbh = 8;
    const hbx = h.x - hbw / 2;
    const hby = h.y - sz * 0.90;
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.82)';
    ctx.fillRect(hbx - 1.5, hby - 1.5, hbw + 3, hbh + 3);
    const hpPct = clamp(h.hp / Math.max(1, h.maxHp), 0, 1);
    ctx.fillStyle = hpPct > 0.5 ? '#22c55e' : hpPct > 0.25 ? '#f59e0b' : '#ef4444';
    ctx.fillRect(hbx, hby, hbw * hpPct, hbh);
    if (h.shield > 0) {
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(hbx, hby - 4, hbw * clamp(h.shield / Math.max(1, h.maxHp), 0, 1), 3);
    }
    ctx.font = '700 13px "Noto Serif TC", sans-serif';
    ctx.textAlign = 'center';
    ctx.strokeStyle = 'rgba(0,0,0,0.92)';
    ctx.lineWidth = 3.2;
    ctx.strokeText(`👑Lv.${h.level} ${h.gen.name}`, h.x, hby - 6);
    ctx.fillStyle = '#fef08a';
    ctx.fillText(`👑Lv.${h.level} ${h.gen.name}`, h.x, hby - 6);
    ctx.restore();
  }

  drawDyingEnemy(ctx, d) {
    const img = this.getImage(d.img);
    const sz = 70 * (d.scale || 1);
    const prog = clamp(d.timer / Math.max(0.05, d.maxTimer || 0.52), 0, 1);
    rigSystem.drawRiggedSprite(ctx, img, d.img, {
      x: d.x,
      y: d.y,
      size: sz,
      facing: d.facing || 1,
      state: 'die',
      time: this.time,
      seed: d.seed || 0,
      deathProgress: prog,
      airOffset: d.airOffset ? d.airOffset * (1 - prog) : 0,
      factionColor: d.def?.boss ? '#ef4444' : '#d6d3d1',
    });
  }

  drawEnemy(ctx, e) {
    const def = e.def;
    const sz = 70 * (def.scale || 1);
    const baseAir = def.flying ? 38 + Math.sin(this.time * 4 + e.bobSeed) * 4 : 0;
    const vaultLift = e.vaultTimer > 0 ? Math.sin(clamp(1 - e.vaultTimer / 0.45, 0, 1) * Math.PI) * 42 : 0;
    const airOffset = baseAir + vaultLift;

    let state = 'run';
    if (e.freezeTimer > 0 || e.stunTimer > 0) state = 'idle';
    else if (e.vaultTimer > 0) state = 'ult';
    else if (e.attackAnim > 0) state = 'attack';
    else if (e.hitFlash > 0) state = 'hurt';
    else if (e.blockedBy || e.shooting) state = 'idle';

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

    let filter = '';
    if (e.hitFlash > 0) filter = 'brightness(1.7)';
    else if (e.charmTimer > 0) filter = 'hue-rotate(285deg) saturate(1.4)';
    else if (e.freezeTimer > 0) filter = 'hue-rotate(165deg) brightness(1.25)';
    else if (e.slowTimer > 0) filter = 'hue-rotate(15deg) saturate(0.85)';

    if (def.flying) {
      rigSystem.drawAirborneGear(ctx, {
        x: e.x,
        y: e.y - airOffset,
        size: sz,
        time: this.time,
        seed: e.bobSeed,
      });
    }

    const img = this.getImage(def.img);
    rigSystem.drawRiggedSprite(ctx, img, def.img, {
      x: e.x,
      y: e.y,
      size: sz,
      facing: e.facing,
      state,
      time: this.time,
      seed: e.bobSeed,
      speedRatio: clamp((e.baseSpeed || 60) / 65, 0.6, 1.8),
      attackProgress: e.attackAnim > 0 ? clamp(1 - e.attackAnim / 0.45, 0, 1) : 0,
      ultProgress: e.vaultTimer > 0 ? clamp(1 - e.vaultTimer / 0.45, 0, 1) : 0,
      hurtProgress: e.hitFlash > 0 ? 0.5 : 0,
      airOffset,
      filter,
      factionColor: def.boss ? '#ef4444' : '#fde047',
    });

    // Shield bubble (boss_xiahou_dun / boss_cao_cao)
    if (e.shield > 0) {
      ctx.save();
      ctx.strokeStyle = 'rgba(147, 197, 253, 0.85)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(e.x, e.y - airOffset - sz * 0.38, sz * 0.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Status icon strip above HP bar
    const badges = [];
    if (def.flying) badges.push('🪁');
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
    const by = e.y - airOffset - sz * 0.88;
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
      } else if (p.style === 'javelin') {
        ctx.strokeStyle = '#713f12';
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.moveTo(-20, 0);
        ctx.lineTo(10, 0);
        ctx.stroke();
        ctx.strokeStyle = '#22c55e';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(4, -3);
        ctx.lineTo(9, 0);
        ctx.lineTo(4, 3);
        ctx.stroke();
        ctx.fillStyle = '#e2e8f0';
        ctx.beginPath();
        ctx.moveTo(18, 0);
        ctx.lineTo(8, -4);
        ctx.lineTo(8, 4);
        ctx.closePath();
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
    // Also allow clicking live barracks soldiers on road!
    for (const t of this.towers) {
      if (t.role !== 'vanguard') continue;
      for (const sol of t.soldiers || []) {
        if (sol.respawnTimer <= 0 && sol.hp > 0 && Math.hypot(x - sol.x, y - sol.y) <= 32) {
          return this.map?.slots.find((s) => s.id === t.slotId) || null;
        }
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

    this.canvas.addEventListener('contextmenu', (evt) => {
      evt.preventDefault();
      if (!this.running || !this.map || !this.hero) return;
      audio.unlock();
      const pt = this.toBaseCoords(evt);
      this.commandHeroMove(pt.x, pt.y);
    });

    this.canvas.addEventListener('pointermove', (evt) => {
      if (!this.running || !this.map) return;
      const pt = this.toBaseCoords(evt);
      this.pointerX = pt.x;
      this.pointerY = pt.y;
      const s = this.findSlotAt(pt.x, pt.y);
      this.hoveredSlotId = s ? s.id : null;
      const onGate = this.findSpawnGateAt(pt.x, pt.y);
      const onInt = Boolean(this.findInteractableAt(pt.x, pt.y));
      const onHero = Boolean(this.hero && this.hero.respawnTimer <= 0 && Math.hypot(pt.x - this.hero.x, pt.y - (this.hero.y - 24)) <= 36);
      this.canvas.style.cursor =
        this.aimingStratagem || this.rallyingSlotId || this.aimingHeroMove
          ? 'crosshair'
          : s || onGate || onInt || onHero
            ? 'pointer'
            : 'default';
    });

    this.canvas.addEventListener('pointerdown', (evt) => {
      if (!this.running || !this.map || evt.button === 2) return;
      audio.unlock();
      const pt = this.toBaseCoords(evt);

      if (this.aimingHeroMove) {
        this.commandHeroMove(pt.x, pt.y);
        return;
      }

      if (this.aimingStratagem) {
        this.castStratagemAt(this.aimingStratagem, pt.x, pt.y);
        return;
      }

      if (this.rallyingSlotId) {
        this.setRallyPoint(this.rallyingSlotId, pt.x, pt.y);
        return;
      }

      const interactable = this.findInteractableAt(pt.x, pt.y);
      if (interactable) {
        this.triggerInteractable(interactable.id);
        return;
      }

      if (this.findSpawnGateAt(pt.x, pt.y)) {
        this.startNextWaveEarly();
        return;
      }

      if (this.hero && this.hero.respawnTimer <= 0 && Math.hypot(pt.x - this.hero.x, pt.y - (this.hero.y - 24)) <= 36) {
        this.startHeroMoveMode();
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
        if (existing.gen && existing.level >= 3 && existing.rage >= existing.gen.maxRage && existing.respawnTimer <= 0 && pt.y < (existing.y - 24)) {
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
      aimingHeroMove: this.aimingHeroMove,
      rallyingSlotId: this.rallyingSlotId,
      score: this.score,
      decreePending: this.decreePending,
      allTowerCount: this.towers.length,
      hero: this.hero
        ? {
            id: this.hero.gen.id,
            name: this.hero.gen.name,
            img: this.hero.gen.img,
            faction: this.hero.gen.faction,
            role: this.hero.gen.role,
            level: this.hero.level,
            xp: Math.floor(this.hero.xp),
            nextXp: this.hero.nextXp,
            hp: Math.round(this.hero.hp),
            maxHp: Math.round(this.hero.maxHp),
            respawnTimer: Math.max(0, Math.ceil(this.hero.respawnTimer || 0)),
            skillCd: Math.max(0, Number((this.hero.skillCd || 0).toFixed(1))),
            skillMaxCd: this.hero.skillMaxCd,
            ultCd: Math.max(0, Number((this.hero.ultCd || 0).toFixed(1))),
            ultMaxCd: this.hero.ultMaxCd,
            ultName: this.hero.gen.ultName,
            moving: this.hero.moving,
          }
        : null,
      deployedTowers: this.towers
        .filter((t) => t.gen && t.level >= 3)
        .map((t) => ({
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
          autoSkillName: t.autoSkill?.name || null,
          autoSkillCd: Math.max(0, Number((t.autoSkillTimer || 0).toFixed(1))),
          autoSkillMaxCd: t.autoSkill?.cd || 0,
          treasureId: this.saveState?.equippedTreasures?.[t.gen.id] || null,
        })),
      interactables: this.interactables.map((it) => ({
        id: it.id,
        name: it.name,
        icon: it.icon,
        cd: Math.ceil(it.cd),
        maxCd: it.maxCd,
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
