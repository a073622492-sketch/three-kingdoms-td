// Automated Verification Suite for 《三國守城錄：墨卷群雄》 v3.0
// Run via: node scripts/verify_v3.mjs

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';

import { RIG_PROFILES, getRigProfile } from '../src/data/rig_profiles.js';
import { RigSystem, rigSystem } from '../src/rig.js';
import { VfxSystem } from '../src/vfx.js';
import { GENERALS, GENERAL_MAP, DEFAULT_SQUAD } from '../src/data/generals.js';
import {
  BASE_TOWERS,
  BASE_TOWER_ORDER,
  getPromotionCost,
  getAwakeningCost,
  resolveAutoSkillSpec,
} from '../src/data/towers.js';
import { ENEMIES } from '../src/data/enemies.js';
import { SaveManager, TAIXUE_NODES, computeMetaModifiers } from '../src/data/meta.js';
import { MAPS, DIFFICULTIES, buildWavesForDifficulty } from '../src/maps/index.js';
import { GameEngine, BASE_W, BASE_H } from '../src/game.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const VALID_RIG_TYPES = new Set(['infantry', 'archer', 'mage', 'cavalry', 'vehicle', 'beast']);
const VALID_STATES = ['idle', 'run', 'attack', 'skill', 'ult', 'hurt', 'die'];
const VALID_SOLDIER_KINDS = ['barracks', 'retinue', 'militia', 'archer_crew', 'mage_crew', 'siege_crew'];
const VALID_ROLES = ['vanguard', 'archer', 'strategist', 'siege'];

const failures = [];
const results = [];

function recordPass(section, detail) {
  results.push({ section, detail });
  console.log(`[PASS] ${section}: ${detail}`);
}

async function runSection(section, fn) {
  try {
    const detail = await fn();
    recordPass(section, detail);
  } catch (err) {
    failures.push({ section, err });
    console.error(`[FAIL] ${section}: ${err.message}`);
    if (err.stack) {
      const top = err.stack.split('\n').slice(1, 5).join('\n');
      console.error(top);
    }
  }
}

// ==================== Mock Canvas2D & Offscreen Document ====================
function createMockGradient() {
  return {
    stops: [],
    addColorStop(offset, color) {
      this.stops.push([offset, color]);
    },
  };
}

function createMockCtx(width = 1280, height = 720) {
  const calls = { drawImage: 0, fill: 0, stroke: 0, fillRect: 0, errors: 0 };
  const noop = () => {};
  const ctx = {
    canvas: { width, height },
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    font: '16px sans-serif',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    shadowColor: 'transparent',
    shadowBlur: 0,
    shadowOffsetX: 0,
    shadowOffsetY: 0,
    filter: 'none',
    _calls: calls,
    save: noop,
    restore: noop,
    translate: noop,
    rotate: noop,
    scale: noop,
    setTransform: noop,
    resetTransform: noop,
    transform: noop,
    beginPath: noop,
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    arc: noop,
    arcTo: noop,
    ellipse: noop,
    rect: noop,
    roundRect: noop,
    quadraticCurveTo: noop,
    bezierCurveTo: noop,
    clip: noop,
    clearRect: noop,
    fillRect() { calls.fillRect++; },
    strokeRect() { calls.stroke++; },
    fill() { calls.fill++; },
    stroke() { calls.stroke++; },
    fillText: noop,
    strokeText: noop,
    measureText: (t) => ({ width: String(t || '').length * 8 }),
    setLineDash: noop,
    getLineDash: () => [],
    drawImage() { calls.drawImage++; },
    createLinearGradient: () => createMockGradient(),
    createRadialGradient: () => createMockGradient(),
    createPattern: () => ({}),
    getImageData: (_x, _y, w = 1, h = 1) => ({
      width: w,
      height: h,
      data: new Uint8ClampedArray(w * h * 4).fill(180),
    }),
    putImageData: noop,
  };
  return ctx;
}

function createMockCanvas(width = BASE_W, height = BASE_H) {
  const ctx = createMockCtx(width, height);
  return {
    width,
    height,
    getContext(kind) {
      return kind === '2d' ? ctx : null;
    },
    getBoundingClientRect: () => ({ left: 0, top: 0, width, height }),
    addEventListener: () => {},
    removeEventListener: () => {},
    _ctx: ctx,
  };
}

function withMockDocument(fn) {
  const prevDoc = globalThis.document;
  const created = [];
  globalThis.document = {
    createElement(tag) {
      if (tag === 'canvas') {
        const c = createMockCanvas(240, 240);
        created.push(c);
        return c;
      }
      return {};
    },
  };
  try {
    return fn(created);
  } finally {
    if (prevDoc === undefined) delete globalThis.document;
    else globalThis.document = prevDoc;
  }
}

function createSaveState(overrides = {}) {
  const base = SaveManager.load();
  return {
    ...base,
    unlockedGenerals: GENERALS.map((g) => g.id),
    squad: [...DEFAULT_SQUAD],
    heroId: 'zhao_yun',
    sandboxAllUnlocked: true,
    ...overrides,
  };
}

function createEngine(mapId = 'hulao_pass', diffId = 'normal', saveOverrides = {}, opts = {}) {
  const map = MAPS.find((m) => m.id === mapId);
  assert.ok(map, `Map "${mapId}" must exist`);
  const diff = DIFFICULTIES.find((d) => d.id === diffId);
  assert.ok(diff, `Difficulty "${diffId}" must exist`);
  const canvas = createMockCanvas(BASE_W, BASE_H);
  let lastHud = null;
  const engine = new GameEngine(canvas, {
    onHudUpdate: (hud) => { lastHud = hud; },
  });
  engine.startLevel(map, diff, {
    saveState: createSaveState(saveOverrides),
    ...opts,
  });
  // Disable RAF/loop side effects in headless mode; keep engine.running = true
  engine.rafId = null;
  return { engine, map, diff, getLastHud: () => lastHud };
}

function isNorm01(v) {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1;
}

function isPoint01(pt) {
  return Array.isArray(pt) && pt.length === 2 && isNorm01(pt[0]) && isNorm01(pt[1]);
}

function stepSeconds(engine, totalSec, dt = 0.05) {
  const steps = Math.ceil(totalSec / dt);
  for (let i = 0; i < steps; i++) {
    engine.update(dt);
    if (!engine.running) break;
  }
}

function spawnEnemyGet(engine, ...args) {
  engine.spawnEnemy(...args);
  return engine.enemies[engine.enemies.length - 1];
}

function clearEnemies(engine) {
  for (const e of engine.enemies) {
    e.dead = true;
    engine.releaseAllBlockedEnemy(e);
  }
  engine.enemies = [];
}

