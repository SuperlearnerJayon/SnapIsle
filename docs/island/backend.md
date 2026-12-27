# 收藏、原片与摆放

先[建立会话](../session/backend.md)。所有接口按当前用户裁剪结果。收藏、拍摄记录、公开副本和岛上的摆放分别管理。

1. `GET /api/me/collections` 返回 `items` 和 `otherPhotos`。前者只列本人已收藏的条目，后者为每份公共收藏提供至多一张他人仍在公开的照片。空库两者都是空数组。
2. `POST /api/me/collections` 按 `SaveToIslandRequest` 传 `intent`、`originalImageDataUrl`、`entityId`、`idempotencyKey`。`RECORD` 只记录，`BRING_HOME` 另加入收藏；新条目的 `onIsland` 始终为 `false`。私名、备注、拍摄时间、主体轮廓可选。
3. 私藏传 `entityId: null`，`location` 省略或为 `null`。默认单独保存，不按外观合并。「再拍一张」传已有私藏的 `privateTarget`（`personalEntityId`），追加原片，保留爱称与封面。私藏不能补关联、公开、留言或设心愿。配置实物检查时仅用去元数据的缩略图判断主体，详见[识图边界](../recognition/backend.md)。
4. 确认是同一公共对象时传真实 `entityId` 和 `location`，拍摄点需在档案点 5 公里内。相同操作重试沿用幂等键；下次拍摄使用新键，追加原片，保留已有爱称和摆放。原片默认私密，[公开副本](../archive/backend.md)需另行确认。
5. 没有拍照也能收藏带公开照片的档案：`PUT /api/entities/:entityId/keep`。此时 `primaryMemoryId` 可以为空。以后第一次拍到再补主图，不创建虚构的拍摄记录。
6. `GET /api/me/memories` 返回本人全部相遇，包括没收藏的照片。`GET /api/me/memories/:memoryId` 查看单次相遇。原片和缩略图沿用服务端返回的受控 URL；他人请求私人资源返回 `404`。
7. `PATCH /api/me/collections/:personalEntityId` 至少传 `privateName`、`collected`、`onIsland` 中的一项。只有[造型](../models/backend.md)为 `READY` 才能设 `onIsland: true`，否则返回 `409`。收起保留之前的位置，取消收藏同时收起，原片和已授权的公开副本仍保留。纯私人造型只有本人可用。
8. 私藏详情含 `privatePhotos` 时间线。`PATCH /api/me/memories/:memoryId` 可改手记 `note`、拍摄时间 `takenAt` 和主体 `outline`。轮廓传 `null` 恢复原缩略图；原片不变。排队或建模中的封面暂停修改轮廓；已完成的模型保留。
