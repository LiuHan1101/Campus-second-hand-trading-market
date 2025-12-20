// 云函数 syncUserCreditScore
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

exports.main = async (event, context) => {
  const { openid } = event;
  const db = cloud.database();
  
  try {
    // 1. 计算评分
    const reviewsRes = await db.collection('reviews')
      .where({ sellerOpenid: openid })
      .get();
    
    let creditScore = 4.7;
    if (reviewsRes.data.length > 0) {
      let totalScore = 0;
      reviewsRes.data.forEach(review => {
        const ratings = review.ratings || {};
        totalScore += (ratings.quality + ratings.service + ratings.description) / 3;
      });
      creditScore = parseFloat((totalScore / reviewsRes.data.length).toFixed(1));
    }
    
    // 2. 更新到 users 表
    await db.collection('users')
      .where({ openid: openid })
      .update({
        data: {
          creditScore: creditScore,
          updateTime: db.serverDate()
        }
      });
    
    return { code: 200, message: '同步成功', data: { creditScore } };
  } catch (error) {
    console.error('同步失败:', error);
    return { code: 500, message: '同步失败' };
  }
};