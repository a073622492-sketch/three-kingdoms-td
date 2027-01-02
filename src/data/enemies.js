// 19 種敵軍 + 8 大戰役首領 BOSS 資料定義 v3.0（含遠程停射、翻躍與空中天燈奇兵）

export const ENEMIES = {
  // ==================== 基礎 / 精英敵軍 (19) ====================
  infantry: {
    id: 'infantry', name: '黃巾輕步兵', hp: 110, speed: 62, armor: 0.05, magRes: 0.0, reward: 12, leak: 1, scale: 0.92,
    blockCost: 1, meleeDmg: 30, meleeRate: 0.95, weaknessTag: '基礎步卒・範圍清場',
    img: 'assets/enemies/infantry.webp', desc: '基礎步卒，數量多',
  },
  shield: {
    id: 'shield', name: '重甲盾兵', hp: 265, speed: 44, armor: 0.45, magRes: 0.05, reward: 20, leak: 1, scale: 1.0,
    blockCost: 1, meleeDmg: 42, meleeRate: 0.85, weaknessTag: '高物防・懼法術',
    img: 'assets/enemies/shield.webp', desc: '高物防，弱軍師法術',
  },
  cavalry: {
    id: 'cavalry', name: '輕騎兵', hp: 156, speed: 108, armor: 0.1, magRes: 0.05, reward: 18, leak: 1, scale: 1.06,
    isCav: true, blockCost: 2, meleeDmg: 54, meleeRate: 1.1, weaknessTag: '高速・懼神射攔截',
    img: 'assets/enemies/cavalry.webp', desc: '高速衝鋒，弱神射緩速',
  },
  archer: {
    id: 'archer', name: '遊騎弓手', hp: 128, speed: 78, armor: 0.08, magRes: 0.12, reward: 16, leak: 1, scale: 0.94,
    blockCost: 1, meleeDmg: 34, meleeRate: 1.05, stopAndShoot: true, shootRange: 168, weaknessTag: '脆皮・速戰速決',
    img: 'assets/enemies/archer.webp', desc: '機動偏快，身板較脆',
  },
  healer: {
    id: 'healer', name: '太平妖道', hp: 178, speed: 56, armor: 0.08, magRes: 0.4, reward: 26, leak: 1, scale: 0.98,
    healer: true, blockCost: 1, meleeDmg: 29, meleeRate: 0.8, weaknessTag: '治療者・優先集火',
    img: 'assets/enemies/healer.webp', desc: '高魔防＋群體治療',
  },
  assassin: {
    id: 'assassin', name: '黑衣死士', hp: 140, speed: 116, armor: 0.08, magRes: 0.15, reward: 22, leak: 1, scale: 0.92,
    evade: 0.22, blockCost: 1, meleeDmg: 66, meleeRate: 1.35, weaknessTag: '高閃避・懼範圍技',
    img: 'assets/enemies/assassin.webp', desc: '疾速＋22% 閃避',
  },
  ram: {
    id: 'ram', name: '攻城衝車', hp: 645, speed: 32, armor: 0.42, magRes: 0.15, reward: 48, leak: 3, scale: 1.28,
    blockCost: 3, meleeDmg: 120, meleeRate: 0.8, weaknessTag: '重型攻城・懼法術破甲',
    img: 'assets/enemies/ram.webp', desc: '超高血極慢，威脅極大',
  },
  gold_cart: {
    id: 'gold_cart', name: '運糧寶車', hp: 230, speed: 86, armor: 0.1, magRes: 0.1, reward: 95, leak: 0, scale: 1.12,
    bonus: true, blockCost: 1, meleeDmg: 0, meleeRate: 1.0, weaknessTag: '擊破噴重金・必攔',
    img: 'assets/enemies/gold_cart.webp', desc: '不扣城防血，擊破噴大獎！',
  },
  iron_cavalry: {
    id: 'iron_cavalry', name: '玄甲重騎', hp: 415, speed: 94, armor: 0.38, magRes: 0.12, reward: 36, leak: 2, scale: 1.18,
    isCav: true, elite: true, blockCost: 2, meleeDmg: 84, meleeRate: 1.05, weaknessTag: '重甲高速・懼破甲與冰緩',
    img: 'assets/enemies/iron_cavalry.webp', desc: '重裝虎豹騎，高防高速',
  },
  flag_bearer: {
    id: 'flag_bearer', name: '督戰旗手', hp: 288, speed: 58, armor: 0.2, magRes: 0.2, reward: 32, leak: 1, scale: 1.06,
    auraSpeed: 1.28, elite: true, blockCost: 1, meleeDmg: 45, meleeRate: 0.9, weaknessTag: '加速光環・優先集火',
    img: 'assets/enemies/flag_bearer.webp', desc: '周圍敵軍加速光環',
  },
  brute: {
    id: 'brute', name: '鐵錘百夫長', hp: 530, speed: 46, armor: 0.32, magRes: 0.15, reward: 38, leak: 2, scale: 1.18,
    berserk: true, elite: true, blockCost: 2, meleeDmg: 98, meleeRate: 0.85, weaknessTag: '半血狂暴・懼擊退控場',
    img: 'assets/enemies/brute.webp', desc: '半血狂暴加速衝鋒',
  },
  shaman: {
    id: 'shaman', name: '黑巫巫師', hp: 278, speed: 54, armor: 0.12, magRes: 0.52, reward: 34, leak: 1, scale: 1.02,
    auraMagRes: 0.25, elite: true, blockCost: 1, meleeDmg: 39, meleeRate: 0.85, stopAndShoot: true, shootRange: 168, weaknessTag: '減傷光環・懼物理神射',
    img: 'assets/enemies/shaman.webp', desc: '高魔防＋減傷光環',
  },
  rattan_armor: {
    id: 'rattan_armor', name: '藤甲兵', hp: 325, speed: 50, armor: 0.62, magRes: 0.1, reward: 28, leak: 1, scale: 1.02,
    fireWeak: 2.4, blockCost: 1, meleeDmg: 49, meleeRate: 0.95, weaknessTag: '極怕火攻 240%',
    img: 'assets/enemies/rattan_armor.webp', desc: '極高物防，但怕火 240%！',
  },
  elephant: {
    id: 'elephant', name: '南蠻象兵', hp: 900, speed: 34, armor: 0.36, magRes: 0.2, reward: 65, leak: 3, scale: 1.38,
    elite: true, blockCost: 3, meleeDmg: 132, meleeRate: 0.8, weaknessTag: '重甲巨獸・懼破甲與重砲',
    img: 'assets/enemies/elephant.webp', desc: '重裝戰象巨獸',
  },
  nanman_warrior: {
    id: 'nanman_warrior', name: '南蠻女戰士', hp: 202, speed: 82, armor: 0.16, magRes: 0.16, reward: 24, leak: 1, scale: 0.98,
    blockCost: 1, meleeDmg: 50, meleeRate: 1.15, weaknessTag: '敏捷突擊・懼猛將阻截',
    img: 'assets/enemies/nanman_warrior.webp', desc: '敏捷突襲戰士',
  },
  shadow_assassin: {
    id: 'shadow_assassin', name: '暗影女死士', hp: 180, speed: 124, armor: 0.08, magRes: 0.2, reward: 26, leak: 1, scale: 0.96,
    evade: 0.3, elite: true, blockCost: 1, meleeDmg: 78, meleeRate: 1.4, vaultLeap: true, weaknessTag: '極速高閃・懼範圍技',
    img: 'assets/enemies/shadow_assassin.webp', desc: '極速＋30% 閃避',
  },
  yellow_priestess: {
    id: 'yellow_priestess', name: '黃巾女巫祝', hp: 242, speed: 60, armor: 0.1, magRes: 0.42, reward: 30, leak: 1, scale: 1.0,
    healer: true, blockCost: 1, meleeDmg: 36, meleeRate: 0.85, stopAndShoot: true, shootRange: 168, weaknessTag: '強效群補・優先集火',
    img: 'assets/enemies/yellow_priestess.webp', desc: '強效群體祈禱治療',
  },
  female_commander: {
    id: 'female_commander', name: '女將軍首領', hp: 600, speed: 68, armor: 0.3, magRes: 0.28, reward: 58, leak: 2, scale: 1.24,
    auraSpeed: 1.2, elite: true, blockCost: 2, meleeDmg: 92, meleeRate: 1.0, weaknessTag: '精英統帥・懼緩速集火',
    img: 'assets/enemies/female_commander.webp', desc: '精英統帥・督軍加速',
  },
  sky_scout: {
    id: 'sky_scout', name: '天燈奇兵', hp: 152, speed: 84, armor: 0.05, magRes: 0.10,
    reward: 22, leak: 1, scale: 0.94, flying: true, blockCost: 0, meleeDmg: 0, meleeRate: 1.0,
    weaknessTag: '空中奇襲・需箭樓／法壇／投矛義兵',
    img: 'assets/enemies/assassin.webp', desc: '乘天燈滑翔越過地面親兵，需遠程防空擊落',
  },

  // ==================== 8 大戰役首領 BOSS ====================
  boss_hua_xiong: {
    id: 'boss_hua_xiong', name: '華雄（虎牢前鋒）', hp: 2625, speed: 44, armor: 0.36, magRes: 0.22, reward: 220, leak: 5, scale: 1.48,
    boss: true, berserk: true, blockCost: 99, meleeDmg: 145, meleeRate: 0.85, bossSkill: 'cleave_roar',
    weaknessTag: '虎牢前鋒・懼破甲與緩速',
    img: 'assets/generals/hua_xiong.webp', desc: 'BOSS・狂暴裂地重斬破甲',
  },
  boss_lu_bu: {
    id: 'boss_lu_bu', name: '魔神呂布', hp: 5250, speed: 52, armor: 0.38, magRes: 0.3, reward: 400, leak: 8, scale: 1.72,
    boss: true, auraSpeed: 1.18, berserk: true, blockCost: 99, meleeDmg: 210, meleeRate: 1.05, bossSkill: 'red_hare_charge',
    weaknessTag: '赤兔衝鋒・備好控制與無雙',
    img: 'assets/enemies/boss_lu_bu_mounted.webp', desc: '終極 BOSS・騎赤兔馬震暈全陣',
  },
  boss_xiahou_dun: {
    id: 'boss_xiahou_dun', name: '夏侯惇（拔矢猛將）', hp: 3250, speed: 46, armor: 0.42, magRes: 0.24, reward: 260, leak: 5, scale: 1.52,
    boss: true, berserk: true, blockCost: 99, meleeDmg: 150, meleeRate: 0.9, bossSkill: 'unyielding_shield',
    weaknessTag: '剛烈護盾・懼法術穿透',
    img: 'assets/generals/xiahou_dun.webp', desc: 'BOSS・剛烈護盾反震衝擊',
  },
  boss_cao_chun: {
    id: 'boss_cao_chun', name: '曹純（虎豹騎）', hp: 4750, speed: 64, armor: 0.4, magRes: 0.26, reward: 380, leak: 7, scale: 1.62,
    boss: true, isCav: true, auraSpeed: 1.22, blockCost: 99, meleeDmg: 175, meleeRate: 1.0, bossSkill: 'tiger_leopard_rush',
    weaknessTag: '喚騎急襲・懼神射與重砲',
    img: 'assets/enemies/iron_cavalry.webp', desc: 'BOSS・召喚虎豹鐵騎加速衝鋒',
  },
  boss_cai_mao: {
    id: 'boss_cai_mao', name: '蔡瑁（荊州水師）', hp: 3625, speed: 42, armor: 0.35, magRes: 0.38, reward: 290, leak: 5, scale: 1.52,
    boss: true, auraMagRes: 0.2, blockCost: 99, meleeDmg: 135, meleeRate: 0.88, bossSkill: 'iron_chain_formation',
    weaknessTag: '鐵索固陣・藉東風火攻破之',
    img: 'assets/enemies/female_commander.webp', desc: 'BOSS・展開鐵索強化全軍雙抗',
  },
  boss_cao_cao: {
    id: 'boss_cao_cao', name: '魏武帝曹操', hp: 6000, speed: 48, armor: 0.4, magRes: 0.36, reward: 460, leak: 8, scale: 1.68,
    boss: true, auraSpeed: 1.2, auraMagRes: 0.22, blockCost: 99, meleeDmg: 160, meleeRate: 0.95, bossSkill: 'wei_emperor_decree',
    weaknessTag: '魏武護盾・連攜爆發集火',
    img: 'assets/generals/cao_cao.webp', desc: '終極 BOSS・魏武勅令全軍加速套盾',
  },
  boss_deng_ai: {
    id: 'boss_deng_ai', name: '鄧艾（陰平奇兵）', hp: 4250, speed: 40, armor: 0.45, magRes: 0.28, reward: 340, leak: 6, scale: 1.56,
    boss: true, blockCost: 99, meleeDmg: 140, meleeRate: 0.82, bossSkill: 'boulder_bombard',
    weaknessTag: '落石封塔・連點碎石解封！',
    img: 'assets/generals/deng_ai.webp', desc: 'BOSS・投擲巨石封印我方武將',
  },
  boss_sima_yi: {
    id: 'boss_sima_yi', name: '鬼謀司馬懿', hp: 6750, speed: 44, armor: 0.36, magRes: 0.48, reward: 520, leak: 9, scale: 1.72,
    boss: true, auraMagRes: 0.28, blockCost: 99, meleeDmg: 165, meleeRate: 0.92, bossSkill: 'dark_seal_fog',
    weaknessTag: '幽霧封主C・連點 3 下解封！',
    img: 'assets/generals/sima_yi.webp', desc: '終極 BOSS・幽霧封印最高輸出武將',
  },
};
