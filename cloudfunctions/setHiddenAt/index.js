const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

/**
 * data: { sessionId: string, userOpenid: string, hiddenAt?: number }
 */
exports.main = async (event) => {
  const { sessionId, userOpenid, hiddenAt } = event || {};
  if (!sessionId || !userOpenid) return { code: 400, message: 'sessionId & userOpenid required' };
  try {
    const ts = typeof hiddenAt === 'number' && hiddenAt > 0 ? hiddenAt : Date.now();
    await db.collection('chat_sessions').doc(sessionId)
      .update({ data: { [`hiddenAt.${userOpenid}`]: ts } });
    return { code: 200, message: 'hidden set', sessionId };
  } catch (e) {
    return { code: 500, message: 'error', error: String(e) };
  }
};
