# 拍一下：识图与确认

先[建立会话](../session/backend.md)。公共查找时 `POST /api/ai/identify` 必传压缩裁片 `cropImageDataUrl` 和拍摄点 `location`（含 `lat`、`lng`、`zoneLabel`、`source`）。来源为 `GPS` 或 `MANUAL_ZONE`。用户可定位、在地图标记或粘贴纬度和经度。裁片不落盘，识图不自动收藏、关联、建档或公开。云端识图仅接收所选裁片和当前有效的公开参照图；不会读取私人收藏中的原片。

| 返回 | 前端行为 |
| --- | --- |
| `200 MATCHED` | 揭晓名字，点「认识 TA」后才收藏并打开档案 |
| `200 AMBIGUOUS` | 优先展示最接近的候选，待用户确认、重拍或主动新建档案 |
| `200 NO_MATCH` | `canCreatePublicEntity: true`，可展示主动建档入口，提交时用 `creationReason: 'NO_MATCH'` |
| `200 REJECTED_NON_PHYSICAL` | 展示 `rejectionReason`，不开放建档 |
| `200 TIMEOUT` | 结果不完整，候选可为空；可重试、手选已知对象或先私存，不开放建档 |
| `409 IDENTIFY_INCONCLUSIVE` | 检索不足以判定且无可列候选；保留裁片，提示补拍细节、重试或先私存 |
| `409 CONFLICT` | 本轮有公开参照失效；丢弃旧候选，要识图就重新发请求 |
| `502 IDENTIFY_PARSE_FAILED` | 上游输出不可用；保留裁片，可重试或先私存，不开放建档 |

非 `2xx` 读顶层 `ApiError.code`。缺会话为 `401 UNAUTHORIZED`，入参不合法为 `400 VALIDATION_ERROR`。只有 `NO_MATCH` 的 `canCreatePublicEntity` 为真。对 `MATCHED` 或 `AMBIGUOUS`，只有在本人主动选择另建档案并确认公开后，才走[人工建档](../archive/backend.md)并提交 `creationReason: 'REJECTED_CANDIDATES'`；不能将证据不足或错误当作「查无此档」。

```ts
import type { ApiError, GeoPoint, IdentifyRequest, IdentifyResult } from '@/contracts/types';

export async function identify(cropImageDataUrl: string, location: GeoPoint) {
  const body: IdentifyRequest = { cropImageDataUrl, location };
  const response = await fetch('/api/ai/identify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw (await response.json()) as ApiError;
  return (await response.json()) as IdentifyResult;
}
```

根据 `result.status` 使用上表；网络异常可保留裁片，由用户重试。识图无需幂等键；后续私存用[收藏接口](../island/backend.md)。另见[同色猫、超时与先私存](../../tests/fixtures/examples/similar-cats.ts)。

## 地点与视觉证据

先按 5 公里过滤，仅检索仍有有效公开图的档案。返回的距离为拍摄点到公开档案点的估算距离（米）。未配置云端时，浏览器对比附近最多 32 张封面缩略图，没有相似项时再补比最多 6 份档案各两张旧照。相似结果由本人确认。

检索按与建档相同的六个槽位提取证据：`category`、`colors`、`patterns`、`marks`、`context`、`mobility`。候选不超过 5 个时直接用独立公开缩略图比对；6–16 个用一张 4×4 编号拼图粗排；第 16 名仍有同档视觉证据时最多扩到 32 个、两张拼图。粗排只提名，服务端按本轮快照把编号映射回公开参考图，给未选中的最高分独特标记候选留一席；最终仍用最多 5 张独立缩略图精排。只有同校、同色或有未解决的同分截断时，不据此认定同一个对象或放行 `NO_MATCH`。

## 实物检查与主体轮廓

私藏不参加公共检索。配置 `OPENAI_API_KEY` 且 `SNAPISLE_SUBJECT_CHECK` 未设为 `off` 时，保存前发送一张去元数据的缩略图。有轮廓时只发主体缩略图，并说明已去背。手办、玩偶、卡通摆件按实物判断，随身物品可私藏；固定在公共地点的雕塑等可参与公共建档。仅凭白底、透明背景或卡通造型不能判定为虚拟内容。

用户可手动描边。点「AI 描边」才会调用 `POST /api/ai/outline`，发送选框中的压缩图。选区默认覆盖完整画面，横竖图均可缩小选区。轮廓用于缩略图，原片保持不变。

AI 描边使用 `gpt-6.3-astra`，超时 90 秒。合法的密集轮廓在本地按相邻三角形面积精简至多 64 点，供用户微调或加点。保存时校验 3–96 个点、坐标范围和非零面积。无效响应直接返回错误，保留裁片，由用户选择重试、重选区域或手动描边。私藏「AI 想爱称」按需调用 `POST /api/ai/private-names`，只传一张缩略图，有轮廓时仅传选中的主体。

## 服务端配置

所有带图片的请求固定使用 `gpt-6.3-astra`，包括实物检查、看图起名、描边、公开照片比对、公开图特征提取和 [3D 建模](../models/backend.md)。设置 `OPENAI_API_KEY` 和支持该模型的 `OPENAI_BASE_URL`，地址包含版本段，程序追加 `/chat/completions`。密钥只放服务端。仅设置 `DEEPSEEK_API_KEY` 时可用[纯文字建议](../suggestions/backend.md)，图片不会发往文字服务。

- 5 公里内有效公开参照不超过 5 张时，一次请求完成特征提取与比对；更多参照先提取特征，再按候选数量选择是否用拼图粗排，最后精排。
- 服务端请求流式输出，拼接 SSE，也接受完整 JSON；流不完整或内容无效时回 `502 IDENTIFY_PARSE_FAILED`。由用户决定是否重试。
- 同一次比对共享 `SNAPISLE_IDENTIFY_TIMEOUT_MS` 毫秒预算（默认 `20000`）；超时按 `200 TIMEOUT` 处理。未配置图像模型时，直接请求云端比对会返回 `500 INTERNAL_ERROR`，页面可用本机比对和私藏。

[实体玩偶私藏、早期版本档案回认与拼图换位实测](smoke.md)
