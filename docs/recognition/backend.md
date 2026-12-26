# 拍一下：识图与确认

先[建立会话](../session/backend.md)。`POST /api/ai/identify` 接收 `IdentifyRequest`：`cropImageDataUrl` 是用户选定的压缩裁片，须由用户同意查找并提供有效位置或片区。用片区时 `location` 可省略或传 `null`，`areaHint?: string` 可传已知的校名或片区名（去掉首尾空白后 1–120 字符）。只知道校名时，传 `areaHint` 即可，不必补一个坐标。裁片不落盘，识图不自动收藏、关联、建档或公开。云端识图仅接收所选裁片和当前有效的公开参照图；不会读取私人收藏中的原片。

| 返回 | 前端行为 |
| --- | --- |
| `200 MATCHED` | 首项是建议对象；展示 `coverMedia`、`reason`，本人确认后才送出关联写入 |
| `200 AMBIGUOUS` | 展示候选和可见差异；不默认选第一项；可再拍细节或先私存 |
| `200 NO_MATCH` | `canCreatePublicEntity: true`，可展示主动建档入口，提交时用 `creationReason: 'NO_MATCH'` |
| `200 REJECTED_NON_PHYSICAL` | 展示 `rejectionReason`，不开放建档 |
| `200 TIMEOUT` | 结果不完整，候选可为空；可重试、手选已知对象或先私存，不开放建档 |
| `409 IDENTIFY_INCONCLUSIVE` | 检索不足以判定且无可列候选；保留裁片，提示补拍细节、重试或先私存 |
| `409 CONFLICT` | 本轮有公开参照失效；丢弃旧候选，要识图就重新发请求 |
| `502 IDENTIFY_PARSE_FAILED` | 上游输出不可用；保留裁片，可重试或先私存，不开放建档 |

非 `2xx` 读顶层 `ApiError.code`。缺会话为 `401 UNAUTHORIZED`，入参不合法为 `400 VALIDATION_ERROR`。只有 `NO_MATCH` 的 `canCreatePublicEntity` 为真。对 `MATCHED` 或 `AMBIGUOUS`，只有在本人明确点「都不是」并主动确认后，才走[人工建档](../archive/backend.md)并提交 `creationReason: 'REJECTED_CANDIDATES'`；不能将证据不足或错误当作「查无此档」。

```ts
import type { ApiError, IdentifyRequest, IdentifyResult } from '@/contracts/types';

export async function identify(cropImageDataUrl: string, areaHint: string) {
  const body: IdentifyRequest = { cropImageDataUrl, areaHint };
  const response = await fetch('/api/ai/identify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw (await response.json()) as ApiError;
  return (await response.json()) as IdentifyResult;
}
```

根据 `result.status` 使用上表；网络异常可保留裁片，由用户重试。识图无需幂等键；后续私存用[收藏接口](../island/backend.md)。另见[同色猫、超时与先私存](../../src/contracts/examples/similar-cats.ts)。

## 地点与视觉证据

候选来自仍有有效公开图的档案。搜索不按 3 公里硬截断。局部标记和外观优先，校区与地标是弱提示；仅固定对象视觉证据相当时才用 GPS 距离破平局。`candidate.distanceMeters` 是 GPS 到公开档案点的估算距离，单位是米；无 GPS（包括 `NONE`、手选校区或只填 `areaHint`）时为 `null`。不要把估算距离当作对象当前所在位置，也不采集移动轨迹。公共建档仍须现实落点。

检索按与建档相同的六个槽位提取证据：`category`、`colors`、`patterns`、`marks`、`context`、`mobility`。候选不超过 5 个时直接用独立公开缩略图比对；6–16 个用一张 4×4 编号拼图粗排；第 16 名仍有同档视觉证据时最多扩到 32 个、两张拼图。粗排只提名，服务端按本轮快照把编号映射回公开参考图，给未选中的最高分独特标记候选留一席；最终仍用最多 5 张独立缩略图精排。只有同校、同色或有未解决的同分截断时，不据此认定同一个对象或放行 `NO_MATCH`。

## 服务端配置

`SNAPISLE_IDENTIFY_PROVIDER` 取 `deepseek`（默认）或 `openai`。按选项配置 `DEEPSEEK_API_KEY` 或 `OPENAI_API_KEY`；兼容服务可用同前缀的 `*_BASE_URL` 和 `*_VISION_MODEL` 覆盖默认值。基础地址应包含服务需要的版本段，程序追加 `/chat/completions`。密钥只放服务端。

- `deepseek`：默认模型 `deepseek-flash`，请求完整 JSON 响应。公开参照不超过 5 张时，一次请求完成提取与比对。
- `openai`：默认模型 `gpt-6.2-sol`，发起流式请求并在服务端拼接 SSE，也接受完整 JSON；流不完整或内容无效时回 `502 IDENTIFY_PARSE_FAILED`，前端只收一次结果。
- 特征提取、可选粗排和精排共享 `SNAPISLE_IDENTIFY_TIMEOUT_MS` 毫秒预算（默认 `20000`）；超时按 `200 TIMEOUT` 处理。无可用模型配置返回 `500 INTERNAL_ERROR`，仍可先私存。

[五档案回认、软件拦截和拼图换位实测](smoke.md)
