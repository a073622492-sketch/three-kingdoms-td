// 48 位三國名將完整資料（4 陣營 × 12 位）
// 兵種：vanguard（猛將）、archer（神射）、strategist（軍師）、siege（器械）
// 陣營：shu（蜀漢）、wei（曹魏）、wu（東吳）、qun（群雄）

export const FACTIONS = {
  shu: { id: 'shu', name: '蜀漢', short: '蜀', color: '#2f855a', light: '#68d391', bg: 'rgba(47,133,90,0.18)', ring: '#38a169' },
  wei: { id: 'wei', name: '曹魏', short: '魏', color: '#2b6cb0', light: '#63b3ed', bg: 'rgba(43,108,176,0.18)', ring: '#3182ce' },
  wu:  { id: 'wu',  name: '東吳', short: '吳', color: '#c53030', light: '#fc8181', bg: 'rgba(197,48,48,0.18)', ring: '#e53e3e' },
  qun: { id: 'qun', name: '群雄', short: '群', color: '#6b46c1', light: '#b794f4', bg: 'rgba(107,70,193,0.18)', ring: '#805ad5' },
};

export const ROLES = {
  vanguard:   { id: 'vanguard',   name: '猛將', dmgType: 'phys', desc: '近戰橫掃・高爆破甲' },
  archer:     { id: 'archer',     name: '神射', dmgType: 'phys', desc: '遠程高攻速・剋制騎兵' },
  strategist: { id: 'strategist', name: '軍師', dmgType: 'mag',  desc: '無視物防・控場異常' },
  siege:      { id: 'siege',      name: '器械', dmgType: 'aoe',  desc: '範圍轟炸・光環支援' },
};

export const DEFAULT_SQUAD = [
  'guan_yu', 'zhang_fei', 'zhao_yun',
  'huang_zhong', 'sun_shangxiang', 'xiahou_yuan',
  'zhuge_liang', 'zhou_yu', 'sima_yi',
  'huang_yueying', 'diao_chan', 'lu_bu',
];

function g(id, name, faction, role, cost, dmg, range, rate, ultName, ultDesc, vfx, extra = {}) {
  return {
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
    vfx,          // visual style key: 'slash_green','slash_blue','slash_red','arrow_gold','arrow_ice','arrow_fire','lightning','shadow','fire','cannon','poison','music'
    dmgType: ROLES[role].dmgType,
    aoe: extra.aoe || 0,
    slow: extra.slow || 0,         // 0..0.6
    burn: extra.burn || 0,         // DPS
    poison: extra.poison || 0,     // DPS
    armorShred: extra.armorShred || 0, // fraction
    stun: extra.stun || 0,         // chance 0..1
    multi: extra.multi || 1,       // projectiles/targets
    antiCav: extra.antiCav || 0,   // bonus dmg multiplier vs cavalry
    buffAura: extra.buffAura || 0, // buff nearby allies dmg%
    ultType: extra.ultType || 'burst', // 'slash_wave','arrow_rain','pierce','storm','fire_wall','poison_cloud','barrage','rally','vortex'
    ultColor: extra.ultColor || FACTIONS[faction].light,
    ultPower: extra.ultPower || 4.2,
    ultRadius: extra.ultRadius || 165,
    maxRage: extra.maxRage || 100,
    passive: extra.passive || '',
    img: `assets/generals/${id}.webp`,
  };
}

