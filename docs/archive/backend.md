# 公共档案与可撤回照片

## 新建档案

[识图或人工确认](../recognition/backend.md)后，由用户明确同意公开照片再发 `POST /api/entities`。按 `CreatePublicEntityRequest` 传 `creationReason`、`originalImageDataUrl`、`initialPublicName`、`summary`、`location`、`idempotencyKey`。服务端校验实际对象和位置，`GPS` 或 `MANUAL_ZONE` 可用。给纯软件名加坐标仍返回 `422 NON_PHYSICAL_ENTITY`。不把私人原图自动转发给云端模型。

成功返回 `CreatePublicEntityResponse`：公共实体、发起人主收藏、私人记忆和首条公开贡献。私人原片与公开副本使用不同 `mediaId`。只想自己保留时请用[私人收藏](../island/backend.md)。

建档时先用名称、简介和位置做本地规则检查并将手填词入索引。缺位置、位置来源为 `NONE` 或建档理由无效时返回 `400 VALIDATION_ERROR`。事务提交后才用当前有效的公开缩略图在后台抽取[视觉特征](../recognition/backend.md)，不会阻塞建档；失败仍可按手填词检索。自动特征绑定公开贡献来源，撤回即失效，迟到的结果也不会写回。原请求重试仍返回同一条记录，撤回后再重试不会重新公开。

## 看后来、公开和撤回

- `GET /api/entities/[entityId]` → `EntityDetailResponse`。`viewerPersonal` 只含当前用户的主收藏和记忆，未收藏为 `null`。公共区只展示有效贡献，按 `takenAt` 比对今昔。动物只显示粗略位置。公共历史名可以恰好与某人的私名相同。
- `POST /api/entities/[entityId]/contributions`，正文 `{ memoryId, caption? }` → `PublishContributionResponse`。选择本人已关联该实体的记忆，生成独立公开副本。公开配文不自动带入私人备注。
- `DELETE /api/contributions/[contributionId]` → `RevokeContributionResponse`。仅作者撤回。刷新详情后贡献消失，旧公开缩略图和原图均返回 `404`。作者记忆的 `activeContributionId` 恢复为 `null`，双方原片仍可由本人读取。
- 撤回封面时重选有效公开图。最后一张撤回后 `publicPhotoCount: 0`、`entity.coverMedia: null`，详情和名称历史保留，跳过公开照片对照。无图档案不进入依赖照片的识图候选、访客和公共地图，不借用私人原片。

示例：[甲私存、乙公开和撤回](../../tests/fixtures/examples/shared-entity.ts)。

## 文字评论

建立会话后向 `POST /api/entities/[entityId]/comments` 提交 `{"body":"今天又在纸箱里睡着了。"}`，读取 `CreateCommentResponse.comment`。作者身份由服务端填写，正文去掉两端空白后不能为空。缺会话返回 401，空白正文返回 400，实体不存在返回 404。

刷新 `GET /api/entities/[entityId]`，按 `comments` 读取公开评论。只想给发起人看照片或留言时，用[心愿回信](../actions/backend.md)。
