// pages/detail/detail.js
Page({
  data: {
    goods: {},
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
    maxDate: ''// 最大日期（一年后）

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
    
    // 设置是否为愿望
    this.setData({
      isWish: type === 'wish'
    });
    
    if (goodsData) {
      // 如果有传递的完整数据，直接使用
      this.loadGoodsFromData(goodsData);
    } else if (id) {
      // 如果有ID，从数据库加载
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

    // 初始化日期范围
    const now = new Date();
    const year = now.getFullYear();
    const month = (now.getMonth() + 1).toString().padStart(2, '0');
    const day = now.getDate().toString().padStart(2, '0');
    const today = `${year}-${month}-${day}`;
    
    const nextYear = new Date();
    nextYear.setFullYear(nextYear.getFullYear() + 1);
    const maxYear = nextYear.getFullYear();
    const maxMonth = (nextYear.getMonth() + 1).toString().padStart(2, '0');
    const maxDay = nextYear.getDate().toString().padStart(2, '0');
    const maxDate = `${maxYear}-${maxMonth}-${maxDay}`;
    
    this.setData({
      minDate: today,
      maxDate: maxDate
    });
  },

  // 从传递的数据加载商品
  loadGoodsFromData(goodsData) {
    try {
      const data = JSON.parse(decodeURIComponent(goodsData));
      const goods = this.processGoodsData(data);
      
      this.setData({ 
        goods,
        isLoading: false
      });
      
      this.checkFavoriteStatus(goods.id);
      
      // 加载发布者信息
      this.loadPublisherInfo(goods);
      
    } catch (error) {
      console.error('解析商品数据失败:', error);
      wx.showToast({
        title: '数据加载失败',
        icon: 'none'
      });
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
      
      this.setData({ 
        goods,
        isLoading: false
      });
      
      this.checkFavoriteStatus(id);
      
      // 加载发布者信息
      await this.loadPublisherInfo(goods);
      
    } catch (error) {
      console.error('加载商品详情失败:', error);
      wx.showToast({
        title: '加载失败',
        icon: 'none'
      });
      this.setData({ isLoading: false });
    }
  },

  // 加载发布者信息
  async loadPublisherInfo(goods) {
    try {
      // 如果商品数据中已经有完整的publisherInfo，直接使用
      if (goods.publisherInfo && goods.publisherInfo.nickname) {
        console.log('使用商品中的发布者信息:', goods.publisherInfo);
        this.setData({
          publisherInfo: {
            ...goods.publisherInfo,
            // 确保有默认值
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
            // 其他可选信息
            studentId: userData.studentId || '',
            phone: userData.phone || '',
            gender: userData.gender || 0,
            bio: userData.bio || ''
          };
          
          this.setData({ publisherInfo });
          
          // 可选：更新商品中的发布者信息（异步）
          this.updateGoodsPublisherInfo(goods.id, publisherInfo);
          
        } else {
          // 如果没有找到用户，使用默认信息
          this.setDefaultPublisherInfo();
        }
      } else if (goods._openid) {
        // 如果有_openid，尝试查询
        console.log('使用_openid查询发布者:', goods._openid);
        await this.loadUserByOpenid(goods._openid);
      } else {
        // 都没有，使用默认信息
        this.setDefaultPublisherInfo();
      }
      
    } catch (error) {
      console.error('加载发布者信息失败:', error);
      this.setDefaultPublisherInfo();
    }
  },

  // 通过openid查询用户
  async loadUserByOpenid(openid) {
    try {
      const db = wx.cloud.database();
      const userRes = await db.collection('users')
        .where({ openid: openid })
        .get();
      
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

  // 处理商品数据 - 增强兼容性
  processGoodsData(data) {
    console.log('=== 处理商品数据调试开始 ===');
    console.log('原始数据images字段:', data.images);
    
    let images = [];
    
    // 1. 先处理images数组
    if (data.images && Array.isArray(data.images)) {
      images = data.images.map(img => {
        if (typeof img === 'string') {
          return img;
        } else if (typeof img === 'object' && img !== null) {
          return img.url || img.fileID || img.src || img.path || '';
        }
        return '';
      }).filter(url => url && typeof url === 'string' && url.trim() !== '');
      
      console.log('处理后的images数组:', images);
    }
    
    // 2. 如果没有图片，检查单个image字段
    if (images.length === 0 && data.image) {
      if (typeof data.image === 'string' && data.image.trim() !== '') {
        images = [data.image];
      } else if (typeof data.image === 'object' && data.image.url && data.image.url.trim() !== '') {
        images = [data.image.url];
      }
    }
    
    // 3. 如果没有图片，检查图片链接字段
    if (images.length === 0 && data.imageUrl && typeof data.imageUrl === 'string' && data.imageUrl.trim() !== '') {
      images = [data.imageUrl];
    }
    
    // 4. 如果还是没有图片，检查图片链接数组字段
    if (images.length === 0 && data.imageUrls && Array.isArray(data.imageUrls)) {
      images = data.imageUrls.filter(url => url && typeof url === 'string' && url.trim() !== '');
    }
    
    console.log('最终图片数组:', images);
    console.log('图片数量:', images.length);
    console.log('=== 处理商品数据调试结束 ===');
    
    let displayPrice = '';
    if (data.transactionType === 'swap') {
      displayPrice = '';
    } else if (data.transactionType === 'both') {
      displayPrice = parseFloat(data.price) || 0;
    } else {
      displayPrice = parseFloat(data.price) || 0;
    }
    
    // 处理标签
    let tags = [];
    if (data.customTags && Array.isArray(data.customTags)) {
      tags = data.customTags;
    } else if (data.tag) {
      tags = Array.isArray(data.tag) ? data.tag : [data.tag];
    } else if (data.categories) {
      tags = Array.isArray(data.categories) ? data.categories : [data.categories];
    }
    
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

// 图片加载完成事件 - 调高显示高度
  onImageLoad(e) {
      const index = e.currentTarget.dataset.index;
      const { width, height } = e.detail;
      
      console.log(`图片 ${index} 加载完成，尺寸: ${width}x${height}，宽高比: ${(width/height).toFixed(2)}`);
      
      if (width === 0 || height === 0) {
        console.error('图片尺寸为0，加载可能有问题');
        return;
      }
      
      // 获取系统信息
      const systemInfo = wx.getSystemInfoSync();
      const screenWidth = systemInfo.windowWidth;
      
      // 计算图片原始显示高度（像素） - widthFix模式下的实际高度
      const pixelHeight = (screenWidth / width) * height;
      
      // 转换为rpx
      const pxToRpx = 750 / screenWidth;
      const originalHeightRpx = Math.round(pixelHeight * pxToRpx);
      
      console.log(`widthFix模式下原始高度: ${originalHeightRpx}rpx`);
      
      // 根据宽高比设置理想显示高度 
      const ratio = width / height;
      let idealHeightRpx;
      
      // 设置各种比例图片的理想显示高度
      if (ratio > 2.5) {
        // 极宽图片：显示更多内容
        idealHeightRpx = 560; 
      } else if (ratio > 1.8) {
        // 很宽的图片（16:9）
        idealHeightRpx = 540;
      } else if (ratio > 1.3) {
        // 宽屏图片（4:3）
        idealHeightRpx = 520; 
      } else if (ratio >= 0.9 && ratio <= 1.1) {
        // 正方形图片
        idealHeightRpx = 460; 
      } else if (ratio >= 0.6 && ratio < 0.9) {
        // 竖版接近正方形
        idealHeightRpx = 540;
      } else if (ratio < 0.6) {
        // 很竖的图片
        idealHeightRpx = 640; 
      } else {
        idealHeightRpx = 520; 
      }
      
      // 现在，我们使用widthFix模式，所以图片会完整显示
      // 但我们通过控制容器高度来"裁剪"图片
      let displayHeightRpx;
      
      if (originalHeightRpx > idealHeightRpx) {
        // 如果原始高度大于理想高度，使用理想高度（相当于从上下裁剪）
        displayHeightRpx = idealHeightRpx;
        const cropAmount = originalHeightRpx - idealHeightRpx;
        console.log(`模拟上下均匀裁剪: 原始${originalHeightRpx}rpx -> 显示${idealHeightRpx}rpx，裁剪${cropAmount}rpx（上下各${cropAmount/2}rpx）`);
      } else {
        // 如果原始高度小于理想高度，使用原始高度（完整显示）
        displayHeightRpx = originalHeightRpx;
        console.log(`无需裁剪，完整显示: ${originalHeightRpx}rpx`);
      }
      // 如果当前显示的就是这张图片，更新图片容器高度
    if (index === this.data.currentImageIndex) {
      this.setData({
        imageHeight: displayHeightRpx
      });
    }
    
    this.setData({
      imageHeights: newImageHeights
    });
  },

  // 图片加载失败处理
  onImageError(e) {
    const index = e.currentTarget.dataset.index;
    console.error(`图片 ${index} 加载失败`);
    
    const { imageHeights } = this.data;
    const newImageHeights = [...imageHeights];
    newImageHeights[index] = 400;
    
    this.setData({
      imageHeights: newImageHeights
    });
    
    if (index === this.data.currentImageIndex) {
      this.setData({
        imageHeight: 400
      });
    }
  },
    // Swiper切换事件
 onSwiperChange(e) {
      const current = e.detail.current;
      const { imageHeights } = this.data;
      
      this.setData({
        currentImageIndex: current
      });
      
      // 如果有计算过的高度，更新图片容器高度
      if (imageHeights[current] && imageHeights[current] !== 480) {
        this.setData({
          imageHeight: imageHeights[current]
        });
      } else {
        // 使用默认高度
        this.setData({
          imageHeight: 480
        });
      }
    },
  
    // 点击图片预览
 onPreviewImage(e) {
      const index = e.currentTarget.dataset.index;
      const { goods } = this.data;
      
      if (!goods || !goods.images || goods.images.length === 0) {
        return;
      }
      
      // 使用微信小程序的图片预览API
      wx.previewImage({
        current: goods.images[index],
        urls: goods.images,
        fail: (err) => {
          console.error('图片预览失败:', err);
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

    if (!publisherInfo.userId && !publisherInfo.openid) {
      // 有时页面是从列表页传来的已处理数据，其中原始文档的 _openid 在 goods.rawData 中
      const fallbackOpenid = (goods && (goods.publisherOpenid || goods._openid))
        || (goods && goods.rawData && (goods.rawData.publisherOpenid || goods.rawData._openid));

      if (fallbackOpenid) {
        publisherInfo.openid = fallbackOpenid;
        this.setData({ publisherInfo });
        // 继续后续逻辑，允许通过 openid 查询用户并跳转
      } else {
        wx.showToast({
          title: '用户信息不完整',
          icon: 'none'
        });
        return;
      }
    }
    
    // 获取当前用户的openid和userInfo
    const currentOpenid = wx.getStorageSync('openid');
    const currentUserInfo = wx.getStorageSync('userInfo') || {};
    
    // 判断是否是查看自己的主页
    // 比较方式：openid或userId（优先使用userId）
    let isCurrentUser = false;
    
    if (publisherInfo.userId) {
      // 如果有userId，比较userId
      isCurrentUser = currentUserInfo._id === publisherInfo.userId;
    } else if (currentOpenid && publisherInfo.openid) {
      // 如果没有userId但都有openid，比较openid
      isCurrentUser = currentOpenid === publisherInfo.openid;
    } else if (currentOpenid && goods._openid) {
      // 如果发布者信息中没有openid，使用商品中的_openid比较
      isCurrentUser = currentOpenid === goods._openid;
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
      // 查看他人主页，传递userId参数
      if (publisherInfo.userId) {
        console.log('跳转到他人个人主页，userId:', publisherInfo.userId);
        // 对昵称进行编码，防止特殊字符问题
        const encodedNickname = encodeURIComponent(publisherInfo.nickname || '');
        wx.navigateTo({
          url: `/pages/me/profile/profile?userId=${publisherInfo.userId}&nickname=${encodedNickname}`,
          fail: (err) => {
            console.error('跳转失败:', err);
            wx.showToast({
              title: '跳转失败',
              icon: 'none'
            });
          }
        });
      } else if (publisherInfo.openid) {
        // 如果没有userId但有openid，尝试通过openid查询用户
        console.log('通过openid查询用户:', publisherInfo.openid);
        this.navigateByOpenid(publisherInfo.openid);
      } else {
        wx.showToast({
          title: '无法获取用户信息',
          icon: 'none'
        });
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
      const userRes = await db.collection('users')
        .where({ openid: openid })
        .get();
      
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


 // 日期选择变化
 onDateChange(e) {
  const selectedDate = e.detail.value;
  this.setData({
    selectedDate: selectedDate
  });
},

// 时间选择变化
onTimeChange(e) {
  const selectedTime = e.detail.value;
  this.setData({
    selectedTime: selectedTime
  });
},

// 地点输入
onLocationInput(e) {
  const location = e.detail.value;
  this.setData({
    location: location
  });
},

// 备注输入
onRemarkInput(e) {
  const remark = e.detail.value;
  this.setData({
    remark: remark
  });
},

  // 显示确认弹窗 - 统一处理所有交易类型
  showConfirmPopup(goods) {
    // 清空之前的表单数据
    this.setData({
      selectedDate: '',
      selectedTime: '',
      location: '',
      remark: '',
      showConfirmPopup: true,
      popupProductInfo: {
        image: goods.images && goods.images.length > 0 ? goods.images[0] : '/images/default.jpg',
        title: goods.title,
        price: goods.price
      }
    });
  },
  
// 弹窗确认事件
async onPopupConfirm(e) {
  const transactionInfo = e.detail;
  console.log('交易信息:', transactionInfo);
  
  try {
    // 显示加载中
    wx.showLoading({
      title: '提交中...',
    });
    
    // 提交交易信息到后端（这里会包含调用聊天的逻辑）
    const result = await this.submitTransaction(transactionInfo);
    
    wx.hideLoading();
    
    if (result && result.code === 200) {
      // 注意：成功提示已经在 submitTransaction 中显示了
      // 不需要再次显示，否则会覆盖聊天页面的跳转
      
      // 关闭弹窗
      this.onPopupClose();
      
      // 不需要跳转到订单页面，因为已经在 onChat 中跳转到聊天页面
      // setTimeout(() => {
      //   // 跳转到订单页面
      //   wx.navigateTo({
      //     url: '/pages/transactions/transactions'
      //   });
      // }, 1500);
    } else {
      throw new Error(result.message || '提交失败');
    }
    
  } catch (error) {
    wx.hideLoading();
    console.error('交易提交失败:', error);
    // 不显示toast，因为submitTransaction中已经显示过了
  }
},
  
  // 弹窗关闭事件
  onPopupClose() {
    this.setData({
      showConfirmPopup: false
    });
  },
  
  // 弹窗取消事件
  onPopupCancel() {
    console.log('用户取消交易');
    this.setData({
      showConfirmPopup: false
    });
  },
  
  // 提交交易信息到后端（修改后的）
// 提交交易信息到后端（修改后的）
async submitTransaction(transactionInfo) {
  const { goods } = this.data;
  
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
    transactionTime: transactionTime, // 组合后的完整时间
    transactionDate: selectedDate, // 单独保存日期
    transactionTimeOnly: selectedTime, // 单独保存时间
    transactionLocation: location || '', // 从data中获取地点
    remark: remark || '' // 从data中获取备注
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
    name: 'createTransaction',
    data: transactionData
  });
  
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
  }
  
  return result.result; // 返回云函数结果
},

  // 购买/出售
  onBuy() {
    const { isWish, goods } = this.data;
    
    if (isWish) {
      // 许愿商品：立即出售（我有这个物品，卖给他）
      this.showConfirmPopup(goods);
      
    } else {
      // 出物商品：立即购买 - 显示确认弹窗
      this.showConfirmPopup(goods);
    }
  },
    // 换物/以物换物 - 统一显示弹窗
  onSwap() {
    const { goods } = this.data;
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
});