// ==================== Check 1: Asset & Rig Profile Integrity ====================
async function checkAssetsAndRigs() {
  const genDir = path.join(ROOT, 'assets/generals');
  const enemyDir = path.join(ROOT, 'assets/enemies');
  const genFiles = fs.readdirSync(genDir).filter((f) => f.endsWith('.webp')).sort();
  const enemyFiles = fs.readdirSync(enemyDir).filter((f) => f.endsWith('.webp')).sort();

  assert.equal(genFiles.length, 48, `Expected 48 general WebPs, found ${genFiles.length}`);
  assert.equal(enemyFiles.length, 19, `Expected 19 enemy WebPs, found ${enemyFiles.length}`);

  const allPaths = [
    ...genFiles.map((f) => `assets/generals/${f}`),
    ...enemyFiles.map((f) => `assets/enemies/${f}`),
  ];
  assert.equal(allPaths.length, 67, 'Expected 67 total character/enemy sprites');

  const profileKeys = Object.keys(RIG_PROFILES);
  for (const relPath of allPaths) {
    assert.ok(fs.existsSync(path.join(ROOT, relPath)), `Missing sprite file: ${relPath}`);
    const prof = RIG_PROFILES[relPath];
    assert.ok(prof, `Missing RIG_PROFILES entry for ${relPath}`);
    assert.ok(VALID_RIG_TYPES.has(prof.rigType), `Invalid rigType "${prof.rigType}" for ${relPath}`);
    assert.ok(prof.weaponSide === 'left' || prof.weaponSide === 'right', `Invalid weaponSide "${prof.weaponSide}" for ${relPath}`);
    assert.ok(prof.naturalFacing === 1 || prof.naturalFacing === -1, `Invalid naturalFacing "${prof.naturalFacing}" for ${relPath}`);
    assert.ok(Array.isArray(prof.bbox) && prof.bbox.length === 4 && prof.bbox.every(isNorm01), `Invalid bbox for ${relPath}: ${JSON.stringify(prof.bbox)}`);
    assert.ok(prof.bbox[0] < prof.bbox[2] && prof.bbox[1] < prof.bbox[3], `Degenerate bbox for ${relPath}`);
    assert.ok(isNorm01(prof.headSplitY), `Invalid headSplitY for ${relPath}`);
    assert.ok(isNorm01(prof.hipSplitY), `Invalid hipSplitY for ${relPath}`);
    assert.ok(prof.headSplitY < prof.hipSplitY, `headSplitY >= hipSplitY for ${relPath}`);
    assert.ok(isPoint01(prof.shoulderPivot), `Invalid shoulderPivot for ${relPath}`);
    assert.ok(isPoint01(prof.offShoulderPivot), `Invalid offShoulderPivot for ${relPath}`);
    assert.ok(isPoint01(prof.leftHip), `Invalid leftHip for ${relPath}`);
    assert.ok(isPoint01(prof.rightHip), `Invalid rightHip for ${relPath}`);

    if (relPath.endsWith('/ram.webp') || relPath.endsWith('/gold_cart.webp')) {
      assert.equal(prof.rigType, 'vehicle', `Expected vehicle rigType for ${relPath}`);
      assert.ok(Array.isArray(prof.wheelCenters) && prof.wheelCenters.length >= 2, `Missing wheelCenters for ${relPath}`);
      for (const wc of prof.wheelCenters) {
        assert.ok(
          Array.isArray(wc) && wc.length === 3 && isNorm01(wc[0]) && isNorm01(wc[1]) && wc[2] > 0 && wc[2] <= 0.4,
          `Invalid wheelCenter ${JSON.stringify(wc)} for ${relPath}`,
        );
      }
    }
  }

  // Ensure no orphan unknown keys missing files
  for (const key of profileKeys) {
    assert.ok(fs.existsSync(path.join(ROOT, key)), `RIG_PROFILES references nonexistent file: ${key}`);
  }

  // Safe fallback for unknown path
  const fallbackProf = getRigProfile('assets/generals/nonexistent_test.webp', 'archer');
  assert.ok(fallbackProf && VALID_RIG_TYPES.has(fallbackProf.rigType), 'getRigProfile fallback invalid');

  // Verify ALL RigSystem draw methods under BOTH mock offscreen document AND headless fallback
  let mockDraws = 0;
  withMockDocument((createdCanvases) => {
    const localRig = new RigSystem();
    const ctx = createMockCtx(BASE_W, BASE_H);

    // Representative sprites covering every rigType + vehicle + left/right weaponSide + facing
    const testSprites = [
      { src: 'assets/generals/zhao_yun.webp', role: 'vanguard' },
      { src: 'assets/generals/guan_yu.webp', role: 'vanguard' },
      { src: 'assets/generals/huang_zhong.webp', role: 'archer' },
      { src: 'assets/generals/zhuge_liang.webp', role: 'strategist' },
      { src: 'assets/enemies/boss_lu_bu_mounted.webp', role: 'vanguard' },
      { src: 'assets/enemies/elephant.webp', role: 'vanguard' },
      { src: 'assets/enemies/ram.webp', role: 'siege' },
      { src: 'assets/enemies/gold_cart.webp', role: 'siege' },
    ];

    for (const sp of testSprites) {
      const fakeImg = { src: sp.src, complete: true, naturalWidth: 420, naturalHeight: 420 };
      const partRig = localRig.getPartRig(sp.src, fakeImg);
      assert.ok(partRig, `Expected offscreen partRig for ${sp.src}`);
      for (const state of VALID_STATES) {
        for (const p of [0.15, 0.5, 0.85]) {
          localRig.drawRiggedSprite(ctx, fakeImg, sp.src, {
            x: 320,
            y: 360,
            size: 84,
            facing: p > 0.5 ? 1 : -1,
            state,
            time: 1.2 + p,
            seed: 0.7,
            speedRatio: 1.1,
            attackProgress: p,
            skillProgress: p,
            ultProgress: p,
            hurtProgress: p,
            deathProgress: p,
            factionColor: '#38a169',
            role: sp.role,
            airOffset: sp.src.includes('assassin') ? 38 : 0,
            filter: state === 'hurt' ? 'brightness(1.3)' : '',
          });
          mockDraws++;
        }
      }
    }

    // Exercise ALL 67 sprites through slicer + drawRiggedSprite idle/attack
    for (const relPath of allPaths) {
      const fakeImg = { src: relPath, complete: true, naturalWidth: 420, naturalHeight: 420 };
      localRig.drawRiggedSprite(ctx, fakeImg, relPath, { x: 400, y: 400, size: 76, state: 'attack', attackProgress: 0.5 });
      mockDraws++;
    }

    // drawSoldierPuppet across all 6 kinds x all 7 states
    for (const kind of VALID_SOLDIER_KINDS) {
      for (const state of VALID_STATES) {
        localRig.drawSoldierPuppet(ctx, {
          x: 200,
          y: 300,
          size: 46,
          kind,
          tier: state === 'ult' ? 3 : 2,
          facing: state === 'hurt' ? -1 : 1,
          state,
          time: 0.8,
          seed: 1.1,
          attackProgress: 0.5,
          hurtProgress: 0.5,
          deathProgress: 0.5,
          hpPct: 0.6,
          showHpBar: true,
        });
        mockDraws++;
      }
    }

    // drawBaseTowerStructure across all 4 roles x Lv.1-4
    for (const role of VALID_ROLES) {
      for (const level of [1, 2, 3, 4]) {
        localRig.drawBaseTowerStructure(ctx, {
          x: 500,
          y: 420,
          role,
          level,
          time: 1.5,
          facing: -1,
          attackProgress: 0.52,
          doorOpen: 0.8,
          factionColor: '#fde047',
        });
        mockDraws++;
      }
    }

    // drawAirborneGear
    for (const t of [0, 0.7, 2.3]) {
      localRig.drawAirborneGear(ctx, { x: 640, y: 240, size: 64, time: t, seed: 0.9 });
      mockDraws++;
    }

    assert.ok(createdCanvases.length > 0, 'Expected offscreen canvases to be created by rig slicer');
    assert.ok(ctx._calls.drawImage > 0, 'Expected drawImage calls during rigged rendering');
  });

  // Also test singleton rigSystem procedural fallback (headless, no document)
  const fallbackCtx = createMockCtx(BASE_W, BASE_H);
  for (const state of VALID_STATES) {
    rigSystem.drawRiggedSprite(fallbackCtx, null, 'assets/generals/zhao_yun.webp', {
      x: 100,
      y: 100,
      size: 72,
      state,
      attackProgress: 0.5,
      skillProgress: 0.5,
      ultProgress: 0.5,
      deathProgress: 0.5,
    });
  }
  const vfx = new VfxSystem();
  vfx.spawnHeroMoveMarker(300, 300, '#68d391');
  vfx.spawnLevelUpPillar(350, 320, '#fde047');
  vfx.update(0.2);
  vfx.drawZones(fallbackCtx);
  vfx.drawForeground(fallbackCtx);

  return `67/67 WebPs (48 gen + 19 enemy), 67/67 valid RIG_PROFILES, ${mockDraws} mock Canvas2D rig/puppet/tower/gear draws + headless fallback + VFX ok`;
}

