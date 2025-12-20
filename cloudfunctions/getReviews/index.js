// cloudfunctions/getReviews/index.js
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

exports.main = async (event, context) => {
  const db = cloud.database();
  const _ = db.command;
  
  const { 
    postId,           // 按商品查询
    sellerOpenid,     // 按卖家查询
    buyerOpenid,      // 按买家查询
    page = 1, 
    pageSize = 10 
  } = event;
  
  const skip = (page - 1) * pageSize;
  
  try {
    // 构建查询条件
    const query = {};
    if (postId) query.postId = postId;
    if (sellerOpenid) query.sellerOpenid = sellerOpenid;
    if (buyerOpenid) query.buyerOpenid = buyerOpenid;
    
    // 获取评价列表
    const reviewsRes = await db.collection('reviews')
      .where(query)
      .orderBy('createTime', 'desc')
      .skip(skip)
      .limit(pageSize)
      .get();
    
    // 获取总数
    const totalRes = await db.collection('reviews')
      .where(query)
      .count();
    
    // 获取评价统计
    let stats = null;
    if (postId || sellerOpenid) {
      const statsPipeline = [];
      
      if (postId) statsPipeline.push(_.aggregate.match({ postId }));
      if (sellerOpenid) statsPipeline.push(_.aggregate.match({ sellerOpenid }));
      
      statsPipeline.push(
        _.aggregate.group({
          _id: null,
          total: _.sum(1),
          avgQuality: _.avg('$ratings.quality'),
          avgService: _.avg('$ratings.service'),
          avgDescription: _.avg('$ratings.description'),
          avgTotal: _.avg('$averageRating')
        })
      );
      
      const statsRes = await db.collection('reviews')
        .aggregate()
        .match(query)
        .group({
          _id: null,
          total: _.sum(1),
          avgQuality: _.avg('$ratings.quality'),
          avgService: _.avg('$ratings.service'),
          avgDescription: _.avg('$ratings.description'),
          avgTotal: _.avg('$averageRating')
        })
        .end();
      
      if (statsRes.list.length > 0) {
        stats = statsRes.list[0];
      }
    }
    
    return {
      code: 200,
      data: {
        reviews: reviewsRes.data,
        pagination: {
          page,
          pageSize,
          total: totalRes.total,
          totalPages: Math.ceil(totalRes.total / pageSize)
        },
        stats
      }
    };
    
  } catch (error) {
    console.error('获取评价失败:', error);
    return {
      code: 500,
      message: '获取评价失败'
    };
  }
};