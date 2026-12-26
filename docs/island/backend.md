# 先带回家，再找回原片

先[建立会话](../session/backend.md)。没有定位、识图超时或暂时认不准，都可以跳过公共关联。

1. `GET /api/me/collections` → `ListMyCollectionsResponse`。空岛 `items: []`；`guestVisitor` 可为空。示例访客不计入收藏，没有附近依据时 `isNearby: false`。
2. `POST /api/me/collections` → `SaveToIslandResponse`。按 `SaveToIslandRequest` 传 `originalImageDataUrl`、`entityId`、`idempotencyKey`。确认是同一个它才带公共 ID，否则传 `null`。私名、备注、拍摄时间和位置可省略；没有位置用 `null`。默认私存，`memory.activeContributionId` 为空。
3. 再拍同一公共实体时，换新键，返回 `reusedPersonalEntity: true`，保留主收藏和最初的 `primaryMemoryId`，新增一次 `memoryId`。省略私名则保留旧值。不同的未关联照片不能因为 `entityId` 都为空就自动合并。
4. 岛上点选用 `personalEntityId` 在列表定位，取 `primaryMemoryId` 请求 `GET /api/me/memories/[memoryId]` → `GetMemoryResponse`。直接使用响应中的 `media.thumbUrl` 和 `media.originalUrl`，由 `/api/media/[mediaId]` 依据会话返回图片。

仅当 `entityId` 有值时进入[公共档案](../archive/backend.md)。公开与撤回只影响公开副本。示例：[先私存未关联的照片](../../src/contracts/examples/similar-cats.ts)。
