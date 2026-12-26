// 主控制器：封面切換、48 名將編隊（localStorage）、關卡／難度選擇、戰鬥 HUD 與浮動建塔選單
import { GENERALS, GENERAL_MAP, FACTIONS, ROLES, DEFAULT_SQUAD } from './data/generals.js';
import { computeActiveBonds } from './data/bonds.js';
import { MAPS, DIFFICULTIES } from './maps/index.js';
import { GameEngine } from './game.js';
import { audio } from './audio.js';

const COVERS = [
  { id: 'yongwu',   name: '勇武', src: 'assets/titles/yongwu.webp' },
  { id: 'chuzheng', name: '出征', src: 'assets/titles/chuzheng.webp' },
  { id: 'xingnan',  name: '型男', src: 'assets/titles/xingnan.webp' },
  { id: 'juezhan',  name: '決戰', src: 'assets/titles/juezhan.webp' },
  { id: 'meiren',   name: '美人', src: 'assets/titles/meiren.webp' },
];

const SAVE_KEY = 'tk_td_save_v1';

function loadSave() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return { squad: [...DEFAULT_SQUAD], records: {}, coverIdx: 0, diffId: 'normal' };
    const parsed = JSON.parse(raw);
    return {
      squad: Array.isArray(parsed.squad) && parsed.squad.length > 0 ? parsed.squad.filter((id) => GENERAL_MAP[id]) : [...DEFAULT_SQUAD],
      records: parsed.records || {},
      coverIdx: typeof parsed.coverIdx === 'number' ? parsed.coverIdx % COVERS.length : 0,
      diffId: parsed.diffId || 'normal',
    };
  } catch {
    return { squad: [...DEFAULT_SQUAD], records: {}, coverIdx: 0, diffId: 'normal' };
  }
}

const state = loadSave();
function persistSave() {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(state)); } catch {}
}

let currentMap = MAPS[0];
let activeSlot = null;
let filterFaction = 'all';
let filterRole = 'all';

const $ = (id) => document.getElementById(id);

const engine = new GameEngine($('game-canvas'), {
  onHudUpdate: renderHud,
  onSlotClick: openBuildPopover,
  onTowerClick: openTowerPopover,
  onClearSelection: closePopovers,
  onVictory: handleVictory,
  onGameOver: handleGameOver,
});

function showScreen(name) {
  document.querySelectorAll('.screen').forEach((s) => s.classList.remove('active'));
  $(`screen-${name}`).classList.add('active');
}

function updateAudioButtons() {
  const bTxt = audio.bgmMuted ? '🎵 音樂：關' : '🎵 音樂：開';
  const sTxt = audio.sfxMuted ? '🔊 音效：關' : '🔊 音效：開';
  $('btn-title-bgm').textContent = bTxt;
  $('btn-title-sfx').textContent = sTxt;
  $('btn-bgm').textContent = audio.bgmMuted ? '🔇' : '🎵';
  $('btn-sfx').textContent = audio.sfxMuted ? '🔇' : '🔊';
}

function applyCover() {
  const c = COVERS[state.coverIdx % COVERS.length];
  $('title-bg').src = c.src;
  $('cover-name').textContent = c.name;
}

// ==================== Title Screen ====================
applyCover();
$('btn-cycle-cover').addEventListener('click', () => {
  audio.unlock();
  audio.playUiClick();
  state.coverIdx = (state.coverIdx + 1) % COVERS.length;
  persistSave();
  applyCover();
});

$('btn-title-bgm').addEventListener('click', () => { audio.unlock(); audio.toggleBgm(); updateAudioButtons(); });
$('btn-title-sfx').addEventListener('click', () => { audio.unlock(); audio.toggleSfx(); updateAudioButtons(); });
$('btn-bgm').addEventListener('click', () => { audio.unlock(); audio.toggleBgm(); updateAudioButtons(); });
$('btn-sfx').addEventListener('click', () => { audio.unlock(); audio.toggleSfx(); updateAudioButtons(); });

$('btn-open-roster').addEventListener('click', () => {
  audio.unlock(); audio.playUiClick(); audio.setBgmMode('title');
  renderRosterModal();
  $('modal-roster').classList.remove('hidden');
});

$('btn-open-maps').addEventListener('click', () => {
  audio.unlock(); audio.playUiClick(); audio.setBgmMode('title');
  renderMapsModal();
  $('modal-maps').classList.remove('hidden');
});

