// cloudfunctions/checkReview/index.js
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

exports.main = async (event, context) => {
  const db = cloud.database();
  const { postId, buyerOpenid } = event;
  
  try {
    // 检查是否已评价
    const reviewRes = await db.collection('reviews')
      .where({
        postId,
        buyerOpenid
      })
      .count();
    
    return {
      code: 200,
      data: {
        hasReviewed: reviewRes.total > 0,
        reviewCount: reviewRes.total
      }
    };
  } catch (error) {
    console.error('检查评价失败:', error);
    return {
      code: 500,
      message: '检查评价状态失败'
    };
  }
};