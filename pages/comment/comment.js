// pages/comment/comment.js - 干净的评价页面
Page({
    data: {
      // 从聊天页面传递的数据
      postId: '',           // 商品ID
      sellerOpenid: '',     // 卖家openid（必须）
      sellerNickname: '',   // 卖家昵称
      postTitle: '',        // 商品标题
      postPrice: 0,         // 商品价格
      postImage: '',        // 商品图片
      transactionId: '',    // 交易ID（用于关联评价到具体交易）
      
      // 当前用户信息
      currentUser: null,    // 当前用户信息
      
      // 评价表单
      ratings: {
        quality: 5,      // 商品质量
        service: 5,      // 服务态度
        description: 5   // 描述相符
      },
      content: '',
      images: [],
      isAnonymous: false,
      
      // 状态
      isLoading: false,
      isSubmitting: false,
      canSubmit: false,
      hasReviewed: false,
      
      // 错误信息
      errorMsg: '',
      showError: false,
      
      // 登录相关
      showLoginModal: false
    },
  
    // ==================== 页面生命周期 ====================
    onLoad(options) {
      console.log('📝 评价页面参数:', options);
      
      // 清空上一次的数据
      this.resetData();
      
      // 处理参数
      this.processOptions(options);
      
      // 验证必要参数
      if (!this.validateRequiredParams()) {
        return;
      }
      
      // 加载用户信息
      this.loadCurrentUser();
  
       // 如果缺少卖家信息，尝试自动获取
    // 强制调用 autoFetchSellerInfo，它会覆盖之前的seller信息
    // 使用延时确保 loadCurrentUser 先执行
    setTimeout(() => {
      this.forceAutoFetchSellerInfo();
    }, 500);
    },
      onShow() {
      console.log('🔄 评价页面 onShow');
      
      // 如果用户信息还未加载，尝试重新加载
      if (!this.data.currentUser || !this.data.currentUser.openid) {
        console.log('🔄 用户信息为空，重新加载');
        this.loadCurrentUser();
      }
    },
  
  //--------------获取卖家信息-----------------------------------
  // ==================== 自动获取卖家信息 ====================
  // ==================== 强制自动获取卖家信息 ====================
  
  // 强制自动获取卖家信息（覆盖已有信息）
  async forceAutoFetchSellerInfo() {
    console.log('🔧 强制自动获取卖家信息（覆盖模式）...');
    
    const { postId, currentUser } = this.data;
    
    if (!postId) {
      console.warn('⚠️ 没有商品ID，无法获取卖家信息');
      return;
    }
    
    if (!currentUser?.openid) {
      console.warn('⚠️ 用户未登录，等待登录后获取');
      // 等待用户登录后再获取
      setTimeout(() => {
        if (this.data.currentUser?.openid) {
          this.forceAutoFetchSellerInfo();
        }
      }, 1000);
      return;
    }
    
    try {
      const db = wx.cloud.database();
      
      // 1. 查询商品信息
      const postRes = await db.collection('POST').doc(postId).get();
      
      if (!postRes.data) {
        console.error('❌ 商品不存在');
        return;
      }
      
      const postData = postRes.data;
      const switchValue = postData.switch || 'object';
      const sellerId = postData._openid; // 商品发布者
      
      console.log('📊 强制获取商品信息:', { 
        switchValue, 
        sellerId,
        传入的sellerOpenid: this.data.sellerOpenid,
        当前用户: currentUser.openid 
      });
      
      // 2. 根据switch字段重新确定评价关系（强制覆盖）
      let targetUserOpenid = '';
      let currentUserRole = '';
      
      if (switchValue === 'object') {
        // 普通商品：当前用户是买家，评价卖家（商品发布者）
        targetUserOpenid = sellerId;
        currentUserRole = 'buyer';
        console.log('📦 switch=object: 强制设置当前用户为买家，评价卖家');
        
      } else if (switchValue === 'wish') {
        // 心愿单：当前用户是卖家（发布者），评价买家
        currentUserRole = 'seller';
        
        // 从交易记录中查找买家
        const transactionRes = await db.collection('transactions')
          .where({ 
            goodsId: postId, 
            status: db.command.in(['approved', 'completed', 'sold', 'trading', 'in_progress', 'inProgram', 'pending'])
          })
          .orderBy('createTime', 'desc')
          .limit(1)
          .get();
        
        if (transactionRes.data?.length > 0) {
          const transaction = transactionRes.data[0];
          targetUserOpenid = transaction.buyerId || transaction._openid || '';
          console.log('从交易记录找到买家:', targetUserOpenid);
        } else {
          console.warn('未找到相关交易记录');
          // 如果没有交易记录，可能需要其他逻辑
        }
        
        console.log('switch=wish: 强制设置当前用户为卖家，评价买家');
      }
      
      // 3. 如果没找到目标用户，使用商品发布者作为默认
      if (!targetUserOpenid) {
        targetUserOpenid = sellerId;
        console.warn('⚠️ 使用商品发布者作为默认评价目标:', targetUserOpenid);
      }
      
      // 4. 验证：不能评价自己
      if (targetUserOpenid === currentUser.openid) {
        console.error('❌ 错误：评价目标不能是自己！');
        this.setData({
          errorMsg: '无法评价自己',
          showError: true
        });
        return;
      }
      
      // 5. 获取目标用户昵称
      let targetNickname = '用户';
      try {
        const userRes = await db.collection('users')
          .where({ _openid: targetUserOpenid })
          .limit(1)
          .get();
        
        if (userRes.data?.length > 0) {
          const userData = userRes.data[0];
          targetNickname = userData.nickname || userData.nickName || '用户';
        }
      } catch (e) {
        console.warn('获取用户信息失败:', e);
      }
      
      // 6. 强制更新页面数据（覆盖之前的seller信息）
      this.setData({
        // 强制覆盖seller信息
        sellerOpenid: targetUserOpenid,
        sellerNickname: targetNickname,
        
        // 存储原始传入的seller信息，便于对比
        originalSellerOpenid: this.data.sellerOpenid,
        originalSellerNickname: this.data.sellerNickname,
        
        // 存储switch和角色信息
        switchValue: switchValue,
        userRole: currentUserRole,
        postInfo: postData,
        
        // 清除错误信息
        errorMsg: '',
        showError: false
      });
      
      console.log('✅ 强制覆盖卖家信息完成:', {
        原始传入: {
          sellerOpenid: this.data.originalSellerOpenid,
          sellerNickname: this.data.originalSellerNickname
        },
        强制覆盖后: {
          sellerOpenid: targetUserOpenid,
          sellerNickname: targetNickname,
          userRole: currentUserRole,
          switchValue: switchValue
        },
        评价关系: `${currentUserRole} → ${currentUserRole === 'buyer' ? '卖家' : '买家'}`
      });
      
      // 7. 显示提示（可选）
      this.showOverrideHint();
      
    } catch (error) {
      console.error('❌ 强制自动获取卖家信息失败:', error);
      this.setData({
        errorMsg: '获取评价信息失败，请返回重试',
        showError: true
      });
    }
    // 8. 尝试获取交易ID
  setTimeout(() => {
    if (!this.data.transactionId) {
      console.log('🔄 自动尝试获取交易ID...');
      this.resolveTransactionIdIfMissing();
    }
  }, 300);
  },
  
  // 显示覆盖提示
  showOverrideHint() {
    const { originalSellerOpenid, sellerOpenid, userRole } = this.data;
    
    if (originalSellerOpenid && originalSellerOpenid !== sellerOpenid) {
      console.log('💡 seller信息已被覆盖，原值:', originalSellerOpenid, '新值:', sellerOpenid);
      
      // 可以显示一个toast提示用户
      wx.showToast({
        title: userRole === 'buyer' ? '评价卖家' : '评价卖家',
        icon: 'none',
        duration: 2000
      });
    }
  },
    // ==================== 数据处理函数 ====================
    
    // 重置数据
    resetData() {
      this.setData({
        postId: '',
        sellerOpenid: '',
        sellerNickname: '',
        postTitle: '',
        postImage: '',
        postPrice: 0,
        currentUser: null,
        ratings: { quality: 5, service: 5, description: 5 },
        content: '',
        images: [],
        isAnonymous: false,
        isLoading: false,
        isSubmitting: false,
        canSubmit: false,
        hasReviewed: false,
        errorMsg: '',
        showError: false,
        showLoginModal: false
      });
    },
    
    // 处理参数
    processOptions(options) {
      // 详细解析参数
      if (options.data) {
        try {
          const reviewData = JSON.parse(decodeURIComponent(options.data));
          console.log('✅ 解析后的评价数据:', reviewData);
          
            this.setData({
            postId: reviewData.postId || '',
            sellerOpenid: reviewData.sellerOpenid || '',
            sellerNickname: reviewData.sellerNickname || '卖家',
            postTitle: reviewData.postTitle || '商品',
            postPrice: reviewData.postPrice || 0,
            postImage: reviewData.postImage || '',
              transactionId: reviewData.transactionId || '',
            isLoading: false
          });
          
        } catch (error) {
          console.error('❌ 解析JSON评价数据失败:', error);
          this.handleError('参数解析失败');
        }
      } else {
        // 从URL参数获取
        console.log('🌐 从URL参数获取数据:', options);
        
        this.setData({
          postId: options.postId || '',
          sellerOpenid: options.sellerOpenid || '',
          sellerNickname: options.sellerNickname ? decodeURIComponent(options.sellerNickname) : '卖家',
          postTitle: options.postTitle ? decodeURIComponent(options.postTitle) : '商品',
          postPrice: parseFloat(options.postPrice) || 0,
          postImage: options.postImage ? decodeURIComponent(options.postImage) : '',
          transactionId: options.transactionId || '',
          isLoading: false
        });
      }
      
      console.log('📊 最终设置的页面数据:', {
        postId: this.data.postId,
        sellerOpenid: this.data.sellerOpenid,
        sellerNickname: this.data.sellerNickname,
        postTitle: this.data.postTitle,
        postPrice: this.data.postPrice,
        transactionId: this.data.transactionId
      });
    },
    
    // 验证必要参数
    validateRequiredParams() {
      if (!this.data.postId) {
        this.handleError('缺少商品ID');
        return false;
      }
      
      if (!this.data.sellerOpenid) {
        console.error('❌ sellerOpenid 为空！');
        console.error('当前sellerOpenid值:', this.data.sellerOpenid);
        this.handleError('缺少卖家信息');
        return false;
      }
      
      return true;
    },
  
    // ==================== 用户信息处理 ====================
    
    // 加载当前用户信息
    loadCurrentUser() {
      console.log('👤 开始加载当前用户信息...');
      
      try {
        // 读取所有存储的用户信息
        const storedUserInfo = wx.getStorageSync('userInfo');
        const token = wx.getStorageSync('token');
        const openid = wx.getStorageSync('openid');
        
        console.log('📦 存储的数据检查:', {
          storedUserInfo: !!storedUserInfo,
          token: !!token,
          openid: !!openid,
          storedUserInfoContent: storedUserInfo
        });
        
        // 情况1：所有数据都存在且有效
        if (storedUserInfo && token && (storedUserInfo.openid || openid)) {
          console.log('✅ 用户信息完整，直接使用');
          
          const userOpenid = storedUserInfo.openid || openid;
          
          // 确保存储的 userInfo 包含 openid
          const userInfo = { 
            ...storedUserInfo,
            openid: userOpenid
          };
          
          if (!userInfo._openid) {
            userInfo._openid = userOpenid;
          }
          
          console.log('👤 修复后的用户信息:', userInfo);
          
          this.setData({ 
            currentUser: {
              openid: userOpenid,
              nickname: userInfo.nickname || userInfo.nickName || '用户',
              avatar: userInfo.avatar || userInfo.avatarUrl || '',
              studentId: userInfo.studentId || ''
            },
            isLoading: false
          });
          
          console.log('🎯 设置当前用户成功:', this.data.currentUser);
          
          // 用户已登录，继续加载商品信息、兜底交易ID，并检查评价状态
          if (this.data.postId) {
            this.loadPostInfo(this.data.postId);
          }
          // 若缺少 transactionId，尝试根据 postId+buyerOpenid 兜底查询
          if (!this.data.transactionId) {
            this.resolveTransactionIdIfMissing();
          }
          
          return true;
        }
        
        // 情况2：完全未登录
        console.log('❌ 用户未登录或信息不完整');
        this.setData({ 
          currentUser: null,
          isLoading: false 
        });
        
        // 显示需要登录的提示（延迟一点，让页面先显示）
        setTimeout(() => {
          if (!this.data.showLoginModal) {
            this.showLoginRequiredModal();
          }
        }, 300);
        
        return false;
        
      } catch (error) {
        console.error('❌ 加载用户信息失败:', error);
        this.setData({ 
          currentUser: null,
          isLoading: false 
        });
        return false;
      }
    },
  
    async resolveTransactionIdIfMissing() {
      try {
        const { postId, currentUser, userRole, switchValue } = this.data;
        if (!postId || !currentUser?.openid) return;
        
        const db = wx.cloud.database();
        
        // 1) 先从POST文档读取
        try {
          const postDoc = await db.collection('POST').doc(postId).get();
          if (postDoc?.data?.transactionId) {
            this.setData({ transactionId: postDoc.data.transactionId });
            console.log('✅ 从POST文档获取到交易ID:', postDoc.data.transactionId);
            return;
          }
        } catch (e) {
          console.warn('读取POST文档失败:', e);
        }
    
        // 2) 根据角色动态构建查询条件
        const statuses = ['approved', 'completed', 'sold', 'trading', 'in_progress', 'inProgram', 'pending'];
        
        let queries = [];
        
        // 注意：这里的逻辑需要与 forceAutoFetchSellerInfo 保持一致
        // 根据 forceAutoFetchSellerInfo 的逻辑：
        // - switchValue === 'object': 当前用户是买家，评价卖家
        // - switchValue === 'wish': 当前用户是卖家，评价买家
        
        if (switchValue === 'object') {
          // 普通商品：当前用户是买家
          // 查询 _openid = 当前用户的交易记录（买家是当前用户）
          queries = [
            { goodsId: postId, _openid: currentUser.openid }
          ];
          console.log('🔍 switch=object: 当前用户是买家，查找买家_openid=', currentUser.openid);
          
        } else if (switchValue === 'wish') {
          // 心愿单：当前用户是卖家
          // 需要查询卖家是当前用户的交易记录
          queries = [
            // 尝试多种可能的卖家字段名
            { goodsId: postId, sellerOpenid: currentUser.openid },
            { goodsId: postId, sellerId: currentUser.openid },
            // 如果商品发布者就是卖家，也可以直接匹配
            { goodsId: postId, _openid: currentUser.openid }  // 备用：商品发布者
          ];
          console.log('🔍 switch=wish: 当前用户是卖家，查找卖家sellerOpenid=', currentUser.openid);
        } else if (userRole) {
          // 如果没有switchValue，使用userRole作为后备判断
          if (userRole === 'buyer') {
            queries = [{ goodsId: postId, _openid: currentUser.openid }];
          } else if (userRole === 'seller') {
            queries = [
              { goodsId: postId, sellerOpenid: currentUser.openid },
              { goodsId: postId, sellerId: currentUser.openid }
            ];
          }
          console.log('🔍 使用userRole判断角色:', userRole);
        }
    
        // 如果没有构建任何查询条件，使用默认查询
        if (queries.length === 0) {
          console.log('⚠️ 无明确角色信息，尝试默认查询');
          queries = [{ goodsId: postId }];
        }
    
        let found = null;
        for (const q of queries) {
          try {
            const res = await db.collection('transactions')
              .where(q)
              .orderBy('updatedAt', 'desc')
              .get();
            
            console.log(`🔍 查询条件 ${JSON.stringify(q)} 返回 ${res.data.length} 条记录`);
            
            // 查找状态匹配的交易
            const matched = res.data.find(t => statuses.includes(t.status));
            if (matched) {
              found = matched;
              console.log('✅ 找到匹配交易，查询条件:', q, '交易ID:', found._id, '状态:', found.status);
              break;
            }
          } catch (err) {
            console.warn('查询transactions失败:', q, err);
          }
        }
    
        if (found?._id) {
          this.setData({ transactionId: found._id });
          console.log('✅ 兜底获取到交易ID:', found._id, '状态:', found.status, '买家:', found._openid, '卖家:', found.sellerOpenid || found.sellerId);
          
          // 记录交易详情，便于调试
          console.log('📋 交易详情:', {
            goodsId: found.goodsId,
            buyerId: found._openid,
            sellerId: found.sellerOpenid || found.sellerId,
            status: found.status,
            createTime: found.createTime,
            updatedAt: found.updatedAt
          });
        } else {
          console.warn('❌ 未找到匹配交易', {
            postId,
            currentUser: currentUser.openid,
            switchValue,
            userRole,
            queryCount: queries.length
          });
        }
      } catch (err) {
        console.error('❌ 兜底查询交易ID失败:', err);
      }
    },
  
    // ==================== 商品信息处理 ====================
    
    // 加载商品信息
    async loadPostInfo(postId) {
      if (!postId) {
        this.showError('商品ID为空');
        return;
      }
      
      this.setData({ isLoading: true, showError: false });
      
      try {
        const db = wx.cloud.database();
        const postRes = await db.collection('POST').doc(postId).get();
        
        if (!postRes.data) {
          this.showError('商品不存在');
          return;
        }
        
        const postInfo = postRes.data;
        
        // 设置商品信息
        this.setData({
          postInfo,
          isLoading: false
        });
        
        // 移除自评防护；允许评价自己发布的商品（入口按钮仍由列表页控制）
        
        // 检查评价状态
        await this.checkReviewStatus();
        
      } catch (error) {
        console.error('加载商品失败:', error);
        this.showError('加载商品信息失败');
        this.setData({ isLoading: false });
      }
    },
  
    // 自评防护逻辑已移除
  
    // 检查评价状态
    async checkReviewStatus() {
      const { postId, currentUser } = this.data;
      
      if (!currentUser?.openid) {
        console.log('用户未登录，跳过检查评价状态');
        return;
      }
      
      try {
        const db = wx.cloud.database();
        const reviewRes = await db.collection('reviews')
          .where({
            postId,
            buyerOpenid: currentUser.openid
          })
          .count();
        
        this.setData({
          hasReviewed: reviewRes.total > 0,
          canSubmit: !(reviewRes.total > 0) && this.data.content.length >= 5
        });
        
      } catch (error) {
        console.error('检查评价状态失败:', error);
      }
    },
  
    // ==================== 登录相关 ====================
    
    // 显示需要登录的模态框
    showLoginRequiredModal() {
      // 不要使用wx.showModal，它会阻塞页面
      this.setData({ showLoginModal: true });
    },
    
    // 处理用户点击登录
    onLoginConfirm() {
      this.setData({ showLoginModal: false });
      
      // 获取当前页面的完整参数
      const params = [];
      
      if (this.data.postId) {
        params.push(`postId=${this.data.postId}`);
      }
      
      if (this.data.sellerOpenid) {
        params.push(`sellerOpenid=${this.data.sellerOpenid}`);
      }
      
      if (this.data.sellerNickname) {
        params.push(`sellerNickname=${encodeURIComponent(this.data.sellerNickname)}`);
      }
      
      if (this.data.postTitle) {
        params.push(`postTitle=${encodeURIComponent(this.data.postTitle)}`);
      }
      
      if (this.data.postImage) {
        params.push(`postImage=${encodeURIComponent(this.data.postImage)}`);
      }
      
      if (this.data.postPrice) {
        params.push(`postPrice=${this.data.postPrice}`);
      }
      
      const queryString = params.join('&');
      const redirectUrl = `/pages/comment/comment?${queryString}`;
      
      console.log('跳转到登录页，重定向:', redirectUrl);
      
      wx.navigateTo({
        url: `/pages/login/login?redirect=${encodeURIComponent(redirectUrl)}`
      });
    },
    
    // 处理用户取消登录
    onLoginCancel() {
      this.setData({ showLoginModal: false });
      wx.navigateBack();
    },
  
    // ==================== 表单处理 ====================
    
  // 更新评分（修复版）
  onRatingChange(e) {
    console.log('🎯 星星点击事件:', e);
    
    const { type, score } = e.currentTarget.dataset;
    console.log('事件数据:', { type, score });
    
    if (!type || !score) {
      console.error('❌ 星星点击数据缺失');
      return;
    }
    
    // 确保评分是数字
    const scoreNum = parseInt(score);
    console.log(`设置 ${type} 评分为: ${scoreNum}`);
    
    // 更新数据
    const ratings = { ...this.data.ratings };
    ratings[type] = scoreNum;
    
    console.log('新的ratings对象:', ratings);
    
    this.setData({
      ratings: ratings,
      canSubmit: this.data.content.length >= 5
    });
    
    // 验证更新是否成功
    console.log('更新后的data.ratings:', this.data.ratings);
    
    this.hideError();
  },
  
  // 更新评价内容（修复版）
  onContentChange(e) {
    const content = e.detail.value;
    console.log('评价内容变化:', content.length, '字符');
    
    this.setData({
      content: content,
      canSubmit: content.length >= 5 && 
                this.data.ratings.quality && 
                this.data.ratings.service && 
                this.data.ratings.description
    });
  },
    
    // 更新评价内容
    onContentChange(e) {
      const content = e.detail.value;
      this.setData({ content });
      this.validateForm();
    },
    
    // 验证表单
    validateForm() {
      const { content, hasReviewed, isSubmitting } = this.data;
      
      if (hasReviewed || isSubmitting) {
        this.setData({ canSubmit: false });
        return;
      }
      
      // 基本验证
      const isValid = content.trim().length >= 5;
      
      this.setData({ canSubmit: isValid });
    },
    
  
    // ==================== 图片处理 ====================
    
    // 选择图片
    chooseImages() {
      console.log('选择图片');
      
      const { images } = this.data;
      const remainingCount = 3 - images.length;
      
      if (remainingCount <= 0) {
        wx.showToast({
          title: '最多只能上传3张图片',
          icon: 'none'
        });
        return;
      }
      
      wx.chooseMedia({
        count: remainingCount,
        mediaType: ['image'],
        sizeType: ['compressed'],
        sourceType: ['album', 'camera'],
        success: (res) => {
          console.log('选择图片成功:', res);
          
          if (res.tempFiles && res.tempFiles.length > 0) {
            wx.showLoading({
              title: '上传中...',
              mask: true
            });
            
            this.uploadImages(res.tempFiles);
          }
        },
        fail: (error) => {
          console.error('选择图片失败:', error);
          wx.showToast({
            title: '选择图片失败',
            icon: 'error'
          });
        }
      });
    },
    
    // 上传图片到云存储
    async uploadImages(files) {
      try {
        const uploadTasks = files.map(async (file, index) => {
          const cloudPath = `reviews/${Date.now()}_${index}_${Math.random().toString(36).substr(2, 9)}.jpg`;
          
          console.log('上传图片:', cloudPath);
          
          const uploadRes = await wx.cloud.uploadFile({
            cloudPath: cloudPath,
            filePath: file.tempFilePath
          });
          
          console.log('图片上传成功:', uploadRes.fileID);
          return uploadRes.fileID;
        });
        
        const fileIDs = await Promise.all(uploadTasks);
        
        // 更新图片列表
        this.setData({
          images: [...this.data.images, ...fileIDs]
        });
        
        wx.hideLoading();
        wx.showToast({
          title: '上传成功',
          icon: 'success'
        });
        
        console.log('所有图片上传完成:', this.data.images);
        
      } catch (uploadError) {
        console.error('上传图片失败:', uploadError);
        wx.hideLoading();
        wx.showToast({
          title: '上传失败，请重试',
          icon: 'error'
        });
      }
    },
    
    // 删除图片
    removeImage(e) {
      const index = e.currentTarget.dataset.index;
      const { images } = this.data;
      
      console.log('删除图片，索引:', index);
      
      if (index >= 0 && index < images.length) {
        images.splice(index, 1);
        
        this.setData({
          images: [...images]
        });
        
        wx.showToast({
          title: '已删除',
          icon: 'success',
          duration: 1500
        });
      }
    },
    
    // 预览图片
    previewImage(e) {
      const index = e.currentTarget.dataset.index;
      const { images } = this.data;
      
      if (index >= 0 && index < images.length) {
        wx.previewImage({
          current: images[index],
          urls: images
        });
      }
    },
  
    // ==================== 提交评价 ====================
    
  // 提交评价
  async submitReview() {
    const { 
      postId, 
      sellerOpenid,
      ratings, 
      content, 
      images, 
      isAnonymous,
      isSubmitting,
      canSubmit,
      currentUser
    } = this.data;
    
    console.log('=== 提交前验证数据 ===');
    console.log('postId:', postId);
    console.log('sellerOpenid:', sellerOpenid);
    console.log('ratings:', ratings);
    console.log('content:', content);
    console.log('currentUser:', currentUser);
    
    // 验证用户是否登录
    if (!currentUser || !currentUser.openid) {
      this.showLoginRequiredModal();
      return;
    }
    
    if (!sellerOpenid) {
      console.error('❌ sellerOpenid 为空！');
      this.showError('卖家信息缺失，请返回重试');
      return;
    }
    
    if (!postId) {
      console.error('❌ postId 为空！');
      this.showError('商品信息缺失');
      return;
    }
    
    if (isSubmitting || !canSubmit) return;
    
    // 验证必填项
    if (!content.trim()) {
      this.showError('请填写评价内容');
      return;
    }
    // 关键验证：卖家不能是自己
    if (currentUser && sellerOpenid === currentUser.openid) {
      console.error('❌ 严重错误：卖家openid与当前用户相同！');
      this.showError('不能给自己评价');
      return;
    }
    
    // 提交前兜底获取 transactionId
    if (!this.data.transactionId) {
      try {
        wx.showLoading({ title: '正在关联交易...', mask: true });
        await this.resolveTransactionIdIfMissing();
      } catch (e) {
        console.warn('兜底获取交易ID异常:', e);
      } finally {
        wx.hideLoading();
      }
      if (!this.data.transactionId) {
        this.showError('缺少交易ID，无法评价（未找到匹配交易）');
        return;
      }
    }
    
    // 验证评分
    const { quality, service, description } = ratings;
    if ([quality, service, description].some(r => r < 1 || r > 5)) {
      this.showError('请给出1-5分的评分');
      return;
    }
    
    this.setData({ isSubmitting: true });
    
    try {
      console.log('========== 开始提交评价 ==========');
      console.log('提交数据:', {
        postId,
        goodsId: postId, // reviews.postId 等同 goodsId，直观传递
        sellerOpenid,
        ratings,
        content: content.trim(),
        imagesCount: images.length,
        isAnonymous
      });
      
      const res = await wx.cloud.callFunction({
        name: 'submitReview',
        data: {
          postId,
          goodsId: postId, // 同步传 goodsId，便于云函数/后端直观处理
          transactionId: this.data.transactionId,
          sellerOpenid,
          ratings: {
            quality: Number(quality),
            service: Number(service),
            description: Number(description)
          },
          content: content.trim(),
          images,
          isAnonymous
        }
      });
      
      console.log('========== 评价提交结果 ==========');
      console.log('完整响应对象:', res);
      console.log('result.code:', res.result?.code);
      console.log('result.message:', res.result?.message);
      console.log('result.success:', res.result?.success);
      
      // 判断评价是否成功
      if (res.result?.code === 200 || res.result?.success === true) {
        // 评价成功
        console.log('✅ 评价成功，评价ID:', res.result?.data?.reviewId);
        
        wx.showToast({
          title: '评价成功',
          icon: 'success',
          duration: 2000
        });
        
        // 更新状态
        this.setData({
          hasReviewed: true,
          canSubmit: false,
          isSubmitting: false
        });
        
        // 在这里添加信用分同步逻辑
        console.log('开始同步卖家信用分，卖家openid:', sellerOpenid);
        this.syncSellerCreditScore(sellerOpenid);
        
        // 返回上一页
        setTimeout(() => {
          wx.navigateBack();
        }, 1500);
        
      } else {
        // 评价失败
        console.log('❌ 评价失败，错误信息:', res.result?.message);
        
        wx.showToast({
          title: res.result?.message || '评价失败',
          icon: 'error',
          duration: 3000
        });
        this.setData({ isSubmitting: false });
      }
      
    } catch (error) {
      console.error('========== 提交评价异常 ==========');
      console.error('错误:', error);
      
      wx.showToast({
        title: '网络错误，请重试',
        icon: 'error'
      });
      this.setData({ isSubmitting: false });
    }
  },
  
  // 新增：同步卖家信用分到users表
  async syncSellerCreditScore(sellerOpenid) {
    try {
      console.log('调用同步信用分云函数，sellerOpenid:', sellerOpenid);
      
      const syncRes = await wx.cloud.callFunction({
        name: 'syncUserCreditScore',
        data: {
          openid: sellerOpenid
        }
      });
      
      console.log('信用分同步结果:', syncRes);
      
      if (syncRes.result?.code === 200) {
        console.log('✅ 信用分同步成功，新评分:', syncRes.result?.data?.creditScore);
      } else {
        console.warn('⚠️ 信用分同步返回非200状态:', syncRes.result?.message);
      }
    } catch (syncError) {
      console.error('❌ 信用分同步失败:', syncError);
      // 不显示错误提示，避免干扰用户
    }
  },
  
    // ==================== 错误处理 ====================
    
    // 显示错误
    showError(message) {
      this.setData({
        errorMsg: message,
        showError: true
      });
    },
    
    // 隐藏错误
    hideError() {
      this.setData({
        showError: false,
        errorMsg: ''
      });
    },
    
    // 错误处理
    handleError(message) {
      wx.showModal({
        title: '错误',
        content: message,
        showCancel: false,
        confirmText: '返回',
        success: () => {
          wx.navigateBack();
        }
      });
    },
    
    // 返回上一页
    goBack() {
      wx.navigateBack();
    }
  });