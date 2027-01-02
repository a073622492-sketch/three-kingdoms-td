// 長坂坡（已視覺校準山道急彎、當陽橋與林間空地塔位座標，比例 0..1）
export const changban = {
  id: 'changban',
  audioId: 'changban',
  name: '長坂坡',
  subtitle: '漢津丘陵・當陽斷後',
  desc: '曹軍精銳虎豹騎如潮水湧來！蜿蜒山道直指當陽橋咽喉，務必在橋頭部署猛將死守「一夫當關」，頂住夏侯惇與曹純鐵騎衝鋒。',
  bgImage: 'assets/maps/changban.webp',
  unlocked: true,
  bosses: ['夏侯惇', '曹純（虎豹騎）'],
  bossIds: ['boss_xiahou_dun', 'boss_cao_chun'],
  startGold: 460,
  startLives: 20,
  gimmick: {
    id: 'dangyang_bridge',
    name: '當陽橋隘',
    desc: '橋頭範圍內猛將阻擋 +2、減傷 +30%、回怒 +45%',
  },
  bridgeZone: { x: 0.628, y: 0.688, r: 0.165 },
  paths: [
    // 單一路線：西北竹林關隘 -> 上彎坡道 -> 中段髮夾彎 -> 當陽木橋 -> 東南營門
    [
      [0.210, 0.040], [0.275, 0.125], [0.335, 0.195], [0.425, 0.235],
      [0.505, 0.250], [0.572, 0.295], [0.578, 0.345], [0.525, 0.395],
      [0.465, 0.445], [0.402, 0.492], [0.388, 0.545], [0.440, 0.582],
      [0.505, 0.605], [0.565, 0.635], [0.628, 0.688], [0.692, 0.745],
      [0.750, 0.818], [0.805, 0.905], [0.845, 0.965],
    ],
  ],
  slots: [
    { id: 's1',  x: 0.255, y: 0.255, type: 'high', label: '竹林西哨' },
    { id: 's2',  x: 0.350, y: 0.295, type: 'high', label: '上坡伏兵點' },
    { id: 's3',  x: 0.470, y: 0.328, type: 'wood', label: '迴廊中台' },
    { id: 's4',  x: 0.612, y: 0.295, type: 'high', label: '東彎俯擊點' },
    { id: 's5',  x: 0.325, y: 0.505, type: 'high', label: '石燈西岬' },
    { id: 's6',  x: 0.545, y: 0.460, type: 'wood', label: '山腰木台' },
    { id: 's7',  x: 0.510, y: 0.535, type: 'high', label: '橋北望台' },
    { id: 's8',  x: 0.590, y: 0.525, type: 'high', label: '溪崖截擊點' },
    { id: 's9',  x: 0.445, y: 0.655, type: 'wood', label: '橋西林坪' },
    { id: 's10', x: 0.515, y: 0.675, type: 'camp', label: '當陽橋西頭' },
    { id: 's11', x: 0.782, y: 0.720, type: 'camp', label: '當陽橋東頭' },
    { id: 's12', x: 0.665, y: 0.822, type: 'wood', label: '營門守望台' },
  ],
  interactables: [
    { id: 'changban_drum', name: '斷橋戰鼓', icon: '🥁', x: 0.625, y: 0.615, cost: 0, cooldown: 22, radius: 145, effectType: 'bridge_roar', desc: '擂鼓震退當陽橋敵軍並破甲 35%' },
  ],
};
