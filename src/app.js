// 主控制器 v3.0：Kingdom Rush 四階兵塔晉升名將、親征主將、12 秒免費義兵、全角色骨骼動作預覽與穩定原地更新
import { GENERALS, GENERAL_MAP, FACTIONS, ROLES, DEFAULT_SQUAD } from './data/generals.js';
import { ENEMIES } from './data/enemies.js';
import { NAMED_BONDS, COMBO_SKILLS, computeActiveBonds } from './data/bonds.js';
import {
  BASE_TOWERS,
  BASE_TOWER_ORDER,
  getPromotionCost,
  getAwakeningCost,
  resolveAutoSkillSpec,
} from './data/towers.js';
import {
  TAIXUE_NODES,
  TREASURES,
  DECREES,
  TRIALS,
  SaveManager,
  computeMetaModifiers,
} from './data/meta.js';
import { MAPS, DIFFICULTIES } from './maps/index.js';
import { GameEngine } from './game.js';
import { audio } from './audio.js';
import { rigSystem } from './rig.js';

const COVERS = [
  { id: 'yongwu',   name: '勇武', src: 'assets/titles/yongwu.webp' },
  { id: 'chuzheng', name: '出征', src: 'assets/titles/chuzheng.webp' },
  { id: 'xingnan',  name: '型男', src: 'assets/titles/xingnan.webp' },
  { id: 'juezhan',  name: '決戰', src: 'assets/titles/juezhan.webp' },
  { id: 'meiren',   name: '美人', src: 'assets/titles/meiren.webp' },
];

const GRANARY_COST = 90;
const GRANARY_INCOMES = { 1: 55, 2: 95, 3: 150 };
const GRANARY_UP_COSTS = { 1: 110, 2: 165 };

const TARGET_MODE_LABELS = {
  first: '最前',
  strong: '血厚',
  low: '殘血',
  support: '道士優先',
};

const RARITY_LABELS = {
  common: '凡品',
  rare: '珍品',
  epic: '奇寶',
  legendary: '傳奇',
};

const TRAIT_LABELS = {
  execute: '斬殺疊傷',
  summon: '召喚援軍',
  charm: '魅惑反戈',
  bounty: '賞金標記',
  healer_ally: '護陣療傷',
  fire_detonate: '烈焰引爆',
  shuttle: '穿陣連刺',
  lone_wolf: '孤狼無雙',
  knockback: '震退暈眩',
  frost_shatter: '寒霜碎擊',
  snipe_crit: '狙擊爆傷',
};

const BOSS_SKILL_LABELS = {
  cleave_roar: '裂地重斬破甲',
  red_hare_charge: '赤兔衝鋒震暈',
  unyielding_shield: '剛烈護盾反震',
  tiger_leopard_rush: '召喚虎豹鐵騎',
  iron_chain_formation: '鐵索雙抗強化',
  wei_emperor_decree: '魏武勅令加速護盾',
  boulder_bombard: '巨石封塔（連點解封）',
  dark_seal_fog: '幽霧封主C（連點3下）',
};

const TREASURE_MAP = Object.fromEntries(TREASURES.map((t) => [t.id, t]));
const DECREE_MAP = Object.fromEntries(DECREES.map((d) => [d.id, d]));
const MAP_NAME_MAP = Object.fromEntries(MAPS.map((m) => [m.id, m.name]));

const $ = (id) => document.getElementById(id);

function esc(val) {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getTreasureForGeneral(genId) {
  const tid = saveState.equippedTreasures?.[genId];
  return tid ? TREASURE_MAP[tid] || null : null;
}

function findTreasureHolder(trId) {
  if (!saveState.equippedTreasures) return null;
  for (const [gid, tid] of Object.entries(saveState.equippedTreasures)) {
    if (tid === trId) return gid;
  }
  return null;
}

function isGeneralUnlocked(genId) {
  return Boolean(
    saveState.sandboxAllUnlocked ||
    (Array.isArray(saveState.unlockedGenerals) && saveState.unlockedGenerals.includes(genId))
  );
}

function getUnlockHint(g) {
  if (g.unlockMap && MAP_NAME_MAP[g.unlockMap]) {
    return `通關「${MAP_NAME_MAP[g.unlockMap]}」或耗 ${g.recruitCost || 0} 戰功`;
  }
  return g.recruitCost > 0 ? `耗 ${g.recruitCost} 戰功招募` : '初始名將';
}

// ==================== 狀態管理 ====================
let saveState = SaveManager.load();
if (!saveState.endlessBest) saveState.endlessBest = {};

let currentMap = MAPS[0];
let activeTrialId = null; // 當前啟用的史實試煉 ID（可為 null）
let activeSlot = null;    // 目前開啟浮動選單的 slot
let lastHud = null;
let lastWavePreviewKey = '';
let lastBossWaveAlerted = -1;
let lastDockSignature = '';
let lastPromoGridKey = '';
let lastBranchGridKey = '';
let lastTowerStatsKey = '';
let lastTowerLevelShown = null;
let isWavePreviewCollapsed = false;
let toastTimers = { boss: null, combo: null, info: null };
let stratMaxCd = { reinforce: 12, fire: 22, bagua: 26, rally: 30 };

// 鑑賞台骨骼動作即時預覽狀態
let showcaseRigAction = 'idle';
let rigPreviewRaf = null;
let rigPreviewLastTs = 0;
let rigPreviewTime = 0;
let rigPreviewActionTime = 0;
const rigPreviewImgCache = new Map();

// 篩選與鑑賞台預覽狀態
let rosterFilterFaction = 'all';
let rosterFilterRole = 'all';
let rosterPreviewId = null;
let hallFilterFaction = 'all';
let hallFilterState = 'all';
let hallPreviewId = null;
let codexFilterFaction = 'all';
let codexFilterRole = 'all';
let codexGenPreviewId = null;
let codexFilterEnemy = 'all';
let codexEnemyPreviewId = null;
let selectedTreasureGenId = saveState.squad[0] || DEFAULT_SQUAD[0];

function persist() {
  saveState = SaveManager.save(saveState);
  refreshMeritDisplays();
}

function getCurrentDiff() {
  return DIFFICULTIES.find((d) => d.id === saveState.diffId) || DIFFICULTIES[1] || DIFFICULTIES[0];
}

function getActiveTrial(mapId = currentMap?.id) {
  if (!activeTrialId) return null;
  const t = TRIALS.find((x) => x.id === activeTrialId);
  if (!t || (mapId && t.mapId !== mapId)) return null;
  return t;
}

function getMapTrial(mapId) {
  return TRIALS.find((x) => x.mapId === mapId) || null;
}

// ==================== Toast 警示系統 ====================
function showToast(kind, html, durationMs = 3400) {
  const el = $(`toast-${kind}`);
  if (!el) return;
  el.innerHTML = html;
  el.classList.remove('hidden');
  if (toastTimers[kind]) clearTimeout(toastTimers[kind]);
  toastTimers[kind] = setTimeout(() => {
    el.classList.add('hidden');
    toastTimers[kind] = null;
  }, durationMs);
}

// ==================== 遊戲引擎實例 ====================
const engine = new GameEngine($('game-canvas'), {
  saveState,
  onHudUpdate: renderHud,
  onSlotClick: handleSlotClick,
  onTowerClick: openTowerPopover,
  onGranaryClick: openGranaryPopover,
  onClearSelection: closePopovers,
  onOfferDecrees: openDecreeModal,
  onComboTriggered: handleComboTriggered,
  onBossAlert: handleBossAlert,
  onVictory: handleVictory,
  onGameOver: handleGameOver,
});

// ==================== 畫面切換與全域 UI 更新 ====================
function showScreen(name) {
  document.querySelectorAll('.screen').forEach((s) => s.classList.remove('active'));
  $(`screen-${name}`).classList.add('active');
}

function isBattleScreen() {
  return $('screen-battle').classList.contains('active');
}

function updateAudioButtons() {
  const bTxt = audio.bgmMuted ? '🎵 音樂：關' : '🎵 音樂：開';
  const sTxt = audio.sfxMuted ? '🔊 音效：關' : '🔊 音效：開';
  $('btn-title-bgm').textContent = bTxt;
  $('btn-title-sfx').textContent = sTxt;
  $('btn-bgm').textContent = audio.bgmMuted ? '🔇' : '🎵';
  $('btn-sfx').textContent = audio.sfxMuted ? '🔇' : '🔊';
}

function refreshMeritDisplays() {
  const m = saveState.merit || 0;
  $('title-merit').textContent = m;
  $('hall-merit').textContent = m;
  $('taixue-merit').textContent = m;
  $('title-sandbox-badge').classList.toggle('hidden', !saveState.sandboxAllUnlocked);
  $('toggle-sandbox').checked = Boolean(saveState.sandboxAllUnlocked);
}

function applyCover() {
  const c = COVERS[saveState.coverIdx % COVERS.length];
  $('title-bg').src = c.src;
  $('cover-name').textContent = c.name;
}

// ==================== 全螢幕切換 [F11] 與同步 ====================
function isFullscreen() {
  return Boolean(document.fullscreenElement || document.webkitFullscreenElement);
}

function updateFullscreenButtons() {
  const txt = isFullscreen() ? '🗗 退出全螢幕' : '⛶ 全螢幕';
  const titleTxt = isFullscreen() ? '退出全螢幕 (F11)' : '切換全螢幕 (F11)';
  for (const id of ['btn-title-fullscreen', 'btn-battle-fullscreen']) {
    const el = $(id);
    if (el) {
      el.textContent = txt;
      el.title = titleTxt;
    }
  }
}

function toggleFullscreen() {
  const el = document.documentElement;
  if (!isFullscreen()) {
    const req = el.requestFullscreen || el.webkitRequestFullscreen;
    if (req) Promise.resolve(req.call(el)).catch(() => {});
  } else {
    const exit = document.exitFullscreen || document.webkitExitFullscreen;
    if (exit) Promise.resolve(exit.call(document)).catch(() => {});
  }
}

document.addEventListener('fullscreenchange', updateFullscreenButtons);
document.addEventListener('webkitfullscreenchange', updateFullscreenButtons);

// ==================== 鑑賞台與戰術摘要輔助 ====================
const TRAIT_SHORT = {
  execute: '殘血處決',
  summon: '召喚援軍',
  charm: '魅惑反戈',
  bounty: '賞金標記',
  healer_ally: '護陣療傷',
  fire_detonate: '烈焰引爆',
  shuttle: '穿陣連刺',
  lone_wolf: '孤狼無雙',
  knockback: '震退暈眩',
  frost_shatter: '寒霜碎擊',
  snipe_crit: '狙擊爆傷',
};

function getTacticSummary(g) {
  const parts = [];
  if (g.role === 'vanguard') {
    parts.push(`阻擋${g.blockCap ?? 3}`);
  } else if (g.role === 'archer' && g.antiCav) {
    parts.push('剋騎狙擊');
  } else if (g.role === 'strategist') {
    parts.push('無視物防');
  } else if (g.role === 'siege') {
    parts.push(g.buffAura > 0 ? '全軍光環' : '範圍轟炸');
  }

  if (g.trait?.type && TRAIT_SHORT[g.trait.type]) {
    parts.push(TRAIT_SHORT[g.trait.type]);
  } else if (g.burn > 0) {
    parts.push('灼燒');
  } else if (g.slow > 0) {
    parts.push('緩速');
  } else if (g.poison > 0) {
    parts.push('劇毒');
  } else if (g.stun > 0) {
    parts.push('眩暈');
  } else if (g.armorShred > 0) {
    parts.push('破甲');
  } else if (g.aoe > 0 && g.role !== 'siege') {
    parts.push('範圍');
  } else if (g.multi > 1) {
    parts.push(`連射${g.multi}`);
  } else {
    parts.push(`射程${g.range}`);
  }
  return parts.slice(0, 2).join('・');
}

// ==================== 鑑賞台即時骨骼動作預覽器 ====================
function getCachedRigImage(src) {
  if (!src || typeof Image === 'undefined') return null;
  let img = rigPreviewImgCache.get(src);
  if (!img) {
    img = new Image();
    img.src = src;
    rigPreviewImgCache.set(src, img);
  }
  return img;
}

function getActiveShowcaseCanvas() {
  const roster = $('modal-roster');
  if (roster && !roster.classList.contains('hidden')) {
    return $('roster-showcase')?.querySelector('.showcase-rig-canvas') || null;
  }
  const hall = $('modal-hall');
  if (hall && !hall.classList.contains('hidden') && $('hall-panel-recruit')?.classList.contains('active')) {
    return $('hall-showcase')?.querySelector('.showcase-rig-canvas') || null;
  }
  const codex = $('modal-codex');
  if (codex && !codex.classList.contains('hidden')) {
    if ($('codex-panel-generals')?.classList.contains('active')) {
      return $('codex-gen-showcase')?.querySelector('.showcase-rig-canvas') || null;
    }
    if ($('codex-panel-enemies')?.classList.contains('active')) {
      return $('codex-enemy-showcase')?.querySelector('.showcase-rig-canvas') || null;
    }
  }
  return null;
}

function buildRigStageHtml({ src, role = 'vanguard', color = '#d97706', flying = false } = {}) {
  const actions = [
    ['idle', '待機'],
    ['run', '跑步'],
    ['attack', '舉武揮擊'],
    ['ult', '無雙大招'],
  ];
  return `
    <div class="sc-art-stage showcase-rig-wrap">
      <canvas class="showcase-rig-canvas" width="280" height="280"
        data-rig-src="${esc(src || '')}"
        data-rig-role="${esc(role || 'vanguard')}"
        data-rig-color="${esc(color || '#d97706')}"
        data-rig-flying="${flying ? '1' : '0'}"></canvas>
      <div class="rig-action-bar" role="group" aria-label="骨骼動作預覽">
        ${actions.map(([act, label]) => `
          <button type="button" class="rig-action-btn${showcaseRigAction === act ? ' active' : ''}" data-rig-action="${act}">${label}</button>
        `).join('')}
      </div>
    </div>
  `;
}

function renderRigPreviewTick(ts) {
  const canvas = getActiveShowcaseCanvas();
  if (!canvas) {
    rigPreviewRaf = null;
    rigPreviewLastTs = 0;
    return;
  }
  const dt = rigPreviewLastTs ? Math.min(0.05, Math.max(0.001, (ts - rigPreviewLastTs) / 1000)) : 0.016;
  rigPreviewLastTs = ts;
  rigPreviewTime += dt;
  rigPreviewActionTime += dt;

  const ctx = canvas.getContext('2d');
  if (ctx) {
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    // 淡墨底座光暈，突顯腳底陰影與躍起高度
    ctx.save();
    const grad = ctx.createRadialGradient(w * 0.5, h * 0.85, 8, w * 0.5, h * 0.85, 92);
    grad.addColorStop(0, 'rgba(140, 102, 48, 0.28)');
    grad.addColorStop(1, 'rgba(140, 102, 48, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(w * 0.5, h * 0.85, 88, 22, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    const src = canvas.dataset.rigSrc || '';
    const role = canvas.dataset.rigRole || 'vanguard';
    const factionColor = canvas.dataset.rigColor || '#d97706';
    const isFlying = canvas.dataset.rigFlying === '1';
    const img = getCachedRigImage(src);

    const attackProgress = showcaseRigAction === 'attack' ? (rigPreviewActionTime % 1.05) / 1.05 : 0;
    const ultProgress = showcaseRigAction === 'ult' ? (rigPreviewActionTime % 1.75) / 1.75 : 0;
    const airOffset = isFlying ? 18 + Math.sin(rigPreviewTime * 3.1) * 6 : 0;

    if (isFlying && typeof rigSystem.drawAirborneGear === 'function') {
      rigSystem.drawAirborneGear(ctx, {
        x: w * 0.5,
        y: h * 0.82 - airOffset - 30,
        size: 112,
        time: rigPreviewTime,
        seed: 0.7,
      });
    }

    rigSystem.drawRiggedSprite(ctx, img, src, {
      x: w * 0.5,
      y: h * 0.84,
      size: 192,
      facing: 1,
      state: showcaseRigAction,
      time: rigPreviewTime,
      seed: 0.4,
      speedRatio: 1,
      attackProgress,
      ultProgress,
      factionColor,
      role,
      airOffset,
    });
  }

  rigPreviewRaf = requestAnimationFrame(renderRigPreviewTick);
}

function syncRigPreviewLoop() {
  if (typeof requestAnimationFrame === 'undefined') return;
  const active = getActiveShowcaseCanvas();
  if (active && !rigPreviewRaf) {
    rigPreviewLastTs = 0;
    rigPreviewRaf = requestAnimationFrame(renderRigPreviewTick);
  } else if (!active && rigPreviewRaf) {
    cancelAnimationFrame(rigPreviewRaf);
    rigPreviewRaf = null;
    rigPreviewLastTs = 0;
  }
}

document.addEventListener('click', (e) => {
  const btn = e.target.closest('.rig-action-btn[data-rig-action]');
  if (!btn) return;
  e.stopPropagation();
  audio.playUiClick();
  showcaseRigAction = btn.dataset.rigAction || 'idle';
  rigPreviewActionTime = 0;
  document.querySelectorAll('.rig-action-btn[data-rig-action]').forEach((b) => {
    b.classList.toggle('active', b.dataset.rigAction === showcaseRigAction);
  });
  syncRigPreviewLoop();
});

function buildGeneralShowcaseHtml(g, { statusTag = '', extraInfoHtml = '', actionsHtml = '', showTreasure = false } = {}) {
  if (!g) {
    return `<div class="sc-box" style="margin:auto;text-align:center;">目前篩選條件無符合名將</div>`;
  }
  const f = FACTIONS[g.faction];
  const r = ROLES[g.role];
  const traitTag = g.trait?.type ? (TRAIT_LABELS[g.trait.type] || g.trait.type) : '';
  const tr = showTreasure ? getTreasureForGeneral(g.id) : null;
  const branches = Array.isArray(g.branches) ? g.branches : [];
  const combos = COMBO_SKILLS.filter((c) => c.members.includes(g.id));
  const bonds = (NAMED_BONDS || []).filter((b) => b.members.includes(g.id));
  const autoSpec = resolveAutoSkillSpec(g);

  const statPills = [
    `晉升 💰${getPromotionCost(g)}`,
    `覺醒 💰${getAwakeningCost(g)}`,
    `攻擊 ${g.dmg}`,
    `攻速 ${g.rate}`,
    `射程 ${g.range}`,
  ];
  if (g.role === 'vanguard') {
    statPills.push(`生命 ${g.hp}`);
    statPills.push(`阻擋 ${g.blockCap ?? 3}`);
    statPills.push(`護甲 ${Math.round((g.armor || 0) * 100)}%`);
  } else {
    if (g.armorShred > 0) statPills.push(`破甲 ${Math.round(g.armorShred * 100)}%`);
    if (g.aoe > 0) statPills.push(`範圍 ${g.aoe}`);
    if (g.slow > 0) statPills.push(`緩速 ${Math.round(g.slow * 100)}%`);
    if (g.burn > 0) statPills.push(`灼燒 ${g.burn}/s`);
    if (g.antiCav > 0) statPills.push(`剋騎 +${Math.round(g.antiCav * 100)}%`);
  }

  const comboChips = combos.map((c) => {
    const partners = c.members.filter((id) => id !== g.id).map((id) => GENERAL_MAP[id]?.name || id).join('、');
    return `<span class="bond-chip combo" title="${esc(c.desc)}">⚡ 連攜【${esc(c.name)}】× ${esc(partners)}</span>`;
  }).join('');
  const bondChips = bonds.map((b) => {
    const partners = b.members.filter((id) => id !== g.id).map((id) => GENERAL_MAP[id]?.name || id).join('、');
    return `<span class="bond-chip" style="color:${esc(f.color)}" title="${esc(b.desc)}">絆【${esc(b.name)}】× ${esc(partners)}</span>`;
  }).join('');

  return `
    ${buildRigStageHtml({ src: g.img, role: g.role, color: f.color })}
    <div class="sc-title-row">
      <span class="sc-name">${esc(g.name)}</span>
      <span class="sc-tag" style="background:${f.color}">${esc(f.name)}</span>
      <span class="sc-tag" style="background:#5c4026">${esc(r.name)}</span>
      ${traitTag ? `<span class="sc-tag" style="background:#b45309">${esc(traitTag)}</span>` : ''}
      ${tr ? `<span class="sc-tag" style="background:#d97706">${esc(tr.icon)} ${esc(tr.name)}</span>` : ''}
      ${statusTag}
    </div>
    <div class="sc-stats">
      ${statPills.map((s) => `<span class="sc-stat-pill">${esc(s)}</span>`).join('')}
    </div>
    <div class="sc-box">
      <strong>專屬特性：</strong>${esc(g.passive || '—')}<br />
      <strong>自動招牌技【${esc(autoSpec.name)}】（${autoSpec.cd}s）：</strong>${esc(autoSpec.desc)}<br />
      <strong>無雙【${esc(g.ultName)}】：</strong>${esc(g.ultDesc)}
      ${extraInfoHtml ? `<div style="margin-top:6px;padding-top:6px;border-top:1px dashed rgba(140,102,48,0.4);">${extraInfoHtml}</div>` : ''}
    </div>
    ${branches.length >= 2 ? `
      <div class="sc-branches">
        <div class="sc-br"><strong>Lv.4 分支A：${esc(branches[0].name)}</strong>${esc(branches[0].desc)}</div>
        <div class="sc-br b"><strong>Lv.4 分支B：${esc(branches[1].name)}</strong>${esc(branches[1].desc)}</div>
      </div>` : ''}
    ${(comboChips || bondChips) ? `<div class="sc-combos">${comboChips}${bondChips}</div>` : ''}
    ${actionsHtml ? `<div class="sc-actions">${actionsHtml}</div>` : ''}
  `;
}

function buildEnemyShowcaseHtml(e) {
  if (!e) {
    return `<div class="sc-box" style="margin:auto;text-align:center;">目前篩選條件無符合敵軍</div>`;
  }
  const kind = e.boss ? '戰役首領' : e.elite ? '精英敵軍' : '一般敵軍';
  const kindColor = e.boss ? '#991b1b' : e.elite ? '#7e22ce' : '#57534e';
  const blockText = e.flying ? '空中飛行（不可攔阻）' : e.blockCost >= 99 ? '不可滿額阻擋' : `佔阻擋 ${e.blockCost ?? 1}`;
  const skillName = e.bossSkill ? (BOSS_SKILL_LABELS[e.bossSkill] || e.bossSkill) : '';

  const statPills = [
    `HP ${e.hp}`,
    `移速 ${e.speed}`,
    `物防 ${Math.round((e.armor || 0) * 100)}%`,
    `魔防 ${Math.round((e.magRes || 0) * 100)}%`,
    blockText,
    `近戰 ${e.meleeDmg ?? 0}`,
    `賞金 💰${e.reward}`,
    `扣防 ${e.leak}`,
  ];

  return `
    ${buildRigStageHtml({ src: e.img, role: 'enemy', color: kindColor, flying: Boolean(e.flying) })}
    <div class="sc-title-row">
      <span class="sc-name">${esc(e.name)}</span>
      <span class="sc-tag" style="background:${kindColor}">${kind}</span>
      ${e.flying ? `<span class="sc-tag" style="background:#0284c7">🪁 空中單位</span>` : ''}
      ${e.weaknessTag ? `<span class="weak-tag-lg">${esc(e.weaknessTag)}</span>` : ''}
    </div>
    <div class="sc-stats">
      ${statPills.map((s) => `<span class="sc-stat-pill">${esc(s)}</span>`).join('')}
    </div>
    <div class="sc-box">
      ${skillName ? `<div style="margin-bottom:6px;"><span class="boss-skill-tag">首領技：${esc(skillName)}</span></div>` : ''}
      <strong>情報：</strong>${esc(e.desc || '—')}
      ${e.fireWeak ? `<div style="margin-top:6px;color:#b91c1c;font-weight:800;">🔥 弱點倍率：受到火攻傷害 ×${e.fireWeak}</div>` : ''}
      ${e.evade ? `<div style="margin-top:6px;color:#6b21a8;font-weight:800;">💨 閃避機率：${Math.round(e.evade * 100)}%（懼範圍技）</div>` : ''}
    </div>
  `;
}

// ==================== 主畫面 ====================
applyCover();
refreshMeritDisplays();
updateAudioButtons();
updateFullscreenButtons();

$('btn-cycle-cover').addEventListener('click', () => {
  audio.unlock();
  audio.playUiClick();
  saveState.coverIdx = (saveState.coverIdx + 1) % COVERS.length;
  persist();
  applyCover();
});

$('btn-title-bgm').addEventListener('click', () => { audio.unlock(); audio.toggleBgm(); updateAudioButtons(); });
$('btn-title-sfx').addEventListener('click', () => { audio.unlock(); audio.toggleSfx(); updateAudioButtons(); });
$('btn-bgm').addEventListener('click', () => { audio.unlock(); audio.toggleBgm(); updateAudioButtons(); });
$('btn-sfx').addEventListener('click', () => { audio.unlock(); audio.toggleSfx(); updateAudioButtons(); });
$('btn-title-fullscreen').addEventListener('click', () => { audio.unlock(); audio.playUiClick(); toggleFullscreen(); });
$('btn-battle-fullscreen').addEventListener('click', () => { audio.unlock(); audio.playUiClick(); toggleFullscreen(); });

$('btn-open-roster').addEventListener('click', () => {
  audio.unlock(); audio.playUiClick(); audio.setBgmMode('title');
  renderRosterModal();
  $('modal-roster').classList.remove('hidden');
  syncRigPreviewLoop();
});

$('btn-open-maps').addEventListener('click', () => {
  audio.unlock(); audio.playUiClick(); audio.setBgmMode('title');
  renderMapsModal();
  $('modal-maps').classList.remove('hidden');
});

$('btn-open-hall').addEventListener('click', () => {
  audio.unlock(); audio.playUiClick(); audio.setBgmMode('title');
  openHallModal('recruit');
});

$('btn-open-taixue').addEventListener('click', () => {
  audio.unlock(); audio.playUiClick(); audio.setBgmMode('title');
  renderTaixueModal();
  $('modal-taixue').classList.remove('hidden');
});

$('btn-open-codex').addEventListener('click', () => {
  audio.unlock(); audio.playUiClick(); audio.setBgmMode('title');
  renderCodexModal();
  $('modal-codex').classList.remove('hidden');
  syncRigPreviewLoop();
});

$('btn-quick-start').addEventListener('click', () => {
  audio.unlock(); audio.playUiClick();
  startBattle(currentMap, getCurrentDiff(), getActiveTrial(currentMap.id)?.id || null);
});

// ==================== 聚賢閣＆傳奇寶物 ====================
function openHallModal(tab = 'recruit', focusGenId = null) {
  if (focusGenId && GENERAL_MAP[focusGenId]) {
    selectedTreasureGenId = focusGenId;
    hallPreviewId = focusGenId;
  }
  switchHallTab(tab);
  $('modal-hall').classList.remove('hidden');
  syncRigPreviewLoop();
}

function switchHallTab(tab) {
  $('hall-tabs').querySelectorAll('.tab-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.tab === tab);
  });
  $('hall-panel-recruit').classList.toggle('active', tab === 'recruit');
  $('hall-panel-treasures').classList.toggle('active', tab === 'treasures');
  refreshMeritDisplays();
  if (tab === 'recruit') renderHallRecruit();
  else renderHallTreasures();
  syncRigPreviewLoop();
}

$('hall-tabs').querySelectorAll('.tab-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    audio.playUiClick();
    switchHallTab(btn.dataset.tab);
  });
});

