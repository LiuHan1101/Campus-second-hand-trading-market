// pages/register/register.js
Page({
  data: {
    formData: {
      studentId: '',
      name: '',
      phone: '',
      nickname: ''
    },
    avatarUrl: '',
    tempFilePath: '',
    isSubmitting: false,
    // 头像选择相关
    canIUseChooseMedia: false,
    showAvatarSelector: false,
    showDefaultAvatars: false,
    defaultAvatars: [
      '/images/cupcake.png',
      '/images/hamburger.png', 
      '/images/icecream.png',
      '/images/doughnut.png'
    ],
    userToken: '',
    userOpenid: ''
  },

  onLoad() {
    console.log('【register】页面加载');
    
    // 检查是否支持 chooseMedia API（新版）
    if (wx.chooseMedia) {
      this.setData({ canIUseChooseMedia: true });
    }
    
    wx.cloud.init({
      env: 'cloud1-8gw6xrycfea6d00b',
      traceUser: true
    });
    
    // 设置默认头像
    this.setRandomDefaultAvatar();
    
    // 获取用户信息
    this.getUserAuthInfo();
  },

  // 获取用户认证信息
  getUserAuthInfo() {
    const token = wx.getStorageSync('token');
    const openid = wx.getStorageSync('openid');
    const userInfo = wx.getStorageSync('userInfo');
    
    console.log('【注册页】用户信息:', { token, openid, userInfo });
    
    if (!token || !openid) {
      wx.showModal({
        title: '提示',
        content: '请先登录',
        showCancel: false,
        success: () => {
          wx.redirectTo({
            url: '/pages/login/login'
          });
        }
      });
      return;
    }
    
    // 如果用户已注册，提示并跳转
    if (userInfo && userInfo.isRegistered) {
      wx.showModal({
        title: '您已注册',
        content: '您已注册，无需重复注册',
        confirmText: '返回首页',
        showCancel: false,
        success: () => {
          wx.switchTab({
            url: '/pages/index/index'
          });
        }
      });
      return;
    }
    
    this.setData({
      userToken: token,
      userOpenid: openid
    });
  },

  // 设置随机默认头像
  setRandomDefaultAvatar() {
    const defaultAvatars = this.data.defaultAvatars;
    const randomIndex = Math.floor(Math.random() * defaultAvatars.length);
    this.setData({
      avatarUrl: defaultAvatars[randomIndex]
    });
  },

  // 点击头像区域
  chooseAvatar() {
    this.setData({
      showAvatarSelector: true
    });
  },

  // 显示默认头像选择器
  chooseDefaultAvatar() {
    this.setData({
      showAvatarSelector: false,
      showDefaultAvatars: true
    });
  },

  // 选择默认头像
  selectDefaultAvatar(e) {
    const index = e.currentTarget.dataset.index;
    const selectedAvatar = this.data.defaultAvatars[index];
    
    this.setData({
      avatarUrl: selectedAvatar,
      tempFilePath: '', // 清空临时文件路径
      showDefaultAvatars: false
    });
  },

  // 从相册选择头像
  chooseAvatarFromAlbum() {
    this.setData({ showAvatarSelector: false });
    
    if (this.data.canIUseChooseMedia) {
      // 新版API
      wx.chooseMedia({
        count: 1,
        mediaType: ['image'],
        sizeType: ['compressed'],
        sourceType: ['album', 'camera'],
        success: (res) => {
          if (res.tempFiles && res.tempFiles[0]) {
            this.setData({
              avatarUrl: res.tempFiles[0].tempFilePath,
              tempFilePath: res.tempFiles[0].tempFilePath
            });
          }
        },
        fail: (error) => {
          console.error('选择头像失败:', error);
          wx.showToast({
            title: '选择头像失败',
            icon: 'none'
          });
        }
      });
    } else {
      // 旧版API
      wx.chooseImage({
        count: 1,
        sizeType: ['compressed'],
        sourceType: ['album', 'camera'],
        success: (res) => {
          this.setData({
            avatarUrl: res.tempFilePaths[0],
            tempFilePath: res.tempFilePaths[0]
          });
        },
        fail: (error) => {
          console.error('选择头像失败:', error);
          wx.showToast({
            title: '选择头像失败',
            icon: 'none'
          });
        }
      });
    }
  },

  // 隐藏头像选择器
  hideAvatarSelector() {
    this.setData({ showAvatarSelector: false });
  },

  // 隐藏默认头像选择器
  hideDefaultAvatarSelector() {
    this.setData({ showDefaultAvatars: false });
  },

  // 预览头像
  previewAvatar() {
    if (this.data.avatarUrl && this.data.avatarUrl.includes('cloud://')) {
      wx.previewImage({
        urls: [this.data.avatarUrl]
      });
    }
  },

  // 清除头像（恢复为默认头像）
  clearAvatar() {
    wx.showModal({
      title: '提示',
      content: '确定要清除已选择的头像吗？',
      success: (res) => {
        if (res.confirm) {
          // 随机选择一个默认头像
          this.setRandomDefaultAvatar();
          this.setData({
            tempFilePath: ''
          });
          
          wx.showToast({
            title: '已恢复默认头像',
            icon: 'none',
            duration: 1500
          });
        }
      }
    });
  },

  // 输入处理
  onInput(e) {
    const { field } = e.currentTarget.dataset;
    this.setData({
      [`formData.${field}`]: e.detail.value.trim()
    });
  },

  // 输入验证
  validateForm() {
    const { studentId, name, phone, nickname } = this.data.formData;
    
    if (!studentId || !/^\d{6,}$/.test(studentId)) {
      wx.showToast({ 
        title: '请输入有效的学号~', 
        icon: 'none',
        duration: 2000
      });
      return false;
    }
    
    if (!name || name.trim().length < 2) {
      wx.showToast({ 
        title: '请输入正确的姓名~', 
        icon: 'none',
        duration: 2000
      });
      return false;
    }
    
    if (!phone || !/^1[3-9]\d{9}$/.test(phone)) {
      wx.showToast({ 
        title: '请输入正确的手机号~', 
        icon: 'none',
        duration: 2000
      });
      return false;
    }
    
    // 昵称验证（可选）
    if (nickname && nickname.trim().length > 20) {
      wx.showToast({ 
        title: '昵称不能超过20个字符', 
        icon: 'none',
        duration: 2000
      });
      return false;
    }
    
    return true;
  },

  // 提交注册信息
  async submitForm() {
    // 1. 验证表单
    if (!this.validateForm()) {
      return;
    }
    
    const { formData, tempFilePath, avatarUrl, userToken } = this.data;
    
    // 获取用户 openid
    const userOpenid = wx.getStorageSync('openid');
    if (!userOpenid) {
      wx.showToast({
        title: '用户信息失效，请重新登录',
        icon: 'none'
      });
      return;
    }
    
    wx.showLoading({
      title: '提交中...',
      mask: true
    });
    
    this.setData({ isSubmitting: true });
    
    try {
      let avatarFileID = '';
      
      // 上传头像到云存储（如果是自定义头像且不是默认头像）
      if (tempFilePath && !this.data.defaultAvatars.includes(avatarUrl)) {
        try {
          console.log('开始上传自定义头像...');
          const timestamp = Date.now();
          const randomStr = Math.random().toString(36).substr(2, 8);
          const cloudPath = `avatars/${timestamp}_${randomStr}.jpg`;
          
          const uploadRes = await wx.cloud.uploadFile({
            cloudPath,
            filePath: tempFilePath
          });
          
          avatarFileID = uploadRes.fileID;
          console.log('头像上传成功:', avatarFileID);
        } catch (uploadError) {
          console.error('头像上传失败:', uploadError);
          // 头像上传失败不影响注册，使用随机默认头像
          const randomIndex = Math.floor(Math.random() * this.data.defaultAvatars.length);
          avatarFileID = this.data.defaultAvatars[randomIndex];
        }
      } else {
        // 使用已选择的头像（可能是默认头像或已上传的头像）
        avatarFileID = avatarUrl;
      }
      
      // 调用注册云函数
      const registerRes = await wx.cloud.callFunction({
        name: 'register',
        data: {
          token: userToken,
          studentId: formData.studentId,
          name: formData.name.trim(),
          phone: formData.phone,
          nickname: formData.nickname.trim(),
          avatarFileID: avatarFileID
        }
      });
      
      const result = registerRes.result;
      console.log('注册云函数返回:', result);
      
      if (result.code === 0) {
        // 注册成功
        wx.hideLoading();
        
        // 更新本地用户信息 - 确保有 openid 字段
        const userInfo = {
          _openid: userOpenid,
          openid: userOpenid, // 新增：确保也有 openid 字段
          studentId: formData.studentId,
          name: formData.name.trim(),
          phone: formData.phone,
          nickname: formData.nickname.trim() || formData.name.trim(),
          avatar: avatarFileID,
          isRegistered: true,
          createTime: new Date(),
          updateTime: new Date()
        };
        
        wx.setStorageSync('userInfo', userInfo);
        
        // 更新全局数据
        const app = getApp();
        if (app && app.globalData) {
          app.globalData.userInfo = userInfo;
          app.globalData.isRegistered = true;
        }
        
        wx.showToast({
          title: '注册成功',
          icon: 'success',
          duration: 1500
        });
        
        // 延迟跳转到首页
        setTimeout(() => {
          wx.switchTab({
            url: '/pages/index/index'
          });
        }, 1500);
        
      } else if (result.code === 400) {
        // 用户已注册
        wx.hideLoading();
        this.setData({ isRegistered: false });
        
        wx.showModal({
          title: '您已注册',
          content: result.message || '您已注册，请前往首页',
          confirmText: '前往首页',
          cancelText: '留在本页',
          success: (res) => {
            if (res.confirm) {
              // 更新本地用户信息（从云函数获取最新的用户信息）
              const userInfo = {
                _openid: userOpenid,
                openid: userOpenid, // 确保有 openid 字段
                isRegistered: true
              };
              wx.setStorageSync('userInfo', userInfo);
              
              const app = getApp();
              if (app && app.globalData) {
                app.globalData.userInfo = userInfo;
                app.globalData.isRegistered = true;
              }
              
              wx.switchTab({
                url: '/pages/index/index'
              });
            }
          }
        });
      } else if (result.code === 401) {
        // token错误，需要重新登录
        wx.hideLoading();
        this.setData({ isSubmitting: false });
        
        wx.showModal({
          title: '登录过期',
          content: '登录信息已过期，请重新登录',
          showCancel: false,
          success: () => {
            wx.redirectTo({
              url: '/pages/login/login'
            });
          }
        });
      } else {
        // 其他错误
        wx.hideLoading();
        this.setData({ isSubmitting: false });
        
        wx.showToast({
          title: result.message || '注册失败，请重试',
          icon: 'none',
          duration: 3000
        });
      }
      
    } catch (error) {
      console.error('注册过程出错:', error);
      wx.hideLoading();
      this.setData({ isSubmitting: false });
      
      let errorMsg = '提交失败，请重试';
      if (error.errMsg) {
        if (error.errMsg.includes('invalid parameters')) {
          errorMsg = '数据格式错误，请检查填写内容';
        } else if (error.errMsg.includes('cloud.callFunction:fail')) {
          errorMsg = '网络错误，请检查网络连接';
        } else if (error.errMsg.includes('uploadFile:fail')) {
          errorMsg = '头像上传失败，请稍后重试';
        }
      } else if (error.message) {
        errorMsg = error.message;
      }
      
      wx.showToast({
        title: errorMsg,
        icon: 'none',
        duration: 3000
      });
    }
  },

  // 跳过注册，直接进入主页
  skipRegister() {
    wx.showModal({
      title: '跳过注册',
      content: '可以先跳过注册使用基础功能，稍后在个人中心完善信息',
      confirmText: '确定跳过',
      cancelText: '继续填写',
      success: (res) => {
        if (res.confirm) {
          // 直接跳转到主页
          wx.switchTab({
            url: '/pages/index/index'
          });
        }
      }
    });
  },

  // 页面显示时隐藏 Home 按钮
  onShow() {
    if (wx.hideHomeButton) {
      wx.hideHomeButton();
    }
  }
});