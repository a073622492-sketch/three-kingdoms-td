// 熱插拔關卡登錄表與波次生成器（v2.0）
import { hulaoPass } from './hulao_pass.js';
import { changban } from './changban.js';
import { chibi } from './chibi.js';
import { wuzhang } from './wuzhang.js';

export const DIFFICULTIES = [
  { id: 'easy',    name: '簡單',     waves: 6,   hpMult: 1.42, atkMult: 1.40, spdMult: 1.08, goldMult: 0.94, color: '#68d391', desc: '強襲開局（原困難+）・考驗陣型搭配' },
  { id: 'normal',  name: '一般',     waves: 10,  hpMult: 1.90, atkMult: 1.85, spdMult: 1.14, goldMult: 0.88, color: '#63b3ed', desc: '硬核戰役（原地獄+）・含精英狂潮與雙首領' },
  { id: 'hard',    name: '困難',     waves: 14,  hpMult: 2.60, atkMult: 2.40, spdMult: 1.20, goldMult: 0.82, color: '#f6ad55', desc: '修羅防線・高壓重騎與多路合圍' },
  { id: 'hell',    name: '地獄',     waves: 18,  hpMult: 3.60, atkMult: 3.20, spdMult: 1.27, goldMult: 0.76, color: '#fc8181', desc: '煉獄絕境・極限數值與強化雙首領' },
  { id: 'endless', name: '無盡血戰', waves: 999, hpMult: 1.95, atkMult: 1.90, spdMult: 1.14, goldMult: 0.85, isEndless: true, color: '#e9c46a', desc: '地獄級開局・波次加速攀升與輪替雙首領' },
];

export const MAPS = [
  hulaoPass,
  changban,
  chibi,
  wuzhang,
];

const ALL_BOSS_IDS = [
  'boss_hua_xiong',
  'boss_lu_bu',
  'boss_xiahou_dun',
  'boss_cao_chun',
  'boss_cai_mao',
  'boss_cao_cao',
  'boss_deng_ai',
  'boss_sima_yi',
];

