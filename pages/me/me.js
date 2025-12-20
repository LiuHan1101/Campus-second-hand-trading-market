// pages/me/me.js
Page({
  data: {
    userInfo: {
      nickname: '加载中...',
      avatar: '/images/avatar.png',
      college: '',
      isVerified: false,
      joinDays: 0
    },
    stats: {
      published: 0,
      inProgress: 0,
      completed: 0,
      favorites: 0
    },
    menuItems: [
      {
        icon: '/images/credit.png',  
        title: '信用中心',
        type: 'navigate',
        url: '/pages/me/credit-center/credit-center',
        badge: 0
      },
      {
        icon: '/images/service.png',  
        title: '联系客服',
        type: 'contact',
        url: '',
        badge: 0
      },
      {
        icon: '/images/agreement.png',  
        title: '用户协议',
        type: 'navigate',
        url: '/pages/me/agreement/agreement',
        badge: 0
      },
      {
        icon: '/images/set.png',  
        title: '设置',
        type: 'navigate',
        url: '/pages/me/set/set',
        badge: 0
      },
      {
        icon: '/images/help.png', 
        title: '帮助与反馈',
        type: 'navigate',
        url: '/pages/me/help-feedback/help-feedback',
        badge: 0
      }
    ],
    isLoading: true,
    userOpenId: null
  },

  onLoad(options) {
    // 初始化时加载用户信息
    this.setData({ loading: true });
    this.loadUserInfoFromDatabase();
    this.loadUserStats();
  },

  onShow() {
    // 每次页面显示时重新加载数据
    this.loadUserInfoFromDatabase();
    this.loadUserStats();    
    // 在页面加载完成后立即刷新
    window.onload = function() {
    location.reload();
    // 【新增】每次显示许愿池时更新未读数
  const app = getApp();
  if (app && app.updateTotalUnreadCount) {
    setTimeout(() => {
      app.updateTotalUnreadCount();
    }, 1000);
  }
};
  },
  onPullDownRefresh: function() {
    // 下拉刷新时也重新加载
    wx.stopPullDownRefresh();
    this.loadUserStats();
  },

  // 从云数据库加载当前登录用户的个人信息
  async loadUserInfoFromDatabase() {
    try {
      this.setData({ isLoading: true });
      
      // 1. 获取当前用户的openid
      const openid = wx.getStorageSync('openid');
      if (!openid) {
        console.log('未找到openid，用户可能未登录');
        this.setData({ 
          userInfo: {
            nickname: '请先登录',
            avatar: '/images/avatar.png',
            college: '',
            isVerified: false,
            joinDays: 0
          },
          isLoading: false 
        });
        return;
      }
      
      this.setData({ userOpenId: openid });
      
      const db = wx.cloud.database();
      
      // 2. 从本地缓存加载（快速显示）
      const cachedUserInfo = wx.getStorageSync('userInfo');
      if (cachedUserInfo && (cachedUserInfo.openid === openid || cachedUserInfo._openid === openid)) {
        console.log('使用缓存的用户信息:', cachedUserInfo);
        this.setData({
          userInfo: {
            ...this.data.userInfo,
            nickname: cachedUserInfo.nickname || '上财同学',
            avatar: cachedUserInfo.avatar || cachedUserInfo.avatarUrl || '/images/avatar.png',
            college: cachedUserInfo.college || '未知学院',
            isVerified: cachedUserInfo.isVerified || false,
            joinDays: this.calculateJoinDays(cachedUserInfo.createTime) || 0
          }
        });
      }

      // 3. 从云数据库加载最新数据（根据_openid查询）
      console.log('从云数据库查询用户信息，_openid:', openid);
      const userQuery = await db.collection('users')
        .where({
          _openid: openid  // 使用_openid查询当前用户
        })
        .get();
      
      console.log('云数据库查询结果:', userQuery);

      if (userQuery.data.length > 0) {
        // 找到当前用户的信息
        const userData = userQuery.data[0];
        console.log('获取到的当前用户信息:', userData);
        
        const newUserInfo = {
          _id: userData._id,
          openid: openid,
          _openid: openid,
          nickname: userData.nickname || userData.nickName || '上财同学',
          avatar: userData.avatar || userData.avatarUrl || '/images/avatar.png',
          college: userData.college || '未知学院',
          isVerified: userData.isVerified || false,
          joinDays: this.calculateJoinDays(userData.createTime) || 0,
          createTime: userData.createTime,
          updateTime: userData.updateTime,
          studentId: userData.studentId || '',
          phone: userData.phone || '',
          gender: userData.gender || 0,
          bio: userData.bio || ''
        };
        
        console.log('更新的用户信息:', newUserInfo);
        
        // 更新页面显示
        this.setData({
          userInfo: {
            nickname: newUserInfo.nickname,
            avatar: newUserInfo.avatar,
            college: newUserInfo.college,
            isVerified: newUserInfo.isVerified,
            joinDays: newUserInfo.joinDays
          }
        });
        
        // 更新本地缓存（包含完整信息）
        wx.setStorageSync('userInfo', newUserInfo);
        console.log('本地缓存已更新');
        
        // 更新全局数据
        const app = getApp();
        if (app && app.globalData) {
          app.globalData.userInfo = newUserInfo;
          app.globalData.isLoggedIn = true;
        }
        
      } else {
        console.log('未在数据库中找到该用户信息');
        // 可能是新用户，还没有注册信息
        if (!cachedUserInfo || (cachedUserInfo.openid !== openid && cachedUserInfo._openid !== openid)) {
          this.setData({
            userInfo: {
              nickname: '新用户',
              avatar: '/images/avatar.png',
              college: '请完善信息',
              isVerified: false,
              joinDays: 0
            }
          });
        }
      }

    } catch (error) {
      console.error('加载用户信息失败:', error);
      
      // 错误处理：显示缓存数据或默认数据
      const cachedUserInfo = wx.getStorageSync('userInfo');
      const openid = wx.getStorageSync('openid');
      
      if (cachedUserInfo && (cachedUserInfo.openid === openid || cachedUserInfo._openid === openid)) {
        this.setData({
          userInfo: {
            nickname: cachedUserInfo.nickname || '上财同学',
            avatar: cachedUserInfo.avatar || cachedUserInfo.avatarUrl || '/images/avatar.png',
            college: cachedUserInfo.college || '未知学院',
            isVerified: cachedUserInfo.isVerified || false,
            joinDays: this.calculateJoinDays(cachedUserInfo.createTime) || 0
          }
        });
      } else {
        // 显示登录提示
        this.setData({
          userInfo: {
            nickname: '请先登录',
            avatar: '/images/avatar.png',
            college: '',
            isVerified: false,
            joinDays: 0
          }
        });
      }
      
    } finally {
      this.setData({ isLoading: false });
    }
  },

  // 计算加入天数
  calculateJoinDays(createTime) {
    if (!createTime) return 1;
    
    let createDate;
    
    // 处理不同类型的日期格式
    if (typeof createTime === 'object' && createTime.constructor.name === 'Date') {
      // 如果是Date对象
      createDate = createTime;
    } else if (typeof createTime === 'string') {
      // 如果是字符串
      createDate = new Date(createTime);
    } else if (createTime.getTime) {
      // 如果是云数据库的服务器时间对象
      createDate = new Date(createTime.getTime());
    } else {
      console.log('无法解析的日期格式:', createTime);
      return 0;
    }
    
    // 检查日期是否有效
    if (isNaN(createDate.getTime())) {
      console.log('无效的日期:', createTime);
      return 0;
    }
    
    const now = new Date();
    const diffTime = now.getTime() - createDate.getTime();
    const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));
    
    // 如果是当天加入，显示1天
    return diffDays >= 0 ? diffDays + 1 : 0;
  },

