// 云函数：createTransaction1
// 功能：创建商品交易记录
// 路径：cloudfunctions/createTransaction1/index.js

const cloud = require('wx-server-sdk');

cloud.init({
  env: cloud.DYNAMIC_CURRENT_ENV
});

const db = cloud.database();
const FUNC_VERSION = 'createTransaction1@2025-12-15a';
const _ = db.command;

// 云函数入口函数
exports.main = async (event, context) => {
  const wxContext = cloud.getWXContext();
  const openid = wxContext.OPENID;
  
  try {
    // ========== 1. 参数验证 ==========
    console.log('开始创建交易，参数:', event);
    
    // 必需参数验证
    const requiredFields = ['goodsId'];
    const missingFields = requiredFields.filter(field => !event[field]);
    
    if (missingFields.length > 0) {
      return {
        code: 400,
        message: `缺少必要参数: ${missingFields.join(', ')}`,
        data: null
      };
    }
    
    // ========== 2. 验证商品状态 ==========
    const goodsDoc = await db.collection('POST').doc(event.goodsId).get();
    
    if (!goodsDoc.data) {
      return {
        code: 404,
        message: '商品不存在',
        data: { version: FUNC_VERSION }
      };
    }
    
    const goodsData = goodsDoc.data;
    
    // 检查商品是否可交易（允许 selling 与 wishing 状态创建交易）
    const allowedStatuses = ['selling', 'wishing'];
    const currentStatusRaw = goodsData.status;
    const currentStatus = String(currentStatusRaw || 'selling').trim().toLowerCase();
    console.log('商品状态校验: raw=', currentStatusRaw, 'normalized=', currentStatus, 'allowed=', allowedStatuses);
    if (!allowedStatuses.includes(currentStatus)) {
      return {
        code: 409,
        message: `商品当前状态为"${currentStatus}"，无法创建交易`,
        data: {
          currentStatus,
          availableStatus: allowedStatuses,
          version: FUNC_VERSION
        }
      };
    }
    
    // 检查是否是自己购买自己的商品
    if (goodsData._openid === openid) {
      return {
        code: 403,
        message: '不能购买自己发布的商品',
        data: { version: FUNC_VERSION }
      };
    }
    
    // ========== 3. 构建交易数据 ==========
    const transactionTime = event.transactionTime || new Date().toISOString();
    const transactionLocation = event.transactionLocation || '';
    
    const transactionData = {
      // 基础信息
      _openid: openid,
      goodsId: event.goodsId,
      transactionTime: transactionTime,
      transactionLocation: transactionLocation,
      remark: event.remark || '',
      
      // 商品信息快照
      goodsInfo: {
        title: goodsData.title || '',
        price: goodsData.price || 0,
        images: goodsData.images || [],
        sellerOpenid: goodsData._openid,
        category: goodsData.category || '',
        condition: goodsData.condition || 'unknown'
      },
      
      // 交易双方
      buyerInfo: {
        openid: openid,
        nickName: event.buyerNickName || '',
        avatarUrl: event.buyerAvatarUrl || '',
        contact: event.buyerContact || ''
      },
      sellerInfo: {
        openid: goodsData._openid,
        nickName: goodsData.sellerNickName || '',
        avatarUrl: goodsData.sellerAvatarUrl || '',
        contact: goodsData.contactInfo || ''
      },
      
      // 交易状态
      status: 'pending', // 待确认
      statusHistory: [{
        status: 'pending',
        time: db.serverDate(),
        note: '交易创建'
      }],
      
      // 系统字段
      transactionNo: generateTransactionNo(),
      createTime: db.serverDate(),
      updateTime: db.serverDate(),
      
      // 交易方式（可选）
      paymentMethod: event.paymentMethod || 'face_to_face', // 默认面交
      deliveryMethod: event.deliveryMethod || 'self_pickup' // 默认自提
    };
    
    // ========== 4. 数据库事务：创建交易并更新商品状态 ==========
    const transaction = await db.runTransaction(async transaction => {
      // 4.1 检查商品是否仍然可用
      const goodsCheck = await transaction.collection('POST').doc(event.goodsId).get();
      const current = String((goodsCheck.data && goodsCheck.data.status) || 'selling').trim().toLowerCase();
      if (!allowedStatuses.includes(current)) {
        throw new Error(`商品状态已变化(${current})`);
      }
      
      // 4.2 创建交易记录
      const transResult = await transaction.collection('transactions').add({
        data: transactionData
      });
      
      // 4.3 更新商品状态为交易中
      await transaction.collection('POST').doc(event.goodsId).update({
        data: {
          status: 'trading',
          tradingWith: openid, // 记录正在交易的买家
          updateTime: db.serverDate()
        }
      });
      
      return {
        transactionId: transResult._id,
        transactionNo: transactionData.transactionNo
      };
    });
    
    // ========== 5. （可选）通知逻辑下放到客户端 ==========
    // 为避免云函数在复杂网络场景中超时，这里的消息/订阅通知改由客户端在收到成功结果后触发。
    // 如需恢复，可改为使用 Promise.race 做 1-2 秒超时保护，再不中断主流程。
    
    // ========== 6. 返回成功结果 ==========
    console.log('交易创建成功，ID:', transaction.transactionId);
    
    return {
      code: 200,
      message: '交易创建成功',
      data: {
        transactionId: transaction.transactionId,
        transactionNo: transaction.transactionNo,
        status: 'pending',
        goodsInfo: transactionData.goodsInfo,
        createTime: new Date().toISOString(),
        version: FUNC_VERSION
      }
    };
    
  } catch (error) {
    console.error('创建交易失败:', error);
    
    // 根据错误类型返回不同的错误信息
    let errorCode = 500;
    let errorMessage = '交易创建失败';
    
    if (error.message.includes('商品状态已变化')) {
      errorCode = 409;
      errorMessage = '商品状态已变化，请刷新后重试';
    } else if (error.message.includes('not found')) {
      errorCode = 404;
      errorMessage = '商品不存在或已被删除';
    }
    
    return {
      code: errorCode,
      message: errorMessage,
      error: process.env.NODE_ENV === 'development' ? error.message : undefined,
      data: { version: FUNC_VERSION }
    };
  }
};