// 各戰役主題敵軍池與波次情報
const MAP_THEMES = {
  hulao_pass: {
    early: ['infantry', 'shield', 'archer', 'cavalry'],
    mid:   ['shield', 'cavalry', 'healer', 'assassin', 'brute', 'flag_bearer', 'nanman_warrior'],
    late:  ['iron_cavalry', 'brute', 'ram', 'female_commander', 'flag_bearer', 'shadow_assassin', 'yellow_priestess', 'elephant', 'rattan_armor'],
    midBossTitle: '溫酒陣前・華雄挑戰',
    midBossHint:  '華雄揮刀破甲，切勿讓單一猛將硬扛；建議搭配治療或高台集火！',
    finalTitle:   '飛將降世・魔神呂布',
    finalHint:    '呂布赤兔衝鋒將震暈近戰猛將，備好控場武將與八卦陣攔截！',
    waveHints: {
      default: '善用城牆高台(wall)射程加成建立交叉火力。',
      cavalry: '騎兵高速突進，關前哨台猛將與神射可有效截停。',
      shield:  '盾兵物防偏高，改用謀士法術或破甲技能應對。',
    },
  },
  changban: {
    early: ['infantry', 'cavalry', 'archer', 'assassin'],
    mid:   ['cavalry', 'iron_cavalry', 'assassin', 'shadow_assassin', 'flag_bearer', 'shield', 'healer'],
    late:  ['iron_cavalry', 'shadow_assassin', 'female_commander', 'cavalry', 'brute', 'flag_bearer', 'ram', 'yellow_priestess', 'elephant'],
    midBossTitle: '獨眼猛將・夏侯惇追擊',
    midBossHint:  '夏侯惇護盾反震極硬，集中於當陽橋頭範圍發揮猛將減傷與阻擋優勢！',
    finalTitle:   '虎豹天下・曹純總攻',
    finalHint:    '曹純將召喚虎豹精騎突襲，橋頭務必留足阻擋並預留範圍無雙清場！',
    waveHints: {
      default: '當陽橋頭範圍內猛將阻擋 +2、減傷 +30%、回怒 +45%。',
      cavalry: '山道髮夾彎適合砲灰／範圍技；重騎務必在橋頭堵截。',
      assassin: '影刺客移動迅速，留意後排是否需要神射補刀。',
    },
  },
  chibi: {
    early: ['infantry', 'archer', 'nanman_warrior', 'rattan_armor'],
    mid:   ['rattan_armor', 'yellow_priestess', 'nanman_warrior', 'shaman', 'healer', 'shield', 'assassin'],
    late:  ['rattan_armor', 'yellow_priestess', 'female_commander', 'shaman', 'shadow_assassin', 'elephant', 'flag_bearer', 'iron_cavalry', 'ram'],
    midBossTitle: '荊州水督・蔡瑁壓境',
    midBossHint:  '蔡瑁鐵索水陣會強化鄰近敵軍雙防，趁東南風起引爆火船破陣！',
    finalTitle:   '橫槊賦詩・魏武帝親征',
    finalHint:    '曹操號令全軍獲護盾並加速！抓住東南風 7 秒窗口，傾瀉火攻與爆發技！',
    waveHints: {
      default: '每 22 秒東風起（火傷 +45%），灼燒死亡將引爆連鎖火勢！',
      rattan_armor: '藤甲軍極懼火攻（240% 傷害），火將與火攻計可瞬間清盤！',
      yellow_priestess: '黃巾妖道與薩滿會持續強化或治療，建議切換「道士優先」集火。',
    },
  },
  wuzhang: {
    early: ['infantry', 'shield', 'archer', 'healer'],
    mid:   ['shield', 'healer', 'shaman', 'flag_bearer', 'yellow_priestess', 'rattan_armor', 'cavalry'],
    late:  ['ram', 'elephant', 'iron_cavalry', 'shaman', 'yellow_priestess', 'brute', 'female_commander', 'shadow_assassin', 'rattan_armor'],
    midBossTitle: '奇襲暗度・鄧艾逼壇',
    midBossHint:  '鄧艾會投擲巨石封印我軍武將！看到巨石密封務必立即點擊塔位擊碎解封！',
    finalTitle:   '冢虎出山・鬼謀司馬懿',
    finalHint:    '司馬懿黑霧將封鎖最高輸出武將，立即連續點擊受封塔位驅霧，並守住七星燈壇！',
    waveHints: {
      default: '將敵軍阻擋於八卦壇外圍，星燈滿能將降下北斗天雷並縮短冷卻！',
      healer:  '軍醫與薩滿會互相抬血，優先切「道士優先」集火斷補。',
      ram:     '衝車與戰象耗費 3 格阻擋，善用橋外空間與法術／破甲斬殺。',
    },
  },
};

const ENEMY_LABELS = {
  infantry: '步卒',
  shield: '重盾兵',
  cavalry: '輕騎兵',
  archer: '弓箭手',
  healer: '隨軍醫',
  assassin: '死士刺客',
  ram: '攻城衝車',
  gold_cart: '運金糧車',
  iron_cavalry: '重裝鐵騎',
  flag_bearer: '督戰旗手',
  brute: '蠻力力士',
  shaman: '巫祝薩滿',
  rattan_armor: '藤甲兵',
  elephant: '南蠻戰象',
  nanman_warrior: '南蠻勇士',
  shadow_assassin: '夜影刺客',
  yellow_priestess: '黃巾妖道',
  female_commander: '女將親衛',
  sky_scout: '天燈奇兵',
};

const DEFAULT_INTERVAL = {
  infantry: 0.85,
  shield: 1.05,
  cavalry: 0.72,
  archer: 0.90,
  healer: 1.50,
  assassin: 0.65,
  ram: 2.60,
  gold_cart: 2.10,
  iron_cavalry: 1.05,
  flag_bearer: 2.00,
  brute: 1.35,
  shaman: 1.65,
  rattan_armor: 0.95,
  elephant: 3.10,
  nanman_warrior: 0.90,
  shadow_assassin: 0.70,
  yellow_priestess: 1.75,
  female_commander: 1.45,
  sky_scout: 0.92,
};

