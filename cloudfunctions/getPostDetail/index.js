// cloudfunctions/getPostDetail/index.js
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

exports.main = async (event, context) => {
  const db = cloud.database();
  const { postId } = event;
  
  try {
    // 获取商品信息
    const postRes = await db.collection('POST').doc(postId).get();
    
    if (!postRes.data) {
      return { code: 404, message: '商品不存在' };
    }
    
    // 获取卖家信息
    const sellerOpenid = postRes.data._openid;
    const sellerRes = await db.collection('users')
      .where({ openid: sellerOpenid })
      .limit(1)
      .get();
    
    const sellerInfo = sellerRes.data[0] ? {
      userId: sellerRes.data[0].openid || sellerRes.data[0]._openid,
      nickname: sellerRes.data[0].nickname || sellerRes.data[0].nickName || '卖家',
      avatar: sellerRes.data[0].avatar || sellerRes.data[0].avatarUrl || '',
      college: sellerRes.data[0].college || ''
    } : {
      userId: sellerOpenid,
      nickname: '卖家',
      avatar: '',
      college: ''
    };
    
    return {
      code: 200,
      data: {
        post: postRes.data,
        seller: sellerInfo
      }
    };
  } catch (error) {
    console.error('获取商品详情失败:', error);
    return {
      code: 500,
      message: '获取商品信息失败'
    };
  }
};