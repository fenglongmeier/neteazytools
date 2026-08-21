/**
 * uTools 网易云音乐搜索插件 - Preload 预加载脚本
 * 运行在具有完整 Node.js 能力的独立上下文中
 * 纯原生驱动，杜绝任何控制台弹窗与小窗口闪烁
 */

const https = require('https');

/**
 * 官方 Orpheus 深度协议生成器 (Base64 JSON 格式)
 * 例如: {"type":"song","id":"3412097066","cmd":"play"} -> orpheus://eyJ0eXBlIjoic29uZyIsImlkIjoiMzQxMjA5NzA2NiIsImNtZCI6InBsYXkifQ==
 */
function generateOrpheusSongUrl(songId) {
  const payload = {
    type: 'song',
    id: String(songId),
    cmd: 'play'
  };
  const jsonStr = JSON.stringify(payload);
  const base64 = Buffer.from(jsonStr, 'utf-8').toString('base64');
  return `orpheus://${base64}`;
}

// 格式化毫秒为 mm:ss
function formatDuration(ms) {
  if (!ms) return '--:--';
  const totalSec = Math.floor(ms / 1000);
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  return `${min.toString().padStart(2, '0')}:${sec.toString().padStart(2, '0')}`;
}

// 智能清洗歌曲名
function cleanSongTitle(rawText) {
  if (!rawText || typeof rawText !== 'string') return '';
  let text = rawText.trim();
  text = text.replace(/\.(mp3|flac|wav|m4a|aac|ogg|ape|wma)$/i, '');
  text = text.replace(/^(?:歌曲|歌名|Track|Song|听歌|播放|搜索)[：:\s\-]+/i, '');
  text = text.replace(/^[《"“'‘【\[\(（\s]+|[》"”'’】\]\)）\s]+$/g, '');
  text = text.replace(/[\r\n\t]+/g, ' ').trim();
  return text;
}

// 调用网易云音乐在线搜索 API
function searchNetEaseSongs(keyword, limit = 8) {
  return new Promise((resolve) => {
    const cleanKey = cleanSongTitle(keyword);
    if (!cleanKey) return resolve([]);

    const url = `https://music.163.com/api/search/get/web?csrf_token=&s=${encodeURIComponent(cleanKey)}&type=1&offset=0&total=true&limit=${limit}`;
    const req = https.get(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Referer': 'https://music.163.com/',
        'Cookie': 'os=pc'
      }
    }, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try {
          const json = JSON.parse(data);
          if (json.code === 200 && json.result && Array.isArray(json.result.songs)) {
            resolve(json.result.songs.map(s => ({
              id: s.id,
              name: s.name,
              artists: Array.isArray(s.artists) ? s.artists.map(a => a.name).join(' / ') : '未知歌手',
              album: s.album ? s.album.name : '未知专辑',
              duration: formatDuration(s.duration),
              picUrl: (s.album && s.album.picUrl) ? s.album.picUrl : '',
              webUrl: `https://music.163.com/#/song?id=${s.id}`,
              orpheusUrl: generateOrpheusSongUrl(s.id)
            })));
          } else resolve([]);
        } catch (e) { resolve([]); }
      });
    });
    req.on('error', () => resolve([]));
    req.setTimeout(5000, () => { req.destroy(); resolve([]); });
  });
}

// 默认设置
const DEFAULT_SETTINGS = {
  preferClient: true,
  autoOpenOnEnter: false,
  autoClosePlugin: true,
  fastMode: false
};