const MIN_SPAWN_INTERVAL = 0.35;

const DIFF_INTERVAL_MULT = {
  easy: 0.94,
  normal: 0.86,
  hard: 0.78,
  hell: 0.70,
  endless: 0.86,
};

function scaledInterval(type, mult = 1, baseOverride = null) {
  const base = baseOverride ?? DEFAULT_INTERVAL[type] ?? 0.95;
  return Number(Math.max(MIN_SPAWN_INTERVAL, base * mult).toFixed(2));
}

function getTheme(map) {
  return MAP_THEMES[map.id] || MAP_THEMES.hulao_pass;
}

function getBossIds(map) {
  if (Array.isArray(map.bossIds) && map.bossIds.length >= 2) return map.bossIds;
  return ['boss_hua_xiong', 'boss_lu_bu'];
}

function normalizePath(map, pathIdx) {
  const len = Math.max(1, map.paths?.length || 1);
  return ((pathIdx % len) + len) % len;
}

function makeGroup(map, type, count, interval, path, delay = 0) {
  return {
    type,
    count: Math.max(1, Math.round(count)),
    interval: Number(Math.max(MIN_SPAWN_INTERVAL, interval ?? DEFAULT_INTERVAL[type] ?? 0.95).toFixed(2)),
    path: normalizePath(map, path),
    delay: Number(Math.max(0, delay).toFixed(2)),
  };
}

function aggregatePreview(groups) {
  const out = [];
  const seen = new Map();
  for (const g of groups) {
    const key = `${g.path}:${g.type}`;
    if (seen.has(key)) {
      seen.get(key).count += g.count;
    } else {
      const entry = { type: g.type, count: g.count, path: g.path };
      seen.set(key, entry);
      out.push(entry);
    }
  }
  return out;
}

function pickFromPool(pool, seed, offset) {
  return pool[(seed * 3 + offset * 2) % pool.length];
}

function countScale(type, baseCount, mult = 1) {
  let factor = 0.72;
  if (type === 'ram' || type === 'elephant') factor = 0.24;
  else if (type === 'iron_cavalry' || type === 'brute' || type === 'female_commander') factor = 0.44;
  else if (type === 'healer' || type === 'shaman' || type === 'flag_bearer' || type === 'yellow_priestess') factor = 0.30;
  else if (type === 'sky_scout') factor = 0.36;
  else if (type === 'cavalry' || type === 'assassin' || type === 'shadow_assassin') factor = 0.62;
  const maxCap = (type === 'ram' || type === 'elephant') ? 8 : type === 'sky_scout' ? 12 : 32;
  return Math.min(maxCap, Math.max(type === 'ram' || type === 'elephant' ? 1 : 2, Math.round(baseCount * factor * mult)));
}

function buildHintForTypes(theme, types, waveNum) {
  const hasSky = types.includes('sky_scout');
  let baseHint = theme.waveHints.default;
  if (types.includes('rattan_armor') && theme.waveHints.rattan_armor) baseHint = theme.waveHints.rattan_armor;
  else if ((types.includes('yellow_priestess') || types.includes('shaman')) && theme.waveHints.yellow_priestess) baseHint = theme.waveHints.yellow_priestess;
  else if (types.includes('ram') && theme.waveHints.ram) baseHint = theme.waveHints.ram;
  else if (types.includes('healer') && theme.waveHints.healer) baseHint = theme.waveHints.healer;
  else if ((types.includes('shadow_assassin') || types.includes('assassin')) && theme.waveHints.assassin) baseHint = theme.waveHints.assassin;
  else if ((types.includes('cavalry') || types.includes('iron_cavalry')) && theme.waveHints.cavalry) baseHint = theme.waveHints.cavalry;
  else if (types.includes('shield') && theme.waveHints.shield) baseHint = theme.waveHints.shield;
  else if (waveNum % 4 === 0) baseHint = '運金糧車登場！擊破可獲高額軍餉與額外利息滾存。';

  if (hasSky) {
    if (waveNum === 4) {
      return '空中天燈奇兵來襲！請部署箭樓／法壇／投矛義兵防空攔截。';
    }
    return `空中天燈奇兵來襲！${baseHint}`;
  }
  return baseHint;
}

