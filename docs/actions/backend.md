# 心愿、回图与 Coins

先[建立会话](../session/backend.md)。心愿接口只开放 `WISH`。地图闪聚使用独立的 `GET /api/flash-meets` 和 `POST /api/flash-meets`，请求结构见[闪聚契约](../../src/contracts/flash.ts)。众筹暂未开放。

## 查行动与我的参与

`GET /api/entities/[entityId]/actions` 查实体的行动；`GET /api/me/actions` 查本人发起或回过信的行动，含已完成、已取消。两者均返回 `ListActionsResponse { items: ActionView[] }`。

每项是 `ActionView { action, replies }`。发起人看全部回信，回信人只看自己的，其他人收到 `replies: []`。用 `action.status` 判断进度。余额单独发 `POST /api/session`（无正文）刷新，读 `user.coinsAvailable` 和 `user.coinsFrozen`，下文按「可用/冻结」记。

## 双会话验收一张回图

用普通窗口和无痕窗口分别建甲、乙两个新会话，初始各 `100000/0`。`E17` 的免费示例心愿可收信；验收请由甲另发一单。以下写入都返回更新后的 `ActionView`，每次新操作换新键，重试原请求沿用原键。

1. **甲发布** `POST /api/actions`：

   ```json
   {"entityId":"E17","kind":"WISH","title":"纸箱还干吗？","description":"下雨了，能拍张南门的纸箱吗？","coinAmount":20,"idempotencyKey":"wish-1"}
   ```

   标题和描述去空白后均须非空。保存 `action.actionId`。状态 `OPEN`，甲 `99980/20`。`coinAmount` 为 0（免费）或正整数，余额不足返回 `409 INSUFFICIENT_COINS`，整单拒绝。心愿 `expiresAt: null`，`currentProgress` 和 `targetThreshold` 均为 0。
2. **乙回图** `POST /api/actions/[actionId]/replies`，正文 `{"text":"还干着呢","imageDataUrl":"data:image/jpeg;base64,…","idempotencyKey":"reply-1"}`，省略号换成 JPEG 的 Base64 数据。文字、图片至少一项；纯图返回 `text: ""`，纯文字返回 `media: null`。自回返回 `403`，首封回信后进入 `IN_PROGRESS`，可继续收信。提交前提示「仅选中者获赏，验收前可能取消」。
3. **甲刷新我的参与**，按 `actionId` 找到该单，查看 `replies` 中乙的 `media.thumbUrl` 和 `media.originalUrl`。回图是去掉定位元数据的独立副本，仅该回信双方可读，第三人直取两种地址均为 `404`。验收后也不公开，不进地图或今昔对照。
4. **甲验收** `POST /api/actions/[actionId]/accept`，正文 `{"replyId":"乙的实际回信 ID","idempotencyKey":"accept-1"}`。仅发起人可选本单一条回信。返回 `COMPLETED`，选中项 `accepted: true`。双方刷新会话，甲 `99980/0`、乙 `100020/0`，手续费为 0。

## 取消与重试

- 已验收的同一条回信换键重验仍返回已完成结果，不重复入账。改选其他回信或结算后取消均返回 `409 ALREADY_SETTLED`。
- **另开一单**：甲再发 20 币心愿，余额 `99980/0 → 99960/20`。仅甲可在 `OPEN` 或 `IN_PROGRESS` 时发 `POST /api/actions/[actionId]/cancel`，正文 `{"idempotencyKey":"cancel-2"}`。返回 `CANCELLED`，甲恢复 `99980/0`，乙余额不变。同键重试不重复退款。换键再取消或验收已取消的心愿返回 `409 INVALID_STATE_TRANSITION`。
