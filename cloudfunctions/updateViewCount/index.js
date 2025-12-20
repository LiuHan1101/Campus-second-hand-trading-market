// 云函数入口文件
const cloud = require('wx-server-sdk')
cloud.init({
  env: 'cloud1-8gw6xrycfea6d00b'  // 使用您的环境ID
})

const db = cloud.database()

// 云函数入口函数
exports.main = async (event, context) => {
  const { postId } = event
  
  console.log('更新浏览次数，商品ID:', postId)
  
  if (!postId) {
    return {
      success: false,
      message: '商品ID不能为空'
    }
  }
  
  try {
    // 首先获取商品文档
    const doc = await db.collection('POST').doc(postId).get()
    if (!doc.data) {
      return {
        success: false,
        message: '商品不存在'
      }
    }
    
    // 检查是否有 viewCount 字段，如果没有则初始化为0
    const currentViewCount = doc.data.viewCount || 0
    console.log('当前浏览次数:', currentViewCount)
    
    // 更新浏览次数
    const updateData = {}
    updateData.viewCount = currentViewCount + 1
    
    const result = await db.collection('POST').doc(postId).update({
      data: updateData
    })
    
    console.log('更新结果:', result)
    
    return {
      success: true,
      viewCount: currentViewCount + 1,
      message: '浏览次数更新成功'
    }
  } catch (error) {
    console.error('更新浏览次数失败:', error)
    return {
      success: false,
      message: error.message
    }
  }
}