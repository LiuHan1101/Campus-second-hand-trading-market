// pages/publish/publish.js
Page({
  data: {
    formData: {
      title: '',
      description: '',
      images: [],
      categories: [], // 改为数组，支持多选
      switch:'object',
      transactionType: 'cash',
      price: '',
      expectedSwap: ''
    },
    categories: [
      { name: 'books', label: '图书教材', icon: '📚' },
      { name: 'electronics', label: '数码产品', icon: '💻' },
      { name: 'clothing', label: '服饰鞋包', icon: '👕' },
      { name: 'daily', label: '生活用品', icon: '🏠' },
      { name: 'sports', label: '运动器材', icon: '⚽' },
      { name: 'beauty', label: '美妆个护', icon: '💄' },
      { name: 'dorm', label: '宿舍神器', icon: '🛏️' },
      { name: 'study', label: '学习用品', icon: '✏️' },
      { name: 'other', label: '其他', icon: '📦' }
    ],
    isSubmitting: false,
    showImageAction: false // 控制图片操作面板显示
  },

  onLoad() {
    // 页面加载时的初始化
  },

  // 输入标题
  onTitleInput(e) {
    this.setData({
      'formData.title': e.detail.value
    });
  },

  // 输入描述
  onDescriptionInput(e) {
    this.setData({
      'formData.description': e.detail.value
    });
  },

  // 选择交易类型
  onTypeChange(e) {
    const type = e.currentTarget.dataset.type;
    this.setData({
      'formData.transactionType': type
    });
  },

    // 选择出物/许愿
    onFormChange(e) {
        const type =e.currentTarget.dataset.type;
        this.setData({
          'formData.switch':type
        });
      },
// 在选择分类的方法中更新文本
onCategorySelect(e) {
    const category = e.currentTarget.dataset.category;
    const currentCategories = [...this.data.formData.categories];
    const index = currentCategories.indexOf(category);
    
    if (index > -1) {
      currentCategories.splice(index, 1);
    } else {
      if (currentCategories.length < 3) {
        currentCategories.push(category);
      } else {
        wx.showToast({
          title: '最多选择3个标签',
          icon: 'none'
        });
        return;
      }
    }
    
    // 更新数据
    this.setData({
      'formData.categories': currentCategories,
      selectedCategoriesText: this.getSelectedCategoriesText(currentCategories)
    });
  },
  
  // 获取选中的分类标签显示文本
  getSelectedCategoriesText(selectedCategories = null) {
    const selected = selectedCategories || this.data.formData.categories;
    if (selected.length === -1) return '请选择标签';
    
    const categoryMap = {};
    this.data.categories.forEach(cat => {
      categoryMap[cat.name] = cat.label;
    });
    
    return selected.map(name => categoryMap[name]).join('、');
  },

  // 输入价格
  onPriceInput(e) {
    this.setData({
      'formData.price': e.detail.value
    });
  },

  // 输入期望换物
  onExpectedSwapInput(e) {
    this.setData({
      'formData.expectedSwap': e.detail.value
    });
  },

  // 显示图片操作面板
  onShowImageAction() {
    this.setData({
      showImageAction: true
    });
  },

  // 隐藏图片操作面板
  onHideImageAction() {
    this.setData({
      showImageAction: false
    });
  },

  // 从相册选择图片
  onChooseFromAlbum() {
    this.onHideImageAction();
    this.chooseImages('album');
  },

  // 拍照
  onTakePhoto() {
    this.onHideImageAction();
    this.chooseImages('camera');
  },

  // 选择图片（统一处理相册和拍照）
  chooseImages(sourceType) {
    const that = this;
    const count = 4 - that.data.formData.images.length;
    
    if (count <= 0) {
      wx.showToast({
        title: '最多上传4张图片',
        icon: 'none'
      });
      return;
    }

    wx.chooseMedia({
      count: count,
      mediaType: ['image'],
      sourceType: [sourceType],
      maxDuration: 30,
      camera: 'back',
      success(res) {
        const tempFiles = res.tempFiles;
        const newImages = tempFiles.map(file => file.tempFilePath);
        const allImages = [...that.data.formData.images, ...newImages].slice(0, 4);
        
        that.setData({
          'formData.images': allImages
        });

        // 显示成功提示
        wx.showToast({
          title: `添加了${newImages.length}张图片`,
          icon: 'success',
          duration: 1500
        });
      },
      fail(err) {
        console.error('选择图片失败:', err);
        let errorMsg = '选择图片失败';
        if (err.errMsg.includes('auth deny')) {
          errorMsg = '需要相册/相机权限';
        }
        wx.showToast({
          title: errorMsg,
          icon: 'none'
        });
      }
    });
  },

  // 删除图片
  onDeleteImage(e) {
    const index = e.currentTarget.dataset.index;
    const images = [...this.data.formData.images];
    images.splice(index, 1);
    
    this.setData({
      'formData.images': images
    });

    wx.showToast({
      title: '图片已删除',
      icon: 'success',
      duration: 1000
    });
  },

  // 预览图片
  onPreviewImage(e) {
    const index = e.currentTarget.dataset.index;
    const images = this.data.formData.images;
    
    wx.previewImage({
      current: images[index],
      urls: images
    });
  },

  // 重新排序图片（拖拽功能）
  onImageDragStart(e) {
    this.dragStartIndex = e.currentTarget.dataset.index;
  },

  onImageDragOver(e) {
    e.preventDefault();
  },

  onImageDrop(e) {
    const dragEndIndex = e.currentTarget.dataset.index;
    if (this.dragStartIndex === undefined || this.dragStartIndex === dragEndIndex) return;

    const images = [...this.data.formData.images];
    const [movedImage] = images.splice(this.dragStartIndex, 1);
    images.splice(dragEndIndex, 0, movedImage);
    
    this.setData({
      'formData.images': images
    });

    this.dragStartIndex = undefined;
  },

  // 表单验证
  validateForm() {
    const form = this.data.formData;

    if (!form.title.trim()) {
      wx.showToast({
        title: '请输入商品标题',
        icon: 'none'
      });
      return false;
    }

    if (!form.description.trim()) {
      wx.showToast({
        title: '请输入商品描述',
        icon: 'none'
      });
      return false;
    }

    if (form.images.length === 0) {
      wx.showToast({
        title: '请至少上传一张图片',
        icon: 'none'
      });
      return false;
    }

    if (form.categories.length === 0) {
      wx.showToast({
        title: '请至少选择一个标签',
        icon: 'none'
      });
      return false;
    }

    if (form.transactionType === 'cash' || form.transactionType === 'both') {
      if (!form.price || isNaN(form.price) || parseFloat(form.price) <= 0) {
        wx.showToast({
          title: '请输入正确的价格',
          icon: 'none'
        });
        return false;
      }
    }

    if (form.transactionType === 'swap' || form.transactionType === 'both') {
      if (!form.expectedSwap.trim()) {
        wx.showToast({
          title: '请输入期望换得的物品',
          icon: 'none'
        });
        return false;
      }
    }



    return true;
  },

  // 提交发布
  // pages/publish/publish.js

async onSubmit() {
    if (this.data.isSubmitting) return;
    if (!this.validateForm()) return;
  
    this.setData({ isSubmitting: true });
    wx.showLoading({ title: '发布中...', mask: true });
  
    try {
      const db = wx.cloud.database();
      const formData = this.data.formData;
      
      // 构建要存入数据库的商品数据
      const goodsData = {
        title: formData.title,
        description: formData.description,
        images: formData.images, // 注意：需要先处理图片上传，见下文
        categories: formData.categories,
        transactionType: formData.transactionType,
        price: formData.transactionType === 'swap' ? 0 : parseFloat(formData.price),
        expectedSwap: formData.expectedSwap || '',
        status: 'selling',
        createTime: db.serverDate(), // 使用服务端时间
        viewCount: 0,
        favorite:false,
        switch:formData.switch
      };
  
      // 向goods集合添加数据
      const result = await db.collection('POST').add({
        data: goodsData
      });
  
      wx.hideLoading();
      wx.showToast({
        title: '发布成功',
        icon: 'success',
        duration: 2000
      });
  
      // 重置表单并返回
      this.resetForm();
      setTimeout(() => {
        wx.navigateBack();
      }, 1500);
  
    } catch (error) {
      console.error('发布失败:', error);
      wx.hideLoading();
      wx.showToast({
        title: '发布失败，请重试',
        icon: 'none'
      });
    } finally {
      this.setData({ isSubmitting: false });
    }
  },

// 在 publish.js 中添加图片上传方法
// 确保图片正确上传到云存储
async uploadImages(imagePaths) {
    if (!imagePaths || imagePaths.length === 0) {
      return [];
    }
    
    try {
      console.log('开始上传图片:', imagePaths);
      
      const uploadTasks = imagePaths.map(async (imagePath, index) => {
        // 生成唯一的云存储路径
        const cloudPath = `goods/${Date.now()}-${index}-${Math.random().toString(36).substring(2, 8)}.jpg`;
        
        console.log(`上传图片 ${index}:`, imagePath, '->', cloudPath);
        
        const uploadResult = await wx.cloud.uploadFile({
          cloudPath: cloudPath,
          filePath: imagePath,
        });
        
        console.log(`图片 ${index} 上传成功:`, uploadResult.fileID);
        return uploadResult.fileID;
      });
      
      const fileIDs = await Promise.all(uploadTasks);
      console.log('所有图片上传完成:', fileIDs);
      return fileIDs;
      
    } catch (error) {
      console.error('图片上传失败:', error);
      throw error;
    }
  },
  
 // 修改发布提交逻辑
async onSubmit() {
  if (this.data.isSubmitting) return;
  if (!this.validateForm()) return;

  this.setData({ isSubmitting: true });
  wx.showLoading({ title: '发布中...', mask: true });

  try {
    const db = wx.cloud.database();
    
    console.log('发布前的表单数据:', this.data.formData);
    
    // 1. 上传图片到云存储
    let imageFileIDs = [];
    if (this.data.formData.images && this.data.formData.images.length > 0) {
      imageFileIDs = await this.uploadImages(this.data.formData.images);
    }
    
    console.log('上传后的图片FileIDs:', imageFileIDs);

    // 2. 准备商品数据（包含分类标签和自定义标签）
    // 获取当前用户信息
    let userInfo = {};
    let openid = '';
    
    try {
      // 尝试从本地存储获取用户信息
      const localUserInfo = wx.getStorageSync('userInfo');
      const localOpenid = wx.getStorageSync('openid');
      
      if (localUserInfo) {
        userInfo = localUserInfo;
        openid = localOpenid || '';
        console.log('从本地存储获取用户信息:', userInfo);
      } else {
        // 如果本地没有，尝试从微信获取
        console.log('本地无用户信息，尝试获取用户信息');
        // 这里可以添加获取用户信息的逻辑，但为了保持代码简洁，先用默认值
      }
    } catch (userInfoError) {
      console.warn('获取用户信息失败:', userInfoError);
    }
    
    // 构建用户信息对象
    const userInfoData = {
      nickname: userInfo.nickName || userInfo.nickname || '上财同学',
      avatar: userInfo.avatarUrl || userInfo.avatar || '/images/avatar.png',
      college: userInfo.college || '',
      isVerified: userInfo.isVerified || false,
      studentId: userInfo.studentId || '',
      phone: userInfo.phone || '',
      gender: userInfo.gender || 0,
      bio: userInfo.bio || ''
    };

    const goodsData = {
      title: this.data.formData.title,
      description: this.data.formData.description,
      images: imageFileIDs, // 使用云文件ID
      categories: this.data.formData.categories || [], // 包含预设标签和自定义标签
      customTags: this.data.formData.customTags || [], // 单独存储自定义标签
      transactionType: this.data.formData.transactionType,
      price: this.data.formData.transactionType === 'swap' ? 0 : parseFloat(this.data.formData.price),
      expectedSwap: this.data.formData.expectedSwap || '',
      status: this.data.formData.switch === 'wish' ? 'wishing' : 'selling',
      createTime: db.serverDate(),
      updateTime: db.serverDate(),
      switch: this.data.formData.switch,
      viewCount: 0,
      favoriteCount: 0, // 改为favoriteCount，与你的数据结构一致
      
      // 使用真实用户信息或默认值
      userInfo: userInfoData,
      
      // 保存openid信息
      _openid: openid,
      publisherOpenid: openid,
      
      // 可选：同时保存简化版用户信息
      user: {
        nickname: userInfoData.nickname,
        avatar: userInfoData.avatar,
        college: userInfoData.college,
        isVerified: userInfoData.isVerified
      }
    };

    console.log('最终保存的商品数据:', goodsData);

    // 3. 保存到数据库
    const result = await db.collection('POST').add({
      data: goodsData
    });

    console.log('发布成功，文档ID:', result._id);
    
    wx.hideLoading();
    wx.showToast({
      title: '发布成功',
      icon: 'success',
      duration: 2000
    });

    // 重置表单
    this.resetForm();
    
    // 返回首页
    setTimeout(() => {
      wx.navigateBack();
    }, 1500);

  } catch (error) {
    console.error('发布失败:', error);
    wx.hideLoading();
    wx.showToast({
      title: '发布失败: ' + error.message,
      icon: 'none'
    });
  } finally {
    this.setData({ isSubmitting: false });
  }
},
  

  // 模拟发布API
  mockPublishAPI(data) {
    return new Promise((resolve) => {
      setTimeout(() => {
        console.log('发布数据:', data);
        resolve({ success: true, id: Date.now() });
      }, 1500);
    });
  },

  // 重置表单
  resetForm() {
    this.setData({
      formData: {
        title: '',
        description: '',
        images: [],
        categories: [],
        transactionType: 'cash',
        price: '',
        switch:'object',
        expectedSwap: ''
      },
      showImageAction: false
    });
  },

  // 显示发布提示
  showPublishTips() {
    wx.showModal({
      title: '发布小贴士',
      content: '• 标题要清晰明确\n• 图片要真实清晰\n• 描述要详细具体\n• 价格要合理公道\n• 选择合适的标签让商品更容易被找到',
      showCancel: false,
      confirmText: '知道了',
      confirmColor: '#E8B4B8'
    });
  },

 // 获取选中的分类标签显示文本
getSelectedCategoriesText(selectedCategories = null) {
    const selected = selectedCategories || this.data.formData.categories;
    if (selected.length === 0) return '请选择标签';
    
    const categoryMap = {};
    this.data.categories.forEach(cat => {
      categoryMap[cat.name] = cat.label;
    });
    
    return selected.map(name => categoryMap[name]).join('、');
  },
  
// 选择分类（多选）
onCategorySelect(e) {
    const category = e.currentTarget.dataset.category;
    const currentCategories = [...this.data.formData.categories];
    const index = currentCategories.indexOf(category);
    
    if (index > -1) {
      // 如果已选中，则取消选中
      currentCategories.splice(index, 1);
    } else {
      // 如果未选中，则添加（最多选择3个）
      if (currentCategories.length < 3) {
        currentCategories.push(category);
      } else {
        wx.showToast({
          title: '最多选择3个标签',
          icon: 'none'
        });
        return;
      }
    }
    
    // 立即更新数据
    this.setData({
      'formData.categories': currentCategories,
      selectedCategoriesText: this.getSelectedCategoriesText(currentCategories)
    });
  },


  // 在onLoad中初始化
  onLoad() {
    this.updateSelectedCategoriesText();
  },

  // pages/publish/publish.js
async publishGoods() {
    const db = wx.cloud.database()
    
    // 1. 准备商品数据
    const goodsData = {
      title: this.data.title,
      description: this.data.description,
      price: this.data.price,
      images: this.data.images,
      categories: this.data.categories,
      transactionType: this.data.transactionType,
      status: 'selling',
      switch:this.data.switch,
      createTime: db.serverDate(),
      viewCount: 0,
      favorite: 0
    }
    
    // 2. 直接写入云数据库
    try {
      const result = await db.collection('goods').add({
        data: goodsData
      })
      console.log('发布成功，商品ID:', result._id)
    } catch (error) {
      console.error('发布失败:', error)
    }
  },
})