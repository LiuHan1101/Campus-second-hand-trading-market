# 数据库 Schema

## 数据流转图（概览）
参见 [docs/images/uml-dataflow.puml](docs/images/uml-dataflow.puml)。该图覆盖登录、发布/详情、交易创建与状态流转、消息与会话维护、评价与信用分同步等核心流程，展示“小程序前端 → 云函数 → 云数据库集合”的主要数据读写与约束关系。

查看/导出：可用 VS Code 的 PlantUML 插件直接渲染 .puml；或使用命令行 PlantUML 将其导出 PNG/SVG 供评审与上线文档使用。

PNG 版本：见 [docs/images/uml-dataflow.png](docs/images/uml-dataflow.png)。


## users
- `_id`: string
- `_openid`: string
- `openid`: string
- `nickname`: string
- `name`: string
- `studentId`: string
- `phone` | `phoneNumber`: string
- `avatar` | `avatarUrl`: string
- `college`: string
- `isRegistered`: boolean
- `isVerified`: boolean
- `creditScore`: number
- `createTime` | `createdAt`: Date
- `updateTime` | `updatedAt`: Date

索引建议：
- 索引（唯一）：`openid`、`_openid`
- 索引：`isRegistered`、`creditScore`

安全建议：
- 仅本人可写；管理端可读写部分字段；公开只读必要展示字段。

字段约束建议：
- 必填：`_openid`/`openid`、`nickname`（注册流程后期可强制）
- 枚举：`college` 来自学院枚举表（如有）
- 默认：`creditScore` 默认 600；`isRegistered=false`、`isVerified=false`

---

## POST（商品/心愿）
- `_id`: string
- `_openid` | `publisherOpenid`: string
- `title`: string
- `price`: number
- `images`: string[]
- `category` | `categories`: string | string[]
- `condition`: string
- `status`: 'selling' | 'trading' | 'sold' | 'wishing'
- `tradingWith`: string (buyer openid)
- `viewCount`: number
- `hasReview`: boolean
- `reviewId`: string
- `reviewStats`: { total: number, average: number, qualityAvg: number, serviceAvg: number, descriptionAvg: number }
- `switch`: 'object' | 'wish'
- `sellerNickName` | `sellerAvatarUrl` | `contactInfo`: string
- `createTime`: Date
- `updateTime`: Date

索引建议：
- 组合索引：`status + updateTime`
- 索引：`_openid`、`switch`

字段与约束：
- `status` 为枚举；`price >= 0`
- `switch` 仅 `object|wish`
- `viewCount` 默认 0，由云函数安全自增

---

## transactions
- `_id`: string
- `_openid`: string (buyer openid)
- `goodsId`: string (POST._id)
- `goodsInfo`: { title, price, images[], sellerOpenid, category, condition }
- `buyerInfo`: { openid, nickName, avatarUrl, contact }
- `sellerInfo`: { openid, nickName, avatarUrl, contact }
- `status`: 'pending' | 'approved' | 'rejected' | 'cancelled' | 'completed'
- `statusHistory`: [{ status, time: Date, note: string, operatorOpenid }]
- `transactionNo`: string
- `transactionTime`: string | Date
- `transactionLocation`: string
- `remark`: string
- `paymentMethod`: string
- `deliveryMethod`: string
- `createTime`: Date
- `updateTime`: Date

索引建议：
- 组合索引：`goodsId + updateTime`
- 组合索引：`status + updateTime`
- 索引：`_openid`（买家）、`sellerInfo.openid`

字段与约束：
- `status` 枚举：`pending|approved|rejected|cancelled|completed`
- `transactionTime` 建议 ISO 字符串；`remark` 最长 200 字
- `statusHistory` 仅云函数维护，端上不可写

---

## chat_sessions
- `_id`: string
- `chatId`: string (user1Id_user2Id)
- `user1Id`: string
- `user2Id`: string
- `postId`: string
- `lastMessage`: string
- `lastMessageTime`: Date
- `createdAt`: Date
- `unread`: { [openid: string]: number }
- `hiddenAt`: { [openid: string]: number } // 毫秒时间戳

索引建议：
- 唯一索引：`chatId`
- 索引：`user1Id`、`user2Id`、`lastMessageTime`

字段与约束：
- `chatId` 规则：两端 openid 排序后用 `_` 连接
- `unread` 键为 openid，值为非负整数；`hiddenAt` 为毫秒时间戳

---

## chat_messages
- `_id`: string
- `chatId`: string
- `fromUserId`: string
- `toUserId`: string
- `type`: 'text' | 'image'
- `content`: string
- `imageUrl`: string
- `fileInfo`: any
- `isRead`: boolean
- `createTime`: Date
- `postId`: string
- `transactionId`: string

索引建议：
- 组合索引：`chatId + createTime`
- 索引：`toUserId + isRead`

字段与约束：
- `type` 为 `text|image`；当 `type=image` 时建议填充 `imageUrl`
- `isRead` 仅由服务端/消息同步逻辑维护

---

## reviews
- `_id`: string
- `postId`: string
- `sellerOpenid`: string
- `buyerOpenid`: string
- `ratings`: { quality: number, service: number, description: number }
- `averageRating`: number
- `content`: string
- `images`: string[]
- `buyerInfo`: { nickname, avatar, studentId, isAnonymous }
- `sellerInfo`: { nickname, avatar, college }
- `postSnapshot`: { title, price, image, categories[] }
- `hasReply`: boolean
- `replyContent`: string
- `deleted`: boolean
- `createTime`: Date
- `updateTime`: Date

索引建议：
- 组合索引：`sellerOpenid + createTime`
- 组合索引：`postId + createTime`

字段与约束：
- `ratings.*` 范围 1~5（含）；`averageRating` 保留 1 位小数或 2 位小数
- 与 `transactions` 以 `transactionId` 关联；仅完成态允许新增评价

---

## favorites（推断）
- `_id`: string
- `_openid`: string
- `postId`: string
- `createTime`: Date

索引建议：
- 唯一索引：`_openid + postId`

字段与约束：
- 防重：唯一索引保证同一用户不重复收藏同一商品

---
## 安全规则示例
与设计文档中的规则一致。

## 数据保留与治理建议
- 软删除：为 `reviews`/`POST` 等增加 `deleted` 字段，避免误删；配合清理任务周期性物理删除。
- 归档与备份：对 `chat_messages`、`transactions` 定期归档到冷表或对象存储。
- 数据一致性：涉及状态流转（交易/帖子），统一通过云函数写入并使用事务，避免端上直接写。
