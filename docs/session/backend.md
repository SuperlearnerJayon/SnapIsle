# 登录与会话

未登录时，网站只显示登录和注册。登录后回到原来打开的地址。测试两人时用两个独立浏览器上下文，各注册一个账号。同一浏览器的普通标签共享登录状态。

## 账号操作

`POST /api/session/account` 只接收 JSON。注册、登录成功返回 `200 SessionResponse` 并设置 HttpOnly Cookie，业务请求和图片由浏览器自动携带 Cookie，不传 `userId`。

- `{ action: 'register', username, password }`：创建并登录。账号为 2–32 个字母、汉字、数字、下划线或短横线，英文字母不分大小写，重名返回 `409 CONFLICT`。密码为 6–128 位，不能全为空白。服务端用随机盐和 scrypt 保存密码摘要。仍持有旧版游客标识的浏览器在注册时沿用原记录及余额。
- `{ action: 'login', username, password }`：账号或密码无效返回 `401 UNAUTHORIZED`，客户端不自动重试。各设备可以同时登录。
- `{ action: 'logout' }`：注销当前设备会话，清除 Cookie，返回 `204`。不会自动创建用户。演示版没有找回密码功能。

`POST /api/session` 不带正文，只读取已登录用户。`user.username` 仅本人可见，公开署名继续使用 `nickname`。会话无效时，此接口和所有业务接口（含地图、媒体、识图）均返回 `401 UNAUTHORIZED`。

## 通用约定

- 写入请求有正文时使用 JSON。成功直接返回对应的[类型](../../src/contracts/types.ts)，失败读取顶层 `ApiError`，如 `{"code":"NOT_FOUND","message":"找不到这张照片"}`。用 `code` 判断分支。
- 参数错误返回 `400 VALIDATION_ERROR`。已登录但无权读取的私人记忆、媒体与已撤回的公开媒体均为 `404 NOT_FOUND`。
- 时间使用带时区的 ISO 8601 字符串。要求 `idempotencyKey` 的写入，用户每次新操作生成一个新键；同一用户同一操作重试复用原键，返回同一记录。
