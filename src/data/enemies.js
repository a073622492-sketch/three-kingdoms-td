// 18 種敵軍 + BOSS 資料定義（對應雲端 Q版三國敵軍圖/）

export const ENEMIES = {
  infantry: {
    id: 'infantry', name: '黃巾輕步兵', hp: 95, speed: 62, armor: 0.05, magRes: 0.0, reward: 12, leak: 1, scale: 0.92,
    img: 'assets/enemies/infantry.webp', desc: '基礎步卒，數量多',
  },
  shield: {
    id: 'shield', name: '重甲盾兵', hp: 230, speed: 44, armor: 0.45, magRes: 0.05, reward: 20, leak: 1, scale: 1.0,
    img: 'assets/enemies/shield.webp', desc: '高物防，弱軍師法術',
  },
  cavalry: {
    id: 'cavalry', name: '輕騎兵', hp: 135, speed: 108, armor: 0.1, magRes: 0.05, reward: 18, leak: 1, scale: 1.06,
    isCav: true, img: 'assets/enemies/cavalry.webp', desc: '高速衝鋒，弱神射緩速',
  },
  archer: {
    id: 'archer', name: '遊騎弓手', hp: 110, speed: 78, armor: 0.08, magRes: 0.12, reward: 16, leak: 1, scale: 0.94,
    img: 'assets/enemies/archer.webp', desc: '機動偏快，身板較脆',
  },
  healer: {
    id: 'healer', name: '太平妖道', hp: 155, speed: 56, armor: 0.08, magRes: 0.4, reward: 26, leak: 1, scale: 0.98,
    healer: true, img: 'assets/enemies/healer.webp', desc: '高魔防＋群體治療',
  },
  assassin: {
    id: 'assassin', name: '黑衣死士', hp: 120, speed: 116, armor: 0.08, magRes: 0.15, reward: 22, leak: 1, scale: 0.92,
    evade: 0.22, img: 'assets/enemies/assassin.webp', desc: '疾速＋22% 閃避',
  },
  ram: {
    id: 'ram', name: '攻城衝車', hp: 560, speed: 32, armor: 0.42, magRes: 0.15, reward: 48, leak: 3, scale: 1.28,
    img: 'assets/enemies/ram.webp', desc: '超高血極慢，威脅極大',
  },
  gold_cart: {
    id: 'gold_cart', name: '運糧寶車', hp: 200, speed: 86, armor: 0.1, magRes: 0.1, reward: 95, leak: 0, scale: 1.12,
    bonus: true, img: 'assets/enemies/gold_cart.webp', desc: '不扣城防血，擊破噴大獎！',
  },
  iron_cavalry: {
    id: 'iron_cavalry', name: '玄甲重騎', hp: 360, speed: 94, armor: 0.38, magRes: 0.12, reward: 36, leak: 2, scale: 1.18,
    isCav: true, elite: true, img: 'assets/enemies/iron_cavalry.webp', desc: '重裝虎豹騎，高防高速',
  },
  flag_bearer: {
    id: 'flag_bearer', name: '督戰旗手', hp: 250, speed: 58, armor: 0.2, magRes: 0.2, reward: 32, leak: 1, scale: 1.06,
    auraSpeed: 1.28, elite: true, img: 'assets/enemies/flag_bearer.webp', desc: '周圍敵軍加速光環',
  },
  brute: {
    id: 'brute', name: '鐵錘百夫長', hp: 460, speed: 46, armor: 0.32, magRes: 0.15, reward: 38, leak: 2, scale: 1.18,
    berserk: true, elite: true, img: 'assets/enemies/brute.webp', desc: '半血狂暴加速衝鋒',
  },
  shaman: {
    id: 'shaman', name: '黑巫巫師', hp: 240, speed: 54, armor: 0.12, magRes: 0.52, reward: 34, leak: 1, scale: 1.02,
    auraMagRes: 0.25, elite: true, img: 'assets/enemies/shaman.webp', desc: '高魔防＋減傷光環',
  },
  rattan_armor: {
    id: 'rattan_armor', name: '藤甲兵', hp: 280, speed: 50, armor: 0.62, magRes: 0.1, reward: 28, leak: 1, scale: 1.02,
    fireWeak: 2.4, img: 'assets/enemies/rattan_armor.webp', desc: '極高物防，但怕火 240%！',
  },
  elephant: {
    id: 'elephant', name: '南蠻象兵', hp: 780, speed: 34, armor: 0.36, magRes: 0.2, reward: 65, leak: 3, scale: 1.38,
    elite: true, img: 'assets/enemies/elephant.webp', desc: '重裝戰象巨獸',
  },
  nanman_warrior: {
    id: 'nanman_warrior', name: '南蠻女戰士', hp: 175, speed: 82, armor: 0.16, magRes: 0.16, reward: 24, leak: 1, scale: 0.98,
    img: 'assets/enemies/nanman_warrior.webp', desc: '敏捷突襲戰士',
  },
  shadow_assassin: {
    id: 'shadow_assassin', name: '暗影女死士', hp: 155, speed: 124, armor: 0.08, magRes: 0.2, reward: 26, leak: 1, scale: 0.96,
    evade: 0.3, elite: true, img: 'assets/enemies/shadow_assassin.webp', desc: '極速＋30% 閃避',
  },
  yellow_priestess: {
    id: 'yellow_priestess', name: '黃巾女巫祝', hp: 210, speed: 60, armor: 0.1, magRes: 0.42, reward: 30, leak: 1, scale: 1.0,
    healer: true, img: 'assets/enemies/yellow_priestess.webp', desc: '強效群體祈禱治療',
  },
  female_commander: {
    id: 'female_commander', name: '女將軍首領', hp: 520, speed: 68, armor: 0.3, magRes: 0.28, reward: 58, leak: 2, scale: 1.24,
    auraSpeed: 1.2, elite: true, img: 'assets/enemies/female_commander.webp', desc: '精英統帥・督軍加速',
  },

  // BOSS（先共用 48 名將原圖並疊加暗紅 BOSS 光環）
  boss_hua_xiong: {
    id: 'boss_hua_xiong', name: '華雄（虎牢前鋒）', hp: 2100, speed: 44, armor: 0.36, magRes: 0.22, reward: 220, leak: 5, scale: 1.48,
    boss: true, berserk: true, img: 'assets/generals/hua_xiong.webp', desc: 'BOSS・半血狂暴重斬',
  },
  boss_lu_bu: {
    id: 'boss_lu_bu', name: '魔神呂布', hp: 4200, speed: 52, armor: 0.38, magRes: 0.3, reward: 400, leak: 8, scale: 1.72,
    boss: true, auraSpeed: 1.18, berserk: true, img: 'assets/enemies/boss_lu_bu_mounted.webp', desc: '終極 BOSS・騎赤兔馬鬼神無雙',
  },
};
