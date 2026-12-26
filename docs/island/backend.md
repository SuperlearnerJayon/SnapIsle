# 先带回家，再找回原片

先[建立会话](../session/backend.md)。没有定位、识图超时或暂时认不准，都可以跳过公共关联。

1. `GET /api/me/collections` → `ListMyCollectionsResponse`。仅列已收藏条目，包含收起的条目；渲染岛时只取 `onIsland` 为真的条目。没有收藏时 `items: []`；`guestVisitor` 可为空。示例访客不计入收藏，没有附近依据时 `isNearby: false`。
2. `POST /api/me/collections` → `SaveToIslandResponse`。按 `SaveToIslandRequest` 必传 `intent`、`originalImageDataUrl`、`entityId`、`idempotencyKey`。`RECORD` 仅记录此次相遇，`BRING_HOME` 同时收藏并上岛。确认是同一个它才带公共 ID，否则传 `null`。私名、备注、拍摄时间和位置可省略；没有位置用 `null`。默认私存，`memory.activeContributionId` 为空。
3. 再拍同一公共实体时，换新键，返回 `reusedPersonalEntity: true`，保留主收藏和最初的 `primaryMemoryId`，新增一次 `memoryId`。再遇不覆盖私名；仅记录也不改变收藏和摆放。不同的未关联照片不能因为 `entityId` 都为空就自动合并。
4. `GET /api/me/memories` 返回 `{ items: GetMemoryResponse[] }`，按入库从新到旧列出本人的全部相遇，包含未收藏和已取消收藏的相遇，列表不会清除提示。
5. 岛上点选用 `personalEntityId` 在列表定位，取 `primaryMemoryId` 请求 `GET /api/me/memories/[memoryId]` → `GetMemoryResponse`。直接使用响应中的 `media.thumbUrl` 和 `media.originalUrl`，由 `/api/media/[mediaId]` 依据会话返回图片。

仅当 `entityId` 有值时进入[公共档案](../archive/backend.md)。公开与撤回只影响公开副本。示例：[先私存未关联的照片](../../src/contracts/examples/similar-cats.ts)。

## 私存后补认或改私名

以下调用需要会话。两者成功均返回 `200 { personalEntity }`，用返回值更新岛上相同 ID 的收藏。

- `POST /api/me/collections/[personalEntityId]/link`：用户确认后发送 `{ entityId, idempotencyKey }`。每次操作用新键，网络重试沿用原键。同目标重试成功。保留收藏 ID、所有记忆和原片、私名及落位；不自动公开，不复制照片。公开仍需单独授权。
- `PATCH /api/me/collections/[personalEntityId]`：按需提交 `privateName`、`collected`、`onIsland`，至少一项。私名去除首尾空白后不能为空。上岛即收藏，收起保留坐标，取消收藏同时收起。取消后保留相遇及授权过的公共照片，交集不再包含它。

```ts
import type { ApiError, LinkCollectionRequest, LinkCollectionResponse } from '@/contracts/types';

export async function linkCollection(personalEntityId: string, request: LinkCollectionRequest) {
  const response = await fetch(`/api/me/collections/${encodeURIComponent(personalEntityId)}/link`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(request),
  });
  if (!response.ok) throw (await response.json()) as ApiError;
  return (await response.json()) as LinkCollectionResponse;
}
```

缺会话为 `401 UNAUTHORIZED`，参数无效为 `400 VALIDATION_ERROR`，收藏非本人、收藏不存在或目标不存在为 `404 NOT_FOUND`。本人已有另一份目标收藏时返回 `409 CONFLICT`，`details.existingPersonalEntityId` 是本人目标收藏的 ID，可引导查看；不合并、不删除。换绑也返回 `409 CONFLICT`，无目标 ID 时保留原关联并刷新收藏列表。