// 加载用户统计数据 - 优化版
async loadUserStats() {
  try {
    const userInfo = wx.getStorageSync('userInfo');
    const openid = userInfo ? userInfo.openid : null;
    
    if (!openid) {
      console.log('未登录，跳过加载统计数据');
      this.setData({
        stats: {
          published: '...',
          inProgress: '...',
          completed: '...',
          favorites: '...'
        },
        statsLoaded: true
      });
      return;
    }
    
    console.log('开始加载统计数据，用户openid:', openid);
    
    const db = wx.cloud.database();
    
    // 使用 wx.nextTick 确保在渲染后执行
    wx.nextTick(async () => {
      // 并行执行所有查询
      const [
        publishedCount,
        inProgressCount,
        completedCount,
        favoritesCount
      ] = await Promise.allSettled([
        this.getPublishedCount(openid, db),
        this.getInProgressCount(openid, db),
        this.getCompletedCount(openid, db),
        this.getFavoritesCount(openid, db)
      ]);
      
      // 构建最终统计数据
      const stats = {
        published: publishedCount.status === 'fulfilled' ? publishedCount.value : "...",
        inProgress: inProgressCount.status === 'fulfilled' ? inProgressCount.value :"...",
        completed: completedCount.status === 'fulfilled' ? completedCount.value : "...",
        favorites: favoritesCount.status === 'fulfilled' ? favoritesCount.value : "..."
      };
      
      console.log('最终统计数据:', stats);
      

      // 在加载统计数据后强制更新
this.setData({ 
  stats: stats,
  'stats.published': stats.published,
  'stats.inProgress': stats.inProgress,
  'stats.completed': stats.completed,
  'stats.favorites': stats.favorites,
  statsLoaded: true
}, () => {
  console.log('统计数据已更新并渲染');
});

      // 更新菜单徽章
      this.updateMenuBadges();
    });
    
  } catch (error) {
    console.error('加载统计数据失败:', error);
    this.setData({
      stats: {
        published: "...",
        inProgress: "...",
        completed: "...",
        favorites: "..."
      },
      statsLoaded: true
    });
  }
},