// 暴露给前端渲染进程的 API 对象
window.neteaseServices = {
  cleanSongTitle,
  generateOrpheusSongUrl,

  /**
   * 核心方法：使用网易云官方 Orpheus Base64 深度协议秒级直达客户端播放单曲
   * 纯原生 ShellExecute 调用，零控制台黑框、零多余小窗口
   */
  openSongDirect: async (songId, preferClient = true) => {
    if (!songId) return;

    if (preferClient) {
      const orpheusUrl = generateOrpheusSongUrl(songId);

      // 1. 隐藏 uTools 窗口
      if (window.utools) {
        window.utools.hideMainWindow();
      }

      // 2. 原生拉起网易云播放
      if (window.utools) {
        try {
          window.utools.shellOpenExternal(orpheusUrl);
        } catch (e) {
          console.error('shellOpenExternal error:', e);
        }
      }
    } else {
      const webUrl = `https://music.163.com/#/song?id=${songId}`;
      if (window.utools) window.utools.shellOpenExternal(webUrl);
    }
  },

  // 打开客户端播放首选歌曲
  openNetEaseClient: async (songName) => {
    const clean = cleanSongTitle(songName);
    if (!clean) return;

    const songs = await searchNetEaseSongs(clean, 1);
    if (songs.length > 0) {
      await window.neteaseServices.openSongDirect(songs[0].id, true);
    } else {
      if (window.utools) {
        window.utools.copyText(clean);
        window.utools.shellOpenExternal('orpheus://');
      }
    }
  },

  // 打开网易云网页版搜索
  openNetEaseWeb: (songName) => {
    const clean = cleanSongTitle(songName);
    if (!clean) return;
    const webUrl = `https://music.163.com/#/search/m/?s=${encodeURIComponent(clean)}&type=1`;
    if (window.utools) window.utools.shellOpenExternal(webUrl);
    else window.open(webUrl, '_blank');
  },

  // 搜索单曲列表
  searchSongs: searchNetEaseSongs,

  // 历史记录存储 (utools.dbStorage)
  getHistory: () => {
    if (!window.utools) return [];
    try {
      const list = window.utools.dbStorage.getItem('netease_search_history');
      return Array.isArray(list) ? list : [];
    } catch (e) { return []; }
  },

  saveHistory: (keyword) => {
    if (!window.utools) return [];
    const clean = cleanSongTitle(keyword);
    if (!clean) return [];
    try {
      let list = window.utools.dbStorage.getItem('netease_search_history') || [];
      if (!Array.isArray(list)) list = [];
      list = list.filter(item => item !== clean);
      list.unshift(clean);
      if (list.length > 30) list = list.slice(0, 30);
      window.utools.dbStorage.setItem('netease_search_history', list);
      return list;
    } catch (e) { return []; }
  },

  deleteHistory: (keyword) => {
    if (!window.utools) return [];
    try {
      let list = window.utools.dbStorage.getItem('netease_search_history') || [];
      if (!Array.isArray(list)) list = [];
      list = list.filter(item => item !== keyword);
      window.utools.dbStorage.setItem('netease_search_history', list);
      return list;
    } catch (e) { return []; }
  },

  clearHistory: () => {
    if (!window.utools) return;
    try { window.utools.dbStorage.removeItem('netease_search_history'); } catch (e) {}
  },

  // 设置存储
  getSettings: () => {
    if (!window.utools) return { ...DEFAULT_SETTINGS };
    try {
      const saved = window.utools.dbStorage.getItem('netease_settings');
      return Object.assign({}, DEFAULT_SETTINGS, saved || {});
    } catch (e) { return { ...DEFAULT_SETTINGS }; }
  },

  saveSettings: (settings) => {
    if (!window.utools) return;
    try {
      const current = window.neteaseServices.getSettings();
      const updated = Object.assign({}, current, settings);
      window.utools.dbStorage.setItem('netease_settings', updated);
      return updated;
    } catch (e) { return settings; }
  },

  copyText: (text) => { if (window.utools) window.utools.copyText(text); },
  showNotification: (msg) => { if (window.utools) window.utools.showNotification(msg); },
  outPlugin: () => { if (window.utools) window.utools.outPlugin(); },
  hideMainWindow: () => { if (window.utools) window.utools.hideMainWindow(); }
};