$('toggle-sandbox').addEventListener('change', (e) => {
  audio.playUiClick();
  saveState.sandboxAllUnlocked = Boolean(e.target.checked);
  persist();
  renderHallRecruit();
  renderHallTreasures();
  if (!$('modal-roster').classList.contains('hidden')) renderRosterModal();
  showToast(
    'info',
    saveState.sandboxAllUnlocked ? '✨ 已開啟沙盒全名將解鎖，可自由編隊全部 48 位名將！' : '已關閉沙盒模式，回歸正常招募進度。',
    2600
  );
});

$('hall-filter-faction').querySelectorAll('.chip').forEach((btn) => {
  btn.addEventListener('click', () => {
    audio.playUiClick();
    $('hall-filter-faction').querySelectorAll('.chip').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    hallFilterFaction = btn.dataset.val;
    renderHallRecruit();
  });
});

$('hall-filter-state').querySelectorAll('.chip').forEach((btn) => {
  btn.addEventListener('click', () => {
    audio.playUiClick();
    $('hall-filter-state').querySelectorAll('.chip').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    hallFilterState = btn.dataset.val;
    renderHallRecruit();
  });
});

function recruitGeneral(gid) {
  const res = SaveManager.unlockGeneral(saveState, gid);
  if (res.ok) {
    audio.playUpgrade();
    hallPreviewId = gid;
    refreshMeritDisplays();
    renderHallRecruit();
    if (!$('modal-roster').classList.contains('hidden')) renderRosterModal();
    showToast('info', `🎉 成功招募名將【${esc(GENERAL_MAP[gid].name)}】！`, 2200);
  } else {
    audio.playUiClick();
    showToast('info', esc(res.reason || '無法招募'), 2000);
  }
}

function renderHallShowcase() {
  const g = hallPreviewId ? GENERAL_MAP[hallPreviewId] : null;
  if (!g) {
    $('hall-showcase').innerHTML = buildGeneralShowcaseHtml(null);
    return;
  }
  const owned = saveState.unlockedGenerals.includes(g.id);
  const sandboxOnly = !owned && saveState.sandboxAllUnlocked;
  const cost = Math.max(0, Number(g.recruitCost || 0));
  const canBuy = (saveState.merit || 0) >= cost;

  const statusTag = owned
    ? `<span class="sc-tag" style="background:#166534">已收歸帳下</span>`
    : sandboxOnly
      ? `<span class="sc-tag" style="background:#7e22ce">沙盒體驗中</span>`
      : `<span class="sc-tag" style="background:#52525b">未招募</span>`;

  const extraInfoHtml = owned
    ? `<strong>狀態：</strong>已解鎖，可隨時編入陣容出戰。`
    : `<strong>解鎖條件：</strong>${esc(getUnlockHint(g))}${sandboxOnly ? '（沙盒模式目前可免費出戰）' : ''}`;

  const actionsHtml = owned
    ? `<button class="ink-btn green" disabled>已招募（可於陣容編隊）</button>`
    : sandboxOnly
      ? (cost > 0
          ? `<button class="ink-btn gold" data-hall-sc-recruit="${esc(g.id)}" ${canBuy ? '' : 'disabled'}>永久招募（${cost} 戰功）</button>`
          : `<button class="ink-btn" disabled>沙盒解鎖中</button>`)
      : `<button class="ink-btn gold" data-hall-sc-recruit="${esc(g.id)}" ${canBuy ? '' : 'disabled'}>立即招募（${cost} 戰功）</button>`;

  $('hall-showcase').innerHTML = buildGeneralShowcaseHtml(g, { statusTag, extraInfoHtml, actionsHtml });
}

function updateHallPreviewHighlight() {
  $('hall-recruit-grid').querySelectorAll('.hall-card').forEach((card) => {
    card.classList.toggle('previewing', card.dataset.gid === hallPreviewId);
  });
}

