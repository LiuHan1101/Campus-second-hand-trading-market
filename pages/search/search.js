// pages/search/search.js
Page({
    data: {
      searchValue: '',
      searchHistory: [],
      hotSearchList: [],
      searchResults: [],
      allGoodsList: [], 
      showClearBtn: false,
      searchType: 'goods', 
      placeholderText: '搜索商品',
      source: null,
      hotSearchList: [] // 热门标签列表
    },
    onLoad(options) {
     // 初始化数据库
    const dbInited = this.initCloudDB();
  
      // 获取来源参数，判断是从主页还是许愿池进入
      const source = options.source || 'home';
      console.log('搜索页面来源:', source);
      
      // 加载热门搜索（数据库初始化成功才请求）
    if (dbInited) {
        this.getHotSearchKeywords({ limit: 8, days: 7 }).then(hotList => {
          this.setData({ hotSearchList: hotList.map(item => item.keyword) });
        });
      } else {
        // 数据库初始化失败，用默认值
        this.setData({
          hotSearchList: ['耳机', '教材', '篮球', '键盘', '台灯', '自行车']
        });
      }
      
      this.setData({ 
        source: source,
        searchType: source === 'wishpool' ? 'wish' : 'goods',
        placeholderText: source === 'wishpool' ? '搜索愿望...' : '搜索商品...'
      });
      
      this.loadSearchHistory();
      
      // 异步加载数据，不显示加载弹窗
      setTimeout(() => {
        this.loadAllData();
      }, 0);
    },
    
    // 新增：云数据库初始化
    initCloudDB() {
      if (!wx.cloud) {
        console.error('请使用 2.2.3 或以上的基础库以使用云能力');
        return;
      }
      // 初始化云开发（替换为你的云环境ID）
      wx.cloud.init({
        env: 'cloud1-8gw6xrycfea6d00b', // ！！！替换为实际云环境ID
        traceUser: true,
      });
      this.db = wx.cloud.database();
      this.searchRecordCollection = this.db.collection('search_records');
      this.command = this.db.command; // 初始化查询操作符
      return true;
    },
  
    // 新增：新增搜索记录到数据库
   // 搜索记录入库
  async addSearchRecordToDB(keyword) {
    try {
      const cleanKeyword = keyword.toLowerCase().trim();
      // 过滤空关键词/数据库未初始化
      if (!cleanKeyword || !this.db) return;

      // 获取用户openid（可选）
      let openid = '';
      try {
        const res = await wx.cloud.callFunction({ name: 'updateUserInfo' });
        openid = res.result.openid || '';
      } catch (e) {
        console.warn('获取openid失败:', e);
      }

      // 写入search_records
      await this.searchRecordCollection.add({
        data: {
          keyword: cleanKeyword,       // 清洗后的关键词
          search_time: new Date(),     // 搜索时间
          openid: openid,              // 用户ID（可选）
          is_valid: true,              // 有效记录
          search_type: this.data.searchType // 商品/愿望
        }
      });
      console.log('搜索记录入库成功：', cleanKeyword);
    } catch (err) {
      console.error('搜索记录入库失败：', err);
    }
  },
    async getHotSearchKeywords(options = {}) {
        const {
          limit = 8,       // 最多返回8个热门词条
          days = 7,        // 统计近7天
          searchType = this.data.searchType // 仅统计当前类型（商品/愿望）
        } = options;
    
        // 数据库未初始化，返回默认列表
        if (!this.db || !this.searchRecordCollection) {
          console.warn('数据库未初始化，返回默认热门列表');
          const defaultList = [
            { keyword: '耳机', count: 0 },
            { keyword: '教材', count: 0 },
            { keyword: '篮球', count: 0 },
            { keyword: '键盘', count: 0 },
            { keyword: '台灯', count: 0 },
            { keyword: '自行车', count: 0 }
          ];
          return defaultList.slice(0, limit);
        }
    
        try {
          // 1. 计算时间范围：近N天的起始时间（毫秒时间戳）
          const startTime = new Date();
          startTime.setDate(startTime.getDate() - days);
          const startTimeStamp = startTime.getTime();
    
          // 2. 从search_records查询符合条件的所有记录
          //    条件：有效 + 时间范围内 + 匹配搜索类型
          const queryRes = await this.searchRecordCollection
            .where({
              is_valid: true,
              search_time: this.command.gte(new Date(startTimeStamp)), // 时间筛选
              search_type: searchType
            })
            .get(); // 普通查询（非聚合，避免参数错误）
    
          const records = queryRes.data || [];
          console.log(`查询到近${days}天的搜索记录：`, records.length);
    
          // 3. 前端分组统计：按关键词计算搜索次数
          const keywordCountMap = {};
          records.forEach(record => {
            const keyword = record.keyword?.trim();
            // 过滤空关键词
            if (!keyword) return;
            // 累计次数
            keywordCountMap[keyword] = (keywordCountMap[keyword] || 0) + 1;
          });
    
          // 4. 转为数组并按搜索次数降序排序
          let hotKeywords = Object.keys(keywordCountMap).map(keyword => ({
            keyword,
            count: keywordCountMap[keyword]
          })).sort((a, b) => {
            // 优先按次数降序，次数相同按关键词字母升序（可选）
            return b.count - a.count || a.keyword.localeCompare(b.keyword, 'zh-CN');
          });
    
          // 5. 补充默认词条（若热门词条数量不足limit）
          const defaultKeywords = [
            { keyword: '耳机', count: 0 },
            { keyword: '教材', count: 0 },
            { keyword: '篮球', count: 0 },
            { keyword: '键盘', count: 0 },
            { keyword: '台灯', count: 0 },
            { keyword: '自行车', count: 0 }
          ];
          if (hotKeywords.length < limit) {
            // 补充未在热门列表中的默认词条
            defaultKeywords.forEach(defaultItem => {
              const isExist = hotKeywords.some(item => item.keyword === defaultItem.keyword);
              if (!isExist) {
                hotKeywords.push(defaultItem);
                // 达到数量限制则停止
                if (hotKeywords.length >= limit) return;
              }
            });
          }
    
          // 6. 截取指定数量，返回结果
          hotKeywords = hotKeywords.slice(0, limit);
          console.log('最终热门搜索列表：', hotKeywords);
          return hotKeywords;
    
        } catch (err) {
          console.error('获取热门搜索失败：', err);
          // 异常时返回默认列表
          const defaultList = [
            { keyword: '耳机', count: 0 },
            { keyword: '教材', count: 0 },
            { keyword: '篮球', count: 0 },
            { keyword: '键盘', count: 0 },
            { keyword: '台灯', count: 0 },
            { keyword: '自行车', count: 0 }
          ];
          return defaultList.slice(0, limit);
        }
      },
  
    // 添加下拉刷新
    onPullDownRefresh() {
      console.log('下拉刷新');
      this.loadAllData().then(() => {
        // 刷新热门标签
        this.getHotSearchKeywords({ limit: 10, days: 7 }).then(hotList => {
          this.setData({ hotSearchList: hotList.map(item => item.keyword) });
        });
        wx.stopPullDownRefresh();
      }).catch(err => {
        wx.stopPullDownRefresh();
      });
    },
  
    // 页面显示时刷新数据
    onShow() {
      // 只在首次加载时获取数据，从详情页返回时不重新加载
      if (!this.data.allGoodsList || this.data.allGoodsList.length === 0) {
        console.log('首次加载商品数据');
        this.loadAllData(false);
      } else {
        console.log('已有商品数据，保留搜索结果');
      }
    },
  
    // 加载搜索历史
    loadSearchHistory() {
      const history = wx.getStorageSync('searchHistory') || [];
      this.setData({ searchHistory: history });
    },
  
    // 保存搜索历史
    saveSearchHistory() {
      wx.setStorageSync('searchHistory', this.data.searchHistory);
    },
  
    // 加载所有商品数据
    async loadAllData() {
      try {
        const db = wx.cloud.database();
        const { searchType } = this.data;
        
        console.log('当前搜索类型:', searchType, '来源:', this.data.source);
        
        if (searchType === 'goods') {
          // 搜索商品：从POST表获取，排除愿望
          const result = await db.collection('POST')
            .where({
              switch: db.command.neq('wish') // 排除愿望
            })
            .orderBy('createTime', 'desc')
            .limit(100)
            .get();
          
          console.log('商品数据加载成功，数量:', result.data.length);
          const processedData = this.processGoodsData(result.data);
          this.setData({ 
            allGoodsList: processedData,
            searchResults: [] // 清空搜索结果
          });
        } else {
          // 搜索愿望：从POST表中筛选愿望
          try {
            const result = await db.collection('POST')
              .where({
                switch: 'wish'
              })
              .orderBy('createTime', 'desc')
              .limit(100)
              .get();
            
            console.log('愿望数据加载成功，数量:', result.data.length);
            const processedData = this.processGoodsData(result.data);
            this.setData({ 
              allGoodsList: processedData,
              searchResults: [] // 清空搜索结果
            });
          } catch (error) {
            console.error('愿望数据加载失败:', error);
            // 如果愿望数据加载失败，使用空数组
            this.setData({ 
              allGoodsList: [],
              searchResults: [] // 清空搜索结果
            });
          }
        }
        
      } catch (error) {
        console.error('加载商品数据失败:', error);
        this.setData({ 
          allGoodsList: [],
          searchResults: []
        });
      }
    },
  
    // 处理商品数据
    processGoodsData(goodsList) {
      return goodsList.map(item => {
        // 统一处理用户信息
        let nickname = '匿名用户';
        let avatar = '/images/avatar.png';
        let publisherId = '';
        
        if (item.publisherInfo && item.publisherInfo.nickname) {
          nickname = item.publisherInfo.nickname || '匿名用户';
          avatar = item.publisherInfo.avatar || '/images/avatar.png';
          publisherId = item.publisherId || '';
        } else if (item.userInfo && item.userInfo.nickname) {
          nickname = item.userInfo.nickname || '匿名用户';
          avatar = item.userInfo.avatar || '/images/avatar.png';
        } else if (item.nickname) {
          nickname = item.nickname || '匿名用户';
          avatar = item.avatar || '/images/avatar.png';
        }
        
        // 处理图片URL
        let imageUrl = '/images/default.jpg';
        if (item.images && item.images.length > 0 && item.images[0]) {
          imageUrl = item.images[0];
        }
        
        // 处理价格
        let price = 0;
        if (typeof item.price === 'number') {
          price = item.price;
        } else if (item.price) {
          price = parseFloat(item.price) || 0;
        }
        
        // 处理分类标签
        let tags = [];
        if (item.categories && Array.isArray(item.categories)) {
          tags = item.categories;
        } else if (item.tag && Array.isArray(item.tag)) {
          tags = item.tag;
        }
        
        // 处理显示时间
        let displayTime = '';
        if (item.createTime) {
          let date;
          
          try {
            if (typeof item.createTime === 'object') {
              if (item.createTime.getTime && typeof item.createTime.getTime === 'function') {
                date = item.createTime;
              } else if (item.createTime.$date) {
                date = new Date(item.createTime.$date);
              }
            } else if (typeof item.createTime === 'string') {
              date = new Date(item.createTime);
            } else if (typeof item.createTime === 'number') {
              date = new Date(item.createTime);
            }
            
            if (!date || isNaN(date.getTime())) {
              displayTime = '';
            } else {
              const now = new Date();
              const diffTime = Math.abs(now.getTime() - date.getTime());
              const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));
              
              if (diffDays === 0) {
                // 今天
                const hours = date.getHours().toString().padStart(2, '0');
                const minutes = date.getMinutes().toString().padStart(2, '0');
                displayTime = `${hours}:${minutes}`;
              } else if (diffDays === 1) {
                displayTime = '昨天';
              } else if (diffDays < 7) {
                displayTime = `${diffDays}天前`;
              } else {
                const month = (date.getMonth() + 1).toString().padStart(2, '0');
                const day = date.getDate().toString().padStart(2, '0');
                displayTime = `${month}-${day}`;
              }
            }
          } catch (error) {
            console.error('格式化时间出错:', error);
            displayTime = '';
          }
        }
        
        // 关键修改：确保switch字段正确传递
        const itemSwitch = item.switch || 'object'; // 默认为商品
        
        return {
          id: item._id || item.id,
          title: item.title || '未命名商品',
          description: item.description || '暂无描述',
          price: price,
          image: imageUrl,
          transactionType: item.transactionType || 'cash',
          tag: tags,
          user: {
            nickname: nickname,
            avatar: avatar,
            publisherId: publisherId
          },
          expectedSwap: item.expectedSwap || '',
          switch: itemSwitch, // 确保switch字段正确
          createTime: item.createTime || new Date().toISOString(),
          displayTime: displayTime,
          status: item.status || 'selling',
          rawData: item // 保留原始数据用于调试
        };
      });
    },
  
    // 搜索输入
    onSearchInput(e) {
      const value = e.detail.value;
      this.setData({ 
        searchValue: value,
        showClearBtn: value.trim().length > 0
      });
      
      if (value.trim()) {
        this.performSearch(value.trim());
      } else {
        this.setData({ searchResults: [] });
      }
    },
  
    // 清除输入内容
    onClearInput() {
      console.log('清除输入内容');
      this.setData({ 
        searchValue: '',
        searchResults: [],
        showClearBtn: false
      });
      
      // 获取焦点回到输入框
      wx.nextTick(() => {
        const query = wx.createSelectorQuery();
        query.select('.search-input').fields({
          properties: ['context']
        }).exec((res) => {
          if (res[0] && res[0].context) {
            res[0].context.focus();
          }
        });
      });
    },
  
    // 搜索确认
    onSearchConfirm(e) {
      const keyword = e.detail.value.trim();
      if (!keyword) {
        return;
      }
      
      this.addToSearchHistory(keyword);
      this.performSearch(keyword);
      // 新增：搜索确认时入库
      this.addSearchRecordToDB(keyword);
    },
  
    // 搜索函数
    performSearch(keyword) {
      console.log('=== 执行搜索 ===');
      console.log('关键词:', keyword);
      console.log('商品总数:', this.data.allGoodsList.length);
      
      const { allGoodsList } = this.data;
      const searchKey = keyword.toLowerCase().trim();
      
      const results = allGoodsList.filter(item => {
        // 标题搜索
        const titleMatch = item.title && 
                          item.title.toLowerCase().includes(searchKey);
        
        // 描述搜索
        const descMatch = item.description && 
                         item.description.toLowerCase().includes(searchKey);
        
        // 用户昵称搜索
        const userMatch = item.user.nickname && 
                         item.user.nickname.toLowerCase().includes(searchKey);
        
        // 期望交换物搜索
        const swapMatch = item.expectedSwap && 
                         item.expectedSwap.toLowerCase().includes(searchKey);
        
        // 分类标签搜索
        const tagMatch = item.tag && 
                        Array.isArray(item.tag) &&
                        item.tag.some(tag => 
                          tag && tag.toLowerCase().includes(searchKey)
                        );
        
        return titleMatch || descMatch || userMatch || swapMatch || tagMatch;
      });
      
      console.log('搜索结果数量:', results.length);
      
      this.setData({ searchResults: results });
    },
  
    // 添加到搜索历史
    addToSearchHistory(keyword) {
      let history = [...this.data.searchHistory];
      
      history = history.filter(item => item !== keyword);
      history.unshift(keyword);
      
      if (history.length > 10) {
        history = history.slice(0, 10);
      }
      
      this.setData({ searchHistory: history });
      this.saveSearchHistory();
    },
  
    // 点击历史记录
    onHistoryItemTap(e) {
      const keyword = e.currentTarget.dataset.keyword;
      
      if (!keyword || keyword.trim() === '') {
        return;
      }
      
      this.setData({ 
        searchValue: keyword,
        searchResults: [],
        showClearBtn: true
      });
      
      this.performSearch(keyword);
      // 新增：点击历史记录时也入库
      this.addSearchRecordToDB(keyword);
      
      // 滚动到顶部
      wx.pageScrollTo({ 
        scrollTop: 0, 
        duration: 300 
      });
    },
  
    // 删除单个历史记录
    onDeleteHistory(e) {
      const index = e.currentTarget.dataset.index;
      
      let history = [...this.data.searchHistory];
      history.splice(index, 1);
      
      this.setData({ 
        searchHistory: history 
      });
      
      this.saveSearchHistory();
      
      wx.showToast({
        title: '已删除',
        icon: 'success',
        duration: 1000
      });
    },
  
    // 废弃原getHotTags，替换为数据库获取
    // async getHotTags() { ... },
  
    // 点击热门标签
    onHotTagTap(e) {
      const keyword = e.currentTarget.dataset.keyword;
      
      this.setData({ 
        searchValue: keyword,
        showClearBtn: true
      });
      this.addToSearchHistory(keyword);
      this.performSearch(keyword);
      // 新增：点击热门标签时入库
      this.addSearchRecordToDB(keyword);
    },
  
    // 一键清除历史记录
    onClearAllHistory() {
      wx.showModal({
        title: '提示',
        content: '确定要清除所有搜索历史吗？',
        success: (res) => {
          if (res.confirm) {
            this.setData({ searchHistory: [] });
            this.saveSearchHistory();
            wx.showToast({
              title: '已清除',
              icon: 'success',
              duration: 1500
            });
          }
        }
      });
    },
  
    // 点击搜索结果项
    onResultItemTap(e) {
      const item = e.currentTarget.dataset.item;
      if (!item || !item.id) {
        wx.showToast({
          title: '商品信息错误',
          icon: 'error',
          duration: 1500
        });
        return;
      }
      
      // 如果当前输入框有内容，将其添加到搜索历史
      const currentSearchValue = this.data.searchValue.trim();
      if (currentSearchValue) {
        this.addToSearchHistory(currentSearchValue);
        // 新增：点击结果项时也入库
        this.addSearchRecordToDB(currentSearchValue);
      }
      
      // 关键修改：根据商品类型传递type参数
      const itemType = item.switch === 'wish' ? 'wish' : 'object';
      console.log('跳转到详情页，商品类型:', itemType, 'switch字段:', item.switch);
      
      wx.navigateTo({
        url: `/pages/detail/detail?id=${item.id}&type=${itemType}`
      });
    },
  
    // 修改：原来的取消函数更名为清空输入
    onCancel() {
      this.onClearInput();
    },
  
    // 手动刷新按钮
    onRefreshTap() {
      this.loadAllData().then(() => {
        // 新增：刷新时同时刷新热门标签
        this.getHotSearchKeywords({ limit: 10, days: 7 }).then(hotList => {
          this.setData({ hotSearchList: hotList.map(item => item.keyword) });
        });
        wx.showToast({
          title: '刷新成功',
          icon: 'success',
          duration: 1500
        });
      });
    }
  });