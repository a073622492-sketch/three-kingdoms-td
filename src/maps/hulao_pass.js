// 虎牢關（已視覺校準道路、階梯、關門與木造／城牆塔位座標，比例 0..1）
export const hulaoPass = {
  id: 'hulao_pass',
  audioId: 'hulao_pass',
  name: '虎牢關',
  subtitle: '洛陽雄關・雙路匯流',
  desc: '群雄討董第一險關！敵軍自西側上下兩道木門分進合擊，善用關前哨台與城牆高台建立交叉火力，迎戰華雄與魔神呂布。',
  bgImage: 'assets/maps/hulao_pass.webp',
  unlocked: true,
  bosses: ['華雄', '魔神呂布'],
  bossIds: ['boss_hua_xiong', 'boss_lu_bu'],
  startGold: 440,
  startLives: 20,
  gimmick: {
    id: 'high_wall',
    name: '雄關高台',
    desc: '城牆高台(wall)塔位：射程 +22%、暴擊率 +10%',
  },
  paths: [
    // 北路：左上木門 -> 土道 -> 石階 -> 關前廣場 -> 拱門 -> 帥帳
    [
      [0.060, 0.320], [0.125, 0.295], [0.200, 0.330], [0.275, 0.365],
      [0.345, 0.425], [0.375, 0.495], [0.420, 0.560], [0.495, 0.560],
      [0.555, 0.515], [0.635, 0.445], [0.715, 0.395], [0.795, 0.355],
      [0.848, 0.320],
    ],
    // 南路：左下木門 -> 蜿蜒南道 -> 繞過拒馬 -> 關前廣場 -> 拱門 -> 帥帳
    [
      [0.060, 0.890], [0.145, 0.790], [0.240, 0.768], [0.330, 0.792],
      [0.418, 0.770], [0.468, 0.700], [0.488, 0.618], [0.508, 0.560],
      [0.555, 0.515], [0.635, 0.445], [0.715, 0.395], [0.795, 0.355],
      [0.848, 0.320],
    ],
  ],
  slots: [
    { id: 's1',  x: 0.470, y: 0.478, type: 'wood', label: '關前北哨台' },
    { id: 's2',  x: 0.538, y: 0.625, type: 'wood', label: '關前南哨台' },
    { id: 's3',  x: 0.612, y: 0.358, type: 'wood', label: '關後北哨台' },
    { id: 's4',  x: 0.672, y: 0.530, type: 'wood', label: '關後南哨台' },
    { id: 's5',  x: 0.492, y: 0.252, type: 'wall', label: '北城樓高台' },
    { id: 's6',  x: 0.550, y: 0.365, type: 'wall', label: '中城樓上台' },
    { id: 's7',  x: 0.617, y: 0.462, type: 'wall', label: '中城樓下台' },
    { id: 's8',  x: 0.702, y: 0.650, type: 'wall', label: '南城樓方台' },
    { id: 's9',  x: 0.295, y: 0.465, type: 'high', label: '西崖伏兵台' },
    { id: 's10', x: 0.270, y: 0.655, type: 'high', label: '南岡前哨點' },
    { id: 's11', x: 0.350, y: 0.642, type: 'high', label: '中谷截擊台' },
    { id: 's12', x: 0.768, y: 0.278, type: 'camp', label: '帥帳北翼' },
    { id: 's13', x: 0.802, y: 0.455, type: 'camp', label: '帥帳南翼' },
  ],
  interactables: [
    { id: 'hulao_rock_n', name: '滾木礌石', icon: '🪨', x: 0.255, y: 0.305, cost: 0, cooldown: 20, radius: 105, effectType: 'rockslide', desc: '推落北崖巨石重創並暈眩敵軍' },
    { id: 'hulao_rock_s', name: '滾木礌石', icon: '🪵', x: 0.345, y: 0.725, cost: 0, cooldown: 20, radius: 105, effectType: 'rockslide', desc: '推落南谷滾木重創並震退敵軍' },
  ],
};