function renderHallRecruit() {
  const list = GENERALS.filter((g) => {
    if (hallFilterFaction !== 'all' && g.faction !== hallFilterFaction) return false;
    const unlocked = isGeneralUnlocked(g.id);
    if (hallFilterState === 'locked' && unlocked) return false;
    if (hallFilterState === 'unlocked' && !unlocked) return false;
    return true;
  });

  if (!list.some((g) => g.id === hallPreviewId)) {
    hallPreviewId = list[0]?.id || null;
  }

  $('hall-recruit-grid').innerHTML = list.length === 0
    ? `<div class="sc-box" style="grid-column:1/-1;text-align:center;">目前篩選條件下無符合名將</div>`
    : list.map((g) => {
        const f = FACTIONS[g.faction];
        const r = ROLES[g.role];
        const owned = saveState.unlockedGenerals.includes(g.id);
        const sandboxOnly = !owned && saveState.sandboxAllUnlocked;
        const cost = Math.max(0, Number(g.recruitCost || 0));
        const canBuy = (saveState.merit || 0) >= cost;
        return `
          <div class="hall-card ${owned || sandboxOnly ? 'unlocked' : 'locked'} ${g.id === hallPreviewId ? 'previewing' : ''}" data-gid="${esc(g.id)}">
            <span class="fac-badge" style="background:${f.color}">${esc(f.short)}</span>
            <img src="${esc(g.img)}" alt="${esc(g.name)}" loading="lazy" />
            <div class="gen-name">${esc(g.name)}</div>
            <div class="gen-role">${esc(r.name)}｜晉升💰${getPromotionCost(g)}</div>
            <div class="hall-unlock-hint">${owned ? '已收歸帳下' : sandboxOnly ? '沙盒體驗中' : esc(getUnlockHint(g))}</div>
            ${owned
              ? `<span class="hall-status-pill">已招募</span>`
              : sandboxOnly
                ? `<span class="hall-status-pill sandbox">沙盒解鎖</span>
                   ${cost > 0 ? `<button class="ink-btn gold sm" data-recruit="${esc(g.id)}" ${canBuy ? '' : 'disabled'}>永久招募 (${cost} 功)</button>` : ''}`
                : `<button class="ink-btn gold sm" data-recruit="${esc(g.id)}" ${canBuy ? '' : 'disabled'}>招募 (${cost} 功)</button>`
            }
          </div>`;
      }).join('');

  renderHallShowcase();
}

$('hall-recruit-grid').addEventListener('mouseover', (e) => {
  const card = e.target.closest('.hall-card');
  if (!card || card.dataset.gid === hallPreviewId) return;
  hallPreviewId = card.dataset.gid;
  updateHallPreviewHighlight();
  renderHallShowcase();
});

$('hall-recruit-grid').addEventListener('click', (e) => {
  const recruitBtn = e.target.closest('button[data-recruit]');
  if (recruitBtn) {
    e.stopPropagation();
    recruitGeneral(recruitBtn.dataset.recruit);
    return;
  }
  const card = e.target.closest('.hall-card');
  if (card && card.dataset.gid !== hallPreviewId) {
    audio.playUiClick();
    hallPreviewId = card.dataset.gid;
    updateHallPreviewHighlight();
    renderHallShowcase();
  }
});

$('hall-showcase').addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-hall-sc-recruit]');
  if (!btn || btn.disabled) return;
  recruitGeneral(btn.dataset.hallScRecruit);
});

function renderHallTreasures() {
  const unlockedGens = GENERALS.filter((g) => isGeneralUnlocked(g.id));
  if (!unlockedGens.some((g) => g.id === selectedTreasureGenId)) {
    selectedTreasureGenId = unlockedGens[0]?.id || DEFAULT_SQUAD[0];
  }

  $('treasure-gen-select').innerHTML = unlockedGens.map((g) => {
    const f = FACTIONS[g.faction];
    const eq = getTreasureForGeneral(g.id);
    return `<option value="${esc(g.id)}" ${g.id === selectedTreasureGenId ? 'selected' : ''}>[${esc(f.short)}] ${esc(g.name)}${eq ? `（${esc(eq.icon)}${esc(eq.name)}）` : ''}</option>`;
  }).join('');

  const curTr = getTreasureForGeneral(selectedTreasureGenId);
  const curGen = GENERAL_MAP[selectedTreasureGenId];
  $('treasure-gen-current').textContent = curTr
    ? `目前佩帶：${curTr.icon} ${curTr.name}`
    : `目前未佩帶寶物`;
  $('btn-unequip-treasure').disabled = !curTr;

  const ownedSet = new Set(saveState.ownedTreasures || []);

  $('hall-treasure-grid').innerHTML = TREASURES.map((tr) => {
    const owned = ownedSet.has(tr.id);
    const holderId = findTreasureHolder(tr.id);
    const holder = holderId ? GENERAL_MAP[holderId] : null;
    const isEquippedHere = holderId === selectedTreasureGenId;
    const dropNames = (tr.dropBosses || []).map((bid) => ENEMIES[bid]?.name?.split('（')[0] || bid).join('、');

    return `
      <div class="treasure-card ${owned ? `rarity-${esc(tr.rarity)}` : 'locked'} ${isEquippedHere ? 'equipped-here' : ''}">
        <div class="tr-head">
          <div class="tr-icon">${esc(tr.icon)}</div>
          <div>
            <div class="tr-name">${esc(tr.name)}</div>
            <span class="tr-rarity ${esc(tr.rarity)}">${esc(RARITY_LABELS[tr.rarity] || tr.rarity)}</span>
          </div>
        </div>
        <div class="tr-desc">${esc(tr.desc)}</div>
        <div class="tr-meta">
          ${owned
            ? (holder ? `佩帶者：${esc(holder.name)}` : '狀態：閒置中')
            : `掉落首領：${esc(dropNames || '戰役／試煉獎勵')}`}
        </div>
        ${owned
          ? (isEquippedHere
              ? `<button class="ink-btn red sm" data-unequip="${esc(selectedTreasureGenId)}">從 ${esc(curGen?.name || '')} 卸下</button>`
              : `<button class="ink-btn ${holder ? 'gold' : 'green'} sm" data-equip="${esc(tr.id)}">${holder ? `轉交給 ${esc(curGen?.name || '')}` : `佩帶給 ${esc(curGen?.name || '')}`}</button>`)
          : `<button class="ink-btn sm" disabled>尚未獲得</button>`
        }
      </div>`;
  }).join('');

  $('hall-treasure-grid').querySelectorAll('button[data-equip]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const res = SaveManager.equipTreasure(saveState, selectedTreasureGenId, btn.dataset.equip);
      if (res.ok) {
        audio.playUpgrade();
        persist();
        renderHallTreasures();
        if (!$('modal-roster').classList.contains('hidden')) renderRosterModal();
      }
    });
  });

  $('hall-treasure-grid').querySelectorAll('button[data-unequip]').forEach((btn) => {
    btn.addEventListener('click', () => {
      SaveManager.equipTreasure(saveState, btn.dataset.unequip, null);
      audio.playUiClick();
      persist();
      renderHallTreasures();
      if (!$('modal-roster').classList.contains('hidden')) renderRosterModal();
    });
  });
}

$('treasure-gen-select').addEventListener('change', (e) => {
  audio.playUiClick();
  selectedTreasureGenId = e.target.value;
  renderHallTreasures();
});

$('btn-unequip-treasure').addEventListener('click', () => {
  if (!selectedTreasureGenId) return;
  audio.playUiClick();
  SaveManager.equipTreasure(saveState, selectedTreasureGenId, null);
  persist();
  renderHallTreasures();
  if (!$('modal-roster').classList.contains('hidden')) renderRosterModal();
});

$('btn-close-hall').addEventListener('click', () => {
  audio.playUiClick();
  $('modal-hall').classList.add('hidden');
  syncRigPreviewLoop();
});

// ==================== 太學兵法 ====================
function formatNodeValue(node, lv) {
  const total = node.perLv * lv;
  if (node.modKey === 'startGoldBonus' || node.modKey === 'livesBonus') {
    return `${total >= 0 ? '+' : ''}${Math.round(total)}`;
  }
  return `${total >= 0 ? '+' : ''}${Math.round(total * 1000) / 10}%`;
}

function renderTaixueModal() {
  refreshMeritDisplays();
  const mods = computeMetaModifiers(saveState);
  const summaryItems = [
    `開局軍餉 +${Math.round(mods.startGoldBonus)}`,
    `利息 +${Math.round(mods.interestBonus * 1000) / 10}%`,
    `城防 +${Math.round(mods.livesBonus)}`,
    `猛將生命 ${Math.round(mods.vanguardHpMult * 100)}%`,
    `重整耗時 ${Math.round(mods.vanguardRespawnMult * 100)}%`,
    `神射暴擊 +${Math.round(mods.archerCritBonus * 100)}%`,
    `軍師傷害 ${Math.round(mods.strategistDmgMult * 100)}%`,
    `器械範圍 ${Math.round(mods.siegeAoeMult * 100)}%`,
    `錦囊冷卻 ${Math.round(mods.stratagemCdMult * 100)}%`,
    `全軍傷害 ${Math.round(mods.dmgMult * 100)}%`,
    `回怒效率 ${Math.round(mods.rageMult * 100)}%`,
    `戰功倍率 ${Math.round(mods.meritMult * 100)}%`,
  ];
  $('taixue-summary').innerHTML = summaryItems.map((s) => `<span class="tx-sum-chip">${esc(s)}</span>`).join('');

  $('taixue-grid').innerHTML = TAIXUE_NODES.map((node) => {
    const lv = Math.floor(Number(saveState.taixueLevels?.[node.id] || 0));
    const maxed = lv >= node.maxLv;
    const cost = node.baseCost + lv * node.costStep;
    const canBuy = !maxed && (saveState.merit || 0) >= cost;
    const pips = Array.from({ length: node.maxLv }, (_, i) => `<span class="tx-pip ${i < lv ? 'on' : ''}"></span>`).join('');
    const gainText = maxed
      ? `目前加成：${formatNodeValue(node, lv)}（已滿級）`
      : `目前 ${formatNodeValue(node, lv)} → 升至 Lv.${lv + 1}：${formatNodeValue(node, lv + 1)}`;
    return `
      <div class="tx-card ${maxed ? 'maxed' : ''}">
        <div class="tx-head">
          <div class="tx-icon">${esc(node.icon)}</div>
          <div>
            <div class="tx-title">${esc(node.name)} <small>Lv.${lv}/${node.maxLv}</small></div>
            <div class="tx-pips">${pips}</div>
          </div>
        </div>
        <div class="tx-desc">${esc(node.desc)}</div>
        <div class="tx-gain">${esc(gainText)}</div>
        ${maxed
          ? `<button class="ink-btn gold sm" disabled>已達大成</button>`
          : `<button class="ink-btn green sm" data-tx="${esc(node.id)}" ${canBuy ? '' : 'disabled'}>研習（${cost} 戰功）</button>`
        }
      </div>`;
  }).join('');

  $('taixue-grid').querySelectorAll('button[data-tx]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const res = SaveManager.upgradeTaixue(saveState, btn.dataset.tx);
      if (res.ok) {
        audio.playUpgrade();
        persist();
        renderTaixueModal();
      } else {
        audio.playUiClick();
        showToast('info', esc(res.reason || '無法升級'), 2000);
      }
    });
  });
}

$('btn-close-taixue').addEventListener('click', () => {
  audio.playUiClick();
  $('modal-taixue').classList.add('hidden');
});

// ==================== 三國圖鑑 ====================
function switchCodexTab(tab) {
  $('codex-tabs').querySelectorAll('.tab-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.tab === tab);
  });
  $('codex-panel-generals').classList.toggle('active', tab === 'generals');
  $('codex-panel-enemies').classList.toggle('active', tab === 'enemies');
  if (tab === 'generals') renderCodexGenerals();
  else renderCodexEnemies();
  syncRigPreviewLoop();
}

function renderCodexModal() {
  const activeTab = $('codex-tabs').querySelector('.tab-btn.active')?.dataset.tab || 'generals';
  switchCodexTab(activeTab);
}

$('codex-tabs').querySelectorAll('.tab-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    audio.playUiClick();
    switchCodexTab(btn.dataset.tab);
  });
});

$('codex-filter-faction').querySelectorAll('.chip').forEach((btn) => {
  btn.addEventListener('click', () => {
    audio.playUiClick();
    $('codex-filter-faction').querySelectorAll('.chip').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    codexFilterFaction = btn.dataset.val;
    renderCodexGenerals();
  });
});

$('codex-filter-role').querySelectorAll('.chip').forEach((btn) => {
  btn.addEventListener('click', () => {
    audio.playUiClick();
    $('codex-filter-role').querySelectorAll('.chip').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    codexFilterRole = btn.dataset.val;
    renderCodexGenerals();
  });
});

$('codex-filter-enemy').querySelectorAll('.chip').forEach((btn) => {
  btn.addEventListener('click', () => {
    audio.playUiClick();
    $('codex-filter-enemy').querySelectorAll('.chip').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    codexFilterEnemy = btn.dataset.val;
    renderCodexEnemies();
  });
});

function renderCodexGenShowcase() {
  const g = codexGenPreviewId ? GENERAL_MAP[codexGenPreviewId] : null;
  $('codex-gen-showcase').innerHTML = buildGeneralShowcaseHtml(g);
}

function updateCodexGenHighlight() {
  $('codex-generals-grid').querySelectorAll('.codex-mini-card').forEach((card) => {
    card.classList.toggle('previewing', card.dataset.gid === codexGenPreviewId);
  });
}

function renderCodexGenerals() {
  const list = GENERALS.filter((g) =>
    (codexFilterFaction === 'all' || g.faction === codexFilterFaction) &&
    (codexFilterRole === 'all' || g.role === codexFilterRole)
  );

  if (!list.some((g) => g.id === codexGenPreviewId)) {
    codexGenPreviewId = list[0]?.id || null;
  }

  $('codex-generals-grid').innerHTML = list.length === 0
    ? `<div class="sc-box" style="grid-column:1/-1;text-align:center;">目前篩選條件下無符合名將</div>`
    : list.map((g) => {
        const f = FACTIONS[g.faction];
        const r = ROLES[g.role];
        return `
          <div class="codex-mini-card ${g.id === codexGenPreviewId ? 'previewing' : ''}" data-gid="${esc(g.id)}">
            <span class="fac-badge" style="background:${f.color}">${esc(f.short)}</span>
            <img src="${esc(g.img)}" alt="${esc(g.name)}" loading="lazy" />
            <div class="gen-name">${esc(g.name)}</div>
            <div class="gen-role">${esc(r.name)}｜晉升💰${getPromotionCost(g)}</div>
            <div class="gen-ult">${esc(g.ultName)}</div>
          </div>`;
      }).join('');

  renderCodexGenShowcase();
}

$('codex-generals-grid').addEventListener('mouseover', (e) => {
  const card = e.target.closest('.codex-mini-card');
  if (!card || card.dataset.gid === codexGenPreviewId) return;
  codexGenPreviewId = card.dataset.gid;
  updateCodexGenHighlight();
  renderCodexGenShowcase();
});

$('codex-generals-grid').addEventListener('click', (e) => {
  const card = e.target.closest('.codex-mini-card');
  if (!card || card.dataset.gid === codexGenPreviewId) return;
  audio.playUiClick();
  codexGenPreviewId = card.dataset.gid;
  updateCodexGenHighlight();
  renderCodexGenShowcase();
});

function renderCodexEnemyShowcase() {
  const enemy = codexEnemyPreviewId ? ENEMIES[codexEnemyPreviewId] : null;
  const pane = $('codex-enemy-showcase');
  pane.classList.toggle('boss-mode', Boolean(enemy?.boss));
  pane.innerHTML = buildEnemyShowcaseHtml(enemy);
}

function updateCodexEnemyHighlight() {
  $('codex-enemies-grid').querySelectorAll('.codex-mini-card').forEach((card) => {
    card.classList.toggle('previewing', card.dataset.eid === codexEnemyPreviewId);
  });
}

