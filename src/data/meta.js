// 局外養成、傳奇寶物、竹簡天命、史實試煉與存檔系統 v2.0
import { DEFAULT_SQUAD, GENERAL_MAP } from './generals.js';

export const STARTER_GENERALS = [...DEFAULT_SQUAD];

// 通關戰役免費收服的代表名將
export const CAMPAIGN_REWARD_GENERALS = {
  hulao_pass: ['hua_xiong', 'gao_shun', 'chen_gong'],
  changban: ['liu_bei', 'ma_chao', 'xiahou_dun'],
  chibi: ['pang_tong', 'huang_gai', 'lu_su'],
  wuzhang: ['jiang_wei', 'deng_ai', 'lu_xun'],
};

// 12 座太學兵法節點（Lv0..5）
export const TAIXUE_NODES = [
  {
    id: 'grain_treasury', name: '開局軍餉', icon: '💰', maxLv: 5, baseCost: 60, costStep: 50,
    desc: '每場開局初始軍餉 +30 / 級', modKey: 'startGoldBonus', perLv: 30,
  },
  {
    id: 'interest_ledger', name: '屯田計息', icon: '📜', maxLv: 5, baseCost: 80, costStep: 65,
    desc: '每波結算額外利息率 +1.5% / 級', modKey: 'interestBonus', perLv: 0.015,
  },
  {
    id: 'wall_fortify', name: '堅城守禦', icon: '🏯', maxLv: 5, baseCost: 70, costStep: 55,
    desc: '開局城防生命 +2 / 級', modKey: 'livesBonus', perLv: 2,
  },
  {
    id: 'vanguard_armor', name: '玄甲強體', icon: '🛡️', maxLv: 5, baseCost: 75, costStep: 60,
    desc: '猛將最大生命 +8% / 級', modKey: 'vanguardHpMult', perLv: 0.08,
  },
  {
    id: 'vanguard_revive', name: '醫營速援', icon: '⚕️', maxLv: 5, baseCost: 80, costStep: 65,
    desc: '猛將陣亡重整時間 -7% / 級', modKey: 'vanguardRespawnMult', perLv: -0.07,
  },
  {
    id: 'archer_eagle', name: '神射破空', icon: '🏹', maxLv: 5, baseCost: 85, costStep: 70,
    desc: '神射武將暴擊率 +4% / 級', modKey: 'archerCritBonus', perLv: 0.04,
  },
  {
    id: 'strategist_scroll', name: '兵法玄機', icon: '⚡', maxLv: 5, baseCost: 90, costStep: 75,
    desc: '軍師法術傷害 +7% / 級', modKey: 'strategistDmgMult', perLv: 0.07,
  },
  {
    id: 'siege_powder', name: '火藥改良', icon: '💣', maxLv: 5, baseCost: 85, costStep: 70,
    desc: '器械範圍爆炸半徑 +7% / 級', modKey: 'siegeAoeMult', perLv: 0.07,
  },
  {
    id: 'stratagem_master', name: '奇謀籌算', icon: '🪭', maxLv: 5, baseCost: 90, costStep: 75,
    desc: '錦囊計策冷卻時間 -6% / 級', modKey: 'stratagemCdMult', perLv: -0.06,
  },
  {
    id: 'all_dmg', name: '三軍精銳', icon: '⚔️', maxLv: 5, baseCost: 110, costStep: 90,
    desc: '全體武將傷害 +4% / 級', modKey: 'dmgMult', perLv: 0.04,
  },
  {
    id: 'all_rage', name: '戰鼓昂揚', icon: '🥁', maxLv: 5, baseCost: 95, costStep: 75,
    desc: '全體武將回怒速度 +6% / 級', modKey: 'rageMult', perLv: 0.06,
  },
  {
    id: 'merit_edict', name: '封賞功勳', icon: '🏅', maxLv: 5, baseCost: 100, costStep: 85,
    desc: '戰役結算戰功獲取 +10% / 級', modKey: 'meritMult', perLv: 0.10,
  },
];

