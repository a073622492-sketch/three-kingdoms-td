// 四大基礎兵塔、名將晉升／覺醒消耗與自動戰技規格 v3.0

export const BASE_TOWERS = {
  vanguard: {
    id: 'vanguard',
    name: '刀盾兵營',
    shortName: '兵營',
    icon: '🛡️',
    buildCost: 70,
    lv2Cost: 95,
    desc: '駐守 3 名親兵攔路肉搏',
    tag: '攔路3親兵',
    color: '#38a169',
    levels: {
      1: { dmg: 16, rate: 0.95, range: 135, hp: 230, armor: 0.22, blockCap: 3, soldierCount: 3, respawnSec: 6.5 },
      2: { dmg: 25, rate: 1.05, range: 148, hp: 340, armor: 0.30, blockCap: 3, soldierCount: 3, respawnSec: 5.8 },
    },
  },
  archer: {
    id: 'archer',
    name: '神弓箭樓',
    shortName: '箭樓',
    icon: '🏹',
    buildCost: 70,
    lv2Cost: 95,
    desc: '高射速遠程狙殺・專剋飛行',
    tag: '防空高速',
    color: '#fbbf24',
    levels: {
      1: { dmg: 22, rate: 1.35, range: 215, antiAir: true, antiCav: 0.15 },
      2: { dmg: 35, rate: 1.55, range: 240, antiAir: true, antiCav: 0.25, armorShred: 0.1 },
    },
  },
  strategist: {
    id: 'strategist',
    name: '奇門法壇',
    shortName: '法壇',
    icon: '☯',
    buildCost: 90,
    lv2Cost: 115,
    desc: '無視物防・元素緩速與對空',
    tag: '破甲緩速',
    color: '#60a5fa',
    levels: {
      1: { dmg: 28, rate: 0.85, range: 185, dmgType: 'mag', slow: 0.24, antiAir: true },
      2: { dmg: 45, rate: 0.95, range: 205, dmgType: 'mag', slow: 0.34, antiAir: true, multi: 2 },
    },
  },
  siege: {
    id: 'siege',
    name: '霹靂砲台',
    shortName: '砲台',
    icon: '💣',
    buildCost: 110,
    lv2Cost: 135,
    desc: '範圍重砲轟炸・清場破盾',
    tag: '範圍轟炸',
    color: '#fb923c',
    levels: {
      1: { dmg: 38, rate: 0.56, range: 195, dmgType: 'aoe', aoe: 76, armorShred: 0.15, antiAir: false },
      2: { dmg: 60, rate: 0.64, range: 215, dmgType: 'aoe', aoe: 92, armorShred: 0.25, antiAir: false },
    },
  },
};

export const BASE_TOWER_ORDER = ['vanguard', 'archer', 'strategist', 'siege'];

/**
 * 計算 Lv.2 基礎兵塔晉升為 Lv.3 名將坐鎮的軍餉消耗
 */
export function getPromotionCost(gen) {
  return Math.round((gen?.cost || 120) * 1.22);
}

/**
 * 計算 Lv.3 名將塔覺醒為 Lv.4 神將分支的軍餉消耗
 */
export function getAwakeningCost(gen) {
  return Math.round((gen?.cost || 120) * 1.42);
}

const VALID_SKILL_KINDS = new Set([
  'sniper',
  'cleave',
  'shield_bash',
  'lightning_chain',
  'fire_burst',
  'frost_nova',
  'charm_wave',
  'heal_ward',
  'cluster_bomb',
  'multi_shot',
  'poison_mist',
]);

function clampCd(cd) {
  return Math.max(8.0, Math.min(11.0, Number(cd.toFixed(1))));
}

/**
 * 依名將特質、大招類型、兵種與 ID 決定性映射每 8～11 秒自動施放的招牌戰技規格
 */
