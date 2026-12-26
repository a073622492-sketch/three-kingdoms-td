// 48 位三國名將完整資料 v2.0（4 陣營 × 12 位）
// 兵種：vanguard（猛將）、archer（神射）、strategist（軍師）、siege（器械）
// 陣營：shu（蜀漢）、wei（曹魏）、wu（東吳）、qun（群雄）

export const FACTIONS = {
  shu: { id: 'shu', name: '蜀漢', short: '蜀', color: '#2f855a', light: '#68d391', bg: 'rgba(47,133,90,0.18)', ring: '#38a169' },
  wei: { id: 'wei', name: '曹魏', short: '魏', color: '#2b6cb0', light: '#63b3ed', bg: 'rgba(43,108,176,0.18)', ring: '#3182ce' },
  wu:  { id: 'wu',  name: '東吳', short: '吳', color: '#c53030', light: '#fc8181', bg: 'rgba(197,48,48,0.18)', ring: '#e53e3e' },
  qun: { id: 'qun', name: '群雄', short: '群', color: '#6b46c1', light: '#b794f4', bg: 'rgba(107,70,193,0.18)', ring: '#805ad5' },
};

export const ROLES = {
  vanguard:   { id: 'vanguard',   name: '猛將', dmgType: 'phys', desc: '駐守阻敵・近戰破甲' },
  archer:     { id: 'archer',     name: '神射', dmgType: 'phys', desc: '遠程狙殺・剋制騎兵' },
  strategist: { id: 'strategist', name: '軍師', dmgType: 'mag',  desc: '無視物防・元素控場' },
  siege:      { id: 'siege',      name: '器械', dmgType: 'aoe',  desc: '範圍轟炸・戰陣支援' },
};

export const DEFAULT_SQUAD = [
  'guan_yu', 'zhang_fei', 'zhao_yun',
  'huang_zhong', 'sun_shangxiang', 'xiahou_yuan',
  'zhuge_liang', 'zhou_yu', 'sima_yi',
  'huang_yueying', 'diao_chan', 'lu_bu',
];

function g(id, name, faction, role, cost, dmg, range, rate, ultName, ultDesc, vfx, extra = {}) {
  const base = {
    id,
    name,
    faction,
    role,
    cost,
    dmg,
    range,        // normalized canvas pixels at 1280x720 base
    rate,         // attacks per second
    ultName,
    ultDesc,
    vfx,
    dmgType: ROLES[role].dmgType,
    aoe: extra.aoe || 0,
    slow: extra.slow || 0,
    burn: extra.burn || 0,
    poison: extra.poison || 0,
    armorShred: extra.armorShred || 0,
    stun: extra.stun || 0,
    multi: extra.multi || 1,
    antiCav: extra.antiCav || 0,
    buffAura: extra.buffAura || 0,
    ultType: extra.ultType || 'burst',
    ultColor: extra.ultColor || FACTIONS[faction].light,
    ultPower: extra.ultPower || 4.2,
    ultRadius: extra.ultRadius || 165,
    maxRage: extra.maxRage || 100,
    passive: extra.passive || '',
    trait: extra.trait,
    branches: extra.branches,
    recruitCost: extra.recruitCost ?? 0,
    unlockMap: extra.unlockMap ?? null,
    img: `assets/generals/${id}.webp`,
  };
  if (role === 'vanguard') {
    base.hp = extra.hp ?? 900;
    base.blockCap = extra.blockCap ?? 3;
    base.armor = extra.armor ?? 0.25;
    base.respawnSec = extra.respawnSec ?? 8;
  }
  return base;
}

