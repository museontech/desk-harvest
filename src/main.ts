import './styles.css';
import { audio } from './game/audio';
import { FarmEngine } from './game/engine';
import {
  BackdropMode,
  BOTS,
  BUILDINGS,
  CROPS,
  GameSnapshot,
  Lang,
  UPGRADES,
} from './game/types';

type PanelTab = 'crops' | 'build' | 'bots' | 'upgrades' | null;

const app = document.getElementById('app')!;
const canvas = document.getElementById('farm-canvas') as HTMLCanvasElement;
const drawer = document.getElementById('farm-drawer')!;
const drawerTitle = document.getElementById('drawer-title')!;
const drawerContent = document.getElementById('drawer-content')!;
const drawerClose = document.getElementById('drawer-close')!;

const hudParts = document.getElementById('hud-parts')!;
const hudBiofuel = document.getElementById('hud-biofuel')!;
const hudHarvested = document.getElementById('hud-harvested')!;
const hudSlack = document.getElementById('hud-slack')!;
const hudDay = document.getElementById('hud-day')!;

const btnMute = document.getElementById('btn-mute')!;
const btnLang = document.getElementById('btn-lang')!;
const btnBoss = document.getElementById('btn-boss')!;
const btnRestoreFarm = document.getElementById('btn-restore-farm')!;
const buildBanner = document.getElementById('build-banner')!;
const buildBannerText = document.getElementById('build-banner-text')!;
const buildCancel = document.getElementById('build-cancel')!;
const farmHint = document.getElementById('farm-hint')!;

let activePanel: PanelTab = null;
let lastSnap: GameSnapshot | null = null;
let bossHidden = false;
let lang: Lang = 'zh';

const engine = new FarmEngine(canvas, (snap) => {
  lastSnap = snap;
  renderHud(snap);
  if (activePanel) renderDrawer(snap);
});

engine.start();

