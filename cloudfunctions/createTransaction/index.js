// 云函数入口函数
exports.main = async (event, context) => {
  const wxContext = cloud.getWXContext();
  const openid = wxContext.OPENID;
  
  try {
    // 1. 验证必填字段
    const requiredFields = ['goodsId', 'transactionTime', 'transactionLocation'];
    for (const field of requiredFields) {
      if (!event[field]) {
        return {
          code: 400,
          message: `缺少必要字段: ${field}`
        };
      }
    }
    
    // 2. 构建交易数据
    const transactionData = {
      _openid: openid,
      goodsId: event.goodsId,
      goodsTitle: event.goodsTitle || '',
      goodsPrice: event.goodsPrice || 0,
      transactionTime: event.transactionTime,
      transactionDate: event.transactionDate || '', // 新增：单独日期
      transactionTimeOnly: event.transactionTimeOnly || '', // 新增：单独时间
      transactionLocation: event.transactionLocation,
      remark: event.remark || '',
      buyerInfo: {
        openid: openid,
      },
      status: 'pending',
      createTime: db.serverDate(),
      updateTime: db.serverDate(),
      transactionNo: generateTransactionNo()
    };
    
    // 3. 保存到数据库
    const result = await db.collection('transactions').add({
      data: transactionData
    });
    
    // 4. 可选：更新商品状态为交易中
    try {
      await db.collection('goods').doc(event.goodsId).update({
        data: {
          status: 'trading',
          updateTime: db.serverDate()
        }
      });
    } catch (goodsErr) {
      console.log('更新商品状态失败，但不影响交易创建:', goodsErr);
    }
    
    // 5. 返回成功结果
    return {
      code: 200,
      message: '交易创建成功',
      data: {
        transactionId: result._id,
        transactionNo: transactionData.transactionNo,
        ...transactionData
      }
    };
    
  } catch (error) {
    console.error('创建交易失败:', error);
    return {
      code: 500,
      message: '交易创建失败',
      error: error.message
    };
  }
};