// ==================== Check 2: KR 4-Tier Tower Lifecycle (All 48 Generals) ====================
async function checkTowerLifecycle() {
  const { engine, map } = createEngine('hulao_pass', 'normal');
  assert.ok(map.slots.length >= 4, 'hulao_pass must have >= 4 build slots');

  const expectedCosts = { vanguard: 70, archer: 70, strategist: 90, siege: 110 };
  engine.gold = 50000;

  // Build Lv.1 & upgrade to Lv.2 for all 4 roles
  for (let i = 0; i < BASE_TOWER_ORDER.length; i++) {
    const role = BASE_TOWER_ORDER[i];
    const slotId = map.slots[i].id;
    const baseDef = BASE_TOWERS[role];
    assert.equal(baseDef.buildCost, expectedCosts[role], `${role} buildCost mismatch`);

    const g0 = engine.gold;
    assert.equal(engine.buildBaseTower(slotId, role), true, `buildBaseTower(${slotId}, ${role}) failed`);
    assert.equal(g0 - engine.gold, expectedCosts[role], `${role} Lv.1 did not deduct ${expectedCosts[role]}`);

    const t = engine.getTowerAtSlot(slotId);
    assert.equal(t.level, 1, `${role} tower should start at Lv.1`);
    assert.equal(t.gen, null, `${role} Lv.1 tower must have gen === null`);

    const g1 = engine.gold;
    assert.equal(engine.upgradeTower(slotId), true, `upgradeTower Lv.1->Lv.2 failed for ${role}`);
    assert.equal(g1 - engine.gold, baseDef.lv2Cost, `${role} Lv.2 did not strictly deduct lv2Cost=${baseDef.lv2Cost}`);
    assert.equal(t.level, 2, `${role} tower should now be Lv.2`);
  }

  // Test hero exclusion & duplicate deployment exclusion
  // Default hero is zhao_yun (vanguard)
  assert.equal(engine.hero.gen.id, 'zhao_yun', 'Default hero should be zhao_yun');
  const vSlot = map.slots[0].id;
  const vTower = engine.getTowerAtSlot(vSlot);
  const vCands = engine.getPromotionCandidates(vTower);
  assert.ok(vCands.length > 0, 'Vanguard Lv.2 should have promotion candidates');
  assert.ok(!vCands.some((g) => g.id === engine.hero.gen.id), 'Promotion candidates must exclude hero.gen.id');
  assert.equal(engine.upgradeTower(vSlot, engine.hero.gen.id), false, 'Promoting hero.gen.id must fail');

  // Promote first vanguard candidate
  const firstVan = vCands[0];
  const gp = engine.gold;
  assert.equal(engine.upgradeTower(vSlot, firstVan.id), true, `Promote to ${firstVan.id} failed`);
  assert.equal(gp - engine.gold, getPromotionCost(firstVan), 'Promotion cost mismatch');
  assert.equal(vTower.level, 3, 'Promoted tower must be Lv.3');
  assert.ok(vTower.autoSkill && vTower.autoSkill.cd >= 8 && vTower.autoSkill.cd <= 11, 'Promoted tower autoSkill missing or CD out of [8,11]');

  // Confirm already-deployed general is excluded on a second vanguard tower
  const extraSlot = map.slots[4].id;
  engine.buildBaseTower(extraSlot, 'vanguard');
  engine.upgradeTower(extraSlot);
  const vTower2 = engine.getTowerAtSlot(extraSlot);
  const vCands2 = engine.getPromotionCandidates(vTower2);
  assert.ok(!vCands2.some((g) => g.id === firstVan.id), 'Already deployed general must be excluded');
  assert.equal(engine.upgradeTower(extraSlot, firstVan.id), false, 'Duplicate deployment must be blocked');

  // Test anti-deadlock fallback when saveState.squad lacks archer/strategist/siege
  const vanguardOnlySquad = GENERALS.filter((g) => g.role === 'vanguard').slice(0, 4).map((g) => g.id);
  const { engine: engFb, map: mapFb } = createEngine('hulao_pass', 'normal', {
    squad: vanguardOnlySquad,
    unlockedGenerals: vanguardOnlySquad,
    sandboxAllUnlocked: false,
    heroId: vanguardOnlySquad[0],
  });
  engFb.gold = 50000;
  for (let i = 0; i < 3; i++) {
    const role = ['archer', 'strategist', 'siege'][i];
    const sid = mapFb.slots[i].id;
    assert.equal(engFb.buildBaseTower(sid, role), true);
    assert.equal(engFb.upgradeTower(sid), true);
    const t = engFb.getTowerAtSlot(sid);
    const cands = engFb.getPromotionCandidates(t);
    assert.ok(cands.length > 0, `Anti-deadlock fallback failed for role=${role} when squad lacks it`);
    assert.ok(cands.every((g) => g.role === role), `Fallback candidates must match role=${role}`);
    assert.equal(engFb.upgradeTower(sid, cands[0].id), true, `Fallback promotion failed for role=${role}`);
  }

  // Test ALL 48 generals: promote on matching role slot + awaken Branch A and Branch B
  assert.equal(GENERALS.length, 48, `Expected 48 generals in GENERALS, found ${GENERALS.length}`);
  let promotedCount = 0;
  let awakenACount = 0;
  let awakenBCount = 0;

  for (const gen of GENERALS) {
    // Pick a different hero so this general isn't excluded by hero.gen.id
    const altHero = GENERALS.find((g) => g.id !== gen.id)?.id || 'cao_cao';
    for (const branch of ['A', 'B']) {
      const { engine: e, map: m } = createEngine('hulao_pass', 'normal', {
        heroId: altHero,
        squad: [gen.id],
        sandboxAllUnlocked: true,
      });
      e.gold = 50000;
      const sid = m.slots[0].id;
      assert.equal(e.buildBaseTower(sid, gen.role), true, `${gen.id}: buildBaseTower(${gen.role}) failed`);
      assert.equal(e.upgradeTower(sid), true, `${gen.id}: Lv.1->Lv.2 failed`);
      const pCost = getPromotionCost(gen);
      const beforeP = e.gold;
      assert.equal(e.upgradeTower(sid, gen.id), true, `${gen.id}: Lv.2->Lv.3 promotion failed`);
      assert.equal(beforeP - e.gold, pCost, `${gen.id}: promotion cost mismatch`);
      const tower = e.getTowerAtSlot(sid);
      assert.equal(tower.level, 3, `${gen.id}: expected Lv.3`);
      assert.ok(tower.autoSkill && tower.autoSkill.name && tower.autoSkill.cd >= 8 && tower.autoSkill.cd <= 11, `${gen.id}: bad autoSkill`);
      if (branch === 'A') promotedCount++;

      const aCost = getAwakeningCost(gen);
      const beforeA = e.gold;
      assert.equal(e.upgradeTower(sid, branch), true, `${gen.id}: Lv.3->Lv.4 branch ${branch} failed`);
      assert.equal(beforeA - e.gold, aCost, `${gen.id}: branch ${branch} cost mismatch`);
      assert.equal(tower.level, 4, `${gen.id}: expected level === 4 after branch ${branch}`);
      assert.equal(tower.branchId, branch, `${gen.id}: expected branchId === ${branch}`);
      if (branch === 'A') awakenACount++;
      else awakenBCount++;
    }
  }

  return `4 base roles Lv.1->2 exact costs, hero+dup exclusion ok, anti-deadlock fallback ok, ${promotedCount}/48 promoted, ${awakenACount}/48 Branch A & ${awakenBCount}/48 Branch B awakened`;
}

