// pages/me/credit-center/credit-center.js
const app = getApp();

Page({
  data: {
    creditScore: {
      total: 0,
      level: '',
      desc: '',
      progressColor: '#E8B4B8'
    },
    dimensionScores: [],
    ratingList: [],
    colors: {},
    isLoading: true,
    openid: ''
  },

  onLoad(options) {
    console.log('信用中心页面加载');
    
    // 获取当前用户openid
    const openid = wx.getStorageSync('openid');
    if (!openid) {
      wx.showToast({
        title: '请先登录',
        icon: 'none'
      });
      wx.navigateBack();
      return;
    }
    
    console.log('当前用户openid:', openid);
    
    this.setData({
      colors: app.globalData.colors || {
        neutralLight: '#FAF7F2',
        primaryRed: '#E8B4B8'
      },
      openid: openid,
      isLoading: true
    });
    
    this.loadCreditData();
  },

  onShow() {
    console.log('信用中心页面显示');
    if (this.data.openid) {
      this.loadCreditData();
    }
  },

// 从数据库加载信用数据
async loadCreditData() {
  try {
    console.log('开始从数据库加载信用数据');
    
    wx.showLoading({ title: '加载中...', mask: true });
    
    const db = wx.cloud.database();
    
    // 1. 获取评价数据
    const reviewsRes = await db.collection('reviews')
      .where({ sellerOpenid: this.data.openid })
      .orderBy('createTime', 'desc')
      .limit(50)
      .get();
    
    const reviews = reviewsRes.data;
    console.log('数据库数据:', reviews);
    
    if (reviews.length === 0) {
      this.setDefaultData();
      wx.hideLoading();
      return;
    }
    
    // 2. 处理数据并设置到页面
    const processedRatings = this.processReviews(reviews);
    this.setData({
      ratingList: processedRatings,
      isLoading: false
    });
    
    // 3. 计算信用分
    this.calculateCreditScore(reviews);
    
    wx.hideLoading();
    
  } catch (error) {
    console.error('加载失败:', error);
    wx.hideLoading();
    this.setDefaultData();
  }
},

  processReviews(reviews) {
    console.log('开始处理reviews数据，数量:', reviews.length);
    
    // 在map回调中保存this引用
    const that = this;
    
    return reviews.map(review => {
      console.log('处理单个review:', review);
      
      // 计算平均分
      let averageRating;
      if (review.averageRating !== undefined) {
        averageRating = parseFloat(review.averageRating.toFixed(1));
      } else if (review.ratings) {
        const ratings = review.ratings;
        const total = (ratings.quality || 0) + (ratings.service || 0) + (ratings.description || 0);
        const count = (ratings.quality !== undefined ? 1 : 0) + 
                     (ratings.service !== undefined ? 1 : 0) + 
                     (ratings.description !== undefined ? 1 : 0);
        averageRating = count > 0 ? parseFloat((total / count).toFixed(1)) : 5.0;
      } else {
        averageRating = 5.0;
      }
      
      // 获取买家信息（评价者）
      const buyerInfo = review.buyerInfo || {};
      console.log('买家信息 buyerInfo:', buyerInfo);
      
      // 获取卖家信息（被评价者）
      const sellerInfo = review.sellerInfo || {};
      console.log('卖家信息 sellerInfo:', sellerInfo);
      
      // 确定买家昵称
      let buyerNickname = '';
      if (review.isAnonymous) {
        buyerNickname = '匿名用户';
      } else {
        // 尝试不同的昵称字段名
        buyerNickname = buyerInfo.nickname || 
                       buyerInfo.nickName || 
                       buyerInfo.name || 
                       '买家';
        
        // 如果没有找到昵称，使用buyerOpenid的后4位
        if (buyerNickname === '买家' && review.buyerOpenid) {
          buyerNickname = '用户' + review.buyerOpenid.substring(review.buyerOpenid.length - 4);
        }
      }
      
      // 确定买家头像
      let buyerAvatar = '/images/avatar.png';
      if (!review.isAnonymous) {
        buyerAvatar = buyerInfo.avatar || 
                     buyerInfo.avatarUrl || 
                     '/images/avatar.png';
      }
      
      // 获取商品信息
      const postSnapshot = review.postSnapshot || {};
      const itemName = postSnapshot.title || '未知商品';
      const categories = postSnapshot.categories || [];
      const price = postSnapshot.price || 0;
      
      // 渲染星星 - 使用that而不是this
      const stars = that.renderStars(averageRating);
      const detailStars = {
        quality: that.renderStars(review.ratings?.quality || 5),
        service: that.renderStars(review.ratings?.service || 5),
        description: that.renderStars(review.ratings?.description || 5)
      };
      
      // 格式化时间 - 使用that而不是this
      const createTime = that.formatTime(review.createTime);
      
      console.log('最终处理结果:', {
        买家昵称: buyerNickname,
        买家头像: buyerAvatar,
        商品名称: itemName,
        评价分数: averageRating
      });
      
      return {
        id: review._id,
        username: buyerNickname,  // 买家昵称
        avatar: buyerAvatar,      // 买家头像
        transactionType: price > 0 ? '现金交易' : '以物换物',
        itemName: itemName,
        ratingData: {
          qualityScore: review.ratings?.quality || 5,
          serviceScore: review.ratings?.service || 5,
          descriptionScore: review.ratings?.description || 5
        },
        comment: review.content || '用户没有留下评价',
        createTime: createTime,
        totalScore: averageRating,
        stars: stars,
        detailStars: detailStars,
        images: review.images || [],
        isAnonymous: review.isAnonymous || false,
        postSnapshot: postSnapshot,
        // 添加原始信息用于调试
        rawBuyerInfo: buyerInfo,
        rawSellerInfo: sellerInfo
      };
    });
  },

  // 计算信用分和各维度分数
  calculateCreditScore(reviews) {
    console.log('开始计算信用分，评价数量:', reviews.length);
    
    if (!reviews || reviews.length === 0) {
      console.log('没有评价数据，使用默认分数');
      this.setDefaultData();
      return;
    }
    
    // 初始化各维度统计
    const dimensions = {
      description: { total: 0, count: 0 },  // 描述相符
      service: { total: 0, count: 0 },       // 服务态度
      quality: { total: 0, count: 0 },       // 商品质量
      overall: { total: 0, count: 0 }        // 整体平均分
    };
    
    // 统计所有评价的各维度分数
    reviews.forEach(review => {
      const ratings = review.ratings || {};
      
      // 描述相符
      if (ratings.description !== undefined) {
        dimensions.description.total += ratings.description;
        dimensions.description.count++;
      }
      
      // 服务态度
      if (ratings.service !== undefined) {
        dimensions.service.total += ratings.service;
        dimensions.service.count++;
      }
      
      // 商品质量
      if (ratings.quality !== undefined) {
        dimensions.quality.total += ratings.quality;
        dimensions.quality.count++;
      }
      
      // 整体平均分
      let avgScore;
      if (review.averageRating !== undefined) {
        avgScore = review.averageRating;
      } else {
        // 计算三个维度的平均
        const validScores = [];
        if (ratings.description !== undefined) validScores.push(ratings.description);
        if (ratings.service !== undefined) validScores.push(ratings.service);
        if (ratings.quality !== undefined) validScores.push(ratings.quality);
        
        avgScore = validScores.length > 0 
          ? validScores.reduce((a, b) => a + b, 0) / validScores.length
          : 5.0;
      }
      
      dimensions.overall.total += avgScore;
      dimensions.overall.count++;
    });
    
    // 计算各维度平均分
    const descAvg = dimensions.description.count > 0 
      ? dimensions.description.total / dimensions.description.count 
      : 5.0;
    
    const serviceAvg = dimensions.service.count > 0 
      ? dimensions.service.total / dimensions.service.count 
      : 5.0;
    
    const qualityAvg = dimensions.quality.count > 0 
      ? dimensions.quality.total / dimensions.quality.count 
      : 5.0;
    
    const overallAvg = dimensions.overall.count > 0 
      ? dimensions.overall.total / dimensions.overall.count 
      : 5.0;
    
    console.log('计算出的各维度平均分:', {
      描述相符: descAvg.toFixed(2),
      服务态度: serviceAvg.toFixed(2),
      商品质量: qualityAvg.toFixed(2),
      综合平均: overallAvg.toFixed(2)
    });
    
    // 计算信用总分（350-950分）
    // 基础分600，根据平均分和评价数量调整
    const baseScore = 600;
    const ratingMultiplier = 50; // 平均分影响系数
    const countBonus = Math.min(reviews.length * 2, 100); // 评价数量加分，上限100
    
    let totalScore = baseScore + 
                    (overallAvg - 3.5) * ratingMultiplier * 2 + 
                    countBonus;
    
    // 限制分数范围
    totalScore = Math.max(350, Math.min(950, Math.round(totalScore)));
    
    console.log('计算出的信用总分:', totalScore);
    
    // 确定信用等级
    const { level, desc } = this.getCreditLevel(totalScore);
    
    // 获取进度条颜色
    const progressColor = this.getCreditLevelColor(totalScore);
    
    // 设置维度分数显示
    // 在 calculateCreditScore 函数中，修改这部分
const dimensionScores = [
  { 
    name: '描述相符', 
    score: parseFloat(descAvg.toFixed(1)),  // 确保一位小数
    fullScore: 5.0, 
    desc: '商品与描述一致程度',
    stars: this.renderStars(descAvg)
  },
  { 
    name: '服务态度', 
    score: parseFloat(serviceAvg.toFixed(1)),  // 确保一位小数
    fullScore: 5.0, 
    desc: '沟通和服务友好程度',
    stars: this.renderStars(serviceAvg)
  },
  { 
    name: '商品质量', 
    score: parseFloat(qualityAvg.toFixed(1)),  // 确保一位小数
    fullScore: 5.0, 
    desc: '商品实际质量满意度',
    stars: this.renderStars(qualityAvg)
  }
];
    
    console.log('设置信用数据到页面:', {
      totalScore, level, desc, dimensionScores
    });
    
    this.setData({
      creditScore: {
        total: totalScore,
        level: level,
        desc: desc,
        progressColor: progressColor
      },
      dimensionScores: dimensionScores
    });
    this.setData({
      ratingList: this.processReviews(reviews)  // 重新处理一次
    });
  },

  // 根据总分确定信用等级
  getCreditLevel(score) {
    if (score >= 800) {
      return { level: '优秀', desc: '信用极好，交易体验极佳' };
    } else if (score >= 700) {
      return { level: '良好', desc: '信用良好，值得信赖' };
    } else if (score >= 600) {
      return { level: '中等', desc: '信用中等，需要保持' };
    } else if (score >= 500) {
      return { level: '一般', desc: '信用一般，有待提升' };
    } else {
      return { level: '较差', desc: '信用较差，需要改进' };
    }
  },

  // 设置默认数据
  setDefaultData() {
    console.log('设置默认数据');
    
    const defaultData = {
      creditScore: { 
        total: 600, 
        level: '良好', 
        desc: '暂无评价数据，请完成交易获取评价',
        progressColor: '#E8B4B8'
      },
      dimensionScores: [
        { 
          name: '描述相符', 
          score: 5.0, 
          fullScore: 5, 
          desc: '商品与描述一致程度',
          stars: this.renderStars(5.0)
        },
        { 
          name: '服务态度', 
          score: 5.0, 
          fullScore: 5, 
          desc: '沟通和服务友好程度',
          stars: this.renderStars(5.0)
        },
        { 
          name: '商品质量', 
          score: 5.0, 
          fullScore: 5, 
          desc: '商品实际质量满意度',
          stars: this.renderStars(5.0)
        }
      ],
      ratingList: [],
      isLoading: false
    };

    this.setData(defaultData);
  },

  // 渲染星星
  renderStars(score) {
    const stars = [];
    const fullStars = Math.floor(score);
    const hasHalfStar = score % 1 >= 0.5;
    
    for (let i = 0; i < 5; i++) {
      if (i < fullStars) {
        stars.push('full');
      } else if (i === fullStars && hasHalfStar) {
        stars.push('half');
      } else {
        stars.push('empty');
      }
    }
    return stars;
  },

  // 获取信用等级颜色
  getCreditLevelColor(score) {
    if (!score) return '#E8B4B8';
    if (score >= 800) return '#07C160';
    if (score >= 700) return '#FFB400';
    if (score >= 600) return '#FF6B00';
    return '#FF4757';
  },

  // 查看评价详情
  viewRatingDetail(e) {
    const index = e.currentTarget.dataset.index;
    const rating = this.data.ratingList[index];
    
    if (!rating) {
      console.log('未找到评价数据');
      return;
    }
    
    const detailContent = `交易用户：${rating.username}
交易类型：${rating.transactionType}
交易商品：${rating.itemName}
商品质量：${rating.ratingData.qualityScore}星
服务态度：${rating.ratingData.serviceScore}星
描述相符：${rating.ratingData.descriptionScore}星
综合评分：${rating.totalScore}星
评价内容：${rating.comment}
评价时间：${rating.createTime}`;
    
    wx.showModal({
      title: '评价详情',
      content: detailContent,
      showCancel: false,
      confirmText: '知道了'
    });
  },

  // 查看评价图片
  viewReviewImages(e) {
    const itemIndex = e.currentTarget.dataset.itemIndex;
    const index = e.currentTarget.dataset.index;
    const rating = this.data.ratingList[itemIndex];
    
    if (!rating || !rating.images || rating.images.length === 0) {
      return;
    }
    
    wx.previewImage({
      urls: rating.images,
      current: rating.images[index]
    });
  },

  // 图片加载失败处理
  onAvatarError(e) {
    const index = e.currentTarget.dataset.index;
    const key = `ratingList[${index}].avatar`;
    this.setData({
      [key]: '/images/avatar.png'
    });
  },

  // 格式化时间
  formatTime(time) {
    if (!time) return '未知时间';
    
    let date;
    if (typeof time === 'object' && time.$date) {
      date = new Date(time.$date);
    } else if (typeof time === 'object' && time.getTime) {
      date = time;
    } else {
      date = new Date(time);
    }
    
    if (isNaN(date.getTime())) return '未知时间';
    
    const now = new Date();
    const diff = now.getTime() - date.getTime();
    const minutes = Math.floor(diff / (1000 * 60));
    const hours = Math.floor(diff / (1000 * 60 * 60));
    const days = Math.floor(diff / (1000 * 60 * 60 * 24));
    
    if (minutes < 1) {
      return '刚刚';
    } else if (minutes < 60) {
      return `${minutes}分钟前`;
    } else if (hours < 24) {
      return `${hours}小时前`;
    } else if (days < 30) {
      return `${days}天前`;
    } else {
      return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
    }
  },

  // 下拉刷新
  onPullDownRefresh() {
    console.log('下拉刷新信用数据');
    this.loadCreditData().then(() => {
      wx.stopPullDownRefresh();
    }).catch(() => {
      wx.stopPullDownRefresh();
    });
  },
  // ★★★ 新增：获取计算好的平均分 ★★★
  getSellerAverageRating() {
    // 返回缓存中的平均分，如果没有则计算默认值
    const cachedRating = wx.getStorageSync('sellerAverageRating');
    if (cachedRating) {
      console.log('从缓存获取平均分:', cachedRating);
      return cachedRating;
    }
    
    // 如果没有缓存，返回当前计算的平均分
    return this.data.averageRating || 5.0;
  },

  // ★★★ 新增：获取评价数量 ★★★
  getRatingCount() {
    return this.data.ratingList.length || 0;
  },

  // ★★★ 新增：提供给其他页面调用的接口 ★★★
  onShareRatingData() {
    const ratingData = {
      averageRating: this.getSellerAverageRating(),
      ratingCount: this.getRatingCount(),
      dimensionScores: this.data.dimensionScores || [],
      lastUpdated: Date.now()
    };
    
    console.log('分享评分数据:', ratingData);
    
    // 存储到全局
    const app = getApp();
    if (app.globalData) {
      app.globalData.currentSellerRating = ratingData;
    }
    
    // 存储到本地
    wx.setStorageSync('currentSellerRatingData', ratingData);
    
    return ratingData;
  },

  // 获取当前用户的信用分
  getCurrentUserCreditScore() {
    const userInfo = wx.getStorageSync('userInfo');
    const openid = userInfo?.openid;
    
    if (!openid) return 0;
    
    // 从你的信用系统中获取信用分
    return this.data.creditScore?.total || 0;
  },
  
  // 提供公共方法供其他页面调用
  onShareCreditScore() {
    const creditScore = this.getCurrentUserCreditScore();
    return creditScore;
  },









  // 分享功能
  onShareAppMessage() {
    const { total, level } = this.data.creditScore;
    return {
      title: `我的信用评分${total}分，信用等级${level}`,
      path: `/pages/me/credit-center/credit-center`,
      imageUrl: '/images/share-default.png'
    };
  }
});