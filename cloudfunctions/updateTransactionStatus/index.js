// 云函数：updateTransactionStatus
// 功能：更新交易状态（取消/同意/拒绝），并同步商品状态
// 路径：cloudfunctions/updateTransactionStatus/index.js

const cloud = require('wx-server-sdk');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();
const _ = db.command;
const FUNC_VERSION = 'updateTransactionStatus@2025-12-12a';

exports.main = async (event, context) => {
  const wxContext = cloud.getWXContext();
  const openid = wxContext.OPENID;

  try {
    const { action, transactionId, goodsId, note } = event || {};
    const validActions = ['cancel', 'approve', 'reject', 'complete'];
    if (!action || !validActions.includes(action)) {
      return { code: 400, message: '非法操作类型', data: { validActions, version: FUNC_VERSION } };
    }

    // 查询目标交易：优先使用 transactionId，其次使用 goodsId 定位 approved 交易
    let transDoc = null;
    if (transactionId) {
      const t = await db.collection('transactions').doc(transactionId).get();
      transDoc = t.data || null;
    } else if (goodsId) {
      const t = await db.collection('transactions')
        .where({ goodsId, status: 'approved' })
        .orderBy('updateTime', 'desc')
        .limit(1)
        .get();
      transDoc = (t.data && t.data[0]) || null;
    }

    if (!transDoc) {
      return { code: 404, message: '未找到交易记录', data: { version: FUNC_VERSION } };
    }

    // 参与方与角色校验（优先使用 buyerInfo/sellerInfo），并兼容 wish 场景：买家=帖子的发布者
    let buyerOpenid = (transDoc.buyerInfo && transDoc.buyerInfo.openid) || transDoc._openid || '';
    let sellerOpenid = (transDoc.sellerInfo && transDoc.sellerInfo.openid) || (transDoc.goodsInfo && transDoc.goodsInfo.sellerOpenid) || '';

    // 读取关联帖子，确定是否为 wish 以及帖子发布者
    let postSwitch = 'object';
    let postPublisherOpenid = '';
    try {
      const postRes = await db.collection('POST').doc(transDoc.goodsId).get();
      if (postRes && postRes.data) {
        postSwitch = postRes.data.switch || 'object';
        postPublisherOpenid = postRes.data.publisherOpenid || postRes.data._openid || '';
      }
    } catch (e) {
      console.warn('[updateTransactionStatus] read POST failed (ignored):', e);
    }

    if (postSwitch === 'wish' && postPublisherOpenid) {
      // 许愿模式：买家为帖子发布者
      buyerOpenid = postPublisherOpenid;
    }

    const isBuyer = openid === buyerOpenid;
    const isSeller = openid === sellerOpenid;
    console.log('[updateTransactionStatus] role-check', { postSwitch, postPublisherOpenid, buyerOpenid, sellerOpenid, isBuyer, isSeller });

    if (action === 'complete') {
      // 仅买家可完成，且交易必须已同意
      if (!isBuyer) {
        return { code: 403, message: '只有买家可以确认收货完成交易', data: { version: FUNC_VERSION } };
      }
      if (transDoc.status !== 'approved') {
        if (transDoc.status === 'completed') {
          return { code: 200, message: '已完成', data: { status: 'completed', version: FUNC_VERSION } };
        }
        return { code: 409, message: `当前状态为${transDoc.status}，不可完成`, data: { version: FUNC_VERSION } };
      }
    }

    if (action === 'approve' || action === 'reject') {
      if (!isSeller) {
        return { code: 403, message: '只有卖家可以处理该交易', data: { version: FUNC_VERSION } };
      }
    }

    if (action === 'cancel') {
      // 允许买家或卖家取消
      if (!(isBuyer || isSeller)) {
        return { code: 403, message: '仅交易参与方可取消', data: { version: FUNC_VERSION } };
      }
      if (!['pending', 'approved'].includes(transDoc.status)) {
        if (['cancelled'].includes(transDoc.status)) {
          return { code: 200, message: '已取消', data: { status: 'cancelled', version: FUNC_VERSION } };
        }
        return { code: 409, message: `当前状态为${transDoc.status}，不可取消`, data: { version: FUNC_VERSION } };
      }
    }

    // 根据操作设置状态与商品状态
    let newStatus = transDoc.status;
    let postStatusUpdate = null;
    if (action === 'cancel') {
      newStatus = 'cancelled';
      postStatusUpdate = { status: 'selling', tradingWith: _.remove(), updateTime: db.serverDate() };
    } else if (action === 'approve') {
      newStatus = 'approved';
      postStatusUpdate = { status: 'trading', updateTime: db.serverDate() };
    } else if (action === 'reject') {
      newStatus = 'rejected';
      postStatusUpdate = { status: 'selling', tradingWith: _.remove(), updateTime: db.serverDate() };
    } else if (action === 'complete') {
      newStatus = 'completed';
      postStatusUpdate = { status: 'sold', tradingWith: _.remove(), updateTime: db.serverDate() };
    }

    // 事务更新交易与商品，并记录操作人
    await db.runTransaction(async (trx) => {
      await trx.collection('transactions').doc(transDoc._id).update({
        data: {
          status: newStatus,
          updateTime: db.serverDate(),
          statusHistory: _.push({ status: newStatus, time: db.serverDate(), note: note || action, operatorOpenid: openid })
        }
      });

      if (postStatusUpdate) {
        await trx.collection('POST').doc(transDoc.goodsId).update({ data: postStatusUpdate });
      }
    });

    // 日志与通知
    console.log('[updateTransactionStatus] done:', { action, transactionId: transDoc._id, goodsId: transDoc.goodsId, by: openid, newStatus });
    try {
      let content = '';
      if (action === 'cancel') content = '【系统通知】交易已取消。';
      if (action === 'approve') content = '【系统通知】卖家已同意交易。\n请买家到“我的-进行中”执行“确认收货”或“取消交易”。';
      if (action === 'reject') content = '【系统通知】卖家已拒绝交易。';
      if (action === 'complete') content = '【系统通知】买家已确认收货，交易完成。\n请买家到“我的-已完成”进行评价';

      await cloud.callFunction({
        name: 'sendMessage',
        data: {
          senderId: openid,
          receiverId: isBuyer ? sellerOpenid : buyerOpenid,
          type: 'text',
          content,
          postId: transDoc.goodsId,
          transactionId: transDoc._id
        }
      });
    } catch (e) {
      console.warn('发送状态通知消息失败(忽略):', e);
    }

    return { code: 200, message: '更新成功', data: { status: newStatus, version: FUNC_VERSION } };
  } catch (error) {
    console.error('更新交易状态失败:', error);
    return { code: 500, message: '更新交易状态失败', error: process.env.NODE_ENV === 'development' ? error.message : undefined, data: { version: FUNC_VERSION } };
  }
};
