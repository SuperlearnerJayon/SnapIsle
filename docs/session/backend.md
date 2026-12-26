# 会话与通用约定

首次进岛先发 `POST /api/session`，无请求体。收到 `200 SessionResponse` 后再请求个人数据。浏览器同源请求和图片自动携带 Cookie，不传 `userId`。无有效 Cookie 时创建匿名用户，已有则复用，刷新、重启服务后仍是同一人。测试两人时用两个独立浏览器上下文。

- 写入请求有正文时使用 JSON。成功直接返回对应的[类型](../../src/contracts/types.ts)，失败读取顶层 `ApiError`，如 `{"code":"NOT_FOUND","message":"找不到这张照片"}`。用 `code` 判断分支。
- 受保护操作缺会话返回 `401 UNAUTHORIZED`，参数错误返回 `400 VALIDATION_ERROR`。有会话但无权读取的私人记忆、媒体与已撤回的公开媒体均为 `404 NOT_FOUND`。
- 时间使用带时区的 ISO 8601 字符串。要求 `idempotencyKey` 的写入，用户每次新操作生成一个新键；同一用户同一操作重试复用原键，返回同一记录。
