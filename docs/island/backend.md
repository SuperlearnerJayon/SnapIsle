# 先带回家，再找回原片

先[建立会话](../session/backend.md)。没有定位、识图超时或暂时认不准，都可以跳过公共关联。

1. `GET /api/me/collections` → `ListMyCollectionsResponse`。空岛 `items: []`；`guestVisitor` 可为空。示例访客不计入收藏，没有附近依据时 `isNearby: false`。
2. `POST /api/me/collections` → `SaveToIslandResponse`。按 `SaveToIslandRequest` 传 `originalImageDataUrl`、`entityId`、`idempotencyKey`。确认是同一个它才带公共 ID，否则传 `null`。私名、备注、拍摄时间和位置可省略；没有位置用 `null`。默认私存，`memory.activeContributionId` 为空。
3. 再拍同一公共实体时，换新键，返回 `reusedPersonalEntity: true`，保留主收藏和最初的 `primaryMemoryId`，新增一次 `memoryId`。省略私名则保留旧值。不同的未关联照片不能因为 `entityId` 都为空就自动合并。
4. 岛上点选用 `personalEntityId` 在列表定位，取 `primaryMemoryId` 请求 `GET /api/me/memories/[memoryId]` → `GetMemoryResponse`。直接使用响应中的 `media.thumbUrl` 和 `media.originalUrl`，由 `/api/media/[mediaId]` 依据会话返回图片。

仅当 `entityId` 有值时进入[公共档案](../archive/backend.md)。公开与撤回只影响公开副本。示例：[先私存未关联的照片](../../src/contracts/examples/similar-cats.ts)。

## 私存后补认或改私名

`PATCH /api/me/collections/[personalEntityId]` 接收 `{ entityId?: string, privateName?: string }`，至少提交一项，字符串去掉首尾空白后不能为空；成功返回 `200 { personalEntity }`。`entityId` 是用户已确认的公共档案 ID，省略则不改关联；不接受 `null` 解除关联。`privateName` 只对本人可见，省略保留旧值，不改公共大名。补认只可把尚未关联的收藏绑定到公共档案，同一目标可重试。主收藏 ID、原片、记忆 ID 和槽位保留，也不会自动公开照片。

```ts
import type { ApiError, PersonalEntity } from '@/contracts/types';

export async function updateCollection(
  personalEntityId: string,
  updates: { entityId?: string; privateName?: string },
) {
  const response = await fetch(`/api/me/collections/${encodeURIComponent(personalEntityId)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(updates),
  });
  if (!response.ok) throw (await response.json()) as ApiError;
  return (await response.json()) as { personalEntity: PersonalEntity };
}
// 例如 await updateCollection(personalEntityId, { entityId: 'E17', privateName: '小纸箱' });
```

用响应中的 `personalEntity` 替换同 ID 的岛上项。该操作用现有会话与收藏数据库，无额外服务配置，也不需要幂等键。缺会话为 `401 UNAUTHORIZED`；参数无效为 `400 VALIDATION_ERROR`；收藏非本人、收藏不存在或目标不存在为 `404 NOT_FOUND`。要求换绑，或本人已有同一目标的另一份主收藏时，返回 `409 CONFLICT`；原收藏和同请求里的私名都不改，不自动合并。网络中断时可用同一正文重试；若收到冲突，刷新收藏并由用户重新选择，不自动改绑。