// ==================== Check 3: 3-Soldier Barracks Squads & Respawn Run ====================
async function checkBarracksSquads() {
  const { engine, map } = createEngine('hulao_pass', 'normal', { heroId: 'zhuge_liang' });
  engine.gold = 10000;
  // Move hero away so it won't interfere with vanguard blocking
  engine.hero.x = 1200;
  engine.hero.y = 660;
  engine.hero.targetX = 1200;
  engine.hero.targetY = 660;

  const slot = map.slots.find((s) => s.id === 's1') || map.slots[0];
  assert.equal(engine.buildBaseTower(slot.id, 'vanguard'), true);
  const t = engine.getTowerAtSlot(slot.id);
  assert.equal(t.soldiers.length, 3, 'Lv.1 vanguard must have 3 soldiers');
  assert.ok(t.soldiers.every((s) => s.blockCap === 1), 'Lv.1 soldiers must block 1-on-1');

  // Settle soldiers at rally point first
  stepSeconds(engine, 2.5, 0.05);

  // Spawn 3 infantry right near the rally point and verify 1-on-1 blocking
  const e1 = spawnEnemyGet(engine, 'infantry', 0, 10, 0.01, t.rallyX + 8, t.rallyY + 4, 0, 0.01);
  const e2 = spawnEnemyGet(engine, 'infantry', 0, 10, 0.01, t.rallyX - 18, t.rallyY - 8, 0, 0.01);
  const e3 = spawnEnemyGet(engine, 'infantry', 0, 10, 0.01, t.rallyX + 20, t.rallyY - 8, 0, 0.01);
  engine.updateBlockingAndMelee(0.05);
  assert.equal(e1.blockedBy?.tower, t, 'e1 should be blocked by barracks soldier');
  assert.equal(e2.blockedBy?.tower, t, 'e2 should be blocked by barracks soldier');
  assert.equal(e3.blockedBy?.tower, t, 'e3 should be blocked by barracks soldier');
  const uniqueBlockers = new Set([e1.blockedBy.uid, e2.blockedBy.uid, e3.blockedBy.uid]);
  assert.equal(uniqueBlockers.size, 3, '3 enemies should be blocked 1-on-1 across 3 distinct soldiers');

  // Kill soldier[0] and verify it releases its blocked enemy and enters respawn
  const s0 = t.soldiers[0];
  const s0Blocked = [...s0.blocking];
  assert.equal(s0Blocked.length, 1, 'Expected s0 to be blocking 1 enemy before death');
  engine.damageSoldier(s0, s0.maxHp * 10);
  assert.ok(s0.respawnTimer > 0, 'Killed soldier should enter respawn timer');
  assert.equal(s0.hp, 0, 'Killed soldier hp should be 0');
  assert.equal(s0.blocking.length, 0, 'Killed soldier must release blocked enemies');
  assert.equal(s0Blocked[0].blockedBy, null, 'Enemy blocked by killed s0 must be released');

  // Clear enemies so s0 demonstrates an unobstructed respawn run from barracks door to rally
  clearEnemies(engine);

  // Tick just until respawnTimer reaches 0
  let respawned = false;
  for (let i = 0; i < 200; i++) {
    const wasDown = s0.respawnTimer > 0;
    engine.update(0.05);
    if (wasDown && s0.respawnTimer <= 0) {
      respawned = true;
      break;
    }
  }
  assert.ok(respawned, 'Soldier must respawn after timer expires');
  assert.ok(t.doorOpen > 0, `Expected doorOpen > 0 upon respawn, got ${t.doorOpen}`);
  const targetX = t.rallyX + (s0.offsetX || 0);
  const targetY = t.rallyY + (s0.offsetY || 0);
  const distStart = Math.hypot(s0.x - targetX, s0.y - targetY);
  assert.ok(Math.abs(s0.x - t.homeX) < 15 && s0.y >= t.homeY - 2 && s0.y <= t.homeY + 12,
    `Expected respawn near (homeX=${t.homeX}, homeY+6=${t.homeY + 6}), got (${s0.x.toFixed(1)}, ${s0.y.toFixed(1)})`);
  assert.equal(s0.state, 'run', `Respawned soldier should be in 'run' state, got '${s0.state}'`);

  // Step 0.25s and verify physical progress toward rally point
  stepSeconds(engine, 0.25, 0.05);
  const distAfter = Math.hypot(s0.x - targetX, s0.y - targetY);
  assert.ok(distAfter < distStart - 10, `Respawned soldier must run toward rally (${distStart.toFixed(1)} -> ${distAfter.toFixed(1)})`);

  // Upgrade to Lv.2 (still 3 barracks soldiers)
  assert.equal(engine.upgradeTower(slot.id), true);
  assert.equal(t.level, 2);
  assert.equal(t.soldiers.length, 3, 'Lv.2 vanguard must still have 3 soldiers');
  assert.ok(t.soldiers.every((s) => !s.isGeneral && s.kind === 'barracks'), 'Lv.2 must remain barracks soldiers');

  // Promote Lv.2 -> Lv.3 (general lead + 2 retinue)
  assert.equal(engine.upgradeTower(slot.id, 'guan_yu'), true);
  assert.equal(t.level, 3);
  assert.equal(t.soldiers.length, 3);
  assert.equal(t.soldiers[0].isGeneral, true, 'Lv.3 soldiers[0].isGeneral must be true');
  assert.equal(t.soldiers[1].isGeneral, false, 'Lv.3 soldiers[1] must be retinue guard');
  assert.equal(t.soldiers[1].kind, 'retinue', 'Lv.3 soldiers[1].kind must be retinue');
  assert.equal(t.soldiers[2].isGeneral, false, 'Lv.3 soldiers[2] must be retinue guard');
  assert.equal(t.soldiers[2].kind, 'retinue', 'Lv.3 soldiers[2].kind must be retinue');

  // Awaken Lv.4 and confirm composition preserved
  assert.equal(engine.upgradeTower(slot.id, 'A'), true);
  assert.equal(t.level, 4);
  assert.equal(t.soldiers[0].isGeneral, true);
  assert.equal(t.soldiers[1].kind, 'retinue');
  assert.equal(t.soldiers[2].kind, 'retinue');

  // Re-block enemies and verify sellTower releases ALL blocked enemies
  clearEnemies(engine);
  const b1 = spawnEnemyGet(engine, 'infantry', 0, 10, 0.01, t.soldiers[0].x + 2, t.soldiers[0].y, 0, 0.01);
  const b2 = spawnEnemyGet(engine, 'infantry', 0, 10, 0.01, t.soldiers[1].x + 2, t.soldiers[1].y, 0, 0.01);
  engine.updateBlockingAndMelee(0.05);
  assert.ok(b1.blockedBy && b2.blockedBy, 'Expected enemies to be blocked before sellTower');
  assert.equal(engine.sellTower(slot.id), true);
  assert.equal(b1.blockedBy, null, 'sellTower must release b1');
  assert.equal(b2.blockedBy, null, 'sellTower must release b2');

  return '3-soldier Lv.1-2 squad, 1-on-1 block, death->doorOpen->homeY+6 respawn run, Lv.3-4 general+2 retinue, sellTower release ok';
}

