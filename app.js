/**
 * 网易云搜歌 - 核心前端业务逻辑 (方案二：精准单曲检索 + 客户端秒级直达播放)
 */

// 状态管理
let currentSongName = '';
let currentResults = [];
let selectedIndex = 0;
let debounceTimer = null;
let settings = {
  preferClient: true,
  autoOpenOnEnter: false, // 默认进入展示结果，由用户回车或按数字播放（亦可在设置中开启自动播放首首）
  autoClosePlugin: true,
  fastMode: false
};

// DOM 元素引用
const searchInput = document.getElementById('searchInput');
const clearBtn = document.getElementById('clearBtn');
const detectedCard = document.getElementById('detectedCard');
const detectedSongName = document.getElementById('detectedSongName');
const openClientBtn = document.getElementById('openClientBtn');
const openWebBtn = document.getElementById('openWebBtn');
const copyCleanBtn = document.getElementById('copyCleanBtn');
const resultsList = document.getElementById('resultsList');
const resultsCount = document.getElementById('resultsCount');
const emptyState = document.getElementById('emptyState');
const historyTags = document.getElementById('historyTags');
const clearHistoryBtn = document.getElementById('clearHistoryBtn');
const settingsToggleBtn = document.getElementById('settingsToggleBtn');
const settingsDrawer = document.getElementById('settingsDrawer');
const closeSettingsBtn = document.getElementById('closeSettingsBtn');
const footerStatus = document.getElementById('footerStatus');

// 设置项 DOM
const settingPreferType = document.getElementById('settingPreferType');
const settingAutoOpen = document.getElementById('settingAutoOpen');
const settingAutoClose = document.getElementById('settingAutoClose');
const settingFastMode = document.getElementById('settingFastMode');

// 初始化设置
function loadSettings() {
  if (window.neteaseServices) {
    settings = window.neteaseServices.getSettings();
  }
  settingPreferType.value = settings.preferClient ? 'client' : 'web';
  settingAutoOpen.checked = !!settings.autoOpenOnEnter;
  settingAutoClose.checked = !!settings.autoClosePlugin;
  settingFastMode.checked = !!settings.fastMode;
}

function saveCurrentSettings() {
  settings.preferClient = settingPreferType.value === 'client';
  settings.autoOpenOnEnter = settingAutoOpen.checked;
  settings.autoClosePlugin = settingAutoClose.checked;
  settings.fastMode = settingFastMode.checked;
  
  if (window.neteaseServices) {
    window.neteaseServices.saveSettings(settings);
    updateStatusTip('设置已保存');
  }
}

// 状态栏提示更新
function updateStatusTip(text, isError = false) {
  if (!footerStatus) return;
  footerStatus.textContent = text;
  footerStatus.style.color = isError ? 'var(--netease-red)' : 'var(--text-secondary)';
}

// 渲染搜索历史
function renderHistory() {
  if (!window.neteaseServices) return;
  const list = window.neteaseServices.getHistory();
  historyTags.innerHTML = '';
  
  if (!list || list.length === 0) {
    historyTags.innerHTML = '<span style="font-size:11px;color:var(--text-muted);padding:8px 0;">暂无搜索历史</span>';
    return;
  }

  list.forEach(keyword => {
    const item = document.createElement('div');
    item.className = 'history-item';
    item.innerHTML = `
      <span class="history-title" title="${escapeHtml(keyword)}">${escapeHtml(keyword)}</span>
      <button class="history-del-btn" title="删除">✕</button>
    `;

    // 点击重新搜索
    item.querySelector('.history-title').addEventListener('click', () => {
      performSearch(keyword, false);
    });

    // 点击删除
    item.querySelector('.history-del-btn').addEventListener('click', (e) => {
      e.stopPropagation();
      window.neteaseServices.deleteHistory(keyword);
      renderHistory();
    });

    historyTags.appendChild(item);
  });
}

