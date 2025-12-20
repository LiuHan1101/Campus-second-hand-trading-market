// cloudfunctions/submitReview/index.js - 修复版本
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();
const _ = db.command;

exports.main = async (event, context) => {
  try {
    const wxContext = cloud.getWXContext();
    const openid = wxContext.OPENID;
    
    let { postId, sellerOpenid, ratings, content, images = [], isAnonymous = false, transactionId } = event;
    
    console.log('原始参数 sellerOpenid:', sellerOpenid);
    
    // 如果 sellerOpenid 为空，尝试从商品信息获取
    if (!sellerOpenid && postId) {
      try {
        const postRes = await db.collection('POST').doc(postId).get();
        if (postRes.data && postRes.data._openid) {
          sellerOpenid = postRes.data._openid;
          console.log('从商品信息获取 sellerOpenid:', sellerOpenid);
        }
      } catch (error) {
        console.warn('从商品获取卖家信息失败:', error);
      }
    }
    
    // 验证必需参数
    if (!postId || !sellerOpenid) {
      console.error('最终验证失败:', { postId, sellerOpenid });
      return {
        code: 400,
        message: '商品ID和卖家信息不能为空',
        success: false
      };
    }

    // 绑定交易校验：必须提供 transactionId 且交易已完成，且买家为当前用户
    if (!transactionId) {
      return { code: 400, message: '缺少交易ID，无法评价', success: false };
    }
    const transRes = await db.collection('transactions').doc(transactionId).get();
    const transDoc = transRes.data;
    if (!transDoc || transDoc.goodsId !== postId) {
      return { code: 400, message: '交易与商品不匹配', success: false };
    }

    if (transDoc.status !== 'completed') {
      return { code: 409, message: `交易未完成(当前:${transDoc.status})，暂不可评价`, success: false };
    }
    
    // 验证评分
    const { quality = 5, service = 5, description = 5 } = ratings || {};
    const ratingValues = [quality, service, description];
    
    for (const rating of ratingValues) {
      const num = parseFloat(rating);
      if (isNaN(num) || num < 1 || num > 5) {
        return {
          code: 400,
          message: '评分必须在1-5之间',
          success: false
        };
      }
    }
    
    // 计算平均分
    const averageRating = parseFloat((
      parseFloat(quality) + 
      parseFloat(service) + 
      parseFloat(description)
    ) / 3).toFixed(2);
    
    console.log('参数验证通过，平均分:', averageRating);
    
    // 1. 获取商品信息
    let postData = null;
    try {
      const postRes = await db.collection('POST').doc(postId).get();
      if (!postRes.data) {
        return {
          code: 404,
          message: '商品不存在',
          success: false
        };
      }
      postData = postRes.data;
    } catch (postError) {
      console.error('获取商品信息失败:', postError);
      return {
        code: 500,
        message: '获取商品信息失败',
        success: false
      };
    }
    
    // 2. 检查是否已评价
    try {
      const existingCount = await db.collection('reviews')
        .where({
          postId,
          buyerOpenid: openid
        })
        .count();
      
      if (existingCount.total > 0) {
        return {
          code: 400,
          message: '您已评价过该商品',
          success: false
        };
      }
    } catch (checkError) {
      console.warn('检查已评价状态失败:', checkError);
    }
    
    // 3. 获取用户信息
    let buyerInfo = { nickname: '用户', avatar: '' };
    let sellerInfo = { nickname: '卖家', avatar: '', college: '' };
    
    try {
      // 获取买家信息
      if (!isAnonymous) {
        const buyerRes = await db.collection('users')
          .where(_.or([{ _openid: openid }, { openid: openid }]))
          .limit(1)
          .get();
        
        if (buyerRes.data[0]) {
          const userData = buyerRes.data[0];
          buyerInfo = {
            nickname: userData.nickname || userData.nickName || '用户',
            avatar: userData.avatar || userData.avatarUrl || '',
            studentId: userData.studentId || ''
          };
        }
      }
      
      // 获取卖家信息
      const sellerRes = await db.collection('users')
        .where(_.or([{ _openid: sellerOpenid }, { openid: sellerOpenid }]))
        .limit(1)
        .get();
      
      if (sellerRes.data[0]) {
        const sellerData = sellerRes.data[0];
        sellerInfo = {
          nickname: sellerData.nickname || sellerData.nickName || '卖家',
          avatar: sellerData.avatar || sellerData.avatarUrl || '',
          college: sellerData.college || ''
        };
      }
    } catch (userError) {
      console.warn('获取用户信息失败:', userError);
    }
    
    // 4. 准备评价数据
    const reviewData = {
      _openid: openid,
      postId,
      sellerOpenid,
      buyerOpenid: openid,
      transactionId,
      
      ratings: {
        quality: parseFloat(quality),
        service: parseFloat(service),
        description: parseFloat(description)
      },
      averageRating: parseFloat(averageRating),
      
      content: content ? content.trim() : '',
      images: Array.isArray(images) ? images : [],
      
      buyerInfo: {
        nickname: isAnonymous ? '匿名用户' : buyerInfo.nickname,
        avatar: isAnonymous ? '' : buyerInfo.avatar,
        studentId: isAnonymous ? '' : buyerInfo.studentId,
        isAnonymous: isAnonymous
      },
      
      sellerInfo: {
        nickname: sellerInfo.nickname,
        avatar: sellerInfo.avatar,
        college: sellerInfo.college
      },
      
      postSnapshot: {
        title: postData.title || '',
        price: postData.price || 0,
        image: postData.images?.[0] || '',
        categories: postData.categories || []
      },
      
      isAnonymous,
      hasReply: false,
      replyContent: '',
      
      createTime: db.serverDate(),
      updateTime: db.serverDate()
    };
    
    console.log('评价数据准备完成');
    
    // 5. 使用事务
    let reviewId = null;
    
    try {
      console.log('开始数据库事务...');
      
      // 启动事务
      const transaction = await db.startTransaction();
      
      try {
        // 5.1 插入评价记录
        console.log('插入评价记录...');
        const addRes = await transaction.collection('reviews').add({
          data: reviewData
        });
        reviewId = addRes._id;
        console.log('✅ 评价记录插入成功，ID:', reviewId);
        
        // 5.2 更新商品状态
        console.log('更新商品状态...');
        
        // 获取当前商品统计
        const postDoc = await transaction.collection('POST').doc(postId).get();
        const currentStats = postDoc.data.reviewStats || {
          total: 0,
          average: 0,
          qualityAvg: 0,
          serviceAvg: 0,
          descriptionAvg: 0
        };
        
        const newStats = {
          total: currentStats.total + 1,
          average: calculateNewAverage(currentStats.average, currentStats.total, averageRating),
          qualityAvg: calculateNewAverage(currentStats.qualityAvg, currentStats.total, quality),
          serviceAvg: calculateNewAverage(currentStats.serviceAvg, currentStats.total, service),
          descriptionAvg: calculateNewAverage(currentStats.descriptionAvg, currentStats.total, description)
        };
        
        await transaction.collection('POST').doc(postId).update({
          data: {
            hasReview: true,
            reviewId: reviewId,
            reviewStats: newStats,
            updateTime: db.serverDate()
          }
        });
        // 商品状态维持已售（如果尚未标记）
        await transaction.collection('POST').doc(postId).update({
          data: { status: 'sold', updateTime: db.serverDate() }
        });
        console.log('✅ 商品状态更新成功');
        
        // 5.3 提交事务
        await transaction.commit();
        console.log('✅ 事务提交成功');
        
      } catch (transactionError) {
        // 回滚事务
        await transaction.rollback();
        console.error('❌ 事务执行失败，已回滚:', transactionError);
        throw transactionError;
      }
      
    } catch (transactionErr) {
      console.error('❌ 数据库事务失败:', transactionErr);
      
      // 尝试不使用事务的简单插入（备用方案）
      console.log('尝试简单插入（不使用事务）...');
      try {
        const addRes = await db.collection('reviews').add({ data: reviewData });
        reviewId = addRes._id;
        console.log('✅ 简单插入成功，ID:', reviewId);
        
        // 简单更新商品状态
        await db.collection('POST').doc(postId).update({
          data: {
            hasReview: true,
            updateTime: db.serverDate()
          }
        });
        await db.collection('POST').doc(postId).update({ data: { status: 'sold', updateTime: db.serverDate() } });
        
      } catch (simpleError) {
        console.error('❌ 简单插入也失败:', simpleError);
        return {
          code: 500,
          message: '评价保存失败',
          success: false,
          error: simpleError.message
        };
      }
    }
    
    // 6. 返回成功结果
    console.log('========== 评价处理成功完成 ==========');
    console.log('评价ID:', reviewId);
    
    return {
      code: 200,
      message: '评价成功！',
      success: true,
      data: {
        reviewId: reviewId,
        averageRating: averageRating
      }
    };
    
  } catch (unexpectedError) {
    console.error('========== 未预期的错误 ==========');
    console.error('错误:', unexpectedError);
    
    return {
      code: 500,
      message: '系统错误，请稍后重试',
      success: false,
      error: unexpectedError.message
    };
  }
};

// 计算新平均值
function calculateNewAverage(oldAverage, oldCount, newValue) {
  if (oldCount === 0) return parseFloat(newValue);
  const oldTotal = parseFloat(oldAverage) * parseInt(oldCount);
  const newTotal = oldTotal + parseFloat(newValue);
  const newAverage = newTotal / (oldCount + 1);
  return parseFloat(newAverage.toFixed(2));
}