// ==================== Check 4: Free-Roaming Field Hero ====================
async function checkFieldHero() {
  // Spawn on all 4 maps
  for (const m of MAPS) {
    const { engine } = createEngine(m.id, 'normal', { heroId: 'zhao_yun' });
    assert.ok(engine.hero && engine.hero.gen.id === 'zhao_yun', `Hero failed to spawn on ${m.id}`);
  }

  // Trial faction fallback: hero is Wei (cao_cao), trial allows only Shu
  const { engine: eTrial } = createEngine('hulao_pass', 'normal', {
    heroId: 'cao_cao',
    squad: ['cao_cao', 'sima_yi', 'guo_jia', 'xiahou_dun'],
  }, {
    trial: { id: 'shu_only_test', name: 'Shu Test', allowedFactions: ['shu'] },
  });
  assert.ok(eTrial.hero && eTrial.hero.gen.faction === 'shu',
    `Trial fallback failed: expected shu hero, got ${eTrial.hero?.gen?.faction} (${eTrial.hero?.gen?.id})`);

  // Movement, blocker release, melee attack, skill/ult CDs, XP & level up
  const { engine } = createEngine('hulao_pass', 'normal', { heroId: 'zhao_yun' });
  const h = engine.hero;
  const gEnemy = spawnEnemyGet(engine, 'infantry', 0, 5, 0.01, h.x + 8, h.y + 4, 0, 0.01);
  engine.updateBlockingAndMelee(0.05);
  assert.equal(gEnemy.blockedBy, h, 'Ground enemy should be blocked by stationary hero');

  const destX = h.x + 180;
  const destY = h.y - 40;
  assert.equal(engine.commandHeroMove(destX, destY), true, 'commandHeroMove should succeed');
  assert.equal(h.moving, true, 'commandHeroMove must set moving=true');
  assert.equal(gEnemy.blockedBy, null, 'commandHeroMove must release blockers');
  engine.update(0.05);
  assert.equal(h.animState, 'run', `Hero should have animState==='run' while moving, got ${h.animState}`);

  // Run hero to destination
  stepSeconds(engine, 1.5, 0.05);
  assert.equal(h.moving, false, 'Hero should reach destination and stop moving');
  assert.ok(Math.hypot(h.x - destX, h.y - destY) < 4, 'Hero should arrive at commanded coords');

  // Melee hero attacks ground enemy & gains XP
  const xpBefore = h.xp;
  const foeHpBefore = gEnemy.hp;
  gEnemy.x = h.x + 20;
  gEnemy.y = h.y;
  gEnemy.blockedBy = null;
  h.cd = 0;
  engine.updateHero(0.05);
  assert.ok(gEnemy.hp < foeHpBefore, 'Hero should damage nearby ground enemy');
  assert.ok(h.xp > xpBefore || h.level > 1, 'Hero should gain XP on attack');

  // Hero Skill (10s CD) & Hero Ult (22s CD)
  assert.equal(h.skillMaxCd, 10, `Expected skillMaxCd===10, got ${h.skillMaxCd}`);
  assert.equal(h.ultMaxCd, 22, `Expected ultMaxCd===22, got ${h.ultMaxCd}`);
  assert.equal(engine.triggerHeroSkill(), true, 'triggerHeroSkill should succeed');
  assert.equal(h.skillCd, 10, 'skillCd should be set to 10');
  assert.equal(engine.triggerHeroSkill(), false, 'triggerHeroSkill must not double-fire on CD');
  assert.equal(engine.triggerHeroUltimate(), true, 'triggerHeroUltimate should succeed');
  assert.equal(h.ultCd, 22, 'ultCd should be set to 22');
  assert.equal(engine.triggerHeroUltimate(), false, 'triggerHeroUltimate must not double-fire on CD');

  // XP level up Lv.1 -> Lv.2+
  const maxHp1 = h.maxHp;
  const dmg1 = h.dmg;
  engine.gainHeroXp(500);
  assert.ok(h.level >= 2, `Expected hero level >= 2 after XP, got ${h.level}`);
  assert.ok(h.maxHp > maxHp1 && h.dmg > dmg1, 'Level up should boost hero maxHp and dmg');

  // Ranged hero targets flying sky_scout
  const { engine: eRanged } = createEngine('hulao_pass', 'normal', { heroId: 'huang_zhong' });
  const rh = eRanged.hero;
  rh.cd = 0;
  const airFoe = spawnEnemyGet(eRanged, 'sky_scout', 0, 2, 0.01, rh.x + 120, rh.y, 0, 0.01);
  eRanged.projectiles = [];
  eRanged.updateHero(0.05);
  assert.ok(
    eRanged.projectiles.some((p) => p.target === airFoe && p.extra?.hitAir),
    'Ranged hero must fire anti-air projectile at flying sky_scout',
  );

  return `4 maps spawn, trial fallback -> ${eTrial.hero.gen.id} (${eTrial.hero.gen.faction}), move/run/release, ground+air atk, Lv.1->Lv.${h.level}, skill(10s)/ult(22s) ok`;
}

