const DEFAULT_BOSSES = [
  { id: 'boss_1', name: '火锅', status: 'idle', lastKillTime: null, todayLogs: [] },
  { id: 'boss_2', name: '仙人掌', status: 'idle', lastKillTime: null, todayLogs: [] },
  { id: 'boss_3', name: '蜜蜂', status: 'idle', lastKillTime: null, todayLogs: [] },
  { id: 'boss_4', name: '鲨鱼', status: 'idle', lastKillTime: null, todayLogs: [] },
  { id: 'boss_5', name: '恐龙', status: 'idle', lastKillTime: null, todayLogs: [] },
  { id: 'boss_6', name: '狐狸', status: 'idle', lastKillTime: null, todayLogs: [] },
  { id: 'boss_7', name: '大象', status: 'idle', lastKillTime: null, todayLogs: [] }
];
const DELAY_OFFSETS = [1, 5, 10, 15];

let state = { bosses: [], dailyStats: { date: '', totalKills: 0 }, sortByNext: true };
let lastRenderedMinute = -1;
let tickTimer = null;
let confirmCallback = null;

function getTodayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function getShortDate() {
  const d = new Date();
  return `${String(d.getFullYear()).slice(-2)}/${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}`;
}
function pad2(n) { return String(n).padStart(2, '0'); }
function formatMin(ts) { return pad2(new Date(ts).getMinutes()); }
function formatHHMM(ts) {
  const d = new Date(ts);
  return pad2(d.getHours()) + pad2(d.getMinutes());
}

function showToast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.add('hidden'), 1800);
}

function askConfirm(title, desc, cb) {
  document.getElementById('modalTitle').textContent = title;
  document.getElementById('modalDesc').textContent = desc;
  confirmCallback = cb;
  document.getElementById('modal').classList.remove('hidden');
}

async function loadState() {
  const today = getTodayStr();
  const data = await chrome.storage.local.get(['bosses', 'dailyStats', 'sortByNext']);
  state.bosses = (data.bosses && data.bosses.length) ? data.bosses : DEFAULT_BOSSES.map(b => ({ ...b, todayLogs: [] }));
  state.sortByNext = data.sortByNext !== undefined ? data.sortByNext : true;

  if (!data.dailyStats || data.dailyStats.date !== today) {
    state.dailyStats = { date: today, totalKills: 0 };
    state.bosses.forEach(b => { b.todayLogs = []; });
    await saveState();
  } else {
    state.dailyStats = data.dailyStats;
  }
}

async function saveState() {
  await chrome.storage.local.set({
    bosses: state.bosses,
    dailyStats: state.dailyStats,
    sortByNext: state.sortByNext
  });
}

function setAlarms(id, t0) {
  chrome.alarms.clear(`warn_${id}`);
  chrome.alarms.clear(`exact_${id}`);
  const now = Date.now();
  if (t0 + 3000000 > now) chrome.alarms.create(`warn_${id}`, { when: t0 + 3000000 });
  if (t0 + 3600000 > now) chrome.alarms.create(`exact_${id}`, { when: t0 + 3600000 });
}

async function onKill(id) {
  const b = state.bosses.find(x => x.id === id);
  if (!b) return;
  const now = Date.now();
  b.status = 'tracking';
  b.lastKillTime = now;
  b.todayLogs.push(formatHHMM(now));
  state.dailyStats.date = getTodayStr();
  state.dailyStats.totalKills += 1;
  setAlarms(id, now);
  await saveState();
  renderDOM();
  showToast(`✅ ${b.name} (${formatMin(now)}分)`);
}

async function onUndo(id) {
  const b = state.bosses.find(x => x.id === id);
  if (!b || !b.todayLogs.length) return;
  b.todayLogs.pop();
  b.status = 'idle';
  b.lastKillTime = null;
  state.dailyStats.totalKills = Math.max(0, state.dailyStats.totalKills - 1);
  chrome.alarms.clear(`warn_${id}`);
  chrome.alarms.clear(`exact_${id}`);
  await saveState();
  renderDOM();
}

