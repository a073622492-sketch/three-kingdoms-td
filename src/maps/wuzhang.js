// 五丈原（已視覺校準南北雙路、十四座圓形石台與中央七星燈八卦壇，比例 0..1）
export const wuzhang = {
  id: 'wuzhang',
  audioId: 'wuzhang',
  name: '五丈原',
  subtitle: '渭南星夜・七星續命',
  desc: '北斗星懸於五丈原寒夜，魏軍兵分南北夾擊中央七星燈壇！只要守住八卦壇外圍不讓敵軍踏入，星燈便會持續充能並降下天雷破敵。迎戰鄧艾與鬼謀司馬懿！',
  bgImage: 'assets/maps/wuzhang.webp',
  unlocked: true,
  bosses: ['鄧艾', '鬼謀司馬懿'],
  bossIds: ['boss_deng_ai', 'boss_sima_yi'],
  startGold: 500,
  startLives: 20,
  gimmick: {
    id: 'seven_star_altar',
    name: '七星燈壇',
    desc: '無敵軍踏上中央八卦壇時持續充能，滿能降下北斗天雷轟擊全場並縮短全軍冷卻！',
  },
  altarPos: { x: 0.495, y: 0.530 },
  altarRadius: 0.105,
  paths: [
    // 北路：西北石城門 -> 八卦壇北緣 -> 東北大營
    [
      [0.175, 0.255], [0.235, 0.355], [0.340, 0.395], [0.425, 0.415],
      [0.500, 0.402], [0.585, 0.415], [0.665, 0.392], [0.748, 0.340],
      [0.822, 0.270],
    ],
    // 南路：西南木門 -> 八卦壇南緣 -> 東南大營
    [
      [0.132, 0.752], [0.225, 0.725], [0.330, 0.695], [0.415, 0.652],
      [0.500, 0.640], [0.585, 0.655], [0.670, 0.692], [0.750, 0.742],
      [0.820, 0.790],
    ],
  ],
  slots: [
    { id: 's1',  x: 0.314, y: 0.318, type: 'stone', label: '乾位外石台' },
    { id: 's2',  x: 0.420, y: 0.355, type: 'stone', label: '坎位內石台' },
    { id: 's3',  x: 0.573, y: 0.368, type: 'stone', label: '艮位內石台' },
    { id: 's4',  x: 0.676, y: 0.318, type: 'stone', label: '東北外石台' },
    { id: 's5',  x: 0.228, y: 0.452, type: 'stone', label: '西北前哨台' },
    { id: 's6',  x: 0.336, y: 0.456, type: 'stone', label: '震位西石台' },
    { id: 's7',  x: 0.682, y: 0.462, type: 'stone', label: '兌位東石台' },
    { id: 's8',  x: 0.782, y: 0.435, type: 'stone', label: '東北營前石台' },
    { id: 's9',  x: 0.228, y: 0.655, type: 'stone', label: '西南前哨台' },
    { id: 's10', x: 0.334, y: 0.642, type: 'stone', label: '巽位西石台' },
    { id: 's11', x: 0.436, y: 0.722, type: 'stone', label: '離位內石台' },
    { id: 's12', x: 0.572, y: 0.720, type: 'stone', label: '坤位內石台' },
    { id: 's13', x: 0.672, y: 0.645, type: 'stone', label: '東南護壇台' },
    { id: 's14', x: 0.774, y: 0.658, type: 'stone', label: '東南營前石台' },
  ],
  interactables: [
    { id: 'wuzhang_lantern', name: '祈風孔明燈', icon: '🏮', x: 0.495, y: 0.530, cost: 0, cooldown: 18, radius: 150, effectType: 'star_lantern', desc: '七星燈充能 +28% 並降天雷轟擊 3 名敵軍' },
  ],
};