// ==================== Check 5: 12s Free Reinforcements & Javelin Anti-Air ====================
async function checkReinforcements() {
  const { engine } = createEngine('hulao_pass', 'normal', {
    heroId: 'zhao_yun',
    taixue: {},
  });
  const baseMaxCd = engine.stratagems.reinforce.maxCd;
  assert.ok(baseMaxCd <= 12, `Expected reinforce maxCd <= 12, got ${baseMaxCd}`);

  // Verify metaMods reduces reinforce CD properly (respects metaMods)
  const cdNode = TAIXUE_NODES.find((n) => n.modKey === 'stratagemCdMult');
  assert.ok(cdNode, 'Expected stratagemCdMult node in TAIXUE_NODES');
  const taixueLevels = { [cdNode.id]: cdNode.maxLv };
  const metaSample = computeMetaModifiers({ taixueLevels });
  assert.ok(metaSample.stratagemCdMult < 1, 'Expected maxed stratagemCdMult < 1');
  const { engine: eMeta } = createEngine('hulao_pass', 'normal', { taixueLevels });
  assert.ok(
    eMeta.stratagems.reinforce.maxCd < baseMaxCd,
    `Expected meta-reduced reinforce.maxCd (${eMeta.stratagems.reinforce.maxCd}) < baseMaxCd (${baseMaxCd})`,
  );

  // Move hero away so militia intercepts cleanly
  engine.hero.x = 1200;
  engine.hero.y = 660;
  engine.hero.targetX = 1200;
  engine.hero.targetY = 660;

  const goldBefore = engine.gold;
  engine.castStratagemAt('reinforce', 420, 360);
  assert.equal(engine.gold, goldBefore, 'reinforce must cost 0 gold');
  assert.equal(engine.militia.length, 3, 'reinforce must spawn 3 militia units');
  assert.ok(engine.militia.every((m) => m.kind === 'militia'), 'All spawned units must have kind="militia"');
  assert.equal(engine.stratagems.reinforce.cd, engine.stratagems.reinforce.maxCd, 'reinforce must go on cooldown');

  // Block a ground enemy
  const gFoe = spawnEnemyGet(engine, 'infantry', 0, 5, 0.01, engine.militia[0].x + 4, engine.militia[0].y, 0, 0.01);
  engine.updateBlockingAndMelee(0.05);
  assert.ok(gFoe.blockedBy && gFoe.blockedBy.kind === 'militia', 'Militia must block ground enemy');

  // Unblocked militia[1] & [2] throw javelin at flying sky_scout
  const airFoe = spawnEnemyGet(engine, 'sky_scout', 0, 2, 0.01, engine.militia[1].x + 90, engine.militia[1].y, 0, 0.01);
  engine.militia.forEach((m) => { m.cd = 0; });
  engine.projectiles = [];
  engine.updateMilitia(0.05);
  const javelinProj = engine.projectiles.find((p) => p.style === 'javelin' && p.target === airFoe && p.antiAir === true);
  assert.ok(javelinProj, 'Militia must fire javelin projectile with antiAir=true at flying sky_scout');

  // Step projectiles and confirm air enemy takes damage
  const airHpBefore = airFoe.hp;
  stepSeconds(engine, 0.5, 0.05);
  assert.ok(airFoe.hp < airHpBefore, 'Militia javelin must damage flying sky_scout');

  return `maxCd=${baseMaxCd}s (meta=${eMeta.stratagems.reinforce.maxCd}s), 0g cost, 3 militia spawn, ground block + javelin anti-air hit ok`;
}