export function resolveAutoSkillSpec(gen) {
  if (!gen) {
    return {
      id: 'default_cleave',
      name: '旋風重擊',
      cd: 9.5,
      powerMult: 2.0,
      desc: '猛烈揮擊周圍敵軍造成重創',
      kind: 'cleave',
    };
  }

  const traitType = gen.trait?.type || '';
  const ultType = gen.ultType || '';
  const role = gen.role || 'vanguard';

  let spec;

  if (traitType === 'charm') {
    spec = {
      id: 'charm_wave',
      name: '傾城惑',
      cd: 10.2,
      powerMult: 1.75,
      desc: '釋放魅惑音波震傷敵軍並誘其倒戈反擊',
      kind: 'charm_wave',
    };
  } else if (traitType === 'healer_ally') {
    spec = {
      id: 'heal_ward',
      name: '仁心護陣',
      cd: 9.8,
      powerMult: 1.45,
      desc: '治療並賦予友方親兵與主將護盾，同時震退敵軍',
      kind: 'heal_ward',
    };
  } else if (ultType === 'poison_cloud' || (gen.poison || 0) > 0) {
    spec = {
      id: 'poison_mist',
      name: '瘴毒迷霧',
      cd: 9.6,
      powerMult: 2.05,
      desc: '散佈劇毒瘴霧持續侵蝕並緩速範圍敵群',
      kind: 'poison_mist',
    };
  } else if (traitType === 'fire_detonate') {
    spec = {
      id: 'fire_burst',
      name: '爆裂火符',
      cd: 9.0,
      powerMult: 2.25,
      desc: '引爆目標火勢，對周圍敵陣造成烈焰爆轟',
      kind: 'fire_burst',
    };
  } else if (traitType === 'frost_shatter') {
    spec = {
      id: 'frost_nova',
      name: '寒霜破',
      cd: 9.2,
      powerMult: 2.05,
      desc: '綻放寒霜新星凍結敵軍並觸發碎冰暴擊',
      kind: 'frost_nova',
    };
  } else if (traitType === 'execute') {
    spec = {
      id: 'execute_slash',
      name: '斷魂斬',
      cd: 9.0,
      powerMult: 2.35,
      desc: '重創高威脅目標並直接處決殘血敵軍',
      kind: role === 'siege' ? 'cluster_bomb' : 'cleave',
    };
  } else if (traitType === 'knockback') {
    spec = {
      id: 'shield_bash',
      name: '震岳吼',
      cd: 9.4,
      powerMult: 2.0,
      desc: '震退範圍敵軍並附加暈眩破甲效果',
      kind: 'shield_bash',
    };
  } else if (traitType === 'shuttle') {
    spec = {
      id: 'shuttle_strike',
      name: '穿陣連刺',
      cd: 8.6,
      powerMult: 2.15,
      desc: '高速穿梭連刺多名敵軍並造成持續流血',
      kind: 'cleave',
    };
  } else if (traitType === 'snipe_crit') {
    if (ultType === 'arrow_rain' && (gen.multi || 1) >= 2) {
      spec = {
        id: 'multi_shot',
        name: '連珠箭',
        cd: 8.5,
        powerMult: 2.0,
        desc: '疾射連珠箭陣覆蓋敵軍並優先截擊空中單位',
        kind: 'multi_shot',
      };
    } else {
      spec = {
        id: 'sniper_headshot',
        name: '狙殺爆頭',
        cd: 8.8,
        powerMult: 2.45,
        desc: '精準狙擊高威脅目標造成高倍暴擊與破甲',
        kind: 'sniper',
      };
    }
  } else if (traitType === 'summon') {
    if (role === 'strategist') {
      spec = {
        id: 'bagua_thunder',
        name: '八卦雷咒',
        cd: 9.5,
        powerMult: 2.15,
        desc: '引動八卦天雷連鎖劈擊敵群並緩速定身',
        kind: 'lightning_chain',
      };
    } else if (role === 'siege') {
      spec = {
        id: 'mech_ambush',
        name: '機關伏兵',
        cd: 10.4,
        powerMult: 2.35,
        desc: '轟出機關伏彈炸裂敵陣並重創重甲目標',
        kind: 'cluster_bomb',
      };
    } else {
      spec = {
        id: 'mech_ambush',
        name: '機關伏兵',
        cd: 10.2,
        powerMult: 2.15,
        desc: '齊射陷陣重矢並支援伏兵壓制敵軍',
        kind: 'multi_shot',
      };
    }
  } else if (traitType === 'bounty') {
    const bountyKind = role === 'siege'
      ? 'cluster_bomb'
      : role === 'archer'
        ? 'multi_shot'
        : role === 'strategist'
          ? 'lightning_chain'
          : 'cleave';
    spec = {
      id: 'bounty_mark',
      name: '懸賞令',
      cd: 9.8,
      powerMult: 2.05,
      desc: '標記敵軍懸賞弱點並重擊，擊破可奪額外軍餉',
      kind: bountyKind,
    };
  } else if (role === 'siege') {
    spec = {
      id: 'cluster_bomb',
      name: '子母火彈',
      cd: 10.0,
      powerMult: 2.3,
      desc: '拋射子母火彈引發連環爆破清場',
      kind: 'cluster_bomb',
    };
  } else if (role === 'archer') {
    spec = {
      id: 'multi_shot',
      name: '連珠箭',
      cd: 8.5,
      powerMult: 2.0,
      desc: '高速射出連珠箭羽狙殺敵軍與飛兵',
      kind: 'multi_shot',
    };
  } else if (role === 'strategist') {
    spec = {
      id: 'lightning_chain',
      name: '八卦雷咒',
      cd: 9.2,
      powerMult: 2.1,
      desc: '釋放八卦雷電連鎖轟擊並緩速敵軍',
      kind: 'lightning_chain',
    };
  } else {
    spec = {
      id: 'whirlwind_slash',
      name: '旋風重擊',
      cd: traitType === 'lone_wolf' ? 8.4 : 8.8,
      powerMult: traitType === 'lone_wolf' ? 2.5 : 2.15,
      desc: '橫掃周圍敵陣造成猛烈範圍重擊',
      kind: 'cleave',
    };
  }

  return {
    id: spec.id,
    name: spec.name,
    cd: clampCd(spec.cd),
    powerMult: spec.powerMult,
    desc: spec.desc,
    kind: VALID_SKILL_KINDS.has(spec.kind) ? spec.kind : 'cleave',
  };
}