// 22 件三國傳奇寶物
export const TREASURES = [
  {
    id: 'qinglong_blade', name: '青龍偃月刀', icon: '🗡️', rarity: 'legendary',
    desc: '傷害 +22%、破甲 +14%、暴擊 +8%',
    dropBosses: ['boss_hua_xiong', 'boss_lu_bu'],
    stats: { dmgMult: 1.22, armorShredBonus: 0.14, critBonus: 0.08 },
  },
  {
    id: 'red_hare', name: '赤兔馬', icon: '🐎', rarity: 'legendary',
    desc: '攻速 +22%、回怒 +18%、猛將生命 +12%',
    dropBosses: ['boss_lu_bu'],
    stats: { rateMult: 1.22, rageMult: 1.18, hpMult: 1.12 },
  },
  {
    id: 'taiping_scroll', name: '太平要術', icon: '📖', rarity: 'legendary',
    desc: '傷害 +18%、範圍 +22、回怒 +20%',
    dropBosses: ['boss_sima_yi', 'boss_cai_mao'],
    stats: { dmgMult: 1.18, aoeBonus: 22, rageMult: 1.20 },
  },
  {
    id: 'twin_swords', name: '雌雄雙股劍', icon: '⚔️', rarity: 'epic',
    desc: '攻速 +16%、生命 +15%、傷害 +12%',
    dropBosses: ['boss_xiahou_dun', 'boss_cao_chun'],
    stats: { rateMult: 1.16, hpMult: 1.15, dmgMult: 1.12 },
  },
  {
    id: 'bagua_disc', name: '八卦陣盤', icon: '☯️', rarity: 'legendary',
    desc: '射程 +18%、緩速效果 +15%、回怒 +16%',
    dropBosses: ['boss_sima_yi', 'boss_deng_ai'],
    stats: { rangeMult: 1.18, slowBonus: 0.15, rageMult: 1.16 },
  },
  {
    id: 'sky_piercer', name: '方天畫戟', icon: '🔱', rarity: 'legendary',
    desc: '傷害 +25%、範圍 +20、暴擊 +10%',
    dropBosses: ['boss_lu_bu'],
    stats: { dmgMult: 1.25, aoeBonus: 20, critBonus: 0.10 },
  },
  {
    id: 'yitian_sword', name: '倚天劍', icon: '✨', rarity: 'legendary',
    desc: '傷害 +20%、破甲 +16%、攻速 +12%',
    dropBosses: ['boss_cao_cao'],
    stats: { dmgMult: 1.20, armorShredBonus: 0.16, rateMult: 1.12 },
  },
  {
    id: 'sunzi_art', name: '孫子兵法', icon: '📜', rarity: 'epic',
    desc: '射程 +16%、傷害 +15%、回怒 +14%',
    dropBosses: ['boss_cao_cao', 'boss_cai_mao'],
    stats: { rangeMult: 1.16, dmgMult: 1.15, rageMult: 1.14 },
  },
  {
    id: 'imperial_seal', name: '傳國玉璽', icon: '👑', rarity: 'legendary',
    desc: '全能增幅：傷害 +18%、攻速 +14%、回怒 +22%、阻擋 +1',
    dropBosses: ['boss_cao_cao', 'boss_sima_yi'],
    stats: { dmgMult: 1.18, rateMult: 1.14, rageMult: 1.22, blockBonus: 1 },
  },
  {
    id: 'wooden_ox_blueprint', name: '木牛流馬圖', icon: '🐂', rarity: 'rare',
    desc: '擊殺額外軍餉 +3、射程 +10%、範圍 +12',
    dropBosses: ['boss_deng_ai', 'boss_xiahou_dun'],
    stats: { goldBonus: 3, rangeMult: 1.10, aoeBonus: 12 },
  },
  {
    id: 'mengde_book', name: '孟德新書', icon: '📘', rarity: 'epic',
    desc: '攻速 +18%、暴擊 +10%、破甲 +8%',
    dropBosses: ['boss_cao_cao', 'boss_sima_yi'],
    stats: { rateMult: 1.18, critBonus: 0.10, armorShredBonus: 0.08 },
  },
  {
    id: 'zhangba_spear', name: '丈八蛇矛', icon: '🐍', rarity: 'epic',
    desc: '生命 +20%、阻擋 +1、傷害 +14%',
    dropBosses: ['boss_hua_xiong', 'boss_xiahou_dun'],
    stats: { hpMult: 1.20, blockBonus: 1, dmgMult: 1.14 },
  },
  {
    id: 'silver_spear', name: '龍膽亮銀槍', icon: '⚡', rarity: 'epic',
    desc: '攻速 +20%、暴擊 +12%、破甲 +10%',
    dropBosses: ['boss_cao_chun', 'boss_xiahou_dun'],
    stats: { rateMult: 1.20, critBonus: 0.12, armorShredBonus: 0.10 },
  },
  {
    id: 'qinggang_sword', name: '青釭劍', icon: '💎', rarity: 'epic',
    desc: '破甲 +24%、暴擊 +10%、傷害 +10%',
    dropBosses: ['boss_cao_chun', 'boss_cao_cao'],
    stats: { armorShredBonus: 0.24, critBonus: 0.10, dmgMult: 1.10 },
  },
  {
    id: 'ancient_blade', name: '古錠刀', icon: '🔪', rarity: 'rare',
    desc: '傷害 +15%、暴擊 +8%',
    dropBosses: ['boss_cai_mao', 'boss_hua_xiong'],
    stats: { dmgMult: 1.15, critBonus: 0.08 },
  },
  {
    id: 'iron_halberd', name: '雙鐵戟', icon: '🪓', rarity: 'rare',
    desc: '生命 +18%、阻擋 +1',
    dropBosses: ['boss_hua_xiong', 'boss_xiahou_dun'],
    stats: { hpMult: 1.18, blockBonus: 1 },
  },
  {
    id: 'crane_fan', name: '羽扇綸巾', icon: '🪶', rarity: 'epic',
    desc: '回怒 +22%、射程 +14%、範圍 +14',
    dropBosses: ['boss_cai_mao', 'boss_deng_ai'],
    stats: { rageMult: 1.22, rangeMult: 1.14, aoeBonus: 14 },
  },
  {
    id: 'phoenix_qin', name: '焦尾古琴', icon: '🎶', rarity: 'rare',
    desc: '射程 +14%、回怒 +16%',
    dropBosses: ['boss_cai_mao', 'boss_cao_cao'],
    stats: { rangeMult: 1.14, rageMult: 1.16 },
  },
  {
    id: 'fire_oil_jar', name: '赤壁火油葫蘆', icon: '🔥', rarity: 'rare',
    desc: '火燒傷害 +35%、範圍 +16',
    dropBosses: ['boss_cai_mao'],
    stats: { burnMult: 1.35, aoeBonus: 16 },
  },
  {
    id: 'tiger_tally', name: '虎豹兵符', icon: '🐯', rarity: 'epic',
    desc: '猛將生命 +22%、阻擋 +1、攻速 +12%',
    dropBosses: ['boss_cao_chun'],
    stats: { hpMult: 1.22, blockBonus: 1, rateMult: 1.12 },
  },
  {
    id: 'golden_bow', name: '落日寶弓', icon: '🏹', rarity: 'rare',
    desc: '射程 +15%、暴擊 +12%',
    dropBosses: ['boss_hua_xiong', 'boss_deng_ai'],
    stats: { rangeMult: 1.15, critBonus: 0.12 },
  },
  {
    id: 'seven_star_lamp', name: '七星續命燈', icon: '🪔', rarity: 'legendary',
    desc: '回怒 +28%、生命 +24%、傷害 +16%',
    dropBosses: ['boss_sima_yi'],
    stats: { rageMult: 1.28, hpMult: 1.24, dmgMult: 1.16 },
  },
];

