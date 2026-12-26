# 私有 AI 表情包与捏捏乐

先[建立会话](../session/backend.md)。

- `POST /api/ai/sticker`：发送 `{ entityId: string, caption?: string, idempotencyKey: string }`，成功直接返回 `StickerResponse`。每张固定花费 10 Coins。服务端先冻结，生图并保存私有媒体成功后结算；失败、服务不可用或超时全额退回。
- `GET /api/me/stickers`：返回 `{ items: StickerResponse[] }`，仅列当前会话用户已生成的贴纸，无记录为 `[]`。进行中的生成不靠列表轮询状态。
- `StickerResponse` 字段：`{ stickerId, entityId, scope, media, caption, coinsSpent, createdAt }`。本接口的 `scope` 为 `PRIVATE`；用 `media.thumbUrl` 显示，`media.originalUrl` 查看或导出原图，沿用同源会话。成功或终态失败后刷新 `POST /api/session` 的用户余额。

```ts
import type { ApiError, StickerResponse } from '@/contracts/types';

export function newStickerRequest(entityId: string, caption?: string) {
  return { entityId, caption, idempotencyKey: crypto.randomUUID() };
}

export async function generateSticker(request: ReturnType<typeof newStickerRequest>) {
  const response = await fetch('/api/ai/sticker', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(request),
  });
  if (!response.ok) throw (await response.json()) as ApiError;
  return (await response.json()) as StickerResponse;
}
```

每次明确点击「生成」时创建一次 `request`；网络中断后保留整份 `request` 重试。同用户、同键、同参数只生成一次，终态重放原结果（成功或失败），不再扣费；同键进行中或换参数为 `409 CONFLICT`。进行中可等待后用原请求查回结果；收到已退款的终态失败后，要重新生图需本人发起新操作、使用新键。

| HTTP 与 `ApiError.code` | 前端行为 |
| --- | --- |
| `401 UNAUTHORIZED` / `400 VALIDATION_ERROR` / `404 NOT_FOUND` | 建立会话、修正请求或重新选择仍存在的公共实体 |
| `409 INSUFFICIENT_COINS` | 提示可用余额不足，当前请求不生成 |
| `409 CONFLICT` | 同键仍在生成时等待；不要用原键改配文或实体 |
| `502 STICKER_FAILED` | 生图失败，已退款 |
| `503 STICKER_UNAVAILABLE` | 生图服务不可用（例如无额度），已退款或未冻结 |
| `504 STICKER_TIMEOUT` | 生图超时，已退款 |

## 服务端配置与隐私

生图独立于识图和 3D 模型。服务端设置 `IMAGE_API_BASE_URL`、`IMAGE_API_KEY`、`OPENAI_IMAGE_MODEL` 和以毫秒为单位的 `SNAPISLE_STICKER_TIMEOUT_MS`（默认 `60000`）；基础地址包含服务需要的版本段，服务端追加 `/images/generations`，读取响应的 `data[0].b64_json`。凭据只放服务端。上游仅收到公共大名、公共摘要与用户主动提交的配文；不提供私人原片、位置或备注。配文框应明确提示内容会发送给生图服务。

生成图是仅本人可读的受控媒体，其他会话直取原图或缩略图为 `404 NOT_FOUND`。生成图用于本人捏捏乐或自行导出，不进入公开档案、实拍地图或今昔对照。