// HTML 转义
function escapeHtml(str) {
  if (!str) return '';
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// 更新列表选中项高亮
function updateActiveItem() {
  const items = resultsList.querySelectorAll('.song-item');
  items.forEach((it, idx) => {
    if (idx === selectedIndex) {
      it.classList.add('active');
      it.scrollIntoView({ block: 'nearest' });
    } else {
      it.classList.remove('active');
    }
  });
}

// 在网易云客户端中打开特定歌曲播放
async function playSongInClient(song) {
  if (!song || !window.neteaseServices) return;
  
  updateStatusTip(`正在网易云客户端中打开: ${song.name} - ${song.artists}...`);
  window.neteaseServices.saveHistory(song.name);
  renderHistory();

  await window.neteaseServices.openSongDirect(song.id, settings.preferClient);

  if (settings.autoClosePlugin) {
    setTimeout(() => {
      window.neteaseServices.outPlugin();
    }, 400);
  }
}

// 渲染在线歌曲结果
function renderResults(songs) {
  resultsList.innerHTML = '';
  currentResults = songs || [];
  selectedIndex = 0;

  if (!songs || songs.length === 0) {
    emptyState.style.display = 'flex';
    resultsCount.textContent = '共 0 首';
    return;
  }

  emptyState.style.display = 'none';
  resultsCount.textContent = `匹配到 ${songs.length} 首单曲 (按 1~${songs.length} 或 Enter 秒播)`;

  songs.forEach((song, idx) => {
    const item = document.createElement('div');
    item.className = `song-item ${idx === 0 ? 'active' : ''}`;
    item.innerHTML = `
      <div class="song-meta">
        <span class="song-index">[${idx + 1}]</span>
        <div class="song-text">
          <div class="song-name-row">
            <span class="song-name" title="${escapeHtml(song.name)}">${escapeHtml(song.name)}</span>
          </div>
          <span class="song-desc" title="${escapeHtml(song.artists)} - ${escapeHtml(song.album)}">
            ${escapeHtml(song.artists)} · ${escapeHtml(song.album)}
          </span>
        </div>
      </div>
      <div class="song-right">
        <span class="song-duration">${song.duration}</span>
        <button class="song-action-btn" title="在客户端播放此单曲">▶ 播放</button>
      </div>
    `;

    // 鼠标悬停更新选中
    item.addEventListener('mouseenter', () => {
      selectedIndex = idx;
      updateActiveItem();
    });

    // 点击单曲整行或播放按钮
    item.addEventListener('click', () => {
      playSongInClient(song);
    });

    resultsList.appendChild(item);
  });
}

// 执行核心搜歌流程
async function performSearch(rawKeyword, autoTriggerTop = false) {
  if (!rawKeyword || !window.neteaseServices) return;
  const clean = window.neteaseServices.cleanSongTitle(rawKeyword);
  if (!clean) return;

  currentSongName = clean;
  searchInput.value = clean;
  clearBtn.style.display = 'block';
  detectedSongName.textContent = clean;
  detectedCard.style.display = 'flex';

  // 异步拉取详细匹配单曲
  resultsCount.textContent = '检索中...';
  emptyState.style.display = 'none';

  try {
    const songs = await window.neteaseServices.searchSongs(clean, 8);
    renderResults(songs);

    if (songs.length > 0) {
      detectedSongName.textContent = `${songs[0].name} (${songs[0].artists})`;
      updateStatusTip(`已匹配「${clean}」最佳曲目，按 Enter 立即在客户端播放`);

      // 若设置了自动打开首条歌曲
      if (autoTriggerTop) {
        playSongInClient(songs[0]);
      }
    } else {
      updateStatusTip(`未找到精确曲目，可点击网页版全网搜索`, true);
    }
  } catch (err) {
    resultsCount.textContent = '检索失败';
    emptyState.style.display = 'flex';
    updateStatusTip('检索网络异常，请重试', true);
  }
}

// 唤醒动作绑定
openClientBtn.addEventListener('click', () => {
  if (currentResults.length > 0) {
    const target = currentResults[selectedIndex] || currentResults[0];
    playSongInClient(target);
  } else if (currentSongName) {
    window.neteaseServices.openNetEaseClient(currentSongName);
  }
});

openWebBtn.addEventListener('click', () => {
  if (!currentSongName && searchInput.value) {
    currentSongName = searchInput.value.trim();
  }
  if (currentSongName && window.neteaseServices) {
    window.neteaseServices.openNetEaseWeb(currentSongName);
    updateStatusTip(`已在浏览器中打开网易云搜索: ${currentSongName}`);
  }
});

copyCleanBtn.addEventListener('click', () => {
  if (currentSongName && window.neteaseServices) {
    window.neteaseServices.copyText(currentSongName);
    window.neteaseServices.showNotification(`已复制歌名: ${currentSongName}`);
    updateStatusTip(`歌名「${currentSongName}」已复制到剪切板`);
  }
});

// 输入框输入联动
searchInput.addEventListener('input', (e) => {
  const val = e.target.value;
  clearBtn.style.display = val ? 'block' : 'none';

  clearTimeout(debounceTimer);
  debounceTimer = setTimeout(() => {
    if (val.trim()) {
      performSearch(val, false);
    } else {
      currentSongName = '';
      detectedSongName.textContent = '请输入歌曲名称';
      renderResults([]);
    }
  }, 300);
});

clearBtn.addEventListener('click', () => {
  searchInput.value = '';
  clearBtn.style.display = 'none';
  searchInput.focus();
  currentSongName = '';
  detectedSongName.textContent = '请输入歌曲名称';
  renderResults([]);
});

// 清空历史
clearHistoryBtn.addEventListener('click', () => {
  if (window.neteaseServices) {
    window.neteaseServices.clearHistory();
    renderHistory();
    updateStatusTip('历史记录已清空');
  }
});

// 设置弹窗
settingsToggleBtn.addEventListener('click', () => {
  settingsDrawer.style.display = 'flex';
});

closeSettingsBtn.addEventListener('click', () => {
  settingsDrawer.style.display = 'none';
});

settingPreferType.addEventListener('change', saveCurrentSettings);
settingAutoOpen.addEventListener('change', saveCurrentSettings);
settingAutoClose.addEventListener('change', saveCurrentSettings);
settingFastMode.addEventListener('change', saveCurrentSettings);

// 全局键盘快捷键
window.addEventListener('keydown', (e) => {
  // ESC 退出
  if (e.key === 'Escape') {
    if (settingsDrawer.style.display === 'flex') {
      settingsDrawer.style.display = 'none';
    } else if (window.neteaseServices) {
      window.neteaseServices.outPlugin();
    }
    return;
  }

  // 数字键 1~8 快速点播对应单曲
  if (document.activeElement !== searchInput && /^[1-8]$/.test(e.key)) {
    const num = parseInt(e.key, 10) - 1;
    if (currentResults[num]) {
      e.preventDefault();
      selectedIndex = num;
      updateActiveItem();
      playSongInClient(currentResults[num]);
      return;
    }
  }

  // 方向键上/下选曲
  if (e.key === 'ArrowDown') {
    e.preventDefault();
    if (currentResults.length > 0) {
      selectedIndex = (selectedIndex + 1) % currentResults.length;
      updateActiveItem();
    }
    return;
  }
  if (e.key === 'ArrowUp') {
    e.preventDefault();
    if (currentResults.length > 0) {
      selectedIndex = (selectedIndex - 1 + currentResults.length) % currentResults.length;
      updateActiveItem();
    }
    return;
  }

  // 回车 Enter 播放选中歌曲
  if (e.key === 'Enter') {
    if (currentResults.length > 0) {
      e.preventDefault();
      const target = currentResults[selectedIndex] || currentResults[0];
      playSongInClient(target);
    } else if (searchInput.value.trim()) {
      performSearch(searchInput.value.trim(), false);
    }
  }
});

// uTools 生命周期入口
if (window.utools) {
  window.utools.onPluginEnter(async ({ code, type, payload }) => {
    loadSettings();
    renderHistory();

    let initialQuery = '';

    // 1. 如果通过剪贴板匹配模式 (type === 'over' 或 'text') 进入
    if ((type === 'over' || type === 'text') && typeof payload === 'string') {
      initialQuery = payload;
    } else if (typeof payload === 'string' && payload.trim() && payload !== 'netease_search') {
      initialQuery = payload;
    } else {
      // 2. 如果是通过功能关键字进入，尝试读取当前剪贴板
      const clip = window.utools.getCopyText();
      if (clip && typeof clip === 'string' && clip.trim().length <= 60 && !clip.includes('\n')) {
        initialQuery = clip;
      }
    }

    const cleanTitle = window.neteaseServices.cleanSongTitle(initialQuery);

    // 极速模式：直接拉起首条歌曲播放
    if (settings.fastMode && cleanTitle) {
      const songs = await window.neteaseServices.searchSongs(cleanTitle, 1);
      if (songs.length > 0) {
        await window.neteaseServices.openSongDirect(songs[0].id, true);
        window.neteaseServices.showNotification(`已在网易云中播放: ${songs[0].name}`);
        window.neteaseServices.saveHistory(songs[0].name);
        window.neteaseServices.outPlugin();
        return;
      }
    }

    // 正常面板模式
    if (cleanTitle) {
      performSearch(cleanTitle, settings.autoOpenOnEnter);
    } else {
      searchInput.focus();
      updateStatusTip('就绪，请输入或粘贴歌名');
    }
  });
} else {
  // 独立浏览器调试支持
  document.addEventListener('DOMContentLoaded', () => {
    loadSettings();
    renderHistory();
    performSearch('晴天', false);
  });
}
