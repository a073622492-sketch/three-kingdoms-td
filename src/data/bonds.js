// 陣營羈絆、兵種共鳴與經典組合羈絆系統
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
    bonus: (cnt) => ({ dmg: cnt >= 5 ? 0.3 : 0.14, rate: cnt >= 5 ? 0.16 : 0.08 }),
  },
  {
    id: 'crouching_dragon',
    name: '臥龍鳳雛',
    members: ['zhuge_liang', 'pang_tong'],
    min: 2,
    desc: '諸葛亮＋龐統：軍師與成員傷害 +22%、回怒 +20%',
    bonus: () => ({ dmg: 0.22, rage: 0.2 }),
  },
  {
    id: 'wei_twin_stars',
    name: '魏武雙璧',
    members: ['zhang_liao', 'sima_yi'],
    min: 2,
    desc: '張遼＋司馬懿：攻擊 +20%、攻速 +12%',
    bonus: () => ({ dmg: 0.2, rate: 0.12 }),
  },
  {
    id: 'wu_heroes',
    name: '江東雙雄',
    members: ['sun_ce', 'zhou_yu'],
    min: 2,
    desc: '孫策＋周瑜：攻擊 +20%、回怒 +18%',
    bonus: () => ({ dmg: 0.2, rage: 0.18 }),
  },
  {
    id: 'red_cliff',
    name: '赤壁雙傑',
    members: ['zhou_yu', 'zhuge_liang'],
    min: 2,
    desc: '周瑜＋諸葛亮：法術爆發傷害 +24%',
    bonus: () => ({ dmg: 0.24, rate: 0.1 }),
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
    bonus: () => ({ dmg: 0.15, rate: 0.2 }),
  },
  {
    id: 'wei_lords',
    name: '魏武謀團',
    members: ['cao_cao', 'guo_jia', 'xun_yu'],
    min: 2,
    desc: '2/3 人上場：攻擊 +15% / +26%',
    bonus: (cnt) => ({ dmg: cnt >= 3 ? 0.26 : 0.15, rage: 0.15 }),
  },
];

/**
 * 計算目前上場武將 ID 清單觸發的羈絆列表與全域加成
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

  return {
    badges,
    dmgMult: 1 + Math.min(globalDmg, 0.85),
    rateMult: 1 + Math.min(globalRate, 0.65),
    rageMult: 1 + Math.min(globalRage, 0.8),
  };
}
