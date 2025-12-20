const cloud = require('wx-server-sdk');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();
const _ = db.command;

/**
 * 云函数入口：迁移 chat_sessions
 * - 将 legacy 字段 unreadCount 迁移为 per-user 映射 unread.<toUserId>
 * - 规范 hiddenAt 为毫秒时间戳（number），移除无效值
 * 迁移策略：
 * - 若存在 unreadCount>0，则读取该会话最新一条消息（chat_messages 按 createTime desc）
 *   - 若消息存在 toUserId，则将 unreadCount 累加到 unread[toUserId]
 *   - 若无法确定 toUserId，则仅删除 unreadCount，保留现有 unread 映射
 * - hiddenAt：对每个键值进行归一化，Date/字符串转为时间戳，非法值删除
 */
exports.main = async () => {
  const BATCH = 100;
  let migrated = 0;
  let skipped = 0;

  // 统计总数
  const totalRes = await db.collection('chat_sessions').count();
  const total = totalRes.total || 0;

  for (let skip = 0; skip < total; skip += BATCH) {
    const sessRes = await db.collection('chat_sessions').orderBy('lastMessageTime', 'desc').skip(skip).limit(BATCH).get();
    const sessions = sessRes.data || [];

    for (const s of sessions) {
      try {
        const updates = {};
        let needUpdate = false;

        // 1) 迁移 unreadCount
        const unreadCount = typeof s.unreadCount === 'number' ? s.unreadCount : 0;
        if (unreadCount > 0) {
          // 找最新消息，确定接收方
          let toUserId = null;
          try {
            const msgRes = await db.collection('chat_messages')
              .where({ chatId: s.chatId })
              .orderBy('createTime', 'desc')
              .limit(1)
              .get();
            const lastMsg = (msgRes.data || [])[0];
            if (lastMsg && lastMsg.toUserId) {
              toUserId = lastMsg.toUserId;
            }
          } catch (_) {}

          if (toUserId) {
            const current = (s.unread && s.unread[toUserId]) || 0;
            updates[`unread.${toUserId}`] = current + unreadCount;
          }
          // 删除 legacy 字段，无论是否成功识别接收方
          updates['unreadCount'] = _.remove();
          needUpdate = true;
        }

        // 2) 规范 hiddenAt
        if (s.hiddenAt && typeof s.hiddenAt === 'object') {
          const normalized = {};
          let changed = false;
          for (const k of Object.keys(s.hiddenAt)) {
            const val = s.hiddenAt[k];
            let ts = 0;
            if (typeof val === 'number') {
              ts = val;
            } else if (val instanceof Date) {
              ts = val.getTime();
            } else if (typeof val === 'string') {
              const parsed = Date.parse(val);
              ts = isNaN(parsed) ? 0 : parsed;
            }
            if (ts > 0) {
              normalized[k] = ts;
            } else {
              changed = true; // 非法值将被移除
            }
          }
          // 如果归一化后与原不同，则整体覆盖 hiddenAt
          const originalKeys = Object.keys(s.hiddenAt || {});
          const normalizedKeys = Object.keys(normalized);
          if (originalKeys.length !== normalizedKeys.length || originalKeys.some(k => (s.hiddenAt[k] !== normalized[k]))) {
            updates['hiddenAt'] = normalized;
            needUpdate = true;
          }
        }

        if (needUpdate) {
          await db.collection('chat_sessions').doc(s._id).update({ data: updates });
          migrated++;
        } else {
          skipped++;
        }
      } catch (err) {
        // 单条失败不阻塞整体
        skipped++;
      }
    }
  }

  return { code: 200, migrated, skipped, total };
};