// 20 張局內竹簡天命詔書（三選一 Roguelike）
export const DECREES = [
  {
    id: 'decree_war_chest', name: '開倉犒軍', icon: '💰', rarity: 'common', tag: '經濟',
    desc: '立即獲得 180 軍餉，且每波額外利息 +3%',
    effect: { goldBonus: 180, interestBonus: 0.03 },
  },
  {
    id: 'decree_tuntian', name: '屯田興農', icon: '🌾', rarity: 'rare', tag: '經濟',
    desc: '所有軍糧屯田所每波收益 +40%，並立即獲 90 軍餉',
    effect: { granaryMult: 0.40, goldBonus: 90 },
  },
  {
    id: 'decree_iron_wall', name: '重盾鐵壁', icon: '🛡️', rarity: 'rare', tag: '猛將',
    desc: '所有猛將阻擋數 +1、最大生命 +25%',
    effect: { blockBonus: 1, vanguardHpMult: 0.25 },
  },
  {
    id: 'decree_berserk_rage', name: '破釜沉舟', icon: '🥁', rarity: 'epic', tag: '猛將',
    desc: '猛將回怒速度 +40%，傷害 +18%',
    effect: { vanguardRageMult: 0.40, dmgMult: 0.18 },
  },
  {
    id: 'decree_fire_chain', name: '火燒連營', icon: '🔥', rarity: 'epic', tag: '火攻',
    desc: '灼燒傷害 +45%，灼燒目標陣亡時引爆周圍敵軍',
    effect: { burnMult: 0.45, fireChain: 1 },
  },
  {
    id: 'decree_thunder_bounce', name: '九天落雷', icon: '⚡', rarity: 'epic', tag: '法術',
    desc: '連鎖雷電額外彈跳 +2 目標，傷害 +16%',
    effect: { lightningBounce: 2, dmgMult: 0.16 },
  },
  {
    id: 'decree_crit_execute', name: '絕殺令', icon: '💀', rarity: 'legendary', tag: '輸出',
    desc: '全體暴擊率 +12%，對 12% 血下非 BOSS 敵軍直接處決',
    effect: { critBonus: 0.12, executeThreshold: 0.12 },
  },
  {
    id: 'decree_armor_shred', name: '破甲重箭', icon: '🎯', rarity: 'rare', tag: '輸出',
    desc: '全體武將附帶破甲 +15%，傷害 +10%',
    effect: { armorShredBonus: 0.15, dmgMult: 0.10 },
  },
  {
    id: 'decree_rapid_drum', name: '急戰連鼓', icon: '🥁', rarity: 'rare', tag: '攻速',
    desc: '全體武將攻擊速度 +16%',
    effect: { rateMult: 0.16 },
  },
  {
    id: 'decree_stratagem_cdr', name: '錦囊妙計', icon: '🪭', rarity: 'rare', tag: '計策',
    desc: '所有主動計策冷卻時間 -25%',
    effect: { stratagemCdMult: -0.25 },
  },
  {
    id: 'decree_city_repair', name: '修築城垣', icon: '🏯', rarity: 'common', tag: '生存',
    desc: '立即回復 5 點城防生命，並獲得 100 軍餉',
    effect: { livesHeal: 5, goldBonus: 100 },
  },
  {
    id: 'decree_far_sight', name: '登高望遠', icon: '👁️', rarity: 'common', tag: '射程',
    desc: '全體武將射程 +14%',
    effect: { rangeMult: 0.14 },
  },
  {
    id: 'decree_boss_hunter', name: '斬將奪旗', icon: '🏴', rarity: 'epic', tag: '首領',
    desc: '對精英與 BOSS 首領傷害 +30%',
    effect: { bossDmgMult: 0.30 },
  },
  {
    id: 'decree_frost_bite', name: '凜冬霜陣', icon: '❄️', rarity: 'rare', tag: '控場',
    desc: '緩速效果 +15%，全體暴擊率 +6%',
    effect: { slowBonus: 0.15, critBonus: 0.06 },
  },
  {
    id: 'decree_poison_plague', name: '瘴毒瀰漫', icon: '☠️', rarity: 'rare', tag: '毒術',
    desc: '劇毒持續傷害 +50%，範圍半徑 +16',
    effect: { poisonMult: 0.50, aoeBonus: 16 },
  },
  {
    id: 'decree_heavy_mortar', name: '連珠砲陣', icon: '💣', rarity: 'epic', tag: '範圍',
    desc: '範圍攻擊爆炸半徑 +28，傷害 +14%',
    effect: { aoeBonus: 28, dmgMult: 0.14 },
  },
  {
    id: 'decree_gold_rain', name: '劫糧分賞', icon: '🪙', rarity: 'common', tag: '經濟',
    desc: '立即獲得 240 軍餉，但僅此一次',
    effect: { goldBonus: 240 },
  },
  {
    id: 'decree_imperial_banner', name: '天子旌旗', icon: '🚩', rarity: 'legendary', tag: '全域',
    desc: '全體傷害 +22%、攻速 +12%、回怒 +20%',
    effect: { dmgMult: 0.22, rateMult: 0.12, vanguardRageMult: 0.20 },
  },
  {
    id: 'decree_interest_boom', name: '富國利民', icon: '📈', rarity: 'rare', tag: '經濟',
    desc: '每波額外利息 +5%，軍糧屯田所收益 +20%',
    effect: { interestBonus: 0.05, granaryMult: 0.20 },
  },
  {
    id: 'decree_quick_march', name: '兵貴神速', icon: '⚡', rarity: 'rare', tag: '計策',
    desc: '計策冷卻 -15%、全軍攻速 +12%、回怒 +15%',
    effect: { stratagemCdMult: -0.15, rateMult: 0.12, vanguardRageMult: 0.15 },
  },
];

