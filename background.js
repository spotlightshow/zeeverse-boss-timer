const DEFAULT_BOSSES = [
  { id: 'boss_1', name: '火锅', status: 'idle', lastKillTime: null, todayLogs: [] },
  { id: 'boss_2', name: '仙人掌', status: 'idle', lastKillTime: null, todayLogs: [] },
  { id: 'boss_3', name: '蜜蜂', status: 'idle', lastKillTime: null, todayLogs: [] },
  { id: 'boss_4', name: '鲨鱼', status: 'idle', lastKillTime: null, todayLogs: [] },
  { id: 'boss_5', name: '恐龙', status: 'idle', lastKillTime: null, todayLogs: [] },
  { id: 'boss_6', name: '狐狸', status: 'idle', lastKillTime: null, todayLogs: [] },
  { id: 'boss_7', name: '大象', status: 'idle', lastKillTime: null, todayLogs: [] }
];

function getTodayDateString() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function formatMinOnly(ts) {
  return String(new Date(ts).getMinutes()).padStart(2, '0') + '分';
}

// 点击插件图标直接滑出侧边栏
chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});

chrome.runtime.onInstalled.addListener(async () => {
  const data = await chrome.storage.local.get(['bosses', 'dailyStats']);
  if (!data.bosses || data.bosses.length === 0) {
    await chrome.storage.local.set({
      bosses: DEFAULT_BOSSES,
      dailyStats: { date: getTodayDateString(), totalKills: 0 }
    });
  }
});

chrome.alarms.onAlarm.addListener(async (alarm) => {
  const [type, bossId] = alarm.name.split('_');
  if (!type || !bossId) return;
  const data = await chrome.storage.local.get(['bosses']);
  const boss = (data.bosses || []).find(b => b.id === bossId);
  if (!boss || boss.status !== 'tracking' || !boss.lastKillTime) return;

  const exactMin = formatMinOnly(boss.lastKillTime + 60 * 60 * 1000);
  if (type === 'warn') {
    chrome.notifications.create(`n_${Date.now()}`, {
      type: 'basic',
      iconUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
      title: `⚠️ 【${boss.name}】即将进入刷新窗口！`,
      message: `距离标准刷新(${exactMin})还有10分钟，准备蹲点！`,
      priority: 2
    });
  } else if (type === 'exact') {
    chrome.notifications.create(`n_${Date.now()}`, {
      type: 'basic',
      iconUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
      title: `🔥 【${boss.name}】标准时间(${exactMin})已到！`,
      message: `若未刷新，请留意 +1 / +5 / +10 / +15 分钟节点。`,
      priority: 2
    });
  }
});