// pages/login/login.js
Page({
  data: { 
    isLogging: false,
    loginError: '',
    showAgreementModal: false,
    agreementType: 'user',
    agreementText: '',
    agreementChecked: false,
    fullGreeting: 'hi，欢迎使用上财易物！',
    typedGreeting: '',
    _typingIndex: 0,
    _typingTimer: null
  },

  onLoad() {
    console.log('【login】页面加载');
    
    wx.cloud.init({ 
      env: 'cloud1-8gw6xrycfea6d00b', 
      traceUser: true 
    });
    
    // 检查是否已登录
    this.checkLoginStatus();
  },

  onShow() {
    if (wx.hideHomeButton) {
      wx.hideHomeButton();
    }
    this._startTypewriter();
    // 【新增】每次显示许愿池时更新未读数
  const app = getApp();
  if (app && app.updateTotalUnreadCount) {
    setTimeout(() => {
      app.updateTotalUnreadCount();
    }, 1000);
  }
  },

  // 检查登录状态
  async checkLoginStatus() {
    const token = wx.getStorageSync('token');
    const userInfo = wx.getStorageSync('userInfo');
    
    if (token && userInfo) {
      console.log('【login】发现本地登录信息');
      
      try {
        // 检查session是否有效
        await new Promise((resolve, reject) => {
          wx.checkSession({
            success: resolve,
            fail: reject
          });
        });
        
        // session有效，判断是否已注册
        if (userInfo.isRegistered) {
          console.log('【login】已注册用户，自动跳转到首页');
          wx.switchTab({ url: '/pages/index/index' });
        } else {
          console.log('【login】未注册用户，停留在登录页');
        }
        
      } catch (error) {
        console.log('【login】session失效，需要重新登录');
        wx.removeStorageSync('token');
        wx.removeStorageSync('userInfo');
        wx.removeStorageSync('openid');
      }
    }
  },

  // 登录按钮点击事件 - 使用isNewUser判断
  async onLogin() {
    if (this.data.isLogging) return;
    
    if (!this.data.agreementChecked) {
      wx.showModal({
        title: '请先同意协议',
        content: '请勾选并阅读《用户协议》和《隐私政策》后再继续登录。',
        showCancel: false,
        confirmText: '我知道了'
      });
      return;
    }
    
    this.setData({ isLogging: true, loginError: '' });
    
    try {
      // 1. 获取微信登录凭证
      const { code } = await this.getWxCode();
      
      // 2. 调用云函数处理登录
      wx.showLoading({ title: '登录中...', mask: true });
      
      const cloudRes = await wx.cloud.callFunction({
        name: 'login',
        data: { code: code }
      });
      
      console.log('【登录】云函数返回:', cloudRes.result);
      
      const { openid, isNewUser, token, userInfo } = cloudRes.result;
      
      // 3. 存储用户标识
      wx.setStorageSync('openid', openid);
      wx.setStorageSync('token', token);
      
      // 4. 存储用户信息
      let storedUserInfo;
      if (userInfo) {
        // 如果有用户信息，直接存储
        storedUserInfo = userInfo;
        storedUserInfo.isRegistered = !isNewUser; // 不是新用户就是已注册
      } else {
        // 新用户，创建基础结构
        storedUserInfo = {
          _openid: openid,
          isRegistered: false
        };
      }
      
      console.log('【登录】存储的用户信息:', storedUserInfo);
      wx.setStorageSync('userInfo', storedUserInfo);
      
      wx.hideLoading();
      
      // 5. 根据isNewUser跳转
      if (isNewUser) {
        // 新用户，跳转到注册页
        wx.showToast({ 
          title: '欢迎新用户', 
          icon: 'success',
          duration: 1500
        });
        
        setTimeout(() => {
          wx.navigateTo({
            url: '/pages/register/register'
          });
        }, 1500);
        
      } else {
        // 不是新用户（已注册用户），直接进入首页
        wx.showToast({ 
          title: '登录成功', 
          icon: 'success',
          duration: 1500
        });
        
        // 更新全局数据
        const app = getApp();
        if (app && app.globalData) {
          app.globalData.userInfo = storedUserInfo;
          app.globalData.isRegistered = true;
        }
        
        setTimeout(() => {
          wx.switchTab({ url: '/pages/index/index' });
        }, 1500);
      }
      
    } catch (error) {
      console.error('登录失败:', error);
      wx.hideLoading();
      wx.showToast({ 
        title: '登录失败，请重试', 
        icon: 'none',
        duration: 2000
      });
      this.setData({ 
        loginError: '登录失败，请检查网络或稍后重试',
        isLogging: false
      });
    }
  },

  // 注册按钮点击事件
  async onRegister() {
    try {
      // 1. 获取微信登录凭证
      const { code } = await this.getWxCode();
      
      // 2. 调用云函数处理登录（获取openid）
      wx.showLoading({ title: '准备注册...' });
      
      const cloudRes = await wx.cloud.callFunction({
        name: 'login',
        data: { code: code }
      });
      
      // 3. 存储用户标识
      const { openid, token } = cloudRes.result;
      wx.setStorageSync('openid', openid);
      wx.setStorageSync('token', token);
      
      // 保存基础用户信息
      wx.setStorageSync('userInfo', {
        _openid: openid,
        isRegistered: false
      });
      
      wx.hideLoading();
      
      // 4. 跳转到注册页面
      wx.navigateTo({
        url: '/pages/register/register'
      });
      
    } catch (error) {
      console.error('注册准备失败:', error);
      wx.hideLoading();
      wx.showToast({ 
        title: '网络错误，请重试', 
        icon: 'none',
        duration: 2000
      });
    }
  },

  getWxCode: () => {
    return new Promise((resolve, reject) => {
      wx.login({
        success: resolve,
        fail: reject
      });
    });
  },

  onToggleAgreementCheck() {
    this.setData({ agreementChecked: !this.data.agreementChecked });
  },

  _startTypewriter() {
    if (this.data._typingTimer || this.data.typedGreeting === this.data.fullGreeting) return;
    const interval = 120;
    this.setData({ typedGreeting: '', _typingIndex: 0 });
    const timer = setInterval(() => {
      const i = this.data._typingIndex + 1;
      const text = this.data.fullGreeting.slice(0, i);
      this.setData({ typedGreeting: text, _typingIndex: i });
      if (i >= this.data.fullGreeting.length) {
        clearInterval(this.data._typingTimer);
        this.setData({ _typingTimer: null });
      }
    }, interval);
    this.setData({ _typingTimer: timer });
  },

  // 其他函数保持不变...
  showUserAgreement() {
    this.setData({
      showAgreementModal: true,
      agreementType: 'user',
      agreementText: this._getAgreementText('user')
    });
  },

  showPrivacyPolicy() {
    this.setData({
      showAgreementModal: true,
      agreementType: 'privacy',
      agreementText: this._getAgreementText('privacy')
    });
  },

  onCloseAgreement() {
    this.setData({ showAgreementModal: false });
  },

  onAgreeAgreement() {
    wx.showToast({ title: '已同意相关协议', icon: 'success' });
    this.setData({ showAgreementModal: false });
  },

  _getAgreementText(type) {
    if (type === 'privacy') {
      return '我们会按照隐私政策收集和使用您的信息，包括但不限于昵称、头像、OpenID 以及会话信息。这些信息仅用于账号识别、功能提供与安全风控，不会用于未授权的用途。';
    }
    return '用户协议约定了本平台的使用规则与您的权利义务。请在继续使用前仔细阅读并同意，以确保您的合法权益得到保障。';
  }
});