// 4 大史實試煉詞綴（綁定 4 張戰役地圖）
export const TRIALS = [
  {
    id: 'trial_hulao_heroes',
    mapId: 'hulao_pass',
    name: '猛將無雙虎牢',
    desc: '僅限蜀漢／群雄陣營出戰，考驗虎牢關正面強攻與破甲！',
    allowedFactions: ['shu', 'qun'],
    rewardTreasureId: 'sky_piercer',
    meritBonus: 180,
  },
  {
    id: 'trial_changban_shu',
    mapId: 'changban',
    name: '蜀漢限定長坂坡',
    desc: '僅限蜀漢名將出戰，再現當陽橋畔孤軍護主傳奇！',
    allowedFactions: ['shu'],
    rewardTreasureId: 'silver_spear',
    meritBonus: 200,
  },
  {
    id: 'trial_chibi_fire',
    mapId: 'chibi',
    name: '火攻試煉赤壁',
    desc: '僅限東吳／蜀漢聯盟出戰，藉東南風火燒曹軍連環船！',
    allowedFactions: ['wu', 'shu'],
    rewardTreasureId: 'sunzi_art',
    meritBonus: 220,
  },
  {
    id: 'trial_wuzhang_intellect',
    mapId: 'wuzhang',
    name: '孤城智略五丈原',
    desc: '僅限蜀漢／曹魏名將出戰，點亮七星燈與司馬懿決死對弈！',
    allowedFactions: ['shu', 'wei'],
    rewardTreasureId: 'seven_star_lamp',
    meritBonus: 260,
  },
];