export const GENERALS = [
  // ==================== 蜀漢 (12) ====================
  g('guan_yu', '關羽', 'shu', 'vanguard', 130, 52, 138, 0.95, '青龍偃月斬', '青龍刀氣橫劈大片敵軍，破甲處決殘兵', 'slash_green', {
    hp: 960, blockCap: 3, armor: 0.28, respawnSec: 8,
    aoe: 68, armorShred: 0.25, ultType: 'slash_wave', ultColor: '#34d399', ultPower: 4.8, ultRadius: 190,
    passive: '武聖斬殺：處決 22% 血下敵軍，擊殺疊傷最高 +40%',
    trait: { type: 'execute', threshold: 0.22, killStack: true, stackPct: 0.04, maxStacks: 10 },
    branches: [
      { id: 'A', name: '武聖破甲斬', desc: '傷害 +26%、破甲 +16%、範圍 +22', mods: { dmgMult: 1.26, armorShredBonus: 0.16, aoeBonus: 22, specialKey: 'wusheng_cleave' } },
      { id: 'B', name: '青龍處決流', desc: '攻速 +24%、生命 +18%、暴擊 +12%、阻擋 +1', mods: { rateMult: 1.24, hpMult: 1.18, critBonus: 0.12, blockBonus: 1, specialKey: 'qinglong_execute' } },
    ],
  }),
  g('zhang_fei', '張飛', 'shu', 'vanguard', 115, 44, 128, 1.05, '當陽怒吼', '怒吼震退並暈眩範圍敵軍造成重創', 'slash_green', {
    hp: 1080, blockCap: 4, armor: 0.30, respawnSec: 8,
    aoe: 62, stun: 0.18, ultType: 'vortex', ultColor: '#fbbf24', ultPower: 4.0, ultRadius: 175,
    passive: '當陽喝退：28% 機率震退敵軍並暈眩 0.75 秒',
    trait: { type: 'knockback', chance: 0.28, distance: 34, stunSec: 0.75 },
    branches: [
      { id: 'A', name: '據水斷橋', desc: '阻擋 +2、生命 +28%、範圍 +18', mods: { blockBonus: 2, hpMult: 1.28, aoeBonus: 18, specialKey: 'dangyang_wall' } },
      { id: 'B', name: '萬人敵狂吼', desc: '傷害 +28%、攻速 +18%、暴擊 +10%', mods: { dmgMult: 1.28, rateMult: 1.18, critBonus: 0.10, specialKey: 'zhangfei_roar' } },
    ],
  }),
  g('zhao_yun', '趙雲', 'shu', 'vanguard', 125, 40, 135, 1.35, '七進七出', '連續穿刺高威脅目標並撕裂流血', 'slash_green', {
    hp: 860, blockCap: 3, armor: 0.24, respawnSec: 8,
    multi: 2, armorShred: 0.15, ultType: 'pierce', ultColor: '#93c5fd', ultPower: 5.0, ultRadius: 185,
    passive: '七進七出：穿梭三連刺並附帶持續流血',
    trait: { type: 'shuttle', hits: 3, bleedDps: 18 },
    branches: [
      { id: 'A', name: '長坂單騎', desc: '生命 +25%、阻擋 +1、破甲 +12%', mods: { hpMult: 1.25, blockBonus: 1, armorShredBonus: 0.12, specialKey: 'changban_solo' } },
      { id: 'B', name: '龍膽疾槍', desc: '攻速 +28%、傷害 +18%、暴擊 +15%', mods: { rateMult: 1.28, dmgMult: 1.18, critBonus: 0.15, specialKey: 'dragon_flurry' } },
    ],
  }),
  g('ma_chao', '馬超', 'shu', 'vanguard', 120, 46, 132, 1.15, '錦馬狂襲', '湛金槍氣衝刺連穿，剋制騎兵重甲', 'slash_green', {
    hp: 900, blockCap: 3, armor: 0.25, respawnSec: 8,
    antiCav: 0.45, armorShred: 0.2, ultType: 'slash_wave', ultColor: '#fde68a', ultPower: 4.5, ultRadius: 175,
    passive: '西涼奔襲：雙段衝刺流血，對騎兵傷害 +45%',
    trait: { type: 'shuttle', hits: 2, bleedDps: 24 },
    recruitCost: 310, unlockMap: 'changban',
    branches: [
      { id: 'A', name: '神威天將軍', desc: '傷害 +26%、破甲 +14%、暴擊 +12%', mods: { dmgMult: 1.26, armorShredBonus: 0.14, critBonus: 0.12, specialKey: 'xiliang_pierce' } },
      { id: 'B', name: '西涼鐵騎陣', desc: '生命 +24%、攻速 +18%、阻擋 +1', mods: { hpMult: 1.24, rateMult: 1.18, blockBonus: 1, specialKey: 'xiliang_guard' } },
    ],
  }),
  g('huang_zhong', '黃忠', 'shu', 'archer', 120, 46, 235, 1.05, '百步穿楊', '貫穿射出烈陽神箭，碎甲暴擊', 'arrow_gold', {
    armorShred: 0.3, antiCav: 0.35, ultType: 'pierce', ultColor: '#fbbf24', ultPower: 5.6, ultRadius: 240,
    passive: '定軍神射：30% 暴擊造成 2.1 倍傷害＋高破甲',
    trait: { type: 'snipe_crit', critChance: 0.30, critMult: 2.1 },
    branches: [
      { id: 'A', name: '定軍斬夏侯', desc: '暴擊 +18%、傷害 +24%、射程 +12%', mods: { critBonus: 0.18, dmgMult: 1.24, rangeMult: 1.12, specialKey: 'dingjun_snipe' } },
      { id: 'B', name: '裂陽穿甲矢', desc: '破甲 +20%、攻速 +22%、範圍 +20', mods: { armorShredBonus: 0.20, rateMult: 1.22, aoeBonus: 20, specialKey: 'sun_armorbreak' } },
    ],
  }),
  g('wang_ping', '王平', 'shu', 'archer', 95, 22, 200, 1.55, '飛軍連弩', '降下密集強弩箭雨覆蓋目標區域', 'arrow_gold', {
    multi: 2, antiCav: 0.2, ultType: 'arrow_rain', ultColor: '#4ade80', ultPower: 3.8, ultRadius: 155,
    passive: '無當飛軍：雙矢連發，20% 暴擊造成 1.75 倍傷',
    trait: { type: 'snipe_crit', critChance: 0.20, critMult: 1.75 },
    recruitCost: 200, unlockMap: 'wuzhang',
    branches: [
      { id: 'A', name: '無當重弩', desc: '傷害 +25%、破甲 +15%、射程 +14%', mods: { dmgMult: 1.25, armorShredBonus: 0.15, rangeMult: 1.14, specialKey: 'wudang_heavy' } },
      { id: 'B', name: '山地疾射', desc: '攻速 +30%、暴擊 +12%', mods: { rateMult: 1.30, critBonus: 0.12, specialKey: 'wudang_rapid' } },
    ],
  }),
  g('yan_yan', '嚴顏', 'shu', 'archer', 100, 34, 210, 1.1, '老將重弦', '射出沉重破甲箭並擊退減速敵軍', 'arrow_gold', {
    slow: 0.2, stun: 0.15, ultType: 'pierce', ultColor: '#86efac', ultPower: 4.3, ultRadius: 175,
    passive: '老當益壯：24% 擊退敵軍並震暈 0.55 秒',
    trait: { type: 'knockback', chance: 0.24, distance: 26, stunSec: 0.55 },
    recruitCost: 210, unlockMap: 'changban',
    branches: [
      { id: 'A', name: '巴郡斷頭矢', desc: '傷害 +28%、破甲 +16%、暴擊 +10%', mods: { dmgMult: 1.28, armorShredBonus: 0.16, critBonus: 0.10, specialKey: 'bajun_power' } },
      { id: 'B', name: '江州遏衝陣', desc: '攻速 +20%、射程 +18%、範圍 +16', mods: { rateMult: 1.20, rangeMult: 1.18, aoeBonus: 16, specialKey: 'jiangzhou_hold' } },
    ],
  }),
  g('zhuge_liang', '諸葛亮', 'shu', 'strategist', 145, 42, 210, 0.9, '八陣天雷', '八卦定身緩速並連劈七道天雷', 'lightning', {
    multi: 3, slow: 0.28, ultType: 'storm', ultColor: '#fde047', ultPower: 5.0, ultRadius: 205,
    passive: '八陣靈影：連鎖 3 目標並定期召喚八卦靈影協戰',
    trait: { type: 'summon', unitType: 'phantom', interval: 9.5, count: 1, dmg: 38, hp: 280 },
    branches: [
      { id: 'A', name: '七星雷法', desc: '傷害 +26%、射程 +16%、暴擊 +14%', mods: { dmgMult: 1.26, rangeMult: 1.16, critBonus: 0.14, specialKey: 'qixing_thunder' } },
      { id: 'B', name: '八卦奇門', desc: '攻速 +22%、範圍 +26、破甲 +10%', mods: { rateMult: 1.22, aoeBonus: 26, armorShredBonus: 0.10, specialKey: 'bagua_phantom' } },
    ],
  }),
  g('pang_tong', '龐統', 'shu', 'strategist', 125, 36, 195, 1.0, '連環炎陣', '點燃連鎖火網，引爆灼燒敵軍', 'fire', {
    aoe: 60, burn: 18, ultType: 'fire_wall', ultColor: '#fb923c', ultPower: 4.4, ultRadius: 180,
    passive: '鳳雛連環：引爆灼燒目標 155% 傷並擴散火勢',
    trait: { type: 'fire_detonate', detonateMult: 1.55, spreadRadius: 78 },
    recruitCost: 360, unlockMap: 'chibi',
    branches: [
      { id: 'A', name: '連環爆炎', desc: '範圍 +32、傷害 +22%、破甲 +10%', mods: { aoeBonus: 32, dmgMult: 1.22, armorShredBonus: 0.10, specialKey: 'chain_blast' } },
      { id: 'B', name: '落鳳疾焰', desc: '攻速 +26%、射程 +15%、暴擊 +12%', mods: { rateMult: 1.26, rangeMult: 1.15, critBonus: 0.12, specialKey: 'phoenix_burn' } },
    ],
  }),
  g('jiang_wei', '姜維', 'shu', 'strategist', 115, 32, 200, 1.15, '星落北伐', '降下青銀星辰雷擊並喚出疑兵', 'lightning', {
    multi: 2, armorShred: 0.25, ultType: 'storm', ultColor: '#7dd3fc', ultPower: 4.2, ultRadius: 175,
    passive: '北伐疑兵：雙雷蝕甲，定期召喚精銳疑兵助戰',
    trait: { type: 'summon', unitType: 'phantom', interval: 11.0, count: 1, dmg: 34, hp: 320 },
    recruitCost: 290, unlockMap: 'wuzhang',
    branches: [
      { id: 'A', name: '繼承臥龍', desc: '傷害 +24%、射程 +18%、破甲 +14%', mods: { dmgMult: 1.24, rangeMult: 1.18, armorShredBonus: 0.14, specialKey: 'wolong_heir' } },
      { id: 'B', name: '九伐連星', desc: '攻速 +26%、範圍 +20、暴擊 +10%', mods: { rateMult: 1.26, aoeBonus: 20, critBonus: 0.10, specialKey: 'beifa_storm' } },
    ],
  }),
  g('huang_yueying', '黃月英', 'shu', 'siege', 135, 50, 210, 0.72, '奇門天雷車', '連發機關雷彈並派出木牛爆裂車', 'cannon', {
    aoe: 88, stun: 0.2, ultType: 'barrage', ultColor: '#34d399', ultPower: 4.6, ultRadius: 185,
    passive: '木牛流馬：定期派出逆行自爆木牛轟炸敵陣',
    trait: { type: 'summon', unitType: 'wooden_ox', interval: 9.0, count: 1, dmg: 140, hp: 240 },
    branches: [
      { id: 'A', name: '連發木牛轟', desc: '攻速 +25%、傷害 +18%、射程 +12%', mods: { rateMult: 1.25, dmgMult: 1.18, rangeMult: 1.12, specialKey: 'ox_rapid' } },
      { id: 'B', name: '諸葛重火砲', desc: '範圍 +34、傷害 +24%、破甲 +12%', mods: { aoeBonus: 34, dmgMult: 1.24, armorShredBonus: 0.12, specialKey: 'qimen_mortar' } },
    ],
  }),
  g('liu_bei', '劉備', 'shu', 'siege', 125, 28, 190, 0.95, '仁德號令', '鼓舞周圍武將並為猛將療傷套盾', 'music', {
    aoe: 55, buffAura: 0.2, ultType: 'rally', ultColor: '#6ee7b7', ultPower: 3.2, ultRadius: 220,
    passive: '仁德濟世：鄰近傷害 +20%，每 2.2 秒治療護盾猛將',
    trait: { type: 'healer_ally', interval: 2.2, healPct: 0.14, shieldAmt: 85 },
    recruitCost: 350, unlockMap: 'changban',
    branches: [
      { id: 'A', name: '昭烈帝德', desc: '射程 +22%、範圍 +26、攻速 +18%', mods: { rangeMult: 1.22, aoeBonus: 26, rateMult: 1.18, specialKey: 'zhaolie_aura' } },
      { id: 'B', name: '雙股劍威', desc: '傷害 +35%、暴擊 +14%、破甲 +12%', mods: { dmgMult: 1.35, critBonus: 0.14, armorShredBonus: 0.12, specialKey: 'twin_sword_rally' } },
    ],
  }),

  // ==================== 曹魏 (12) ====================
  g('zhang_liao', '張遼', 'wei', 'vanguard', 130, 44, 136, 1.25, '威震逍遙津', '幽藍殘影四連突刺後爆開雷光', 'slash_blue', {
    hp: 940, blockCap: 3, armor: 0.26, respawnSec: 8,
    multi: 2, stun: 0.12, ultType: 'pierce', ultColor: '#60a5fa', ultPower: 4.9, ultRadius: 185,
    passive: '逍遙津突襲：四連高速穿刺並附帶持續流血',
    trait: { type: 'shuttle', hits: 4, bleedDps: 15 },
    recruitCost: 370, unlockMap: 'changban',
    branches: [
      { id: 'A', name: '八百破十萬', desc: '傷害 +26%、攻速 +22%、暴擊 +12%', mods: { dmgMult: 1.26, rateMult: 1.22, critBonus: 0.12, specialKey: 'hefei_charge' } },
      { id: 'B', name: '止啼鐵壁', desc: '生命 +28%、阻擋 +1、破甲 +14%', mods: { hpMult: 1.28, blockBonus: 1, armorShredBonus: 0.14, specialKey: 'hefei_wall' } },
    ],
  }),
  g('xu_chu', '許褚', 'wei', 'vanguard', 115, 54, 122, 0.85, '虎癡震地', '巨鎚砸裂大地造成範圍擊退暈眩', 'slash_blue', {
    hp: 1140, blockCap: 4, armor: 0.36, respawnSec: 8,
    aoe: 70, stun: 0.22, ultType: 'vortex', ultColor: '#93c5fd', ultPower: 4.3, ultRadius: 170,
    passive: '虎癡撼地：30% 機率大力震退敵軍並暈眩 0.9 秒',
    trait: { type: 'knockback', chance: 0.30, distance: 38, stunSec: 0.90 },
    recruitCost: 280, unlockMap: 'changban',
    branches: [
      { id: 'A', name: '裸衣鬥猛', desc: '傷害 +32%、攻速 +18%、暴擊 +10%', mods: { dmgMult: 1.32, rateMult: 1.18, critBonus: 0.10, specialKey: 'xuchu_fury' } },
      { id: 'B', name: '虎衛金剛', desc: '生命 +30%、阻擋 +2、範圍 +16', mods: { hpMult: 1.30, blockBonus: 2, aoeBonus: 16, specialKey: 'tiger_guard' } },
    ],
  }),
  g('dian_wei', '典韋', 'wei', 'vanguard', 120, 48, 126, 1.15, '惡來雙戟', '雙戟旋風連斬，鎮守要道不退', 'slash_blue', {
    hp: 1060, blockCap: 4, armor: 0.34, respawnSec: 8,
    aoe: 56, armorShred: 0.2, ultType: 'slash_wave', ultColor: '#38bdf8', ultPower: 4.7, ultRadius: 170,
    passive: '惡來鎮門：25% 震退暈眩敵軍並附帶破甲',
    trait: { type: 'knockback', chance: 0.25, distance: 30, stunSec: 0.70 },
    recruitCost: 290, unlockMap: 'changban',
    branches: [
      { id: 'A', name: '宛城死戰', desc: '生命 +28%、阻擋 +2、破甲 +10%', mods: { hpMult: 1.28, blockBonus: 2, armorShredBonus: 0.10, specialKey: 'wancheng_stand' } },
      { id: 'B', name: '古之惡來', desc: '傷害 +26%、範圍 +24、暴擊 +12%', mods: { dmgMult: 1.26, aoeBonus: 24, critBonus: 0.12, specialKey: 'elai_whirl' } },
    ],
  }),
  g('xiahou_dun', '夏侯惇', 'wei', 'vanguard', 125, 50, 132, 1.0, '剛烈一擊', '重槍橫劈處決殘兵並越戰越強', 'slash_blue', {
    hp: 980, blockCap: 3, armor: 0.30, respawnSec: 8,
    aoe: 62, armorShred: 0.25, ultType: 'slash_wave', ultColor: '#3b82f6', ultPower: 4.6, ultRadius: 180,
    passive: '剛烈拔矢：處決 19% 血下敵軍，擊殺疊傷 +5%',
    trait: { type: 'execute', threshold: 0.19, killStack: true, stackPct: 0.05, maxStacks: 8 },
    recruitCost: 320, unlockMap: 'changban',
    branches: [
      { id: 'A', name: '獨眼剛烈', desc: '傷害 +28%、破甲 +16%、暴擊 +12%', mods: { dmgMult: 1.28, armorShredBonus: 0.16, critBonus: 0.12, specialKey: 'ganglie_strike' } },
      { id: 'B', name: '大將軍壁', desc: '生命 +26%、阻擋 +1、範圍 +20', mods: { hpMult: 1.26, blockBonus: 1, aoeBonus: 20, specialKey: 'wei_bulwark' } },
    ],
  }),
  g('xiahou_yuan', '夏侯淵', 'wei', 'archer', 115, 24, 215, 1.75, '神速箭雨', '傾瀉三波高速冰藍箭陣', 'arrow_ice', {
    multi: 2, antiCav: 0.3, ultType: 'arrow_rain', ultColor: '#7dd3fc', ultPower: 4.2, ultRadius: 175,
    passive: '三日五百：全場最快射速，24% 暴擊 1.85 倍傷',
    trait: { type: 'snipe_crit', critChance: 0.24, critMult: 1.85 },
    branches: [
      { id: 'A', name: '虎步疾矢', desc: '攻速 +32%、射程 +12%', mods: { rateMult: 1.32, rangeMult: 1.12, specialKey: 'hugu_rapid' } },
      { id: 'B', name: '寒星貫甲', desc: '傷害 +24%、暴擊 +18%、破甲 +14%', mods: { dmgMult: 1.24, critBonus: 0.18, armorShredBonus: 0.14, specialKey: 'ice_pierce' } },
    ],
  }),
  g('zhang_he', '張郃', 'wei', 'archer', 110, 32, 220, 1.25, '鳳羽連射', '精準冰箭減緩並凍結破冰重創', 'arrow_ice', {
    slow: 0.22, antiCav: 0.25, ultType: 'arrow_rain', ultColor: '#93c5fd', ultPower: 4.0, ultRadius: 170,
    passive: '巧變破冰：對緩速敵 +32% 暴擊，14% 凍結 1.1 秒',
    trait: { type: 'frost_shatter', critVsSlow: 0.32, freezeChance: 0.14, freezeSec: 1.1 },
    recruitCost: 240, unlockMap: 'wuzhang',
    branches: [
      { id: 'A', name: '巧變霜陣', desc: '射程 +18%、攻速 +22%、範圍 +18', mods: { rangeMult: 1.18, rateMult: 1.22, aoeBonus: 18, specialKey: 'qiaobian_frost' } },
      { id: 'B', name: '碎冰重羽', desc: '傷害 +26%、暴擊 +16%、破甲 +12%', mods: { dmgMult: 1.26, critBonus: 0.16, armorShredBonus: 0.12, specialKey: 'feather_shatter' } },
    ],
  }),
  g('pang_de', '龐德', 'wei', 'archer', 115, 42, 205, 1.05, '死戰穿甲', '發出超強破甲重弩貫穿重盾', 'arrow_ice', {
    armorShred: 0.35, antiCav: 0.25, ultType: 'pierce', ultColor: '#cbd5e1', ultPower: 4.8, ultRadius: 195,
    passive: '抬棺死戰：35% 破甲重弩，28% 暴擊 2.0 倍傷',
    trait: { type: 'snipe_crit', critChance: 0.28, critMult: 2.0 },
    recruitCost: 250, unlockMap: 'changban',
    branches: [
      { id: 'A', name: '白馬穿心', desc: '暴擊 +18%、傷害 +24%、射程 +14%', mods: { critBonus: 0.18, dmgMult: 1.24, rangeMult: 1.14, specialKey: 'coffin_snipe' } },
      { id: 'B', name: '樊城破盾', desc: '破甲 +22%、攻速 +20%', mods: { armorShredBonus: 0.22, rateMult: 1.20, specialKey: 'fancheng_shred' } },
    ],
  }),
  g('sima_yi', '司馬懿', 'wei', 'strategist', 140, 38, 205, 0.98, '蝕骨寒淵', '展開幽紫漩渦凍結並大幅破甲', 'shadow', {
    slow: 0.38, armorShred: 0.3, multi: 2, ultType: 'vortex', ultColor: '#a78bfa', ultPower: 4.6, ultRadius: 195,
    passive: '鷹視狼顧：對緩速敵 +42% 暴擊，22% 凍結 1.5 秒',
    trait: { type: 'frost_shatter', critVsSlow: 0.42, freezeChance: 0.22, freezeSec: 1.5 },
    branches: [
      { id: 'A', name: '幽淵蝕骨', desc: '破甲 +18%、傷害 +24%、範圍 +24', mods: { armorShredBonus: 0.18, dmgMult: 1.24, aoeBonus: 24, specialKey: 'abyss_shred' } },
      { id: 'B', name: '鬼謀極寒', desc: '暴擊 +20%、攻速 +20%、射程 +15%', mods: { critBonus: 0.20, rateMult: 1.20, rangeMult: 1.15, specialKey: 'ghost_shatter' } },
    ],
  }),
  g('guo_jia', '郭嘉', 'wei', 'strategist', 125, 34, 205, 1.08, '冰霜遺計', '冰結大片敵軍並碎冰爆擊', 'shadow', {
    slow: 0.35, aoe: 60, ultType: 'storm', ultColor: '#67e8f9', ultPower: 4.2, ultRadius: 185,
    passive: '十勝十敗：對緩速敵 +48% 暴擊，26% 凍結 1.7 秒',
    trait: { type: 'frost_shatter', critVsSlow: 0.48, freezeChance: 0.26, freezeSec: 1.7 },
    recruitCost: 400, unlockMap: 'chibi',
    branches: [
      { id: 'A', name: '天妒冰裂', desc: '暴擊 +22%、傷害 +22%、射程 +14%', mods: { critBonus: 0.22, dmgMult: 1.22, rangeMult: 1.14, specialKey: 'guojia_shatter' } },
      { id: 'B', name: '遺計定遼東', desc: '範圍 +32、攻速 +22%', mods: { aoeBonus: 32, rateMult: 1.22, specialKey: 'guojia_freeze_aoe' } },
    ],
  }),
  g('xun_yu', '荀彧', 'wei', 'strategist', 115, 28, 195, 1.1, '王佐安瀾', '緩速敵軍並為前線猛將療傷套盾', 'shadow', {
    slow: 0.22, buffAura: 0.16, ultType: 'rally', ultColor: '#93c5fd', ultPower: 3.4, ultRadius: 215,
    passive: '王佐之才：光環 +16%，每 2.2 秒治療並提供 95 護盾',
    trait: { type: 'healer_ally', interval: 2.2, healPct: 0.12, shieldAmt: 95 },
    recruitCost: 260, unlockMap: 'chibi',
    branches: [
      { id: 'A', name: '留香護帳', desc: '射程 +22%、攻速 +20%、範圍 +20', mods: { rangeMult: 1.22, rateMult: 1.20, aoeBonus: 20, specialKey: 'wangzuo_shield' } },
      { id: 'B', name: '驅虎吞狼', desc: '傷害 +30%、破甲 +16%、暴擊 +12%', mods: { dmgMult: 1.30, armorShredBonus: 0.16, critBonus: 0.12, specialKey: 'wangzuo_scheme' } },
    ],
  }),
  g('cao_cao', '曹操', 'wei', 'siege', 145, 46, 205, 0.85, '魏武號令', '全場戰鼓轟炸強化全軍並標記賞金', 'cannon', {
    aoe: 80, buffAura: 0.22, ultType: 'rally', ultColor: '#60a5fa', ultPower: 4.0, ultRadius: 230,
    passive: '挾天子令：光環 +22%，35% 標記懸賞額外獲 14 軍餉',
    trait: { type: 'bounty', goldBonus: 14, markChance: 0.35 },
    recruitCost: 520, unlockMap: 'chibi',
    branches: [
      { id: 'A', name: '唯才是舉', desc: '射程 +22%、範圍 +28、攻速 +18%', mods: { rangeMult: 1.22, aoeBonus: 28, rateMult: 1.18, specialKey: 'wei_decree_aura' } },
      { id: 'B', name: '官渡焚糧砲', desc: '傷害 +32%、破甲 +15%、暴擊 +12%', mods: { dmgMult: 1.32, armorShredBonus: 0.15, critBonus: 0.12, specialKey: 'guandu_cannon' } },
    ],
  }),
  g('deng_ai', '鄧艾', 'wei', 'siege', 125, 52, 220, 0.68, '鑿山落石', '巨石轟炸範圍並召喚滾石沿路輾壓', 'cannon', {
    aoe: 92, stun: 0.22, ultType: 'barrage', ultColor: '#94a3b8', ultPower: 4.7, ultRadius: 190,
    passive: '偷渡陰平：定期滾出巨石沿路輾壓擊暈敵軍',
    trait: { type: 'summon', unitType: 'boulder', interval: 8.5, count: 1, dmg: 165, hp: 300 },
    recruitCost: 340, unlockMap: 'wuzhang',
    branches: [
      { id: 'A', name: '陰平巨石陣', desc: '範圍 +36、傷害 +22%、破甲 +12%', mods: { aoeBonus: 36, dmgMult: 1.22, armorShredBonus: 0.12, specialKey: 'yinping_boulder' } },
      { id: 'B', name: '屯田急射砲', desc: '攻速 +28%、射程 +16%', mods: { rateMult: 1.28, rangeMult: 1.16, specialKey: 'tuntian_volley' } },
    ],
  }),

  // ==================== 東吳 (12) ====================
  g('sun_ce', '孫策', 'wu', 'vanguard', 125, 48, 134, 1.15, '霸王烈焰', '赤焰長槍橫掃並引爆燃燒敵軍', 'slash_red', {
    hp: 910, blockCap: 3, armor: 0.25, respawnSec: 8,
    aoe: 60, burn: 14, ultType: 'slash_wave', ultColor: '#f87171', ultPower: 4.7, ultRadius: 180,
    passive: '霸王炎槍：灼燒敵軍並引爆 145% 火勢擴散',
    trait: { type: 'fire_detonate', detonateMult: 1.45, spreadRadius: 72 },
    recruitCost: 320, unlockMap: 'changban',
    branches: [
      { id: 'A', name: '小霸王破陣', desc: '傷害 +26%、範圍 +24、暴擊 +12%', mods: { dmgMult: 1.26, aoeBonus: 24, critBonus: 0.12, specialKey: 'bawang_blaze' } },
      { id: 'B', name: '江東英魂壁', desc: '生命 +26%、攻速 +18%、阻擋 +1', mods: { hpMult: 1.26, rateMult: 1.18, blockBonus: 1, specialKey: 'jiangdong_guard' } },
    ],
  }),
  g('gan_ning', '甘寧', 'wu', 'vanguard', 120, 44, 134, 1.25, '錦帆劫營', '鎖鏈刀雨橫掃奪取敵軍軍餉', 'slash_red', {
    hp: 840, blockCap: 2, armor: 0.20, respawnSec: 8,
    aoe: 64, stun: 0.16, ultType: 'vortex', ultColor: '#fb7185', ultPower: 4.4, ultRadius: 175,
    passive: '錦帆劫掠：32% 標記敵軍擊殺額外獲 12 軍餉',
    trait: { type: 'bounty', goldBonus: 12, markChance: 0.32 },
    recruitCost: 280, unlockMap: 'chibi',
    branches: [
      { id: 'A', name: '百騎劫魏營', desc: '攻速 +28%、傷害 +20%、暴擊 +14%', mods: { rateMult: 1.28, dmgMult: 1.20, critBonus: 0.14, specialKey: 'hundred_raid' } },
      { id: 'B', name: '鈴聲鎮江', desc: '生命 +28%、阻擋 +2、範圍 +18', mods: { hpMult: 1.28, blockBonus: 2, aoeBonus: 18, specialKey: 'bell_vanguard' } },
    ],
  }),
  g('zhou_tai', '周泰', 'wu', 'vanguard', 115, 50, 128, 1.0, '死戰不屈', '重斬破甲處決殘兵，傷痕疊威', 'slash_red', {
    hp: 1090, blockCap: 4, armor: 0.38, respawnSec: 8,
    aoe: 58, armorShred: 0.28, ultType: 'slash_wave', ultColor: '#ef4444', ultPower: 4.5, ultRadius: 170,
    passive: '傷疤愈勇：處決 20% 血下敵軍，擊殺最高疊傷 +42%',
    trait: { type: 'execute', threshold: 0.20, killStack: true, stackPct: 0.035, maxStacks: 12 },
    recruitCost: 270, unlockMap: 'chibi',
    branches: [
      { id: 'A', name: '十二瘡鐵軀', desc: '生命 +32%、阻擋 +2', mods: { hpMult: 1.32, blockBonus: 2, specialKey: 'twelve_scars' } },
      { id: 'B', name: '濡須斬將', desc: '傷害 +26%、破甲 +18%、暴擊 +12%', mods: { dmgMult: 1.26, armorShredBonus: 0.18, critBonus: 0.12, specialKey: 'ruxu_execute' } },
    ],
  }),
  g('ling_tong', '凌統', 'wu', 'vanguard', 105, 34, 132, 1.45, '雙戟疾舞', '高速雙戟三連穿梭壓制輕騎', 'slash_red', {
    hp: 780, blockCap: 2, armor: 0.18, respawnSec: 8,
    multi: 2, antiCav: 0.25, ultType: 'pierce', ultColor: '#fca5a5', ultPower: 4.1, ultRadius: 165,
    passive: '旋風雙戟：穿梭三連斬造成流血並剋制騎兵',
    trait: { type: 'shuttle', hits: 3, bleedDps: 14 },
    recruitCost: 210, unlockMap: 'wuzhang',
    branches: [
      { id: 'A', name: '疾風連戟', desc: '攻速 +30%、暴擊 +14%、傷害 +15%', mods: { rateMult: 1.30, critBonus: 0.14, dmgMult: 1.15, specialKey: 'lingtong_flurry' } },
      { id: 'B', name: '截騎守卒', desc: '生命 +28%、阻擋 +2、破甲 +12%', mods: { hpMult: 1.28, blockBonus: 2, armorShredBonus: 0.12, specialKey: 'lingtong_hold' } },
    ],
  }),
  g('taishi_ci', '太史慈', 'wu', 'archer', 120, 34, 220, 1.35, '貫甲天火', '連射燃燒穿甲箭暴擊高威脅目標', 'arrow_fire', {
    multi: 2, burn: 12, antiCav: 0.3, ultType: 'arrow_rain', ultColor: '#fb923c', ultPower: 4.5, ultRadius: 175,
    passive: '信義神射：雙箭帶火，26% 暴擊造成 1.95 倍傷',
    trait: { type: 'snipe_crit', critChance: 0.26, critMult: 1.95 },
    recruitCost: 290, unlockMap: 'chibi',
    branches: [
      { id: 'A', name: '弦不虛發', desc: '暴擊 +18%、傷害 +24%、射程 +14%', mods: { critBonus: 0.18, dmgMult: 1.24, rangeMult: 1.14, specialKey: 'taishi_crit' } },
      { id: 'B', name: '火箭雙絕', desc: '攻速 +25%、破甲 +15%、範圍 +16', mods: { rateMult: 1.25, armorShredBonus: 0.15, aoeBonus: 16, specialKey: 'taishi_volley' } },
    ],
  }),
  g('sun_shangxiang', '孫尚香', 'wu', 'archer', 115, 36, 225, 1.35, '梟姬箭舞', '朝目標區域降下赤金華麗箭雨', 'arrow_fire', {
    multi: 2, antiCav: 0.35, ultType: 'arrow_rain', ultColor: '#f87171', ultPower: 4.3, ultRadius: 175,
    passive: '弓腰梟姬：雙矢剋騎，25% 暴擊造成 1.9 倍傷',
    trait: { type: 'snipe_crit', critChance: 0.25, critMult: 1.90 },
    branches: [
      { id: 'A', name: '赤姬暴弓', desc: '暴擊 +18%、傷害 +22%、射程 +14%', mods: { critBonus: 0.18, dmgMult: 1.22, rangeMult: 1.14, specialKey: 'xiaoji_snipe' } },
      { id: 'B', name: '侍婢箭陣', desc: '攻速 +28%、範圍 +20', mods: { rateMult: 1.28, aoeBonus: 20, specialKey: 'xiaoji_rain' } },
    ],
  }),
  g('huang_gai', '黃蓋', 'wu', 'archer', 110, 38, 200, 1.05, '苦肉火矢', '射出爆裂火油箭引爆周圍灼燒敵軍', 'arrow_fire', {
    aoe: 50, burn: 20, ultType: 'fire_wall', ultColor: '#f97316', ultPower: 4.3, ultRadius: 175,
    passive: '苦肉焚舟：引爆燃燒敵軍 165% 傷並擴散火海',
    trait: { type: 'fire_detonate', detonateMult: 1.65, spreadRadius: 84 },
    recruitCost: 250, unlockMap: 'chibi',
    branches: [
      { id: 'A', name: '猛火焚船', desc: '範圍 +30、傷害 +22%、破甲 +10%', mods: { aoeBonus: 30, dmgMult: 1.22, armorShredBonus: 0.10, specialKey: 'oil_blast' } },
      { id: 'B', name: '先鋒火矢', desc: '攻速 +26%、射程 +16%、暴擊 +10%', mods: { rateMult: 1.26, rangeMult: 1.16, critBonus: 0.10, specialKey: 'huanggai_rapid' } },
    ],
  }),
  g('zhou_yu', '周瑜', 'wu', 'strategist', 145, 42, 208, 0.95, '赤壁業火', '點燃長條火海連鎖引爆船陣', 'fire', {
    aoe: 68, burn: 24, ultType: 'fire_wall', ultColor: '#fb923c', ultPower: 5.0, ultRadius: 205,
    passive: '赤壁火神：引爆燃燒敵軍 180% 傷，擴散 96 範圍',
    trait: { type: 'fire_detonate', detonateMult: 1.80, spreadRadius: 96 },
    branches: [
      { id: 'A', name: '業火連天', desc: '範圍 +34、傷害 +24%、破甲 +10%', mods: { aoeBonus: 34, dmgMult: 1.24, armorShredBonus: 0.10, specialKey: 'chibi_nova' } },
      { id: 'B', name: '琴火鳴曲', desc: '攻速 +24%、射程 +18%、暴擊 +14%', mods: { rateMult: 1.24, rangeMult: 1.18, critBonus: 0.14, specialKey: 'zhouyu_tempo' } },
    ],
  }),
  g('lu_xun', '陸遜', 'wu', 'strategist', 130, 36, 202, 1.05, '火燒連營', '層層引爆火計，敵越密傷越高', 'fire', {
    aoe: 64, burn: 20, multi: 2, ultType: 'fire_wall', ultColor: '#f97316', ultPower: 4.7, ultRadius: 195,
    passive: '夷陵連營：雙火彈引爆灼燒 172% 傷，擴散 90 範圍',
    trait: { type: 'fire_detonate', detonateMult: 1.72, spreadRadius: 90 },
    recruitCost: 380, unlockMap: 'wuzhang',
    branches: [
      { id: 'A', name: '七百里連營', desc: '範圍 +30、傷害 +24%', mods: { aoeBonus: 30, dmgMult: 1.24, specialKey: 'yiling_chain' } },
      { id: 'B', name: '儒將迅火', desc: '攻速 +28%、射程 +16%、暴擊 +12%', mods: { rateMult: 1.28, rangeMult: 1.16, critBonus: 0.12, specialKey: 'luxun_blitz' } },
    ],
  }),
  g('lu_su', '魯肅', 'wu', 'strategist', 110, 26, 195, 1.0, '籌策助陣', '減緩敵軍並標記敵軍資糧懸賞', 'fire', {
    slow: 0.25, buffAura: 0.18, ultType: 'rally', ultColor: '#fca5a5', ultPower: 3.1, ultRadius: 215,
    passive: '指囷籌策：光環 +18%，38% 標記懸賞額外獲 15 軍餉',
    trait: { type: 'bounty', goldBonus: 15, markChance: 0.38 },
    recruitCost: 230, unlockMap: 'chibi',
    branches: [
      { id: 'A', name: '合縱策士', desc: '射程 +22%、攻速 +22%、範圍 +20', mods: { rangeMult: 1.22, rateMult: 1.22, aoeBonus: 20, specialKey: 'lusu_diplomacy' } },
      { id: 'B', name: '軍餉策源', desc: '傷害 +28%、破甲 +14%、暴擊 +10%', mods: { dmgMult: 1.28, armorShredBonus: 0.14, critBonus: 0.10, specialKey: 'lusu_treasury' } },
    ],
  }),
  g('sun_quan', '孫權', 'wu', 'siege', 135, 44, 212, 0.85, '樓船齊射', '江東艦砲連發並護盾安撫前線猛將', 'cannon', {
    aoe: 82, buffAura: 0.18, ultType: 'barrage', ultColor: '#f87171', ultPower: 4.4, ultRadius: 195,
    passive: '制衡固陣：光環 +18%，每 2.2 秒治療並給予 88 護盾',
    trait: { type: 'healer_ally', interval: 2.2, healPct: 0.11, shieldAmt: 88 },
    recruitCost: 420, unlockMap: 'wuzhang',
    branches: [
      { id: 'A', name: '江東樓船', desc: '範圍 +30、傷害 +24%、破甲 +10%', mods: { aoeBonus: 30, dmgMult: 1.24, armorShredBonus: 0.10, specialKey: 'wu_armada' } },
      { id: 'B', name: '吳王禦陣', desc: '射程 +20%、攻速 +22%', mods: { rangeMult: 1.20, rateMult: 1.22, specialKey: 'wu_aegis' } },
    ],
  }),
  g('lu_meng', '呂蒙', 'wu', 'siege', 120, 48, 210, 0.78, '白衣突襲', '連環暗襲砲火群體暈眩並處決殘兵', 'cannon', {
    aoe: 78, burn: 14, stun: 0.16, ultType: 'barrage', ultColor: '#fb923c', ultPower: 4.5, ultRadius: 180,
    passive: '白衣渡江：處決 18% 血下敵軍，擊殺最高疊傷 +30%',
    trait: { type: 'execute', threshold: 0.18, killStack: true, stackPct: 0.03, maxStacks: 10 },
    recruitCost: 310, unlockMap: 'wuzhang',
    branches: [
      { id: 'A', name: '士別三日', desc: '傷害 +26%、攻速 +22%、暴擊 +12%', mods: { dmgMult: 1.26, rateMult: 1.22, critBonus: 0.12, specialKey: 'lumeng_growth' } },
      { id: 'B', name: '奇襲渡江砲', desc: '範圍 +32、破甲 +16%、射程 +12%', mods: { aoeBonus: 32, armorShredBonus: 0.16, rangeMult: 1.12, specialKey: 'lumeng_ambush' } },
    ],
  }),

  // ==================== 群雄 (12) ====================
  g('lu_bu', '呂布', 'qun', 'vanguard', 160, 62, 142, 1.1, '鬼神無雙舞', '魔氣衝天連劈巨戟震波橫掃全場', 'slash_red', {
    hp: 1120, blockCap: 3, armor: 0.28, respawnSec: 8,
    aoe: 76, armorShred: 0.3, stun: 0.16, ultType: 'vortex', ultColor: '#e879f9', ultPower: 5.8, ultRadius: 210,
    passive: '無雙孤狼：周圍 135 內無友塔時傷害 +38%、攻速 +30%',
    trait: { type: 'lone_wolf', radius: 135, dmgMult: 1.38, rateMult: 1.30 },
    branches: [
      { id: 'A', name: '飛將滅世', desc: '傷害 +30%、暴擊 +16%、破甲 +14%', mods: { dmgMult: 1.30, critBonus: 0.16, armorShredBonus: 0.14, specialKey: 'lubu_god' } },
      { id: 'B', name: '人中鬼神', desc: '生命 +28%、阻擋 +2、範圍 +26', mods: { hpMult: 1.28, blockBonus: 2, aoeBonus: 26, specialKey: 'lubu_juggernaut' } },
    ],
  }),
  g('yan_liang', '顏良', 'qun', 'vanguard', 110, 46, 130, 1.0, '河北猛斬', '大環刀猛烈劈擊破甲處決殘兵', 'slash_red', {
    hp: 880, blockCap: 3, armor: 0.22, respawnSec: 8,
    aoe: 58, armorShred: 0.2, ultType: 'slash_wave', ultColor: '#c084fc', ultPower: 4.3, ultRadius: 165,
    passive: '河北先登：處決 17% 血下敵軍，擊殺疊傷 +4%',
    trait: { type: 'execute', threshold: 0.17, killStack: true, stackPct: 0.04, maxStacks: 6 },
    recruitCost: 190, unlockMap: 'hulao_pass',
    branches: [
      { id: 'A', name: '白馬斬陣', desc: '傷害 +26%、暴擊 +14%、破甲 +12%', mods: { dmgMult: 1.26, critBonus: 0.14, armorShredBonus: 0.12, specialKey: 'yanliang_execute' } },
      { id: 'B', name: '冀州重刃', desc: '生命 +24%、攻速 +20%、阻擋 +1', mods: { hpMult: 1.24, rateMult: 1.20, blockBonus: 1, specialKey: 'yanliang_wall' } },
    ],
  }),
  g('wen_chou', '文醜', 'qun', 'vanguard', 110, 48, 128, 0.96, '裂地重斧', '重斧震擊地面擊退暈眩周圍敵軍', 'slash_red', {
    hp: 950, blockCap: 3, armor: 0.26, respawnSec: 8,
    aoe: 62, stun: 0.18, ultType: 'vortex', ultColor: '#a855f7', ultPower: 4.3, ultRadius: 165,
    passive: '延津悍斧：27% 機率擊退敵軍並震暈 0.8 秒',
    trait: { type: 'knockback', chance: 0.27, distance: 32, stunSec: 0.80 },
    recruitCost: 190, unlockMap: 'hulao_pass',
    branches: [
      { id: 'A', name: '裂地震斧', desc: '範圍 +26、傷害 +22%、破甲 +10%', mods: { aoeBonus: 26, dmgMult: 1.22, armorShredBonus: 0.10, specialKey: 'wenchou_quake' } },
      { id: 'B', name: '河北鐵膽', desc: '生命 +28%、阻擋 +2', mods: { hpMult: 1.28, blockBonus: 2, specialKey: 'wenchou_guard' } },
    ],
  }),
  g('hua_xiong', '華雄', 'qun', 'vanguard', 115, 50, 128, 0.95, '西涼狂斬', '開山刀橫掃周圍並附帶擊退震暈', 'slash_red', {
    hp: 1020, blockCap: 3, armor: 0.28, respawnSec: 8,
    aoe: 64, stun: 0.15, ultType: 'slash_wave', ultColor: '#f472b6', ultPower: 4.4, ultRadius: 170,
    passive: '泗水驍將：26% 機率強勢震退並暈眩 0.72 秒',
    trait: { type: 'knockback', chance: 0.26, distance: 36, stunSec: 0.72 },
    recruitCost: 240, unlockMap: 'hulao_pass',
    branches: [
      { id: 'A', name: '溫酒斬關', desc: '傷害 +28%、破甲 +14%、暴擊 +12%', mods: { dmgMult: 1.28, armorShredBonus: 0.14, critBonus: 0.12, specialKey: 'huaxiong_cleave' } },
      { id: 'B', name: '西涼重甲', desc: '生命 +28%、阻擋 +1、範圍 +20', mods: { hpMult: 1.28, blockBonus: 1, aoeBonus: 20, specialKey: 'huaxiong_shield' } },
    ],
  }),
  g('gongsun_zan', '公孫瓚', 'qun', 'archer', 110, 32, 222, 1.3, '白馬義從', '呼喚白馬疾風箭陣並懸賞邊關', 'arrow_gold', {
    multi: 2, antiCav: 0.35, ultType: 'arrow_rain', ultColor: '#e9d5ff', ultPower: 4.1, ultRadius: 175,
    passive: '邊關賞令：雙連射剋騎，30% 標記懸賞獲 11 軍餉',
    trait: { type: 'bounty', goldBonus: 11, markChance: 0.30 },
    recruitCost: 220, unlockMap: 'hulao_pass',
    branches: [
      { id: 'A', name: '白馬疾射', desc: '攻速 +28%、射程 +16%', mods: { rateMult: 1.28, rangeMult: 1.16, specialKey: 'baima_rapid' } },
      { id: 'B', name: '幽州邊箭', desc: '傷害 +24%、暴擊 +14%、破甲 +12%', mods: { dmgMult: 1.24, critBonus: 0.14, armorShredBonus: 0.12, specialKey: 'youzhou_bounty' } },
    ],
  }),
  g('gao_shun', '高順', 'qun', 'archer', 115, 40, 208, 1.12, '陷陣破甲', '沉重鋼弩齊射並召喚陷陣死士阻敵', 'arrow_ice', {
    armorShred: 0.32, ultType: 'pierce', ultColor: '#d8b4fe', ultPower: 4.5, ultRadius: 185,
    passive: '陷陣營：強破甲 32%，定期召喚高血盾衛阻擋道路',
    trait: { type: 'summon', unitType: 'trapped_camp', interval: 12.0, count: 1, dmg: 30, hp: 520 },
    recruitCost: 260, unlockMap: 'hulao_pass',
    branches: [
      { id: 'A', name: '陷陣重弩', desc: '破甲 +20%、傷害 +24%、射程 +12%', mods: { armorShredBonus: 0.20, dmgMult: 1.24, rangeMult: 1.12, specialKey: 'trapped_bolt' } },
      { id: 'B', name: '百戰死士', desc: '攻速 +22%、範圍 +20、阻擋 +1', mods: { rateMult: 1.22, aoeBonus: 20, blockBonus: 1, specialKey: 'trapped_legion' } },
    ],
  }),
  g('lu_lingqi', '呂玲綺', 'qun', 'archer', 115, 34, 212, 1.45, '飛戟連舞', '甩出雙飛戟高速狙殺高血目標', 'arrow_fire', {
    multi: 2, armorShred: 0.2, ultType: 'arrow_rain', ultColor: '#f0abfc', ultPower: 4.4, ultRadius: 175,
    passive: '鬼神血脈：雙飛戟高速連射，27% 暴擊 2.05 倍傷',
    trait: { type: 'snipe_crit', critChance: 0.27, critMult: 2.05 },
    recruitCost: 300, unlockMap: 'hulao_pass',
    branches: [
      { id: 'A', name: '飛戟奪魂', desc: '暴擊 +18%、傷害 +22%、破甲 +12%', mods: { critBonus: 0.18, dmgMult: 1.22, armorShredBonus: 0.12, specialKey: 'lingqi_crit' } },
      { id: 'B', name: '無雙疾影', desc: '攻速 +30%、射程 +14%', mods: { rateMult: 1.30, rangeMult: 1.14, specialKey: 'lingqi_rapid' } },
    ],
  }),
  g('zhang_jiao', '張角', 'qun', 'strategist', 135, 40, 205, 0.92, '蒼天已死', '黃天雷暴連鎖劈擊並撒豆成兵', 'lightning', {
    multi: 3, stun: 0.12, ultType: 'storm', ultColor: '#facc15', ultPower: 4.9, ultRadius: 195,
    passive: '撒豆成兵：三連鎖落雷，定期召喚 2 名黃巾靈影',
    trait: { type: 'summon', unitType: 'phantom', interval: 8.5, count: 2, dmg: 26, hp: 200 },
    recruitCost: 440, unlockMap: 'hulao_pass',
    branches: [
      { id: 'A', name: '黃天當立', desc: '傷害 +26%、範圍 +26、暴擊 +12%', mods: { dmgMult: 1.26, aoeBonus: 26, critBonus: 0.12, specialKey: 'yellow_heaven' } },
      { id: 'B', name: '太平符陣', desc: '攻速 +26%、射程 +16%', mods: { rateMult: 1.26, rangeMult: 1.16, specialKey: 'taiping_swarm' } },
    ],
  }),
  g('jia_xu', '賈詡', 'qun', 'strategist', 130, 32, 200, 1.0, '十面瘴霧', '劇毒濃霧籠罩敵軍並噬血斬殺', 'poison', {
    aoe: 72, poison: 24, slow: 0.26, ultType: 'poison_cloud', ultColor: '#4ade80', ultPower: 4.5, ultRadius: 195,
    passive: '毒士絕殺：範圍劇毒緩速，直接處決 16% 血下敵軍',
    trait: { type: 'execute', threshold: 0.16, killStack: false, stackPct: 0, maxStacks: 0 },
    recruitCost: 390, unlockMap: 'wuzhang',
    branches: [
      { id: 'A', name: '亂武絕毒', desc: '範圍 +34、傷害 +22%、破甲 +14%', mods: { aoeBonus: 34, dmgMult: 1.22, armorShredBonus: 0.14, specialKey: 'jiaxu_miasma' } },
      { id: 'B', name: '算無遺策', desc: '射程 +20%、攻速 +22%、暴擊 +12%', mods: { rangeMult: 1.20, rateMult: 1.22, critBonus: 0.12, specialKey: 'jiaxu_execute' } },
    ],
  }),
  g('chen_gong', '陳宮', 'qun', 'strategist', 105, 28, 198, 1.1, '智謀連擊', '削弱護甲緩速敵軍並凍結碎擊', 'shadow', {
    slow: 0.24, armorShred: 0.25, ultType: 'vortex', ultColor: '#c084fc', ultPower: 3.9, ultRadius: 175,
    passive: '遲滯破綻：對緩速敵 +28% 暴擊，16% 凍結 1.0 秒',
    trait: { type: 'frost_shatter', critVsSlow: 0.28, freezeChance: 0.16, freezeSec: 1.0 },
    recruitCost: 160, unlockMap: 'hulao_pass',
    branches: [
      { id: 'A', name: '下邳寒計', desc: '破甲 +18%、範圍 +24、射程 +14%', mods: { armorShredBonus: 0.18, aoeBonus: 24, rangeMult: 1.14, specialKey: 'xiapi_shred' } },
      { id: 'B', name: '智略迅擊', desc: '攻速 +28%、暴擊 +16%', mods: { rateMult: 1.28, critBonus: 0.16, specialKey: 'chengong_crit' } },
    ],
  }),
  g('diao_chan', '貂蟬', 'qun', 'siege', 130, 30, 195, 1.05, '傾城魅舞', '音波震退緩速敵軍，誘敵倒戈反擊', 'music', {
    aoe: 70, slow: 0.3, buffAura: 0.24, ultType: 'rally', ultColor: '#f472b6', ultPower: 3.6, ultRadius: 225,
    passive: '閉月魅惑：光環 +24%，22% 魅惑敵軍倒戈 3.5 秒',
    trait: { type: 'charm', chance: 0.22, duration: 3.5 },
    branches: [
      { id: 'A', name: '連環離間', desc: '射程 +22%、攻速 +22%、範圍 +24', mods: { rangeMult: 1.22, rateMult: 1.22, aoeBonus: 24, specialKey: 'charm_master' } },
      { id: 'B', name: '絕世音爆', desc: '傷害 +34%、暴擊 +15%', mods: { dmgMult: 1.34, critBonus: 0.15, specialKey: 'diaochan_wave' } },
    ],
  }),
  g('dong_zhuo', '董卓', 'qun', 'siege', 140, 58, 205, 0.65, '焚城重砲', '超重火砲轟炸附帶灼燒並斂財懸賞', 'cannon', {
    aoe: 96, burn: 16, stun: 0.2, ultType: 'barrage', ultColor: '#f97316', ultPower: 4.8, ultRadius: 200,
    passive: '橫徵暴斂：超大爆破，28% 標記懸賞額外獲 18 軍餉',
    trait: { type: 'bounty', goldBonus: 18, markChance: 0.28 },
    recruitCost: 420, unlockMap: 'hulao_pass',
    branches: [
      { id: 'A', name: '焚毀洛陽', desc: '範圍 +38、傷害 +22%、破甲 +10%', mods: { aoeBonus: 38, dmgMult: 1.22, armorShredBonus: 0.10, specialKey: 'luoyang_fire' } },
      { id: 'B', name: '西涼掠金砲', desc: '攻速 +26%、射程 +14%', mods: { rateMult: 1.26, rangeMult: 1.14, specialKey: 'dongzhuo_greed' } },
    ],
  }),
];

export const GENERAL_MAP = Object.fromEntries(GENERALS.map((x) => [x.id, x]));