function buildTitleFromTypes(waveNum, g1, g2, isGold = false) {
  if (isGold) return `第 ${waveNum} 波・糧車輜重突襲`;
  const n1 = ENEMY_LABELS[g1] || '精銳';
  const n2 = g2 && g2 !== g1 ? `＆${ENEMY_LABELS[g2] || '援軍'}` : '急襲';
  return `第 ${waveNum} 波・${n1}${n2}`;
}

/**
 * 無盡血戰單波生成器（供第 1..∞ 波動態生成）
 */
export function generateEndlessWave(map, waveNum) {
  const w = Math.max(1, Math.floor(waveNum));
  const theme = getTheme(map);
  const [midBossId, finalBossId] = getBossIds(map);
  const groups = [];
  const baseCount = Math.round(11 + w * 2.6);
  const waveBoost = w >= 4 ? 1.12 : 1;
  const intervalMult = Math.max(0.45, 0.88 - (w - 1) * 0.02);
  const isBoss = w % 5 === 0;
  const cycle = Math.floor((w - 1) / 5);

  let title;
  let hint;

  if (isBoss) {
    // 每 5 波交替鎮關雙首領；第 10 波起全面雙首領＋重裝攻城／妖道協同
    let bossId;
    if (w % 10 === 5) bossId = midBossId;
    else if (w % 10 === 0) bossId = finalBossId;
    else bossId = ALL_BOSS_IDS[(cycle + w) % ALL_BOSS_IDS.length];

    if (w >= 15 && w % 10 === 0) {
      bossId = ALL_BOSS_IDS[cycle % ALL_BOSS_IDS.length];
    }

    const esc1 = pickFromPool(theme.late, w, 0);
    const esc2 = pickFromPool(theme.mid, w, 1);
    groups.push(makeGroup(map, esc1, Math.round(countScale(esc1, baseCount, 0.90) * waveBoost), scaledInterval(esc1, intervalMult), 0, 0));
    groups.push(makeGroup(map, esc2, Math.round(countScale(esc2, baseCount, 0.70) * waveBoost), scaledInterval(esc2, intervalMult), 1, 0.9));
    groups.push(makeGroup(map, bossId, w >= 20 && w % 10 === 0 ? 2 : 1, scaledInterval(bossId, intervalMult, 5.2), 0, 2.2));

    if (w >= 10) {
      let sideBoss = w % 10 === 0 ? midBossId : ALL_BOSS_IDS[(cycle + 3) % ALL_BOSS_IDS.length];
      if (sideBoss === bossId) {
        sideBoss = ALL_BOSS_IDS[(ALL_BOSS_IDS.indexOf(bossId) + 1) % ALL_BOSS_IDS.length];
      }
      const heavyPrimary = map.id === 'wuzhang' ? 'ram' : 'elephant';
      const heavySecondary = map.id === 'wuzhang' ? 'elephant' : 'ram';
      groups.push(makeGroup(map, heavyPrimary, Math.round(Math.min(4, 1 + Math.floor(w / 10)) * waveBoost), scaledInterval(heavyPrimary, intervalMult), 0, 1.8));
      if (w >= 15) {
        groups.push(makeGroup(map, heavySecondary, Math.round(Math.min(4, 1 + Math.floor((w - 10) / 10)) * waveBoost), scaledInterval(heavySecondary, intervalMult), 1, 2.8));
      }
      groups.push(makeGroup(map, 'yellow_priestess', Math.round(Math.min(4, 2 + Math.floor(w / 10)) * waveBoost), scaledInterval('yellow_priestess', intervalMult), 1, 1.6));
      groups.push(makeGroup(map, 'flag_bearer', Math.round(2 * waveBoost), scaledInterval('flag_bearer', intervalMult), 0, 2.0));
      groups.push(makeGroup(map, 'sky_scout', Math.min(10, Math.round((2 + Math.floor(w / 5)) * waveBoost)), scaledInterval('sky_scout', intervalMult), 1, 2.4));
      groups.push(makeGroup(map, sideBoss, 1, scaledInterval(sideBoss, intervalMult, 4.4), 1, 3.6));
    } else {
      groups.push(makeGroup(map, 'flag_bearer', Math.round(2 * waveBoost), scaledInterval('flag_bearer', intervalMult), 1, 1.8));
      groups.push(makeGroup(map, 'sky_scout', Math.round(3 * waveBoost), scaledInterval('sky_scout', intervalMult), 1, 2.2));
    }

    title = w >= 10 ? `無盡第 ${w} 波・雙首領壓境` : `無盡第 ${w} 波・首領壓境`;
    hint = bossId === 'boss_sima_yi' || bossId === 'boss_deng_ai'
      ? '留意封印技能與空中天燈奇兵來襲！受封塔位可連續點擊強行擊碎解封！'
      : '無盡首領附帶強襲技能，且空中天燈奇兵來襲！務必備好防空與無雙連攜！';
  } else if (w === 1) {
    groups.push(makeGroup(map, 'infantry', 11, scaledInterval('infantry', intervalMult, 0.88), 0, 0));
    if (map.paths.length > 1) {
      groups.push(makeGroup(map, 'infantry', 7, scaledInterval('infantry', intervalMult, 0.92), 1, 1.0));
    } else {
      groups.push(makeGroup(map, 'archer', 6, scaledInterval('archer', intervalMult, 0.90), 0, 2.0));
    }
    title = '無盡第 1 波・先鋒試陣';
    hint = theme.waveHints.default;
  } else {
    const pool = w <= 3 ? theme.early : w <= 7 ? theme.mid : theme.late;
    const g1 = pickFromPool(pool, w, 0);
    let g2 = pickFromPool(pool, w, 1);
    if (g2 === g1) g2 = pickFromPool(theme.mid, w + 1, 2);

    groups.push(makeGroup(map, g1, Math.round(countScale(g1, baseCount, 0.98) * waveBoost), scaledInterval(g1, intervalMult), w % 2, 0));
    groups.push(makeGroup(map, g2, Math.round(countScale(g2, baseCount, 0.78) * waveBoost), scaledInterval(g2, intervalMult), w + 1, 1.2));

    if (w >= 5) {
      const g3 = pickFromPool(theme.late, w + 2, 3);
      groups.push(makeGroup(map, g3, Math.round(countScale(g3, baseCount, 0.50) * waveBoost), scaledInterval(g3, intervalMult), w, 2.6));
    }

    const hintTypes = [g1, g2];
    if (w >= 4) {
      const skyCount = Math.min(12, Math.max(2, Math.round((2 + Math.floor((w - 3) * 0.8)) * waveBoost)));
      groups.push(makeGroup(map, 'sky_scout', skyCount, scaledInterval('sky_scout', intervalMult), w % 2, 1.6));
      hintTypes.push('sky_scout');
    }

    if (w >= 10) {
      const heavy = map.id === 'chibi' ? 'elephant' : (w % 2 === 0 ? 'elephant' : 'ram');
      const escort = w % 2 === 0 ? 'yellow_priestess' : 'flag_bearer';
      groups.push(makeGroup(map, heavy, Math.round(Math.min(4, 1 + Math.floor((w - 8) / 6)) * waveBoost), scaledInterval(heavy, intervalMult), w % 2, 2.8));
      groups.push(makeGroup(map, escort, Math.round(2 * waveBoost), scaledInterval(escort, intervalMult), w + 1, 2.2));
    }

    const isGold = w % 4 === 0;
    if (isGold) {
      groups.push(makeGroup(map, 'gold_cart', Math.min(3, 1 + Math.floor(w / 10)), scaledInterval('gold_cart', intervalMult, 2.1), w % 2, 2.0));
    }

    title = buildTitleFromTypes(w, g1, g2, isGold).replace(`第 ${w} 波`, `無盡第 ${w} 波`);
    hint = buildHintForTypes(theme, hintTypes, w);
  }

  const decreeAfter = (w % 3 === 0) || isBoss;
  return {
    wave: w,
    title,
    hint,
    isBoss,
    decreeAfter,
    groups,
    preview: aggregatePreview(groups),
    rewardGold: Math.round((36 + w * 9) * 0.85),
    hpScale: Number((Math.pow(1.17, Math.min(w - 1, 14)) * (w > 15 ? Math.pow(1.19, w - 15) : 1) * 1.95).toFixed(3)),
    atkScale: Number((Math.pow(1.14, w - 1) * 1.90).toFixed(3)),
    spdScale: Number(Math.min(1.62, 1.12 + (w - 1) * 0.016).toFixed(3)),
  };
}

