# 拍一下：识图与确认

`POST /api/ai/identify` 传 `IdentifyRequest`：`cropImageDataUrl` 为用户选定的压缩裁片，`location` 可省略或为 `null`。裁片不落盘，不自动收藏、关联或公开。云端比对仅使用选定裁片和获准公开的参照图。无可靠距离时 `distanceMeters: null`。

| 返回 | 用户可以做什么 |
| --- | --- |
| `200 MATCHED` | 首项是建议对象，确认后再关联 |
| `200 AMBIGUOUS` | 按照片、位置和 `reason` 让人区分候选，不能默认选第一只猫 |
| `200 NO_MATCH` | `canCreatePublicEntity: true`，允许主动建档，`creationReason: 'NO_MATCH'` |
| `200 REJECTED_NON_PHYSICAL` | 展示 `rejectionReason`，不开放建档 |
| `200 TIMEOUT` | 候选可为空，可重试、手选已有对象或先私存，禁止建档 |
| `502 IDENTIFY_PARSE_FAILED` | 读取 `ApiError.code`，保留原片，可重试或先私存，禁止建档 |

`200` 时读 `IdentifyResult.status`，只有 `NO_MATCH` 的 `canCreatePublicEntity` 为真。另有一种人工操作：对 `MATCHED` 或 `AMBIGUOUS` 明确点「都不是」后可展示[新建入口](../archive/backend.md)，再主动确认才提交 `creationReason: 'REJECTED_CANDIDATES'`。否认本身不写入。

示例：[同色猫、超时与先私存](../../src/contracts/examples/similar-cats.ts)。

## 服务端配置

`SNAPISLE_IDENTIFY_PROVIDER` 取 `deepseek`（默认）或 `openai`。按选项配置对应的 `DEEPSEEK_API_KEY` 或 `OPENAI_API_KEY`。兼容服务可用同前缀的 `*_BASE_URL` 和 `*_VISION_MODEL` 覆盖默认值。基础地址应包含服务端需要的版本段，程序会追加 `/chat/completions`。密钥只放在服务端。

- `deepseek`：默认模型 `deepseek-flash`，请求完整 JSON 响应。
- `openai`：默认模型 `gpt-6.2-sol`。使用兼容服务时，将 `OPENAI_BASE_URL` 指向签发密钥的服务。指纹和精排都请求 `stream: true`，服务端按顺序拼接 SSE 中的 `delta.content`，也接受直接返回的完整 JSON。前端仍只收一次 `IdentifyResult`。流提前结束或内容无法解析时返回 `502 IDENTIFY_PARSE_FAILED`，不能将半截结果用于建档。

当前位置用于筛选 3 公里内的公开档案，无定位时跳过距离筛选。指纹提取和最多 5 张公开缩略图的比对共用 `SNAPISLE_IDENTIFY_TIMEOUT_MS`（默认 20 秒）。没有可用模型配置时识图返回 `500 INTERNAL_ERROR`，仍可走[私人收藏](../island/backend.md)。