const SAVE_KEY_V2 = 'tk_td_save_v2';
const SAVE_KEY_V1 = 'tk_td_save_v1';

// 安全讀寫 localStorage（無瀏覽器環境時自動退回記憶體存檔）
const memoryStore = {};
function storageGet(key) {
  try {
    if (typeof localStorage !== 'undefined' && localStorage) {
      return localStorage.getItem(key);
    }
  } catch {}
  return Object.prototype.hasOwnProperty.call(memoryStore, key) ? memoryStore[key] : null;
}
function storageSet(key, val) {
  try {
    if (typeof localStorage !== 'undefined' && localStorage) {
      localStorage.setItem(key, val);
      return;
    }
  } catch {}
  memoryStore[key] = val;
}

function createDefaultState() {
  return {
    squad: [...STARTER_GENERALS],
    unlockedGenerals: [...STARTER_GENERALS],
    sandboxAllUnlocked: false,
    heroId: 'zhao_yun',
    merit: 0,
    taixueLevels: {},
    ownedTreasures: [],
    equippedTreasures: {},
    records: {},
    endlessBest: {},
    coverIdx: 0,
    diffId: 'normal',
  };
}

function normalizeState(raw) {
  const def = createDefaultState();
  if (!raw || typeof raw !== 'object') return def;

  const unlockedSet = new Set(STARTER_GENERALS);
  if (Array.isArray(raw.unlockedGenerals)) {
    for (const id of raw.unlockedGenerals) {
      if (GENERAL_MAP[id]) unlockedSet.add(id);
    }
  }

  const sandboxAllUnlocked = Boolean(raw.sandboxAllUnlocked);
  let heroId = typeof raw.heroId === 'string' && GENERAL_MAP[raw.heroId] ? raw.heroId : 'zhao_yun';
  if (!sandboxAllUnlocked && !unlockedSet.has(heroId)) {
    heroId = unlockedSet.has('zhao_yun') ? 'zhao_yun' : ([...unlockedSet][0] || 'zhao_yun');
  }

  const squad = Array.isArray(raw.squad) && raw.squad.length > 0
    ? raw.squad.filter((id) => GENERAL_MAP[id]).slice(0, 12)
    : [...STARTER_GENERALS];

  const taixueLevels = {};
  if (raw.taixueLevels && typeof raw.taixueLevels === 'object') {
    for (const node of TAIXUE_NODES) {
      const lv = Number(raw.taixueLevels[node.id] || 0);
      if (lv > 0) taixueLevels[node.id] = Math.min(node.maxLv, Math.floor(lv));
    }
  }

  const treasureIds = new Set(TREASURES.map((t) => t.id));
  const ownedTreasures = Array.isArray(raw.ownedTreasures)
    ? [...new Set(raw.ownedTreasures.filter((id) => treasureIds.has(id)))]
    : [];

  const ownedSet = new Set(ownedTreasures);
  const equippedTreasures = {};
  if (raw.equippedTreasures && typeof raw.equippedTreasures === 'object') {
    const usedTr = new Set();
    for (const [genId, trId] of Object.entries(raw.equippedTreasures)) {
      if (GENERAL_MAP[genId] && ownedSet.has(trId) && !usedTr.has(trId)) {
        equippedTreasures[genId] = trId;
        usedTr.add(trId);
      }
    }
  }

  return {
    squad: squad.length > 0 ? squad : [...STARTER_GENERALS],
    unlockedGenerals: [...unlockedSet],
    sandboxAllUnlocked,
    heroId,
    merit: Math.max(0, Math.floor(Number(raw.merit || 0))),
    taixueLevels,
    ownedTreasures,
    equippedTreasures,
    records: raw.records && typeof raw.records === 'object' ? { ...raw.records } : {},
    endlessBest: raw.endlessBest && typeof raw.endlessBest === 'object' ? { ...raw.endlessBest } : {},
    coverIdx: typeof raw.coverIdx === 'number' && Number.isFinite(raw.coverIdx) ? Math.max(0, Math.floor(raw.coverIdx)) : 0,
    diffId: typeof raw.diffId === 'string' ? raw.diffId : 'normal',
  };
}