function renderCodexEnemies() {
  const all = Object.values(ENEMIES);
  const list = all.filter((e) => {
    if (codexFilterEnemy === 'boss') return Boolean(e.boss);
    if (codexFilterEnemy === 'elite') return Boolean(e.elite && !e.boss);
    if (codexFilterEnemy === 'regular') return !e.boss && !e.elite;
    return true;
  });

  if (!list.some((e) => e.id === codexEnemyPreviewId)) {
    codexEnemyPreviewId = list[0]?.id || null;
  }

  $('codex-enemies-grid').innerHTML = list.length === 0
    ? `<div class="sc-box" style="grid-column:1/-1;text-align:center;">目前篩選條件下無符合敵軍</div>`
    : list.map((e) => {
        const kind = e.boss ? '首領' : e.elite ? '精英' : '一般';
        const kindColor = e.boss ? '#991b1b' : e.elite ? '#7e22ce' : '#57534e';
        return `
          <div class="codex-mini-card ${e.boss ? 'boss' : ''} ${e.id === codexEnemyPreviewId ? 'previewing' : ''}" data-eid="${esc(e.id)}">
            <span class="fac-badge" style="background:${kindColor}">${kind}</span>
            <img src="${esc(e.img)}" alt="${esc(e.name)}" loading="lazy" />
            <div class="gen-name">${esc(e.name)}</div>
            <div class="gen-role">HP ${e.hp}｜速 ${e.speed}</div>
            ${e.weaknessTag ? `<div class="gen-ult">${esc(e.weaknessTag)}</div>` : ''}
          </div>`;
      }).join('');

  renderCodexEnemyShowcase();
}

$('codex-enemies-grid').addEventListener('mouseover', (e) => {
  const card = e.target.closest('.codex-mini-card');
  if (!card || card.dataset.eid === codexEnemyPreviewId) return;
  codexEnemyPreviewId = card.dataset.eid;
  updateCodexEnemyHighlight();
  renderCodexEnemyShowcase();
});

$('codex-enemies-grid').addEventListener('click', (e) => {
  const card = e.target.closest('.codex-mini-card');
  if (!card || card.dataset.eid === codexEnemyPreviewId) return;
  audio.playUiClick();
  codexEnemyPreviewId = card.dataset.eid;
  updateCodexEnemyHighlight();
  renderCodexEnemyShowcase();
});

$('btn-close-codex').addEventListener('click', () => {
  audio.playUiClick();
  $('modal-codex').classList.add('hidden');
  syncRigPreviewLoop();
});

// ==================== 武將陣容編隊 ====================
function toggleSquadGeneral(id) {
  const g = GENERAL_MAP[id];
  if (!g) return;
  const unlocked = isGeneralUnlocked(id);
  const idx = saveState.squad.indexOf(id);
  if (idx >= 0) {
    if (saveState.squad.length <= 1) {
      audio.playUiClick();
      showToast('info', '陣容至少需保留 1 位出戰武將！', 2000);
      return;
    }
    audio.playUiClick();
    saveState.squad.splice(idx, 1);
    rosterPreviewId = id;
    persist();
    renderRosterModal();
    return;
  }
  if (!unlocked) {
    audio.playUiClick();
    rosterPreviewId = id;
    updateRosterPreviewHighlight();
    renderRosterShowcase();
    showToast('info', `【${esc(g.name)}】尚未解鎖，可前往「聚賢閣」招募或開啟沙盒模式！`, 2600);
    return;
  }
  if (saveState.squad.length >= 12) {
    audio.playUiClick();
    showToast('info', '編隊上限 12 位武將，請先卸下一位再新增。', 2200);
    return;
  }
  audio.playUiClick();
  saveState.squad.push(id);
  rosterPreviewId = id;
  persist();
  renderRosterModal();
}

function renderRosterShowcase() {
  const g = rosterPreviewId ? GENERAL_MAP[rosterPreviewId] : null;
  if (!g) {
    $('roster-showcase').innerHTML = buildGeneralShowcaseHtml(null);
    return;
  }
  const unlocked = isGeneralUnlocked(g.id);
  const sel = saveState.squad.includes(g.id);
  const isHero = saveState.heroId === g.id;
  const tr = getTreasureForGeneral(g.id);

  const statusTag = `${isHero ? `<span class="sc-tag" style="background:#b45309">👑 親征主將</span>` : ''}${sel
    ? `<span class="sc-tag" style="background:var(--vermilion)">✓ 已編入出戰</span>`
    : unlocked
      ? `<span class="sc-tag" style="background:#166534">可出戰</span>`
      : `<span class="sc-tag" style="background:#52525b">未招募</span>`}`;

  const extraInfoHtml = !unlocked
    ? `<strong>解鎖方式：</strong>${esc(getUnlockHint(g))}`
    : (tr ? `<strong>佩帶寶物：</strong>${esc(tr.icon)} ${esc(tr.name)}（${esc(tr.desc)}）` : `<strong>佩帶寶物：</strong>尚未裝備寶物`);

  const actionsHtml = unlocked
    ? `
      <button class="ink-btn ${isHero ? 'hero-active-btn' : 'gold'}" data-roster-set-hero="${esc(g.id)}" ${isHero ? 'disabled' : ''}>
        ${isHero ? '✓ 當前親征主將' : '👑 設為親征主將'}
      </button>
      <button class="ink-btn ${sel ? 'red' : 'green'}" data-roster-toggle="${esc(g.id)}" ${sel && saveState.squad.length <= 1 ? 'disabled' : ''}>
        ${sel ? '移出陣容' : '加入出戰陣容'}
      </button>
      <button class="ink-btn gold" data-roster-tr="${esc(g.id)}">
        ${tr ? `${esc(tr.icon)} 更換寶物` : '＋ 裝備寶物'}
      </button>`
    : `<button class="ink-btn gold" data-roster-hall="${esc(g.id)}">前往聚賢閣招募</button>`;

  $('roster-showcase').innerHTML = buildGeneralShowcaseHtml(g, {
    statusTag,
    extraInfoHtml,
    actionsHtml,
    showTreasure: true,
  });
}

function updateRosterPreviewHighlight() {
  $('roster-grid').querySelectorAll('.gen-card').forEach((card) => {
    card.classList.toggle('previewing', card.dataset.gid === rosterPreviewId);
  });
}

function renderRosterModal() {
  $('squad-count').textContent = `${saveState.squad.length} / 12`;
  const squadGens = saveState.squad.map((id) => GENERAL_MAP[id]).filter(Boolean);
  const bonds = computeActiveBonds(squadGens);

  const badgeHtml = bonds.badges
    .map((b) => `<span class="bond-chip" style="color:${esc(b.color)}" title="${esc(b.desc)}">${esc(b.name)}</span>`)
    .join('');

  const comboHtml = (COMBO_SKILLS || []).map((c) => {
    const cnt = c.members.filter((id) => saveState.squad.includes(id)).length;
    if (cnt === 0) return '';
    const active = cnt >= c.min;
    const names = c.members.map((id) => GENERAL_MAP[id]?.name || id).join('＋');
    return `<span class="bond-chip combo ${active ? '' : 'muted'}" title="連攜【${esc(c.name)}】(${names})：${esc(c.desc)}">⚡ ${esc(c.name)} ${active ? '已啟動' : `${cnt}/${c.min}`}</span>`;
  }).join('');

  $('roster-bonds').innerHTML = (badgeHtml || comboHtml)
    ? badgeHtml + comboHtml
    : '<span style="font-size:15px;color:#6c4f2b;font-weight:700;">目前未觸發羈絆（同陣營或同兵種 2 人以上即可啟動；特定名將可啟動連攜技）</span>';

  const list = GENERALS.filter((g) =>
    (rosterFilterFaction === 'all' || g.faction === rosterFilterFaction) &&
    (rosterFilterRole === 'all' || g.role === rosterFilterRole)
  );

  if (!list.some((g) => g.id === rosterPreviewId)) {
    rosterPreviewId = list[0]?.id || null;
  }

  $('roster-grid').innerHTML = list.length === 0
    ? `<div class="sc-box" style="grid-column:1/-1;text-align:center;">目前篩選條件下無符合名將</div>`
    : list.map((g) => {
        const f = FACTIONS[g.faction];
        const r = ROLES[g.role];
        const unlocked = isGeneralUnlocked(g.id);
        const sel = saveState.squad.includes(g.id);
        const isHero = saveState.heroId === g.id;
        const tr = getTreasureForGeneral(g.id);
        return `
          <div class="gen-card ${sel ? 'selected' : ''} ${isHero ? 'is-hero' : ''} ${unlocked ? '' : 'locked'} ${g.id === rosterPreviewId ? 'previewing' : ''}" data-gid="${esc(g.id)}" data-unlocked="${unlocked ? '1' : '0'}">
            <span class="fac-badge" style="background:${f.color}">${esc(f.short)}</span>
            ${isHero ? '<span class="hero-crown-mark" title="當前親征主將">👑親征主將</span>' : ''}
            ${sel ? '<span class="sel-mark">✓</span>' : (!unlocked ? '<span class="lock-mark">未招募</span>' : '')}
            <img src="${esc(g.img)}" alt="${esc(g.name)}" loading="lazy" />
            <div class="gen-name">${esc(g.name)}</div>
            <div class="gen-role">${esc(r.name)}｜晉升💰${getPromotionCost(g)}</div>
            <div class="gen-ult">${esc(g.ultName)}</div>
            ${unlocked
              ? `<div class="gen-tr-row">
                   <button class="gen-tr-btn ${tr ? 'equipped' : ''}" data-open-tr="${esc(g.id)}" title="${tr ? esc(tr.desc) : '前往聚賢閣裝備寶物'}">
                     ${tr ? `${esc(tr.icon)} ${esc(tr.name)}` : '＋寶物'}
                   </button>
                 </div>`
              : `<div class="gen-lock-hint">請至聚賢閣招募或通關</div>`
            }
          </div>`;
      }).join('');

  renderRosterShowcase();
}

$('roster-grid').addEventListener('mouseover', (e) => {
  const card = e.target.closest('.gen-card');
  if (!card || card.dataset.gid === rosterPreviewId) return;
  rosterPreviewId = card.dataset.gid;
  updateRosterPreviewHighlight();
  renderRosterShowcase();
});

$('roster-grid').addEventListener('click', (e) => {
  const trBtn = e.target.closest('button[data-open-tr]');
  if (trBtn) {
    e.stopPropagation();
    audio.playUiClick();
    openHallModal('treasures', trBtn.dataset.openTr);
    return;
  }
  const card = e.target.closest('.gen-card');
  if (card) {
    toggleSquadGeneral(card.dataset.gid);
  }
});

$('roster-showcase').addEventListener('click', (e) => {
  const heroBtn = e.target.closest('button[data-roster-set-hero]');
  if (heroBtn && !heroBtn.disabled) {
    const gid = heroBtn.dataset.rosterSetHero;
    const res = SaveManager.setHero(saveState, gid);
    if (res.ok) {
      audio.playUpgrade();
      persist();
      renderRosterModal();
      showToast('info', `👑 已欽點【${esc(GENERAL_MAP[gid]?.name || gid)}】為親征主將！`, 2400);
    } else {
      audio.playUiClick();
      showToast('info', esc(res.reason || '無法設定主將'), 2200);
    }
    return;
  }
  const toggleBtn = e.target.closest('button[data-roster-toggle]');
  if (toggleBtn && !toggleBtn.disabled) {
    toggleSquadGeneral(toggleBtn.dataset.rosterToggle);
    return;
  }
  const trBtn = e.target.closest('button[data-roster-tr]');
  if (trBtn) {
    audio.playUiClick();
    openHallModal('treasures', trBtn.dataset.rosterTr);
    return;
  }
  const hallBtn = e.target.closest('button[data-roster-hall]');
  if (hallBtn) {
    audio.playUiClick();
    openHallModal('recruit', hallBtn.dataset.rosterHall);
  }
});

$('filter-faction').querySelectorAll('.chip').forEach((btn) => {
  btn.addEventListener('click', () => {
    audio.playUiClick();
    $('filter-faction').querySelectorAll('.chip').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    rosterFilterFaction = btn.dataset.val;
    renderRosterModal();
  });
});

$('filter-role').querySelectorAll('.chip').forEach((btn) => {
  btn.addEventListener('click', () => {
    audio.playUiClick();
    $('filter-role').querySelectorAll('.chip').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    rosterFilterRole = btn.dataset.val;
    renderRosterModal();
  });
});

$('btn-reset-squad').addEventListener('click', () => {
  audio.playUiClick();
  saveState.squad = [...DEFAULT_SQUAD];
  persist();
  renderRosterModal();
});

$('btn-roster-to-hall').addEventListener('click', () => {
  audio.playUiClick();
  openHallModal('recruit');
});

$('btn-close-roster').addEventListener('click', () => {
  audio.playUiClick();
  $('modal-roster').classList.add('hidden');
  syncRigPreviewLoop();
});