// ==================== Check 6: Enemies, Death Pool, Interactables & HUD ====================
async function checkEnemiesInteractablesHud() {
  // --- 6a. sky_scout bypasses ground blockers, ignored by siege, targeted by archer & strategist ---
  const { engine, map, getLastHud } = createEngine('hulao_pass', 'normal', { heroId: 'zhao_yun' });
  engine.gold = 20000;
  engine.hero.x = 400;
  engine.hero.y = 300;
  engine.hero.targetX = 400;
  engine.hero.targetY = 300;
  engine.buildBaseTower(map.slots[0].id, 'vanguard');
  engine.buildBaseTower(map.slots[1].id, 'archer');
  engine.buildBaseTower(map.slots[2].id, 'strategist');
  engine.buildBaseTower(map.slots[3].id, 'siege');
  const vTower = engine.getTowerAtSlot(map.slots[0].id);
  const aTower = engine.getTowerAtSlot(map.slots[1].id);
  const sTower = engine.getTowerAtSlot(map.slots[2].id);
  const cTower = engine.getTowerAtSlot(map.slots[3].id);
  engine.castStratagemAt('reinforce', 400, 300);

  const sky = spawnEnemyGet(engine, 'sky_scout', 0, 1, 0.01, vTower.soldiers[0].x + 2, vTower.soldiers[0].y, 0, 0.01);
  assert.equal(sky.def.flying, true, 'sky_scout must have flying === true');
  engine.updateBlockingAndMelee(0.05);
  assert.equal(sky.blockedBy, null, 'sky_scout must bypass all ground blockers');

  // Place sky_scout right inside range of archer, strategist, and siege
  sky.x = cTower.homeX + 20;
  sky.y = cTower.homeY + 20;
  assert.equal(engine.findBestTarget(cTower, 220, false), null, 'Siege must ignore flying sky_scout');
  cTower.cd = 0;
  engine.projectiles = [];
  engine.updateTowers(0.05);
  assert.ok(!engine.projectiles.some((p) => p.source?.role === 'siege' && p.target === sky), 'Siege must not fire at sky_scout');

  sky.x = aTower.homeX + 20;
  sky.y = aTower.homeY + 20;
  assert.equal(engine.findBestTarget(aTower, 240, true), sky, 'Archer must target sky_scout');

  sky.x = sTower.homeX + 20;
  sky.y = sTower.homeY + 20;
  assert.equal(engine.findBestTarget(sTower, 220, true), sky, 'Strategist must target sky_scout');

  // --- 6b. shadow_assassin 1-time vaultLeap ---
  clearEnemies(engine);
  const sa = spawnEnemyGet(engine, 'shadow_assassin', 0, 10, 0.01, vTower.soldiers[0].x + 5, vTower.soldiers[0].y, 0, 0.01);
  assert.equal(sa.def.vaultLeap, true, 'shadow_assassin must have vaultLeap: true');
  assert.ok(!sa.hasVaulted, 'shadow_assassin should start unvaulted');
  engine.updateBlockingAndMelee(0.05);
  assert.equal(sa.hasVaulted, true, 'shadow_assassin must vault on first intercept');
  assert.ok(sa.vaultTimer > 0, 'shadow_assassin must have vaultTimer > 0 during vault');
  assert.equal(sa.blockedBy, null, 'shadow_assassin must not be blocked while vaulting');

  // Finish vault and intercept a second time -> must NOT vault again, MUST get blocked
  stepSeconds(engine, 0.6, 0.05);
  sa.x = vTower.soldiers[0].x + 4;
  sa.y = vTower.soldiers[0].y;
  sa.blockedBy = null;
  engine.updateBlockingAndMelee(0.05);
  assert.equal(sa.vaultTimer || 0, 0, 'shadow_assassin must only vault once');
  assert.ok(sa.blockedBy !== null, 'shadow_assassin must be blocked on second intercept');

  // --- 6c. Ranged enemies stopAndShoot (archer, shaman, yellow_priestess) vs soldier, militia, hero ---
  const rangedTypes = ['archer', 'shaman', 'yellow_priestess'];
  for (const rType of rangedTypes) {
    assert.equal(ENEMIES[rType].stopAndShoot, true, `${rType} must have stopAndShoot: true`);
    assert.equal(ENEMIES[rType].shootRange, 168, `${rType} must have shootRange === 168`);

    const { engine: eR } = createEngine('hulao_pass', 'normal', { heroId: 'zhao_yun' });
    // Target 1: hero
    eR.hero.x = 500;
    eR.hero.y = 350;
    eR.hero.targetX = 500;
    eR.hero.targetY = 350;
    const foeH = spawnEnemyGet(eR, rType, 0, 5, 1, 630, 350, 0, 1);
    foeH.rangedCd = 0.01;
    eR.projectiles = [];
    eR.updateEnemies(0.05);
    assert.equal(foeH.shooting, true, `${rType} must halt (shooting=true) when hero within 168px`);
    assert.ok(eR.projectiles.some((p) => p.isEnemy && p.targetHero === eR.hero), `${rType} must shoot projectile at hero`);

    // Target 2: militia (hero moved far)
    eR.hero.x = 1200;
    eR.hero.y = 660;
    eR.castStratagemAt('reinforce', 500, 350);
    const foeM = spawnEnemyGet(eR, rType, 0, 5, 1, 620, 350, 0, 1);
    foeM.rangedCd = 0.01;
    eR.projectiles = [];
    eR.updateEnemies(0.05);
    assert.equal(foeM.shooting, true, `${rType} must halt (shooting=true) when militia within 168px`);
    assert.ok(eR.projectiles.some((p) => p.isEnemy && p.targetMilitia), `${rType} must shoot projectile at militia`);

    // Target 3: barracks soldier (hero far, militia cleared)
    eR.militia = [];
    eR.gold = 500;
    eR.buildBaseTower(eR.map.slots[0].id, 'vanguard');
    const vt = eR.getTowerAtSlot(eR.map.slots[0].id);
    const foeS = spawnEnemyGet(eR, rType, 0, 5, 1, vt.soldiers[0].x + 120, vt.soldiers[0].y, 0, 1);
    foeS.rangedCd = 0.01;
    eR.projectiles = [];
    eR.updateEnemies(0.05);
    assert.equal(foeS.shooting, true, `${rType} must halt (shooting=true) when soldier within 168px`);
    assert.ok(eR.projectiles.some((p) => p.isEnemy && p.targetSoldier), `${rType} must shoot projectile at soldier`);
  }

  // --- 6d. dyingEnemies pool push, tick & expiry ---
  engine.dyingEnemies = [];
  const doom = spawnEnemyGet(engine, 'infantry', 0, 1, 0.01, 500, 360, 0, 1);
  engine.killEnemy(doom, aTower);
  assert.equal(engine.dyingEnemies.length, 1, 'killEnemy must push to dyingEnemies');
  const dRec = engine.dyingEnemies[0];
  assert.ok(typeof dRec.timer === 'number' && typeof dRec.maxTimer === 'number' && dRec.maxTimer > 0, 'dyingEnemies entry needs timer & maxTimer');
  engine.update(0.1);
  assert.ok(dRec.timer > 0, 'dyingEnemies timer must advance in update()');
  stepSeconds(engine, dRec.maxTimer + 0.2, 0.05);
  assert.equal(engine.dyingEnemies.length, 0, 'dyingEnemies entry must be cleaned up after maxTimer');

  // --- 6e. All 4 maps' interactables trigger, cooldown, no double-fire ---
  const expectedEffects = new Set(['rockslide', 'bridge_roar', 'fire_ship', 'star_lantern']);
  const seenEffects = new Set();
  for (const m of MAPS) {
    const { engine: eMap } = createEngine(m.id, 'normal', { heroId: 'zhao_yun' });
    assert.ok(eMap.interactables.length > 0, `Map ${m.id} must have interactables`);
    for (const it of eMap.interactables) {
      seenEffects.add(it.effectType);
      // Spawn an enemy near interactable so damage/lightning paths run fully
      eMap.spawnEnemy('infantry', 0, 5, 0.01, it.px + 10, it.py + 5, 0, 1);
      assert.equal(eMap.triggerInteractable(it.id), true, `triggerInteractable(${it.id}) on ${m.id} failed`);
      assert.ok(it.cd > 0 && it.cd === it.maxCd, `Interactable ${it.id} must go on cooldown`);
      assert.equal(eMap.triggerInteractable(it.id), false, `Interactable ${it.id} must not double-fire on CD`);
    }
  }
  for (const eff of expectedEffects) {
    assert.ok(seenEffects.has(eff), `Missing expected interactable effectType: ${eff}`);
  }

  // --- 6f. emitHud() v3 payload integrity ---
  engine.gold = 20000;
  engine.upgradeTower(aTower.slotId); // Lv.2
  engine.upgradeTower(aTower.slotId, 'huang_zhong'); // Lv.3
  engine.emitHud();
  const hud = getLastHud();
  assert.ok(hud, 'emitHud must invoke onHudUpdate');
  assert.equal(typeof hud.aimingHeroMove, 'boolean', 'hud.aimingHeroMove must be boolean');
  assert.ok(hud.hero && hud.hero.id === 'zhao_yun' && typeof hud.hero.skillMaxCd === 'number' && typeof hud.hero.ultMaxCd === 'number', 'hud.hero invalid');
  assert.ok(hud.stratagems?.reinforce && hud.stratagems.reinforce.maxCd <= 12, 'hud.stratagems.reinforce invalid');
  assert.ok(Array.isArray(hud.interactables) && hud.interactables.length > 0, 'hud.interactables must be non-empty array');
  assert.ok(Array.isArray(hud.deployedTowers), 'hud.deployedTowers must be array');
  // Lv.1/2 towers (vTower, sTower, cTower) MUST NOT appear in deployedTowers; ONLY promoted Lv.3+ aTower!
  assert.equal(hud.deployedTowers.length, 1, `deployedTowers should only include promoted Lv.3-4 towers, got ${hud.deployedTowers.length}`);
  const dt0 = hud.deployedTowers[0];
  assert.equal(dt0.slotId, aTower.slotId, 'Expected promoted archer tower in deployedTowers');
  assert.ok(dt0.level >= 3, 'deployedTowers entry must have level >= 3');
  assert.ok(typeof dt0.autoSkillName === 'string' && dt0.autoSkillName.length > 0, 'deployedTowers missing autoSkillName');
  assert.ok(typeof dt0.autoSkillCd === 'number' && typeof dt0.autoSkillMaxCd === 'number' && dt0.autoSkillMaxCd >= 8, 'deployedTowers autoSkillCd/MaxCd invalid');

  return `sky_scout bypass/anti-air ok, shadow_assassin 1-time vault ok, 3 ranged foes stopAndShoot x3 target types ok, dyingEnemies pool ok, ${seenEffects.size}/4 map interactables ok, emitHud v3 payload ok`;
}