export const GENERALS = [
  // ==================== 蜀漢 (12) ====================
  g('guan_yu', '關羽', 'shu', 'vanguard', 130, 52, 138, 0.95, '青龍偃月斬', '青龍刀氣橫劈大片敵軍，破甲擊退', 'slash_green',
    { aoe: 68, armorShred: 0.25, ultType: 'slash_wave', ultColor: '#34d399', ultPower: 4.8, ultRadius: 190, passive: '攻擊附帶 25% 破甲' }),
  g('zhang_fei', '張飛', 'shu', 'vanguard', 115, 44, 128, 1.05, '當陽怒吼', '震退並暈眩範圍敵軍造成重創', 'slash_green',
    { aoe: 62, stun: 0.18, ultType: 'vortex', ultColor: '#fbbf24', ultPower: 4.0, ultRadius: 175, passive: '普攻 18% 震暈敵軍' }),
  g('zhao_yun', '趙雲', 'shu', 'vanguard', 125, 40, 135, 1.35, '七進七出', '連續穿刺高威脅目標造成多次傷害', 'slash_green',
    { multi: 2, armorShred: 0.15, ultType: 'pierce', ultColor: '#93c5fd', ultPower: 5.0, ultRadius: 185, passive: '雙段銀槍連擊' }),
  g('ma_chao', '馬超', 'shu', 'vanguard', 120, 46, 132, 1.15, '錦馬狂襲', '湛金槍氣爆發，對騎兵與重甲特攻', 'slash_green',
    { antiCav: 0.45, armorShred: 0.2, ultType: 'slash_wave', ultColor: '#fde68a', ultPower: 4.5, ultRadius: 175, passive: '對騎兵傷害 +45%' }),
  g('huang_zhong', '黃忠', 'shu', 'archer', 120, 46, 235, 1.05, '百步穿楊', '貫穿射出烈陽神箭，碎甲重創', 'arrow_gold',
    { armorShred: 0.3, antiCav: 0.35, ultType: 'pierce', ultColor: '#fbbf24', ultPower: 5.6, ultRadius: 240, passive: '超遠射程＋高破甲' }),
  g('wang_ping', '王平', 'shu', 'archer', 95, 22, 200, 1.55, '飛軍連弩', '降下密集強弩箭雨覆蓋目標區域', 'arrow_gold',
    { multi: 2, antiCav: 0.2, ultType: 'arrow_rain', ultColor: '#4ade80', ultPower: 3.8, ultRadius: 155, passive: '無當雙矢連發' }),
  g('yan_yan', '嚴顏', 'shu', 'archer', 100, 34, 210, 1.1, '老將重弦', '射出沉重破甲箭並擊退減速敵軍', 'arrow_gold',
    { slow: 0.2, stun: 0.15, ultType: 'pierce', ultColor: '#86efac', ultPower: 4.3, ultRadius: 175, passive: '命中附帶微緩速與震暈' }),
  g('zhuge_liang', '諸葛亮', 'shu', 'strategist', 145, 42, 210, 0.9, '八陣天雷', '八卦定身緩速並連劈七道天雷', 'lightning',
    { multi: 3, slow: 0.28, ultType: 'storm', ultColor: '#fde047', ultPower: 5.0, ultRadius: 205, passive: '連鎖落雷 3 目標＋緩速' }),
  g('pang_tong', '龐統', 'shu', 'strategist', 125, 36, 195, 1.0, '連環炎陣', '點燃連鎖火網，持續灼燒範圍敵軍', 'fire',
    { aoe: 60, burn: 18, ultType: 'fire_wall', ultColor: '#fb923c', ultPower: 4.4, ultRadius: 180, passive: '灼燒剋制藤甲兵' }),
  g('jiang_wei', '姜維', 'shu', 'strategist', 115, 32, 200, 1.15, '星落北伐', '降下青銀星辰雷擊並蝕甲敵軍', 'lightning',
    { multi: 2, armorShred: 0.25, ultType: 'storm', ultColor: '#7dd3fc', ultPower: 4.2, ultRadius: 175, passive: '法術兼顧破甲' }),
  g('huang_yueying', '黃月英', 'shu', 'siege', 135, 50, 210, 0.72, '奇門天雷車', '連發高爆機關雷彈並暈眩敵軍', 'cannon',
    { aoe: 88, stun: 0.2, ultType: 'barrage', ultColor: '#34d399', ultPower: 4.6, ultRadius: 185, passive: '大範圍木牛開花彈' }),
  g('liu_bei', '劉備', 'shu', 'siege', 125, 28, 190, 0.95, '仁德號令', '大幅鼓舞周圍武將攻速與傷害', 'music',
    { aoe: 55, buffAura: 0.2, ultType: 'rally', ultColor: '#6ee7b7', ultPower: 3.2, ultRadius: 220, passive: '光環：鄰近武將傷害 +20%' }),

  // ==================== 曹魏 (12) ====================
  g('zhang_liao', '張遼', 'wei', 'vanguard', 130, 44, 136, 1.25, '威震逍遙津', '幽藍殘影連刺後爆開雷光', 'slash_blue',
    { multi: 2, stun: 0.12, ultType: 'pierce', ultColor: '#60a5fa', ultPower: 4.9, ultRadius: 185, passive: '雙連戟刺＋高爆發' }),
  g('xu_chu', '許褚', 'wei', 'vanguard', 115, 54, 122, 0.85, '虎癡震地', '巨鎚砸裂大地造成範圍暈眩', 'slash_blue',
    { aoe: 70, stun: 0.22, ultType: 'vortex', ultColor: '#93c5fd', ultPower: 4.3, ultRadius: 170, passive: '重鎚範圍震暈' }),
  g('dian_wei', '典韋', 'wei', 'vanguard', 120, 48, 126, 1.15, '惡來雙戟', '雙戟旋風連斬，越戰越猛', 'slash_blue',
    { aoe: 56, armorShred: 0.2, ultType: 'slash_wave', ultColor: '#38bdf8', ultPower: 4.7, ultRadius: 170, passive: '雙戟橫掃破甲' }),
  g('xiahou_dun', '夏侯惇', 'wei', 'vanguard', 125, 50, 132, 1.0, '剛烈一擊', '重槍橫劈附帶破甲與反震波', 'slash_blue',
    { aoe: 62, armorShred: 0.25, ultType: 'slash_wave', ultColor: '#3b82f6', ultPower: 4.6, ultRadius: 180, passive: '對精英與重甲特攻' }),
  g('xiahou_yuan', '夏侯淵', 'wei', 'archer', 115, 24, 215, 1.75, '神速箭雨', '傾瀉三波高速冰藍箭陣', 'arrow_ice',
    { multi: 2, antiCav: 0.3, ultType: 'arrow_rain', ultColor: '#7dd3fc', ultPower: 4.2, ultRadius: 175, passive: '全場最快射速' }),
  g('zhang_he', '張郃', 'wei', 'archer', 110, 32, 220, 1.25, '鳳羽連射', '精準穿透射擊並減緩目標移動', 'arrow_ice',
    { slow: 0.22, antiCav: 0.25, ultType: 'arrow_rain', ultColor: '#93c5fd', ultPower: 4.0, ultRadius: 170, passive: '箭矢附帶緩速' }),
  g('pang_de', '龐德', 'wei', 'archer', 115, 42, 205, 1.05, '死戰穿甲', '發出超強破甲重弩貫穿重盾', 'arrow_ice',
    { armorShred: 0.35, antiCav: 0.25, ultType: 'pierce', ultColor: '#cbd5e1', ultPower: 4.8, ultRadius: 195, passive: '重甲剋星・35% 破甲' }),
  g('sima_yi', '司馬懿', 'wei', 'strategist', 140, 38, 205, 0.98, '蝕骨寒淵', '展開幽紫漩渦強緩速並大幅破甲', 'shadow',
    { slow: 0.38, armorShred: 0.3, multi: 2, ultType: 'vortex', ultColor: '#a78bfa', ultPower: 4.6, ultRadius: 195, passive: '強緩速＋蝕甲 30%' }),
  g('guo_jia', '郭嘉', 'wei', 'strategist', 125, 34, 205, 1.08, '冰霜遺計', '冰結大片敵軍並提高所受傷害', 'shadow',
    { slow: 0.35, aoe: 60, ultType: 'storm', ultColor: '#67e8f9', ultPower: 4.2, ultRadius: 185, passive: '範圍冰緩控場' }),
  g('xun_yu', '荀彧', 'wei', 'strategist', 115, 28, 195, 1.1, '王佐安瀾', '淨化減速敵軍並鼓舞鄰近友軍', 'shadow',
    { slow: 0.22, buffAura: 0.16, ultType: 'rally', ultColor: '#93c5fd', ultPower: 3.4, ultRadius: 215, passive: '光環：鄰近傷害 +16%' }),
  g('cao_cao', '曹操', 'wei', 'siege', 145, 46, 205, 0.85, '魏武號令', '全場戰鼓震盪轟炸並強化全軍', 'cannon',
    { aoe: 80, buffAura: 0.22, ultType: 'rally', ultColor: '#60a5fa', ultPower: 4.0, ultRadius: 230, passive: '光環：鄰近武將傷害 +22%' }),
  g('deng_ai', '鄧艾', 'wei', 'siege', 125, 52, 220, 0.68, '鑿山落石', '巨石轟炸範圍敵軍造成暈眩', 'cannon',
    { aoe: 92, stun: 0.22, ultType: 'barrage', ultColor: '#94a3b8', ultPower: 4.7, ultRadius: 190, passive: '超大範圍攻城暈眩' }),

  // ==================== 東吳 (12) ====================
  g('sun_ce', '孫策', 'wu', 'vanguard', 125, 48, 134, 1.15, '霸王烈焰', '赤焰長槍橫掃並點燃敵軍', 'slash_red',
    { aoe: 60, burn: 14, ultType: 'slash_wave', ultColor: '#f87171', ultPower: 4.7, ultRadius: 180, passive: '攻擊附帶火焰灼燒' }),
  g('gan_ning', '甘寧', 'wu', 'vanguard', 120, 44, 134, 1.25, '錦帆劫營', '鎖鏈刀雨橫掃並造成短暫震暈', 'slash_red',
    { aoe: 64, stun: 0.16, ultType: 'vortex', ultColor: '#fb7185', ultPower: 4.4, ultRadius: 175, passive: '銅鈴震暈＋靈活範圍' }),
  g('zhou_tai', '周泰', 'wu', 'vanguard', 115, 50, 128, 1.0, '死戰不屈', '重斬破甲並對殘血敵軍增傷', 'slash_red',
    { aoe: 58, armorShred: 0.28, ultType: 'slash_wave', ultColor: '#ef4444', ultPower: 4.5, ultRadius: 170, passive: '破甲斬殺型猛將' }),
  g('ling_tong', '凌統', 'wu', 'vanguard', 105, 34, 132, 1.45, '雙戟疾舞', '高速雙戟連擊，壓制快速敵軍', 'slash_red',
    { multi: 2, antiCav: 0.25, ultType: 'pierce', ultColor: '#fca5a5', ultPower: 4.1, ultRadius: 165, passive: '高速雙戟剋輕騎' }),
  g('taishi_ci', '太史慈', 'wu', 'archer', 120, 34, 220, 1.35, '貫甲天火', '鎖定高威脅敵軍連射燃燒穿甲箭', 'arrow_fire',
    { multi: 2, burn: 12, antiCav: 0.3, ultType: 'arrow_rain', ultColor: '#fb923c', ultPower: 4.5, ultRadius: 175, passive: '雙箭帶火破甲' }),
  g('sun_shangxiang', '孫尚香', 'wu', 'archer', 115, 36, 225, 1.35, '梟姬箭舞', '朝目標區域降下赤金華麗箭雨', 'arrow_fire',
    { multi: 2, antiCav: 0.35, ultType: 'arrow_rain', ultColor: '#f87171', ultPower: 4.3, ultRadius: 175, passive: '靈巧雙射・剋騎兵' }),
  g('huang_gai', '黃蓋', 'wu', 'archer', 110, 38, 200, 1.05, '苦肉火矢', '射出爆裂火油箭，灼燒周圍敵軍', 'arrow_fire',
    { aoe: 50, burn: 20, ultType: 'fire_wall', ultColor: '#f97316', ultPower: 4.3, ultRadius: 175, passive: '藤甲兵最大天敵' }),
  g('zhou_yu', '周瑜', 'wu', 'strategist', 145, 42, 208, 0.95, '赤壁業火', '點燃長條火海持續烈焰灼燒', 'fire',
    { aoe: 68, burn: 24, ultType: 'fire_wall', ultColor: '#fb923c', ultPower: 5.0, ultRadius: 205, passive: '烈焰範圍＋超強灼燒' }),
  g('lu_xun', '陸遜', 'wu', 'strategist', 130, 36, 202, 1.05, '火燒連營', '層層引爆火計，敵越密傷越高', 'fire',
    { aoe: 64, burn: 20, multi: 2, ultType: 'fire_wall', ultColor: '#f97316', ultPower: 4.7, ultRadius: 195, passive: '雙火彈連鎖灼燒' }),
  g('lu_su', '魯肅', 'wu', 'strategist', 110, 26, 195, 1.0, '籌策助陣', '減緩敵軍並提升友軍傷害', 'fire',
    { slow: 0.25, buffAura: 0.18, ultType: 'rally', ultColor: '#fca5a5', ultPower: 3.1, ultRadius: 215, passive: '光環：鄰近傷害 +18%' }),
  g('sun_quan', '孫權', 'wu', 'siege', 135, 44, 212, 0.85, '樓船齊射', '江東艦砲連發重創並鼓舞周邊', 'cannon',
    { aoe: 82, buffAura: 0.18, ultType: 'barrage', ultColor: '#f87171', ultPower: 4.4, ultRadius: 195, passive: '光環＋範圍艦砲' }),
  g('lu_meng', '呂蒙', 'wu', 'siege', 120, 48, 210, 0.78, '白衣突襲', '連環暗襲砲火造成群體暈眩灼燒', 'cannon',
    { aoe: 78, burn: 14, stun: 0.16, ultType: 'barrage', ultColor: '#fb923c', ultPower: 4.5, ultRadius: 180, passive: '火砲兼顧暈眩' }),

  // ==================== 群雄 (12) ====================
  g('lu_bu', '呂布', 'qun', 'vanguard', 160, 62, 142, 1.1, '鬼神無雙舞', '魔氣衝天連劈巨戟震波橫掃全場', 'slash_red',
    { aoe: 76, armorShred: 0.3, stun: 0.16, ultType: 'vortex', ultColor: '#e879f9', ultPower: 5.8, ultRadius: 210, passive: '最強單塔範圍猛將' }),
  g('yan_liang', '顏良', 'qun', 'vanguard', 110, 46, 130, 1.0, '河北猛斬', '大環刀猛烈劈擊造成破甲', 'slash_red',
    { aoe: 58, armorShred: 0.2, ultType: 'slash_wave', ultColor: '#c084fc', ultPower: 4.3, ultRadius: 165, passive: '穩定近戰破甲' }),
  g('wen_chou', '文醜', 'qun', 'vanguard', 110, 48, 128, 0.96, '裂地重斧', '重斧震擊地面暈眩周圍敵軍', 'slash_red',
    { aoe: 62, stun: 0.18, ultType: 'vortex', ultColor: '#a855f7', ultPower: 4.3, ultRadius: 165, passive: '重斧範囲暈眩' }),
  g('hua_xiong', '華雄', 'qun', 'vanguard', 115, 50, 128, 0.95, '西涼狂斬', '開山刀橫掃周圍並附帶擊退', 'slash_red',
    { aoe: 64, stun: 0.15, ultType: 'slash_wave', ultColor: '#f472b6', ultPower: 4.4, ultRadius: 170, passive: '高單發傷害猛將' }),
  g('gongsun_zan', '公孫瓚', 'qun', 'archer', 110, 32, 222, 1.3, '白馬義從', '呼喚白馬疾風箭陣覆蓋敵軍', 'arrow_gold',
    { multi: 2, antiCav: 0.35, ultType: 'arrow_rain', ultColor: '#e9d5ff', ultPower: 4.1, ultRadius: 175, passive: '剋騎兵雙連射' }),
  g('gao_shun', '高順', 'qun', 'archer', 115, 40, 208, 1.12, '陷陣破甲', '沉重鋼弩齊射貫穿重盾防線', 'arrow_ice',
    { armorShred: 0.32, ultType: 'pierce', ultColor: '#d8b4fe', ultPower: 4.5, ultRadius: 185, passive: '陷陣強破甲 32%' }),
  g('lu_lingqi', '呂玲綺', 'qun', 'archer', 115, 34, 212, 1.45, '飛戟連舞', '甩出雙飛戟高速掃射高血目標', 'arrow_fire',
    { multi: 2, armorShred: 0.2, ultType: 'arrow_rain', ultColor: '#f0abfc', ultPower: 4.4, ultRadius: 175, passive: '高攻速雙飛戟' }),
  g('zhang_jiao', '張角', 'qun', 'strategist', 135, 40, 205, 0.92, '蒼天已死', '召喚黃天雷暴連續劈擊範圍敵軍', 'lightning',
    { multi: 3, stun: 0.12, ultType: 'storm', ultColor: '#facc15', ultPower: 4.9, ultRadius: 195, passive: '三連鎖黃天落雷' }),
  g('jia_xu', '賈詡', 'qun', 'strategist', 130, 32, 200, 1.0, '十面瘴霧', '濃郁毒霧籠罩敵軍並持續劇毒', 'poison',
    { aoe: 72, poison: 24, slow: 0.26, ultType: 'poison_cloud', ultColor: '#4ade80', ultPower: 4.5, ultRadius: 195, passive: '範圍劇毒＋緩速' }),
  g('chen_gong', '陳宮', 'qun', 'strategist', 105, 28, 198, 1.1, '智謀連擊', '削弱敵軍護甲並微緩速', 'shadow',
    { slow: 0.24, armorShred: 0.25, ultType: 'vortex', ultColor: '#c084fc', ultPower: 3.9, ultRadius: 175, passive: '性價比控場軍師' }),
  g('diao_chan', '貂蟬', 'qun', 'siege', 130, 30, 195, 1.05, '傾城魅舞', '音波震退緩速敵軍並大幅激勵友軍', 'music',
    { aoe: 70, slow: 0.3, buffAura: 0.24, ultType: 'rally', ultColor: '#f472b6', ultPower: 3.6, ultRadius: 225, passive: '最高友軍光環 +24%' }),
  g('dong_zhuo', '董卓', 'qun', 'siege', 140, 58, 205, 0.65, '焚城重砲', '超重火砲地毯轟炸附帶灼燒', 'cannon',
    { aoe: 96, burn: 16, stun: 0.2, ultType: 'barrage', ultColor: '#f97316', ultPower: 4.8, ultRadius: 200, passive: '最大砲火爆炸範圍' }),
];

export const GENERAL_MAP = Object.fromEntries(GENERALS.map((x) => [x.id, x]));