// 获取已发布商品数量的方法
async getPublishedCount(openid, db) {
  try {
    let publishedRes;
    
    // 尝试多种用户字段查询
    try {
      publishedRes = await db.collection('POST')
        .where({
          _openid: openid,
          status: db.command.in(['selling','wishing']),
          deleted: db.command.neq(true)
        })
        .count();
    } catch (e) {
      publishedRes = await db.collection('POST')
        .where({
          publisherOpenid: openid,
          status: db.command.in(['selling','wishing']),
          deleted: db.command.neq(true)
        })
        .count();
    }
    
    return publishedRes.total || 0;
  } catch (error) {
    console.error('获取已发布商品数量失败:', error);
    return 0;
  }
},

// 获取进行中商品数量的方法
async getInProgressCount(openid, db) {
  try {
    const _ = db.command;
    // 作为卖家：自己发布且处于进行中状态
    const sellerRes = await db.collection('POST')
      .where({
        _openid: openid,
        status: _.in(['in_progress', 'in_program', 'trading', 'inProgress']),
        deleted: _.neq(true)
      })
      .count();

    // 作为买家：交易记录处于进行中（pending/approved）
    let buyerRes = { total: 0 };
    try {
      buyerRes = await db.collection('transactions')
        .where({
          _openid: openid, // 交易创建者为买家
          status: _.in(['pending', 'approved'])
        })
        .count();
    } catch (e) {
      console.log('查询买家进行中交易失败（忽略）:', e);
    }

    return (sellerRes.total || 0) + (buyerRes.total || 0);
  } catch (error) {
    console.error('获取进行中商品数量失败:', error);
    return 0;
  }
},

// 获取已成交数量的方法
async getCompletedCount(openid, db) {
  try {
    const _ = db.command;
    // 作为卖家：自己的商品已成交
    const sellerRes = await db.collection('POST')
      .where({
        _openid: openid,
        status: _.in(['completed', 'sold']),
        deleted: _.neq(true)
      })
      .count();

    // 作为买家：交易记录完成
    let buyerRes = { total: 0 };
    try {
      buyerRes = await db.collection('transactions')
        .where({
          _openid: openid,
          status: 'completed'
        })
        .count();
    } catch (e) {
      console.log('查询买家完成交易失败（忽略）:', e);
    }

    return (sellerRes.total || 0) + (buyerRes.total || 0);
  } catch (error) {
    console.error('获取已成交商品数量失败:', error);
    return 0;
  }
},

