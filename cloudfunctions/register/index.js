// cloudfunctions/register/index.js
const cloud = require('wx-server-sdk')
cloud.init({
  env: cloud.DYNAMIC_CURRENT_ENV
})

exports.main = async (event, context) => {
  const wxContext = cloud.getWXContext()
  const db = cloud.database()

  // 1. 从事件参数中解构数据
  const { 
    token, // 从login云函数获得的简易token，用于简单验证
    studentId, 
    name, 
    phone, 
    avatarFileID, // 小程序端上传图片后得到的文件ID
    nickname // 新增：从event中解构nickname
  } = event

  // 2. (可选) 简单的token验证
  // 这里只是示例，实际应与login函数生成的逻辑对应
  const expectedTokenPrefix = wxContext.OPENID + '_'
  if (!token || !token.startsWith(expectedTokenPrefix)) {
    return { code: 401, message: '身份验证失败，请重新登录' }
  }

  // 3. 构建要存入数据库的用户资料对象
  const userData = {
    _openid: wxContext.OPENID, // 系统自动生成的字段
    openid: wxContext.OPENID,  // 新增：自定义的openid字段，与_openid相同
    studentId: studentId,
    name: name,
    phone: phone,
    avatar: avatarFileID, // 存储的是云文件ID，不是临时路径
    isRegistered: true, // 标记为已注册
    lastUpdateTime: db.serverDate() // 使用服务器时间
  }

  // 如果有昵称，添加到用户数据中
  if (nickname && nickname.trim()) {
    userData.nickname = nickname.trim()
  } else {
    // 如果没有昵称，使用姓名作为昵称
    userData.nickname = name.trim()
  }

  try {
    // 4. 查询用户是否已有记录（用于更新而非重复创建）
    const userRecord = await db.collection('users').where({
      _openid: wxContext.OPENID
    }).get()

    let result
    let userId
    
    if (userRecord.data.length > 0) {
      // 已有记录，更新信息（例如，用户重新填写资料）
      userId = userRecord.data[0]._id
      
      // 确保更新时包含openid字段
      result = await db.collection('users').doc(userId).update({
        data: {
          openid: wxContext.OPENID, // 确保openid字段存在
          studentId: studentId,
          name: name,
          phone: phone,
          nickname: userData.nickname,
          avatar: avatarFileID,
          isRegistered: true,
          lastUpdateTime: db.serverDate()
        }
      })
      
      console.log('更新用户记录，ID:', userId)
    } else {
      // 新记录，添加创建时间
      userData.createTime = db.serverDate()
      const addResult = await db.collection('users').add({
        data: userData
      })
      
      result = addResult
      userId = addResult._id
      console.log('创建新用户记录，ID:', userId)
    }

    // 5. 返回成功信息
    return {
      code: 0,
      message: '用户信息保存成功',
      data: {
        result: result,
        userId: userId,
        openid: wxContext.OPENID
      }
    }

  } catch (err) {
    console.error('云函数[register]执行失败：', err)
    // 6. 返回错误信息
    return {
      code: 500,
      message: '服务器内部错误，信息保存失败',
      error: err.message
    }
  }
}