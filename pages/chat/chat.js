// pages/chat/chat.js
const app = getApp();
const db = wx.cloud.database();
const _ = db.command;

Page({
  data: {
    colors: app.globalData?.colors || {},
    chatList: [],
    currentSwipedIndex: null,
    swipingIndex: null,
    swipeOffset: 0,
    removingIndex: null,
    me: null, // { openid, _id, nickname, avatar }
    isLoading: false
  },

  onLoad() {
    this.init();
  },

  onShow() {
    // 列表页实时监听在 init 中建立；返回本页时主动刷新一次，确保未读状态即时同步
    this.loadChatList && this.loadChatList();
  },

  onUnload() {
    this.sessionWatcher && this.sessionWatcher.close();
  },

  onPullDownRefresh() {
    this.loadChatList().finally(() => wx.stopPullDownRefresh());
  },

  async init() {
    try {
      const { result } = await wx.cloud.callFunction({ name: 'getUserInfo' });
      if (!result || !result.success || !result.data || !result.data.openid) {
        throw new Error('获取用户信息失败');
      }
      const me = {
        openid: result.data.openid,
        _id: result.data._id || result.data.openid,
        nickname: result.data.nickname || '我',
        avatar: result.data.avatar || result.data.avatarUrl || '/miniprogram/images/avatar.png'
      };
      this.setData({ me });
      await this.loadChatList();
      this.startWatch();
    } catch (e) {
      console.error('初始化失败:', e);
      wx.showToast({ title: '登录失败', icon: 'none' });
    }
  },

  // 修改 loadChatList 函数中的用户数据处理部分
  async loadChatList() {
    if (this.data.isLoading || !this.data.me) return;
    this.setData({ isLoading: true });
    try {
      const me = this.data.me.openid;
      const sessRes = await db.collection('chat_sessions')
        .where(_.or([{ user1Id: me }, { user2Id: me }]))
        .orderBy('lastMessageTime', 'desc')
        .get();

      const sessions = sessRes.data || [];
      // 读取本地隐藏（兼容云端写入失败的场景）
      let localHidden = {};
      try { localHidden = wx.getStorageSync('hiddenChats') || {}; } catch (_) { localHidden = {}; }

      // 基于云端隐藏时间 hiddenAt.<me> 进行过滤；有新消息则自动取消隐藏
      const filteredSessions = [];
      for (const s of sessions) {
        const sid = s._id;
        const lastMsgTs = s.lastMessageTime ? new Date(s.lastMessageTime).getTime() : (s.createdAt ? new Date(s.createdAt).getTime() : 0);
        const hAtMap = s.hiddenAt || {};
        const rawHiddenAt = hAtMap && (hAtMap[me] || 0);
        const hiddenAt = rawHiddenAt && typeof rawHiddenAt === 'object' ? new Date(rawHiddenAt).getTime() : Number(rawHiddenAt) || 0;
        const localHiddenAt = (localHidden[sid] && localHidden[sid].lastKnownTime) || 0;
        const effectiveHiddenAt = Math.max(hiddenAt, localHiddenAt);
        if (effectiveHiddenAt) {
          if (lastMsgTs > effectiveHiddenAt) {
            // 有新消息，自动取消隐藏
            filteredSessions.push(s);
            db.collection('chat_sessions').doc(sid)
              .update({ data: { [`hiddenAt.${me}`]: _.remove() } })
              .catch(() => {});
            // 同步清理本地隐藏
            if (localHidden[sid]) {
              delete localHidden[sid];
              try { wx.setStorageSync('hiddenChats', localHidden); } catch (_) {}
            }
          } else {
            // 仍隐藏
          }
        } else {
          filteredSessions.push(s);
        }
      }
      // 计算对端用户ID集合
      const otherIds = Array.from(new Set(filteredSessions.map(s => (s.user1Id === me ? s.user2Id : s.user1Id)).filter(Boolean)));

      // 批量查询用户资料
      let usersMap = {};
      if (otherIds.length) {
        // 优先用 _id 命中；若有缺失则用 openid 补充，兼容历史数据
        const usersRes = await db.collection('users').where({ _id: _.in(otherIds) }).get();
        (usersRes.data || []).forEach(u => { 
          // 获取用户真实头像，兼容多种字段名
          usersMap[u._id] = {
            ...u,
            avatar: u.avatar || u.avatarUrl || '/miniprogram/images/avatar.png'
          };
        });
        const hitIds = new Set((usersRes.data || []).map(u => u._id));
        const missing = otherIds.filter(id => !hitIds.has(id));
        if (missing.length) {
          const byOpenid = await db.collection('users').where({ openid: _.in(missing) }).get();
          (byOpenid.data || []).forEach(u => { 
            usersMap[u.openid] = {
              ...u,
              avatar: u.avatar || u.avatarUrl || '/miniprogram/images/avatar.png'
            };
          });
        }
      }

      const chatList = filteredSessions.map(s => {
        const otherId = s.user1Id === me ? s.user2Id : s.user1Id;
        const u = usersMap[otherId] || {};
        const unread = (s.unread && (s.unread[me] || 0)) || 0;
        
        // 获取用户头像，优先使用查询到的头像，否则使用默认头像
        const userAvatar = u.avatar || '/miniprogram/images/avatar.png';
        
        const lastMsgTs = s.lastMessageTime ? new Date(s.lastMessageTime).getTime() : (s.createdAt ? new Date(s.createdAt).getTime() : 0);

        return {
          id: s._id, // 会话文档 _id（用于删除、清零未读）
          chatId: s.chatId || `${[me, otherId].sort().join('_')}`, // 真实消息 chatId，统一为 openid_openid
          userId: otherId,
          username: u.nickname || u.nickName || '用户',
          // 使用用户真实头像
          avatar: userAvatar,
          lastMessage: s.lastMessage || '暂无消息',
          lastTime: this.formatTime(s.lastMessageTime || s.createdAt),
          // 原始时间戳，用于隐藏逻辑比较
          lastMsgTs: lastMsgTs,
          unreadCount: unread
        };
      });

      this.setData({ chatList, isLoading: false });
       // 【新增】计算并更新全局未读数
      this.updateGlobalUnreadCount(chatList);

    } catch (e) {
      console.error('加载聊天列表失败:', e);
      this.setData({ isLoading: false });
      wx.showToast({ title: '加载失败', icon: 'none' });
    }
  },

// chat.js 中的 updateGlobalUnreadCount 函数
updateGlobalUnreadCount(chatList) {
  if (!chatList || !Array.isArray(chatList)) return;
  
  // 计算可见聊天列表的未读消息数
  let visibleUnread = 0;
  chatList.forEach(chat => {
    visibleUnread += chat.unreadCount || 0;
  });
  
  console.log(`【chat页面】可见未读总数: ${visibleUnread}`);
  
  // 更新app全局数据
  const app = getApp();
  app.globalData.unreadMessageCount = visibleUnread;
  
  // 调用app的统一方法设置徽章
  app.updateTotalUnreadCount();
  
  return visibleUnread;
},


  // 格式化时间显示
  formatTime(timestamp) {
    if (!timestamp) return '';

    const toDate = (ts) => {
      if (!ts) return null;
      if (ts instanceof Date) return ts;
      // 云数据库可能返回 ISO 字符串或 Number（毫秒/秒）
      if (typeof ts === 'string') {
        const d = new Date(ts);
        return isNaN(d.getTime()) ? null : d;
      }
      if (typeof ts === 'number') {
        // 将秒级时间戳转换为毫秒
        const ms = ts < 1e12 ? ts * 1000 : ts;
        const d = new Date(ms);
        return isNaN(d.getTime()) ? null : d;
      }
      try {
        const d = new Date(ts);
        return isNaN(d.getTime()) ? null : d;
      } catch (_) {
        return null;
      }
    };

    const date = toDate(timestamp);
    if (!date) return '';

    const now = new Date();
    const diff = now.getTime() - date.getTime();

    // 极近时间用相对描述
    if (diff < 60 * 1000) return '刚刚';
    if (diff < 60 * 60 * 1000) return Math.floor(diff / (60 * 1000)) + '分钟前';

    const pad2 = (n) => n.toString().padStart(2, '0');
    const hhmm = `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;

    // 计算日期边界
    const y = date.getFullYear();
    const m = date.getMonth();
    const d = date.getDate();

    const nowY = now.getFullYear();
    const nowM = now.getMonth();
    const nowD = now.getDate();

    const isSameDay = (y === nowY && m === nowM && d === nowD);
    if (isSameDay) return hhmm; // 今天显示 HH:mm

    // 昨天
    const yesterday = new Date(nowY, nowM, nowD - 1);
    const isYesterday = (y === yesterday.getFullYear() && m === yesterday.getMonth() && d === yesterday.getDate());
    if (isYesterday) return `昨天 ${hhmm}`;

    // 本周（以周一为一周开始）显示 周X HH:mm
    const weekDayNames = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
    const nowDay = now.getDay(); // 0-6
    const daysFromMonday = (nowDay + 6) % 7; // 将周一映射为0
    const monday = new Date(nowY, nowM, nowD - daysFromMonday);
    const isThisWeek = date >= new Date(monday.getFullYear(), monday.getMonth(), monday.getDate()) && date <= now;
    if (isThisWeek) return `${weekDayNames[date.getDay()]} ${hhmm}`;

    // 同一年显示 MM-DD HH:mm
    if (y === nowY) return `${pad2(m + 1)}-${pad2(d)} ${hhmm}`;

    // 跨年显示 YYYY-MM-DD HH:mm
    return `${y}-${pad2(m + 1)}-${pad2(d)} ${hhmm}`;
  },

// 在 startWatch 的 onChange 回调中也更新全局未读数
startWatch() {
  if (!this.data.me) return;
  const me = this.data.me.openid;
  this.sessionWatcher && this.sessionWatcher.close();
  this.sessionWatcher = db.collection('chat_sessions')
    .where(_.or([{ user1Id: me }, { user2Id: me }]))
    .orderBy('lastMessageTime', 'desc')
    .watch({
      onChange: () => {
        // 加载列表后会自动更新全局未读数
        this.loadChatList();
      },
      onError: err => console.error('会话监听失败:', err)
    });
},

  // ---------- 滑动交互（右滑显示删除） ----------
  handleTouchStart(e) {
    const t = e.touches && e.touches[0];
    if (!t) return;
    const index = e.currentTarget.dataset.index;
    // 缓存 px->rpx 比例
    if (!this._px2rpx) {
      try {
        const sys = wx.getSystemInfoSync();
        this._px2rpx = 750 / (sys.windowWidth || 375);
      } catch (err) {
        this._px2rpx = 1; // 兜底
      }
    }
    this._touchStartX = t.clientX;
    this._touchStartY = t.clientY;
    this._moved = false;
    // 开始滑动的基准偏移（若已打开则基准为 -180）
    const base = (this.data.currentSwipedIndex === index) ? -180 : 0;
    this._baseOffset = base;
    // 正在滑动的条目
    if (this.data.currentSwipedIndex !== null && this.data.currentSwipedIndex !== index) {
      // 若其他项已打开，先关闭
      this.setData({ currentSwipedIndex: null });
    }
    this.setData({ swipingIndex: index, swipeOffset: base });
  },

  handleTouchMove(e) {
    const t = e.touches && e.touches[0];
    if (!t) return;
    const dx = t.clientX - (this._touchStartX || 0);
    const dy = t.clientY - (this._touchStartY || 0);
    // 如果是竖向滚动则忽略
    if (Math.abs(dy) > Math.abs(dx)) return;
    const index = e.currentTarget.dataset.index;
    // 跟手位移（px->rpx），并限制区间 [-180, 0]
    const dxRpx = dx * (this._px2rpx || 1);
    let offset = (this._baseOffset || 0) + dxRpx;
    if (offset < -180) offset = -180;
    if (offset > 0) offset = 0;
    this.setData({ swipingIndex: index, swipeOffset: offset });
    this._moved = true;
  },

  handleTouchEnd() {
    const index = this.data.swipingIndex;
    if (index === null || typeof index === 'undefined') return;
    const offset = this.data.swipeOffset || 0;
    const open = offset <= -90; // 一半阈值
    if (open) {
      this.setData({ currentSwipedIndex: index });
    } else if (this.data.currentSwipedIndex === index) {
      this.setData({ currentSwipedIndex: null });
    }
    // 复位滑动状态（视觉由 class 控制到 -180 或 0）
    this.setData({ swipingIndex: null, swipeOffset: 0 });
  },

  // 点击列表空白处，关闭已打开的删除状态
  onBlankTap() {
    if (this.data.currentSwipedIndex !== null) {
      this.setData({ currentSwipedIndex: null });
    }
  },

  // 点击删除按钮：将该会话加入本地隐藏列表（不会删除会话或消息），并从列表中移除
// 在 onDeleteChat 函数中，隐藏会话后也应该更新
async onDeleteChat(e) {
  const chatid = e.currentTarget.dataset.chatid;
  const index = typeof e.currentTarget.dataset.index !== 'undefined' ? Number(e.currentTarget.dataset.index) : -1;
  if (!chatid) return;

  const confirm = await new Promise((resolve) => {
    wx.showModal({
      title: '隐藏会话',
      content: '隐藏后该会话将不再出现在消息列表，直到有新消息到达。确认隐藏吗？',
      confirmColor: '#E64340',
      success: (res) => resolve(res.confirm === true)
    });
  });
  if (!confirm) return;

  try {
    const list = [...(this.data.chatList || [])];
    const me = this.data.me && this.data.me.openid;
    // 改为调用云函数写入隐藏时间，避免客户端权限问题
    if (me) {
      try {
        await wx.cloud.callFunction({ name: 'setHiddenAt', data: { sessionId: chatid, userOpenid: me, hiddenAt: Date.now() } });
      } catch (err) {
        console.warn('写入隐藏时间失败(云函数):', err);
      }
    }

    // 先做移除动画，然后再从当前列表移除（watch 或下一次 load 会同步）
    if (index >= 0) {
      this.setData({ removingIndex: index });
      setTimeout(() => {
        const after = [...(this.data.chatList || [])];
        after.splice(index, 1);
        this.setData({ chatList: after, currentSwipedIndex: null, removingIndex: null });
        
        // 【新增】隐藏会话后更新全局未读数
        const app = getApp();
        if (app && app.updateTotalUnreadCount) {
          app.updateTotalUnreadCount();
        }
      }, 220);
    } else {
      this.setData({ currentSwipedIndex: null });
      this.loadChatList();
    }
    wx.showToast({ title: '已隐藏', icon: 'success' });
  } catch (err) {
    console.error('隐藏会话失败:', err);
    wx.showToast({ title: '操作失败', icon: 'none' });
  }
},

  // 跳转到聊天详情页
  goToChatDetail(e) {
    const { chatid, userid, index } = e.currentTarget.dataset;
    // 通过 index 或查找方式获取真实 chatId 与 sessionId
    let item = null;
    if (typeof index === 'number') {
      item = this.data.chatList[index] || null;
    }
    if (!item && chatid) {
      item = (this.data.chatList || []).find(it => it && it.id === chatid) || null;
    }
    const sessionId = (item && item.id) ? item.id : chatid;
    const realChatId = (item && item.chatId) ? item.chatId : null;

    if (!sessionId || !userid) {
      wx.showToast({
        title: '聊天信息错误',
        icon: 'none'
      });
      return;
    }

    // 进入会话前，先本地清零未读，改善视觉反馈
    if (typeof index === 'number') {
      const key = `chatList[${index}].unreadCount`;
      this.setData({ [key]: 0 });
    }

    // 同步清零会话未读计数到数据库：只要用户进入聊天框，当前信息均为已读
    if (sessionId) {
      this.clearUnread(sessionId).catch(err => console.warn('清零未读失败(可忽略):', err));
    }
    
    wx.navigateTo({
      url: `/pages/chatdetail/chatdetail?chatId=${encodeURIComponent(realChatId || '')}&sessionId=${encodeURIComponent(sessionId)}&userId=${encodeURIComponent(userid)}`
    });
  },

// chat.js 中的 clearUnread 函数需要修正
async clearUnread(chatId) {
  if (!this.data.me || !chatId) return;
  const me = this.data.me.openid;
  try {
    // 先获取当前会话的未读数
    const sessionRes = await db.collection('chat_sessions').doc(chatId).get();
    const session = sessionRes.data;
    const oldUnread = session.unread && session.unread[me] || 0;
    
    // 清零数据库中的未读数
    await db.collection('chat_sessions').doc(chatId)
      .update({ data: { [`unread.${me}`]: 0 } });
    
    // 【修正】直接调用 updateTotalUnreadCount 重新计算
    const app = getApp();
    if (app && app.updateTotalUnreadCount) {
      setTimeout(() => {
        app.updateTotalUnreadCount();
      }, 300);
    }
    
  } catch (e) {
    console.error('清零未读失败:', e);
    throw e;
  }
},

  // 长按删除会话
  async onLongPressChatItem(e) {
    const { chatid, index } = e.currentTarget.dataset;
    if (!chatid) return;

    try {
      const act = await wx.showActionSheet({ itemList: ['删除会话'] }).catch(() => null);
      if (!act || act.tapIndex !== 0) return;

      const confirm = await new Promise((resolve) => {
        wx.showModal({
          title: '确认删除',
          content: '将删除该会话及相关消息，且不可恢复。',
          confirmColor: '#E64340',
          success: (res) => resolve(res.confirm === true)
        });
      });
      if (!confirm) return;

      wx.showLoading({ title: '删除中', mask: true });

      // 1) 删除会话文档
      await db.collection('chat_sessions').doc(chatid).remove();

      // 2) 删除关联消息
      await db.collection('chat_messages').where({ chatId: chatid }).remove();

      wx.hideLoading();
      wx.showToast({ title: '已删除', icon: 'success' });

      // 3) 本地移除项（watcher也会刷新，先优化视觉反馈）
      if (typeof index === 'number') {
        const list = [...this.data.chatList];
        list.splice(index, 1);
        this.setData({ chatList: list });
      } else {
        // 兜底刷新
        this.loadChatList();
      }
    } catch (err) {
      console.error('删除会话失败:', err);
      wx.hideLoading();
      wx.showToast({ title: '删除失败', icon: 'none' });
    }
  },

  // 跳转到搜索页面（保留注释逻辑）
  // goToChatDetail() {
  //   wx.navigateTo({ url: '/pages/chatdetail/chatdetail' });
  // },

  // 图片加载失败处理
  onAvatarError(e) {
    const index = e.currentTarget.dataset.index;
    const key = `chatList[${index}].avatar`;
    this.setData({
      [key]: '/miniprogram/images/avatar.png'
    });
  }
});