// ==================== 關卡選擇、五段難度與史實試煉 ====================
function renderMapsModal() {
  const diff = getCurrentDiff();
  $('diff-bar').innerHTML = DIFFICULTIES.map((d) => {
    const active = d.id === diff.id;
    const isEndless = Boolean(d.isEndless);
    const waveLabel = isEndless ? '無限波數' : `${d.waves} 波`;
    return `
      <button class="diff-btn ${active ? 'active' : ''} ${isEndless ? 'endless' : ''}" data-diff="${esc(d.id)}">
        <div class="diff-name" style="color:${active ? (d.color || '#fde047') : ''}">${esc(d.name)}</div>
        <div class="diff-waves">${esc(waveLabel)}｜${esc(d.desc)}</div>
      </button>`;
  }).join('');

  $('diff-bar').querySelectorAll('.diff-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      audio.playUiClick();
      saveState.diffId = btn.dataset.diff;
      persist();
      renderMapsModal();
    });
  });

  // 史實試煉詞綴列
  const activeTrial = activeTrialId ? TRIALS.find((t) => t.id === activeTrialId) : null;
  $('trial-bar').innerHTML = `
    <span class="trial-bar-label">⚔ 史實試煉：</span>
    <button class="trial-chip ${!activeTrial ? 'active' : ''}" data-trial="">無試煉（自由編隊）</button>
    ${TRIALS.map((t) => `
      <button class="trial-chip ${activeTrial?.id === t.id ? 'active' : ''}" data-trial="${esc(t.id)}" title="${esc(t.desc)}">
        ${esc(t.name)} (+${t.meritBonus}功)
      </button>`).join('')}
    ${activeTrial ? `<div class="trial-desc-note">【${esc(MAP_NAME_MAP[activeTrial.mapId] || '')}・${esc(activeTrial.name)}】${esc(activeTrial.desc)}（通關加贈寶物：${esc(TREASURE_MAP[activeTrial.rewardTreasureId]?.name || activeTrial.rewardTreasureId)}）</div>` : ''}
  `;

  $('trial-bar').querySelectorAll('.trial-chip').forEach((btn) => {
    btn.addEventListener('click', () => {
      audio.playUiClick();
      activeTrialId = btn.dataset.trial || null;
      renderMapsModal();
    });
  });

  $('maps-grid').innerHTML = MAPS.map((m) => {
    const recKey = `${m.id}_${diff.id}`;
    const stars = saveState.records?.[recKey] || 0;
    const endlessBest = saveState.endlessBest?.[m.id] || 0;
    const mapTrial = getMapTrial(m.id);
    const trialOnThisMap = activeTrial && activeTrial.mapId === m.id;
    const thumbStyle = m.bgImage ? `style="background-image:url('${m.bgImage}')"` : '';
    const bossNames = Array.isArray(m.bosses) ? m.bosses.join('、') : '';
    const ctaText = !m.unlocked
      ? '尚未開放'
      : diff.isEndless
        ? `無盡出征${trialOnThisMap ? '（試煉）' : ''}`
        : `出征（${diff.name}・${diff.waves}波）${trialOnThisMap ? '・試煉' : ''}`;

    return `
      <div class="map-card ${m.unlocked ? '' : 'locked'} ${trialOnThisMap ? 'trial-target' : ''}">
        <div class="map-thumb" ${thumbStyle}>
          ${m.bgImage ? '' : '敬請期待'}
          ${m.gimmick?.name ? `<span class="map-gimmick-badge">⚙ ${esc(m.gimmick.name)}</span>` : ''}
          ${stars > 0 && !diff.isEndless ? `<span class="map-stars">${'★'.repeat(stars)}</span>` : ''}
          ${endlessBest > 0 ? `<span class="map-endless">無盡最佳：第 ${endlessBest} 波</span>` : ''}
        </div>
        <div class="map-body">
          <div class="map-title">
            <span>${esc(m.name)}</span>
            ${mapTrial ? `<button class="trial-chip ${trialOnThisMap ? 'active' : ''}" data-toggle-trial="${esc(mapTrial.id)}" title="${esc(mapTrial.desc)}">${trialOnThisMap ? '✓ 試煉中' : '試煉詞綴'}</button>` : ''}
          </div>
          <div class="map-sub">${esc(m.subtitle)}｜首領：${esc(bossNames)}</div>
          <div class="map-desc">${esc(m.desc)}</div>
          ${m.gimmick?.desc ? `<div class="map-gimmick-desc">${esc(m.gimmick.desc)}</div>` : ''}
          <div class="map-actions">
            <button class="ink-btn ${m.unlocked ? 'gold' : ''}" data-map="${esc(m.id)}" ${m.unlocked ? '' : 'disabled'}>
              ${esc(ctaText)}
            </button>
          </div>
        </div>
      </div>`;
  }).join('');

  $('maps-grid').querySelectorAll('button[data-toggle-trial]').forEach((btn) => {
    btn.addEventListener('click', () => {
      audio.playUiClick();
      const tid = btn.dataset.toggleTrial;
      activeTrialId = activeTrialId === tid ? null : tid;
      renderMapsModal();
    });
  });

  $('maps-grid').querySelectorAll('button[data-map]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const m = MAPS.find((x) => x.id === btn.dataset.map);
      if (!m || !m.unlocked) return;
      const trial = getActiveTrial(m.id);
      if (trial?.allowedFactions?.length) {
        const validInSquad = saveState.squad.filter((gid) => {
          const g = GENERAL_MAP[gid];
          return g && trial.allowedFactions.includes(g.faction);
        });
        const allowNames = trial.allowedFactions.map((fid) => FACTIONS[fid]?.name || fid).join('／');
        if (validInSquad.length === 0) {
          audio.playUiClick();
          showToast('info', `⚠ 試煉【${esc(trial.name)}】僅限 ${esc(allowNames)} 武將出戰，請先至「武將陣容」編入該陣營名將！`, 3800);
          return;
        }
        if (validInSquad.length < saveState.squad.length) {
          showToast('info', `⚔ 試煉生效：本關僅可招募 ${esc(allowNames)} 陣營武將（${validInSquad.length}/${saveState.squad.length} 位可用）`, 3600);
        }
      }
      audio.playUiClick();
      $('modal-maps').classList.add('hidden');
      startBattle(m, getCurrentDiff(), trial?.id || null);
    });
  });
}

$('btn-close-maps').addEventListener('click', () => {
  audio.playUiClick();
  $('modal-maps').classList.add('hidden');
});

// ==================== 戰鬥流程與 HUD ====================
function startBattle(map, diff, trialId = null) {
  currentMap = map;
  activeTrialId = trialId;
  lastWavePreviewKey = '';
  lastBossWaveAlerted = -1;
  lastDockSignature = '';
  isWavePreviewCollapsed = false;
  $('wave-preview').classList.remove('collapsed');
  $('wp-arrow').textContent = '▾';
  closePopovers();
  $('modal-decree').classList.add('hidden');
  $('modal-result').classList.add('hidden');

  const trial = getActiveTrial(map.id);
  const waveText = diff.isEndless ? '無盡' : `${diff.waves}波`;
  $('hud-map-label').textContent = `${map.name}・${diff.name}（${waveText}）${trial ? `・試煉` : ''}`;
  showScreen('battle');
  syncRigPreviewLoop();

  engine.saveState = saveState;
  engine.startLevel(map, diff, { saveState, trialId: trial?.id || null, trial: trial || null });
  updateAudioButtons();
}

function handleComboTriggered(combo) {
  if (!combo) return;
  showToast('combo', `⚡ 連攜爆發【${esc(combo.name)}】— ${esc(combo.desc || '')}`, 3200);
}

function handleBossAlert(boss) {
  const title = typeof boss === 'string' ? boss : (boss?.title || boss?.name || '強敵首領');
  const hasWave = Boolean(boss && typeof boss === 'object' && boss.wave != null);
  const msg = hasWave ? `🚨 首領來襲！【${esc(title)}】` : `⚠ ${esc(title)}`;
  showToast('boss', msg, 4000);
}

function renderGimmickPill(gimmickState, map) {
  const el = $('hud-gimmick');
  const gId = gimmickState?.id || map?.gimmick?.id;
  if (!gId) {
    el.classList.add('hidden');
    return;
  }
  el.classList.remove('hidden', 'wind-active', 'altar-ready');

  if (gId === 'iron_chains_wind') {
    const active = Boolean(gimmickState?.windActive);
    const rem = Math.max(0, Math.ceil(gimmickState?.timer ?? gimmickState?.windTimer ?? 0));
    const total = active ? (gimmickState?.windDur || 7) : (gimmickState?.cycleCd || 22);
    const pct = Math.max(0, Math.min(100, Math.round((rem / total) * 100)));
    if (active) el.classList.add('wind-active');
    el.innerHTML = `
      <span>${active ? '🌬 東風大起（火傷+45%）' : '🔥 東風醞釀中'}</span>
      <span class="gimmick-bar"><span class="gimmick-bar-fill fire" style="width:${active ? pct : 100 - pct}%"></span></span>
      <span>${rem}s</span>`;
  } else if (gId === 'seven_star_altar') {
    const rawCharge = gimmickState?.charge ?? gimmickState?.altarCharge ?? 0;
    const pct = rawCharge <= 1 && rawCharge > 0 ? Math.round(rawCharge * 100) : Math.round(rawCharge);
    const clamped = Math.max(0, Math.min(100, pct));
    if (clamped >= 90) el.classList.add('altar-ready');
    const blocked = Boolean(gimmickState?.contested || gimmickState?.blocked);
    el.innerHTML = `
      <span>✨ 七星燈充能 ${blocked ? '(受阻)' : `${clamped}%`}</span>
      <span class="gimmick-bar"><span class="gimmick-bar-fill" style="width:${clamped}%"></span></span>`;
  } else if (gId === 'dangyang_bridge') {
    const cnt = gimmickState?.buffedCount || 0;
    el.innerHTML = `<span>🌉 ${esc(gimmickState?.status || (cnt > 0 ? `橋頭駐守 ${cnt} 名（阻擋+2・減傷30%・回怒+45%）` : '當陽橋隘：橋頭猛將阻擋+2・減傷30%・回怒+45%'))}</span>`;
  } else if (gId === 'high_wall') {
    el.innerHTML = `<span>🏯 ${esc(gimmickState?.status || '雄關高台：城牆塔位射程+22%・暴擊+10%')}</span>`;
  } else {
    el.innerHTML = `<span>⚙ ${esc(gimmickState?.status || map?.gimmick?.name || gId)}</span>`;
  }
}

function renderWavePreviewPanel(h) {
  const wp = h.nextWavePreview;
  const panel = $('wave-preview');
  if (!wp || (!h.waitingForFirstWave && !h.canCallEarly && h.wave >= h.totalWaves && !h.isEndless)) {
    panel.classList.add('hidden');
    return;
  }
  panel.classList.remove('hidden');
  panel.classList.toggle('is-boss', Boolean(wp.isBoss));

  const key = `${wp.wave}_${wp.title}_${h.waitingForFirstWave}_${h.canCallEarly}_${Boolean(wp.isBoss)}`;
  if (key !== lastWavePreviewKey) {
    lastWavePreviewKey = key;
    $('wp-tag').textContent = wp.isBoss ? '⚠ 首領波預告' : (h.waitingForFirstWave ? '開戰準備' : '下一波預告');
    $('wp-title').textContent = wp.title || `第 ${wp.wave || h.wave + 1} 波`;
    $('wp-hint').textContent = wp.hint || '調整陣容與屯田後即可迎戰敵軍';

    const items = Array.isArray(wp.preview) ? wp.preview : (Array.isArray(wp.enemies) ? wp.enemies : []);
    $('wp-list').innerHTML = items.map((item) => {
      const e = ENEMIES[item.type] || ENEMIES.infantry;
      const flyingBadge = e?.flying ? `<span class="wp-flying">🪁 空中</span>` : '';
      const weakBadge = e?.weaknessTag ? `<span class="wp-weak">${esc(e.weaknessTag)}</span>` : '';
      return `
        <div class="wp-enemy-row ${e?.boss ? 'boss' : ''}">
          <img src="${esc(e?.img || '')}" alt="${esc(e?.name || item.type)}" />
          <div class="wp-e-info">
            <div class="wp-e-top">
              <span>${esc(e?.name || item.type)}</span>
              <span class="wp-e-cnt">×${item.count}</span>
            </div>
            ${(flyingBadge || weakBadge) ? `<div class="wp-tags">${flyingBadge}${weakBadge}</div>` : ''}
          </div>
        </div>`;
    }).join('');
  }

  const cta = $('wp-cta');
  if (h.waitingForFirstWave) {
    cta.classList.remove('hidden');
    cta.textContent = '⚔ 開戰！迎擊第 1 波';
  } else if (h.canCallEarly) {
    cta.classList.remove('hidden');
    cta.textContent = `⏩ 提前迎戰 (${Math.ceil(h.waveCooldown)}s)`;
  } else {
    cta.classList.add('hidden');
  }
}

function renderHeroDock(h) {
  const autoBtn = $('btn-auto-ult');
  autoBtn.classList.toggle('active', Boolean(h.autoUlt));

  const container = $('hero-dock-slots');
  const towers = Array.isArray(h.deployedTowers) ? h.deployedTowers : [];
  if (towers.length === 0) {
    if (lastDockSignature !== 'empty') {
      lastDockSignature = 'empty';
      container.innerHTML = '<span class="dock-empty">Lv.3 晉升名將後可速控無雙</span>';
    }
    return;
  }

  // Structural signature strictly tracks ONLY slotId:id list so HP/rage/respawn/level/autoSkill ticks NEVER rebuild DOM nodes!
  const sig = towers.map((t) => `${t.slotId}:${t.id}`).join('|');
  if (sig !== lastDockSignature) {
    lastDockSignature = sig;
    container.innerHTML = towers.map((t, idx) => {
      const isVanguard = t.role === 'vanguard';
      const keyNum = idx < 9 ? String(idx + 1) : '';
      return `
        <button class="dock-hero" data-slot="${esc(t.slotId)}" title="">
          <span class="dock-key${keyNum ? '' : ' hidden'}">${keyNum}</span>
          <span class="dock-lv">L${t.level}</span>
          <img src="${esc(t.img)}" alt="${esc(t.name)}" />
          <span class="dock-status-badge hidden"></span>
          <span class="dock-name">${esc(t.name)}</span>
          <span class="dock-bars">
            ${isVanguard ? `<span class="dock-bar"><span class="dock-bar-fill hp" style="width:100%"></span></span>` : ''}
            <span class="dock-bar"><span class="dock-bar-fill rage" style="width:0%"></span></span>
          </span>
        </button>`;
    }).join('');
  }

  const buttons = container.querySelectorAll('.dock-hero');
  towers.forEach((t, idx) => {
    const btn = buttons[idx];
    if (!btn) return;
    const keyNum = idx < 9 ? String(idx + 1) : '';
    const maxRage = t.maxRage || 100;
    const ragePct = Math.max(0, Math.min(100, Math.round(((t.rage || 0) / maxRage) * 100)));
    const ready = (t.rage || 0) >= maxRage && !(t.respawnTimer > 0) && !(t.sealedClicks > 0);
    const isVanguard = t.role === 'vanguard';
    const hpPct = isVanguard && t.maxHp > 0 ? Math.max(0, Math.min(100, Math.round(((t.hp || 0) / t.maxHp) * 100))) : 0;
    const isDown = (t.respawnTimer || 0) > 0;
    const isSealed = (t.sealedClicks || 0) > 0;
    const autoSkillHint = t.autoSkillName
      ? `｜${t.autoSkillName} ${(t.autoSkillCd || 0) > 0.2 ? `${Math.ceil(t.autoSkillCd)}s` : '就緒'}`
      : '';

    btn.classList.toggle('ready', ready);
    btn.classList.toggle('down', isDown);
    btn.classList.toggle('sealed', isSealed);

    const title = isSealed
      ? `${t.name}（被封印！請點擊場上解封）`
      : isDown
        ? `${t.name}（重整中 ${Math.ceil(t.respawnTimer)}s）`
        : ready
          ? `${t.name} 無雙就緒！點擊或按 [${keyNum || '-'}] 施放${autoSkillHint}`
          : `${t.name} Lv.${t.level}（怒氣 ${ragePct}%${autoSkillHint}）`;
    if (btn.title !== title) btn.title = title;

    const lvEl = btn.querySelector('.dock-lv');
    const lvTxt = `L${t.level}`;
    if (lvEl && lvEl.textContent !== lvTxt) lvEl.textContent = lvTxt;

    const keyEl = btn.querySelector('.dock-key');
    if (keyEl) {
      if (keyEl.textContent !== keyNum) keyEl.textContent = keyNum;
      keyEl.classList.toggle('hidden', !keyNum);
    }

    const badgeEl = btn.querySelector('.dock-status-badge');
    if (badgeEl) {
      if (isSealed) {
        badgeEl.className = 'dock-status-badge sealed';
        const txt = `封${t.sealedClicks}`;
        if (badgeEl.textContent !== txt) badgeEl.textContent = txt;
      } else if (isDown) {
        badgeEl.className = 'dock-status-badge down';
        const txt = `${Math.ceil(t.respawnTimer)}s`;
        if (badgeEl.textContent !== txt) badgeEl.textContent = txt;
      } else if (ready) {
        badgeEl.className = 'dock-status-badge';
        if (badgeEl.textContent !== '無雙就緒') badgeEl.textContent = '無雙就緒';
      } else {
        badgeEl.className = 'dock-status-badge hidden';
      }
    }

    if (isVanguard) {
      const hpFill = btn.querySelector('.dock-bar-fill.hp');
      if (hpFill) {
        const w = `${isDown ? 0 : hpPct}%`;
        if (hpFill.style.width !== w) hpFill.style.width = w;
      }
    }
    const rageFill = btn.querySelector('.dock-bar-fill.rage');
    if (rageFill) {
      const w = `${ragePct}%`;
      if (rageFill.style.width !== w) rageFill.style.width = w;
    }
  });
}

$('hero-dock-slots').addEventListener('click', (e) => {
  const btn = e.target.closest('.dock-hero');
  if (!btn) return;
  audio.unlock();
  const slotId = btn.dataset.slot;
  if (!engine.triggerUltimate(slotId)) {
    const slot = currentMap.slots?.find((s) => s.id === slotId);
    const t = engine.getTowerAtSlot(slotId);
    if (slot && t) openTowerPopover(t, slot);
  }
});

