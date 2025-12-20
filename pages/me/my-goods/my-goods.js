// pages/me/my-goods/my-goods.js
Page({
  data: {
    activeTab: 'published', // 默认激活的标签
    tabList: [
      { key: 'published', name: '已发布' },
      { key: 'inProgress', name: '进行中' },
      { key: 'completed', name: '已成交' },
      { key: 'favorites', name: '已收藏' }
    ],
    goodsList: [],
    searchValue: '',
    isLoading: true,
    isRefreshing: false, // 新增：控制下拉刷新状态
    noData: false,
    noDataMessage: ''
  },

  // 统一获取当前用户 openid
  getCurrentOpenid() {
    const userInfo = wx.getStorageSync('userInfo');
    if (userInfo && userInfo.openid) return userInfo.openid;
    return wx.getStorageSync('openid');
  },

  onLoad(options) {
    // 如果有传入 type 参数，设置对应的标签
    const { type } = options || {};
    if (type && ['published', 'inProgress', 'completed', 'favorites'].includes(type)) {
      this.setData({ activeTab: type });
    }
    
    // 设置页面标题
    wx.setNavigationBarTitle({
      title: '我的商品'
    });
    
    this.loadGoodsList();
  },

  onShow() {
    // 每次显示页面时重新加载数据
    this.loadGoodsList();
  },

  // 下拉刷新 - 2秒后自动回弹
  onPullDownRefresh() {
    console.log('开始下拉刷新');
    
    // 设置刷新状态为true，显示刷新动画
    this.setData({
      isRefreshing: true
    });
    
    // 记录开始时间
    const startTime = Date.now();
    const refreshDuration = 1000; // 1秒刷新时间
    
    // 执行数据刷新
    this.loadGoodsList().then(() => {
      const elapsedTime = Date.now() - startTime;
      const remainingTime = refreshDuration - elapsedTime;
      
      // 如果刷新时间小于2秒，等待剩余时间
      if (remainingTime > 0) {
        setTimeout(() => {
          this.setData({
            isRefreshing: false
          });
          console.log('刷新完成，动画停止');
        }, remainingTime);
      } else {
        // 如果刷新时间超过2秒，立即停止
        this.setData({
          isRefreshing: false
        });
        console.log('刷新完成，动画停止');
      }
    }).catch(() => {
      // 刷新失败也要停止动画
      const elapsedTime = Date.now() - startTime;
      const remainingTime = refreshDuration - elapsedTime;
      
      if (remainingTime > 0) {
        setTimeout(() => {
          this.setData({
            isRefreshing: false
          });
        }, remainingTime);
      } else {
        this.setData({
          isRefreshing: false
        });
      }
    });
  },

  // 切换标签
  switchTab: function(e) {
    const tab = e.currentTarget.dataset.tab;
    if (this.data.activeTab === tab) return;
    
    this.setData({
      activeTab: tab,
      goodsList: [], // 清空当前列表
      isLoading: true,
      noData: false
    });
    
    // 加载新标签页的数据
    this.loadGoodsList();
    
    // 滚动到顶部
    wx.pageScrollTo({
      scrollTop: 0,
      duration: 300
    });
  },

  // 加载商品列表
  async loadGoodsList() {
    try {
      this.setData({ 
        isLoading: true,
        noData: false,
        noDataMessage: '' 
      });
      
      // 先获取当前用户的openid（统一）
      const openid = this.getCurrentOpenid();
      
      if (!openid) {
        console.error('未找到openid，用户未登录');
        this.setData({ 
          goodsList: [],
          isLoading: false,
          noData: true,
          noDataMessage: '请先登录查看'
        });
        wx.showToast({
          title: '请先登录',
          icon: 'none',
          duration: 1500
        });
        setTimeout(() => {
          wx.navigateTo({
            url: '/pages/login/login'
          });
        }, 1500);
        return;
      }
      
      console.log('当前用户openid:', openid, '当前标签:', this.data.activeTab);
      
      const db = wx.cloud.database();
      let goodsList = [];
      
      // 根据当前激活的标签设置查询条件
      switch(this.data.activeTab) {
        case 'favorites':
          console.log('=== 开始加载收藏商品列表 ===');
          
          try {
            // 查询用户的收藏记录
            let favoritesRes;
            
            try {
              favoritesRes = await db.collection('favorites')
                .where({
                  userId: openid
                })
                .orderBy('createTime', 'desc')
                .get();
              console.log('使用userId字段查询成功');
            } catch (err1) {
              console.log('userId字段查询失败，尝试_openid字段:', err1.message);
              
              try {
                favoritesRes = await db.collection('favorites')
                  .where({
                    _openid: openid
                  })
                  .orderBy('createTime', 'desc')
                  .get();
                console.log('使用_openid字段查询成功');
              } catch (err2) {
                console.log('_openid字段查询也失败:', err2.message);
                throw new Error('无法查询收藏记录');
              }
            }
            
            console.log('收藏记录数量:', favoritesRes.data.length);
            
            // 如果没有收藏记录
            if (favoritesRes.data.length === 0) {
              this.setData({
                goodsList: [],
                isLoading: false,
                noData: true,
                noDataMessage: '暂无收藏的商品'
              });
              return;
            }
            
            // 直接将收藏记录转换为商品列表
            goodsList = favoritesRes.data.map(favorite => {
              // 处理商品图片
              let imageUrl = '/images/default.png';
              if (favorite.postImage) {
                imageUrl = favorite.postImage;
              }
              
              // 处理交易类型显示
              let transactionTypeText = '现金';
              if (favorite.transactionType === 'swap') {
                transactionTypeText = '换物';
              } else if (favorite.transactionType === 'both') {
                transactionTypeText = '均可';
              }
              
              return {
                id: favorite.postId,
                favoriteId: favorite._id,
                title: favorite.postTitle || '未命名商品',
                description: favorite.postDescription || '暂无描述',
                price: parseFloat(favorite.postPrice) || 0,
                image: imageUrl,
                transactionType: transactionTypeText,
                transactionTypeRaw: favorite.transactionType || 'cash',
                tag: [],
                tags: [],
                createTime: this.formatTime(favorite.createTime),
                favoriteTime: this.formatTime(favorite.createTime),
                status: 'selling',
                favoriteRecord: favorite
              };
            });
            
            // 如果需要更完整的商品信息，可以额外查询POST集合
            if (goodsList.length > 0) {
              try {
                // 提取所有postId
                const postIds = favoritesRes.data
                  .filter(item => item.postId)
                  .map(item => item.postId);
                
                if (postIds.length > 0) {
                  console.log('开始查询POST集合获取完整商品信息...');
                  
                  const postsRes = await db.collection('POST')
                    .where({
                      _id: db.command.in(postIds.slice(0, 20)),
                      deleted: db.command.neq(true)
                    })
                    .get();
                  
                  console.log('查询到的完整商品数量:', postsRes.data.length);
                  
                  const postMap = {};
                  postsRes.data.forEach(post => {
                    postMap[post._id] = post;
                  });
                  
                  goodsList = goodsList.map(goods => {
                    const fullPostInfo = postMap[goods.id];
                    if (fullPostInfo) {
                      return {
                        ...goods,
                        image: (fullPostInfo.images && fullPostInfo.images.length > 0) 
                          ? fullPostInfo.images[0] 
                          : goods.image,
                        tag: fullPostInfo.categories || [],
                        tags: fullPostInfo.categories || [],
                        status: fullPostInfo.status || 'selling',
                        transactionTypeRaw: fullPostInfo.transactionType || goods.transactionTypeRaw,
                        transactionType: this.getTransactionTypeText(fullPostInfo.transactionType) || goods.transactionType
                      };
                    }
                    return goods;
                  });
                  
                  console.log('合并后的商品列表:', goodsList);
                }
              } catch (postError) {
                console.log('查询POST集合失败，使用收藏记录中的基本信息:', postError);
              }
            }
            
          } catch (error) {
            console.error('加载收藏失败:', error);
            console.error('错误详情:', error.message);
            console.error('错误码:', error.errCode);
            
            if (error.errCode === -502005) {
              this.setData({
                goodsList: [],
                isLoading: false,
                noData: true,
                noDataMessage: '收藏功能暂未启用'
              });
            } else {
              wx.showToast({
                title: '加载收藏失败',
                icon: 'none'
              });
              this.setData({
                goodsList: [],
                isLoading: false,
                noData: true,
                noDataMessage: '加载失败，请重试'
              });
            }
            return;
          }
          break;
          
        case 'published':
          // 已发布商品
          const publishedResult = await db.collection('POST')
            .where({
              _openid: openid,
              status: db.command.in(['selling','wishing']),
              deleted: db.command.neq(true)
            })
            .orderBy('createTime', 'desc')
            .get();
          console.log('加载已发布商品数量:', publishedResult.data.length);
          goodsList = this.processGoodsData(publishedResult.data);
          break;
          
        case 'inProgress':
          // 进行中商品：卖家视角（自己发布） + 买家视角（自己购买）
          const _in = db.command.in;
          const _neq = db.command.neq;

          // 卖家视角：POST 进行中
          const sellerInProgress = await db.collection('POST')
            .where({
              _openid: openid,
              status: _in(['in_progress', 'in_program', 'trading', 'inProgress']),
              deleted: _neq(true)
            })
            .orderBy('createTime', 'desc')
            .get();

          // 买家视角：transactions 进行中（pending/approved）
          const buyerTrans = await db.collection('transactions')
            .where({
              _openid: openid,
              status: _in(['pending', 'approved'])
            })
            .orderBy('createTime', 'desc')
            .get();

          // 查询买家交易关联的POST详情
          let buyerPosts = [];
          if (buyerTrans.data && buyerTrans.data.length > 0) {
            const goodsIds = Array.from(new Set(buyerTrans.data.map(t => t.goodsId).filter(Boolean)));
            if (goodsIds.length > 0) {
              const postsRes = await db.collection('POST')
                .where({ _id: db.command.in(goodsIds.slice(0, 20)), deleted: _neq(true) })
                .get();
              buyerPosts = postsRes.data || [];
            }
          }

          // 处理两类数据为统一结构
          const sellerProcessed = this.processGoodsData(sellerInProgress.data);
          const sellerList = sellerProcessed.map(g => {
            // switch==='wish' 时发布者实际上是许愿者(买家)，所以翻转角色
            if (g.switch === 'wish') {
              return { ...g, isBuyer: true, role: 'buyer' };
            }
            // 默认发布者是卖家
            return { ...g, isBuyer: false, role: 'seller' };
          });

          const buyerProcessed = this.processGoodsData(buyerPosts);
          const buyerList = buyerProcessed.map(g => {
            // 当帖子为 wish 模式时，发起交易的人是卖家（与 object 模式相反）
            if (g.switch === 'wish') {
              return { ...g, isBuyer: false, role: 'seller' };
            }
            // 默认发起交易的人是买家
            return { ...g, isBuyer: true, role: 'buyer' };
          });

          goodsList = [...sellerList, ...buyerList];
          console.log('加载进行中商品数量(卖家/买家):', sellerList.length, buyerList.length);
          break;
          
          case 'completed':
            try {
              // 并行查询卖家和买家数据
              const [sellerCompleted, buyerCompletedTrans] = await Promise.all([
                db.collection('POST')
                  .where({
                    _openid: openid,
                    status: db.command.in(['completed', 'sold']),
                    deleted: db.command.neq(true)
                  })
                  .orderBy('createTime', 'desc')
                  .get(),
                
                db.collection('transactions')
                  .where({
                    _openid: openid,
                    status: 'completed'
                  })
                  .orderBy('createTime', 'desc')
                  .get()
              ]);
          
              let buyerCompletedPosts = [];
              if (buyerCompletedTrans.data && buyerCompletedTrans.data.length > 0) {
                const goodsIds = Array.from(new Set(buyerCompletedTrans.data.map(t => t.goodsId).filter(Boolean)));
                if (goodsIds.length > 0) {
                  const postsRes = await db.collection('POST')
                    .where({ _id: db.command.in(goodsIds.slice(0, 20)), deleted: db.command.neq(true) })
                    .get();
                  buyerCompletedPosts = postsRes.data || [];
                }
              }
          
              // 处理卖家视角的商品列表
              const sellerCompletedList = this.processGoodsData(sellerCompleted.data || []).map(g => {
                // 根据商品的 switch 字段决定逻辑
                if (g.switch === 'wish') {
                  // switch='wish'：反转逻辑，用户是买家
                  return { 
                    ...g, 
                    isBuyer: true,  // 反转：设为true
                    role: 'buyer',   // 角色为买家
                    status: 'completed'
                  };
                } else {
                  // switch='object' 或其他：正常逻辑，用户是卖家
                  return { 
                    ...g, 
                    isBuyer: false,  // 正常：设为false
                    role: 'seller',   // 角色为卖家
                    status: g.status || 'completed'
                  };
                }
              });
          
              // 处理买家视角的商品列表
              const buyerCompletedList = this.processGoodsData(buyerCompletedPosts).map(g => {
                // 根据商品的 switch 字段决定逻辑
                if (g.switch === 'wish') {
                  // switch='wish'：反转逻辑，用户是卖家
                  return { 
                    ...g, 
                    isBuyer: false,  // 反转：设为false
                    role: 'seller',   // 角色为卖家
                    status: 'completed'
                  };
                } else {
                  // switch='object' 或其他：正常逻辑，用户是买家
                  return { 
                    ...g, 
                    isBuyer: true,   // 正常：设为true
                    role: 'buyer',    // 角色为买家
                    status: 'completed'
                  };
                }
              });
          
              // 合并列表
              goodsList = [...sellerCompletedList, ...buyerCompletedList];
              
              // 统计不同类型商品数量
              const sellerObjectCount = sellerCompletedList.filter(g => g.switch === 'object').length;
              const sellerWishCount = sellerCompletedList.filter(g => g.switch === 'wish').length;
              const buyerObjectCount = buyerCompletedList.filter(g => g.switch === 'object').length;
              const buyerWishCount = buyerCompletedList.filter(g => g.switch === 'wish').length;
              
              console.log('加载已成交商品数量:');
              console.log('- 卖家视角: object=', sellerObjectCount, 'wish=', sellerWishCount);
              console.log('- 买家视角: object=', buyerObjectCount, 'wish=', buyerWishCount);
              console.log('- 总计:', goodsList.length);
              
            } catch (error) {
              console.error('查询已成交商品失败:', error);
              goodsList = [];
            }
            break;
          default:
          // 默认显示已发布
          const defaultResult = await db.collection('POST')
            .where({
              _openid: openid,
              deleted: db.command.neq(true)
            })
            .orderBy('createTime', 'desc')
            .get();
          goodsList = this.processGoodsData(defaultResult.data);
      }
      
      this.setData({ 
        goodsList,
        isLoading: false,
        noData: goodsList.length === 0
      });
      
      if (goodsList.length === 0) {
        this.setData({
          noDataMessage: this.getNoDataMessage(this.data.activeTab)
        });
      }
      
    } catch (error) {
      console.error('加载商品列表失败:', error);
      this.setData({ 
        goodsList: [],
        isLoading: false,
        noData: true,
        noDataMessage: '加载失败，请重试'
      });
      wx.showToast({
        title: '加载失败',
        icon: 'none'
      });
    }
  },

  onCancelFavorite(e) {
    const index = e.currentTarget.dataset.index;
    const goods = this.data.goodsList[index];
    const that = this;
    
    wx.showModal({
      title: '确认取消收藏',
      content: '确定要取消收藏这个商品吗？',
      confirmColor: '#ff6b6b',
      success: async function (res) {
        if (res.confirm) {
          try {
            // 获取当前用户openid
            const userInfo = wx.getStorageSync('userInfo');
            const openid = userInfo ? userInfo.openid : null;
            
            if (!openid) {
              wx.showToast({
                title: '请先登录',
                icon: 'none'
              });
              return;
            }
            
            const db = wx.cloud.database();
            
            // 从favorites集合中删除收藏记录
            const result = await db.collection('favorites')
              .where({
                userId: openid,
                postId: goods.id
              })
              .remove();
            
            console.log('取消收藏结果:', result);
            
            if (result.stats.removed > 0) {
              wx.showToast({
                title: '已取消收藏',
                icon: 'success'
              });
              
              // 从列表中移除
              const goodsList = that.data.goodsList;
              goodsList.splice(index, 1);
              that.setData({ 
                goodsList,
                noData: goodsList.length === 0
              });
              
              // 更新本地存储（如果用了的话）
              const localFavorites = wx.getStorageSync('favorites') || [];
              const newLocalFavorites = localFavorites.filter(id => id !== goods.id);
              wx.setStorageSync('favorites', newLocalFavorites);
              
            } else {
              wx.showToast({
                title: '未找到收藏记录',
                icon: 'none'
              });
            }
            
          } catch (error) {
            console.error('取消收藏失败:', error);
            wx.showToast({
              title: '取消收藏失败',
              icon: 'none'
            });
          }
        }
      }
    });
  },
  
  // 获取空数据提示信息
  getNoDataMessage(type) {
    const messageMap = {
      published: '您还没有发布过商品',
      inProgress: '没有进行中的交易',
      completed: '暂无已成交的商品',
      favorites: '暂无收藏的商品',
      default: '暂无数据'
    };
    return messageMap[type] || messageMap.default;
  },

  // 处理商品数据 - 根据你提供的实际数据结构修改
  processGoodsData(goodsList) {
    return goodsList.map(item => {
      console.log('处理商品数据，原始item:', item); // 调试信息
      
      // 处理商品图片
      let imageUrl = '/images/default.png';
      if (item.images && item.images.length > 0 && item.images[0]) {
        imageUrl = item.images[0]; // 直接使用云存储路径
      }
      
      // 处理交易类型显示
      let transactionTypeText = '现金';
      if (item.transactionType === 'swap') {
        transactionTypeText = '换物';
      } else if (item.transactionType === 'both') {
        transactionTypeText = '均可';
      }
      
      // 处理分类标签
      const categories = item.categories || [];
      
      // 处理用户信息 - 根据你提供的数据结构
      let userInfo = {
        nickname: '上财同学',
        avatar: '/images/avatar.png',
        college: '未知学院',
        isVerified: false
      };
      
      // 从publisherInfo中获取用户信息
      if (item.publisherInfo) {
        userInfo = {
          nickname: item.publisherInfo.nickname || '上财同学',
          avatar: item.publisherInfo.avatar || '/images/avatar.png',
          college: item.publisherInfo.college || '未知学院',
          isVerified: item.publisherInfo.isVerified || false
        };
      }
      
      // 构建商品对象
      const goodsObj = {
        id: item._id,
        title: item.title || '无标题',
        description: item.description || '无描述',
        price: parseFloat(item.price) || 0,
        image: imageUrl,
        transactionType: transactionTypeText, // 中文显示
        transactionTypeRaw: item.transactionType || 'cash', // 原始值
        tag: categories,
        tags: categories, // 兼容两个字段
        createTime: this.formatTime(item.createTime),
        status: item.status || 'selling',
        tradingWith: item.tradingWith || '',
        user: userInfo, // 添加用户信息
        expectedSwap: item.expectedSwap || '', // 期望交换的物品
        switch: item.switch || 'object', // 商品类型
        // 其他可能需要的数据
        // 发布者 openid 兼容：优先 publisherOpenid，其次 POST._openid，再次 publisherInfo.openid
        publisherId: item.publisherId,
        publisherOpenid: item.publisherOpenid || item._openid || (item.publisherInfo && item.publisherInfo.openid) || '',
        favoriteCount: item.favoriteCount || 0,
        viewCount: item.viewCount || 0,
        // 保持原有字段
        favoriteTime: item.favoriteTime || null
      };
      
      console.log('处理后的商品对象:', goodsObj); // 调试信息
      return goodsObj;
    });
  },

  // 获取交易类型文本（确保有这个函数）
  getTransactionTypeText(transactionType) {
    if (transactionType === 'swap') {
      return '换物';
    } else if (transactionType === 'both') {
      return '均可';
    }
    return '现金';
  },
  
  // 格式化时间函数
  formatTime(createTime) {
    if (!createTime) return '';
    
    let date;
    
    try {
      if (typeof createTime === 'object') {
        if (createTime.getTime && typeof createTime.getTime === 'function') {
          date = createTime;
        } else if (createTime.$date) {
          date = new Date(createTime.$date);
        }
      } else if (typeof createTime === 'string') {
        date = new Date(createTime);
      } else if (typeof createTime === 'number') {
        date = new Date(createTime);
      }
      
      if (!date || isNaN(date.getTime())) {
        return '';
      }
      
      const now = new Date();
      const diffTime = Math.abs(now.getTime() - date.getTime());
      const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));
      
      if (diffDays === 0) {
        // 今天
        const hours = date.getHours().toString().padStart(2, '0');
        const minutes = date.getMinutes().toString().padStart(2, '0');
        return `${hours}:${minutes}`;
      } else if (diffDays === 1) {
        return '昨天';
      } else if (diffDays < 7) {
        return `${diffDays}天前`;
      } else {
        const month = (date.getMonth() + 1).toString().padStart(2, '0');
        const day = date.getDate().toString().padStart(2, '0');
        return `${month}-${day}`;
      }
    } catch (error) {
      console.error('格式化时间出错:', error);
      return '';
    }
  },
  
  // 点击商品 - 跳转到详情页
  onGoodsTap(e) {
    const id = e.currentTarget.dataset.id;
    const index = e.currentTarget.dataset.index;
    
    if (!id) {
      console.error('商品ID为空');
      wx.showToast({
        title: '商品信息错误',
        icon: 'none'
      });
      return;
    }
    
    console.log('点击商品，ID:', id, '索引:', index);
    
    const goods = this.data.goodsList[index];
    
    // 判断商品类型
    let type = 'object';
    if (goods.switch === 'wish') {
      type = 'wish';
    }
    
    console.log('商品类型判断结果:', type, 'switch字段:', goods.switch);
    
    // 如果是收藏页面，传递完整的商品数据
    if (this.data.activeTab === 'favorites') {
      const goodsData = encodeURIComponent(JSON.stringify(goods));
      wx.navigateTo({
        url: `/pages/detail/detail?id=${id}&type=${type}&goodsData=${goodsData}`,
        fail: (err) => {
          console.error('跳转失败:', err);
          wx.showToast({
            title: '跳转失败',
            icon: 'none'
          });
        }
      });
    } else {
      wx.navigateTo({
        url: `/pages/detail/detail?id=${id}&type=${type}`,
        fail: (err) => {
          console.error('跳转失败:', err);
          wx.showToast({
            title: '跳转失败',
            icon: 'none'
          });
        }
      });
    }
  },

  // 图片加载失败处理
  onImageError(e) {
    const index = e.currentTarget.dataset.index;
    const key = `goodsList[${index}].image`;
    this.setData({
      [key]: '/images/default.png'
    });
  },

  // 查询当前用户对某商品的活跃交易（pending/approved）
  async findMyActiveTransaction(goodsId) {
    try {
      const db = wx.cloud.database();
      const openid = this.getCurrentOpenid();
      const _ = db.command;
      if (!openid || !goodsId) return null;
      // 1) 优先查我参与且已同意的交易（approved）——正确使用 _.and/_.or
      const approvedQuery = _.and([
        { goodsId },
        { status: 'approved' },
        _.or([
          { _openid: openid },
          { 'buyerInfo.openid': openid },
          { 'sellerInfo.openid': openid }
        ])
      ]);

      let approvedRes;
      try {
        approvedRes = await db.collection('transactions')
          .where(approvedQuery)
          .orderBy('updateTime', 'desc')
          .limit(1)
          .get();
      } catch (e) {
        // 排序字段或查询表达式异常时兜底：不加参与方过滤，仅按 goodsId+approved
        approvedRes = await db.collection('transactions')
          .where({ goodsId, status: 'approved' })
          .orderBy('updateTime', 'desc')
          .limit(1)
          .get();
      }
      if (approvedRes.data && approvedRes.data[0]) return approvedRes.data[0];

      // 2) 兜底查我参与的待处理交易（pending）——正确使用 _.and/_.or
      const pendingQuery = _.and([
        { goodsId },
        { status: 'pending' },
        _.or([
          { _openid: openid },
          { 'buyerInfo.openid': openid },
          { 'sellerInfo.openid': openid }
        ])
      ]);

      let pendingRes;
      try {
        pendingRes = await db.collection('transactions')
          .where(pendingQuery)
          .orderBy('createTime', 'desc')
          .limit(1)
          .get();
      } catch (e) {
        pendingRes = await db.collection('transactions')
          .where({ goodsId, status: 'pending', _openid: openid })
          .orderBy('createTime', 'desc')
          .limit(1)
          .get();
      }
      return (pendingRes.data && pendingRes.data[0]) ? pendingRes.data[0] : null;
    } catch (e) {
      console.log('findMyActiveTransaction 查询失败:', e);
      return null;
    }
  },

  // 取消交易（进行中 → 取消）调用云函数
  async onCancelTransaction(e) {
    const index = e.currentTarget.dataset.index;
    const goods = this.data.goodsList[index];
    const goodsId = goods.id;

    wx.showModal({
      title: '取消交易',
      content: '确定要取消该交易吗？',
      confirmColor: '#ff4d4f',
      success: async (res) => {
        if (!res.confirm) return;
        try {
          wx.showLoading({ title: '处理中...' });
          const trans = await this.findMyActiveTransaction(goodsId);
          const resp = await wx.cloud.callFunction({
            name: 'updateTransactionStatus',
            data: {
              action: 'cancel',
              transactionId: trans ? trans._id : undefined,
              goodsId: goodsId
            }
          });
          wx.hideLoading();
          if (resp.result && resp.result.code === 200) {
            wx.showToast({ title: '已取消交易', icon: 'success' });
            this.loadGoodsList();
          } else {
            wx.showToast({ title: resp.result?.message || '取消失败', icon: 'none' });
          }
        } catch (err) {
          wx.hideLoading();
          console.error('取消交易失败:', err);
          wx.showToast({ title: '操作失败', icon: 'none' });
        }
      }
    });
  },

  // 确认收货（进行中 → 完成）调用云函数
  async onConfirmReceipt(e) {
    const index = e.currentTarget.dataset.index;
    const goods = this.data.goodsList[index];
    const goodsId = goods.id;
    const openid = this.getCurrentOpenid();

    wx.showModal({
      title: '确认收货',
      content: '确认已收到商品并完成交易？',
      confirmColor: '#1677ff',
      success: async (res) => {
        if (!res.confirm) return;
        try {
          wx.showLoading({ title: '处理中...' });
          // 完成交易需要准确的交易ID（优先 approved），并校验买家身份
          const trans = await this.findMyActiveTransaction(goodsId);
          if (!trans) {
            wx.hideLoading();
            wx.showToast({ title: '未找到进行中的交易', icon: 'none' });
            return;
          }
          // 仅买家可确认收货
          const buyerOpenid = (trans.buyerInfo && trans.buyerInfo.openid) || '';
          let expectedBuyer = buyerOpenid;
          if (goods.switch === 'wish') {
            // 许愿模式：买家为帖子发布者
            expectedBuyer = goods.publisherOpenid || buyerOpenid;
          }
          if (!expectedBuyer || expectedBuyer !== openid) {
            wx.hideLoading();
            console.warn('确认收货买家校验失败', {
              expectedBuyer,
              currentOpenid: openid,
              buyerOpenid,
              sellerOpenid: (trans.sellerInfo && trans.sellerInfo.openid) || '',
              goodsPublisherOpenid: goods.publisherOpenid,
              switchType: goods.switch,
              goodsId,
              transactionId: trans._id
            });
            wx.showToast({ title: '仅买家可确认收货', icon: 'none' });
            return;
          }
          // 必须是已同意的交易才能完成
          if (trans.status !== 'approved') {
            wx.hideLoading();
            wx.showToast({ title: '交易未同意，无法完成', icon: 'none' });
            return;
          }
          const resp = await wx.cloud.callFunction({
            name: 'updateTransactionStatus',
            data: {
              action: 'complete',
              transactionId: trans._id,
              goodsId: goodsId
            }
          });
          wx.hideLoading();
          if (resp.result && resp.result.code === 200) {
            wx.showToast({ title: '交易完成', icon: 'success' });
            this.loadGoodsList();
          } else {
            wx.showToast({ title: resp.result?.message || '操作失败', icon: 'none' });
          }
        } catch (err) {
          wx.hideLoading();
          console.error('确认收货失败:', err);
          wx.showToast({ title: '操作失败', icon: 'none' });
        }
      }
    });
  },

  onGoToReview(e) {
    const index = e.currentTarget.dataset.index;
    const goods = this.data.goodsList[index];
    
    const userOpenid = this.getCurrentOpenid(); // 获取当前用户openid
    let sellerOpenid = '';
    
    // 根据switch字段确定卖家身份
    if (goods.switch === 'object') {
      // 商品模式：发布者是卖家
      sellerOpenid = goods.publisherOpenid || userOpenid || '';
    } else if (goods.switch === 'wish') {
      // 许愿模式：当前用户是卖家（对方是许愿者）
      sellerOpenid = userOpenid || '';
    }
    
    // 跳转到评价页面
    const url = `/pages/comment/comment?postId=${goods.id}&sellerOpenid=${sellerOpenid}`
      + (goods.transactionId ? `&transactionId=${goods.transactionId}` : '')
      + (goods.title ? `&postTitle=${encodeURIComponent(goods.title)}` : '')
      + (goods.image ? `&postImage=${encodeURIComponent(goods.image)}` : '')
      + (goods.price !== undefined && goods.price !== null ? `&postPrice=${goods.price}` : '');
    
    wx.navigateTo({ url });
  },

  // 删除商品
  onDeleteGoods(e) {
    const index = e.currentTarget.dataset.index;
    const goods = this.data.goodsList[index];
    const that = this;
    
    wx.showModal({
      title: '确认删除',
      content: '确定要删除这个商品吗？删除后不可恢复，并且会清理相关收藏记录。',
      confirmColor: '#ff6b6b',
      success: async function (res) {
        if (res.confirm) {
          wx.showLoading({ title: '删除中...' });
          
          try {
            const db = wx.cloud.database();
            
            // 1. 首先获取该商品的所有收藏记录
            const favoritesRes = await db.collection('favorites')
              .where({ postId: goods.id })
              .get();
            
            const favoriteCount = favoritesRes.data.length;
            
            // 2. 从POST集合中直接删除商品（硬删除）
            await db.collection('POST').doc(goods.id).remove();
            console.log('商品从POST集合中删除成功');
            
            // 3. 如果有收藏记录，批量清理它们
            if (favoriteCount > 0) {
              const deletePromises = favoritesRes.data.map(fav => 
                db.collection('favorites').doc(fav._id).remove()
              );
              
              await Promise.all(deletePromises);
              console.log(`清理了 ${favoriteCount} 条相关收藏记录`);
            }
            
            wx.hideLoading();
            
            // 4. 显示更详细的操作结果
            let successMessage = '删除成功';
            if (favoriteCount > 0) {
              successMessage += `，已清理${favoriteCount}条收藏记录`;
            }
            
            wx.showToast({
              title: successMessage,
              icon: 'success',
              duration: 2000
            });
            
            // 5. 从当前列表中移除
            const goodsList = that.data.goodsList;
            goodsList.splice(index, 1);
            that.setData({ 
              goodsList,
              noData: goodsList.length === 0
            });
            
            // 6. 可选：记录删除日志到数据库（用于审计）
            try {
              // 异步记录，不阻塞主流程
              setTimeout(async () => {
                try {
                  await db.collection('deletion_logs').add({
                    data: {
                      postId: goods.id,
                      postTitle: goods.title,
                      favoriteRecordsCleaned: favoriteCount,
                      deleteTime: db.serverDate(),
                      _openid: wx.getStorageSync('openid')
                    }
                  });
                  console.log('删除日志记录成功');
                } catch (logError) {
                  console.log('记录删除日志失败:', logError);
                }
              }, 100);
            } catch (logError) {
              // 日志记录失败不影响主流程
            }
            
            // 7. 刷新主页商品
            setTimeout(() => {
              that.refreshHomePage();
            }, 300);
            
          } catch (error) {
            wx.hideLoading();
            console.error('删除失败:', error);
            
            // 错误处理
            let errorMsg = '删除失败';
            if (error.errCode === -504002) {
              errorMsg = '网络异常，请重试';
            } else if (error.errCode === -504003) {
              errorMsg = '商品不存在或已被删除';
            } else if (error.errCode === -504001) {
              errorMsg = '网络超时，请检查网络连接';
            }
            
            wx.showToast({
              title: errorMsg,
              icon: 'none',
              duration: 2500
            });
          }
        }
      }
    });
  },

  // 刷新主页商品
  refreshHomePage() {
    try {
      // 方法1：通过全局事件通知主页刷新
      const app = getApp();
      if (app && app.globalData) {
        // 触发全局刷新事件
        if (typeof app.globalData.refreshHomePage === 'function') {
          app.globalData.refreshHomePage();
        }
        
        // 或者使用事件总线
        if (app.globalData.eventBus) {
          app.globalData.eventBus.emit('refreshHomePage');
        }
      }
      
      // 方法2：直接获取主页实例并刷新
      try {
        const pages = getCurrentPages();
        if (pages.length > 0) {
          // 查找主页实例
          const homePage = pages.find(page => page.route === 'pages/index/index');
          if (homePage && typeof homePage.loadGoodsList === 'function') {
            homePage.loadGoodsList();
            console.log('已直接刷新主页商品');
          }
        }
      } catch (pageError) {
        console.log('直接刷新主页失败:', pageError);
      }
      
      // 方法3：使用wx.setStorage触发其他页面监听
      wx.setStorage({
        key: 'needRefreshHome',
        data: Date.now(),
        success: () => {
          console.log('已设置主页刷新标志');
        }
      });
      
    } catch (error) {
      console.error('刷新主页失败:', error);
    }
  }
});