function renderDOM() {
  const now = Date.now();
  document.getElementById('dateBadge').textContent = getShortDate();
  document.getElementById('totalKills').textContent = state.dailyStats.totalKills;
  document.getElementById('sortToggleBtn').textContent = state.sortByNext ? '⇅ 按刷新顺序' : '⇅ 固定顺序';

  // 1. 顶部跑图路线规划（按下一小时刷新时间戳先后排列）
  const activeBosses = state.bosses
    .filter(b => b.status === 'tracking' && b.lastKillTime)
    .map(b => ({ ...b, nextExact: b.lastKillTime + 3600000 }))
    .sort((a, b) => a.nextExact - b.nextExact);

  const routeEl = document.getElementById('routeFlow');
  if (activeBosses.length === 0) {
    routeEl.innerHTML = '<span class="route-empty">点击下方【击杀】自动生成跑图顺序</span>';
  } else {
    routeEl.innerHTML = activeBosses.map((b, idx) => {
      const mStr = formatMin(b.nextExact) + '分';
      let cls = 'route-node';
      if (now >= b.nextExact) cls += ' is-late';
      else if (now >= b.lastKillTime + 3000000) cls += ' is-warn';
      return `<span class="${cls}">${b.name}(${mStr})</span>${idx < activeBosses.length - 1 ? '<span class="route-arrow">➔</span>' : ''}`;
    }).join('');
  }

  // 2. 列表渲染
  const displayList = [...state.bosses];
  if (state.sortByNext) {
    displayList.sort((a, b) => {
      const ta = (a.status === 'tracking' && a.lastKillTime) ? a.lastKillTime : Infinity;
      const tb = (b.status === 'tracking' && b.lastKillTime) ? b.lastKillTime : Infinity;
      return ta - tb;
    });
  }

  const listEl = document.getElementById('bossList');
  listEl.innerHTML = displayList.map(b => {
    let stCls = '';
    let rightHtml = '<span class="big-min idle">--</span>';
    let delayHtml = '';

    if (b.status === 'tracking' && b.lastKillTime) {
      const t0 = b.lastKillTime;
      const tEarly = t0 + 3000000;
      const tExact = t0 + 3600000;
      const tLate = t0 + 4500000;
      const exactM = formatMin(tExact);
      const winRange = `${formatMin(tEarly)}~${formatMin(tLate)}分`;

      if (now < tEarly) {
        stCls = 'st-safe';
      } else if (now < tExact) {
        stCls = 'st-warn';
      } else {
        stCls = 'st-late';
        let foundNext = false;
        const chips = DELAY_OFFSETS.map(off => {
          const nt = tExact + off * 60000;
          let c = 'd-chip';
          if (now > nt + 30000) c += ' passed';
          else if (!foundNext) { c += ' next'; foundNext = true; }
          return `<span class="${c}">+${off}(${formatMin(nt)}分)</span>`;
        }).join('');
        delayHtml = `<div class="delay-chips">${chips}</div>`;
      }

      rightHtml = `
        <div>
          <div class="big-min">${exactM}<small style="font-size:12px">分</small></div>
          <div class="sub-win">${winRange}</div>
        </div>
      `;
    }

    const logsHtml = b.todayLogs.length
      ? `<div class="logs-line">${b.todayLogs.map(x => `<span class="log-num">${x}</span>`).join('')}</div>`
      : '';

    return `
      <div class="boss-row ${stCls}">
        <div class="row-main">
          <div class="name-area">
            <span class="b-name">${b.name}</span>
            <span class="b-cnt">(${b.todayLogs.length})</span>
            ${b.status === 'tracking' ? `<button class="btn-icon" data-act="undo" data-id="${b.id}" title="撤销">↩</button>` : ''}
            <button class="btn-icon" data-act="del" data-id="${b.id}" title="删除">✕</button>
          </div>
          <div class="target-area">
            ${rightHtml}
            <button class="btn-kill" data-act="kill" data-id="${b.id}">击杀</button>
          </div>
        </div>
        ${delayHtml}
        ${logsHtml}
      </div>
    `;
  }).join('');
}

// 轻量时钟：仅每秒更新电子钟，跨分钟边界才重绘列表 DOM（极低CPU/内存占用）
function startClock() {
  if (tickTimer) clearInterval(tickTimer);
  const update = () => {
    const d = new Date();
    document.getElementById('liveClock').textContent = `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
    if (d.getMinutes() !== lastRenderedMinute) {
      lastRenderedMinute = d.getMinutes();
      renderDOM();
    }
  };
  update();
  tickTimer = setInterval(update, 1000);
}

// 页面不可见时休眠定时器，省电零占用
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    clearInterval(tickTimer);
    tickTimer = null;
  } else {
    lastRenderedMinute = -1;
    startClock();
  }
});

document.addEventListener('DOMContentLoaded', async () => {
  await loadState();
  renderDOM();
  startClock();

  document.getElementById('bossList').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-act]');
    if (!btn) return;
    const { act, id } = btn.dataset;
    if (act === 'kill') onKill(id);
    if (act === 'undo') onUndo(id);
    if (act === 'del') {
      askConfirm('删除怪物', '确定删除此怪物？', async () => {
        chrome.alarms.clear(`warn_${id}`);
        chrome.alarms.clear(`exact_${id}`);
        state.bosses = state.bosses.filter(x => x.id !== id);
        await saveState();
        renderDOM();
      });
    }
  });

  document.getElementById('sortToggleBtn').addEventListener('click', async () => {
    state.sortByNext = !state.sortByNext;
    await saveState();
    renderDOM();
  });

  document.getElementById('addBtn').addEventListener('click', async () => {
    const inp = document.getElementById('newBossInput');
    const name = inp.value.trim();
    if (!name) return;
    state.bosses.push({ id: `boss_${Date.now()}`, name, status: 'idle', lastKillTime: null, todayLogs: [] });
    inp.value = '';
    await saveState();
    renderDOM();
  });

  document.getElementById('resetBtn').addEventListener('click', () => {
    askConfirm('重置计时', '保留怪物名称，清空所有倒计时和今日记录？', async () => {
      state.bosses.forEach(b => {
        chrome.alarms.clear(`warn_${b.id}`);
        chrome.alarms.clear(`exact_${b.id}`);
        b.status = 'idle';
        b.lastKillTime = null;
        b.todayLogs = [];
      });
      state.dailyStats.totalKills = 0;
      await saveState();
      renderDOM();
      showToast('🔄 已重置');
    });
  });

  document.getElementById('copyBtn').addEventListener('click', () => {
    const lines = [getShortDate(), ...state.bosses.map(b => `${b.name}\t${b.todayLogs.join(' ')}`)];
    const ta = document.createElement('textarea');
    ta.value = lines.join('\n');
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
    showToast('📋 已复制记事本战报');
  });

  document.getElementById('modalCancel').addEventListener('click', () => document.getElementById('modal').classList.add('hidden'));
  document.getElementById('modalOk').addEventListener('click', async () => {
    if (confirmCallback) await confirmCallback();
    document.getElementById('modal').classList.add('hidden');
  });
});