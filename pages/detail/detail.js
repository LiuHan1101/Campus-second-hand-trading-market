// pages/detail/detail.js
Page({
  data: {
    goods: { user: {
      avatar: '',
      nickname: '',
      college: '',
      openid: ''  }// 重要：必须有卖家openid
    },
    sellerRating: 5.0,  // 卖家评分
    sellerRatingStars: '★★★★★',  // 星星显示
    ratingCount: 0,  // 评价人数
    isLoadingSellerRating: false,
    isFavorite: false,
    isWish: false,
    showConfirmPopup: false,
    popupProductInfo: null,
    isLoading: true,
    publisherInfo: null ,// 添加发布者信息字段
      // 新增：用于动态调整图片容器高度
    imageHeight: 480, // 调高默认高度
    currentImageIndex: 0,
    imageHeights: [],
      // 表单数据
    selectedDate: '', // 选择的日期
    selectedTime: '', // 选择的时间
    location: '', // 交易地点
    remark: '', // 备注
    minDate: '', // 最小日期（当前日期）
    maxDate: '',// 最大日期（一年后）
    currentUserOpenid: '',
    isExchangeTransaction: false, // 新增：是否换物交易
    exchangeItem: '', // 新增：交换物品
    showExchangeItem: false, // 新增：是否显示交换物品输入框

  },

  onLoad(options) {
    console.log('详情页参数:', options);
    if (!wx.cloud) {
      console.error('请使用 2.2.3 或以上的基础库以使用云能力');
    } else {
      wx.cloud.init({
        env: 'cloud1-8gw6xrycfea6d00b', // 替换为您的云环境ID
        traceUser: true,
      });
    }
    const id = options.id;
    const type = options.type;
    const goodsData = options.goodsData;
    
    // 在任何页面中
    const app = getApp();

    // 获取信用分
    const creditScore = app.globalData.userInfo.creditScore;

    // 设置到页面data
    this.setData({
      creditScore: creditScore
    });

    // 监听信用分变化
    if (app.globalData.eventBus) {
      app.globalData.eventBus.on('creditScoreUpdated', (score) => {
        this.setData({
          creditScore: score
        });
      });
    }
   
    // 设置是否为愿望
    this.setData({
      isWish: type === 'wish'
    });
    
    // 设置日期选择范围
    const today = new Date();
    const year = today.getFullYear();
    const month = (today.getMonth() + 1).toString().padStart(2, '0');
    const day = today.getDate().toString().padStart(2, '0');
    this.setData({
      minDate: `${year}-${month}-${day}`,
      maxDate: `${year + 1}-${month}-${day}`
    });
    
    // 关键修改：优先使用传递的数据，如果数据不完整再从数据库加载
    if (goodsData) {
      // 如果有传递的完整数据，直接使用
      this.loadGoodsFromData(goodsData);
    } else if (id) {
      // 如果没有传递数据，从数据库加载
      this.loadGoodsFromDatabase(id);
    } else {
      wx.showToast({
        title: '数据加载失败',
        icon: 'none'
      });
      wx.navigateBack();
    }
    
    // 获取当前用户openid
    const userInfo = wx.getStorageSync('userInfo');
    if (userInfo && userInfo.openid) {
      this.setData({ currentUserOpenid: userInfo.openid });
    }
   
    // 检查收藏状态
    if (goodsData) {
      this.loadGoodsFromData(goodsData);
    }

    // 加载卖家评分
    this.loadSellerRating();
  },

  // ==================== 购买/换物与聊天 ====================
  // 打开聊天
  onChat() {
    try {
      const sellerOpenid = this.data.goods.publisherOpenid || this.data.goods.userOpenid || this.data.goods._openid;
      const postId = this.data.goods.id || this.data.goods._id;
      if (!sellerOpenid) {
        wx.showToast({ title: '无法获取商家信息', icon: 'none' });
        return;
      }
      const url = postId ? `/pages/chatdetail/chatdetail?postId=${postId}` : `/pages/chatdetail/chatdetail?targetUserId=${sellerOpenid}`;
      wx.navigateTo({ url });
    } catch (e) {
      console.error('打开聊天失败:', e);
      wx.showToast({ title: '无法打开聊天', icon: 'none' });
    }
  },

  // 立即购买：显示表单弹窗
  onBuy() {
    const goods = this.data.goods || {};
    this.setData({
      showConfirmPopup: true,
      showExchangeItem: false,
      popupProductInfo: {
        image: (goods.images && goods.images[0]) || '',
        title: goods.title || '商品',
        price: goods.price
      }
    });
  },

  // 发起换物：显示表单弹窗并展示交换物品输入
  onSwap() {
    const goods = this.data.goods || {};
    this.setData({
      showConfirmPopup: true,
      showExchangeItem: true,
      popupProductInfo: {
        image: (goods.images && goods.images[0]) || '',
        title: goods.title || '商品',
        price: goods.price
      }
    });
  },

  onPopupClose() { this.setData({ showConfirmPopup: false }); },
  onPopupCancel() { this.setData({ showConfirmPopup: false }); },

  onDateChange(e) { this.setData({ selectedDate: e.detail.value }); },
  onTimeChange(e) { this.setData({ selectedTime: e.detail.value }); },
  onLocationInput(e) { this.setData({ location: e.detail.value }); },
  onRemarkInput(e) { this.setData({ remark: e.detail.value }); },
  onExchangeItemInput(e) { this.setData({ exchangeItem: e.detail.value }); },

  // 确认交易：创建交易 → 发送消息 → 跳转聊天
  async onPopupConfirm() {
    try {
      const db = wx.cloud.database();
      const userInfo = wx.getStorageSync('userInfo') || {};
      const buyerOpenid = userInfo.openid || '';
      const goods = this.data.goods || {};
      const goodsId = goods.id || goods._id;
      const sellerOpenid = goods.publisherOpenid || goods.userOpenid || goods._openid;

      if (!buyerOpenid) {
        wx.showToast({ title: '请先登录', icon: 'none' });
        return;
      }
      if (!goodsId || !sellerOpenid) {
        wx.showToast({ title: '商品信息缺失', icon: 'none' });
        return;
      }
      if (buyerOpenid === sellerOpenid) {
        wx.showToast({ title: '不能购买自己商品', icon: 'none' });
        return;
      }

      const { selectedDate, selectedTime, location, remark, showExchangeItem, exchangeItem } = this.data;
      if (!selectedDate || !selectedTime) {
        wx.showToast({ title: '请选择交易时间', icon: 'none' });
        return;
      }
      if (!location || !location.trim()) {
        wx.showToast({ title: '请输入交易地点', icon: 'none' });
        return;
      }

      const transactionTime = new Date(`${selectedDate} ${selectedTime}`).toISOString();
      const fullRemark = showExchangeItem && exchangeItem ? `【换物】${exchangeItem}；${remark || ''}` : (remark || '');

      wx.showLoading({ title: '创建交易...' });
      // 1) 云函数：创建交易
      const createRes = await wx.cloud.callFunction({
        name: 'createTransaction1',
        data: {
          goodsId,
          transactionTime,
          transactionLocation: location,
          remark: fullRemark
        },
        timeout: 20000
      });
      const transactionId = createRes?.result?.data?.transactionId || '';
      wx.hideLoading();

      if (!createRes?.result || createRes.result.code !== 200 || !transactionId) {
        wx.showToast({ title: createRes?.result?.message || '创建交易失败', icon: 'none' });
        return;
      }

      // 2) 给卖家发一条系统消息，携带 postId + transactionId
      const summary = `下单信息：时间 ${selectedDate} ${selectedTime}；地点 ${location}${fullRemark ? `；备注 ${fullRemark}` : ''}`;
      try {
        // 与现行规范一致：chatId 为双方 openid 按字典序排序后用下划线拼接
        const chatId = [buyerOpenid, sellerOpenid].sort().join('_');
        const sendRes = await wx.cloud.callFunction({
          name: 'sendMessage',
          data: {
            senderId: buyerOpenid,
            receiverId: sellerOpenid,
            type: 'text',
            content: summary,
            postId: goodsId,
            transactionId,
            chatId
          }
        });
        console.log('发送下单消息云函数返回:', sendRes);
        const ok = !!(sendRes && sendRes.result && sendRes.result.success);
        if (!ok) {
          const msg = (sendRes && sendRes.result && (sendRes.result.message || sendRes.result.error)) || '消息发送失败';
          console.warn('下单消息未写入:', msg);
          wx.showToast({ title: '消息未写入: ' + msg, icon: 'none' });
        }
      } catch (e) {
        console.warn('发送下单消息失败(忽略):', e);
        wx.showToast({ title: '消息发送异常', icon: 'none' });
      }

      // 3) 跳转聊天，携带 chatId 与对端 userId，确保聊天页首屏直接用会话维度加载
      const jumpChatId = [buyerOpenid, sellerOpenid].sort().join('_');
      const url = `/pages/chatdetail/chatdetail?postId=${goodsId}&chatId=${encodeURIComponent(jumpChatId)}&userId=${encodeURIComponent(sellerOpenid)}`;
      wx.navigateTo({ url });

      // 关闭弹窗
      this.setData({ showConfirmPopup: false });
    } catch (error) {
      wx.hideLoading();
      console.error('确认交易失败:', error);
      wx.showToast({ title: '操作失败', icon: 'none' });
    }
  },

// 加载卖家评分
async loadSellerRating() {
  console.log('开始加载卖家评分');
  
  try {
    // 获取卖家openid
    const sellerOpenid = this.data.goods.publisherOpenid || 
                        this.data.goods.userOpenid || 
                        this.data.goods._openid;
    
    if (!sellerOpenid) {
      console.log('无法获取卖家openid');
      this.setDefaultRating();
      return;
    }
    
    console.log('调用云函数，卖家openid:', sellerOpenid);
    
    // 调用云函数
    const res = await wx.cloud.callFunction({
      name: 'getSellerRating',
      data: {
        sellerOpenid: sellerOpenid
      }
    });
    
    console.log('云函数返回完整结果:', res);
    
    if (res && res.result) {
      const result = res.result;
      
      if (result.success) {
        // 成功获取评分
        const averageRating = result.averageRating || 4.8;
        const ratingCount = result.ratingCount || 0;
        
        console.log('获取评分成功:', {
          平均分: averageRating,
          评价数量: ratingCount,
          信用分: result.creditScore,
          信用等级: result.creditLevel
        });
        
        this.setData({
          sellerRating: averageRating,
          ratingCount: ratingCount,
          sellerRatingStars: this.generateStars(averageRating),
          // 可选：保存其他信息
          sellerCreditScore: result.creditScore,
          sellerCreditLevel: result.creditLevel
        });
        
      } else {
        console.log('云函数返回失败:', result.message);
        this.setDefaultRating();
      }
      
    } else {
      console.log('云函数调用失败，返回结构异常');
      this.setDefaultRating();
    }
    
  } catch (error) {
    console.error('调用云函数失败:', error);
    this.setDefaultRating();
  }
},
// 从传递的数据加载商品
async loadGoodsFromData(goodsData) {
  try {
    const data = JSON.parse(decodeURIComponent(goodsData));
    const goods = this.processGoodsData(data);
    
    // 先设置商品数据
    this.setData({ 
      goods,
      isLoading: false
    });
    
    // 延迟更新浏览次数（确保商品数据已设置）
    setTimeout(() => {
      this.updateViewCount(goods.id);
    }, 100);
    
    this.checkFavoriteStatus(goods.id);
    this.loadPublisherInfo(goods);
    this.loadSellerRating();
    
  } catch (error) {
    console.error('解析商品数据失败:', error);
    this.setData({ isLoading: false });
  }
},

// 从数据库加载商品
async loadGoodsFromDatabase(id) {
  try {
    this.setData({ isLoading: true });
    
    const db = wx.cloud.database();
    const result = await db.collection('POST').doc(id).get();
    const goods = this.processGoodsData(result.data);
    
    // 先设置商品数据
    this.setData({ 
      goods,
      isLoading: false
    });
    
    // 延迟更新浏览次数
    setTimeout(() => {
      this.updateViewCount(id);
    }, 100);
    
    this.checkFavoriteStatus(id);
    await this.loadPublisherInfo(goods);
    this.loadSellerRating();
    
  } catch (error) {
    console.error('加载商品详情失败:', error);
    this.setData({ isLoading: false });
  }
},

// 增强更新浏览次数方法
async updateViewCount(goodsId) {
  try {
    if (!goodsId) {
      console.log('商品ID为空，跳过更新浏览次数');
      return;
    }
    
    console.log('开始更新商品浏览次数，商品ID:', goodsId);
    
    const result = await wx.cloud.callFunction({
      name: 'updateViewCount',
      data: {
        postId: goodsId
      }
    });
    
    console.log('更新浏览次数云函数返回:', result);
    
    if (result && result.result && result.result.success) {
      console.log('浏览次数更新成功，新次数:', result.result.viewCount);
      
      // 强制更新页面显示
      const goods = this.data.goods;
      if (goods) {
        this.setData({
          'goods.viewCount': result.result.viewCount
        });
      }
    } else {
      console.warn('更新浏览次数失败:', result?.result?.message || '未知错误');
    }
  } catch (error) {
    console.error('更新浏览次数时发生错误:', error);
  }
},


//----------------详情页评分绑定------------------------
// 加载发布者信息
async loadPublisherInfo(goods) {
  try {
    // 如果商品数据中已经有完整的publisherInfo，直接使用
    if (goods.publisherInfo && goods.publisherInfo.nickname) {
      console.log('使用商品中的发布者信息:', goods.publisherInfo);
      
      this.setData({
        publisherInfo: {
          ...goods.publisherInfo,
          nickname: goods.publisherInfo.nickname || '上财同学',
          avatar: goods.publisherInfo.avatar || goods.publisherInfo.avatarUrl || '/images/avatar.png',
          college: goods.publisherInfo.college || '未知学院',
          isVerified: goods.publisherInfo.isVerified || false
        }
      });
      return;
    }
      // 如果商品有publisherOpenid或userOpenid，从users数据库查询最新信息
      const publisherOpenid = goods.publisherOpenid || goods.userOpenid;
      if (publisherOpenid) {
        console.log('从users数据库查询发布者信息，openid:', publisherOpenid);
        
        const db = wx.cloud.database();
        const userRes = await db.collection('users')
          .where({ openid: publisherOpenid })
          .get();
        
        if (userRes.data.length > 0) {
          const userData = userRes.data[0];
          console.log('从数据库获取的发布者信息:', userData);
          
          const publisherInfo = {
            nickname: userData.nickname || userData.nickName || '上财同学',
            avatar: userData.avatar || userData.avatarUrl || '/images/avatar.png',
            college: userData.college || '未知学院',
            isVerified: userData.isVerified || false,
            openid: publisherOpenid,
            userId: userData._id,
            studentId: userData.studentId || '',
            phone: userData.phone || '',
            gender: userData.gender || 0,
            bio: userData.bio || ''
          };
          
          this.setData({ publisherInfo });
          
          // 可选：更新商品中的发布者信息（异步）
          this.updateGoodsPublisherInfo(goods.id, publisherInfo);
          
        } else {
          this.setDefaultPublisherInfo();
        }
      } else if (goods._openid) {
        console.log('使用_openid查询发布者:', goods._openid);
        await this.loadUserByOpenid(goods._openid);
      } else {
        this.setDefaultPublisherInfo();
      }
      
  } catch (error) {
    console.error('加载发布者信息失败:', error);
    this.setDefaultPublisherInfo();
  }
},


// ★★★ 新增：生成星星显示（和credit-center.js中的renderStars类似） ★★★
// 生成星星显示
generateStars(score) {
  const numScore = parseFloat(score);
  if (isNaN(numScore)) return '★★★★★';
  
  // 确保在0-5之间
  const clampedScore = Math.max(0, Math.min(5, numScore));
  
  // 计算星星
  const fullStars = Math.floor(clampedScore);
  const hasHalfStar = (clampedScore % 1 >= 0.3 && clampedScore % 1 < 0.8);
  const emptyStars = 5 - fullStars - (hasHalfStar ? 1 : 0);
  
  return '★'.repeat(fullStars) + 
         (hasHalfStar ? '☆' : '') + 
         '☆'.repeat(emptyStars);
},

// ★★★ 新增：设置默认发布者信息时也设置默认评分 ★★★
setDefaultPublisherInfo() {
  const defaultRating = 5.0;
  const defaultStars = this.generateStars(defaultRating);
  
  this.setData({
    publisherInfo: {
      nickname: '上财同学',
      avatar: '/images/avatar.png',
      college: '未知学院',
      isVerified: false,
      ratingScore: defaultRating,
      ratingCount: 0,
      ratingStars: defaultStars
    },
    // ★★★ 同时更新页面级的评分数据 ★★★
    sellerRating: defaultRating,
    ratingCount: 0,
    sellerRatingStars: defaultStars
  });
},


// ★★★ 跳转到信用中心 ★★★
goToCreditCenter() {
  const sellerOpenid = this.data.goods.publisherOpenid || 
                      this.data.goods.userOpenid || 
                      this.data.goods._openid;
  
  if (!sellerOpenid) {
    wx.showToast({
      title: '无法获取卖家信息',
      icon: 'none'
    });
    return;
  }
  
  // 获取当前用户openid
  const currentUserInfo = wx.getStorageSync('userInfo');
  const currentOpenid = currentUserInfo?.openid;
  
  console.log('卖家openid:', sellerOpenid, '当前用户openid:', currentOpenid);
  
  // 判断是否是查看自己的信用
  const isCurrentUser = currentOpenid && (currentOpenid === sellerOpenid);
  
  if (isCurrentUser) {
    // 查看自己的信用中心
    wx.navigateTo({
      url: '/pages/me/credit-center/credit-center',
      fail: (err) => {
        console.error('跳转到信用中心失败:', err);
        wx.showToast({
          title: '跳转失败',
          icon: 'none'
        });
      }
    });
  } else {
    // 查看他人的信用中心（需要创建新页面或修改现有页面）
    wx.navigateTo({
      url: `/pages/others/credit-center/credit-center?sellerOpenid=${sellerOpenid}&nickname=${encodeURIComponent(this.data.publisherInfo.nickname || '')}`,
      fail: (err) => {
        console.error('跳转失败:', err);
        // 如果没有他人信用中心页面，跳转到自己的信用中心
        wx.navigateTo({
          url: '/pages/me/credit-center/credit-center'
        });
      }
    });
  }
},
//----------------详情页评分绑定------------------------




  // 通过openid查询用户
  async loadUserByOpenid(openid) {
    try {
      const db = wx.cloud.database();
      let userRes;
      
      // 修复：优先使用 _openid 查询
      userRes = await db.collection('users')
        .where({ _openid: openid })
        .get();
      
      // 如果没找到，再尝试用 openid 查询
      if (userRes.data.length === 0) {
        userRes = await db.collection('users')
          .where({ openid: openid })
          .get();
      }
      
      if (userRes.data.length > 0) {
        const userData = userRes.data[0];
        const publisherInfo = {
          nickname: userData.nickname || userData.nickName || '上财同学',
          avatar: userData.avatar || userData.avatarUrl || '/images/avatar.png',
          college: userData.college || '未知学院',
          isVerified: userData.isVerified || false,
          openid: openid,
          userId: userData._id
        };
        
        this.setData({ publisherInfo });
      } else {
        this.setDefaultPublisherInfo();
      }
    } catch (error) {
      console.error('通过openid查询用户失败:', error);
      this.setDefaultPublisherInfo();
    }
  },

  // 设置默认发布者信息
  setDefaultPublisherInfo() {
    this.setData({
      publisherInfo: {
        nickname: '上财同学',
        avatar: '/images/avatar.png',
        college: '未知学院',
        isVerified: false
      }
    });
  },

  // 更新商品中的发布者信息（异步）
  async updateGoodsPublisherInfo(goodsId, publisherInfo) {
    try {
      const db = wx.cloud.database();
      await db.collection('POST').doc(goodsId).update({
        data: {
          'publisherInfo.nickname': publisherInfo.nickname,
          'publisherInfo.avatar': publisherInfo.avatar,
          'publisherInfo.college': publisherInfo.college,
          'publisherInfo.isVerified': publisherInfo.isVerified,
          updateTime: db.serverDate()
        }
      });
      console.log('商品发布者信息已更新');
    } catch (error) {
      console.error('更新商品发布者信息失败:', error);
      // 不显示错误，不影响主要功能
    }
  },

  // 时间格式化函数 - 支持各种格式
  formatPublishTime(timeData) {
    console.log('=== 时间格式化开始 ===');
    console.log('输入时间数据:', timeData, '类型:', typeof timeData);
    
    if (!timeData) {
      console.log('时间数据为空');
      return '未知时间';
    }
    
    let date;
    
    try {
      // 1. 小程序云开发 Date 类型
      if (typeof timeData === 'object' && timeData.$date) {
        console.log('检测到小程序云开发 Date 类型');
        date = new Date(timeData.$date);
      }
      // 2. Firestore Timestamp 类型
      else if (typeof timeData === 'object' && (timeData.seconds || timeData._seconds)) {
        const seconds = timeData.seconds || timeData._seconds;
        console.log('检测到 Firestore Timestamp 类型');
        date = new Date(seconds * 1000);
      }
      // 3. Date 对象
      else if (timeData instanceof Date) {
        console.log('检测到 Date 对象');
        date = timeData;
      }
      // 4. 字符串时间
      else if (typeof timeData === 'string') {
        console.log('检测到字符串时间:', timeData);
        
        // 先尝试直接解析
        date = new Date(timeData);
        
        // 如果解析失败，尝试其他格式
        if (isNaN(date.getTime())) {
          console.log('直接解析失败，尝试其他格式');
          
          // 如果是"00:01"这种格式（首页的相对时间）
          if (/^\d{2}:\d{2}$/.test(timeData.trim())) {
            console.log('检测到首页的相对时间格式');
            const now = new Date();
            const [hours, minutes] = timeData.split(':').map(Number);
            date = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hours, minutes);
          }
          // 尝试 ISO 格式
          else if (timeData.includes('T')) {
            date = new Date(timeData);
          }
        }
      }
      // 5. 数字时间戳
      else if (typeof timeData === 'number') {
        console.log('检测到数字时间戳');
        // 判断是毫秒还是秒
        if (timeData > 1000000000000) {
          date = new Date(timeData); // 毫秒
        } else {
          date = new Date(timeData * 1000); // 秒
        }
      }
      
      console.log('解析后的 Date 对象:', date);
      
      if (!date || isNaN(date.getTime())) {
        console.log('时间解析失败');
        return '未知时间';
      }
      
      // 格式化输出：YYYY年MM月DD日 HH:MM
      const year = date.getFullYear();
      const month = (date.getMonth() + 1).toString().padStart(2, '0');
      const day = date.getDate().toString().padStart(2, '0');
      const hours = date.getHours().toString().padStart(2, '0');
      const minutes = date.getMinutes().toString().padStart(2, '0');
      
      const result = `${year}年${month}月${day}日 ${hours}:${minutes}`;
      console.log('格式化结果:', result);
      console.log('=== 时间格式化结束 ===');
      
      return result;
      
    } catch (error) {
      console.error('时间格式化错误:', error);
      return '未知时间';
    }
  },

   // 处理商品数据
  processGoodsData(data) {
    console.log('=== 处理商品数据开始 ===');
    console.log('原始数据:', data);
    
    // 特别检查时间字段
    console.log('时间字段检查:');
    console.log('createTime:', data.createTime, '类型:', typeof data.createTime);
    console.log('createdAt:', data.createdAt, '类型:', typeof data.createdAt);
    console.log('timestamp:', data.timestamp, '类型:', typeof data.timestamp);
    
    // 处理图片
    let images = [];
    if (data.images && Array.isArray(data.images)) {
      images = data.images.map(img => {
        if (typeof img === 'string') {
          return img;
        } else if (typeof img === 'object' && img !== null) {
          return img.url || img.fileID || img.src || img.path || '';
        }
        return '';
      }).filter(url => url && typeof url === 'string' && url.trim() !== '');
    }
    
    // 检查其他图片字段
    if (images.length === 0 && data.image) {
      if (typeof data.image === 'string') {
        images = [data.image];
      } else if (typeof data.image === 'object' && data.image.url) {
        images = [data.image.url];
      }
    }
    
    console.log('处理后的图片:', images);
    
    // 处理价格
    let displayPrice = '';
    if (data.transactionType === 'swap') {
      displayPrice = '';
    } else {
      displayPrice = parseFloat(data.price) || 0;
    }
    
    // 处理标签
    let tags = [];
    // 1. 首先添加类型标签
  const isWish = data.switch === 'wish' || data.status === 'wishing' || this.data.isWish;
  const typeTag = isWish ? '许愿' : '商品';
  tags.push(typeTag);
  
  // 2. 添加分类标签
    if (data.categories && Array.isArray(data.categories)) {
      tags = [...tags, ...data.categories];
    }
    if (data.customTags && Array.isArray(data.customTags)) {
      tags = [...tags, ...data.customTags];
    }
    if (data.tag && Array.isArray(data.tag)) {
      tags = [...tags, ...data.tag];
    } else if (data.tag && typeof data.tag === 'string') {
      tags.push(data.tag);
    }
    
    // 去重
    tags = [...new Set(tags.filter(tag => tag && tag.trim() !== ''))];
    
    // 初始化图片数据
    this.initImageData(images);
    
    // 处理时间 - 关键修改：使用 formatPublishTime 函数
    let publishTime = '未知时间';
    
    // 优先尝试 createTime 字段
    if (data.createTime) {
      publishTime = this.formatPublishTime(data.createTime);
    }
    // 如果失败，尝试其他字段
    else if (data.createdAt) {
      publishTime = this.formatPublishTime(data.createdAt);
    }
    else if (data.timestamp) {
      publishTime = this.formatPublishTime(data.timestamp);
    }
    
    console.log('格式化后的时间:', publishTime);
    console.log('=== 处理商品数据结束 ===');

  
// 处理用户信息（修复逻辑，不再只检查data.user）
let userInfo = {
  nickname: '上财同学', // 修改默认值为"上财同学"
  avatar: '/images/avatar.png',
  college: '未知学院',
  isVerified: false
};

// 关键修改：优先检查userInfo字段（object和wish都使用这个字段）
if (data.userInfo && typeof data.userInfo === 'object') {
  console.log('使用 userInfo 字段，商品类型:', data.switch);
  userInfo = {
    nickname: data.userInfo.nickname || data.userInfo.nickName || userInfo.nickname,
    avatar: data.userInfo.avatar || data.userInfo.avatarUrl || userInfo.avatar,
    college: data.userInfo.college || userInfo.college,
    isVerified: data.userInfo.isVerified || false
  };
}
// 兼容旧数据格式（检查user字段）
else if (data.user && typeof data.user === 'object') {
  console.log('使用 user 字段（旧数据格式），商品类型:', data.switch);
  userInfo = {
    nickname: data.user.nickname || data.user.nickName || userInfo.nickname,
    avatar: data.user.avatar || data.user.avatarUrl || userInfo.avatar,
    college: data.user.college || userInfo.college,
    isVerified: data.user.isVerified || false
  };
}
// 如果有单独的nickname字段
else if (data.nickname) {
  console.log('使用 nickname 字段（旧数据），商品类型:', data.switch);
  userInfo.nickname = data.nickname;
  if (data.avatar) userInfo.avatar = data.avatar;
  if (data.college) userInfo.college = data.college;
}

console.log('最终用户信息:', userInfo);
    
    // 提取发布者信息
    const publisherInfo = data.publisherInfo || {
      nickname: userInfo.nickname,
      avatar: userInfo.avatar,
      college: userInfo.college
    };

    // 如果传入的是从列表页处理过的 goodsData，原始文档可能在 data.rawData
    const raw = data.rawData || null;
    // 优先从多种可能的位置提取发布者 openid
    const extractedPublisherOpenid = data.publisherOpenid || data._openid || (raw && (raw.publisherOpenid || raw._openid)) || '';

    return {
      id: data._id || data.id || Date.now().toString(),
      title: data.title || '未知商品',
      description: data.description || '暂无描述',
      price: parseFloat(data.price) || 0,
      priceRange: data.priceRange || '',
      images: images,
      transactionType: data.transactionType || 'cash',
      tags: tags,
      formattedPublishTime: publishTime, 
      expectedSwap: data.expectedSwap || '',
      viewCount: data.viewCount || 0,
      createTime: data.createTime || '',
      switch: data.switch || 'object',
      user: userInfo,
      // 添加发布者相关字段
      publisherOpenid: extractedPublisherOpenid,
      publisherInfo: publisherInfo,
      _openid: data._openid || (raw && raw._openid) || '',
      // 保留原始数据以便后续回退查找
      rawData: raw
    };
  },

  // 初始化图片数据 - 也调高默认高度
  initImageData(images) {
    if (!images || !Array.isArray(images)) {
      return;
    }
    
    // 设置一个更高的默认高度
    const defaultHeight = 520; 
    
    // 初始化图片高度数组
    const imageHeights = images.map(() => defaultHeight);
    
    this.setData({
      imageHeights,
      imageHeight: defaultHeight
    });
  },

// 图片加载完成事件 - 调高显示高度
onImageLoad(e) {
  const index = e.currentTarget.dataset.index;
  const { width, height } = e.detail;
  
  console.log(`图片 ${index} 加载完成，尺寸: ${width}x${height}，宽高比: ${(width/height).toFixed(2)}`);
  
  if (width === 0 || height === 0) {
    console.error('图片尺寸为0，加载可能有问题');
    return;
  }
  
  // 获取系统信息
  const systemInfo = wx.getSystemInfoSync();
  const screenWidth = systemInfo.windowWidth;
  
  // 计算图片原始显示高度（像素） - widthFix模式下的实际高度
  const pixelHeight = (screenWidth / width) * height;
  
  // 转换为rpx
  const pxToRpx = 750 / screenWidth;
  const originalHeightRpx = Math.round(pixelHeight * pxToRpx);
  
  console.log(`widthFix模式下原始高度: ${originalHeightRpx}rpx`);
  
  // 根据宽高比设置理想显示高度 
  const ratio = width / height;
  let idealHeightRpx;
  
  // 设置各种比例图片的理想显示高度
  if (ratio > 2.5) {
    // 极宽图片：显示更多内容
    idealHeightRpx = 580; 
  } else if (ratio > 1.8) {
    // 很宽的图片（16:9）
    idealHeightRpx = 560;
  } else if (ratio > 1.3) {
    // 宽屏图片（4:3）
    idealHeightRpx = 540; 
  } else if (ratio >= 0.9 && ratio <= 1.1) {
    // 正方形图片
    idealHeightRpx = 480; 
  } else if (ratio >= 0.6 && ratio < 0.9) {
    // 竖版接近正方形
    idealHeightRpx = 560;
  } else if (ratio < 0.6) {
    // 很竖的图片
    idealHeightRpx = 640; 
  } else {
    idealHeightRpx = 520; 
  }
  
  // 现在，我们使用widthFix模式，所以图片会完整显示
  // 但我们通过控制容器高度来"裁剪"图片
  let displayHeightRpx;
  
  if (originalHeightRpx > idealHeightRpx) {
    // 如果原始高度大于理想高度，使用理想高度（相当于从上下裁剪）
    displayHeightRpx = idealHeightRpx;
    const cropAmount = originalHeightRpx - idealHeightRpx;
    console.log(`模拟上下均匀裁剪: 原始${originalHeightRpx}rpx -> 显示${idealHeightRpx}rpx，裁剪${cropAmount}rpx（上下各${cropAmount/2}rpx）`);
  } else {
    // 如果原始高度小于理想高度，使用原始高度（完整显示）
    displayHeightRpx = originalHeightRpx;
    console.log(`无需裁剪，完整显示: ${originalHeightRpx}rpx`);
  }
  
  // 确保高度在合理范围内（提高上限）
  displayHeightRpx = Math.max(400, Math.min(displayHeightRpx, 700)); // 最小从350调到400，最大从650调到700
  
  console.log(`最终显示高度: ${displayHeightRpx}rpx (宽高比: ${ratio.toFixed(2)})`);
  
  // 更新图片高度数组
  const { imageHeights } = this.data;
  const newImageHeights = [...imageHeights];
  newImageHeights[index] = displayHeightRpx;
  
  // 如果当前显示的就是这张图片，更新图片容器高度
  if (index === this.data.currentImageIndex) {
    this.setData({
      imageHeight: displayHeightRpx
    });
  }
  
  this.setData({
    imageHeights: newImageHeights
  });
},

// 图片加载失败处理
onImageError(e) {
  const index = e.currentTarget.dataset.index;
  console.error(`图片 ${index} 加载失败`);
  
  const { imageHeights } = this.data;
  const newImageHeights = [...imageHeights];
  newImageHeights[index] = 400;
  
  this.setData({
    imageHeights: newImageHeights
  });
  
  if (index === this.data.currentImageIndex) {
    this.setData({
      imageHeight: 400
    });
  }
},

// Swiper切换事件
onSwiperChange(e) {
  const current = e.detail.current;
  const { imageHeights } = this.data;
  
  this.setData({
    currentImageIndex: current
  });
  
  // 如果有计算过的高度，更新图片容器高度
  if (imageHeights[current] && imageHeights[current] !== 480) {
    this.setData({
      imageHeight: imageHeights[current]
    });
  } else {
    // 使用默认高度
    this.setData({
      imageHeight: 480
    });
  }
},

// 点击图片预览
onPreviewImage(e) {
  const index = e.currentTarget.dataset.index;
  const { goods } = this.data;
  
  if (!goods || !goods.images || goods.images.length === 0) {
    return;
  }
  
  // 使用微信小程序的图片预览API
  wx.previewImage({
    current: goods.images[index],
    urls: goods.images,
    fail: (err) => {
      console.error('图片预览失败:', err);
    }
  });
},

 // 检查收藏状态
 async checkFavoriteStatus(goodsId) {
  try {
    const { currentUserOpenid } = this.data;
    
    // 如果用户未登录，使用本地存储
    if (!currentUserOpenid) {
      const favorites = wx.getStorageSync('favorites') || [];
      const isFavorite = favorites.includes(goodsId);
      this.setData({ isFavorite });
      return;
    }
    
    // 查询数据库收藏状态
    const db = wx.cloud.database();
    const result = await db.collection('favorites')
      .where({
        userId: currentUserOpenid,
        postId: goodsId
      })
      .count();
    
    this.setData({ isFavorite: result.total > 0 });
  } catch (error) {
    console.error('检查收藏状态失败:', error);
    // 失败时回退到本地存储
    const favorites = wx.getStorageSync('favorites') || [];
    const isFavorite = favorites.includes(goodsId);
    this.setData({ isFavorite });
  }
},

// 切换收藏方法
async onToggleFavorite() {
  const { goods, isFavorite, currentUserOpenid } = this.data;
  
  // 用户未登录情况
  if (!currentUserOpenid) {
    const favorites = wx.getStorageSync('favorites') || [];
    let newFavorites;
    
    if (isFavorite) {
      newFavorites = favorites.filter(id => id !== goods.id);
     
    } else {
      newFavorites = [...favorites, goods.id];
      
    }
    
    wx.setStorageSync('favorites', newFavorites);
    this.setData({ isFavorite: !isFavorite });
    return;
  }
  
  // 用户已登录，操作数据库
  try {
    const db = wx.cloud.database();
    
    if (isFavorite) {
      // 取消收藏
      await this.removeFavoriteFromDB(goods.id);
    } else {
      // 添加收藏
      await this.addFavoriteToDB(goods.id);
    }
  } catch (error) {
    console.error('操作收藏失败:', error);
    wx.showToast({
      title: '操作失败，请重试',
      icon: 'none'
    });
  }
},

  // 查看发布者详情 - 修复跳转逻辑
  onViewPublisherDetail() {
    const { publisherInfo, goods } = this.data;
    
    // 先检查发布者信息是否完整；如果没有 userId/openid，则尝试使用商品中的 _openid 作为回退
    if (!publisherInfo) {
      wx.showToast({
        title: '用户信息不完整',
        icon: 'none'
      });
      return;
    }

    // 获取当前用户的openid和userInfo
    const currentOpenid = wx.getStorageSync('openid');
    const currentUserInfo = wx.getStorageSync('userInfo') || {};
    
    // 判断是否是查看自己的主页
    // 比较方式：openid或userId（优先使用userId）
    let isCurrentUser = false;
    
    // 修复：优先比较 _openid，因为新用户可能只有 _openid
    if (currentOpenid) {
      // 尝试多种方式比较
      if (publisherInfo.userId && currentUserInfo._id) {
        isCurrentUser = currentUserInfo._id === publisherInfo.userId;
      } else if (currentOpenid && goods._openid) {
        isCurrentUser = currentOpenid === goods._openid;
      } else if (currentOpenid && publisherInfo.openid) {
        isCurrentUser = currentOpenid === publisherInfo.openid;
      }
    }
    
    console.log('发布者信息:', publisherInfo);
    console.log('当前用户信息:', { openid: currentOpenid, userId: currentUserInfo._id });
    console.log('是否是当前用户:', isCurrentUser);
    
    if (isCurrentUser) {
      // 如果是当前用户的发布，不跳转（只做提示或静默处理）
      console.log('发布者为当前用户，取消跳转');
      wx.showToast({
        title: '这是您发布的商品',
        icon: 'none',
        duration: 1200
      });
      return;
    } else {
      // 查看他人主页，优先使用 userId
      if (publisherInfo.userId) {
        console.log('跳转到他人个人主页，userId:', publisherInfo.userId);
        const encodedNickname = encodeURIComponent(publisherInfo.nickname || '');
        wx.navigateTo({
          url: `/pages/me/profile/profile?userId=${publisherInfo.userId}&nickname=${encodedNickname}`,
          fail: (err) => {
            console.error('跳转失败:', err);
            // 如果跳转失败，尝试通过 openid 查询
            if (publisherInfo.openid) {
              this.navigateByOpenid(publisherInfo.openid);
            } else {
              wx.showToast({
                title: '跳转失败',
                icon: 'none'
              });
            }
          }
        });
      } else if (publisherInfo.openid) {
        // 如果没有userId但有openid，尝试通过openid查询用户
        console.log('通过openid查询用户:', publisherInfo.openid);
        this.navigateByOpenid(publisherInfo.openid);
      } else {
        // 尝试使用商品中的 _openid
        const fallbackOpenid = (goods && (goods.publisherOpenid || goods._openid))
          || (goods && goods.rawData && (goods.rawData.publisherOpenid || goods.rawData._openid));
        
        if (fallbackOpenid) {
          console.log('使用商品中的openid作为回退:', fallbackOpenid);
          this.navigateByOpenid(fallbackOpenid);
        } else {
          wx.showToast({
            title: '无法获取用户信息',
            icon: 'none'
          });
        }
      }
    }
  },

 // 通过openid跳转到用户主页
  async navigateByOpenid(openid) {
    try {
      wx.showLoading({
        title: '加载中...',
        mask: true
      });
      
      const db = wx.cloud.database();
      let userRes;
      
      // 修复：优先使用 _openid 查询
      userRes = await db.collection('users')
        .where({ _openid: openid })
        .get();
      
      // 如果没找到，再尝试用 openid 查询
      if (userRes.data.length === 0) {
        userRes = await db.collection('users')
          .where({ openid: openid })
          .get();
      }
      
      wx.hideLoading();
      
      if (userRes.data.length > 0) {
        const userData = userRes.data[0];
        console.log('通过openid查询到的用户:', userData);
        
        const encodedNickname = encodeURIComponent(userData.nickname || userData.nickName || '上财同学');
        wx.navigateTo({
          url: `/pages/me/profile/profile?userId=${userData._id}&nickname=${encodedNickname}`,
          fail: (err) => {
            console.error('跳转失败:', err);
            wx.showToast({
              title: '跳转失败',
              icon: 'none'
            });
          }
        });
      } else {
        wx.showToast({
          title: '用户不存在',
          icon: 'none'
        });
      }
    } catch (error) {
      wx.hideLoading();
      console.error('通过openid查询用户失败:', error);
      wx.showToast({
        title: '加载用户信息失败',
        icon: 'none'
      });
    }
  },

  onChat(transactionConfirmMsg) { // 新增可选参数：交易确认消息
    const { goods, publisherInfo } = this.data;
    
    // 构建基础聊天参数
    const chatData = {
      postId: goods.id,
      postTitle: goods.title,
      // 强制使用 openid 作为发布者标识，只取 openid 系列字段
      publisherId: (
        publisherInfo?.openid || goods.publisherOpenid || goods._openid || ''
      ),
      publisherName: publisherInfo?.nickname || goods.publisherName || '发布者'
    };
  
    // 🌟 如果有交易确认消息，追加到 chatData 中
    if (transactionConfirmMsg) {
      chatData.initialMessage = transactionConfirmMsg; // 透传消息
      chatData.isTransactionConfirm = true; // 标记交易确认类型
    }
    
    wx.navigateTo({
      url: `/pages/chatdetail/chatdetail?chatData=${encodeURIComponent(JSON.stringify(chatData))}`
    });
    // 旧的 goToChat(sellerId, postId) 逻辑不再使用，避免传递 users._id
  },

// 弹窗交换物品输入 - 新增方法
onExchangeItemInput(e) {
  this.setData({
    exchangeItem: e.detail.value
  });
},

// 弹窗日期选择
onDateChange(e) {
  console.log('日期选择:', e.detail.value);
  this.setData({
    selectedDate: e.detail.value
  });
},

// 弹窗时间选择
onTimeChange(e) {
  console.log('时间选择:', e.detail.value);
  this.setData({
    selectedTime: e.detail.value
  });
},

// 地点输入
onLocationInput(e) {
  const location = e.detail.value;
  this.setData({
    location: location
  });
},

  // 弹窗备注输入
  onRemarkInput(e) {
    this.setData({
      remark: e.detail.value
    });
  },


// 显示确认弹窗
showConfirmPopup(goods) {
  // 检查是否是换物交易
  const isExchangeTransaction = this.data.isExchangeTransaction || 
                                goods.transactionType === 'exchange' || 
                                goods.transactionType === '换物' ||
                                goods.transactionType === 'swap';
  
  // 根据交易类型设置商品信息显示
  let productInfo = {
    image: goods.images && goods.images.length > 0 ? goods.images[0] : '/images/default.png',
    title: goods.title,
    price: goods.price
  };
  
  // 如果是换物交易，不显示价格，显示"换物交易"
  if (isExchangeTransaction) {
    productInfo.price = ''; // 清空价格
    productInfo.isExchange = true; // 添加换物标识
  }
  
  let popupConfig = {
    showConfirmPopup: true,
    popupProductInfo: productInfo,
    // 新增字段
    showExchangeItem: isExchangeTransaction,
    exchangeItem: '',
    selectedDate: '',
    selectedTime: '',
    location: '',
    remark: ''
  };

  this.setData(popupConfig);
},

  
// 弹窗确认事件
onPopupConfirm(e) {
  const { 
    selectedDate, 
    selectedTime, 
    location, 
    remark, 
    popupProductInfo,
    exchangeItem,
    showExchangeItem
  } = this.data;
  
  // 验证必填字段
  if (!selectedDate || !selectedTime) {
    wx.showToast({
      title: '请选择交易时间',
      icon: 'none'
    });
    return;
  }
  
  if (!location || location.trim() === '') {
    wx.showToast({
      title: '请输入交易地点',
      icon: 'none'
    });
    return;
  }
  
  // 如果是换物交易，需要验证交换物品
  if (showExchangeItem && (!exchangeItem || exchangeItem.trim() === '')) {
    wx.showToast({
      title: '请输入交换物品',
      icon: 'none'
    });
    return;
  }
  
  const transactionInfo = {
    goodsId: this.data.goods.id,
    goodsTitle: this.data.goods.title,
    time: `${selectedDate} ${selectedTime}`,
    location: location.trim(),
    remark: remark.trim(),
    timestamp: new Date(),
    status: 'pending'
  };
  
  // 如果是换物交易，添加交换物品信息
  if (showExchangeItem) {
    transactionInfo.transactionMethod = 'exchange';
    transactionInfo.exchangeItem = exchangeItem.trim();
  } else {
    transactionInfo.transactionMethod = 'cash';
  }
  
  console.log('交易信息:', transactionInfo);
  
  wx.showToast({
    title: '交易申请已提交',
    icon: 'success'
  });
  
  this.submitTransaction(transactionInfo);
  
  this.onPopupClose();
},

  
// 弹窗关闭事件
onPopupClose() {
  this.setData({
    showConfirmPopup: false,
    showExchangeItem: false,
    exchangeItem: '',
    isExchangeTransaction: false, // 重置换物标识
    selectedDate: '',
    selectedTime: '',
    location: '',
    remark: ''
  });
},

  
// 弹窗取消事件
onPopupCancel() {
  console.log('用户取消交易');
  this.onPopupClose();
},

  
// 提交交易信息到后端（修改后的）
async submitTransaction(transactionInfo) {
  const { goods,currentUserOpenid } = this.data;
  
  // 从页面data中获取用户填写的表单数据
  const {
    selectedDate = '',
    selectedTime = '',
    location = '',
    remark = ''
  } = this.data;
  
  // 组合时间和日期为完整的时间字符串
  let transactionTime = '';
  if (selectedDate && selectedTime) {
    transactionTime = `${selectedDate} ${selectedTime}`;
  } else if (selectedDate) {
    transactionTime = `${selectedTime}`;
  } else if (selectedTime) {
    transactionTime = `${selectedDate}`;
  }
  
  // 准备交易数据
  const transactionData = {
    goodsId: goods.id || goods._id,
    goodsTitle: goods.title,
    goodsPrice: goods.price, // 添加价格信息
    buyerOpenid: currentUserOpenid,
    sellerOpenid: goods._openid || goods.publisherOpenid,
    transactionTime: transactionInfo.time,
    transactionDate: selectedDate, // 单独保存日期
    transactionTimeOnly: selectedTime, // 单独保存时间
    transactionLocation: transactionInfo.location,
    remark: transactionInfo.remark,
    timestamp: new Date(),
    status: 'pending',
    transactionType: goods.transactionType,
    price: goods.price,
    // 新增字段
    transactionMethod: transactionInfo.transactionMethod,
     exchangeItem: transactionInfo.exchangeItem || ''
  };
  
  console.log('提交交易数据:', transactionData);
  
  // 验证必填字段
  if (!selectedDate || !selectedTime) {
    wx.showToast({
      title: '请选择交易时间',
      icon: 'none'
    });
    throw new Error('请选择交易时间');
  }
  
  if (!location || location.trim() === '') {
    wx.showToast({
      title: '请填写交易地点',
      icon: 'none'
    });
    throw new Error('请填写交易地点');
  }
  
  // 调用云函数
  const result = await wx.cloud.callFunction({
    name: 'createTransaction1',
    data: transactionData,
    // 扩充分钟器默认超时（3s）以避免复杂事务超时
    timeout: 20000
  });
  console.log('云函数 createTransaction1 返回:', result);
  
  // 如果交易提交成功，构建交易确认消息并跳转到聊天
  if (result && result.result && result.result.code === 200) {
    // 构建交易确认消息
    const confirmMessage = `我已提交交易申请\n` +
                         `商品：${goods.title}\n` +
                         `时间：${transactionTime}\n` +
                         `地点：${location}\n` +
                         `${remark ? `备注：${remark}\n` : ''}` +
                         `请确认交易信息`;
    
    // 调用聊天功能，传递交易确认消息
    this.onChat(confirmMessage);
    
    wx.showToast({
      title: '交易申请已提交',
      icon: 'success'
    });
  } else {
    const msg = (result && result.result && result.result.message) || '提交失败';
    wx.showToast({
      title: msg,
      icon: 'none'
    });
  }
  
  return result.result; // 返回云函数结果
},

// 购买/实现愿望
onBuy() {
  const { goods } = this.data;
  // 清除换物标识（现金交易）
  this.setData({
    isExchangeTransaction: false
  });
  this.showConfirmPopup(goods);
},

// 换物
onSwap() {
  const { goods } = this.data;
  // 设置换物标识
  this.setData({
    isExchangeTransaction: true
  });
  this.showConfirmPopup(goods);
},


  // 预览图片
  onPreviewImage(e) {
    const index = e.currentTarget.dataset.index;
    const { goods } = this.data;
    
    if (goods.images && goods.images.length > 0) {
      wx.previewImage({
        current: goods.images[index],
        urls: goods.images
      });
    }
  },

  // 分享功能
  onShareAppMessage() {
    const { goods, publisherInfo } = this.data;
    return {
      title: `${publisherInfo?.nickname || '上财同学'}发布的：${goods.title}`,
      path: `/pages/detail/detail?id=${goods.id}`,
      imageUrl: goods.images && goods.images.length > 0 ? goods.images[0] : '/images/share-logo.png'
    };
  },

  // 添加到数据库收藏
  // 修改 addFavoriteToDB 方法，添加错误处理
  async addFavoriteToDB(goodsId) {
    try {
      const db = wx.cloud.database();
      const { currentUserOpenid, goods } = this.data;
      
      // 再次检查用户登录状态
      if (!currentUserOpenid) {
        const userInfo = wx.getStorageSync('userInfo');
        if (!userInfo || !userInfo.openid) {
          wx.showToast({
            title: '请先登录',
            icon: 'none'
          });
          return;
        }
        this.setData({ currentUserOpenid: userInfo.openid });
      }
      
      console.log('添加收藏到数据库:', {
        userId: currentUserOpenid,
        postId: goodsId
      });
      
      // 检查是否已收藏
      const checkRes = await db.collection('favorites')
        .where({
          userId: currentUserOpenid,
          postId: goodsId
        })
        .get();
      
      if (checkRes.data.length > 0) {
        wx.showToast({ title: '已收藏', icon: 'none' });
        this.setData({ isFavorite: true });
        return;
      }
      
      // 添加收藏记录
      const addRes = await db.collection('favorites').add({
        data: {
          userId: currentUserOpenid,
          postId: goodsId,
          createTime: db.serverDate(),
          postTitle: goods.title,
          postImage: goods.images && goods.images.length > 0 ? goods.images[0] : '/images/default.jpg',
          postPrice: goods.price,
          transactionType: goods.transactionType,
          postDescription: goods.description ? goods.description.substring(0, 50) + '...' : ''
        }
      });
      
      console.log('收藏添加成功:', addRes);
      
      // 可选：更新商品的收藏计数
      try {
        await db.collection('POST').doc(goodsId).update({
          data: {
            favoriteCount: db.command.inc(1)
          }
        });
        console.log('收藏计数更新成功');
      } catch (updateError) {
        console.warn('更新收藏计数失败，但收藏已添加:', updateError);
        // 忽略计数更新失败
      }
      
      // 同步更新本地存储
      const favorites = wx.getStorageSync('favorites') || [];
      if (!favorites.includes(goodsId)) {
        favorites.push(goodsId);
        wx.setStorageSync('favorites', favorites);
      }
      
      wx.showToast({ 
        title: '收藏成功', 
        icon: 'success',
        duration: 1500
      });
      this.setData({ isFavorite: true });
      
    } catch (error) {
      console.error('添加收藏失败，详细信息:', error);
      
      // 更详细的错误处理
      if (error.errCode === -502005) {
        wx.showModal({
          title: '数据库错误',
          content: '收藏功能需要配置数据库，请联系管理员',
          showCancel: false
        });
      } else if (error.errCode === -501003) {
        wx.showToast({
          title: '网络异常，请重试',
          icon: 'none'
        });
      } else {
        // 失败时使用本地存储
        console.log('数据库收藏失败，使用本地存储');
        const favorites = wx.getStorageSync('favorites') || [];
        if (!favorites.includes(goodsId)) {
          favorites.push(goodsId);
          wx.setStorageSync('favorites', favorites);
        }
        wx.showToast({ 
          title: '收藏成功（本地）', 
          icon: 'success',
          duration: 1500
        });
        this.setData({ isFavorite: true });
      }
      throw error;
    }
  },

  // 从数据库移除收藏
  async removeFavoriteFromDB(goodsId) {
    try {
      const db = wx.cloud.database();
      const { currentUserOpenid } = this.data;
      
      // 删除收藏记录
      const result = await db.collection('favorites')
        .where({
          userId: currentUserOpenid,
          postId: goodsId
        })
        .remove();
      
      if (result.stats.removed === 0) {
        wx.showToast({ title: '未找到收藏记录', icon: 'none' });
        return;
      }
      
      // 更新商品的收藏计数（可选）
      try {
        await db.collection('POST').doc(goodsId).update({
          data: {
            favoriteCount: db.command.inc(-1)
          }
        });
      } catch (updateError) {
        console.error('更新收藏计数失败:', updateError);
      }
      
      // 同步更新本地存储
      let favorites = wx.getStorageSync('favorites') || [];
      favorites = favorites.filter(id => id !== goodsId);
      wx.setStorageSync('favorites', favorites);
      
      wx.showToast({ title: '取消收藏', icon: 'success' });
      this.setData({ isFavorite: false });
      
    } catch (error) {
      console.error('移除收藏失败:', error);
      throw error;
    }
  },

  // 更新浏览次数方法
  async updateViewCount(goodsId) {
    try {
      if (!goodsId) {
        console.log('商品ID为空，跳过更新浏览次数');
        return;
      }
      
      console.log('开始更新商品浏览次数，商品ID:', goodsId);
      
      const result = await wx.cloud.callFunction({
        name: 'updateViewCount',
        data: {
          postId: goodsId
        }
      });
      
      console.log('更新浏览次数云函数返回:', result);
      
      if (result && result.result && result.result.success) {
        console.log('浏览次数更新成功');
        if (result.result.viewCount !== undefined) {
          const goods = this.data.goods;
          if (goods) {
            goods.viewCount = result.result.viewCount;
            this.setData({
              goods: goods
            });
          }
        }
      } else {
        console.warn('更新浏览次数失败:', result?.result?.message || '未知错误');
      }
    } catch (error) {
      console.error('更新浏览次数时发生错误:', error);
    }
  }
});