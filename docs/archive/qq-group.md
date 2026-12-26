# 公共档案的 QQ 群号

先[建立会话](../session/backend.md)。档案创建者通过 `PATCH /api/entities/[entityId]/qq-group` 设置或清除群号。正文和 `200` 响应均为 `{ qqGroupNumber: string | null }`：群号是 5–12 位的 ASCII 数字串，保留字符串格式；`null` 是清除。实体详情 `GET /api/entities/[entityId]` 的 `entity.qqGroupNumber` 提供公开值；有数字串才显示复制控件，`null` 则隐藏。群号对有权读取档案详情的访客可见，保存前告知建档人；无需配置 QQ 服务。

```ts
import type { ApiError } from '@/contracts/types';

export async function saveQqGroup(entityId: string, qqGroupNumber: string | null) {
  const response = await fetch(`/api/entities/${encodeURIComponent(entityId)}/qq-group`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ qqGroupNumber }),
  });
  if (!response.ok) throw (await response.json()) as ApiError;
  return (await response.json()) as { qqGroupNumber: string | null };
}
// 点击现有档案的复制按钮时：await navigator.clipboard.writeText(qqGroupNumber);
```

`401 UNAUTHORIZED` 表示缺会话，`400 VALIDATION_ERROR` 表示群号格式错误、误传数字或缺字段，`403 FORBIDDEN` 表示非建档人，`404 NOT_FOUND` 表示实体不存在。网络中断时可以刷新详情确认；未更新再用同一值重试，无需幂等键。