$('btn-quick-start').addEventListener('click', () => {
  audio.unlock(); audio.playUiClick();
  startBattle(currentMap, getCurrentDiff());
});

function getCurrentDiff() {
  return DIFFICULTIES.find((d) => d.id === state.diffId) || DIFFICULTIES[1];
}

// ==================== Roster (48 Generals Squad Builder) ====================
function renderRosterModal() {
  $('squad-count').textContent = `${state.squad.length} / 12`;
  const bonds = computeActiveBonds(state.squad.map((id) => GENERAL_MAP[id]).filter(Boolean));
  $('roster-bonds').innerHTML = bonds.badges.length
    ? bonds.badges.map((b) => `<span class="bond-chip" style="color:${b.color}" title="${b.desc}">${b.name}</span>`).join('')
    : '<span style="font-size:12px;color:#6c4f2b">目前未觸發羈絆（同陣營或同兵種 2 人以上即可啟動）</span>';

  const list = GENERALS.filter((g) =>
    (filterFaction === 'all' || g.faction === filterFaction) &&
    (filterRole === 'all' || g.role === filterRole)
  );

  $('roster-grid').innerHTML = list.map((g) => {
    const f = FACTIONS[g.faction];
    const r = ROLES[g.role];
    const sel = state.squad.includes(g.id);
    return `
      <div class="gen-card ${sel ? 'selected' : ''}" data-gid="${g.id}">
        <span class="fac-badge" style="background:${f.color}">${f.short}</span>
        ${sel ? '<span class="sel-mark">✓</span>' : ''}
        <img src="${g.img}" alt="${g.name}" loading="lazy" />
        <div class="gen-name">${g.name}</div>
        <div class="gen-role">${r.name}｜💰${g.cost}</div>
        <div class="gen-ult">${g.ultName}</div>
      </div>`;
  }).join('');

  $('roster-grid').querySelectorAll('.gen-card').forEach((card) => {
    card.addEventListener('click', () => {
      audio.playUiClick();
      const id = card.dataset.gid;
      const idx = state.squad.indexOf(id);
      if (idx >= 0) {
        if (state.squad.length <= 1) return; // keep at least 1
        state.squad.splice(idx, 1);
      } else {
        if (state.squad.length >= 12) return;
        state.squad.push(id);
      }
      persistSave();
      renderRosterModal();
    });
  });
}

$('filter-faction').querySelectorAll('.chip').forEach((btn) => {
  btn.addEventListener('click', () => {
    $('filter-faction').querySelectorAll('.chip').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    filterFaction = btn.dataset.val;
    renderRosterModal();
  });
});

$('filter-role').querySelectorAll('.chip').forEach((btn) => {
  btn.addEventListener('click', () => {
    $('filter-role').querySelectorAll('.chip').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    filterRole = btn.dataset.val;
    renderRosterModal();
  });
});

$('btn-reset-squad').addEventListener('click', () => {
  audio.playUiClick();
  state.squad = [...DEFAULT_SQUAD];
  persistSave();
  renderRosterModal();
});

$('btn-close-roster').addEventListener('click', () => {
  audio.playUiClick();
  $('modal-roster').classList.add('hidden');
});

// ==================== Map Select & Difficulty ====================
function renderMapsModal() {
  $('diff-bar').innerHTML = DIFFICULTIES.map((d) => `
    <button class="diff-btn ${d.id === state.diffId ? 'active' : ''}" data-diff="${d.id}">
      <div class="diff-name" style="color:${d.id === state.diffId ? d.color : ''}">${d.name}</div>
      <div class="diff-waves">${d.waves} 波｜${d.desc}</div>
    </button>`).join('');

  $('diff-bar').querySelectorAll('.diff-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      audio.playUiClick();
      state.diffId = btn.dataset.diff;
      persistSave();
      renderMapsModal();
    });
  });

  const diff = getCurrentDiff();
  $('maps-grid').innerHTML = MAPS.map((m) => {
    const recKey = `${m.id}_${diff.id}`;
    const stars = state.records[recKey] || 0;
    const thumbStyle = m.bgImage ? `style="background-image:url('${m.bgImage}')"` : '';
    return `
      <div class="map-card ${m.unlocked ? '' : 'locked'}">
        <div class="map-thumb" ${thumbStyle}>
          ${m.bgImage ? '' : '敬請期待'}
          ${stars > 0 ? `<span class="map-stars">${'★'.repeat(stars)}</span>` : ''}
        </div>
        <div class="map-body">
          <div class="map-title">${m.name}</div>
          <div class="map-sub">${m.subtitle}｜首領：${m.bosses.join('、')}</div>
          <div class="map-desc">${m.desc}</div>
          <button class="ink-btn ${m.unlocked ? 'gold' : ''}" data-map="${m.id}" ${m.unlocked ? '' : 'disabled'}>
            ${m.unlocked ? `出征（${diff.name}・${diff.waves}波）` : '尚未開放'}
          </button>
        </div>
      </div>`;
  }).join('');

  $('maps-grid').querySelectorAll('button[data-map]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const m = MAPS.find((x) => x.id === btn.dataset.map);
      if (!m || !m.unlocked) return;
      audio.playUiClick();
      $('modal-maps').classList.add('hidden');
      startBattle(m, getCurrentDiff());
    });
  });
}

