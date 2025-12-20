// cloudfunctions/getSellerRating/index.js
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

exports.main = async (event, context) => {
  console.log('云函数 getSellerRating 被调用');
  console.log('event 参数:', event);
  console.log('context 信息:', context);
  
  try {
    const { sellerOpenid } = event;
    
    if (!sellerOpenid) {
      console.log('错误：缺少 sellerOpenid 参数');
      return {
        success: false,
        message: '缺少卖家openid',
        averageRating: 5.0,
        ratingCount: 0,
        creditScore: 600
      };
    }
    
    console.log('开始查询卖家评价，openid:', sellerOpenid);
    
    const db = cloud.database();
    const _ = db.command;
    
    // 查询卖家收到的所有评价
    let reviews = [];
    try {
      const reviewsRes = await db.collection('reviews')
        .where({
          sellerOpenid: sellerOpenid,
          deleted: _.neq(true)  // 排除已删除的
        })
        .orderBy('createTime', 'desc')
        .limit(50)  // 与信用中心保持一致：最多50条
        .get();
      
      reviews = reviewsRes.data;
      console.log('查询到评价数量:', reviews.length);
      
      // 详细输出每条评价的数据
      reviews.forEach((review, index) => {
        console.log(`评价 ${index + 1}:`, {
          id: review._id,
          ratings: review.ratings || {},
          hasQuality: review.ratings?.quality !== undefined,
          hasService: review.ratings?.service !== undefined,
          hasDescription: review.ratings?.description !== undefined,
          qualityScore: review.ratings?.quality || 0,
          serviceScore: review.ratings?.service || 0,
          descriptionScore: review.ratings?.description || 0
        });
      });
      
    } catch (dbError) {
      console.error('查询数据库失败:', dbError);
      return {
        success: false,
        message: '查询数据库失败: ' + dbError.message,
        averageRating: 5.0,
        ratingCount: 0,
        creditScore: 600
      };
    }
    
    // 如果没有评价
    if (reviews.length === 0) {
      console.log('卖家暂无评价记录');
      return {
        success: true,
        message: '暂无评价记录',
        averageRating: 5.0,
        ratingCount: 0,
        creditScore: 600
      };
    }
    
    // ★★★ 关键修改：完全复制信用中心的 calculateCreditScore 逻辑 ★★★
    
    // 初始化各维度统计
    const dimensions = {
      description: { total: 0, count: 0 },  // 描述相符
      service: { total: 0, count: 0 },       // 服务态度
      quality: { total: 0, count: 0 },       // 商品质量
      overall: { total: 0, count: 0 }        // 整体平均分
    };
    
    // 统计所有评价的各维度分数
    reviews.forEach((review, index) => {
      const ratings = review.ratings || {};
      
      console.log(`处理评价 ${index + 1}:`, {
        ratings,
        description: ratings.description,
        service: ratings.service,
        quality: ratings.quality
      });
      
      // 描述相符
      if (ratings.description !== undefined) {
        dimensions.description.total += ratings.description;
        dimensions.description.count++;
      }
      
      // 服务态度
      if (ratings.service !== undefined) {
        dimensions.service.total += ratings.service;
        dimensions.service.count++;
      }
      
      // 商品质量
      if (ratings.quality !== undefined) {
        dimensions.quality.total += ratings.quality;
        dimensions.quality.count++;
      }
      
      // 整体平均分（与信用中心完全一致的逻辑）
      let avgScore;
      if (review.averageRating !== undefined) {
        avgScore = review.averageRating;
        console.log(`评价 ${index + 1} 使用 averageRating:`, avgScore);
      } else {
        // 计算三个维度的平均
        const validScores = [];
        if (ratings.description !== undefined) validScores.push(ratings.description);
        if (ratings.service !== undefined) validScores.push(ratings.service);
        if (ratings.quality !== undefined) validScores.push(ratings.quality);
        
        avgScore = validScores.length > 0 
          ? validScores.reduce((a, b) => a + b, 0) / validScores.length
          : 5.0;
        
        console.log(`评价 ${index + 1} 计算平均分:`, {
          validScores,
          avgScore: avgScore.toFixed(2)
        });
      }
      
      dimensions.overall.total += avgScore;
      dimensions.overall.count++;
    });
    
    console.log('维度统计结果:', {
      description: { total: dimensions.description.total, count: dimensions.description.count },
      service: { total: dimensions.service.total, count: dimensions.service.count },
      quality: { total: dimensions.quality.total, count: dimensions.quality.count },
      overall: { total: dimensions.overall.total, count: dimensions.overall.count }
    });
    
    // 计算各维度平均分
    const descAvg = dimensions.description.count > 0 
      ? dimensions.description.total / dimensions.description.count 
      : 5.0;
    
    const serviceAvg = dimensions.service.count > 0 
      ? dimensions.service.total / dimensions.service.count 
      : 5.0;
    
    const qualityAvg = dimensions.quality.count > 0 
      ? dimensions.quality.total / dimensions.quality.count 
      : 5.0;
    
    const overallAvg = dimensions.overall.count > 0 
      ? dimensions.overall.total / dimensions.overall.count 
      : 5.0;
    
    console.log('计算出的各维度平均分:', {
      描述相符: descAvg.toFixed(2),
      服务态度: serviceAvg.toFixed(2),
      商品质量: qualityAvg.toFixed(2),
      综合平均: overallAvg.toFixed(2)
    });
    
    // 计算信用总分（350-950分）- 与信用中心完全一致
    const baseScore = 600;
    const ratingMultiplier = 50; // 平均分影响系数
    const countBonus = Math.min(reviews.length * 2, 100); // 评价数量加分，上限100
    
    let totalScore = baseScore + 
                    (overallAvg - 3.5) * ratingMultiplier * 2 + 
                    countBonus;
    
    // 限制分数范围
    totalScore = Math.max(350, Math.min(950, Math.round(totalScore)));
    
    console.log('信用分计算详情:', {
      基础分: baseScore,
      平均分影响: `(${overallAvg.toFixed(2)} - 3.5) * ${ratingMultiplier} * 2 = ${((overallAvg - 3.5) * ratingMultiplier * 2).toFixed(1)}`,
      评价数量加分: `${reviews.length} * 2 = ${countBonus}`,
      总分: totalScore
    });
    
    // 确定信用等级（与信用中心一致）
    function getCreditLevel(score) {
      if (score >= 800) {
        return { level: '优秀', desc: '信用极好，交易体验极佳' };
      } else if (score >= 700) {
        return { level: '良好', desc: '信用良好，值得信赖' };
      } else if (score >= 600) {
        return { level: '中等', desc: '信用中等，需要保持' };
      } else if (score >= 500) {
        return { level: '一般', desc: '信用一般，有待提升' };
      } else {
        return { level: '较差', desc: '信用较差，需要改进' };
      }
    }
    
    const { level, desc } = getCreditLevel(totalScore);
    
    // 计算商品详情页需要的平均分（三个维度的平均分）
    // 注意：这里要返回商品详情页显示用的平均分，不是信用分
    
    // 方法1：使用整体平均分 overallAvg（与信用中心一致）
    // 方法2：计算三个维度的平均分
    let displayAverageRating = 5.0;
    const dimensionCount = [descAvg, serviceAvg, qualityAvg]
      .filter(score => score > 0).length;
    
    if (dimensionCount >= 1) {
      const sum = (descAvg > 0 ? descAvg : 0) + 
                  (serviceAvg > 0 ? serviceAvg : 0) + 
                  (qualityAvg > 0 ? qualityAvg : 0);
      displayAverageRating = sum / dimensionCount;
    }
    
    const finalAverageRating = parseFloat(displayAverageRating.toFixed(1));
    
    console.log('最终计算结果:', {
      平均分: finalAverageRating,
      信用总分: totalScore,
      信用等级: level,
      评价数量: reviews.length
    });
    
    const result = {
      success: true,
      message: '获取成功',
      averageRating: finalAverageRating,  // 商品详情页显示的平均分
      ratingCount: reviews.length,        // 评价数量
      creditScore: totalScore,            // 信用总分
      creditLevel: level,                 // 信用等级
      creditDesc: desc,                   // 信用描述
      dimensions: {                       // 各维度分数
        description: parseFloat(descAvg.toFixed(1)),
        service: parseFloat(serviceAvg.toFixed(1)),
        quality: parseFloat(qualityAvg.toFixed(1))
      },
      debugInfo: {                        // 调试信息（生产环境可移除）
        reviewCount: reviews.length,
        overallAvg: parseFloat(overallAvg.toFixed(2)),
        descAvg: parseFloat(descAvg.toFixed(2)),
        serviceAvg: parseFloat(serviceAvg.toFixed(2)),
        qualityAvg: parseFloat(qualityAvg.toFixed(2))
      }
    };
    
    console.log('云函数返回结果:', result);
    return result;
    
  } catch (error) {
    console.error('云函数执行出错:', error);
    return {
      success: false,
      message: '云函数内部错误: ' + error.message,
      averageRating: 5.0,
      ratingCount: 0,
      creditScore: 600
    };
  }
};