function formatTime(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function renderHud(snap: GameSnapshot) {
  hudParts.textContent = String(snap.parts);
  hudBiofuel.textContent = String(snap.biofuel);
  hudHarvested.textContent = String(snap.totalHarvested);
  hudSlack.textContent = formatTime(snap.slackingSeconds);
  hudDay.textContent = snap.dayPhaseLabel[lang];

  if (snap.tool.kind === 'build') {
    const activeBuilding = snap.tool.building;
    const def = BUILDINGS.find((b) => b.type === activeBuilding);
    buildBanner.classList.remove('hidden');
    buildBannerText.textContent =
      lang === 'zh'
        ? `建造：${def?.name.zh ?? ''} · 点击草地放置`
        : `Build: ${def?.name.en ?? ''} · Click grass to place`;
  } else {
    buildBanner.classList.add('hidden');
  }
}

function renderDrawer(snap: GameSnapshot) {
  if (!activePanel) {
    drawer.classList.add('hidden');
    return;
  }
  drawer.classList.remove('hidden');

  const titles: Record<Exclude<PanelTab, null>, Record<Lang, string>> = {
    crops: { zh: '🌱 选择种植作物', en: '🌱 Select Crop' },
    build: { zh: '🏗️ 建造农场设施', en: '🏗️ Build Farm' },
    bots: { zh: '🤖 雇佣助手机器人', en: '🤖 Hire Helper Bots' },
    upgrades: { zh: '⬆️ 农场效率升级', en: '⬆️ Farm Upgrades' },
  };
  drawerTitle.textContent = titles[activePanel][lang];

  let html = '';

  if (activePanel === 'crops') {
    for (const c of CROPS) {
      const unlocked = snap.totalHarvested >= c.unlockHarvests;
      const selected = snap.selectedCrop === c.id;
      const costText = !unlocked
        ? lang === 'zh'
          ? `收获 ${c.unlockHarvests} 次解锁`
          : `Unlock at ${c.unlockHarvests}`
        : c.seedCost === 0
        ? lang === 'zh'
          ? '免费'
          : 'Free'
        : `🪙 ${c.seedCost}`;
      html += `
        <button class="item-card ${selected ? 'selected' : ''} ${unlocked ? '' : 'locked'}" data-crop="${c.id}">
          <div class="item-left">
            <div class="item-swatch" style="background:${c.color}28;border:2px solid ${c.color};">🌾</div>
            <div>
              <div class="item-name">${c.name[lang]} ${selected ? (lang === 'zh' ? '✓ 当前' : '✓ Active') : ''}</div>
              <div class="item-desc">${c.desc[lang]} · 产 🪙${c.partsYield} ⚡${c.biofuelYield}</div>
            </div>
          </div>
          <span class="item-cost">${costText}</span>
        </button>
      `;
    }
  } else if (activePanel === 'build') {
    for (const b of BUILDINGS) {
      const active = snap.tool.kind === 'build' && snap.tool.building === b.type;
      const can = snap.parts >= b.costParts && snap.biofuel >= b.costBiofuel;
      const costStr = `🪙${b.costParts}${b.costBiofuel > 0 ? ` ⚡${b.costBiofuel}` : ''}`;
      html += `
        <button class="item-card ${active ? 'selected' : ''}" data-build="${b.type}">
          <div class="item-left">
            <div class="item-swatch">${b.icon}</div>
            <div>
              <div class="item-name">${b.name[lang]}</div>
              <div class="item-desc">${b.desc[lang]}</div>
            </div>
          </div>
          <span class="item-cost ${can ? '' : 'cannot'}">${costStr}</span>
        </button>
      `;
    }
  } else if (activePanel === 'bots') {
    for (const bot of BOTS) {
      const cost = engine.getBotCost(bot.role);
      const owned = snap.botCounts[bot.role];
      const can = snap.parts >= cost.parts && snap.biofuel >= cost.biofuel;
      html += `
        <button class="item-card" data-hire="${bot.role}">
          <div class="item-left">
            <div class="item-swatch" style="background:${bot.color}30;border:2px solid ${bot.color};">${bot.icon}</div>
            <div>
              <div class="item-name">${bot.name[lang]} (${owned})</div>
              <div class="item-desc">${bot.desc[lang]}</div>
            </div>
          </div>
          <span class="item-cost ${can ? '' : 'cannot'}">🪙${cost.parts} ⚡${cost.biofuel}</span>
        </button>
      `;
    }
  } else if (activePanel === 'upgrades') {
    for (const u of UPGRADES) {
      const lv = snap.upgrades[u.id];
      const maxed = lv >= u.maxLevel;
      const cost = engine.getUpgradeCost(u.id);
      const can = !maxed && snap.parts >= cost.parts && snap.biofuel >= cost.biofuel;
      html += `
        <button class="item-card ${maxed ? 'selected' : ''}" data-upgrade="${u.id}">
          <div class="item-left">
            <div class="item-swatch">${u.icon}</div>
            <div>
              <div class="item-name">${u.name[lang]} Lv.${lv}/${u.maxLevel}</div>
              <div class="item-desc">${u.desc[lang]}</div>
            </div>
          </div>
          <span class="item-cost ${maxed ? '' : can ? '' : 'cannot'}">${
        maxed ? 'MAX' : `🪙${cost.parts} ⚡${cost.biofuel}`
      }</span>
        </button>
      `;
    }
    html += `
      <div class="drawer-footer-row">
        <span>${lang === 'zh' ? `已开垦农田：${snap.plotCount} 块` : `Farm Plots: ${snap.plotCount}`}</span>
        <button class="reset-btn" id="btn-reset-save">${lang === 'zh' ? '重置存档' : 'Reset Save'}</button>
      </div>
    `;
  }

  drawerContent.innerHTML = html;

  drawerContent.querySelectorAll<HTMLButtonElement>('[data-crop]').forEach((el) => {
    el.addEventListener('click', () => {
      engine.setSelectedCrop(el.dataset.crop as typeof CROPS[number]['id']);
    });
  });
  drawerContent.querySelectorAll<HTMLButtonElement>('[data-build]').forEach((el) => {
    el.addEventListener('click', () => {
      const b = el.dataset.build as typeof BUILDINGS[number]['type'];
      const isSame = lastSnap?.tool.kind === 'build' && lastSnap.tool.building === b;
      engine.setBuildTool(isSame ? null : b);
      if (!isSame) setPanel(null);
    });
  });
  drawerContent.querySelectorAll<HTMLButtonElement>('[data-hire]').forEach((el) => {
    el.addEventListener('click', () => {
      engine.hireBot(el.dataset.hire as typeof BOTS[number]['role']);
    });
  });
  drawerContent.querySelectorAll<HTMLButtonElement>('[data-upgrade]').forEach((el) => {
    el.addEventListener('click', () => {
      engine.buyUpgrade(el.dataset.upgrade as typeof UPGRADES[number]['id']);
    });
  });
  const resetBtn = document.getElementById('btn-reset-save');
  if (resetBtn) {
    resetBtn.addEventListener('click', () => {
      if (confirm(lang === 'zh' ? '确定重置农场存档吗？' : 'Reset your farm progress?')) {
        engine.resetFarm();
      }
    });
  }
}

function setPanel(tab: PanelTab) {
  activePanel = activePanel === tab ? null : tab;
  document.querySelectorAll<HTMLButtonElement>('.rail-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.panel === activePanel);
  });
  if (activePanel && lastSnap) {
    renderDrawer(lastSnap);
  } else {
    drawer.classList.add('hidden');
  }
  audio.playClick();
}

