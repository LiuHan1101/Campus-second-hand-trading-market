const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

/**
 * data: { sessionId?: string, chatId?: string, userOpenid: string }
 */
exports.main = async (event) => {
  const { sessionId, chatId, userOpenid } = event || {};
  if (!userOpenid) return { code: 400, message: 'userOpenid required' };

  try {
    let docId = sessionId;
    if (!docId && chatId) {
      const res = await db.collection('chat_sessions').where({ chatId }).limit(1).get();
      const doc = res.data && res.data[0];
      docId = doc && doc._id;
    }
    if (!docId) return { code: 404, message: 'session not found' };

    // 清零指定用户的未读；若键不存在则清零所有键
    const sdoc = await db.collection('chat_sessions').doc(docId).get();
    const unread = (sdoc.data && sdoc.data.unread) || {};
    const keys = Object.keys(unread || {});
    const updates = {};
    if (keys.includes(userOpenid)) {
      updates[`unread.${userOpenid}`] = 0;
    } else {
      keys.forEach(k => { updates[`unread.${k}`] = 0; });
    }
    await db.collection('chat_sessions').doc(docId).update({ data: updates });
    return { code: 200, message: 'cleared', docId };
  } catch (e) {
    return { code: 500, message: 'error', error: String(e) };
  }
};