// ========== 辅助函数 ==========

/**
 * 生成交易编号
 * 格式：T + 年月日 + 4位随机数 + 2位校验码
 * 示例：T20231215012345
 */
function generateTransactionNo() {
  const date = new Date();
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  const seconds = String(date.getSeconds()).padStart(2, '0');
  
  // 生成4位随机数
  const randomNum = Math.floor(Math.random() * 10000).toString().padStart(4, '0');
  
  // 简单校验码（后两位数字和模100）
  const baseNumber = year + month + day + hours + minutes + seconds + randomNum;
  let sum = 0;
  for (let i = 0; i < baseNumber.length; i++) {
    sum += parseInt(baseNumber[i]);
  }
  const checkCode = String(sum % 100).padStart(2, '0');
  
  return `T${year}${month}${day}${hours}${minutes}${seconds}${randomNum}${checkCode}`;
}

/**
 * 发送通知给卖家
 */
async function sendNotificationToSeller(sellerOpenid, transactionData) {
  try {
    // 获取卖家的formId或订阅消息权限（实际开发中需要处理）
    // 这里只是一个示例结构
    
    // 实际发送消息的代码
    /*
    const result = await cloud.openapi.subscribeMessage.send({
      touser: sellerOpenid,
      template_id: 'YOUR_TEMPLATE_ID',
      page: '/pages/transaction/detail?id=' + transactionData.transactionId,
      data: {
        thing1: { value: transactionData.goodsInfo.title },
        time2: { value: new Date(transactionData.transactionTime).toLocaleString() },
        thing3: { value: transactionData.buyerInfo.nickName || '一位用户' }
      }
    });
    */
    
    console.log('已发送通知给卖家:', sellerOpenid);
    return true;
  } catch (error) {
    console.error('发送通知失败:', error);
    throw error;
  }
}