// ==================== Check 7: UI / CSS / DOM Integrity & Local HTTP Check ====================
function fetchStatus(url) {
  return new Promise((resolve, reject) => {
    const req = http.get(url, { timeout: 3000 }, (res) => {
      res.resume();
      res.on('end', () => resolve(res.statusCode));
    });
    req.on('error', reject);
    req.on('timeout', () => {
      req.destroy(new Error(`Timeout fetching ${url}`));
    });
  });
}

async function checkUiCssHttp() {
  // 7a. package.json version === '3.0.0'
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.equal(pkg.version, '3.0.0', `Expected package.json version '3.0.0', got '${pkg.version}'`);

  // 7b. css/style.css zero font-size < 13px (including clamp() minimums) & 5 fullscreen modals
  const css = fs.readFileSync(path.join(ROOT, 'css/style.css'), 'utf8');
  const smallFonts = [];
  const fontRegex = /font-size\s*:\s*([^;}{]+)[;}]/gi;
  let match;
  while ((match = fontRegex.exec(css)) !== null) {
    const expr = match[1].trim();
    const pxMatches = [...expr.matchAll(/(\d+(?:\.\d+)?)px/gi)];
    for (const pm of pxMatches) {
      const val = parseFloat(pm[1]);
      if (val < 13) {
        const line = css.slice(0, match.index).split('\n').length;
        smallFonts.push({ line, expr, val });
      }
    }
  }
  assert.equal(smallFonts.length, 0, `Found font-size < 13px in css/style.css: ${JSON.stringify(smallFonts)}`);

  // Verify .wide-modal is 100vw / 100vh and all 5 modals use wide-modal
  const wideModalMatch = css.match(/\.wide-modal\s*\{([^}]*)\}/);
  assert.ok(wideModalMatch, 'Missing .wide-modal rule in css/style.css');
  const wmBody = wideModalMatch[1];
  assert.ok(/width\s*:\s*100vw/.test(wmBody), '.wide-modal missing width: 100vw');
  assert.ok(/height\s*:\s*100vh/.test(wmBody), '.wide-modal missing height: 100vh');

  // 7c. index.html critical v3 IDs + 5 modals + structural guards in src/app.js
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const requiredIds = [
    'build-popover',
    'build-grid',
    'tower-promo-wrap',
    'tower-promo-grid',
    'tower-branch-wrap',
    'tower-branch-grid',
    'tower-autoskill',
    'hero-command-card',
    'btn-hero-move',
    'btn-hero-skill',
    'btn-hero-ult',
    'strat-reinforce',
    'hero-dock-slots',
  ];
  for (const id of requiredIds) {
    assert.ok(new RegExp(`id\\s*=\\s*["']${id}["']`).test(html), `Missing required v3 ID #${id} in index.html`);
  }

  const requiredModals = ['modal-roster', 'modal-maps', 'modal-hall', 'modal-taixue', 'modal-codex'];
  for (const mid of requiredModals) {
    const idx = html.indexOf(`id="${mid}"`);
    assert.ok(idx !== -1, `Missing modal #${mid} in index.html`);
    const snippet = html.slice(idx, idx + 260);
    assert.ok(snippet.includes('wide-modal'), `Modal #${mid} must use .wide-modal for 100vw/100vh fullscreen`);
  }

  const appJs = fs.readFileSync(path.join(ROOT, 'src/app.js'), 'utf8');
  for (const guard of ['lastPromoGridKey', 'lastBranchGridKey', 'lastDockSignature']) {
    assert.ok(appJs.includes(guard), `Missing structural-key DOM guard '${guard}' in src/app.js`);
  }

  // 7d. Local HTTP 200 probe on http://127.0.0.1:8130/
  let serverUp = false;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const code = await fetchStatus('http://127.0.0.1:8130/');
      if (code === 200) {
        serverUp = true;
        break;
      }
    } catch {
      await new Promise((r) => setTimeout(r, 300));
    }
  }

  if (!serverUp) {
    return `pkg=3.0.0, 0 CSS fonts<13px, 5 fullscreen modals ok, 13/13 v3 IDs & 3/3 DOM guards ok (HTTP probe skipped: port 8130 not listening)`;
  }

  const walkFiles = (dir, extFilter) => {
    const full = path.join(ROOT, dir);
    if (!fs.existsSync(full)) return [];
    return fs.readdirSync(full)
      .filter((f) => extFilter(f))
      .sort()
      .map((f) => `${dir}/${f}`);
  };

  const urlsToCheck = [
    'index.html',
    'css/style.css',
    ...walkFiles('src', (f) => f.endsWith('.js')),
    ...walkFiles('src/data', (f) => f.endsWith('.js')),
    ...walkFiles('src/maps', (f) => f.endsWith('.js')),
    ...walkFiles('assets/generals', (f) => f.endsWith('.webp')),
    ...walkFiles('assets/enemies', (f) => f.endsWith('.webp')),
    ...walkFiles('assets/maps', (f) => f.endsWith('.webp')),
    ...walkFiles('assets/titles', (f) => f.endsWith('.webp')),
    ...walkFiles('assets/audio', (f) => f.endsWith('.mp3')),
  ];

  const badHttp = [];
  // Probe with bounded concurrency
  const concurrency = 12;
  for (let i = 0; i < urlsToCheck.length; i += concurrency) {
    const batch = urlsToCheck.slice(i, i + concurrency);
    await Promise.all(
      batch.map(async (rel) => {
        try {
          const code = await fetchStatus(`http://127.0.0.1:8130/${rel}`);
          if (code !== 200) badHttp.push(`${rel} -> HTTP ${code}`);
        } catch (err) {
          badHttp.push(`${rel} -> ${err.message}`);
        }
      }),
    );
  }
  assert.equal(badHttp.length, 0, `HTTP probe failures: ${badHttp.join(', ')}`);

  return `pkg=3.0.0, 0 CSS fonts<13px, 5 fullscreen modals ok, 13/13 v3 IDs & 3/3 DOM guards ok, HTTP 200 on ${urlsToCheck.length}/${urlsToCheck.length} local files`;
}

// ==================== Main Runner ====================
async function main() {
  console.log('=== 《三國守城錄：墨卷群雄》 v3.0 Verification Suite ===');
  await runSection('1. Asset & Rig Profile Integrity', checkAssetsAndRigs);
  await runSection('2. KR 4-Tier Tower Lifecycle (48 Generals)', checkTowerLifecycle);
  await runSection('3. 3-Soldier Barracks Squads & Respawn Run', checkBarracksSquads);
  await runSection('4. Free-Roaming Field Hero', checkFieldHero);
  await runSection('5. 12s Free Reinforcements & Javelin Anti-Air', checkReinforcements);
  await runSection('6. Enemy Behaviors, Death Pool, Interactables & HUD', checkEnemiesInteractablesHud);
  await runSection('7. UI / CSS / DOM Integrity & Local HTTP Probe', checkUiCssHttp);

  console.log(`\nSummary: ${results.length} passed, ${failures.length} failed.`);
  if (failures.length > 0) {
    process.exit(1);
  }
  console.log('ALL V3 VERIFICATION CHECKS PASSED');
  process.exit(0);
}

main().catch((err) => {
  console.error('Unhandled verifier error:', err);
  process.exit(1);
});
