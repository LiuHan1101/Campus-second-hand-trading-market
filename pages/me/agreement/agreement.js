// pages/agreement/agreement.js
Page({
  /**
   * 页面的初始数据
   */
  data: {
    hasRead: false, // 是否已阅读完（用于控制按钮状态）
    scrollHeight: 0, // 滚动区域高度
  },

  /**
   * 生命周期函数--监听页面加载
   */
  onLoad(options) {
    console.log('用户协议页面加载');
    
    // 获取系统信息，计算滚动区域高度
    this.calculateScrollHeight();
  },

  /**
   * 计算滚动区域高度
   */
  calculateScrollHeight() {
    const systemInfo = wx.getSystemInfoSync();
    const windowHeight = systemInfo.windowHeight;
    // 计算可用高度：窗口高度 - 头部高度 - 底部按钮高度
    const scrollHeight = windowHeight - 200 - 140; // 减去头部和按钮区域
    
    this.setData({
      scrollHeight: scrollHeight
    });
  },

  /**
   * 滚动事件
   */
  onScroll(e) {
    // 如果已经滚到底部，标记为已阅读
    const { scrollHeight, scrollTop } = e.detail;
    const clientHeight = this.data.scrollHeight;
    
    // 判断是否滚动到底部（留50rpx的容差）
    if (scrollHeight - scrollTop - clientHeight < 200) {
      if (!this.data.hasRead) {
        this.setData({
          hasRead: true
        });
        
        // 提示用户已阅读完成
        wx.showToast({
          title: '已阅读完毕',
          icon: 'success',
          duration: 1500
        });
      }
    }
  },

  /**
   * 同意协议
   */
  onAgree() {
    if (!this.data.hasRead) {
      wx.showModal({
        title: '提示',
        content: '请仔细阅读并理解完整的用户协议内容',
        confirmText: '继续阅读',
        cancelText: '知道了',
        showCancel: true
      });
      return;
    }

    console.log('用户同意协议');
    
    // 1. 存储用户同意状态
    try {
      wx.setStorageSync('hasAgreedToTerms', true);
      wx.setStorageSync('agreementVersion', '20251209');
      wx.setStorageSync('agreementAgreedTime', new Date().getTime());
      
      console.log('协议同意状态已保存');
    } catch (error) {
      console.error('保存协议状态失败:', error);
    }

    // 2. 显示成功提示
    wx.showToast({
      title: '感谢您的信任与支持',
      icon: 'success',
      duration: 2000
    });

    // 3. 返回上一页或跳转到首页
    setTimeout(() => {
      const pages = getCurrentPages();
      if (pages.length > 1) {
        // 如果有上一页，返回
        wx.navigateBack();
      } else {
        // 如果是首次进入，跳转到首页
        wx.switchTab({
          url: '/pages/index/index'
        });
      }
    }, 1500);
  },

  /**
   * 不同意协议
   */
  onDisagree() {
    wx.showModal({
      title: '退出提示',
      content: '您需要同意用户协议才能使用上财易物小程序。如果不同意协议，将无法使用本小程序。',
      confirmText: '重新阅读',
      cancelText: '坚持退出',
      success: (res) => {
        if (res.confirm) {
          // 重新阅读，滚动到顶部
          this.scrollToTop();
        } else if (res.cancel) {
          // 退出小程序
          this.exitMiniProgram();
        }
      }
    });
  },

  /**
   * 滚动到顶部
   */
  scrollToTop() {
    // 可以通过设置scroll-top实现
    const query = wx.createSelectorQuery();
    query.select('.agreement-content').boundingClientRect();
    query.exec((res) => {
      if (res[0]) {
        this.setData({
          scrollTop: 0
        });
      }
    });
  },

  /**
   * 退出小程序
   */
  exitMiniProgram() {
    wx.showToast({
      title: '退出小程序',
      icon: 'none',
      duration: 1500
    });
    
    // 延迟后退出
    setTimeout(() => {
      wx.navigateBackMiniProgram({
        success: () => {
          console.log('退出小程序成功');
        },
        fail: (err) => {
          console.error('退出小程序失败:', err);
          // 如果退出失败，返回到首页
          wx.switchTab({
            url: '/pages/index/index'
          });
        }
      });
    }, 1500);
  },

  /**
   * 生命周期函数--监听页面初次渲染完成
   */
  onReady() {

  },

  /**
   * 生命周期函数--监听页面显示
   */
  onShow() {

  },

  /**
   * 生命周期函数--监听页面隐藏
   */
  onHide() {

  },

  /**
   * 生命周期函数--监听页面卸载
   */
  onUnload() {

  },

  /**
   * 页面相关事件处理函数--监听用户下拉动作
   */
  onPullDownRefresh() {

  },

  /**
   * 页面上拉触底事件的处理函数
   */
  onReachBottom() {

  },

  /**
   * 用户点击右上角分享
   */
  onShareAppMessage() {
    return {
      title: '上财易物用户协议',
      path: '/pages/agreement/agreement'
    };
  }
});