/**
 * 依據關卡與難度動態生成戰役波次（支援 19 種敵軍＋專屬雙首領＋無盡血戰）
 */
export function buildWavesForDifficulty(map, diff, trialId = null) {
  if (diff?.isEndless) {
    // 預先生成前 15 波供進度顯示；超過後引擎可直接呼叫 generateEndlessWave(map, w)
    const initial = [];
    for (let w = 1; w <= 15; w++) {
      initial.push(generateEndlessWave(map, w));
    }
    return initial;
  }

  const total = Math.max(1, diff?.waves || 10);
  const midBossWave = Math.floor(total * 0.5);
  const theme = getTheme(map);
  const [midBossId, finalBossId] = getBossIds(map);
  const intervalMult = DIFF_INTERVAL_MULT[diff?.id] ?? 0.94;
  const waves = [];

  for (let w = 1; w <= total; w++) {
    const p = w / total;
    const groups = [];
    const baseCount = Math.round(9 + w * 2.5);
    const waveBoost = w >= 4 ? 1.12 : 1;
    let title;
    let hint;

    const isMidBoss = w === midBossWave;
    const isFinalBoss = w === total;
    const isBoss = isMidBoss || isFinalBoss;

    if (w === 1) {
      groups.push(makeGroup(map, 'infantry', baseCount, scaledInterval('infantry', intervalMult, 0.90), 0, 0));
      if (map.paths.length > 1) {
        groups.push(makeGroup(map, 'infantry', Math.max(5, Math.floor(baseCount * 0.65)), scaledInterval('infantry', intervalMult, 0.98), 1, 1.1));
      } else {
        groups.push(makeGroup(map, 'infantry', Math.max(4, Math.floor(baseCount * 0.50)), scaledInterval('infantry', intervalMult, 0.92), 0, 2.8));
      }
      title = `第 1 波・先鋒開道`;
      hint = theme.waveHints.default;
    } else if (w === 2) {
      const opener = map.id === 'changban' ? 'cavalry' : map.id === 'chibi' ? 'nanman_warrior' : 'infantry';
      groups.push(makeGroup(map, opener, Math.max(7, Math.round(baseCount * 0.88)), scaledInterval(opener, intervalMult), 0, 0));
      groups.push(makeGroup(map, 'archer', Math.round(6 + w * 1.0), scaledInterval('archer', intervalMult, 0.88), 1, 0.8));
      title = buildTitleFromTypes(w, opener, 'archer');
      hint = buildHintForTypes(theme, [opener, 'archer'], w);
    } else if (isMidBoss) {
      const escort1 = map.id === 'chibi' ? 'rattan_armor' : map.id === 'changban' ? 'cavalry' : 'shield';
      const escort2 = map.id === 'chibi' ? 'yellow_priestess' : 'healer';
      const esc1Count = Math.round((6 + Math.floor(w * 0.6) + (diff.id === 'hell' ? 4 : diff.id === 'hard' ? 2 : 0)) * waveBoost);
      const esc2Count = Math.round((diff.id === 'hell' ? 5 : diff.id === 'hard' ? 4 : 3) * waveBoost);
      groups.push(makeGroup(map, escort1, esc1Count, scaledInterval(escort1, intervalMult), 0, 0));
      groups.push(makeGroup(map, escort2, esc2Count, scaledInterval(escort2, intervalMult), 1, 0.9));
      if (diff.id === 'hard' || diff.id === 'hell') {
        const heavy = map.id === 'wuzhang' ? 'ram' : 'elephant';
        groups.push(makeGroup(map, heavy, Math.round((diff.id === 'hell' ? 2 : 1) * waveBoost), scaledInterval(heavy, intervalMult), 0, 1.8));
        groups.push(makeGroup(map, 'flag_bearer', Math.round((diff.id === 'hell' ? 2 : 1) * waveBoost), scaledInterval('flag_bearer', intervalMult), 1, 1.6));
      }
      if (w >= 4) {
        const skyCount = Math.round((diff.id === 'hell' ? 4 : diff.id === 'hard' ? 3 : 2) * waveBoost);
        groups.push(makeGroup(map, 'sky_scout', skyCount, scaledInterval('sky_scout', intervalMult), 1, 2.0));
      }
      groups.push(makeGroup(map, midBossId, 1, scaledInterval(midBossId, intervalMult, 1.0), 0, 2.5));
      title = `第 ${w} 波・${theme.midBossTitle}`;
      hint = w >= 4 ? `${theme.midBossHint}（空中天燈奇兵來襲！）` : theme.midBossHint;
    } else if (isFinalBoss) {
      const vanguardType = map.id === 'chibi' ? 'rattan_armor' : 'iron_cavalry';
      const vanguardCount = Math.round((diff.id === 'hell' ? 9 : diff.id === 'hard' ? 7 : diff.id === 'normal' ? 6 : 4) * waveBoost);
      const supportType = map.id === 'wuzhang' ? 'shaman' : 'flag_bearer';
      const supportCount = Math.round((diff.id === 'hell' ? 4 : diff.id === 'hard' ? 3 : 2) * waveBoost);
      const priestCount = Math.round((diff.id === 'hell' ? 4 : diff.id === 'hard' ? 3 : 2) * waveBoost);
      const heavyPrimary = map.id === 'wuzhang' ? 'ram' : 'elephant';
      const heavySecondary = map.id === 'wuzhang' ? 'elephant' : 'ram';

      groups.push(makeGroup(map, vanguardType, vanguardCount, scaledInterval(vanguardType, intervalMult), 0, 0));
      groups.push(makeGroup(map, supportType, supportCount, scaledInterval(supportType, intervalMult, 2.0), 1, 1.0));
      groups.push(makeGroup(map, 'yellow_priestess', priestCount, scaledInterval('yellow_priestess', intervalMult, 2.0), 0, 1.8));
      groups.push(makeGroup(map, heavyPrimary, Math.round((diff.id === 'hell' ? 3 : diff.id === 'hard' ? 2 : 1) * waveBoost), scaledInterval(heavyPrimary, intervalMult), 1, 2.6));
      if (diff.id === 'hard' || diff.id === 'hell') {
        groups.push(makeGroup(map, heavySecondary, Math.round((diff.id === 'hell' ? 2 : 1) * waveBoost), scaledInterval(heavySecondary, intervalMult), 0, 3.4));
      }
      if (w >= 4) {
        const skyCount = Math.round((diff.id === 'hell' ? 5 : diff.id === 'hard' ? 4 : 3) * waveBoost);
        groups.push(makeGroup(map, 'sky_scout', skyCount, scaledInterval('sky_scout', intervalMult), 1, 2.8));
      }
      if (diff.id === 'hell' && map.id === 'hulao_pass') {
        groups.push(makeGroup(map, finalBossId, 2, scaledInterval(finalBossId, intervalMult, 6.2), 0, 3.0));
      } else {
        groups.push(makeGroup(map, finalBossId, 1, scaledInterval(finalBossId, intervalMult, 1.0), 0, 3.0));
        if (diff.id === 'hard' || diff.id === 'hell') {
          groups.push(makeGroup(map, midBossId, 1, scaledInterval(midBossId, intervalMult, 1.0), 1, 4.6));
        }
      }
      title = `第 ${w} 波・${theme.finalTitle}`;
      hint = w >= 4 ? `${theme.finalHint}（空中天燈奇兵來襲！）` : theme.finalHint;
    } else {
      let mainPool;
      if (p >= 0.65) {
        mainPool = theme.late;
      } else if (diff.id !== 'easy' && w >= 3) {
        mainPool = theme.mid;
      } else if (p >= 0.35) {
        mainPool = theme.mid;
      } else {
        mainPool = theme.early;
      }
      const g1Type = pickFromPool(mainPool, w, 0);
      let g2Type = pickFromPool(mainPool, w, 1);
      if (g2Type === g1Type) g2Type = pickFromPool(theme.mid, w + 1, 2);

      groups.push(makeGroup(map, g1Type, Math.round(countScale(g1Type, baseCount, 1.0) * waveBoost), scaledInterval(g1Type, intervalMult), w % 2, 0));
      groups.push(makeGroup(map, g2Type, Math.round(countScale(g2Type, baseCount, 0.78) * waveBoost), scaledInterval(g2Type, intervalMult), w + 1, 1.3));

      const hintTypes = [g1Type, g2Type];
      if (w >= 4) {
        const skyBase = 2 + Math.floor((w - 3) * 0.75) + (diff.id === 'hell' ? 2 : diff.id === 'hard' ? 1 : 0);
        const skyCount = Math.min(10, Math.max(2, Math.round(skyBase * waveBoost)));
        groups.push(makeGroup(map, 'sky_scout', skyCount, scaledInterval('sky_scout', intervalMult), w % 2, 1.6));
        hintTypes.push('sky_scout');
      }

      const isGold = w % 4 === 0;
      if (isGold) {
        groups.push(makeGroup(map, 'gold_cart', diff.id === 'easy' ? 1 : 2, scaledInterval('gold_cart', intervalMult, 2.2), w, 2.0));
      }
      const isLateWave = diff.id === 'easy' ? p >= 0.75 : p >= 0.65;
      if (isLateWave) {
        const heavy = map.id === 'chibi' ? 'elephant' : (w % 2 === 0 ? 'elephant' : 'ram');
        const escort = w % 2 === 0 ? 'yellow_priestess' : 'flag_bearer';
        const heavyCount = Math.round((diff.id === 'hell' ? 3 : diff.id === 'hard' ? 2 : 1) * waveBoost);
        const escortCount = Math.round((diff.id === 'hell' ? 3 : 2) * waveBoost);
        groups.push(makeGroup(map, heavy, heavyCount, scaledInterval(heavy, intervalMult), 0, 2.8));
        groups.push(makeGroup(map, escort, escortCount, scaledInterval(escort, intervalMult), 1, 2.2));
      }
      if (trialId && p > 0.55) {
        // 史實試煉詞綴加成：額外派出一名精英副官隊伍增添張力
        const trialEscort = map.id === 'chibi' ? 'rattan_armor' : map.id === 'changban' ? 'shadow_assassin' : 'flag_bearer';
        groups.push(makeGroup(map, trialEscort, trialEscort === 'flag_bearer' ? 1 : Math.round(3 * waveBoost), scaledInterval(trialEscort, intervalMult), w + 1, 2.6));
      }

      title = buildTitleFromTypes(w, g1Type, g2Type, isGold);
      hint = buildHintForTypes(theme, hintTypes, w);
    }

    const decreeAfter = !isFinalBoss && ((w % 3 === 0) || isMidBoss);
    waves.push({
      wave: w,
      title,
      hint,
      isBoss,
      decreeAfter,
      groups,
      preview: aggregatePreview(groups),
      rewardGold: Math.round((34 + w * 8) * (diff.goldMult || 1)),
      hpScale: Number((Math.pow(1.165, w - 1) * (diff.hpMult || 1.42)).toFixed(3)),
      atkScale: Number((Math.pow(1.135, w - 1) * (diff.atkMult || 1.40)).toFixed(3)),
      spdScale: Number((diff.spdMult || 1.08).toFixed(3)),
    });
  }

  return waves;
}