export const SaveManager = {
  SAVE_KEY: SAVE_KEY_V2,
  LEGACY_KEY: SAVE_KEY_V1,

  load() {
    try {
      const rawV2 = storageGet(SAVE_KEY_V2);
      if (rawV2) {
        return normalizeState(JSON.parse(rawV2));
      }
      const rawV1 = storageGet(SAVE_KEY_V1);
      if (rawV1) {
        const migrated = normalizeState(JSON.parse(rawV1));
        this.save(migrated);
        return migrated;
      }
    } catch {}
    return createDefaultState();
  },

  save(state) {
    const clean = normalizeState(state);
    try {
      storageSet(SAVE_KEY_V2, JSON.stringify(clean));
    } catch {}
    return clean;
  },

  unlockGeneral(state, id) {
    const gen = GENERAL_MAP[id];
    if (!gen) return { ok: false, reason: '查無此武將', state };
    if (!Array.isArray(state.unlockedGenerals)) state.unlockedGenerals = [...STARTER_GENERALS];
    if (state.unlockedGenerals.includes(id)) return { ok: true, alreadyUnlocked: true, cost: 0, state };
    const cost = Math.max(0, Number(gen.recruitCost || 0));
    if ((state.merit || 0) < cost) {
      return { ok: false, reason: `戰功不足（需要 ${cost}）`, cost, state };
    }
    state.merit -= cost;
    state.unlockedGenerals.push(id);
    this.save(state);
    return { ok: true, cost, state };
  },

  setHero(state, genId) {
    if (!state || typeof state !== 'object') return { ok: false, reason: '存檔狀態異常', state };
    if (!GENERAL_MAP[genId]) return { ok: false, reason: '查無此武將', state };
    const unlocked = Array.isArray(state.unlockedGenerals) ? state.unlockedGenerals : STARTER_GENERALS;
    if (!state.sandboxAllUnlocked && !unlocked.includes(genId)) {
      return { ok: false, reason: '尚未招募此武將', state };
    }
    state.heroId = genId;
    this.save(state);
    return { ok: true, heroId: genId, state };
  },

  equipTreasure(state, genId, trId) {
    if (!GENERAL_MAP[genId]) return { ok: false, reason: '查無此武將', state };
    if (!state.equippedTreasures || typeof state.equippedTreasures !== 'object') {
      state.equippedTreasures = {};
    }
    if (!trId) {
      delete state.equippedTreasures[genId];
      this.save(state);
      return { ok: true, state };
    }
    const owned = Array.isArray(state.ownedTreasures) ? state.ownedTreasures : [];
    if (!owned.includes(trId)) {
      return { ok: false, reason: '尚未擁有此寶物', state };
    }
    // 一件寶物同時只能裝備在一位武將身上（自動自原持有者卸下）
    for (const [holder, equipped] of Object.entries(state.equippedTreasures)) {
      if (equipped === trId) delete state.equippedTreasures[holder];
    }
    state.equippedTreasures[genId] = trId;
    this.save(state);
    return { ok: true, state };
  },

  upgradeTaixue(state, nodeId) {
    const node = TAIXUE_NODES.find((n) => n.id === nodeId);
    if (!node) return { ok: false, reason: '查無此兵法節點', state };
    if (!state.taixueLevels || typeof state.taixueLevels !== 'object') state.taixueLevels = {};
    const curLv = Math.floor(Number(state.taixueLevels[nodeId] || 0));
    if (curLv >= node.maxLv) return { ok: false, reason: '已達最高等級', level: curLv, state };
    const cost = node.baseCost + curLv * node.costStep;
    if ((state.merit || 0) < cost) {
      return { ok: false, reason: `戰功不足（需要 ${cost}）`, cost, level: curLv, state };
    }
    state.merit -= cost;
    state.taixueLevels[nodeId] = curLv + 1;
    this.save(state);
    return { ok: true, cost, level: curLv + 1, state };
  },

  recordClear(state, result) {
    if (!result || typeof result !== 'object') return { state, newlyUnlocked: [], newlyDroppedTreasure: null };
    const meritEarned = Math.max(0, Math.floor(Number(result.meritEarned || 0)));
    state.merit = Math.max(0, Math.floor(Number(state.merit || 0))) + meritEarned;

    const mapId = result.map?.id || result.mapId;
    const diffId = result.difficulty?.id || result.diffId || 'normal';

    if (result.isEndless) {
      if (mapId) {
        if (!state.endlessBest) state.endlessBest = {};
        const prev = Number(state.endlessBest[mapId] || 0);
        state.endlessBest[mapId] = Math.max(prev, Math.floor(Number(result.wave || 0)));
      }
    } else if (mapId && Number(result.stars || 0) > 0) {
      if (!state.records) state.records = {};
      const key = `${mapId}_${diffId}`;
      state.records[key] = Math.max(Number(state.records[key] || 0), Math.floor(Number(result.stars)));
    }

    if (!Array.isArray(state.unlockedGenerals)) state.unlockedGenerals = [...STARTER_GENERALS];
    const newlyUnlocked = [];
    if (Array.isArray(result.capturedGenerals)) {
      for (const item of result.capturedGenerals) {
        const gid = typeof item === 'string' ? item : item?.id;
        if (gid && GENERAL_MAP[gid] && !state.unlockedGenerals.includes(gid)) {
          state.unlockedGenerals.push(gid);
          newlyUnlocked.push(gid);
        }
      }
    }

    if (!Array.isArray(state.ownedTreasures)) state.ownedTreasures = [];
    let newlyDroppedTreasure = null;
    if (result.droppedTreasure) {
      const tid = typeof result.droppedTreasure === 'string' ? result.droppedTreasure : result.droppedTreasure?.id;
      const valid = TREASURES.some((t) => t.id === tid);
      if (tid && valid && !state.ownedTreasures.includes(tid)) {
        state.ownedTreasures.push(tid);
        newlyDroppedTreasure = tid;
      }
    }

    this.save(state);
    return { state, newlyUnlocked, newlyDroppedTreasure };
  },
};

/**
 * 計算太學兵法提供的局外永久數值加成（供 GameEngine 與 UI 共用）
 * @param {object} saveState
 */
export function computeMetaModifiers(saveState) {
  const levels = saveState?.taixueLevels || {};
  const mods = {
    startGoldBonus: 0,
    interestBonus: 0,
    vanguardHpMult: 1,
    vanguardRespawnMult: 1,
    archerCritBonus: 0,
    strategistDmgMult: 1,
    siegeAoeMult: 1,
    stratagemCdMult: 1,
    dmgMult: 1,
    rateMult: 1,
    rageMult: 1,
    meritMult: 1,
    livesBonus: 0,
  };

  for (const node of TAIXUE_NODES) {
    const lv = Math.max(0, Math.min(node.maxLv, Math.floor(Number(levels[node.id] || 0))));
    if (lv <= 0) continue;
    if (Object.prototype.hasOwnProperty.call(mods, node.modKey)) {
      mods[node.modKey] += node.perLv * lv;
    }
  }

  mods.vanguardRespawnMult = Math.max(0.45, Number(mods.vanguardRespawnMult.toFixed(4)));
  mods.stratagemCdMult = Math.max(0.50, Number(mods.stratagemCdMult.toFixed(4)));
  return mods;
}
