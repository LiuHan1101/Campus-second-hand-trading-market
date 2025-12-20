// pages/index/index.js
Page({
  data: {
    activeTab: 'cash',
    cashGoodsList: [],
    swapGoodsList: [],
    searchValue: '',
    isLoading: false,
    // 注意：不要在 data 中放 Map，微信小程序会序列化 data 导致 Map 方法丢失
  },

  // 切换标签
  switchTab: function(e) {
    const tab = e.currentTarget.dataset.tab;
    this.setData({
      activeTab: tab
    });
  },

  // 图片加载失败处理
  onImageError(e) {
    const index = e.currentTarget.dataset.index;
    const { activeTab } = this.data;

    console.log('图片加载失败，使用默认图片:', e.detail);

    // 根据当前标签更新对应的图片
    if (activeTab === 'cash') {
      const key = `cashGoodsList[${index}].image`;
      this.setData({
        [key]: '/images/default.png'
      });
    } else {
      const key = `swapGoodsList[${index}].image`;
      this.setData({
        [key]: '/images/default.png'
      });
    }
  },

  onLoad() {
    this.userCache = new Map();
    this.loadGoodsData();
  },

  onShow() {
    // 只做最基本的检查：是否有token
    const token = wx.getStorageSync('token');
    
    if (!token) {
      console.log('【首页】未登录，跳转到登录页');
      wx.redirectTo({
        url: '/pages/login/login'
      });
      return;
    }
     // 【新增】每次显示首页时更新未读数
  const app = getApp();
  if (app && app.updateTotalUnreadCount) {
    setTimeout(() => {
      app.updateTotalUnreadCount();
    }, 1000);
  }
  
    // 加载商品数据
    this.loadGoodsData();
  },

  // 切换现金/换物标签
  switchTab(e) {
    const tab = e.currentTarget.dataset.tab;
    this.setData({ activeTab: tab });
  },

  // 加载商品数据（优先从数据库，失败则用模拟数据）
  async loadGoodsData() {
    // 先尝试从数据库加载
    const success = await this.loadGoodsFromDatabase();

    // 如果数据库加载失败，使用模拟数据
    if (!success) {
      this.loadMockData();
    }
  },
  

  // 从云数据库加载商品
  async loadGoodsFromDatabase() {
    try {
      this.setData({ isLoading: true });

      // 获取数据库引用
      const db = wx.cloud.database();
      // 查询POST集合，按创建时间倒序排列
      const result = await db.collection('POST').orderBy('createTime', 'desc').get();

      console.log('从云数据库获取的商品:', result.data);

      // 处理数据格式
      const processedData = await this.processGoodsData(result.data);

      // 分离现金和换物商品
      const cashGoods = processedData.filter(item =>
        item.switch === 'object' && (item.rawData.transactionType === 'cash' || item.rawData.transactionType === 'both')
      );

      const swapGoods = processedData.filter(item =>
        item.switch === 'object' && (item.rawData.transactionType === 'swap' || item.rawData.transactionType === 'both')
      );

      console.log('现金商品数量:', cashGoods.length);
      console.log('换物商品数量:', swapGoods.length);

      this.setData({
        cashGoodsList: cashGoods,
        swapGoodsList: swapGoods
      });

      return true;
    } catch (error) {
      console.error('从云数据库加载失败:', error);
      wx.showToast({
        title: '数据加载失败',
        icon: 'none'
      });
      return false;
    } finally {
      this.setData({ isLoading: false });
    }
  },

  // 处理商品数据格式 - 修改为异步以支持用户信息查询
  async processGoodsData(goodsList) {
    const that = this;
    const processedItems = [];

    for (const item of goodsList) {
      // 处理图片URL
      let imageUrl = '/images/default.png';

      if (item.images && item.images.length > 0) {
        // 如果是云文件ID，直接使用
        if (item.images[0].startsWith('cloud://')) {
          imageUrl = item.images[0];
        }
        // 如果是网络URL，直接使用
        else if (item.images[0].startsWith('http')) {
          imageUrl = item.images[0];
        }
        // 如果是本地路径，需要检查文件是否存在
        else {
          imageUrl = item.images[0];
        }
      }

      // 获取用户信息
      const userInfo = await this.getUserInfo(item);

      // 处理标签：确保是数组格式，最多显示2个
      let displayTags = [];
      
      // 先尝试从categories获取标签
      if (item.categories && Array.isArray(item.categories)) {
        displayTags = item.categories.slice(0, 2); // 只取前2个
      } 
      // 如果categories是字符串，尝试分割
      else if (item.categories && typeof item.categories === 'string') {
        const categoriesArray = item.categories.split(',').map(cat => cat.trim());
        displayTags = categoriesArray.slice(0, 2);
      }
      // 尝试从tags获取
      else if (item.tags && Array.isArray(item.tags)) {
        displayTags = item.tags.slice(0, 2);
      }
      // 如果tags是字符串
      else if (item.tags && typeof item.tags === 'string') {
        const tagsArray = item.tags.split(',').map(tag => tag.trim());
        displayTags = tagsArray.slice(0, 2);
      }
      // 最后尝试从tag获取（单个标签）
      else if (item.tag && typeof item.tag === 'string') {
        displayTags = [item.tag];
      }

      const processedItem = {
        id: item._id || item.id,
        title: item.title,
        description: item.description,
        price: parseFloat(item.price) || 0,
        image: imageUrl,
        transactionType: that.showTransactionType(item.transactionType),
        transactionTypeRaw: item.transactionType || 'cash',
        displayTags: displayTags, // 新增：专门用于显示的标签数组
        tags: displayTags, // 为了向后兼容
        tag: displayTags.join(', '), // 为了向后兼容
        switch: item.switch,
        user: userInfo,
        expectedSwap: item.expectedSwap || '',
        createTime: that.formatTime(item.createTime),
        rawData: item
      };

      processedItems.push(processedItem);
    }

    return processedItems;
  },

  // 获取用户信息
  async getUserInfo(item) {
    try {
      // 1. 如果商品中有完整的publisherInfo，直接使用
      if (item.publisherInfo && item.publisherInfo.nickname) {
        return {
          nickname: item.publisherInfo.nickname || '用户',
          avatar: item.publisherInfo.avatar || item.publisherInfo.avatarUrl || '/images/avatar.png',
          college: item.publisherInfo.college || '未知学院',
          isVerified: item.publisherInfo.isVerified || false,
          userId: item.publisherId
        };
      }

      // 2. 尝试从缓存获取
      const userOpenid = item.publisherOpenid || item._openid;
      if (!userOpenid) {
        return this.getDefaultUserInfo();
      }

      if (this.userCache && this.userCache.has && this.userCache.has(userOpenid)) {
        return this.userCache.get(userOpenid);
      }

      // 3. 从users数据库查询 - 优化查询逻辑
      const db = wx.cloud.database();
      let userRes;
      
      // 优先使用 _openid 查询（所有用户都有这个字段）
      userRes = await db.collection('users')
        .where({ _openid: userOpenid })
        .get();
      
      // 如果没找到，再尝试用 openid 查询（兼容性）
      if (userRes.data.length === 0) {
        userRes = await db.collection('users')
          .where({ openid: userOpenid })
          .get();
      }

      if (userRes.data.length > 0) {
        const userData = userRes.data[0];
        const userInfo = {
          nickname: userData.nickname || userData.nickName || userData.name || '用户', // 修改默认值
          avatar: userData.avatar || userData.avatarUrl || '/images/avatar.png',
          college: userData.college || '未知学院',
          isVerified: userData.isVerified || false,
          userId: userData._id
        };

        // 存入缓存
        if (!this.userCache) this.userCache = new Map();
        this.userCache.set(userOpenid, userInfo);
        return userInfo;
      } else {
        return this.getDefaultUserInfo();
      }

    } catch (error) {
      console.error('获取用户信息失败:', error);
      return this.getDefaultUserInfo();
    }
  },

  // 获取默认用户信息 - 修改默认昵称
  getDefaultUserInfo() {
    return {
      nickname: '用户', // 改为"用户"而不是"上财同学"
      avatar: '/images/avatar.png',
      college: '未知学院',
      isVerified: false,
      userId: null
    };
  },

  // 显示交易类型的中文
  showTransactionType(transactionType) {
    if (transactionType === 'cash') {
      return '现金';
    } else if (transactionType === 'swap') {
      return '换物';
    } else {
      return '均可';
    }
  },

  // 加载模拟数据（备用）
  loadMockData() {
    const mockCashData = [{
        id: 1,
        title: '九成新AirPods耳机',
        price: 299,
        image: '/images/demo1.jpg',
        transactionType: '现金',
        user: {
          nickname: '学长A',
          avatar: '/images/avatar.png',
          college: '计算机学院',
          isVerified: true
        },
        description: '音质很好，几乎没用过',
        tag: ['数码产品'],
        switch: 'object',
        createTime: '2024-01-15 10:30',
        rawData: {
          transactionType: 'cash'
        }
      },
      {
        id: 2,
        title: 'Java编程思想教材',
        price: 25,
        image: '/images/demo2.jpg',
        transactionType: '现金',
        user: {
          nickname: '学姐B',
          avatar: '/images/avatar.png',
          college: '软件学院',
          isVerified: false
        },
        description: '大二课本，有详细笔记',
        tag: ['图书教材'],
        switch: 'object',
        createTime: '2024-01-14 14:20',
        rawData: {
          transactionType: 'cash'
        }
      }
    ];

    const mockSwapData = [{
      id: 4,
      title: '高数课本',
      price: 0,
      image: '/images/demo4.jpg',
      transactionType: '换物',
      user: {
        nickname: '同学D',
        avatar: '/images/avatar.png',
        college: '数学学院',
        isVerified: false
      },
      expectedSwap: '换线性代数课本',
      description: '同济版高数教材',
      tag: ['图书教材'],
      switch: 'object',
      createTime: '2024-01-13 16:45',
      rawData: {
        transactionType: 'swap'
      }
    }];

    this.setData({
      cashGoodsList: mockCashData,
      swapGoodsList: mockSwapData
    });
  },

  // 跳转到搜索页面
  goToSearch() {
    wx.navigateTo({
      url: '/pages/search/search'
    });
  },

  // 筛选商品
  filterGoods(keyword) {
    const {
      cashGoodsList,
      swapGoodsList
    } = this.data;

    const filteredCash = cashGoodsList.filter(item =>
      item.title.includes(keyword) ||
      (item.description && item.description.includes(keyword)) ||
      (item.user.nickname && item.user.nickname.includes(keyword)) ||
      (item.tag && item.tag.some(tag => tag.includes(keyword))) ||
      (item.createTime && item.createTime.includes(keyword)) ||
      (item.transactionType && item.transactionType.includes(keyword))
    );

    const filteredSwap = swapGoodsList.filter(item =>
      item.title.includes(keyword) ||
      (item.description && item.description.includes(keyword)) ||
      (item.expectedSwap && item.expectedSwap.includes(keyword)) ||
      (item.user.nickname && item.user.nickname.includes(keyword)) ||
      (item.tag && item.tag.some(tag => tag.includes(keyword))) ||
      (item.createTime && item.createTime.includes(keyword)) ||
      (item.transactionType && item.transactionType.includes(keyword))
    );

    this.setData({
      cashGoodsList: filteredCash,
      swapGoodsList: filteredSwap
    });
  },

  // 跳转到详情页
goToDetail(e) {
  const id = e.currentTarget.dataset.id;
   const { cashGoodsList, swapGoodsList } = this.data;
  const allGoods = [...cashGoodsList, ...swapGoodsList];
  const goods = allGoods.find(item => item.id === id);

  if (goods) {
    // 传递商品数据，包含完整的用户信息
      const goodsData = encodeURIComponent(JSON.stringify(goods));
      // 【关键修改】重新构建传递的数据，使用英文值
    const goodsDataToSend = {
      ...goods,
      // 使用原始英文值，而不是首页显示的中文值
      transactionType: goods.transactionTypeRaw || goods.rawData?.transactionType || 'cash',
      // 确保 user 信息正确
      user: goods.user || {},
      // 确保有 rawData
      rawData: goods.rawData || {}
    };
    
    // 调试信息
    console.log('首页显示的中文值:', goods.transactionType);
    console.log('传递的英文值:', goodsDataToSend.transactionType);
    
    const encodedGoodsData = encodeURIComponent(JSON.stringify(goodsDataToSend));

    // 同时修改下面的使用处：
    wx.navigateTo({
      url: `/pages/detail/detail?id=${id}&goodsData=${encodedGoodsData}`
    });
  }
},
// 格式化时间函数 - 使用相对时间显示
  formatTime(createTime) {
    if (!createTime) return '';
    
    let date;
    
    try {
      if (typeof createTime === 'object') {
        if (createTime.getTime && typeof createTime.getTime === 'function') {
          date = createTime;
        } else if (createTime.$date) {
          date = new Date(createTime.$date);
        }
      } else if (typeof createTime === 'string') {
        date = new Date(createTime);
      } else if (typeof createTime === 'number') {
        date = new Date(createTime);
      }
      
      if (!date || isNaN(date.getTime())) {
        return '';
      }
       const now = new Date();
      const diffTime = Math.abs(now.getTime() - date.getTime());
      const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));
      
      if (diffDays === 0) {
        // 今天
        const hours = date.getHours().toString().padStart(2, '0');
        const minutes = date.getMinutes().toString().padStart(2, '0');
        return `${hours}:${minutes}`;
      } else if (diffDays === 1) {
        return '昨天';
      } else if (diffDays < 7) {
        return `${diffDays}天前`;
      } else {
        const month = (date.getMonth() + 1).toString().padStart(2, '0');
        const day = date.getDate().toString().padStart(2, '0');
          return `${month}-${day}`;
      }
       } catch (error) {
      console.error('格式化时间出错:', error);
      return '';
       }
  },
  // 下拉刷新
  onPullDownRefresh() {
    this.loadGoodsData().finally(() => {
      wx.stopPullDownRefresh();
    });
  },

  // 上拉加载更多
  onReachBottom() {
    // 这里可以添加分页加载逻辑
    console.log('触发底部，可以加载更多数据');
  }
});