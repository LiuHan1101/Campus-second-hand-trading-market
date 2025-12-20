// pages/wishpool/wishpool.js
Page({
  data: {
    activeTab: '全部',
    searchValue: '',
    wishList: [], // 当前分类的愿望列表
    isLoading: false,
    currentCategoryLabel: '全部',
    
    // 分类列表 - 在所有分类之前添加"全部"
    contentSidebar: '全部',
    categoryList: [
      { label: '全部', value: '全部' },
      { label: '图书教材', value: '图书教材' },
      { label: '数码产品', value: '数码产品' },
      { label: '服饰鞋包', value: '服饰鞋包' },
      { label: '生活用品', value: '生活用品' },
      { label: '运动器材', value: '运动器材' },
      { label: '美妆个护', value: '美妆个护' },
      { label: '宿舍神器', value: '宿舍神器' },
      { label: '学习用品', value: '学习用品' },
      { label: '其他', value: '其他' }
    ]
  },

  onLoad() {
    this.loadWishesByCategory('全部'); // 默认加载"全部"
  },

  onShow() {
    this.loadWishesByCategory(this.data.contentSidebar);
    // 【新增】每次显示许愿池时更新未读数
  const app = getApp();
  if (app && app.updateTotalUnreadCount) {
    setTimeout(() => {
      app.updateTotalUnreadCount();
    }, 1000);
  }
  },

  // 搜索功能 - 跳转到search页面
  onSearch(e) {
    const value = e.detail.value;
    if (value && value.trim()) {
      wx.navigateTo({
        url: `/pages/search/search?keyword=${encodeURIComponent(value)}&source=wishpool`
      });
    }
  },

  // 跳转到搜索页面
  goToSearch() {
    wx.navigateTo({
      url: '/pages/search/search?source=wishpool'
    }).catch(err => {
      console.error('跳转失败:', err);
      wx.showToast({
        title: '跳转失败，请稍后重试',
        icon: 'none',
        duration: 2000
      });
    });
  },

  // 分类切换方法
  switchCategory(e) {
    const category = e.currentTarget.dataset.value;
    if (!category) return;
    
    this.setData({
      contentSidebar: category,
      isLoading: true
    });
    
    this.loadWishesByCategory(category);
  },

  // 组件切换方法
  onContentSideBarChange(e) {
    const category = e.detail.value;
    if (!category) return;
    
    this.setData({
      contentSidebar: category
    });
    this.loadWishesByCategory(category);
  },

  // 根据分类加载愿望
  async loadWishesByCategory(category) {
    try {
      this.setData({ isLoading: true });
      
      // 更新当前分类名称
      this.updateCategoryLabel(category);
      
      const db = wx.cloud.database();
      
      // 先尝试从数据库加载愿望数据
      let hasData = false;
      try {
        let query = db.collection('POST')
          .where({
            switch: 'wish' // 只显示愿望
          });
        
        // 如果不是"全部"分类，添加分类条件
        if (category !== '全部') {
          query = query.where({
            categories: category
          });
        }
        
        // 按创建时间倒序
        const result = await query
          .orderBy('createTime', 'desc')
          .get();
        
        console.log(`分类 ${category} 加载了 ${result.data.length} 条愿望`);
        
        if (result.data.length > 0) {
          const processedData = this.processWishesData(result.data);
          this.setData({
            wishList: processedData
          });
          hasData = true;
        }
      } catch (dbError) {
        console.error('数据库查询失败:', dbError);
      }
      
      // 如果数据库没有数据，使用模拟数据
      if (!hasData) {
        console.log('使用模拟数据');
        this.loadMockWishesByCategory(category);
      }
      
    } catch (error) {
      console.error('加载分类愿望失败:', error);
      // 确保出错时也加载模拟数据
      this.loadMockWishesByCategory(category);
    } finally {
      this.setData({ isLoading: false });
    }
  },

  // 更新当前分类标签
  updateCategoryLabel(categoryValue) {
    const category = this.data.categoryList.find(item => item.value === categoryValue);
    if (category) {
      this.setData({
        currentCategoryLabel: category.label
      });
    }
  },

  // 处理愿望数据格式
  processWishesData(wishesList) {
    if (!Array.isArray(wishesList)) {
      console.warn('wishesList 不是数组:', wishesList);
      return [];
    }
    
    return wishesList.map(item => {
      console.log(`处理愿望: "${item.title}"`, {
        图片数量: item.images ? item.images.length : 0,
        交易类型: item.transactionType,
        价格: item.price
      });
      
      // 处理图片URL - 支持各种格式
      let allImages = [];
      
      // 1. 处理images数组（主要字段）
      if (item.images && Array.isArray(item.images)) {
        allImages = item.images.map(img => {
          if (typeof img === 'string') {
            return img;
          } else if (typeof img === 'object' && img !== null) {
            return img.url || img.fileID || img.src || img.path || '';
          }
          return '';
        }).filter(url => url && typeof url === 'string' && url.trim() !== '');
      }
      
      // 处理完成后简单验证
      if (allImages.length > 0) {
        console.log(`  ✓ 成功提取 ${allImages.length} 张图片`);
      } else {
        console.log(`  ⓘ 无图片`);
      }
      
      // 处理显示图片（最多显示3张，多余在第三张显示数量）
      const displayImages = this.processDisplayImages(allImages);
      
      // 处理价格显示 - 改为人民币符号和数字
      let priceDisplay = '';
      if (item.transactionType === 'cash' || item.transactionType === 'both') {
        if (item.priceRange) {
          priceDisplay = '¥' + item.priceRange.replace('元', '').replace('-', '-¥');
        } else if (item.price) {
          priceDisplay = '¥' + item.price;
        }
      }
      
      // 处理自定义标签 - 最多显示3个
      let customTags = [];
      if (item.customTags && Array.isArray(item.customTags)) {
        customTags = item.customTags.slice(0, 3).map(tag => {
          // 标签太长时截断
          return tag.length > 5 ? tag.substring(0, 5) + '...' : tag;
        });
      } else if (item.tags) {
        customTags = Array.isArray(item.tags) ? item.tags.slice(0, 3) : [item.tags];
      }
      
      // 处理描述，确保长度合适
      let description = item.description || '';
      
      return {
        id: item._id || item.id,
        title: item.title,
        description: description,
        price: parseFloat(item.price) || 0,
        priceDisplay: priceDisplay,
        allImages: allImages,
        displayImages: displayImages.images,
        totalImages: allImages.length,
        transactionType: item.transactionType || 'cash',
        customTags: customTags,
        switch: item.switch,
        expectedSwap: item.expectedSwap || '',
        rawData: item
      };
    });
  },

  // 处理显示图片逻辑
  processDisplayImages(images) {
    if (!images || !Array.isArray(images) || images.length === 0) {
      return { images: [], totalImages: 0 };
    }
    
    const displayImages = images.slice(0, 3).map((url, index) => ({ 
      url, 
      isLast: index === 2 && images.length > 3
    }));
    
    return {
      images: displayImages,
      totalImages: images.length
    };
  },

  // 模拟愿望数据 - 添加"全部"分类的数据
  loadMockWishesByCategory(category) {
    // 所有分类的模拟数据
    const allMockData = {
      'books': [
        { 
          id: 1, 
          title: '线性代数课本', 
          price: 20, 
          priceRange: '20-30',
          images: ['/images/demo2.jpg', '/images/demo1.jpg', '/images/demo3.jpg', '/images/demo4.jpg'],
          transactionType: 'cash', 
          customTags: ['教材', '数学', '课后答案'],
          description: '需要上海财经大学出版社的线性代数教材，希望有课后习题答案',
          switch: 'wish'
        },
        { 
          id: 4, 
          title: 'Python编程教材', 
          price: 25, 
          images: ['/images/demo1.jpg'],
          transactionType: 'cash', 
          customTags: ['编程', '计算机'],
          description: 'Python入门教材，人民邮电出版社',
          switch: 'wish'
        }
      ],
      'electronics': [
        { 
          id: 3, 
          title: '机械键盘', 
          price: 0, 
          images: ['/images/demo1.jpg', '/images/demo2.jpg'],
          transactionType: 'swap', 
          customTags: ['外设', '游戏'],
          expectedSwap: '用我的游戏鼠标交换',
          description: '青轴机械键盘，希望换一个雷蛇游戏鼠标',
          switch: 'wish'
        }
      ],
      'daily': [
        { 
          id: 5, 
          title: '宿舍台灯', 
          price: 50, 
          images: ['/images/demo1.jpg'],
          transactionType: 'cash', 
          customTags: ['生活', '照明'],
          description: '需要可调节亮度的LED台灯，最好是夹式的',
          switch: 'wish'
        }
      ],
      'sports': [
        { 
          id: 8, 
          title: '篮球', 
          price: 0, 
          images: [],
          transactionType: 'swap', 
          customTags: ['运动', '球类'],
          expectedSwap: '用我的足球交换',
          description: '7号篮球，可用全新足球交换',
          switch: 'wish'
        }
      ],
      'clothing': [
        { 
          id: 9, 
          title: '测试商品', 
          price: 9.99, 
          images: ['/images/demo1.jpg'],
          transactionType: 'both', 
          customTags: ['测试'],
          description: '111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111',
          switch: 'wish'
        }
      ],
      'beauty': [
        { 
          id: 10, 
          title: '开会', 
          price: 99.9, 
          images: ['/images/demo1.jpg'],
          transactionType: 'both', 
          customTags: ['会议'],
          description: '12345678910111213141516171819202122232425262728293031323334353637383940',
          switch: 'wish'
        }
      ],
      'dorm': [
        { 
          id: 11, 
          title: '床帘', 
          price: 30, 
          images: ['/images/demo1.jpg'],
          transactionType: 'cash', 
          customTags: ['宿舍', '隐私'],
          description: '需要宿舍床帘，深色遮光',
          switch: 'wish'
        }
      ],
      'study': [
        { 
          id: 12, 
          title: '计算器', 
          price: 15, 
          images: ['/images/demo1.jpg'],
          transactionType: 'cash', 
          customTags: ['学习', '考试'],
          description: '需要科学计算器，考试用',
          switch: 'wish'
        }
      ],
      'other': [
        { 
          id: 13, 
          title: '其他商品', 
          price: 10, 
          images: ['/images/demo1.jpg'],
          transactionType: 'cash', 
          customTags: ['其他'],
          description: '其他分类的商品',
          switch: 'wish'
        }
      ]
    };
    
    let wishes = [];
    
    // 如果是"全部"分类，合并所有分类的数据
    if (category === '全部') {
      Object.values(allMockData).forEach(categoryWishes => {
        wishes = wishes.concat(categoryWishes);
      });
    } else {
      // 单个分类的数据
      wishes = allMockData[category] || [];
    }
    
    const processedWishes = wishes.map(item => {
      const displayImages = this.processDisplayImages(item.images);
      const priceDisplay = item.transactionType === 'cash' || item.transactionType === 'both' ? 
        (item.priceRange ? '¥' + item.priceRange.replace('-', '-¥') : '¥' + item.price) : '';
      
      return {
        ...item,
        displayImages: displayImages.images,
        totalImages: item.images.length,
        priceDisplay: priceDisplay
      };
    });
    
    this.setData({
      wishList: processedWishes
    });
  },

  // 图片加载失败处理
  onImageError(e) {
    const index = e.currentTarget.dataset.index;
    const imgIndex = e.currentTarget.dataset.imgIndex;
    
    if (index === undefined || imgIndex === undefined) {
      console.error('图片加载失败，但缺少索引参数');
      return;
    }
    
    const key = `wishList[${index}].displayImages[${imgIndex}].url`;
    this.setData({ 
      [key]: '/images/default.png'
    });
  },

  // 跳转到愿望详情 - 修复跳转超时问题
  goToDetail(e) {
    const index = e.currentTarget.dataset.index;
    const wish = this.data.wishList[index];
    
    if (!wish) {
      console.error('未找到愿望数据，索引:', index);
      wx.showToast({
        title: '数据加载中，请稍后',
        icon: 'none'
      });
      return;
    }
    
    console.log('传递给详情页的数据:', {
      商品ID: wish.id,
      商品标题: wish.title,
      图片数量: wish.allImages ? wish.allImages.length : 0
    });
    
    // 关键修复：不传递完整的goodsData，只传ID
    const url = `/pages/detail/detail?id=${wish.id}&type=wish`;
    console.log('跳转URL:', url);
    
    wx.navigateTo({
      url: url,
      fail: (err) => {
        console.error('跳转失败:', err);
        wx.showToast({
          title: '跳转失败',
          icon: 'none'
        });
      }
    });
  },

  // 下拉刷新
  onPullDownRefresh() {
    this.loadWishesByCategory(this.data.contentSidebar).finally(() => {
      wx.stopPullDownRefresh();
    });
  },

  // 分享功能
  onShareAppMessage() {
    return {
      title: '上财易物 - 愿望池',
      path: '/pages/wishpool/wishpool'
    };
  }
});