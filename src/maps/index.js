// 熱插拔關卡登錄表 — 未來新增戰役圖只需新增 maps/<id>.js 並加入此陣列即可
import { hulaoPass } from './hulao_pass.js';

export const DIFFICULTIES = [
  { id: 'easy',   name: '簡單', waves: 6,  hpMult: 0.85, spdMult: 0.94, goldMult: 1.15, color: '#68d391', desc: '輕鬆體驗武將與羈絆' },
  { id: 'normal', name: '一般', waves: 10, hpMult: 1.0,  spdMult: 1.0,  goldMult: 1.0,  color: '#63b3ed', desc: '標準戰役節奏含雙 BOSS' },
  { id: 'hard',   name: '困難', waves: 14, hpMult: 1.32, spdMult: 1.07, goldMult: 0.94, color: '#f6ad55', desc: '精英重騎與藤甲陣來襲' },
  { id: 'hell',   name: '地獄', waves: 18, hpMult: 1.72, spdMult: 1.14, goldMult: 0.9,  color: '#fc8181', desc: '全兵種狂潮＋強化雙 BOSS' },
];

export const MAPS = [
  hulaoPass,
  // 預留熱插拔擴充槽位（之後補上雲端地圖即可解鎖）
  { id: 'yellow_turban', name: '黃巾之亂', subtitle: '冀州平原・敬請期待', desc: '後續補上戰役地圖即可熱插拔解鎖！', unlocked: false, bosses: ['張角'] },
  { id: 'guandu',        name: '官渡之戰', subtitle: '黃河渡口・敬請期待', desc: '後續補上戰役地圖即可熱插拔解鎖！', unlocked: false, bosses: ['顏良', '文醜'] },
  { id: 'changban',      name: '長坂坡',   subtitle: '漢津丘陵・敬請期待', desc: '後續補上戰役地圖即可熱插拔解鎖！', unlocked: false, bosses: ['虎豹騎'] },
  { id: 'chibi',         name: '赤壁之戰', subtitle: '長江棧道・敬請期待', desc: '後續補上戰役地圖即可熱插拔解鎖！', unlocked: false, bosses: ['曹操'] },
  { id: 'wuzhang',       name: '五丈原',   subtitle: '渭南高地・敬請期待', desc: '後續補上戰役地圖即可熱插拔解鎖！', unlocked: false, bosses: ['司馬懿'] },
];

/**
 * 依據關卡與難度動態生成波次（支援所有 18 種敵軍＋專屬 BOSS）
 */
export function buildWavesForDifficulty(map, diff) {
  const total = diff.waves;
  const waves = [];

  for (let w = 1; w <= total; w++) {
    const p = w / total; // 0..1 progress
    const groups = [];
    const baseCount = Math.round(7 + w * 2.1);

    if (w === 1) {
      groups.push({ type: 'infantry', count: baseCount, interval: 0.95, path: 0 });
      if (map.paths.length > 1) groups.push({ type: 'infantry', count: Math.max(4, Math.floor(baseCount * 0.6)), interval: 1.05, path: 1, delay: 1.4 });
    } else if (w === 2) {
      groups.push({ type: 'infantry', count: baseCount, interval: 0.85, path: 0 });
      groups.push({ type: 'archer', count: Math.round(5 + w), interval: 0.9, path: 1, delay: 0.8 });
    } else if (w === Math.floor(total * 0.5)) {
      // Mid-boss wave: 華雄!
      groups.push({ type: 'shield', count: 5 + Math.floor(w / 2), interval: 1.0, path: 0 });
      groups.push({ type: 'healer', count: 3, interval: 1.6, path: 1, delay: 1.0 });
      groups.push({ type: 'boss_hua_xiong', count: 1, interval: 1.0, path: 0, delay: 2.8 });
    } else if (w === total) {
      // Final wave: 魔神呂布!
      groups.push({ type: 'iron_cavalry', count: diff.id === 'hell' ? 7 : 4, interval: 1.05, path: 0 });
      groups.push({ type: 'flag_bearer', count: 2, interval: 2.2, path: 1, delay: 1.2 });
      groups.push({ type: 'yellow_priestess', count: 2, interval: 2.2, path: 0, delay: 2.0 });
      groups.push({ type: 'boss_lu_bu', count: diff.id === 'hell' ? 2 : 1, interval: 6.5, path: 0, delay: 3.5 });
      if (diff.id === 'hard' || diff.id === 'hell') {
        groups.push({ type: 'elephant', count: diff.id === 'hell' ? 3 : 1, interval: 3.4, path: 1, delay: 4.5 });
      }
    } else {
      // Rich escalating enemy mix
      const poolEarly = ['infantry', 'archer', 'cavalry', 'shield'];
      const poolMid = ['shield', 'cavalry', 'healer', 'assassin', 'rattan_armor', 'nanman_warrior', 'flag_bearer'];
      const poolLate = ['iron_cavalry', 'brute', 'shaman', 'ram', 'elephant', 'shadow_assassin', 'yellow_priestess', 'female_commander', 'rattan_armor'];

      const pick = (arr, i) => arr[(w * 3 + i * 2) % arr.length];
      const mainPool = p < 0.35 ? poolEarly : p < 0.7 ? poolMid : poolLate;
      const g1Type = pick(mainPool, 0);
      const g2Type = pick(mainPool, 1);

      groups.push({ type: g1Type, count: Math.max(3, Math.round(baseCount * (g1Type === 'ram' || g1Type === 'elephant' ? 0.35 : 0.75))), interval: g1Type === 'ram' || g1Type === 'elephant' ? 2.4 : 0.78, path: w % 2 });
      groups.push({ type: g2Type, count: Math.max(3, Math.round(baseCount * (g2Type === 'ram' || g2Type === 'elephant' ? 0.3 : 0.55))), interval: g2Type === 'ram' || g2Type === 'elephant' ? 2.6 : 0.88, path: (w + 1) % map.paths.length, delay: 1.5 });

      if (w % 4 === 0) {
        groups.push({ type: 'gold_cart', count: diff.id === 'easy' ? 1 : 2, interval: 2.2, path: w % map.paths.length, delay: 2.2 });
      }
      if (p > 0.65 && (diff.id === 'hard' || diff.id === 'hell')) {
        groups.push({ type: 'ram', count: 2, interval: 3.0, path: 0, delay: 3.2 });
      }
    }

    const isBoss = w === Math.floor(total * 0.5) || w === total;
    waves.push({
      wave: w,
      isBoss,
      groups,
      rewardGold: Math.round((32 + w * 8) * diff.goldMult),
      hpScale: Math.pow(1.135, w - 1) * diff.hpMult,
      spdScale: diff.spdMult,
    });
  }

  return waves;
}
