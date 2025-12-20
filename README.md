# SUFEchange 二手交易平台（微信小程序 + 云开发）

一个面向校园的二手交易与心愿池平台，包含发帖、私聊、交易流程、评价与信用分等能力。端侧使用微信小程序组件（TDesign、WeUI），服务侧基于微信云开发（云函数、数据库、文件存储）。

## 项目组成员
- **组名**：幺幺五没有小漂亮
- **组长**：刘涵
- **组员**：廖依凡、唐燕、张睿桐、孙星怡、兰云迪

## 功能概览
- 发帖与心愿：发布商品或心愿贴，浏览与搜索。
- 即时交流：基于会话与消息的点对点聊天、未读计数与隐藏。
- 交易流程：申请、审批/拒绝、取消、完成，状态一致性与版本控制。
- 评价与信用：交易完成后评价卖家，汇总评分并同步信用分。
- 统计与维护：阅读量自增、清理孤儿收藏、迁移历史会话数据。

## 技术栈
- 小程序端：TDesign Miniprogram、WeUI Miniprogram、微信原生能力。
- 云开发：云函数（wx-server-sdk）、云数据库、云存储，`DYNAMIC_CURRENT_ENV`。
- 代码组织：云函数按能力拆分，页面与组件按业务分包。

## 目录结构（关键路径）
- 根配置与文档：
	- [app.js](app.js)、[app.json](app.json)、[project.config.json](project.config.json)
	- 文档：[docs/接口说明-云函数.md]、[docs/数据Schema.md]
- 云函数：按能力拆分在 [cloudfunctions](cloudfunctions) 下（如 `login`、`createTransaction1`、`sendMessage` 等）。
- 小程序端：源码在 [miniprogram](miniprogram) 与页面在 [pages](pages)。
- 组件与依赖：构建后产物在 [miniprogram_npm](miniprogram_npm)。

## 快速开始
### 前置要求
- 安装微信开发者工具（含云开发能力）。
- 安装 Node.js（建议 16+）。
- 在微信云开发控制台创建一个云环境（获得 `envId`）。

### 安装依赖
在项目根与小程序目录安装依赖（如需）：

```bash
# 根目录（TDesign 依赖）
npm install

# 小程序目录（若使用本地 npm 管理）
cd miniprogram
npm install
```

云函数依赖可通过微信开发者工具在各云函数目录“一键安装”，或在对应目录执行：

```bash
cd cloudfunctions/sendMessage
npm install
```

### 导入与配置云环境
1. 使用微信开发者工具导入本项目根目录。
2. 打开“云开发”面板，创建/选择环境，并设置为当前项目默认环境。
3. 构建 npm：工具 → 构建 npm，生成/更新 [miniprogram_npm](miniprogram_npm)。
4. 数据库：在“数据库”中新建文档集合（参考 [docs/数据Schema.md]）。

提示：项目中的 [miniprogram/envList.js](miniprogram/envList.js) 默认为空数组，环境选择以开发者工具面板为准。

### 运行与预览
- 在微信开发者工具中点击“预览/真机调试”即可运行。
- 若页面使用了外部组件（TDesign/WeUI），确保已完成“构建 npm”。

## 云函数（摘要）
完整参数与返回示例请见 [docs/接口说明-云函数.md]。以下为核心能力速览：
- 登录/用户：`login`、`register`、`getUserInfo`、`updateUserInfo`、`syncUserCreditScore`。
- 商品/交易：`getPostDetail`、`updateViewCount`、`createTransaction1`、`updateTransactionStatus`。
- 聊天/会话：`sendMessage`、`setHiddenAt`、`clearUnreadSession`、`migrateChatSessions`（维护）。
- 评价/信用：`submitReview`、`checkReview`、`getReviews`、`getSellerRating`。
- 工具：`getPublicUrl`、`cleanOrphanFavorites`（维护）。

统一返回约定（示例）：
- 成功：`{ code: 200, message?: string, data?: any }` 或 `{ success: true, ... }`
- 失败：`{ code: 4xx/5xx, message: string }` 或 `{ success: false, message?: string, error?: string }`

## 数据模型（摘要）
详细字段、索引与约束见 [docs/数据Schema.md]。核心集合包括：
- `users`：用户基础信息与信用分。
- `POST`：商品/心愿帖；`status= selling|trading|sold|wishing`。
- `transactions`：交易主表与状态流转历史。
- `chat_sessions`/`chat_messages`：会话与消息，含未读计数与隐藏时间戳。
- `reviews`：交易评价与维度评分；与交易完成态关联。

## 小程序页面（示例）
- [pages/index](pages/index)：首页与列表/推荐。
- [pages/publish](pages/publish)：发布商品/心愿。
- [pages/detail](pages/detail)：帖子详情与交易入口。
- [pages/chat](pages/chat)、[pages/chatdetail](pages/chatdetail)：会话列表与聊天详情。
- [pages/me](pages/me)：我的信息与设置。
- [pages/login](pages/login)、[pages/register](pages/register)：登录与注册流程。
- [pages/search](pages/search)：搜索与筛选。
- [pages/wishpool](pages/wishpool)：心愿池展示。
- [pages/comment](pages/comment)：评价与评论展示。

## 开发建议与规范
- 所有写操作通过云函数完成，避免端上直接写数据库；涉及状态流转统一走事务。
- 时间以服务端 `db.serverDate()` 写入；端上展示统一为毫秒时间戳或 ISO 字符串。
- 安全规则：仅本人可写自身信息；交易/聊天操作需双方身份校验；详见接口文档的权限说明。

## 部署与上线
1. 在开发者工具“云开发”面板，逐一上传并部署云函数（确保依赖 `wx-server-sdk` 已安装）。
2. 在数据库中创建必要集合与索引（参见数据 Schema）。
3. 构建 npm 并检查小程序端页面可正常加载组件。
4. 配置敏感权限与合法域名（若使用 `wx.request` 调第三方服务）。
5. 提交审核并发布版本。

## 常见问题（FAQ）
- 构建 npm 失败：升级微信开发者工具或删除 `miniprogram_npm` 后重建；确保依赖已安装。
- 环境为空：在“云开发”面板选择环境，`envList.js` 可保持默认空。
- 权限错误：确认调用者 `OPENID` 身份与操作角色（买家/卖家）是否匹配。

## 参考
- 微信云开发总览：https://developers.weixin.qq.com/miniprogram/dev/wxcloud/basis/getting-started.html
- TDesign Miniprogram：https://tdesign.tencent.com/miniprogram
- WeUI Miniprogram：https://github.com/wechat-miniprogram/weui-miniprogram