// ==================== 左下親征主將指揮卡（原地更新，絕不重建 DOM） ====================
function renderHeroCommandCard(h) {
  const card = $('hero-command-card');
  const hero = h?.hero;
  if (!hero) {
    card.classList.add('hidden');
    return;
  }
  card.classList.remove('hidden');

  const respawn = Math.max(0, hero.respawnTimer || 0);
  const isDown = respawn > 0;
  card.classList.toggle('is-down', isDown);

  const imgEl = $('hero-cmd-img');
  if (hero.img && imgEl.dataset.src !== hero.img) {
    imgEl.src = hero.img;
    imgEl.dataset.src = hero.img;
  }
  if (hero.name && imgEl.alt !== hero.name) imgEl.alt = hero.name;

  const nameEl = $('hero-cmd-name');
  const nameTxt = `👑 ${hero.name || '主將'} Lv.${hero.level || 1}`;
  if (nameEl.textContent !== nameTxt) nameEl.textContent = nameTxt;

  const maxHp = Math.max(1, Math.round(hero.maxHp || 1));
  const curHp = isDown ? 0 : Math.max(0, Math.round(hero.hp ?? maxHp));
  const hpPct = Math.max(0, Math.min(100, Math.round((curHp / maxHp) * 100)));
  const hpFill = $('hero-cmd-hp-fill');
  const hpW = `${hpPct}%`;
  if (hpFill.style.width !== hpW) hpFill.style.width = hpW;

  const hpTextEl = $('hero-cmd-hp-text');
  const hpTxt = isDown ? '重整中' : `${curHp}/${maxHp}`;
  if (hpTextEl.textContent !== hpTxt) hpTextEl.textContent = hpTxt;

  const nextXp = Math.max(0, hero.nextXp || 0);
  const xpPct = nextXp > 0 ? Math.max(0, Math.min(100, Math.round(((hero.xp || 0) / nextXp) * 100))) : 100;
  const xpFill = $('hero-cmd-xp-fill');
  const xpW = `${xpPct}%`;
  if (xpFill.style.width !== xpW) xpFill.style.width = xpW;

  const respEl = $('hero-cmd-respawn');
  if (isDown) {
    const rTxt = `重整 ${Math.ceil(respawn)}s`;
    if (respEl.textContent !== rTxt) respEl.textContent = rTxt;
    respEl.classList.remove('hidden');
  } else {
    respEl.classList.add('hidden');
  }

  const moveBtn = $('btn-hero-move');
  moveBtn.classList.toggle('aiming', Boolean(h.aimingHeroMove));
  moveBtn.classList.toggle('moving', Boolean(hero.moving && !h.aimingHeroMove));
  if (moveBtn.disabled !== isDown) moveBtn.disabled = isDown;

  const skillCd = Math.max(0, hero.skillCd || 0);
  const skillBtn = $('btn-hero-skill');
  const skillDisabled = isDown || skillCd > 0.05;
  if (skillBtn.disabled !== skillDisabled) skillBtn.disabled = skillDisabled;
  const skillCdEl = $('hero-skill-cd');
  const skillCdTxt = isDown ? '--' : (skillCd > 0.05 ? `${Math.ceil(skillCd)}s` : '就緒');
  if (skillCdEl.textContent !== skillCdTxt) skillCdEl.textContent = skillCdTxt;

  const ultCd = Math.max(0, hero.ultCd || 0);
  const ultBtn = $('btn-hero-ult');
  const ultDisabled = isDown || ultCd > 0.05;
  if (ultBtn.disabled !== ultDisabled) ultBtn.disabled = ultDisabled;
  const ultTitle = `施放主將無雙【${hero.ultName || '無雙大招'}】[V]`;
  if (ultBtn.title !== ultTitle) ultBtn.title = ultTitle;
  const ultCdEl = $('hero-ult-cd');
  const ultCdTxt = isDown ? '--' : (ultCd > 0.05 ? `${Math.ceil(ultCd)}s` : '就緒');
  if (ultCdEl.textContent !== ultCdTxt) ultCdEl.textContent = ultCdTxt;
}

$('btn-hero-move').addEventListener('click', () => {
  audio.unlock();
  audio.playUiClick();
  if (lastHud?.aimingHeroMove) {
    engine.cancelHeroMoveMode?.();
  } else {
    engine.startHeroMoveMode?.();
  }
});

$('btn-hero-skill').addEventListener('click', () => {
  audio.unlock();
  engine.triggerHeroSkill?.();
});

$('btn-hero-ult').addEventListener('click', () => {
  audio.unlock();
  engine.triggerHeroUltimate?.();
});

function renderHud(h) {
  lastHud = h;
  $('hud-gold').textContent = h.gold;
  $('hud-interest').textContent = `(+${h.interestPreview ?? Math.min(120, Math.floor((h.gold || 0) * 0.1))})`;

  const granaryIncome = h.granaryIncome || 0;
  $('hud-granary').textContent = `+${granaryIncome}`;
  $('hud-granary-stat').classList.toggle('active', granaryIncome > 0);

  $('hud-lives').textContent = h.lives;
  $('hud-wave').textContent = h.wave;
  if (h.isEndless) {
    $('hud-wave-slash').classList.add('hidden');
  } else {
    $('hud-wave-slash').classList.remove('hidden');
    $('hud-total-waves').textContent = h.totalWaves;
  }

  $('btn-speed').textContent = `${h.speed}x`;
  const pauseBtn = $('btn-pause');
  pauseBtn.textContent = h.paused ? '繼續 [Space]' : '戰術暫停 [Space]';
  pauseBtn.classList.toggle('is-paused', Boolean(h.paused));

  const modalBlocking = !$('modal-decree').classList.contains('hidden') || !$('modal-result').classList.contains('hidden');
  $('pause-banner').classList.toggle('hidden', !h.paused || modalBlocking);

  // 主將調遣 / 駐守旗 / 錦囊瞄準模式橫幅
  const modeBanner = $('mode-banner');
  modeBanner.classList.remove('hero-move', 'reinforce');
  if (h.aimingHeroMove) {
    modeBanner.textContent = '📍 請點擊戰場任意位置調遣親征主將移動（Esc / 右鍵取消）';
    modeBanner.classList.add('hero-move');
    modeBanner.classList.remove('hidden');
  } else if (h.rallyingSlotId) {
    modeBanner.textContent = '🚩 請點擊兵營射程範圍內的道路放置駐守旗（Esc 取消）';
    modeBanner.classList.remove('hidden');
  } else if (h.aiming === 'reinforce') {
    modeBanner.textContent = '🛡️ 請點擊道路部署 3 名免費義兵援軍（可攔阻與投矛防空）';
    modeBanner.classList.add('reinforce');
    modeBanner.classList.remove('hidden');
  } else if (h.aiming) {
    const sLabel = h.aiming === 'fire' ? '火攻計' : h.aiming === 'bagua' ? '八卦陣' : h.aiming;
    modeBanner.textContent = `🎯 請點擊戰場指定位置施放【${sLabel}】（Esc 取消）`;
    modeBanner.classList.remove('hidden');
  } else {
    modeBanner.classList.add('hidden');
  }

  // 手動開戰／提前迎戰按鈕
  const earlyBtn = $('btn-next-wave');
  if (h.waitingForFirstWave) {
    earlyBtn.classList.remove('hidden');
    earlyBtn.classList.add('start-pulse');
    earlyBtn.textContent = '開戰!';
  } else if (h.canCallEarly) {
    earlyBtn.classList.remove('hidden');
    earlyBtn.classList.remove('start-pulse');
    earlyBtn.textContent = `提前迎戰 (${Math.ceil(h.waveCooldown)}s)`;
  } else {
    earlyBtn.classList.add('hidden');
    earlyBtn.classList.remove('start-pulse');
  }

  // 機關與政令與羈絆
  renderGimmickPill(h.gimmickState, currentMap);

  const decArr = Array.isArray(h.activeDecrees) ? h.activeDecrees : [];
  $('hud-decrees').innerHTML = decArr.map((item) => {
    const base = typeof item === 'string' ? DECREE_MAP[item] : item;
    if (!base) return '';
    const rarity = base.rarity || DECREE_MAP[base.id]?.rarity || '';
    const cnt = base.count > 1 ? `×${base.count}` : '';
    return `<span class="decree-chip ${esc(rarity)}" title="${esc(base.name)}：${esc(base.desc)}">${esc(base.icon || '📜')} ${esc(base.name)}${cnt}</span>`;
  }).join('');

  const bondChips = (h.bonds || [])
    .map((b) => `<span class="bond-chip" style="color:${esc(b.color)}" title="${esc(b.desc)}">${esc(b.name)}</span>`)
    .join('');
  const comboChips = (h.activeCombos || [])
    .map((c) => {
      const name = typeof c === 'string' ? c : c.name;
      const cd = typeof c === 'object' && c.cd > 0 ? ` ${Math.ceil(c.cd)}s` : '';
      return `<span class="bond-chip combo" title="${esc(c.desc || '連攜合擊技')}">⚡ ${esc(name)}${cd}</span>`;
    })
    .join('');
  $('hud-bonds').innerHTML = bondChips + comboChips;

  // 四大錦囊冷卻與覆蓋層（含免費召集義兵 [R]）
  for (const id of ['reinforce', 'fire', 'bagua', 'rally']) {
    const s = h.stratagems?.[id];
    if (!s) continue;
    const btn = $(`strat-${id}`);
    const cdEl = $(`cd-${id}`);
    const ovEl = $(`cd-ov-${id}`);
    if (!btn || !cdEl || !ovEl) continue;
    const cd = Math.max(0, s.cd || 0);
    if (s.maxCd) stratMaxCd[id] = s.maxCd;
    else if (cd > stratMaxCd[id]) stratMaxCd[id] = cd;
    btn.disabled = cd > 0;
    btn.classList.toggle('aiming', h.aiming === id);
    cdEl.textContent = cd > 0 ? `${Math.ceil(cd)}s` : '就緒';
    ovEl.style.height = cd > 0 ? `${Math.min(100, (cd / Math.max(1, stratMaxCd[id])) * 100)}%` : '0%';
  }

  renderWavePreviewPanel(h);
  renderHeroCommandCard(h);
  renderHeroDock(h);

  // 即時更新開啟中的浮動選單
  if (activeSlot) {
    const t = engine.getTowerAtSlot(activeSlot.id);
    if (t && !$('tower-popover').classList.contains('hidden')) {
      refreshTowerPopover(t);
    }
    const g = engine.getGranaryAtSlot?.(activeSlot.id);
    if (g && !$('granary-popover').classList.contains('hidden')) {
      refreshGranaryPopover(g);
    }
    if (!t && !g && !$('build-popover').classList.contains('hidden')) {
      refreshBuildPopoverButtons();
    }
  }
}

$('wp-toggle').addEventListener('click', () => {
  audio.playUiClick();
  isWavePreviewCollapsed = !isWavePreviewCollapsed;
  $('wave-preview').classList.toggle('collapsed', isWavePreviewCollapsed);
  $('wp-arrow').textContent = isWavePreviewCollapsed ? '▸' : '▾';
});

function triggerNextWaveClick() {
  audio.unlock();
  engine.startNextWaveEarly();
}
$('btn-next-wave').addEventListener('click', triggerNextWaveClick);
$('wp-cta').addEventListener('click', triggerNextWaveClick);

$('btn-speed').addEventListener('click', () => { audio.playUiClick(); engine.toggleSpeed(); });
$('btn-pause').addEventListener('click', () => { audio.playUiClick(); engine.setPaused(!engine.paused); });
$('btn-auto-ult').addEventListener('click', () => {
  audio.playUiClick();
  const next = !lastHud?.autoUlt;
  engine.setAutoUlt?.(next);
});

$('btn-exit-battle').addEventListener('click', () => {
  audio.playUiClick();
  engine.stop();
  closePopovers();
  $('modal-decree').classList.add('hidden');
  audio.setBgmMode('title');
  refreshMeritDisplays();
  showScreen('title');
});

document.querySelectorAll('.strat-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    audio.unlock();
    engine.activateStratagem(btn.dataset.strat);
  });
});

// ==================== 浮動選單（超寬部署台／軍糧屯田所／武將指揮面板） ====================
function positionPopover(el, normX, normY, fallbackH = 300) {
  const wrap = $('battle-wrapper').getBoundingClientRect();
  const realH = el.offsetHeight || fallbackH;
  const wrapH = wrap.height || 720;
  const py = normY * wrapH;
  const minTop = 58;
  const maxTop = Math.max(minTop, wrapH - realH - 16);
  // Centered horizontally via CSS (`left: 50% !important; transform: translateX(-50%)`)
  el.style.left = '';
  const desiredTop = py > wrapH * 0.52 ? py - realH - 28 : py + 32;
  const top = Math.min(Math.max(minTop, desiredTop), maxTop);
  el.style.top = `${Math.round(top)}px`;
}

function closePopovers() {
  activeSlot = null;
  lastPromoGridKey = '';
  lastBranchGridKey = '';
  lastTowerStatsKey = '';
  lastTowerLevelShown = null;
  $('build-popover').classList.add('hidden');
  $('granary-popover').classList.add('hidden');
  $('tower-popover').classList.add('hidden');
}

$('btn-close-build').addEventListener('click', closePopovers);
$('btn-close-granary').addEventListener('click', closePopovers);
$('btn-close-tower').addEventListener('click', closePopovers);

function handleSlotClick(slot) {
  const existingGranary = engine.getGranaryAtSlot?.(slot.id);
  if (existingGranary) {
    openGranaryPopover(existingGranary, slot);
    return;
  }
  openBuildPopover(slot);
}

function openBuildPopover(slot) {
  activeSlot = slot;
  $('tower-popover').classList.add('hidden');
  $('granary-popover').classList.add('hidden');
  $('build-slot-label').textContent = `建造基礎兵塔／屯田・${slot.label || slot.id}`;

  const bonusTag = $('build-slot-bonus');
  if (currentMap?.gimmick?.id === 'high_wall' && slot.type === 'wall') {
    bonusTag.textContent = '高台：射程+22% 暴擊+10%';
    bonusTag.classList.remove('hidden');
  } else {
    bonusTag.classList.add('hidden');
  }

  const trial = getActiveTrial(currentMap?.id);
  const trialNote = $('build-trial-note');
  if (trial?.allowedFactions?.length) {
    const names = trial.allowedFactions.map((fid) => FACTIONS[fid]?.name || fid).join('／');
    trialNote.textContent = `史實試煉【${trial.name}】：Lv.3 晉升名將僅限 ${names} 陣營`;
    trialNote.classList.remove('hidden');
  } else {
    trialNote.classList.add('hidden');
  }

  // KR 方案 A：4 大基礎兵塔 ([1]~[4]) + 軍糧屯田所 ([5])
  $('build-grid').innerHTML = BASE_TOWER_ORDER.map((role, idx) => {
    const bt = BASE_TOWERS[role];
    if (!bt) return '';
    return `
      <button class="build-item kr-base-card" data-role="${esc(role)}" style="--role-color:${esc(bt.color)}" title="${esc(bt.name)} [${idx + 1}]｜${esc(bt.desc)}（Lv.3 可晉升同兵種名將坐鎮）">
        <span class="kr-hotkey">${idx + 1}</span>
        <span class="kr-base-icon">${esc(bt.icon)}</span>
        <div class="build-name">${esc(bt.name)}</div>
        <span class="kr-base-tag">${esc(bt.tag)}</span>
        <div class="kr-base-desc">${esc(bt.desc)}</div>
        <div class="build-cost">💰${bt.buildCost}</div>
      </button>`;
  }).join('');

  const pop = $('build-popover');
  pop.style.left = '';
  pop.style.top = '';
  refreshBuildPopoverButtons();
  pop.classList.remove('hidden');
}

$('build-grid').addEventListener('click', (e) => {
  const btn = e.target.closest('.build-item.kr-base-card');
  if (!btn || btn.disabled || !activeSlot) return;
  audio.unlock();
  const role = btn.dataset.role;
  if (typeof engine.buildBaseTower === 'function' && engine.buildBaseTower(activeSlot.id, role)) {
    closePopovers();
  }
});