document.querySelectorAll<HTMLButtonElement>('.rail-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    setPanel(btn.dataset.panel as PanelTab);
  });
});

drawerClose.addEventListener('click', () => setPanel(null));
buildCancel.addEventListener('click', () => engine.setBuildTool(null));

// Backdrop mode switcher
document.querySelectorAll<HTMLButtonElement>('.mode-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    const mode = btn.dataset.mode as BackdropMode;
    app.classList.remove('mode-office', 'mode-zen', 'mode-expanded');
    app.classList.add(`mode-${mode}`);
    document.querySelectorAll('.mode-btn').forEach((b) => b.classList.toggle('active', b === btn));
    audio.playClick();
    setTimeout(() => engine.resize(), 240);
  });
});

// Mute toggle
btnMute.addEventListener('click', () => {
  audio.muted = !audio.muted;
  btnMute.textContent = audio.muted ? '🔇' : '🔊';
});

// Language toggle
function applyLangUI() {
  engine.lang = lang;
  btnLang.textContent = lang === 'zh' ? 'EN' : '中';
  btnBoss.textContent = lang === 'zh' ? '🕶️ 老板键' : '🕶️ Boss Key';
  btnRestoreFarm.textContent = lang === 'zh' ? '按 ESC 或点击恢复底部农场' : 'Press ESC or click to restore farm';
  farmHint.textContent =
    lang === 'zh'
      ? '拖动或 A/D 平移 · 点击地块种植/浇水/收获 · 撸机器人加速'
      : 'Drag or A/D to pan · Click plots to farm · Click bots/cat to pet';

  const railMap: Record<string, Record<Lang, string>> = {
    crops: { zh: '作物', en: 'Crops' },
    build: { zh: '建造', en: 'Build' },
    bots: { zh: '帮手', en: 'Bots' },
    upgrades: { zh: '升级', en: 'Upgr' },
  };
  document.querySelectorAll<HTMLElement>('[data-i18n]').forEach((el) => {
    const key = el.dataset.i18n!;
    if (railMap[key]) el.textContent = railMap[key][lang];
  });

  const mOffice = document.getElementById('btn-mode-office');
  const mZen = document.getElementById('btn-mode-zen');
  const mExp = document.getElementById('btn-mode-expanded');
  if (mOffice) mOffice.textContent = lang === 'zh' ? '💼 办公桌面预览' : '💼 Mock Office';
  if (mZen) mZen.textContent = lang === 'zh' ? '🌿 纯享壁纸' : '🌿 Cozy Desk';
  if (mExp) mExp.textContent = lang === 'zh' ? '🔍 放大农场' : '🔍 Big Farm';

  if (lastSnap) {
    renderHud(lastSnap);
    if (activePanel) renderDrawer(lastSnap);
  }
}

btnLang.addEventListener('click', () => {
  lang = lang === 'zh' ? 'en' : 'zh';
  applyLangUI();
  audio.playClick();
});

// Boss key toggle
function toggleBossMode() {
  bossHidden = !bossHidden;
  app.classList.toggle('boss-hidden', bossHidden);
  if (!bossHidden) {
    setTimeout(() => engine.resize(), 60);
  }
}

btnBoss.addEventListener('click', toggleBossMode);
btnRestoreFarm.addEventListener('click', toggleBossMode);

window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (lastSnap?.tool.kind === 'build') {
      engine.setBuildTool(null);
      return;
    }
    if (activePanel) {
      setPanel(null);
      return;
    }
    toggleBossMode();
  }
});
