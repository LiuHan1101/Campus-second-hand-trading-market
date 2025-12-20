// pages/chatdetail/chatdetail.js
// 简化头像处理，统一使用与个人主页相同的头像
Page({
  data: {
    messages: [],
    inputValue: '',
    canSend: false,
    scrollTop: 0,
    showConfirmBubble: false,
    showTransactionConfirmBubble: false,
    transactionInfo: null,
    transactionId: null,
    transactionDetail: { title: '', time: '', location: '', remark: '', price: '' },
    
    inputHeight: 44,
    safeAreaBottom: 0,
    timeSeparatorThresholdMinutes: 5,
    useCenteredTimeSeparator: true,
    sellerInfo: { 
      nickname: '商家', 
      avatar: '/miniprogram/images/avatar.png',  // 修改为默认本地路径
      userId: null, 
      college: '' 
    },
    currentUserInfo: { 
      nickname: '我', 
      avatar: '/miniprogram/images/avatar.png',  // 修改为默认本地路径
      userId: null 
    },
    postInfo: null,
    isLoading: true,
    chatId: null,
    sessionId: null,
    // 分页相关
    pageSize: 20,
    hasMore: true,
    oldestTime: null,
    isPaging: false
  },
  
  onLoad(options) {
    console.log('聊天参数:', options);
    
    // 处理交易确认消息（已禁用气泡触发，仅规范化初始消息以防 [object Object]）
    if (options.chatData) {
      try {
        const chatData = JSON.parse(decodeURIComponent(options.chatData));
        if (chatData && chatData.initialMessage) {
          const normalizedMsg = typeof chatData.initialMessage === 'string'
            ? chatData.initialMessage
            : JSON.stringify(chatData.initialMessage);
          this.setData({
            transactionInfo: {
              message: normalizedMsg,
              postId: chatData.postId,
              postTitle: chatData.postTitle
            },
            // 彻底关闭交易确认气泡的显示
            showTransactionConfirmBubble: false
          });
        }
      } catch (error) {
        console.error('解析交易确认数据失败:', error);
      }
    }
    
    // 初始化云开发
    wx.cloud.init({
      env: 'cloud1-8gw6xrycfea6d00b',
      traceUser: true
    });
    
    // 获取系统信息
    wx.getWindowInfo({
      success: (res) => {
        this.setData({ safeAreaBottom: res.screenHeight - res.safeArea.bottom });
      }
    });
    
    this.initChat(options);
  },

  onShow() {
    // 每次进入聊天界面，尝试将会话未读数清零
    this.ensureClearUnread();
    
    // 【新增】确保全局未读数更新
    const app = getApp();
    if (app && app.updateTotalUnreadCount) {
      setTimeout(() => {
        app.updateTotalUnreadCount();
      }, 500);
    }
  },

  onUnload() {
    this.msgWatcher && this.msgWatcher.close();
    // 退出时再次清零，防止时序导致列表未同步
    this.ensureClearUnread && this.ensureClearUnread();
    
    // 【新增】页面卸载时，更新全局未读数（重要！）
    const app = getApp();
    if (app && app.updateTotalUnreadCount) {
      app.updateTotalUnreadCount();
    }
  },

  onHide() {
    // 进入后台或切换页面时，做一次兜底清零
    this.ensureClearUnread && this.ensureClearUnread();
    
    // 【新增】页面隐藏时，更新全局未读数
    const app = getApp();
    if (app && app.updateTotalUnreadCount) {
      app.updateTotalUnreadCount();
    }
  },

  // ==================== 用户信息获取函数 ====================

  // 获取当前用户信息（简化版）
  async getCurrentUserInfo() {
    try {
      const { result } = await wx.cloud.callFunction({ name: 'getUserInfo' });
      if (!result || !result.success || !result.data) throw new Error('获取用户信息失败');
      
      const u = result.data;
      
      // 处理头像：如果是云存储，获取临时URL
      let avatar = u.avatar || u.avatarUrl || '/miniprogram/images/avatar.png';
      if (avatar && avatar.startsWith('cloud://')) {
        try {
          const tempResult = await wx.cloud.getTempFileURL({
            fileList: [avatar]
          });
          avatar = tempResult.fileList[0].tempFileURL || avatar;
        } catch (error) {
          console.warn('获取当前用户头像临时URL失败:', error);
        }
      }
      
      return {
        userId: u.openid,
        nickname: u.nickname || '我',
        avatar: avatar,
        college: u.college || ''
      };
    } catch (error) {
      console.error('获取当前用户信息失败:', error);
      return {
        nickname: '我',
        avatar: '/miniprogram/images/avatar.png',
        userId: null,
        college: ''
      };
    }
  },

  // 获取卖家信息（简化版）
  async getSellerInfo(sellerId) {
    try {
      const db = wx.cloud.database();
      
      // 尝试多种查询方式
      let userData = null;
      
      // 方式1：直接通过ID查询
      try {
        const byId = await db.collection('users').doc(sellerId).get();
        userData = byId.data;
      } catch (_) {}
      
      // 方式2：通过openid查询
      if (!userData) {
        const byOpenid = await db.collection('users').where({ openid: sellerId }).limit(1).get();
        userData = byOpenid.data[0] || null;
      }
      
      // 方式3：通过_openid查询
      if (!userData) {
        const byUnderOpenid = await db.collection('users').where({ _openid: sellerId }).limit(1).get();
        userData = byUnderOpenid.data[0] || null;
      }
      
      if (userData) {
        // 处理头像
        let avatar = userData.avatar || userData.avatarUrl || '/miniprogram/images/avatar.png';
        if (avatar && avatar.startsWith('cloud://')) {
          try {
            const tempResult = await wx.cloud.getTempFileURL({
              fileList: [avatar]
            });
            avatar = tempResult.fileList[0].tempFileURL || avatar;
          } catch (error) {
            console.warn('获取卖家头像临时URL失败:', error);
          }
        }
        
        return {
          nickname: userData.nickname || userData.nickName || '商家',
          avatar: avatar,
          userId: userData.openid || userData._openid || sellerId,
          college: userData.college || ''
        };
      }
    } catch (error) {
      console.error('获取卖家信息失败:', error);
    }
    
    return {
      nickname: '商家',
      avatar: '/miniprogram/images/avatar.png',
      userId: sellerId,
      college: ''
    };
  },

  // 获取用户信息（简化版）
  async getUserInfo(userId) {
    try {
      const db = wx.cloud.database();
      
      let userData = null;
      
      // 尝试多种查询方式
      try {
        const byId = await db.collection('users').doc(userId).get();
        userData = byId.data;
      } catch (_) {}
      
      if (!userData) {
        const byOpenid = await db.collection('users').where({ openid: userId }).limit(1).get();
        userData = byOpenid.data[0] || null;
      }
      
      if (!userData) {
        const byUnderOpenid = await db.collection('users').where({ _openid: userId }).limit(1).get();
        userData = byUnderOpenid.data[0] || null;
      }
      
      // 处理头像
      if (userData) {
        let avatar = userData.avatar || userData.avatarUrl || '';
        if (avatar && avatar.startsWith('cloud://')) {
          try {
            const tempResult = await wx.cloud.getTempFileURL({
              fileList: [avatar]
            });
            userData.avatar = tempResult.fileList[0].tempFileURL || avatar;
          } catch (error) {
            console.warn('获取用户头像临时URL失败:', error);
          }
        }
      }
      
      return userData;
    } catch (error) {
      console.error('获取用户信息失败:', error);
      return null;
    }
  },

  // ==================== 核心业务函数 ====================

  // 初始化聊天
  async initChat(options) {
    this.setData({ isLoading: true });
    
    try {
      // 1. 获取当前用户信息
      const currentUserInfo = await this.getCurrentUserInfo();
      
      // 2. 获取卖家和商品信息
      let { sellerInfo, postInfo, presetChatId, presetSessionId } = await this.getChatData(options, currentUserInfo);
      
      // 3. 处理商品图片
      if (postInfo?.images?.length > 0) {
        const processedImages = [];
        for (let img of postInfo.images) {
          if (img && img.startsWith('cloud://')) {
            try {
              const tempResult = await wx.cloud.getTempFileURL({
                fileList: [img]
              });
              processedImages.push(tempResult.fileList[0].tempFileURL || img);
            } catch (error) {
              processedImages.push(img);
            }
          } else {
            processedImages.push(img);
          }
        }
        postInfo.images = processedImages;
      }
      
      // 4. 设置数据
      this.setData({ 
        sellerInfo, 
        currentUserInfo, 
        postInfo, 
        chatId: presetChatId || null,
        sessionId: presetSessionId || null
      });
      
      // 5. 设置页面标题
      wx.setNavigationBarTitle({ title: `与${sellerInfo.nickname}聊天` });
      
      // 6. 自聊保护
      if (sellerInfo.userId && currentUserInfo.userId && String(sellerInfo.userId) === String(currentUserInfo.userId)) {
        wx.showToast({ title: '不能与自己私信', icon: 'none' });
        setTimeout(() => { wx.navigateBack({ fail: () => wx.switchTab({ url: '/pages/index/index' }) }); }, 800);
        return;
      }

      // 7. 创建聊天会话
      if (sellerInfo.userId && currentUserInfo.userId && !this.data.chatId) {
        const chatId = await this.getOrCreateChatSession();
        if (chatId) {
          this.setData({ chatId });
        }
      }
      
      // 8. 加载历史消息
      await this.loadChatHistory();
      
      // 9. 开启实时监听，并做已读清零
      this.startMessageWatch && this.startMessageWatch();
      await this.ensureClearUnread();
      
      // 10. 检查是否存在待处理的交易
      await this.checkPendingTransactions();
      
      // 11. 添加欢迎消息
      if (this.data.messages.length === 0) {
        await this.addWelcomeMessage();
      }
      
    } catch (error) {
      console.error('初始化失败:', error);
      this.handleInitError();
    } finally {
      this.setData({ isLoading: false });
      this.scrollToBottom();
    }
  },

  // 清零当前会话的未读数
  async ensureClearUnread() {
    try {
      const db = wx.cloud.database();
      const _cmd = db.command;
      const me = this.data.currentUserInfo && this.data.currentUserInfo.userId;
      if (!me) return;

      // 优先使用已知的 sessionId
      const sessionId = this.data.sessionId;
      if (sessionId) {
        await db.collection('chat_sessions').doc(sessionId)
          .update({ data: { [`unread.${me}`]: 0 } });
          // 【新增】清零后更新全局未读数
  const app = getApp();
  if (app && app.updateTotalUnreadCount) {
    app.updateTotalUnreadCount();
  }
        return;
      }

      // 退化：根据双方 openid 查找会话并清零
      const u1 = me;
      const u2 = this.data.sellerInfo && this.data.sellerInfo.userId;
      if (!u1 || !u2) return;
      const res = await db.collection('chat_sessions')
        .where(_cmd.or([
          { user1Id: u1, user2Id: u2 },
          { user1Id: u2, user2Id: u1 }
        ]))
        .limit(1)
        .get();
      const doc = res.data && res.data[0];
      if (doc && doc._id) {
        await db.collection('chat_sessions').doc(doc._id)
          .update({ data: { [`unread.${me}`]: 0 } });
        // 缓存 sessionId 以便后续使用
        if (!this.data.sessionId) this.setData({ sessionId: doc._id });
        
        // 【新增】更新全局未读数
        const app = getApp();
        if (app && app.updateTotalUnreadCount) {
          app.updateTotalUnreadCount();
        }
      }
    } catch (e) {
      console.warn('ensureClearUnread 失败(可忽略):', e);
    }
  },

  // 获取聊天数据
  async getChatData(options, currentUserInfo) {
    if (options.chatId && options.userId) {
      // 从会话列表跳转
      const sellerInfo = await this.getSellerInfo(options.userId);
      const presetSessionId = options.sessionId || null;
      return { sellerInfo, postInfo: null, presetChatId: options.chatId, presetSessionId };
      
    } else if (options.targetUserId) {
      // 从个人主页等入口跳转
      const targetOpenid = options.targetUserId;
      const nicknameFromOptions = options.targetNickname ? decodeURIComponent(options.targetNickname) : '';
      const sellerInfo = await this.getSellerInfo(targetOpenid);
      
      // 如果从参数中获取了昵称但数据库中没有，使用参数中的昵称
      if (nicknameFromOptions && sellerInfo.nickname === '商家') {
        sellerInfo.nickname = nicknameFromOptions;
      }
      
      return { sellerInfo, postInfo: null, presetChatId: null };
      
    } else if (options.chatData) {
      return await this.handleChatListEntry(options);
      
    } else if (options.postId) {
      return await this.handleProductDetailEntry(options);
    }
    
    return {
      sellerInfo: { 
        nickname: '商家', 
        avatar: '/miniprogram/images/avatar.png',
        userId: null, 
        college: '' 
      },
      postInfo: null,
      presetChatId: null
    };
  },

  // 从聊天列表进入
  async handleChatListEntry(options) {
    try {
      const chatData = JSON.parse(decodeURIComponent(options.chatData));
      console.log('解析后的聊天数据:', chatData);
      
      // 获取卖家信息
      let sellerInfo;
      if (chatData.sellerId) {
        sellerInfo = await this.getSellerInfo(chatData.sellerId);
        
        // 如果聊天数据中有额外的卖家信息，进行补充
        if (chatData.sellerNickname && sellerInfo.nickname === '商家') {
          sellerInfo.nickname = chatData.sellerNickname;
        }
        if (chatData.sellerCollege) {
          sellerInfo.college = chatData.sellerCollege;
        }
        
      } else if (chatData.publisherId) {
        sellerInfo = await this.getSellerInfo(chatData.publisherId);
      } else {
        sellerInfo = {
          nickname: chatData.sellerNickname || '商家',
          avatar: '/miniprogram/images/avatar.png',
          userId: null,
          college: chatData.sellerCollege || ''
        };
      }
      
      // 获取商品信息
      let postInfo = null;
      if (chatData.postId) {
        postInfo = await this.getPostInfo(chatData.postId);
        if (!postInfo) {
          postInfo = {
            id: chatData.postId,
            title: chatData.postTitle || '相关商品',
            price: chatData.postPrice,
            images: chatData.postImage ? [chatData.postImage] : []
          };
        }
      }
      
      return { sellerInfo, postInfo };
    } catch (error) {
      console.error('处理聊天列表数据失败:', error);
      throw error;
    }
  },

  // 从商品详情页进入
  async handleProductDetailEntry(options) {
    // 获取商品信息
    const postInfo = await this.getPostInfo(options.postId);
    
    // 获取卖家信息
    let sellerInfo;
    if (postInfo) {
      // 先获取基本卖家信息
      const sellerOpenid = postInfo._openid || postInfo.publisherOpenid || postInfo.sellerOpenid;
      
      if (sellerOpenid) {
        sellerInfo = await this.getSellerInfo(sellerOpenid);
      } else {
        sellerInfo = {
          nickname: postInfo.sellerName || '商家',
          avatar: '/miniprogram/images/avatar.png',
          college: postInfo.sellerCollege || '',
          userId: null
        };
      }
      
      // 如果商品信息中有额外信息，进行补充
      if (postInfo.sellerName && sellerInfo.nickname === '商家') {
        sellerInfo.nickname = postInfo.sellerName;
      }
      if (postInfo.sellerCollege) {
        sellerInfo.college = postInfo.sellerCollege;
      }
    } else {
      sellerInfo = { 
        nickname: '商家', 
        avatar: '/miniprogram/images/avatar.png',
        userId: null, 
        college: '' 
      };
    }
    
    return { sellerInfo, postInfo };
  },

  // 获取商品信息
  async getPostInfo(postId) {
    try {
      const db = wx.cloud.database();
      const postRes = await db.collection('POST').doc(postId).get();
      return postRes && postRes.data ? postRes.data : null;
    } catch (error) {
      console.error('获取商品信息失败:', error);
      return null;
    }
  },

  // 初始化错误处理
  async handleInitError() {
    wx.showToast({ title: '聊天初始化失败', icon: 'none' });
    
    this.setData({
      messages: [{ 
        text: '你好！有什么可以帮你的吗？', 
        sender: 'received', 
        time: this.formatTime(new Date()),
        avatar: '/miniprogram/images/avatar.png'
      }]
    });
  },

  // 获取或创建聊天会话
  async getOrCreateChatSession() {
    const { sellerInfo, currentUserInfo, postInfo } = this.data;
    
    if (!sellerInfo.userId || !currentUserInfo.userId) {
      console.log('用户信息不完整，跳过创建会话');
      return null;
    }
    
    try {
      const db = wx.cloud.database();
      // 若已有预设 chatId（来自跳转参数），直接使用且同步 sessionId
      if (this.data.chatId) {
        try {
          const sess = await db.collection('chat_sessions').where({ chatId: this.data.chatId }).limit(1).get();
          if (sess.data && sess.data.length > 0) {
            this.setData({ sessionId: sess.data[0]._id });
          }
          return this.data.chatId;
        } catch (e) {
          console.warn('根据预设 chatId 查询会话失败:', e);
        }
      }
      const baseChatId = [currentUserInfo.userId, sellerInfo.userId].sort().join('_');
      
      // 尝试获取已有会话文档
      const chatSessionRes = await db.collection('chat_sessions')
        .where({ chatId: baseChatId })
        .limit(1)
        .get();
        
      if (chatSessionRes.data && chatSessionRes.data.length > 0) {
        this.setData({ sessionId: chatSessionRes.data[0]._id });
      }
      
      return baseChatId;
    } catch (error) {
      console.error('创建聊天会话失败:', error);
      return null;
    }
  },

  // 加载最新一页聊天历史（末尾20条）
  async loadChatHistory() {
    const { sellerInfo, currentUserInfo, chatId } = this.data;
    
    if (!sellerInfo.userId || !currentUserInfo.userId) {
      console.log('用户信息不完整，跳过加载历史');
      return;
    }
    
    try {
      const db = wx.cloud.database();
      let chatRes;
      const baseQuery = chatId
        ? db.collection('chat_messages').where({ chatId })
        : db.collection('chat_messages').where({
            $or: [
              { fromUserId: currentUserInfo.userId, toUserId: sellerInfo.userId },
              { fromUserId: sellerInfo.userId, toUserId: currentUserInfo.userId }
            ]
          });

      // 先取最新的 pageSize 条（按时间倒序再反转）
      chatRes = await baseQuery
        .orderBy('createTime', 'desc')
        .limit(this.data.pageSize)
        .get();
      
      // 处理消息数据
      const messages = [];
      const latest = (chatRes.data || []).slice().reverse();
      for (const msg of latest) {
        const isSent = msg.fromUserId === currentUserInfo.userId;
        
        // 确定使用哪个头像
        let avatarUrl;
        if (isSent) {
          // 自己发送的消息，使用自己的头像
          avatarUrl = currentUserInfo.avatar;
        } else {
          // 对方发送的消息，使用卖家头像
          avatarUrl = sellerInfo.avatar;
        }
        
        // 如果消息中存储了头像且不是默认头像，尝试使用消息中的头像
        if (msg.fromUserAvatar && msg.fromUserAvatar !== '/miniprogram/images/avatar.png') {
          let msgAvatar = msg.fromUserAvatar;
          
          // 处理云存储头像
          if (msgAvatar && msgAvatar.startsWith('cloud://')) {
            try {
              const tempResult = await wx.cloud.getTempFileURL({
                fileList: [msgAvatar]
              });
              msgAvatar = tempResult.fileList[0].tempFileURL || msgAvatar;
            } catch (cloudError) {
              console.warn('处理消息中云存储头像失败:', cloudError);
            }
          }
          
          avatarUrl = msgAvatar;
        }
        
        const baseItem = {
          id: msg._id,
          text: msg.content,
          sender: isSent ? 'sent' : 'received',
          time: this.formatTime(msg.createTime),
          avatar: avatarUrl || '/miniprogram/images/avatar.png',
          type: msg.type || 'text',
          createTime: msg.createTime,
          showTime: false
        };
        messages.push(baseItem);

      }
      
      // 插入时间分隔
      const decorated = this.decorateMessagesWithTime(messages);
      const oldest = latest.length ? latest[0].createTime : null;
      const hasMore = (chatRes.data || []).length === this.data.pageSize; // 可能还有更早的
      this.setData({ messages: decorated, oldestTime: oldest, hasMore });
    } catch (error) {
      console.error('加载聊天记录失败:', error);
    }
  },

  // 上拉加载更早的消息（滚动到顶部触发）
  async loadMoreHistory() {
    if (this.data.isPaging || !this.data.hasMore || !this.data.oldestTime) return;
    this.setData({ isPaging: true });
    const { sellerInfo, currentUserInfo, chatId, pageSize, oldestTime } = this.data;
    try {
      const db = wx.cloud.database();
      const _ = db.command;
      const baseQuery = chatId
        ? db.collection('chat_messages').where({ chatId, createTime: _.lt(oldestTime) })
        : db.collection('chat_messages').where({
            $or: [
              { fromUserId: currentUserInfo.userId, toUserId: sellerInfo.userId },
              { fromUserId: sellerInfo.userId, toUserId: currentUserInfo.userId }
            ],
            createTime: _.lt(oldestTime)
          });

      const res = await baseQuery.orderBy('createTime', 'desc').limit(pageSize).get();
      const batch = (res.data || []).slice().reverse();
      if (!batch.length) {
        this.setData({ hasMore: false, isPaging: false });
        return;
      }

      const prependMsgs = [];
      for (const msg of batch) {
        const isSent = msg.fromUserId === currentUserInfo.userId;
        let avatarUrl = isSent ? this.data.currentUserInfo.avatar : this.data.sellerInfo.avatar;
        if (msg.fromUserAvatar && msg.fromUserAvatar !== '/miniprogram/images/avatar.png') {
          let msgAvatar = msg.fromUserAvatar;
          if (msgAvatar && msgAvatar.startsWith('cloud://')) {
            try {
              const tempResult = await wx.cloud.getTempFileURL({ fileList: [msgAvatar] });
              msgAvatar = tempResult.fileList[0].tempFileURL || msgAvatar;
            } catch (_) {}
          }
          avatarUrl = msgAvatar;
        }
        const baseItem = {
          id: msg._id,
          text: msg.content,
          sender: isSent ? 'sent' : 'received',
          time: this.formatTime(msg.createTime),
          avatar: avatarUrl || '/miniprogram/images/avatar.png',
          type: msg.type || 'text',
          createTime: msg.createTime,
          showTime: false
        };
        prependMsgs.push(baseItem);
        if (msg.transactionId) {
          prependMsgs.push({
            id: `txhint_${msg._id}`,
            text: '该消息关联交易。取消/确认请前往 我的-进行中 处理。',
            sender: isSent ? 'sent' : 'received',
            time: this.formatTime(msg.createTime),
            avatar: avatarUrl || '/miniprogram/images/avatar.png',
            type: 'text',
            createTime: msg.createTime
          });
        }
      }

      // 在现有消息前插入，并按时间分隔装饰
      const combined = this.decorateMessagesWithTime([...prependMsgs, ...this.data.messages.filter(m => m.type !== 'time-separator')]);
      const newOldest = batch[0].createTime;
      const more = (res.data || []).length === pageSize;
      this.setData({ messages: combined, oldestTime: newOldest, hasMore: more, isPaging: false });
    } catch (e) {
      console.error('加载更多历史失败:', e);
      this.setData({ isPaging: false });
    }
  },

  // 添加欢迎消息
  async addWelcomeMessage() {
    const now = new Date();
    
    const welcomeMessage = {
      text: `你好！我是${this.data.sellerInfo.nickname}，有什么可以帮你的吗？`,
      sender: 'received',
      time: this.formatTime(now),
      avatar: this.data.sellerInfo.avatar
    };
    
    const updated = this.decorateAppend([...this.data.messages], welcomeMessage);
    this.setData({ messages: updated });
  },

  // 发送消息
  async sendMessage() {
    const messageText = this.data.inputValue.trim();
    if (!messageText) return;
    
    const now = new Date();
    const timeString = this.formatTime(now);
    
    // 1. 创建本地消息
    const newMessage = {
      id: `temp_${Date.now()}`,
      text: messageText,
      sender: 'sent',
      time: timeString,
      avatar: this.data.currentUserInfo.avatar,
      type: 'text',
      createTime: now,
      showTime: false
    };
    
    const updated = this.decorateAppend([...this.data.messages], newMessage);
    this.setData({
      messages: updated,
      inputValue: '',
      inputHeight: 44
    });
    
    this.scrollToBottom();
    
    try {
      // 2. 通过云函数发送消息
      const res = await wx.cloud.callFunction({
        name: 'sendMessage',
        data: {
          receiverId: this.data.sellerInfo.userId,
          type: 'text',
          content: messageText,
          postId: this.data.postInfo?.id || '',
          transactionId: this.data.transactionId || '',
          chatId: this.data.chatId || ''
        }
      });
      
      const { result } = res || {};
      if (result && result.success && result.chatId && !this.data.chatId) {
        this.setData({ chatId: result.chatId });
        
        // 同步查询会话文档ID
        try {
          const db = wx.cloud.database();
          const sess = await db.collection('chat_sessions').where({ chatId: result.chatId }).limit(1).get();
          if (sess.data && sess.data.length > 0) {
            this.setData({ sessionId: sess.data[0]._id });
          }
        } catch (e) {
          console.warn('获取会话文档ID失败:', e);
        }
        
        this.startMessageWatch();
      }
    } catch (error) {
      console.error('发送失败:', error);
      wx.showToast({ title: '发送失败', icon: 'none' });
    }
  },

  // 保存消息到数据库
  async saveMessageToDatabase(content) {
    const { sellerInfo, currentUserInfo, chatId, postInfo } = this.data;
    
    if (!currentUserInfo.userId || !sellerInfo.userId) return;
    
    try {
      const db = wx.cloud.database();
      const now = new Date();
      
      const messageData = {
        content: content,
        fromUserId: currentUserInfo.userId,
        fromUserName: currentUserInfo.nickname,
        fromUserAvatar: currentUserInfo.avatar,
        toUserId: sellerInfo.userId,
        toUserName: sellerInfo.nickname,
        toUserAvatar: sellerInfo.avatar,
        chatId: chatId || '',
        postId: postInfo?.id || '',
        postTitle: postInfo?.title || '',
        type: 'text',
        isRead: false,
        createTime: now
      };
      
      const result = await db.collection('chat_messages').add({ data: messageData });
      
      // 更新会话：递增对方的未读计数（使用 per-user 映射 unread.<userId>）
      if (chatId) {
        const recipientId = this.data.sellerInfo && this.data.sellerInfo.userId;
        if (recipientId) {
          const incField = {};
          incField[`unread.${recipientId}`] = db.command.inc(1);
          if (this.data.sessionId) {
            await db.collection('chat_sessions').doc(this.data.sessionId).update({
              data: {
                lastMessage: content,
                lastMessageTime: now,
                ...incField
              }
            });
          } else {
            await db.collection('chat_sessions').where({ chatId }).update({
              data: {
                lastMessage: content,
                lastMessageTime: now,
                ...incField
              }
            });
          }
        }
      }
      
      return result._id;
    } catch (error) {
      console.error('保存消息失败:', error);
      throw error;
    }
  },

  // ======== 实时与已读回执 ========
  startMessageWatch() {
    if (!this.data.chatId) return;
    const db = wx.cloud.database();
    this.msgWatcher && this.msgWatcher.close();
    this.msgWatcher = db.collection('chat_messages')
      .where({ chatId: this.data.chatId })
      .orderBy('createTime', 'asc')
      .watch({
        onChange: async snapshot => {
          await this.loadChatHistory();
          this.scrollToBottom();
          // 收到变更后即刻做已读回执（双保险：消息表+会话未读）
          await this.markRead();
          await this.ensureClearUnread();
        },
        onError: err => console.error('消息监听失败:', err)
      });
  },

  async markRead() {
    if (!this.data.chatId || !this.data.currentUserInfo.userId) return;
    const db = wx.cloud.database();
    const _ = db.command;
    try {
      // 读取会话未读值（调试）
      try {
        const sid = this.data.sessionId;
        if (sid) {
          const sdoc = await db.collection('chat_sessions').doc(sid).get();
          console.log('[markRead] before unread:', sdoc.data && sdoc.data.unread);
        } else {
          const sres = await db.collection('chat_sessions').where({ chatId: this.data.chatId }).limit(1).get();
          console.log('[markRead] before unread (by chatId):', sres.data && sres.data[0] && sres.data[0].unread);
        }
      } catch (e) {
        console.warn('[markRead] read session for debug failed:', e);
      }

      await db.collection('chat_messages')
        .where({ chatId: this.data.chatId, toUserId: this.data.currentUserInfo.userId, isRead: false })
        .update({ data: { isRead: true } });
      // 改为云函数清零，避免客户端权限与键名问题
      try {
        const me = this.data.currentUserInfo.userId;
        await wx.cloud.callFunction({
          name: 'clearUnreadSession',
          data: { sessionId: this.data.sessionId || null, chatId: this.data.chatId, userOpenid: me }
        });
         // 【新增】清零后立即更新全局未读数
  const app = getApp();
  if (app && app.updateTotalUnreadCount) {
    setTimeout(() => {
      app.updateTotalUnreadCount();
    }, 300);
  }
      } catch (err) {
        console.error('[markRead] cloud clear unread failed:', err);
        wx.showToast({ title: '未读清零失败(云函数)', icon: 'none' });
      }

      // 再次读取会话未读值（调试）
      try {
        const sid = this.data.sessionId;
        if (sid) {
          const sdoc = await db.collection('chat_sessions').doc(sid).get();
          console.log('[markRead] after unread:', sdoc.data && sdoc.data.unread);
        } else {
          const sres = await db.collection('chat_sessions').where({ chatId: this.data.chatId }).limit(1).get();
          console.log('[markRead] after unread (by chatId):', sres.data && sres.data[0] && sres.data[0].unread);
        }
      } catch (e) {
        console.warn('[markRead] read session after update failed:', e);
      }
    } catch (e) {
      console.warn('更新已读失败:', e);
      wx.showToast({ title: '标记已读失败', icon: 'none' });
    }
  },

  // ==================== UI交互函数 ====================

  // 格式化时间
  formatTime(time) {
    if (!time) return '';
    const toDate = (ts) => {
      if (!ts) return null;
      if (ts instanceof Date) return ts;
      if (typeof ts === 'string') {
        const d = new Date(ts);
        return isNaN(d.getTime()) ? null : d;
      }
      if (typeof ts === 'number') {
        const ms = ts < 1e12 ? ts * 1000 : ts;
        const d = new Date(ms);
        return isNaN(d.getTime()) ? null : d;
      }
      try {
        const d = new Date(ts);
        return isNaN(d.getTime()) ? null : d;
      } catch (_) {
        return null;
      }
    };

    const date = toDate(time);
    if (!date) return '';
    const now = new Date();
    const diff = now.getTime() - date.getTime();
    if (diff < 60 * 1000) return '刚刚';
    if (diff < 60 * 60 * 1000) return Math.floor(diff / (60 * 1000)) + '分钟前';

    const pad2 = (n) => n.toString().padStart(2, '0');
    const hhmm = `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;

    const y = date.getFullYear();
    const m = date.getMonth();
    const d = date.getDate();
    const nowY = now.getFullYear();
    const nowM = now.getMonth();
    const nowD = now.getDate();
    if (y === nowY && m === nowM && d === nowD) return hhmm;
    const yesterday = new Date(nowY, nowM, nowD - 1);
    if (y === yesterday.getFullYear() && m === yesterday.getMonth() && d === yesterday.getDate()) return `昨天 ${hhmm}`;
    const weekNames = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
    const nowDay = now.getDay();
    const daysFromMonday = (nowDay + 6) % 7;
    const monday = new Date(nowY, nowM, nowD - daysFromMonday);
    const isThisWeek = date >= new Date(monday.getFullYear(), monday.getMonth(), monday.getDate()) && date <= now;
    if (isThisWeek) return `${weekNames[date.getDay()]} ${hhmm}`;
    if (y === nowY) return `${pad2(m + 1)}-${pad2(d)} ${hhmm}`;
    return `${y}-${pad2(m + 1)}-${pad2(d)} ${hhmm}`;
  },

  onInput(e) {
    const v = e.detail.value || '';
    this.setData({ inputValue: v, canSend: v.trim().length > 0 });
  },

  // 点击头像进入个人主页
  onAvatarTap(e) {
    const userId = e.currentTarget.dataset.userid;
    if (!userId) {
      wx.showToast({ title: '用户信息缺失', icon: 'none' });
      return;
    }

    const currentUserId = this.data.currentUserInfo && this.data.currentUserInfo.userId;
    try {
      if (currentUserId && String(userId) === String(currentUserId)) {
        wx.navigateTo({ url: '/pages/me/profile/profile' });
        return;
      }
    } catch (err) {
      console.warn('比较用户ID出错:', err);
    }

    // 统一参数名为 targetOpenId，兼容 profile.js
    wx.navigateTo({ url: `/pages/me/profile/profile?targetOpenId=${encodeURIComponent(userId)}` });
  },

  // ==================== 时间分隔处理 ====================
  decorateMessagesWithTime(list) {
    const { timeSeparatorThresholdMinutes, useCenteredTimeSeparator } = this.data;
    if (!Array.isArray(list) || list.length === 0) return [];
    const result = [];
    let lastTime = null;
    for (const item of list) {
      if (item.type === 'time-separator') {
        result.push(item);
        continue;
      }
      const ts = new Date(item.createTime);
      if (!lastTime || (ts - lastTime) >= timeSeparatorThresholdMinutes * 60 * 1000) {
        if (useCenteredTimeSeparator) {
          result.push({
            id: `sep_${ts.getTime()}_${Math.random().toString(36).slice(2, 8)}`,
            type: 'time-separator',
            text: this.formatTime(ts),
            createTime: ts
          });
        } else {
          item.showTime = true;
        }
      }
      result.push(item);
      if (item.type !== 'time-separator') {
        lastTime = ts;
      }
    }
    return result;
  },

  decorateAppend(current, newMsg) {
    const { timeSeparatorThresholdMinutes, useCenteredTimeSeparator } = this.data;
    const res = Array.isArray(current) ? [...current] : [];
    let i = res.length - 1;
    let lastNonSepTime = null;
    while (i >= 0) {
      const it = res[i];
      if (it && it.type !== 'time-separator') {
        lastNonSepTime = new Date(it.createTime);
        break;
      }
      i--;
    }
    const ts = new Date(newMsg.createTime);
    if (!lastNonSepTime || (ts - lastNonSepTime) >= timeSeparatorThresholdMinutes * 60 * 1000) {
      if (useCenteredTimeSeparator) {
        res.push({
          id: `sep_${ts.getTime()}_${Math.random().toString(36).slice(2, 8)}`,
          type: 'time-separator',
          text: this.formatTime(ts),
          createTime: ts
        });
      } else {
        newMsg.showTime = true;
      }
    }
    res.push(newMsg);
    return res;
  },
  
  onInputLineChange(e) {
    const newHeight = Math.min(Math.max(e.detail.lineCount * 20 + 24, 44), 120);
    this.setData({ inputHeight: newHeight });
  },

  scrollToBottom() {
    setTimeout(() => this.setData({ scrollTop: 999999 }), 100);
  },

  // 触顶加载更多
  onScrollToUpper() {
    this.loadMoreHistory();
  },
  
  // ==================== 交易相关函数（精简后） ====================

  // 显示交易完成提示
  async showTradeCompletion() {
    const { postInfo, sellerInfo, currentUserInfo, transactionDetail, transactionId } = this.data;
    
    console.log('显示交易完成提示，数据:', { postInfo, sellerInfo, currentUserInfo, transactionDetail, transactionId });
    
    // 允许在缺少 postInfo 的情况下继续（从消息列表进入时可能没有 postInfo），
    // 使用 transactionDetail 作为快照数据；sellerInfo 和 transactionId 必须存在。
    if (!sellerInfo || !sellerInfo.userId || !transactionId) {
      console.error('卖家信息或交易ID缺失');
      wx.showToast({ title: '信息不完整', icon: 'none' });
      return;
    }
    
    setTimeout(() => {
      wx.showModal({
        title: '🎉 ',
        content: '交易已完成\n是否立即评价本次交易？',
        showCancel: true,
        cancelText: '稍后评价',
        confirmText: '立即评价',
        confirmColor: '#E8B4B8',
        success: (res) => {
          if (res.confirm) {
            console.log('用户选择立即评价');
            this.goToReviewPage();
          } else {
            console.log('用户选择稍后评价');
            wx.showToast({
              title: '感谢交易！欢迎随时评价',
              icon: 'none',
              duration: 2000
            });
          }
        },
        fail: (error) => {
          console.error('显示弹窗失败:', error);
          this.goToReviewPage();
        }
      });
    }, 800);
  },

  // 调试：模拟交易完成，直接触发评价流程
  async simulateCompleteTrade() {
    const { transactionId, postInfo, transactionDetail, sellerInfo } = this.data;
    // 若无卖家信息，无法评价
    if (!sellerInfo || !sellerInfo.userId) {
      wx.showToast({ title: '卖家信息缺失', icon: 'none' });
      return;
    }

    // 若没有已有交易ID，构造一个调试ID，并准备必要的快照数据
    if (!transactionId) {
      const tempId = `debug-${Date.now()}`;
      const detail = {
        title: (postInfo && postInfo.title) || (transactionDetail && transactionDetail.title) || '商品',
        time: (transactionDetail && transactionDetail.time) || '待协商',
        location: (transactionDetail && transactionDetail.location) || '待协商',
        remark: (transactionDetail && transactionDetail.remark) || '',
        price: (postInfo && postInfo.price) || (transactionDetail && transactionDetail.price) || 0
      };
      this.setData({ transactionId: tempId, transactionDetail: detail });
      // 确保存在占位商品ID，避免评价页提示缺少商品ID
      if (!postInfo || !postInfo.id) {
        this.setData({ postInfo: { ...(postInfo || {}), id: 'debug-post', title: detail.title, price: detail.price, images: (postInfo && postInfo.images) || [] } });
      }
    }

    // 直接触发交易完成提示与评价跳转逻辑
    await this.showTradeCompletion();
  },
  
  // 跳转到评价页面
  goToReviewPage() {
    const { postInfo, sellerInfo, currentUserInfo, transactionId, transactionDetail } = this.data;
    
    console.log('跳转评价页面，当前数据:', {
      商品: postInfo,
      卖家: sellerInfo,
      当前用户: currentUserInfo
    });
    
    if (!sellerInfo || !currentUserInfo || !transactionId) {
      console.error('数据不完整:', { postInfo, sellerInfo, currentUserInfo, transactionId });
      wx.showToast({ title: '数据不完整，无法评价', icon: 'none' });
      return;
    }
    
    if (!sellerInfo.userId) {
      console.error('卖家ID缺失:', sellerInfo);
      
      let sellerOpenid = sellerInfo.userId || 
                        sellerInfo.openid || 
                        sellerInfo._openid || 
                        this.data.publisherId;
      
      if (!sellerOpenid && postInfo) {
        sellerOpenid = postInfo._openid || postInfo.sellerOpenid;
      }
      
      if (!sellerOpenid) {
        console.error('无法获取卖家ID');
        wx.showToast({
          title: '卖家信息不完整',
          icon: 'none'
        });
        return;
      }
      
      sellerInfo.userId = sellerOpenid;
    }
    
    const reviewData = {
      postId: (postInfo && (postInfo._id || postInfo.id)) || 'debug-post',
      sellerOpenid: sellerInfo.userId,
      sellerNickname: sellerInfo.nickname || '卖家',
      postTitle: (postInfo && postInfo.title) || transactionDetail?.title || '商品',
      postPrice: (postInfo && postInfo.price) || transactionDetail?.price || 0,
      postImage: (postInfo && postInfo.images?.[0]) || '',
      buyerOpenid: currentUserInfo.userId,
      buyerNickname: currentUserInfo.nickname,
      transactionId
    };
    
    console.log('✅ 跳转数据详情:', reviewData);
    
    const params = {
      postId: reviewData.postId,
      sellerOpenid: reviewData.sellerOpenid,
      sellerNickname: encodeURIComponent(reviewData.sellerNickname),
      postTitle: encodeURIComponent(reviewData.postTitle),
      postImage: encodeURIComponent(reviewData.postImage || ''),
      postPrice: reviewData.postPrice,
      transactionId: transactionId || ''
    };
    
    const queryString = Object.keys(params)
      .map(key => `${key}=${params[key]}`)
      .join('&');
    
    wx.navigateTo({
      url: `/pages/comment/comment?${queryString}`,
      success: () => {
        console.log('✅ 跳转到评价页面成功');
      },
      fail: (error) => {
        console.error('跳转失败:', error);
        this.tryAlternativeReviewNavigation(reviewData);
      }
    });
  },
  
  // 备用的跳转方法
  tryAlternativeReviewNavigation(reviewData) {
    console.log('尝试备用跳转方式...');
    
    wx.navigateTo({
      url: `/pages/comment/comment?data=${encodeURIComponent(JSON.stringify(reviewData))}`,
      success: () => {
        console.log('✅ 备用跳转方式成功');
      },
      fail: (error) => {
        console.error('备用跳转也失败:', error);
        wx.showToast({
          title: '跳转失败',
          icon: 'error'
        });
      }
    });
  },

  // 买家侧操作已移动到“我的-进行中”，聊天中不再提供入口

  // 卖家同意交易
  async onApproveTransaction() {
    const { transactionId, postInfo } = this.data;
    try {
      const res = await wx.cloud.callFunction({
        name: 'updateTransactionStatus',
        data: { action: 'approve', transactionId: transactionId || '', goodsId: postInfo?.id || '' },
        timeout: 10000
      });
      const { result } = res || {};
      if (result && result.code === 200) {
        wx.showToast({ title: '已同意交易', icon: 'success' });
      } else {
        wx.showToast({ title: result?.message || '操作失败', icon: 'none' });
      }
    } catch (e) {
      console.error('同意交易失败:', e);
      wx.showToast({ title: '操作失败', icon: 'none' });
    }
  },

  // 卖家拒绝交易
  async onRejectTransaction() {
    const { transactionId, postInfo } = this.data;
    try {
      const res = await wx.cloud.callFunction({
        name: 'updateTransactionStatus',
        data: { action: 'reject', transactionId: transactionId || '', goodsId: postInfo?.id || '' },
        timeout: 10000
      });
      const { result } = res || {};
      if (result && result.code === 200) {
        wx.showToast({ title: '已拒绝交易', icon: 'success' });
      } else {
        wx.showToast({ title: result?.message || '操作失败', icon: 'none' });
      }
    } catch (e) {
      console.error('拒绝交易失败:', e);
      wx.showToast({ title: '操作失败', icon: 'none' });
    }
  },

  // 检查并渲染交易气泡
  async checkPendingTransactions() {
    try {
      const db = wx.cloud.database();
      const { currentUserInfo, sellerInfo, postInfo } = this.data;

      // 1) 我是买家：查找我提交且仍pending的交易
      let pendingAsBuyerRes;
      if (postInfo && postInfo.id) {
        pendingAsBuyerRes = await db.collection('transactions')
          .where({ goodsId: postInfo.id, status: 'pending', _openid: currentUserInfo.userId })
          .orderBy('createTime', 'desc')
          .limit(1)
          .get();
      } else {
        pendingAsBuyerRes = await db.collection('transactions')
          .where({ status: 'pending', _openid: currentUserInfo.userId })
          .orderBy('createTime', 'desc')
          .limit(1)
          .get();
      }
      
      if (pendingAsBuyerRes.data && pendingAsBuyerRes.data.length > 0) {
        const t = pendingAsBuyerRes.data[0];
        const detail = {
          title: (postInfo && postInfo.title) || t.goodsInfo?.title || '',
          time: t.transactionTime || '待协商',
          location: t.transactionLocation || '待协商',
          remark: t.remark || '',
          price: (t.goodsInfo && (t.goodsInfo.price || '')) || (postInfo && postInfo.price) || ''
        };
        
        this.setData({ transactionId: t._id, transactionDetail: detail });
        
        const bubble = {
          text: `商品：${detail.title}（可在卖家处理前取消）`,
          sender: 'sent',
          time: this.formatTime(new Date()),
          avatar: this.data.currentUserInfo.avatar,
          isBubble: true,
          bubbleType: 'transaction-pending',
          createTime: new Date(),
          productTitle: detail.title,
          productTime: detail.time,
          productLocation: detail.location,
          productRemark: detail.remark,
          productPrice: detail.price
        };
        
        const updated = this.decorateAppend([...this.data.messages], bubble);
        this.setData({ messages: updated });
      }

      // 2) 我是卖家：查找对方提交且仍pending的交易
      const iAmSeller = (postInfo && postInfo.publisherOpenid && currentUserInfo.userId && postInfo.publisherOpenid === currentUserInfo.userId)
        || (!postInfo && currentUserInfo.userId);

      if (iAmSeller) {
        let pendingAsSellerRes;
        if (postInfo && postInfo.id) {
          pendingAsSellerRes = await db.collection('transactions')
            .where({ goodsId: postInfo.id, status: 'pending', _openid: sellerInfo.userId })
            .orderBy('createTime', 'desc')
            .limit(1)
            .get();
        } else {
          pendingAsSellerRes = await db.collection('transactions')
            .where({ status: 'pending', _openid: sellerInfo.userId, 'goodsInfo.sellerOpenid': currentUserInfo.userId })
            .orderBy('createTime', 'desc')
            .limit(1)
            .get();
        }
        
        if (pendingAsSellerRes.data && pendingAsSellerRes.data.length > 0) {
          const t = pendingAsSellerRes.data[0];
          const detail = {
            title: (postInfo && postInfo.title) || t.goodsInfo?.title || '',
            time: t.transactionTime || '待协商',
            location: t.transactionLocation || '待协商',
            remark: t.remark || '',
            price: (t.goodsInfo && (t.goodsInfo.price || '')) || (postInfo && postInfo.price) || ''
          };
          
          this.setData({ transactionId: t._id, transactionDetail: detail });
          
          const bubble = {
            text: `买家申请购买：${detail.title}`,
            sender: 'received',
            time: this.formatTime(new Date()),
            avatar: this.data.sellerInfo.avatar,
            isBubble: true,
            bubbleType: 'transaction-review',
            createTime: new Date(),
            productTitle: detail.title,
            productTime: detail.time,
            productLocation: detail.location,
            productRemark: detail.remark,
            productPrice: detail.price
          };
          
          const updated2 = this.decorateAppend([...this.data.messages], bubble);
          this.setData({ messages: updated2 });
        }
      }

      // 3) 我是买家：查找已同意且到期的交易，提示确认收货
      if (currentUserInfo && currentUserInfo.userId) {
        // 统一支持两种进入方式：有 postInfo.id（从商品详情进入）与无 postInfo.id（从消息列表进入）
        let approvedRes;
        if (postInfo && postInfo.id) {
          approvedRes = await db.collection('transactions')
            .where({ goodsId: postInfo.id, status: 'approved', _openid: currentUserInfo.userId })
            .orderBy('updateTime', 'desc')
            .limit(1)
            .get();
        } else {
          approvedRes = await db.collection('transactions')
            .where({ status: 'approved', _openid: currentUserInfo.userId, 'goodsInfo.sellerOpenid': sellerInfo.userId })
            .orderBy('updateTime', 'desc')
            .limit(1)
            .get();
        }
        if (approvedRes.data && approvedRes.data.length > 0) {
          const t = approvedRes.data[0];
          // 关键：将 transactionId 绑定为已同意的交易，避免误用买家 pending 交易ID
          this.setData({ transactionId: t._id, transactionDetail: {
            title: (postInfo && postInfo.title) || t.goodsInfo?.title || '',
            time: t.transactionTime || '待协商',
            location: t.transactionLocation || '待协商',
            remark: t.remark || '',
            price: (t.goodsInfo && (t.goodsInfo.price || '')) || (postInfo && postInfo.price) || ''
          }});
          const scheduled = new Date(t.transactionTime || Date.now()).getTime(); // 到达买家输入的交易时间
          const now = Date.now();
          // 聊天页不再提示确认收货，改为仅在“我的-进行中”处理
          // 这里保留 transactionId 绑定逻辑，但不推送 confirm 气泡
        }
      }
    } catch (e) {
      console.warn('检查待处理交易失败:', e);
    }
  },

  // 查看商品详情（支持从 dataset.postid 或 this.data.postInfo 获取）
  onViewProduct(e) {
    const { postInfo } = this.data;
    const postId = (e && e.currentTarget && e.currentTarget.dataset && e.currentTarget.dataset.postid) || postInfo?.id;
    if (postId) {
      wx.navigateTo({ url: `/pages/detail/detail?id=${postId}` });
    } else {
      wx.showToast({ title: '商品信息不完整', icon: 'none' });
    }
  },

});