function refreshBuildPopoverButtons() {
  const gold = engine.gold ?? 0;
  const goldLive = $('build-gold-live');
  if (goldLive) {
    const gTxt = `💰 ${gold}`;
    if (goldLive.textContent !== gTxt) goldLive.textContent = gTxt;
  }
  const granaryBtn = $('btn-build-granary');
  if (granaryBtn) granaryBtn.disabled = gold < GRANARY_COST;
  const granaryCostEl = $('granary-build-cost');
  if (granaryCostEl) granaryCostEl.textContent = `💰${GRANARY_COST}`;

  $('build-grid').querySelectorAll('.build-item.kr-base-card').forEach((btn) => {
    const bt = BASE_TOWERS[btn.dataset.role];
    if (!bt) return;
    const nextDisabled = gold < bt.buildCost;
    if (btn.disabled !== nextDisabled) btn.disabled = nextDisabled;
  });
}

$('btn-build-granary').addEventListener('click', () => {
  if (!activeSlot) return;
  audio.unlock();
  if (typeof engine.buildGranary === 'function' && engine.buildGranary(activeSlot.id)) {
    closePopovers();
  }
});

function openGranaryPopover(granary, slot) {
  activeSlot = slot;
  $('build-popover').classList.add('hidden');
  $('tower-popover').classList.add('hidden');
  refreshGranaryPopover(granary);
  const pop = $('granary-popover');
  pop.classList.remove('hidden');
  positionPopover(pop, slot.x, slot.y, 220);
}

function refreshGranaryPopover(granary) {
  const lv = granary.level || 1;
  const curInc = granary.income ?? GRANARY_INCOMES[lv] ?? 55;
  const nextInc = lv < 3 ? (granary.nextIncome ?? GRANARY_INCOMES[lv + 1] ?? 150) : null;
  const upCost = lv < 3
    ? (typeof engine.getGranaryUpgradeCost === 'function' ? engine.getGranaryUpgradeCost(granary) : (GRANARY_UP_COSTS[lv] ?? 110))
    : null;
  const refund = granary.sellRefund ?? Math.round((granary.invested || GRANARY_COST) * 0.75);

  $('granary-title').textContent = `🌾 軍糧屯田所 Lv.${lv}`;
  $('granary-income-info').textContent = `目前收益：每波 +${curInc} 軍餉`;
  $('granary-next-info').textContent = nextInc ? `升級 Lv.${lv + 1} 後每波 +${nextInc} 軍餉` : '已達最高等級 Lv.3';

  const upBtn = $('btn-granary-upgrade');
  if (upCost === null) {
    upBtn.disabled = true;
    upBtn.textContent = '已滿級';
  } else {
    upBtn.disabled = engine.gold < upCost;
    upBtn.textContent = `升級 💰${upCost}`;
  }
  $('btn-granary-sell').textContent = `拆除 +${refund}`;
}

$('btn-granary-upgrade').addEventListener('click', () => {
  if (!activeSlot || typeof engine.upgradeGranary !== 'function') return;
  if (engine.upgradeGranary(activeSlot.id)) {
    const g = engine.getGranaryAtSlot?.(activeSlot.id);
    if (g) refreshGranaryPopover(g);
  }
});

$('btn-granary-sell').addEventListener('click', () => {
  if (!activeSlot || typeof engine.sellGranary !== 'function') return;
  engine.sellGranary(activeSlot.id);
  closePopovers();
});

function openTowerPopover(tower, slot) {
  activeSlot = slot;
  lastPromoGridKey = '';
  lastBranchGridKey = '';
  lastTowerStatsKey = '';
  lastTowerLevelShown = null;
  $('build-popover').classList.add('hidden');
  $('granary-popover').classList.add('hidden');
  const pop = $('tower-popover');
  pop.classList.remove('hidden');
  refreshTowerPopover(tower);
  positionPopover(pop, slot.x, slot.y, 460);
}

function refreshTowerPopover(t) {
  const g = t.gen || null;
  const role = g?.role || t.role || 'vanguard';
  const baseDef = t.baseDef || BASE_TOWERS[role] || BASE_TOWERS.vanguard;
  const f = g ? FACTIONS[g.faction] : null;
  const r = ROLES[role] || { name: baseDef.shortName || '兵塔' };
  const eff = typeof engine.getEffectiveStats === 'function' ? (engine.getEffectiveStats(t) || {}) : {};
  const upCost = typeof engine.getUpgradeCost === 'function' ? engine.getUpgradeCost(t) : null;
  const lvSpec = baseDef.levels?.[Math.min(2, Math.max(1, t.level || 1))] || {};
  const sealedCount = t.sealClicksLeft ?? t.sealedClicks ?? 0;
  const baseCost = t.invested || (g ? g.cost : baseDef.buildCost);
  const sellRefund = Math.round(baseCost * 0.75);

  const chosenBranchName = t.branch?.name || t.branchName || null;
  const branchLabel = chosenBranchName ? `・${chosenBranchName}` : (t.branchId ? `・分支${t.branchId}` : '');
  const titleTxt = g
    ? `${g.name} Lv.${t.level}（${f?.short || ''}・${r.name}${t.level >= 4 ? branchLabel : ''}）`
    : `${baseDef.name} Lv.${t.level}（${baseDef.tag}）`;
  const titleEl = $('tower-title');
  if (titleEl.textContent !== titleTxt) titleEl.textContent = titleTxt;

  // 頭像區：Lv.1–2 顯示基礎兵塔徽記，Lv.3–4 顯示名將高清立繪與寶物徽章
  const imgEl = $('tower-img');
  const emblemEl = $('tower-base-emblem');
  const trBadge = $('tower-tr-badge');
  if (g) {
    imgEl.classList.remove('hidden');
    emblemEl.classList.add('hidden');
    if (imgEl.dataset.src !== g.img) {
      imgEl.src = g.img;
      imgEl.dataset.src = g.img;
    }
    if (imgEl.alt !== g.name) imgEl.alt = g.name;
    const tr = getTreasureForGeneral(g.id);
    if (tr) {
      const trTxt = `${tr.icon} ${tr.name}`;
      if (trBadge.textContent !== trTxt) trBadge.textContent = trTxt;
      trBadge.title = tr.desc;
      trBadge.classList.remove('hidden');
    } else {
      trBadge.classList.add('hidden');
    }
  } else {
    imgEl.classList.add('hidden');
    trBadge.classList.add('hidden');
    emblemEl.classList.remove('hidden');
    emblemEl.style.setProperty('--role-color', baseDef.color || '#8c6630');
    const emblemKey = `${baseDef.id}:${t.level}`;
    if (emblemEl.dataset.key !== emblemKey) {
      emblemEl.dataset.key = emblemKey;
      emblemEl.innerHTML = `
        <span class="tbe-icon">${esc(baseDef.icon)}</span>
        <span class="tbe-name">${esc(baseDef.name)}</span>
        <span class="tbe-lv">Lv.${t.level} 基礎</span>`;
    }
  }

  const sealEl = $('tower-seal-warning');
  if (sealedCount > 0) {
    const sTxt = `⚠ 遭首領封印！請直接點擊畫布上此塔破封（剩餘 ${sealedCount} 次）`;
    if (sealEl.textContent !== sTxt) sealEl.textContent = sTxt;
    sealEl.classList.remove('hidden');
  } else {
    sealEl.classList.add('hidden');
  }

  const metaTxt = g
    ? `無雙：${g.ultName}｜擊殺 ${t.kills || 0}`
    : `${baseDef.desc}｜擊殺 ${t.kills || 0}`;
  const metaEl = $('tower-meta');
  if (metaEl.textContent !== metaTxt) metaEl.textContent = metaTxt;

  const atkVal = Math.round(eff.dmg ?? g?.dmg ?? lvSpec.dmg ?? 0);
  const rateVal = Number(eff.rate ?? g?.rate ?? lvSpec.rate ?? 1).toFixed(2);
  const rangeVal = Math.round(eff.range ?? g?.range ?? lvSpec.range ?? 150);
  const shredPct = Math.round(((eff.armorShred ?? g?.armorShred ?? lvSpec.armorShred) || 0) * 100);
  const statsKey = `${atkVal}:${rateVal}:${rangeVal}:${shredPct}`;
  if (statsKey !== lastTowerStatsKey) {
    lastTowerStatsKey = statsKey;
    $('tower-stats').innerHTML = `
      <span class="tstat-chip">攻擊 ${atkVal}</span>
      <span class="tstat-chip">攻速 ${rateVal}</span>
      <span class="tstat-chip">射程 ${rangeVal}</span>
      <span class="tstat-chip">破甲 ${shredPct}%</span>
    `;
  }

  // 兵營／猛將：顯示親兵存活數與血條＋駐守點按鈕；其餘顯示集火按鈕
  const isVanguard = role === 'vanguard';
  const hpWrap = $('tower-vanguard-hp');
  const rallyBtn = $('btn-tower-rally');
  const targetBtn = $('btn-tower-target');

  if (isVanguard) {
    const soldiers = Array.isArray(t.soldiers) ? t.soldiers : [];
    const totalSoldiers = soldiers.length || lvSpec.soldierCount || 3;
    const aliveSoldiers = soldiers.length > 0
      ? soldiers.filter((s) => (s.hp || 0) > 0).length
      : ((t.respawnTimer || 0) > 0 ? 0 : totalSoldiers);

    let curHp;
    let maxHp;
    if (soldiers.length > 0) {
      curHp = Math.max(0, Math.round(soldiers.reduce((acc, s) => acc + Math.max(0, s.hp || 0), 0)));
      maxHp = Math.max(1, Math.round(soldiers.reduce((acc, s) => acc + Math.max(1, s.maxHp || 100), 0)));
    } else {
      curHp = Math.max(0, Math.round(t.hp ?? eff.maxHp ?? g?.hp ?? lvSpec.hp ?? 0));
      maxHp = Math.max(1, Math.round(t.maxHp ?? eff.maxHp ?? g?.hp ?? lvSpec.hp ?? 1));
    }
    const blockCap = t.blockCap ?? eff.blockCap ?? g?.blockCap ?? lvSpec.blockCap ?? totalSoldiers;
    const pct = Math.max(0, Math.min(100, Math.round((curHp / maxHp) * 100)));
    const hpTxt = (t.respawnTimer || 0) > 0 && soldiers.length === 0
      ? `重整中 ${Math.ceil(t.respawnTimer)}s`
      : `親兵存活 ${aliveSoldiers}/${totalSoldiers}（HP ${curHp}/${maxHp}）`;
    const hpTextEl = $('tower-hp-text');
    if (hpTextEl.textContent !== hpTxt) hpTextEl.textContent = hpTxt;
    const blockTxt = `攔路阻擋 ${blockCap}`;
    const blockEl = $('tower-block-text');
    if (blockEl.textContent !== blockTxt) blockEl.textContent = blockTxt;
    const hpW = `${aliveSoldiers === 0 ? 0 : pct}%`;
    const hpFill = $('tower-hp-fill');
    if (hpFill.style.width !== hpW) hpFill.style.width = hpW;

    hpWrap.classList.remove('hidden');
    rallyBtn.classList.remove('hidden');
    targetBtn.classList.add('hidden');
  } else {
    hpWrap.classList.add('hidden');
    rallyBtn.classList.add('hidden');
    targetBtn.classList.remove('hidden');
    const mode = t.targetMode || 'first';
    const tgtTxt = `🎯 集火：${TARGET_MODE_LABELS[mode] || '最前'}`;
    if (targetBtn.textContent !== tgtTxt) targetBtn.textContent = tgtTxt;
  }

  // 自動招牌技徽章與手動無雙大招按鈕（僅 Lv.3–4 名將坐鎮時顯示）
  const autoSkillEl = $('tower-autoskill');
  const ultBtn = $('btn-tower-ult');
  if (g) {
    const autoSpec = t.autoSkill || resolveAutoSkillSpec(g);
    const rem = Math.max(0, t.autoSkillTimer ?? 0);
    const asTxt = `⚡ 招牌技：${autoSpec.name}（${rem > 0.15 ? `${rem.toFixed(1)}s` : '就緒'}）`;
    if (autoSkillEl.textContent !== asTxt) autoSkillEl.textContent = asTxt;
    autoSkillEl.title = autoSpec.desc || '';
    autoSkillEl.classList.remove('hidden');

    const maxRage = g.maxRage || 100;
    const ready = (t.rage || 0) >= maxRage && !(t.respawnTimer > 0) && !(sealedCount > 0);
    ultBtn.classList.remove('hidden');
    ultBtn.disabled = !ready;
    const ultTxt = sealedCount > 0
      ? '封印中'
      : (t.respawnTimer || 0) > 0
        ? `重整 ${Math.ceil(t.respawnTimer)}s`
        : ready
          ? '施放無雙！'
          : `集氣 ${Math.round(((t.rage || 0) / maxRage) * 100)}%`;
    if (ultBtn.textContent !== ultTxt) ultBtn.textContent = ultTxt;
  } else {
    autoSkillEl.classList.add('hidden');
    ultBtn.classList.add('hidden');
  }

  const passiveTxt = g ? (g.passive || g.ultDesc) : '升至 Lv.2 後，即可晉升三國名將坐鎮並解鎖專屬自動招牌技與無雙！';
  const passiveEl = $('tower-passive');
  if (passiveEl.textContent !== passiveTxt) passiveEl.textContent = passiveTxt;

  // 四階進程面板（嚴格結構鍵 + 原地更新，絕不重建 DOM 吞點擊！）
  const singleRow = $('tower-upgrade-single');
  const promoWrap = $('tower-promo-wrap');
  const branchWrap = $('tower-branch-wrap');
  const levelChanged = lastTowerLevelShown !== null && lastTowerLevelShown !== t.level;
  lastTowerLevelShown = t.level;

  if (t.level === 2 && activeSlot) {
    // Lv.2 → Lv.3：晉升三國名將坐鎮
    singleRow.classList.add('hidden');
    branchWrap.classList.add('hidden');
    promoWrap.classList.remove('hidden');
    lastBranchGridKey = '';

    const cands = (typeof engine.getPromotionCandidates === 'function' ? engine.getPromotionCandidates(t) : []) || [];
    const promoKey = `${activeSlot.id}:lv2:${cands.map((c) => c.id).join(',')}`;
    const promoGrid = $('tower-promo-grid');
    if (promoKey !== lastPromoGridKey) {
      lastPromoGridKey = promoKey;
      if (cands.length === 0) {
        promoGrid.innerHTML = `<div class="promo-empty">目前編隊尚無可晉升之同兵種名將（請確認陣容編隊）</div>`;
      } else {
        promoGrid.innerHTML = cands.map((cand) => {
          const cf = FACTIONS[cand.faction] || { short: '', color: '#57534e' };
          const pCost = getPromotionCost(cand);
          const cSpec = resolveAutoSkillSpec(cand);
          const tactic = getTacticSummary(cand);
          return `
            <button class="promo-card" data-gid="${esc(cand.id)}" title="${esc(cand.name)}｜${esc(cand.passive || '')}｜招牌技：${esc(cSpec.name)}">
              <span class="promo-fac" style="background:${esc(cf.color)}">${esc(cf.short)}</span>
              <img src="${esc(cand.img)}" alt="${esc(cand.name)}" />
              <span class="promo-name">${esc(cand.name)}</span>
              <span class="promo-skill">⚡ ${esc(cSpec.name)}</span>
              <span class="promo-tactic">${esc(tactic)}</span>
              <span class="promo-cost">晉升 💰${pCost}</span>
            </button>`;
        }).join('');
      }
    }

    promoGrid.querySelectorAll('.promo-card').forEach((btn) => {
      const cand = GENERAL_MAP[btn.dataset.gid];
      if (!cand) return;
      const pCost = getPromotionCost(cand);
      const nextDisabled = (engine.gold ?? 0) < pCost;
      if (btn.disabled !== nextDisabled) btn.disabled = nextDisabled;
      const costEl = btn.querySelector('.promo-cost');
      const costTxt = `晉升 💰${pCost}`;
      if (costEl && costEl.textContent !== costTxt) costEl.textContent = costTxt;
    });

    const sellPromoTxt = `拆除 +${sellRefund}`;
    const sellPromoBtn = $('btn-tower-sell-promo');
    if (sellPromoBtn.textContent !== sellPromoTxt) sellPromoBtn.textContent = sellPromoTxt;
  } else if (t.level === 3 && g && upCost !== null && Array.isArray(g.branches) && g.branches.length >= 2 && activeSlot) {
    // Lv.3 → Lv.4：A/B 雙神將覺醒分支
    singleRow.classList.add('hidden');
    promoWrap.classList.add('hidden');
    branchWrap.classList.remove('hidden');
    lastPromoGridKey = '';

    const costTxt = `💰${upCost}`;
    const costEl = $('tower-branch-cost');
    if (costEl.textContent !== costTxt) costEl.textContent = costTxt;

    const branchKey = `${activeSlot.id}:${g.id}:lv3`;
    const grid = $('tower-branch-grid');
    if (branchKey !== lastBranchGridKey) {
      lastBranchGridKey = branchKey;
      grid.innerHTML = g.branches.map((br, i) => `
        <button class="branch-card ${i === 1 ? 'branch-b' : ''}" data-branch="${esc(br.id)}">
          <span class="branch-tag">覺醒分支 ${esc(br.id)}</span>
          <span class="branch-name">${esc(br.name)}</span>
          <span class="branch-desc">${esc(br.desc)}</span>
          <span class="branch-cta">⚡ 點此覺醒（💰${upCost}）</span>
        </button>`).join('');
    }
    const affordable = (engine.gold ?? 0) >= upCost;
    const ctaTxt = `⚡ 點此覺醒（💰${upCost}）`;
    grid.querySelectorAll('.branch-card').forEach((btn) => {
      if (btn.disabled !== !affordable) btn.disabled = !affordable;
      const cta = btn.querySelector('.branch-cta');
      if (cta && cta.textContent !== ctaTxt) cta.textContent = ctaTxt;
    });
    const sellTxt = `遣散 +${sellRefund}`;
    const sellBranchBtn = $('btn-tower-sell-branch');
    if (sellBranchBtn.textContent !== sellTxt) sellBranchBtn.textContent = sellTxt;
  } else {
    // Lv.1 → Lv.2 升級，或 Lv.4 已覺醒滿級
    lastPromoGridKey = '';
    lastBranchGridKey = '';
    promoWrap.classList.add('hidden');
    branchWrap.classList.add('hidden');
    singleRow.classList.remove('hidden');

    const upBtn = $('btn-tower-upgrade');
    if (upCost === null || t.level >= 4) {
      upBtn.disabled = true;
      const maxTxt = chosenBranchName ? `已覺醒：${chosenBranchName}` : '已滿級';
      if (upBtn.textContent !== maxTxt) upBtn.textContent = maxTxt;
    } else {
      const nextDisabled = (engine.gold ?? 0) < upCost;
      if (upBtn.disabled !== nextDisabled) upBtn.disabled = nextDisabled;
      const upTxt = `升級 Lv.${t.level + 1} 💰${upCost}`;
      if (upBtn.textContent !== upTxt) upBtn.textContent = upTxt;
    }
    const sellTxt = `${g ? '遣散' : '拆除'} +${sellRefund}`;
    const sellBtn = $('btn-tower-sell');
    if (sellBtn.textContent !== sellTxt) sellBtn.textContent = sellTxt;
  }

  if (levelChanged && activeSlot && !$('tower-popover').classList.contains('hidden')) {
    positionPopover($('tower-popover'), activeSlot.x, activeSlot.y, 460);
  }
}

