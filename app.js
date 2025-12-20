// app.js
App({
  globalData: {
    userInfo: {
      creditScore: 0,  // 初始值
      // ... 其他用户信息
    },
      // 添加底部栏未读消息数
  unreadMessageCount: 0,
  // 添加消息监听器
  messageWatcher: null,

    baseURL: 'https://your-backend-api.com/api/v1',
    // 莫兰迪色系颜色变量
    colors: {
      primaryRed: '#E8B4B8',
      primaryPink: '#F5D5D0',
      primaryCoral: '#F4A6A3',
      accentYellow: '#F7E4C8',
      accentBeige: '#F2E8D5',
      accentGold: '#E8D0B3',
      neutralLight: '#FAF7F2',
      neutralGray: '#D8CFC7',
      neutralDark: '#8C7B6C',
      neutralText: '#5D534A'
    },
    // 添加防重复标志
    isCheckingLogin: false,
    hasCheckedInitialLogin: false,
    // 添加主页刷新支持
    refreshHomePage: null,
    eventBus: {
      events: {},
      on(event, callback) {
        if (!this.events[event]) this.events[event] = [];
        this.events[event].push(callback);
      },
      off(event, callback) {
        if (this.events[event]) {
          this.events[event] = this.events[event].filter(cb => cb !== callback);
        }
      },
      emit(event, data) {
        if (this.events[event]) {
          this.events[event].forEach(callback => callback(data));
        }
      }
    }
  },

  // app.js 中添加
onShow() {
  // 每次小程序从后台进入前台时，更新未读数
  if (this.updateTotalUnreadCount) {
    setTimeout(() => {
      this.updateTotalUnreadCount();
    }, 500);
  }
},

  // 添加：设置tabbar徽章
  setTabBarBadge(count) {
    if (typeof count !== 'number') count = 0;
    
    if (count > 0) {
      // 设置徽章
      wx.setTabBarBadge({
        index: 3, 
        text: count > 99 ? '99+' : count.toString()
      });
    } else {
      // 移除徽章
      wx.removeTabBarBadge({
        index: 3
      });
    }
  },
  // 添加：计算并更新全局未读数
  async calculateTotalUnread() {
    try {
      // 获取当前用户信息
      const { result } = await wx.cloud.callFunction({ 
        name: 'getUserInfo',
        data: { requireOpenid: true }
      });
      
      if (!result || !result.success || !result.data || !result.data.openid) {
        console.warn('无法获取用户openid，跳过未读数计算');
        return 0;
      }
      
      const me = result.data.openid;
      const db = wx.cloud.database();
      const _ = db.command;
      
      // 查询所有与我相关的会话
      const res = await db.collection('chat_sessions')
        .where(_.or([
          { user1Id: me },
          { user2Id: me }
        ]))
        .get();
      
      let totalUnread = 0;
      const sessions = res.data || [];
      
      // 计算所有会话的未读消息总数
      sessions.forEach(session => {
        if (session.unread && session.unread[me]) {
          totalUnread += session.unread[me] || 0;
        }
      });
      
      console.log(`【全局未读】计算总数: ${totalUnread}`);
      
      // 更新全局数据
      this.globalData.unreadMessageCount = totalUnread;
      
      // 设置tabbar徽章
      this.setTabBarBadge(totalUnread);
      
      return totalUnread;
    } catch (error) {
      console.error('【全局未读】计算失败:', error);
      return 0;
    }
  },

  
  onLaunch: function() {
    console.log('【验证】App onLaunch 执行');
    
    wx.cloud.init({
      env: "cloud1-8gw6xrycfea6d00b",
      traceUser: true
    });

    console.log('【验证】云环境初始化完成');
    
    // 【关键修改】延迟检查，避免立即跳转导致闪烁
    setTimeout(() => {
      this.checkInitialLoginStatus();
    }, 300);
  },

  // 初始登录状态检查（只执行一次）
  checkInitialLoginStatus() {
    if (this.globalData.hasCheckedInitialLogin) return;
    this.globalData.hasCheckedInitialLogin = true;
    
    const token = wx.getStorageSync('token');
    console.log('【初始检查】token存在:', !!token);
    
    if (token) {
      // 有token，验证有效性
      this.checkSession();
    } else {
      // 没有token，跳转到登录页
      console.log('【初始检查】没有token，准备跳转到登录页');
      this.safeNavigateToLogin();
    }
  },

// 修改 checkSession 方法，在验证成功后计算未读数
async checkSession() {
  // 防止重复检查
  if (this.globalData.isCheckingLogin) return;
  this.globalData.isCheckingLogin = true;
  
  try {
    // 检查微信session是否有效
    await new Promise((resolve, reject) => {
      wx.checkSession({
        success: () => {
          console.log('【checkSession】微信session有效');
          resolve();
        },
        fail: (err) => {
          console.log('【checkSession】微信session失效', err);
          reject(err);
        }
      });
    });
    
    console.log('【checkSession】登录状态有效');
    
    // 【新增】登录有效后计算未读消息数
    this.calculateTotalUnread();
    
  } catch (error) {
    console.log('【checkSession】验证失败，清除token', error);
    
    // 清除过期的token
    wx.removeStorageSync('token');
    wx.removeStorageSync('userInfo');
    
    // 清除徽章
    this.setTabBarBadge(0);
    
    // 跳转到登录页
    this.safeNavigateToLogin();
    
  } finally {
    this.globalData.isCheckingLogin = false;
  }
},

// app.js 中的 updateTotalUnreadCount 函数 - 添加隐藏会话过滤
updateTotalUnreadCount: async function() {
  try {
    console.log('【徽章更新】触发更新徽章');
    
    const token = wx.getStorageSync('token');
    if (!token) {
      // 未登录，清除徽章
      this.setTabBarBadge(0);
      return 0;
    }
    
    const { result } = await wx.cloud.callFunction({ 
      name: 'getUserInfo',
      data: { requireOpenid: true }
    });
    
    if (!result || !result.success || !result.data || !result.data.openid) {
      this.setTabBarBadge(0);
      return 0;
    }
    
    const me = result.data.openid;
    const db = wx.cloud.database();
    const _ = db.command;
    
    // 查询所有与我相关的会话
    const res = await db.collection('chat_sessions')
      .where(_.or([
        { user1Id: me },
        { user2Id: me }
      ]))
      .get();
    
    let visibleUnread = 0;  // 改为 visibleUnread
    const sessions = res.data || [];
    
    console.log(`【徽章更新】查询到 ${sessions.length} 个会话`);
    
    // 【关键修改】计算所有会话的未读消息总数，但要过滤隐藏的会话
    sessions.forEach(session => {
      // 检查这个会话是否被当前用户隐藏
      const hiddenAt = session.hiddenAt && session.hiddenAt[me];
      let isHidden = false;
      
      if (hiddenAt) {
        // 处理时间戳，可能是 Date 对象、字符串或数字
        let hiddenTime;
        if (hiddenAt instanceof Date) {
          hiddenTime = hiddenAt.getTime();
        } else if (typeof hiddenAt === 'string') {
          hiddenTime = new Date(hiddenAt).getTime();
        } else if (typeof hiddenAt === 'number') {
          hiddenTime = hiddenAt;
        }
        
        // 获取最后消息时间
        let lastMsgTime = 0;
        if (session.lastMessageTime) {
          if (session.lastMessageTime instanceof Date) {
            lastMsgTime = session.lastMessageTime.getTime();
          } else if (typeof session.lastMessageTime === 'string') {
            lastMsgTime = new Date(session.lastMessageTime).getTime();
          } else if (typeof session.lastMessageTime === 'number') {
            lastMsgTime = session.lastMessageTime < 1e12 ? session.lastMessageTime * 1000 : session.lastMessageTime;
          }
        } else if (session.createdAt) {
          if (session.createdAt instanceof Date) {
            lastMsgTime = session.createdAt.getTime();
          } else if (typeof session.createdAt === 'string') {
            lastMsgTime = new Date(session.createdAt).getTime();
          } else if (typeof session.createdAt === 'number') {
            lastMsgTime = session.createdAt < 1e12 ? session.createdAt * 1000 : session.createdAt;
          }
        }
        
        // 如果隐藏时间存在且最后消息时间在隐藏时间之前，则仍被隐藏
        if (hiddenTime && lastMsgTime && lastMsgTime <= hiddenTime) {
          isHidden = true;
          console.log(`【徽章更新】会话 ${session._id} 被隐藏，隐藏时间: ${hiddenTime}, 最后消息: ${lastMsgTime}`);
        }
      }
      
      // 只计算非隐藏会话的未读数
      if (!isHidden && session.unread && session.unread[me]) {
        const unreadCount = session.unread[me] || 0;
        visibleUnread += unreadCount;
        console.log(`【徽章更新】会话 ${session._id} 可见，未读数: ${unreadCount}`);
      } else if (isHidden) {
        console.log(`【徽章更新】会话 ${session._id} 已隐藏，跳过`);
      }
    });
    
    console.log(`【徽章更新】可见未读数: ${visibleUnread} (总会话: ${sessions.length})`);
    
    // 更新全局数据
    this.globalData.unreadMessageCount = visibleUnread;
    
    // 设置tabbar徽章
    if (visibleUnread > 0) {
      wx.setTabBarBadge({
        index: 3, 
        text: visibleUnread > 99 ? '99+' : visibleUnread.toString()
      });
    } else {
      wx.removeTabBarBadge({
        index: 3
      });
    }
    
    return visibleUnread;
  } catch (error) {
    console.error('【徽章更新】更新失败:', error);
    // 出错时清除徽章
    this.setTabBarBadge(0);
    return 0;
  }
},

  // 安全的跳转到登录页（防止重复跳转）
  safeNavigateToLogin() {
    // 检查当前页面栈
    const pages = getCurrentPages();
    console.log('【跳转检查】当前页面栈:', pages.map(p => p.route));
    
    // 如果已经在登录页，不重复跳转
    if (pages.length > 0) {
      const currentPage = pages[pages.length - 1];
      if (currentPage && currentPage.route === 'pages/login/login') {
        console.log('【跳转检查】当前已在登录页，跳过跳转');
        return;
      }
    }
    
    console.log('【跳转检查】执行跳转到登录页');
    
    // 使用 reLaunch 关闭所有页面，打开登录页
    wx.reLaunch({
      url: '/pages/login/login',
      success: () => {
        console.log('【跳转检查】跳转成功');
      },
      fail: (err) => {
        console.error('【跳转检查】跳转失败:', err);
      }
    });
  },

  // 【重要】保持这个检查方法，供其他页面调用
  checkLogin() {
    const token = wx.getStorageSync('token');
    if (!token) {
      this.safeNavigateToLogin();
      return false;
    }
    return true;
  },

  // 封装登录方法
  async login() {
    try {
      // 1. 获取微信code
      const loginRes = await new Promise((resolve, reject) => {
        wx.login({
          success: resolve,
          fail: reject
        });
      });

      if (!loginRes.code) {
        throw new Error('获取微信登录code失败');
      }

      // 2. 发送code到后端，换取自定义token和用户信息
      const authRes = await this.request({
        url: '/auth/login',
        method: 'POST',
        data: {
          code: loginRes.code
        },
        header: {
          'Content-Type': 'application/json'
        }
      });

      if (authRes.success && authRes.data) {
        // 存储token和用户信息
        wx.setStorageSync('token', authRes.data.token);
        wx.setStorageSync('userInfo', authRes.data.userInfo);
        this.globalData.userInfo = authRes.data.userInfo;
        
        console.log('登录成功', authRes.data.userInfo);
        
        // 登录成功后的回调
        if (this.loginSuccessCallback) {
          this.loginSuccessCallback(authRes.data.userInfo);
        }
        
        return authRes.data;
      } else {
        throw new Error(authRes.message || '登录失败');
      }

    } catch (error) {
      console.error('登录失败:', error);
      
      // 登录失败，跳转到登录页面
      this.safeNavigateToLogin();
      throw error;
    }
  },

  // 跳转到登录页面（供其他地方调用）
  navigateToLogin() {
    this.safeNavigateToLogin();
  },

  // 获取用户信息
  async getUserProfile() {
    return new Promise((resolve, reject) => {
      wx.getUserProfile({
        desc: '用于完善用户资料',
        success: (res) => {
          const userInfo = res.userInfo;
          // 更新用户信息到后端
          this.updateUserInfo(userInfo).then(() => {
            resolve(userInfo);
          }).catch(reject);
        },
        fail: (err) => {
          reject(err);
        }
      });
    });
  },

  // 更新用户信息
  async updateUserInfo(userInfo) {
    try {
      const res = await this.request({
        url: '/user/update',
        method: 'POST',
        data: userInfo
      });

      if (res.success) {
        // 更新本地存储的用户信息
        const updatedUserInfo = { ...this.globalData.userInfo, ...userInfo };
        wx.setStorageSync('userInfo', updatedUserInfo);
        this.globalData.userInfo = updatedUserInfo;
        
        return res.data;
      }
    } catch (error) {
      console.error('更新用户信息失败:', error);
      throw error;
    }
  },

  // 获取用户信息（从后端）
  async getUserInfo() {
    try {
      const res = await this.request({
        url: '/user/info',
        method: 'GET'
      });

      if (res.success) {
        return res.data;
      } else {
        throw new Error(res.message || '获取用户信息失败');
      }
    } catch (error) {
      console.error('获取用户信息失败:', error);
      throw error;
    }
  },

  // 退出登录
  async logout() {
    try {
      // 调用后端退出接口
      await this.request({
        url: '/auth/logout',
        method: 'POST'
      });
    } catch (error) {
      console.error('退出登录失败:', error);
    } finally {
      // 清除本地存储
      wx.removeStorageSync('token');
      wx.removeStorageSync('userInfo');
      this.globalData.userInfo = null;
      
      // 跳转到登录页
      this.safeNavigateToLogin();
    }
  },

  // 设置登录成功回调
  setLoginSuccessCallback(callback) {
    this.loginSuccessCallback = callback;
  },

  // 图片加载错误处理（这个是Page的方法，不应该在App里，建议删除或移动到对应页面）
  onImageError(e) {
    const index = e.currentTarget.dataset.index;
    const { activeTab, cashGoodsList, swapGoodsList } = this.data;

    const defaultImage = '/images/defaultwx.jpg';

    if (activeTab === 'cash') {
      const key = `cashGoodsList[${index}].image`;
      this.setData({ [key]: defaultImage });
    } else {
      const key = `swapGoodsList[${index}].image`;
      this.setData({ [key]: defaultImage });
    }
  },
 // 更新信用分的方法
 updateCreditScore(score) {
  if (this.globalData.userInfo) {
    this.globalData.userInfo.creditScore = score;
  }
},
  // 封装请求方法
  request(options) {
    return new Promise((resolve, reject) => {
      wx.request({
        ...options,
        url: this.globalData.baseURL + options.url,
        header: {
          'Authorization': 'Bearer ' + wx.getStorageSync('token'),
          'Content-Type': 'application/json',
          ...options.header
        },
        success: (res) => {
          if (res.statusCode === 200) {
            resolve(res.data);
          } else if (res.statusCode === 401) {
            // token过期，清除token并跳转到登录页
            wx.removeStorageSync('token');
            wx.removeStorageSync('userInfo');
            this.globalData.userInfo = null;
            
            this.safeNavigateToLogin();
            reject(new Error('登录已过期，请重新登录'));
          } else {
            reject(res);
          }
        },
        fail: reject
      });
    });
  }
});