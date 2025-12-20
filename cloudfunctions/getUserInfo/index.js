// cloudfunctions/getUserInfo/index.js
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

exports.main = async (event, context) => {
  try {
    const wxContext = cloud.getWXContext();
    const openid = wxContext.OPENID;

    if (!openid) {
      return { 
        success: false, 
        message: 'openid required' 
      };
    }

    console.log('云函数 getUserInfo 被调用，openid:', openid);

    const db = cloud.database();
    
    // 优先使用 _openid 查询（这是系统字段，所有用户都有）
    let userQuery = await db.collection('users')
      .where({ _openid: openid })
      .get();
    
    console.log('通过 _openid 查询结果:', userQuery.data.length);

    // 如果找到了用户
    if (userQuery.data && userQuery.data.length > 0) {
      let userInfo = userQuery.data[0];
      
      // 修复：如果用户没有 openid 字段，添加它
      if (!userInfo.openid) {
        console.log('用户缺少 openid 字段，正在修复...');
        try {
          await db.collection('users').doc(userInfo._id).update({
            data: {
              openid: openid,
              updateTime: db.serverDate()
            }
          });
          console.log('已为用户添加 openid 字段');
          // 更新本地变量
          userInfo.openid = openid;
        } catch (updateError) {
          console.error('修复 openid 字段失败:', updateError);
        }
      }
      
      // 修复：如果用户没有 nickname 字段或为"上财同学"，设置默认值
      if (!userInfo.nickname || userInfo.nickname === '上财同学') {
        // 优先使用姓名，其次使用微信昵称
        const defaultNickname = userInfo.name || 
                              (event.userInfo ? event.userInfo.nickName : null) || 
                              '用户';
        
        try {
          await db.collection('users').doc(userInfo._id).update({
            data: {
              nickname: defaultNickname,
              updateTime: db.serverDate()
            }
          });
          console.log('已修复用户昵称:', defaultNickname);
          userInfo.nickname = defaultNickname;
        } catch (nicknameError) {
          console.error('修复昵称失败:', nicknameError);
        }
      }
      
      console.log('返回用户信息:', {
        _id: userInfo._id,
        nickname: userInfo.nickname,
        hasOpenid: !!userInfo.openid
      });
      
      return {
        success: true,
        data: {
          _id: userInfo._id,
          _openid: userInfo._openid || openid,
          openid: userInfo.openid || openid, // 确保总是有 openid
          nickname: userInfo.nickname || userInfo.nickName || userInfo.name || '用户',
          avatarUrl: userInfo.avatarUrl || userInfo.avatar || '/images/avatar.png',
          avatar: userInfo.avatar || userInfo.avatarUrl || '/images/avatar.png',
          name: userInfo.name || '',
          studentId: userInfo.studentId || '',
          phone: userInfo.phone || '',
          college: userInfo.college || '未知学院',
          isVerified: userInfo.isVerified || false,
          isRegistered: userInfo.isRegistered || false,
          createTime: userInfo.createTime
        }
      };
    } else {
      // 用户不存在，创建新用户记录
      console.log('用户不存在，创建新用户记录');
      
      const { userInfo: wxUserInfo } = event;
      
      // 构建新用户数据，确保同时有 _openid 和 openid
      const newUserData = {
        _openid: openid,
        openid: openid, // 同时保存为自定义字段
        nickname: wxUserInfo?.nickName || '用户',
        name: '', // 注册后补充
        avatarUrl: wxUserInfo?.avatarUrl || '/images/avatar.png',
        avatar: wxUserInfo?.avatarUrl || '/images/avatar.png',
        college: '未知学院',
        isVerified: false,
        isRegistered: false,
        createTime: db.serverDate(),
        updateTime: db.serverDate()
      };
      
      try {
        const addResult = await db.collection('users').add({
          data: newUserData
        });
        
        console.log('创建用户记录成功，ID:', addResult._id);
        
        return {
          success: true,
          data: {
            _id: addResult._id,
            ...newUserData
          }
        };
      } catch (createErr) {
        console.error('创建用户记录失败:', createErr);
        return {
          success: false,
          message: '创建用户记录失败'
        };
      }
    }
  } catch (err) {
    console.error('getUserInfo 云函数出错:', err);
    return { 
      success: false, 
      error: err.message 
    };
  }
};