// 單一穩定事件委派監聽器：Lv.2→Lv.3 名將晉升
$('tower-promo-grid').addEventListener('click', (e) => {
  const btn = e.target.closest('.promo-card');
  if (!btn || btn.disabled || !activeSlot) return;
  audio.unlock();
  if (engine.upgradeTower(activeSlot.id, btn.dataset.gid)) {
    const updated = engine.getTowerAtSlot(activeSlot.id);
    if (updated) refreshTowerPopover(updated);
  }
});

// 單一穩定事件委派監聽器：Lv.3→Lv.4 A/B 神將覺醒
$('tower-branch-grid').addEventListener('click', (e) => {
  const btn = e.target.closest('.branch-card');
  if (!btn || btn.disabled || !activeSlot) return;
  audio.unlock();
  if (engine.upgradeTower(activeSlot.id, btn.dataset.branch)) {
    const updated = engine.getTowerAtSlot(activeSlot.id);
    if (updated) refreshTowerPopover(updated);
  }
});

$('btn-tower-rally').addEventListener('click', () => {
  if (!activeSlot || typeof engine.startRallyPlacement !== 'function') return;
  const sid = activeSlot.id;
  audio.playUiClick();
  closePopovers();
  engine.startRallyPlacement(sid);
});

$('btn-tower-target').addEventListener('click', () => {
  if (!activeSlot || typeof engine.cycleTargetMode !== 'function') return;
  audio.playUiClick();
  engine.cycleTargetMode(activeSlot.id);
  const t = engine.getTowerAtSlot(activeSlot.id);
  if (t) refreshTowerPopover(t);
});

$('btn-tower-ult').addEventListener('click', () => {
  if (activeSlot && engine.triggerUltimate(activeSlot.id)) {
    closePopovers();
  }
});

$('btn-tower-upgrade').addEventListener('click', () => {
  if (!activeSlot) return;
  audio.unlock();
  engine.upgradeTower(activeSlot.id);
  const t = engine.getTowerAtSlot(activeSlot.id);
  if (t) refreshTowerPopover(t);
});

function handleSellTower() {
  if (activeSlot) {
    engine.sellTower(activeSlot.id);
    closePopovers();
  }
}
$('btn-tower-sell').addEventListener('click', handleSellTower);
$('btn-tower-sell-promo').addEventListener('click', handleSellTower);
$('btn-tower-sell-branch').addEventListener('click', handleSellTower);

// ==================== 竹簡政令三選一 (#modal-decree) ====================
function openDecreeModal(choices) {
  if (!Array.isArray(choices) || choices.length === 0) return;
  closePopovers();
  $('pause-banner').classList.add('hidden');
  $('decree-cards').innerHTML = choices.map((d) => `
    <button class="decree-scroll-card rarity-${esc(d.rarity || 'common')}" data-decree="${esc(d.id)}">
      <div class="ds-icon">${esc(d.icon || '📜')}</div>
      <span class="ds-tag">${esc(d.tag || '軍令')}</span>
      <div class="ds-name">${esc(d.name)}</div>
      <div class="ds-rarity">${esc(RARITY_LABELS[d.rarity] || '竹簡')}</div>
      <div class="ds-desc">${esc(d.desc)}</div>
      <span class="ds-pick">頒行此令</span>
    </button>`).join('');

  $('decree-cards').querySelectorAll('.decree-scroll-card').forEach((card) => {
    card.addEventListener('click', () => {
      audio.unlock();
      $('modal-decree').classList.add('hidden');
      engine.applyDecree(card.dataset.decree);
    });
  });

  $('modal-decree').classList.remove('hidden');
}

// ==================== 勝利／失敗結算 ====================
function renderResultRewards(newlyUnlocked, newlyDroppedTreasureId) {
  const box = $('result-rewards');
  const sections = [];

  if (newlyUnlocked.length > 0) {
    sections.push(`
      <div>
        <div class="reward-section-title">🎉 新收服名將</div>
        <div class="reward-cards">
          ${newlyUnlocked.map((gid) => {
            const g = GENERAL_MAP[gid];
            if (!g) return '';
            const f = FACTIONS[g.faction];
            return `
              <div class="reward-card">
                <img src="${esc(g.img)}" alt="${esc(g.name)}" />
                <div>
                  <strong>${esc(g.name)}</strong>
                  <small>${esc(f?.name || '')}・${esc(ROLES[g.role]?.name || '')}</small>
                </div>
              </div>`;
          }).join('')}
        </div>
      </div>`);
  }

  if (newlyDroppedTreasureId && TREASURE_MAP[newlyDroppedTreasureId]) {
    const tr = TREASURE_MAP[newlyDroppedTreasureId];
    sections.push(`
      <div>
        <div class="reward-section-title">💎 首領掉落傳奇寶物</div>
        <div class="reward-cards">
          <div class="reward-card">
            <span class="rw-icon">${esc(tr.icon)}</span>
            <div>
              <strong>${esc(tr.name)}（${esc(RARITY_LABELS[tr.rarity] || tr.rarity)}）</strong>
              <small>${esc(tr.desc)}</small>
            </div>
          </div>
        </div>
      </div>`);
  }

  if (sections.length > 0) {
    box.innerHTML = sections.join('');
    box.classList.remove('hidden');
  } else {
    box.classList.add('hidden');
  }
}

function handleVictory(result) {
  const { newlyUnlocked, newlyDroppedTreasure } = SaveManager.recordClear(saveState, result);
  refreshMeritDisplays();
  closePopovers();
  $('modal-decree').classList.add('hidden');

  const stars = result.stars || 3;
  $('result-title').textContent = `${result.map.name}・大獲全勝！`;
  $('result-stars').textContent = '★'.repeat(stars) + '☆'.repeat(Math.max(0, 3 - stars));
  $('result-summary').textContent =
    `難度：${result.difficulty.name}｜剩餘城防：${result.lives}｜戰功總分：${result.score}`;

  const meritEarned = Math.floor(Number(result.meritEarned || 0));
  $('result-merit-box').classList.toggle('hidden', meritEarned <= 0);
  $('result-merit-text').textContent = `獲得戰功 +${meritEarned}`;

  renderResultRewards(newlyUnlocked, newlyDroppedTreasure);
  $('modal-result').classList.remove('hidden');
  audio.playUpgrade();
}

function handleGameOver(result) {
  const { newlyUnlocked, newlyDroppedTreasure } = SaveManager.recordClear(saveState, result);
  refreshMeritDisplays();
  closePopovers();
  $('modal-decree').classList.add('hidden');

  const isEndless = Boolean(result.isEndless || result.difficulty?.isEndless);
  $('result-title').textContent = isEndless
    ? `${result.map.name}・無盡血戰落幕`
    : `${result.map.name}・防線失守`;
  $('result-stars').textContent = isEndless ? '⚔' : '☆☆☆';

  const best = saveState.endlessBest?.[result.map.id] || result.wave || 0;
  $('result-summary').textContent = isEndless
    ? `本次撐至第 ${result.wave} 波（歷史最佳：第 ${best} 波）｜戰功總分：${result.score}`
    : `難度：${result.difficulty.name}｜撐到第 ${result.wave} / ${result.totalWaves} 波｜戰功總分：${result.score}`;

  const meritEarned = Math.floor(Number(result.meritEarned || 0));
  $('result-merit-box').classList.toggle('hidden', meritEarned <= 0);
  $('result-merit-text').textContent = `獲得戰功 +${meritEarned}`;

  renderResultRewards(newlyUnlocked, newlyDroppedTreasure);
  $('modal-result').classList.remove('hidden');
  audio.playLeak();
}

$('btn-result-retry').addEventListener('click', () => {
  startBattle(currentMap, getCurrentDiff(), getActiveTrial(currentMap.id)?.id || null);
});
$('btn-result-maps').addEventListener('click', () => {
  $('modal-result').classList.add('hidden');
  audio.setBgmMode('title');
  showScreen('title');
  renderMapsModal();
  $('modal-maps').classList.remove('hidden');
});
$('btn-result-title').addEventListener('click', () => {
  $('modal-result').classList.add('hidden');
  audio.setBgmMode('title');
  refreshMeritDisplays();
  showScreen('title');
});

// ==================== 全域快捷鍵 ====================
document.addEventListener('keydown', (e) => {
  const key = e.key;
  if (key === 'F11') {
    e.preventDefault();
    toggleFullscreen();
    return;
  }

  if (e.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;

  const lower = key.toLowerCase();

  // Esc：取消主將調遣／瞄準／駐守旗，否則關閉浮動選單或非強制彈窗
  if (key === 'Escape') {
    if (isBattleScreen()) {
      if (lastHud?.aimingHeroMove || lastHud?.rallyingSlotId || lastHud?.aiming) {
        engine.cancelHeroMoveMode?.();
        engine.cancelRallyPlacement?.();
        if (engine.aimingStratagem !== undefined) engine.aimingStratagem = null;
        engine.emitHud?.();
        closePopovers();
        e.preventDefault();
        return;
      }
      if (!$('build-popover').classList.contains('hidden') ||
          !$('granary-popover').classList.contains('hidden') ||
          !$('tower-popover').classList.contains('hidden')) {
        closePopovers();
        e.preventDefault();
        return;
      }
    } else {
      for (const id of ['modal-hall', 'modal-taixue', 'modal-codex', 'modal-roster', 'modal-maps']) {
        if (!$(id).classList.contains('hidden')) {
          $(id).classList.add('hidden');
          syncRigPreviewLoop();
          audio.playUiClick();
          e.preventDefault();
          return;
        }
      }
    }
    return;
  }

  if (!isBattleScreen()) return;
  const decreeOpen = !$('modal-decree').classList.contains('hidden');
  const resultOpen = !$('modal-result').classList.contains('hidden');
  if (decreeOpen || resultOpen) return;

  // Space：戰術暫停
  if (e.code === 'Space' || key === ' ') {
    e.preventDefault();
    audio.unlock();
    audio.playUiClick();
    engine.setPaused(!engine.paused);
    return;
  }

  // Tab：切換親征主將調遣移動模式
  if (key === 'Tab') {
    e.preventDefault();
    audio.unlock();
    audio.playUiClick();
    if (lastHud?.aimingHeroMove) {
      engine.cancelHeroMoveMode?.();
    } else {
      engine.startHeroMoveMode?.();
    }
    return;
  }

  // 建設台開啟時：1-4 建造四大基礎兵塔，5 建造軍糧屯田所（優先於 hero-dock 無雙快捷鍵）
  if (!$('build-popover').classList.contains('hidden') && activeSlot) {
    if (key >= '1' && key <= '4') {
      const idx = parseInt(key, 10) - 1;
      const role = BASE_TOWER_ORDER[idx];
      if (role) {
        e.preventDefault();
        audio.unlock();
        if (typeof engine.buildBaseTower === 'function' && engine.buildBaseTower(activeSlot.id, role)) {
          closePopovers();
        }
      }
      return;
    }
    if (key === '5') {
      e.preventDefault();
      audio.unlock();
      if (typeof engine.buildGranary === 'function' && engine.buildGranary(activeSlot.id)) {
        closePopovers();
      }
      return;
    }
  }

  // 1-9：底部 #hero-dock 已晉升名將施放無雙
  if (key >= '1' && key <= '9') {
    const idx = parseInt(key, 10) - 1;
    const t = lastHud?.deployedTowers?.[idx];
    if (t) {
      e.preventDefault();
      audio.unlock();
      engine.triggerUltimate(t.slotId);
    }
    return;
  }

  // C / V：親征主將戰技與無雙；R / Q / W / E：四大錦囊
  if (lower === 'c') {
    e.preventDefault();
    audio.unlock();
    engine.triggerHeroSkill?.();
  } else if (lower === 'v') {
    e.preventDefault();
    audio.unlock();
    engine.triggerHeroUltimate?.();
  } else if (lower === 'r') {
    e.preventDefault();
    audio.unlock();
    engine.activateStratagem('reinforce');
  } else if (lower === 'q') {
    e.preventDefault();
    audio.unlock();
    engine.activateStratagem('fire');
  } else if (lower === 'w') {
    e.preventDefault();
    audio.unlock();
    engine.activateStratagem('bagua');
  } else if (lower === 'e') {
    e.preventDefault();
    audio.unlock();
    engine.activateStratagem('rally');
  }
});