$('btn-close-maps').addEventListener('click', () => {
  audio.playUiClick();
  $('modal-maps').classList.add('hidden');
});

// ==================== Battle Flow & HUD ====================
function startBattle(map, diff) {
  currentMap = map;
  closePopovers();
  $('modal-result').classList.add('hidden');
  $('hud-map-label').textContent = `${map.name}・${diff.name}（${diff.waves}波）`;
  showScreen('battle');
  engine.startLevel(map, diff);
  updateAudioButtons();
}

function renderHud(h) {
  $('hud-gold').textContent = h.gold;
  $('hud-lives').textContent = h.lives;
  $('hud-wave').textContent = h.wave;
  $('hud-total-waves').textContent = h.totalWaves;
  $('btn-speed').textContent = `${h.speed}x`;
  $('btn-pause').textContent = h.paused ? '繼續' : '暫停';

  const earlyBtn = $('btn-next-wave');
  if (h.canCallEarly) {
    earlyBtn.style.display = 'inline-block';
    earlyBtn.textContent = `提前迎戰 (${h.waveCooldown}s)`;
  } else {
    earlyBtn.style.display = 'none';
  }

  $('hud-bonds').innerHTML = h.bonds
    .map((b) => `<span class="bond-chip" style="color:${b.color}" title="${b.desc}">${b.name}</span>`)
    .join('');

  for (const id of ['fire', 'bagua', 'rally']) {
    const s = h.stratagems[id];
    const btn = $(`strat-${id}`);
    const cdEl = $(`cd-${id}`);
    btn.disabled = s.cd > 0;
    btn.classList.toggle('aiming', h.aiming === id);
    cdEl.textContent = s.cd > 0 ? `${Math.ceil(s.cd)}s` : '就緒';
  }

  // Live refresh open tower popover
  if (activeSlot) {
    const t = engine.getTowerAtSlot(activeSlot.id);
    if (t && !$('tower-popover').classList.contains('hidden')) {
      refreshTowerPopover(t);
    }
  }
}

$('btn-next-wave').addEventListener('click', () => engine.startNextWaveEarly());
$('btn-speed').addEventListener('click', () => { audio.playUiClick(); engine.toggleSpeed(); });
$('btn-pause').addEventListener('click', () => { audio.playUiClick(); engine.setPaused(!engine.paused); });
$('btn-exit-battle').addEventListener('click', () => {
  audio.playUiClick();
  engine.stop();
  closePopovers();
  audio.setBgmMode('title');
  showScreen('title');
});

document.querySelectorAll('.strat-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    audio.unlock();
    engine.activateStratagem(btn.dataset.strat);
  });
});

// ==================== Build & Tower Popovers ====================
function positionPopover(el, normX, normY) {
  const wrap = document.querySelector('.battle-wrapper').getBoundingClientRect();
  const px = normX * wrap.width;
  const py = normY * wrap.height;
  const left = Math.min(Math.max(12, px - 150), wrap.width - 375);
  const top = py > wrap.height * 0.56 ? Math.max(54, py - 245) : Math.min(wrap.height - 245, py + 32);
  el.style.left = `${left}px`;
  el.style.top = `${top}px`;
}

function closePopovers() {
  activeSlot = null;
  $('build-popover').classList.add('hidden');
  $('tower-popover').classList.add('hidden');
}

$('btn-close-build').addEventListener('click', closePopovers);
$('btn-close-tower').addEventListener('click', closePopovers);

