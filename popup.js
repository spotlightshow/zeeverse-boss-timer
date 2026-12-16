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

let state = {
  bosses: [],
  dailyStats: { date: '', totalKills: 0 }
};

let timerInterval = null;
let pendingConfirmAction = null;

function getTodayDateString() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getShortDateBadge() {
  const now = new Date();
  const y = String(now.getFullYear()).slice(-2);
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}/${m}/${d}`;
}

function formatHM(ts) {
  const d = new Date(ts);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function formatHHMM(ts) {
  const d = new Date(ts);
  return `${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}`;
}

function formatDurationMS(ms) {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function showToast(msg) {
  const toastEl = document.getElementById('toast');
  toastEl.textContent = msg;
  toastEl.classList.remove('hidden');
  clearTimeout(toastEl._timer);
  toastEl._timer = setTimeout(() => {
    toastEl.classList.add('hidden');
  }, 2200);
}

function openConfirmModal(title, message, onConfirm) {
  document.getElementById('modalTitle').textContent = title;
  document.getElementById('modalMessage').textContent = message;
  pendingConfirmAction = onConfirm;
  document.getElementById('confirmModal').classList.remove('hidden');
}

function closeConfirmModal() {
  document.getElementById('confirmModal').classList.add('hidden');
  pendingConfirmAction = null;
}

async function loadState() {
  const today = getTodayDateString();
  const data = await chrome.storage.local.get(['bosses', 'dailyStats']);

  if (!data.bosses || data.bosses.length === 0) {
    state.bosses = JSON.parse(JSON.stringify(DEFAULT_BOSSES));
  } else {
    state.bosses = data.bosses;
  }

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
    dailyStats: state.dailyStats
  });
}

function scheduleBossAlarms(bossId, killTimestamp) {
  chrome.alarms.clear(`warn_${bossId}`);
  chrome.alarms.clear(`exact_${bossId}`);

  const warnTime = killTimestamp + 50 * 60 * 1000;
  const exactTime = killTimestamp + 60 * 60 * 1000;

  if (warnTime > Date.now()) {
    chrome.alarms.create(`warn_${bossId}`, { when: warnTime });
  }
  if (exactTime > Date.now()) {
    chrome.alarms.create(`exact_${bossId}`, { when: exactTime });
  }
}

function clearBossAlarms(bossId) {
  chrome.alarms.clear(`warn_${bossId}`);
  chrome.alarms.clear(`exact_${bossId}`);
}

async function handleConfirmKill(bossId) {
  const boss = state.bosses.find(b => b.id === bossId);
  if (!boss) return;

  const now = Date.now();
  boss.status = 'tracking';
  boss.lastKillTime = now;
  boss.todayLogs.push(formatHHMM(now));

  state.dailyStats.date = getTodayDateString();
  state.dailyStats.totalKills += 1;

  scheduleBossAlarms(boss.id, now);
  await saveState();
  renderAll();
  showToast(`✅ 已记录【${boss.name}】击杀 (${formatHM(now)})`);
}

async function handleUndoLastKill(bossId) {
  const boss = state.bosses.find(b => b.id === bossId);
  if (!boss || boss.todayLogs.length === 0) return;

  boss.todayLogs.pop();
  boss.status = 'idle';
  boss.lastKillTime = null;
  state.dailyStats.totalKills = Math.max(0, state.dailyStats.totalKills - 1);

  clearBossAlarms(boss.id);
  await saveState();
  renderAll();
  showToast(`↩️ 已撤销【${boss.name}】本次记录`);
}

async function handleAddBoss() {
  const input = document.getElementById('newBossInput');
  const name = input.value.trim();
  if (!name) {
    showToast('⚠️ 请输入怪物名称');
    return;
  }
  if (state.bosses.some(b => b.name === name)) {
    showToast('⚠️ 该怪物名称已存在');
    return;
  }

  state.bosses.push({
    id: `boss_${Date.now()}`,
    name,
    status: 'idle',
    lastKillTime: null,
    todayLogs: []
  });
  input.value = '';
  await saveState();
  renderAll();
  showToast(`➕ 已添加怪物【${name}】`);
}

function handleDeleteBoss(bossId) {
  const boss = state.bosses.find(b => b.id === bossId);
  if (!boss) return;

  openConfirmModal(
    '删除怪物',
    `确定要从列表中删除【${boss.name}】吗？`,
    async () => {
      clearBossAlarms(bossId);
      state.bosses = state.bosses.filter(b => b.id !== bossId);
      await saveState();
      renderAll();
      showToast(`🗑️ 已删除【${boss.name}】`);
    }
  );
}

function handleResetAll() {
  openConfirmModal(
    '重置所有计时',
    '将保留您当前设定的所有怪物名称，但会清空所有正在进行的倒计时与预估时间（恢复为初始待击杀状态）。确定继续吗？',
    async () => {
      state.bosses.forEach(boss => {
        clearBossAlarms(boss.id);
        boss.status = 'idle';
        boss.lastKillTime = null;
        boss.todayLogs = [];
      });
      state.dailyStats.totalKills = 0;
      await saveState();
      renderAll();
      showToast('🔄 已重置所有怪物计时');
    }
  );
}

async function handleCopyReport() {
  const lines = [getShortDateBadge()];
  state.bosses.forEach(boss => {
    lines.push(`${boss.name}\t${boss.todayLogs.join(' ')}`);
  });
  try {
    await navigator.clipboard.writeText(lines.join('\n'));
    showToast('📋 已复制记事本战报到剪贴板！');
  } catch (err) {
    showToast('❌ 复制失败，请手动查看');
  }
}

function renderBossCard(boss) {
  const now = Date.now();
  let statusClass = '';
  let timerHtml = '';

  if (boss.status === 'tracking' && boss.lastKillTime) {
    const t0 = boss.lastKillTime;
    const tEarly = t0 + 50 * 60 * 1000;
    const tExact = t0 + 60 * 60 * 1000;
    const tLateMax = t0 + 75 * 60 * 1000;

    const windowStr = `${formatHM(tEarly)} ~ ${formatHM(tLateMax)}`;
    const exactStr = formatHM(tExact);

    if (now < tEarly) {
      statusClass = 'status-safe';
      timerHtml = `
        <div class="timer-box">
          <div class="window-row">
            <div class="window-range">预计窗口: <span>${windowStr}</span> (标准 ${exactStr})</div>
            <div class="countdown-text">进窗倒计时 ${formatDurationMS(tEarly - now)}</div>
          </div>
        </div>
      `;
    } else if (now >= tEarly && now < tExact) {
      statusClass = 'status-warn';
      timerHtml = `
        <div class="timer-box">
          <div class="window-row">
            <div class="window-range">⚠️ 刷新窗口: <span>${windowStr}</span></div>
            <div class="countdown-text">距整点 ${formatDurationMS(tExact - now)}</div>
          </div>
        </div>
      `;
    } else {
      statusClass = 'status-late';
      let foundNext = false;
      const nodesHtml = DELAY_OFFSETS.map(offsetMin => {
        const nodeTs = tExact + offsetMin * 60 * 1000;
        let chipClass = 'node-chip';
        if (now > nodeTs + 30 * 1000) {
          chipClass += ' passed';
        } else if (!foundNext) {
          chipClass += ' next-up';
          foundNext = true;
        }
        return `<span class="${chipClass}">+${offsetMin}分(${formatHM(nodeTs)})</span>`;
      }).join('');

      timerHtml = `
        <div class="timer-box">
          <div class="window-row">
            <div class="window-range">🔥 窗口: <span>${windowStr}</span> (标准 ${exactStr})</div>
            <div class="countdown-text">已过整点 +${formatDurationMS(now - tExact)}</div>
          </div>
          <div class="delay-nodes">
            <span class="delay-label">推迟节点:</span>
            ${nodesHtml}
          </div>
        </div>
      `;
    }
  } else {
    timerHtml = `
      <div class="timer-box">
        <div class="idle-hint">尚未记录本次击杀，点击右侧【确认击杀】开始1小时窗口推算</div>
      </div>
    `;
  }

  const logsHtml = boss.todayLogs.length > 0
    ? boss.todayLogs.map(t => `<span class="log-item">${t}</span>`).join('')
    : `<span class="idle-hint">暂无记录</span>`;

  const undoBtnHtml = boss.status === 'tracking'
    ? `<button class="btn btn-icon" data-action="undo" data-id="${boss.id}" title="撤销本次击杀">↩️</button>`
    : '';

  return `
    <div class="boss-card ${statusClass}">
      <div class="card-top">
        <div class="boss-info">
          <span class="boss-name">${boss.name}</span>
          <span class="kill-count-tag">今日: ${boss.todayLogs.length}</span>
        </div>
        <div class="card-actions">
          ${undoBtnHtml}
          <button class="btn btn-kill" data-action="kill" data-id="${boss.id}">⚔️ 确认击杀</button>
          <button class="btn btn-icon delete" data-action="delete" data-id="${boss.id}" title="删除怪物">✕</button>
        </div>
      </div>
      ${timerHtml}
      <div class="logs-row">
        <span class="logs-label">今日时间:</span>
        <div class="logs-list">${logsHtml}</div>
      </div>
    </div>
  `;
}

function renderAll() {
  document.getElementById('currentDateBadge').textContent = getShortDateBadge();
  document.getElementById('totalKillsCount').textContent = state.dailyStats.totalKills;
  document.getElementById('bossListContainer').innerHTML = state.bosses.map(renderBossCard).join('');
}

document.addEventListener('DOMContentLoaded', async () => {
  await loadState();
  renderAll();
  timerInterval = setInterval(renderAll, 1000);

  document.getElementById('bossListContainer').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-action]');
    if (!btn) return;
    const { action, id } = btn.dataset;
    if (action === 'kill') handleConfirmKill(id);
    if (action === 'undo') handleUndoLastKill(id);
    if (action === 'delete') handleDeleteBoss(id);
  });

  document.getElementById('addBossBtn').addEventListener('click', handleAddBoss);
  document.getElementById('newBossInput').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') handleAddBoss();
  });
  document.getElementById('resetAllBtn').addEventListener('click', handleResetAll);
  document.getElementById('copyReportBtn').addEventListener('click', handleCopyReport);
  document.getElementById('modalCancelBtn').addEventListener('click', closeConfirmModal);
  document.getElementById('modalConfirmBtn').addEventListener('click', async () => {
    if (pendingConfirmAction) await pendingConfirmAction();
    closeConfirmModal();
  });
});