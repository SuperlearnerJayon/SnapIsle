# 实拍地图与双人重叠

先[建立会话](../session/backend.md)。`GET /api/map` 按下列 `MapQuery` 拼查询串，返回 `MapResponse { mode, markers }`。用 `markerId` 标识气泡，展示 `title` 和 `photoMedia.thumbUrl`，点开看 `photoMedia.originalUrl`。

```ts
type MapQuery =
  | { mode: 'PERSONAL' | 'PUBLIC'; bbox?: string }
  | { mode: 'OVERLAP'; entityId: string[]; bbox?: string };
```

- `GET /api/map?mode=PERSONAL`：每份个人条目取本人 `takenAt` 最新且有位置的相遇，照片和坐标来自同一条，不要求已收藏或上岛。纯私人相遇也能上图，`entityId` 可为 `null`；没有位置或只有 `NONE` 的相遇仍可在档案馆回看。查找时临时使用的片区／点位不等于已保存的相遇地点。
- `GET /api/map?mode=PUBLIC&bbox=114.35,30.52,114.39,30.55`：展示公共大名、粗略位置和有效公开封面。三种模式都可省略 `bbox`，传时按「西,南,东,北」（经度、纬度、经度、纬度）筛选输出坐标，包含边界。坐标越界、顺序错误或非重叠模式带 `entityId` 均返回 `400`。
- `PUBLIC` 和 `OVERLAP` 都只用公共信息，`personalEntityId: null`。撤回封面后刷新换图，撤回最后一张则移除点位，[档案](../archive/backend.md)和名字保留。仅 `OVERLAP` 返回 `isOverlapShared: true`，其余为 `false`。

## 两人查交集

1. 甲乙各从 `GET /api/me/collections` 勾选已收藏的公共实体，用非空 `entityId`。甲发 `POST /api/map/shares`，正文 `{"entityIds":["E17"]}` → `MapShareResponse { shareCode, expiresAt }`。空列表或含未收藏实体返回 `400`。只读码有效 30 分钟，每人一份，重发替换旧码。
2. 乙用自己的会话查询，每选一个实体就追加一次 `entityId`。甲的码单独放请求头：

   ```http
   GET /api/map?mode=OVERLAP&entityId=E17&entityId=E19 HTTP/1.1
   X-Map-Share: <甲返回的 shareCode>
   ```

3. 只显示甲授权且仍收藏、乙勾选且确实收藏、当前还有公开图的实体。上例最多返回 `E17`。无交集返回 `200 {"mode":"OVERLAP","markers":[]}`。缺码、未选或用自己的码返回 `400`，失效码返回 `404`。
4. 甲发 `DELETE /api/map/shares/current` 撤销，成功 `204`，无需解析正文。乙再用旧码查询返回 `404`。
