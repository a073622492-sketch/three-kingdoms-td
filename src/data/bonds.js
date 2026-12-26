// 陣營羈絆、兵種共鳴、經典組合羈絆與主動連攜技系統 v2.0
import { FACTIONS, ROLES } from './generals.js';

export const NAMED_BONDS = [
  {
    id: 'peach_oath',
    name: '桃園結義',
    members: ['liu_bei', 'guan_yu', 'zhang_fei'],
    min: 2,
    desc: '2/3 人上場：蜀軍與成員傷害 +15% / +28%',
    bonus: (cnt) => ({ dmg: cnt >= 3 ? 0.28 : 0.15, rate: cnt >= 3 ? 0.15 : 0.08 }),
  },
  {
    id: 'five_tigers',
    name: '五虎上將',
    members: ['guan_yu', 'zhang_fei', 'zhao_yun', 'ma_chao', 'huang_zhong'],
    min: 3,
    desc: '3/5 人上場：全體攻擊 +14% / +30%',
    bonus: (cnt) => ({ dmg: cnt >= 5 ? 0.30 : 0.14, rate: cnt >= 5 ? 0.16 : 0.08 }),
  },
  {
    id: 'crouching_dragon',
    name: '臥龍鳳雛',
    members: ['zhuge_liang', 'pang_tong'],
    min: 2,
    desc: '諸葛亮＋龐統：軍師與成員傷害 +22%、回怒 +20%',
    bonus: () => ({ dmg: 0.22, rage: 0.20 }),
  },
  {
    id: 'wei_twin_stars',
    name: '魏武雙璧',
    members: ['zhang_liao', 'sima_yi'],
    min: 2,
    desc: '張遼＋司馬懿：攻擊 +20%、攻速 +12%',
    bonus: () => ({ dmg: 0.20, rate: 0.12 }),
  },
  {
    id: 'wu_heroes',
    name: '江東雙雄',
    members: ['sun_ce', 'zhou_yu'],
    min: 2,
    desc: '孫策＋周瑜：攻擊 +20%、回怒 +18%',
    bonus: () => ({ dmg: 0.20, rage: 0.18 }),
  },
  {
    id: 'red_cliff',
    name: '赤壁雙傑',
    members: ['zhou_yu', 'zhuge_liang'],
    min: 2,
    desc: '周瑜＋諸葛亮：法術爆發傷害 +24%',
    bonus: () => ({ dmg: 0.24, rate: 0.10 }),
  },
  {
    id: 'peerless_beauty',
    name: '無雙傾城',
    members: ['lu_bu', 'diao_chan'],
    min: 2,
    desc: '呂布＋貂蟬：攻擊 +25%、回怒 +25%',
    bonus: () => ({ dmg: 0.25, rage: 0.25 }),
  },
  {
    id: 'hebei_twins',
    name: '河北雙雄',
    members: ['yan_liang', 'wen_chou'],
    min: 2,
    desc: '顏良＋文醜：攻速 +20%、攻擊 +15%',
    bonus: () => ({ dmg: 0.15, rate: 0.20 }),
  },
  {
    id: 'wei_lords',
    name: '魏武謀團',
    members: ['cao_cao', 'guo_jia', 'xun_yu'],
    min: 2,
    desc: '2/3 人上場：攻擊 +15% / +26%',
    bonus: (cnt) => ({ dmg: cnt >= 3 ? 0.26 : 0.15, rage: 0.15 }),
  },
  {
    id: 'wuzhang_rivals',
    name: '臥龍塚虎',
    members: ['zhuge_liang', 'sima_yi'],
    min: 2,
    desc: '諸葛亮＋司馬懿：攻擊 +18%、回怒 +22%',
    bonus: () => ({ dmg: 0.18, rage: 0.22 }),
  },
  {
    id: 'wu_fire_masters',
    name: '江東火神',
    members: ['zhou_yu', 'lu_xun', 'huang_gai'],
    min: 2,
    desc: '2/3 人上場：攻擊 +16% / +28%',
    bonus: (cnt) => ({ dmg: cnt >= 3 ? 0.28 : 0.16, rage: 0.14 }),
  },
];