// 获取收藏数量的方法
async getFavoritesCount(openid, db) {
  try {
    // 方法1：查询favorites集合
    try {
      const res = await db.collection('favorites')
        .where({ userId: openid })
        .count();
      if (res.total > 0) return res.total;
    } catch (e) {
      // 如果favorites集合不存在，尝试其他方法
    }
    
    // 方法2：通过POST集合查询
    try {
      const res = await db.collection('POST')
        .where({
          'favoriteBy': openid,
          deleted: db.command.neq(true)
        })
        .count();
      if (res.total > 0) return res.total;
    } catch (e) {
      // 继续尝试
    }
    
    // 方法3：本地存储
    const localFavorites = wx.getStorageSync('favorites') || [];
    return localFavorites.length;
    
  } catch (error) {
    console.error('获取收藏数量失败:', error);
    return 0;
  }
},

  // 更新菜单徽章 - 修正版本
  updateMenuBadges() {
    const menuItems = [...this.data.menuItems];
    
    // 【修改】不应该在菜单项上显示收藏数量，收藏数量应该只显示在"我的收藏"统计项上
    // 移除错误的徽章设置逻辑
    // menuItems[2].badge = this.data.stats.favorites;
    
    // 如果需要在某个菜单项上显示徽章，应该明确指定
    // 例如：在"设置"菜单上显示未读消息数量
    // menuItems[3].badge = 0; // 设置菜单，没有未读消息
    
    this.setData({ menuItems });
  },

  // 点击菜单项
  onMenuItemTap(e) {
    const index = e.currentTarget.dataset.index;
    const item = this.data.menuItems[index];
    
    console.log('点击菜单项:', item.title, '类型:', item.type);
    
    // 根据类型处理不同的菜单项
    switch (item.type) {
      case 'navigate':
        if (item.url) {
          wx.navigateTo({
            url: item.url,
            success: (res) => {
              console.log('跳转成功:', res);
            },
            fail: (err) => {
              console.error('跳转失败:', err);
              this.showNavigationError(item.title, err);
            }
          });
        } else {
          wx.showToast({
            title: `${item.title}功能开发中`,
            icon: 'none'
          });
        }
        break;
        
      case 'contact':
        // 处理联系客服
        this.contactCustomer();
        break;
        
      default:
        wx.showToast({
          title: `${item.title}功能开发中`,
          icon: 'none'
        });
    }
  },
  
  // 添加联系客服函数
  contactCustomer() {
    wx.showModal({
      title: '联系客服',
      content: '客服微信：shangcai-service\n工作时间：9:00-18:00\n邮箱：service@shangcai.com',
      showCancel: false,
      confirmText: '知道了'
    });
  },

  // 显示导航错误信息
  showNavigationError(title, error) {
    wx.showModal({
      title: '跳转失败',
      content: `无法打开${title}\n错误: ${error.errMsg}\n\n请检查页面文件是否存在`,
      showCancel: false,
      confirmText: '知道了'
    });
  },


  onUserInfoTap() {

    
    // 检查登录状态
    const token = wx.getStorageSync('token');
    const isLoggedIn = token && token !== '';
    
    if (isLoggedIn) {
      // 已登录，跳转到个人主页
      this.navigateToProfile();
    } else {
      // 未登录，跳转到登录页面，并传递回调信息
      this.navigateToLogin();
    }
  },
  
  // 跳转到个人主页
  navigateToProfile() {
    console.log('跳转到个人主页');
    wx.navigateTo({
      url: '/pages/me/profile/profile',
      success: (res) => {
        console.log('跳转到个人主页成功:', res);
      },
      fail: (err) => {
        console.error('跳转到个人主页失败:', err);
        this.showNavigationError('个人主页', err);
      }
    });
  },
  
  // 跳转到登录页面
  navigateToLogin() {
    // 获取当前页面路径作为登录后的回调
    const pages = getCurrentPages();
    const currentPage = pages[pages.length - 1];
    const currentPath = '/' + currentPage.route;
    
    wx.navigateTo({
      url: `/pages/login/login?redirect=${encodeURIComponent(currentPath)}`,
      success: (res) => {
        console.log('跳转到登录页面成功:', res);
      },
      fail: (err) => {
        console.error('跳转到登录页面失败:', err);
        this.showNavigationError('登录页面', err);
      }
    });
  },

  // 点击数据统计项
  onStatItemTap(e) {
    const openid = wx.getStorageSync('openid');
    if (!openid) {
      wx.showToast({
        title: '请先登录',
        icon: 'none'
      });
      wx.navigateTo({
        url: '/pages/login/login'
      });
      return;
    }
    
    const type = e.currentTarget.dataset.type;
    const statsMap = {
      published: '已发布商品',
      inProgress: '进行中交易',
      completed: '已成交',
      favorites: '收藏'
    };
    
    // 跳转到对应的列表页面
    let url = '';
    switch(type) {
      case 'published':
        url = '/pages/me/my-goods/my-goods?type=published';
        break;
      case 'inProgress':
        url = '/pages/me/my-goods/my-goods?type=inProgress';
        break;
      case 'completed':
        url = '/pages/me/my-goods/my-goods?type=completed';
        break;
      case 'favorites':
        url = '/pages/me/my-goods/my-goods?type=favorites';
        break;
    }

    if (url) {
      wx.navigateTo({
        url: url
      });
    }
    
    wx.showToast({
      title: `查看${statsMap[type]}`,
      icon: 'none'
    });
  },

  // 分享功能
  onShareAppMessage() {
    return {
      title: `${this.data.userInfo.nickname}邀请你使用上财易物`,
      path: '/pages/index/index',
      imageUrl: '/images/share-logo.png'
    };
    
  }
  
});