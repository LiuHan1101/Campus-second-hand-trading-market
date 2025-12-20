const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();
const _ = db.command;

/**
 * sendMessage 云函数（与前端 pages/chat & chatdetail 对齐）
 * 输入参数：{ receiverId, type='text', content, postId, transactionId, chatId }
 * 行为：
 * - 写入集合：chat_messages
 * - 维护会话集合：chat_sessions（包含 lastMessage、lastMessageTime、unread 计数）
 * - 返回 chatId 以便前端建立实时监听
 */
exports.main = async (event, context) => {
  try {
    const { receiverId, type = 'text', content = '', postId = '', transactionId = '', chatId: incomingChatId = '' } = event;
    const wxContext = cloud.getWXContext();
    const senderId = event.senderId || wxContext.OPENID || '';

    if (!receiverId) {
      return { success: false, message: 'receiverId required' };
    }
    if (!senderId) {
      // 服务器端调用缺少用户上下文时，必须显式传入 senderId
      return { success: false, message: 'senderId required' };
    }

    // 防护：避免向自己发送私聊消息（会创建“和自己聊天”会话）
    if (senderId === receiverId) {
      console.info('忽略自发消息请求，senderId === receiverId:', senderId);
      return { success: false, message: 'ignore_self_send', note: 'sender and receiver are identical' };
    }

    // 生成基础 chatId（若未传入）：两端 id 按字典序排列
    let chatId = incomingChatId;
    const users = [senderId, receiverId].sort();
    const baseChatId = users.join('_');
    if (!chatId) {
      // 默认倾向复用基础会话（不带 postId），只有在没有基础会话时才考虑创建新会话
      chatId = baseChatId;
    }

    const now = new Date();

    // 1) 维护/创建会话 chat_sessions
    const sessColl = db.collection('chat_sessions');
    let sessQuery = await sessColl.where({ chatId }).limit(1).get();
    // 若未找到并且原始意图可能是 post 维度会话，则尝试回退到基础会话
    if ((!sessQuery.data || sessQuery.data.length === 0) && !incomingChatId) {
      // 如果当前 chatId 不是基础会话（历史逻辑），尝试基础会话
      if (chatId !== baseChatId) {
        sessQuery = await sessColl.where({ chatId: baseChatId }).limit(1).get();
        if (sessQuery.data && sessQuery.data.length > 0) {
          chatId = baseChatId;
        }
      } else {
        // chatId 已是基础会话，但仍不存在，则后续将以基础会话新建
      }
    }
    if (sessQuery.data && sessQuery.data.length > 0) {
      // 更新 lastMessage / lastMessageTime / unread
      const sess = sessQuery.data[0];
      // 如果前端传入了 postId 且当前会话未设置 postId，则写入，这样能够保留帖子上下文
      const resolvedPostId = sess.postId || postId || '';
      await sessColl.where({ _id: sess._id }).update({
        data: {
          lastMessage: type === 'image' ? '[图片]' : content,
          lastMessageTime: now,
          postId: resolvedPostId,
          [`unread.${receiverId}`]: _.inc(1)
        }
      });
    } else {
      // 创建新会话，优先绑定传入的 postId（若有）以建立帖子上下文
      await sessColl.add({
        data: {
          chatId,
          user1Id: senderId,
          user2Id: receiverId,
          postId: postId || '',
          lastMessage: type === 'image' ? '[图片]' : content,
          lastMessageTime: now,
          createdAt: now,
          unread: { [receiverId]: 1, [senderId]: 0 }
        }
      });
    }

    // 2) 写入消息 chat_messages
    const msgDoc = {
      chatId,
      fromUserId: senderId,
      toUserId: receiverId,
      type,
      content,
      imageUrl: type === 'image' ? (event.imageUrl || '') : '',
      fileInfo: event.fileInfo || null,
      isRead: false,
      createTime: now,
      // 消息上可保留 postId 作为上下文
      postId: postId || '',
      transactionId: transactionId || ''
    };
    const addRes = await db.collection('chat_messages').add({ data: msgDoc });

    // 3) 发送通知（可选，失败不阻塞）
    try {
      await cloud.callFunction({
        name: 'sendNotification',
        data: {
          toOpenId: receiverId,
          title: '您有新消息',
          content: content || (type === 'image' ? '[图片]' : ''),
          extra: { chatId }
        }
      });
    } catch (notifyErr) {
      console.warn('发送通知失败：', notifyErr);
    }

    return { success: true, messageId: addRes._id, chatId };
  } catch (err) {
    console.error(err);
    return { success: false, error: err.message };
  }
};