// 6 大主動連攜合擊技（當所需武將同時部署於場上時自動充能釋放）
export const COMBO_SKILLS = [
  {
    id: 'combo_peach_oath',
    name: '桃園結義',
    members: ['liu_bei', 'guan_yu', 'zhang_fei'],
    min: 2,
    cooldown: 32,
    color: '#34d399',
    vfxType: 'peach_rally',
    power: 4.2,
    desc: '桃園英氣橫掃全場，治療猛將並提升全軍士氣與怒氣',
  },
  {
    id: 'combo_red_cliff',
    name: '赤壁雙傑',
    members: ['zhou_yu', 'zhuge_liang'],
    min: 2,
    cooldown: 30,
    color: '#fb923c',
    vfxType: 'chibi_inferno',
    power: 5.5,
    desc: '借東風引發風火雷爆，重創全場並施加強力灼燒與緩速',
  },
  {
    id: 'combo_peerless_beauty',
    name: '無雙傾城',
    members: ['lu_bu', 'diao_chan'],
    min: 2,
    cooldown: 28,
    color: '#f472b6',
    vfxType: 'peerless_storm',
    power: 5.8,
    desc: '魔氣花舞席捲戰場，巨額範圍傷害並短暫魅惑暈眩敵軍',
  },
  {
    id: 'combo_five_tigers',
    name: '五虎上將',
    members: ['guan_yu', 'zhang_fei', 'zhao_yun', 'ma_chao', 'huang_zhong'],
    min: 3,
    cooldown: 34,
    color: '#fbbf24',
    vfxType: 'five_tigers_slash',
    power: 6.2,
    desc: '五道金青刀光貫穿戰線，大量破甲並震退高威脅敵軍',
  },
  {
    id: 'combo_wei_twin_stars',
    name: '魏武雙璧',
    members: ['zhang_liao', 'sima_yi'],
    min: 2,
    cooldown: 30,
    color: '#60a5fa',
    vfxType: 'wei_frost_strike',
    power: 5.0,
    desc: '寒淵雷戟交錯爆發，凍結全場緩速目標並削甲重創',
  },
  {
    id: 'combo_wu_heroes',
    name: '江東雙雄',
    members: ['sun_ce', 'zhou_yu'],
    min: 2,
    cooldown: 29,
    color: '#f87171',
    vfxType: 'wu_crimson_wave',
    power: 5.2,
    desc: '霸王炎浪攜琴火連爆，點燃全場敵軍並引爆現有灼燒',
  },
];

/**
 * 計算目前上場武將清單觸發的羈絆列表、全域加成與可用連攜技
 * @param {Array<{id:string, faction:string, role:string}>} activeGenerals
 */
export function computeActiveBonds(activeGenerals) {
  const uniqueIds = new Set(activeGenerals.map((g) => g.id));
  const fCount = { shu: 0, wei: 0, wu: 0, qun: 0 };
  const rCount = { vanguard: 0, archer: 0, strategist: 0, siege: 0 };
  const seenForCount = new Set();

  for (const g of activeGenerals) {
    if (seenForCount.has(g.id)) continue;
    seenForCount.add(g.id);
    if (fCount[g.faction] !== undefined) fCount[g.faction]++;
    if (rCount[g.role] !== undefined) rCount[g.role]++;
  }

  const badges = [];
  let globalDmg = 0;
  let globalRate = 0;
  let globalRage = 0;

  // Faction bonds
  for (const [fid, cnt] of Object.entries(fCount)) {
    if (cnt >= 2) {
      const f = FACTIONS[fid];
      const dmg = cnt >= 4 ? 0.22 : cnt >= 3 ? 0.14 : 0.08;
      const rate = cnt >= 4 ? 0.14 : cnt >= 3 ? 0.08 : 0.04;
      globalDmg += dmg;
      globalRate += rate;
      badges.push({
        type: 'faction',
        name: `${f.name}・${cnt}`,
        color: f.light,
        desc: `同陣營 ${cnt} 位：傷害 +${Math.round(dmg * 100)}%、攻速 +${Math.round(rate * 100)}%`,
      });
    }
  }

  // Role resonances
  for (const [rid, cnt] of Object.entries(rCount)) {
    if (cnt >= 2) {
      const r = ROLES[rid];
      const dmg = cnt >= 3 ? 0.12 : 0.06;
      globalDmg += dmg;
      badges.push({
        type: 'role',
        name: `${r.name}×${cnt}`,
        color: '#f6e05e',
        desc: `${r.name} ${cnt} 位：傷害 +${Math.round(dmg * 100)}%`,
      });
    }
  }

  // Named combo bonds
  for (const bond of NAMED_BONDS) {
    const cnt = bond.members.filter((id) => uniqueIds.has(id)).length;
    if (cnt >= bond.min) {
      const b = bond.bonus(cnt);
      globalDmg += b.dmg || 0;
      globalRate += b.rate || 0;
      globalRage += b.rage || 0;
      badges.push({
        type: 'named',
        name: bond.name,
        color: '#fbd38d',
        desc: bond.desc,
      });
    }
  }

  const activeCombos = COMBO_SKILLS.filter(
    (c) => c.members.filter((id) => uniqueIds.has(id)).length >= c.min
  );

  return {
    badges,
    dmgMult: 1 + Math.min(globalDmg, 0.85),
    rateMult: 1 + Math.min(globalRate, 0.65),
    rageMult: 1 + Math.min(globalRage, 0.8),
    activeCombos,
  };
}