function openBuildPopover(slot) {
  activeSlot = slot;
  $('tower-popover').classList.add('hidden');
  $('build-slot-label').textContent = `招募武將・${slot.label}`;

  const squadGens = state.squad.map((id) => GENERAL_MAP[id]).filter(Boolean);
  $('build-grid').innerHTML = squadGens.map((g) => `
    <button class="build-item" data-gid="${g.id}" ${engine.gold < g.cost ? 'disabled' : ''}>
      <img src="${g.img}" alt="${g.name}" />
      <div class="build-name">${g.name}</div>
      <div class="build-cost">💰${g.cost}</div>
    </button>`).join('');

  $('build-grid').querySelectorAll('.build-item').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (engine.buildTower(slot.id, btn.dataset.gid)) {
        closePopovers();
      }
    });
  });

  positionPopover($('build-popover'), slot.x, slot.y);
  $('build-popover').classList.remove('hidden');
}

function openTowerPopover(tower, slot) {
  activeSlot = slot;
  $('build-popover').classList.add('hidden');
  refreshTowerPopover(tower);
  positionPopover($('tower-popover'), slot.x, slot.y);
  $('tower-popover').classList.remove('hidden');
}

function refreshTowerPopover(t) {
  const g = t.gen;
  const f = FACTIONS[g.faction];
  const r = ROLES[g.role];
  const eff = engine.getEffectiveStats(t);
  const upCost = engine.getUpgradeCost(t);
  const ready = t.rage >= g.maxRage;

  $('tower-title').textContent = `${g.name} Lv.${t.level}（${f.short}・${r.name}）`;
  $('tower-img').src = g.img;
  $('tower-meta').textContent = `無雙：${g.ultName}｜擊殺 ${t.kills}`;
  $('tower-stats').textContent = `攻擊 ${Math.round(eff.dmg)}｜攻速 ${eff.rate.toFixed(2)}｜怒氣 ${Math.round(t.rage)}/${g.maxRage}`;
  $('tower-passive').textContent = g.passive || g.ultDesc;

  const ultBtn = $('btn-tower-ult');
  ultBtn.disabled = !ready;
  ultBtn.textContent = ready ? '施放無雙！' : `集氣 ${Math.round((t.rage / g.maxRage) * 100)}%`;

  const upBtn = $('btn-tower-upgrade');
  if (upCost === null) {
    upBtn.disabled = true;
    upBtn.textContent = '已滿級';
  } else {
    upBtn.disabled = engine.gold < upCost;
    upBtn.textContent = `升級 💰${upCost}`;
  }
}

$('btn-tower-ult').addEventListener('click', () => {
  if (activeSlot && engine.triggerUltimate(activeSlot.id)) {
    closePopovers();
  }
});
$('btn-tower-upgrade').addEventListener('click', () => {
  if (activeSlot) {
    engine.upgradeTower(activeSlot.id);
    const t = engine.getTowerAtSlot(activeSlot.id);
    if (t) refreshTowerPopover(t);
  }
});
$('btn-tower-sell').addEventListener('click', () => {
  if (activeSlot) {
    engine.sellTower(activeSlot.id);
    closePopovers();
  }
});

// ==================== Victory / Defeat ====================
function handleVictory({ stars, lives, score, map, difficulty }) {
  const key = `${map.id}_${difficulty.id}`;
  state.records[key] = Math.max(state.records[key] || 0, stars);
  persistSave();
  closePopovers();
  $('result-title').textContent = `${map.name}・大獲全勝！`;
  $('result-stars').textContent = '★'.repeat(stars) + '☆'.repeat(3 - stars);
  $('result-summary').textContent = `難度：${difficulty.name}｜剩餘城防：${lives}｜戰功總分：${score}`;
  $('modal-result').classList.remove('hidden');
  audio.playUpgrade();
}

function handleGameOver({ wave, totalWaves, score, map, difficulty }) {
  closePopovers();
  $('result-title').textContent = `${map.name}・防線失守`;
  $('result-stars').textContent = '☆☆☆';
  $('result-summary').textContent = `難度：${difficulty.name}｜撐到第 ${wave} / ${totalWaves} 波｜戰功總分：${score}`;
  $('modal-result').classList.remove('hidden');
  audio.playLeak();
}

$('btn-result-retry').addEventListener('click', () => startBattle(currentMap, getCurrentDiff()));
$('btn-result-maps').addEventListener('click', () => {
  $('modal-result').classList.add('hidden');
  showScreen('title');
  renderMapsModal();
  $('modal-maps').classList.remove('hidden');
});
$('btn-result-title').addEventListener('click', () => {
  $('modal-result').classList.add('hidden');
  audio.setBgmMode('title');
  showScreen('title');
});
