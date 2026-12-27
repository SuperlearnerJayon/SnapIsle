# 小岛实体外观：异步 Three.js 模型

先[建立会话](../session/backend.md)。公共模型按 `entityId` 请求 `/api/entities/:entityId/model`，同一档案共用外观。私人模型按本人私藏 ID 请求 `/api/me/collections/:personalEntityId/model`，响应以 `personalEntityId` 代替 `entityId`。两者都只能在模型就绪后上岛。捏一捏使用照片生成的表面网格，独立于建模工作。

| 方法 | 行为 |
| --- | --- |
| `POST`，无正文 | 仅建档人或已收藏该实体的用户可以触发，且必须有有效公开图。新建或已有进行中任务返回 `202`；进行中复用原 `jobId`。已就绪返回 `200` 和现有产物；失败后可再次 POST 重试。 |
| `GET` | `200`，只读当前状态；未申请时为 `IDLE`。轮询不会创建任务。 |

两种成功响应都是 `EntityModelResponse`：`{ entityId, status, jobId: string | null, spec: EntityThreeModelSpec | null, errorCode: string | null }`。状态为 `IDLE / PENDING / GENERATING / READY / FAILED`，仅 `READY` 携带 `spec`；`FAILED` 时检查 `errorCode`：`MODEL_TIMEOUT`（模型超时）、`MODEL_PARSE_FAILED`（几何输出无效）、`MODEL_REQUEST_FAILED`（请求失败）或 `MODEL_SOURCE_FAILED`（来源不可用）。HTTP 非成功响应另读顶层 `ApiError.code`。`Entity.modelStatus?` 和 `PersonalEntity.modelStatus?` 可用于概览，详情和收藏列表不内嵌几何；`modelHint` 不能用于替代模型摆放。

缺会话为 `401 UNAUTHORIZED`，实体不存在为 `404 NOT_FOUND`，无权触发为 `403 FORBIDDEN`，无有效公开图时 POST 返回 `409 CONFLICT`。HTTP 失败读取顶层 `ApiError`；不要按轮询次数自动 POST。网络中断后先 GET，若为 `PENDING` 或 `GENERATING` 就继续轮询；`FAILED` 让用户手动重试。

```ts
import type { ApiError, EntityModelResponse } from '@/contracts/types';

export async function fetchModel(entityId: string, method: 'GET' | 'POST' = 'GET') {
  const response = await fetch(`/api/entities/${encodeURIComponent(entityId)}/model`, {
    method,
    cache: 'no-store',
  });
  if (!response.ok) throw (await response.json()) as ApiError;
  return (await response.json()) as EntityModelResponse;
}
```

点击「生成」用 `fetchModel(entityId, 'POST')`；`PENDING` 或 `GENERATING` 每隔几秒调用 `fetchModel(entityId)`，到其他状态或视图卸载时停。只有 `READY` 且 `spec` 有值才替换渲染；其他状态保留收藏和照片。公共模型的任务发起人可主动在橱窗展出；私藏不进入作品列表。

## v1 几何

```ts
type Vec3 = [number, number, number];
type ModelPrimitive = { position: Vec3; rotation: Vec3; color: string } & (
  | { kind: 'box' | 'lit'; size: Vec3 }
  | { kind: 'cyl'; radius: number; height: number; segments: number; topRatio: number }
  | { kind: 'rock'; radii: Vec3; low: boolean }
);
type EntityThreeModelSpec = {
  version: 1;
  primitives: ModelPrimitive[];
  animation: 'NONE' | 'BREATHE' | 'SWAY';
  bounds: { min: Vec3; max: Vec3 };
  hitBox: { center: Vec3; size: Vec3 };
};
```

`position` 和 `rotation` 都按 XYZ 排列，局部 Y 向上、+Z 朝前；Euler 顺序 `XYZ`，角度用弧度，颜色用 `#RRGGBB`。`box/lit.size` 和 `hitBox.size` 是全尺寸；`cyl.radius` 是底半径，顶半径是 `radius * topRatio`，`segments` 为 3–16 的整数，`topRatio` 范围为 0–4；`rock.radii` 是三轴半径，`low: true` 为二十面体，`false` 为十二面体。用 `kind` 分发白名单原语即可，例如 `cyl` 对应 `new THREE.CylinderGeometry(radius * topRatio, radius, height, segments)`，再应用位置、旋转和颜色。

服务端严格校验有限值、正尺寸和总量（最多 160 件），按实际变换后的几何计算并派生 `bounds` 和 `hitBox`，最长边归一为 1，底部在 X/Z 居中、底面 `y = 0`，前端无需再归一化。静态体可合批，发光件单独集中；轻动画作用于模型整体，不承载部件骨架。按类型读声明式数据，不执行脚本或加载任意 URL／材质。

## 服务端配置与隐私

默认 `SNAPISLE_MODEL3D_WORKER=auto`。配置建模后，Next.js 的 Node 服务启动时自动消费队列，接续待办并恢复进程中断的任务。单机公共和私人任务共用 2 个并发名额。未配置建模时，新请求返回 `409 CONFLICT`；已有模型仍可使用。

- `SNAPISLE_MODEL3D_PROVIDER=openai` 启用建模，使用 `OPENAI_BASE_URL`、`OPENAI_API_KEY` 和固定型号 `gpt-6.3-astra`。旧配置中的 `SNAPISLE_MODEL3D_MODEL` 不再生效，建模服务不接受 `deepseek`。
- `SNAPISLE_MODEL3D_TIMEOUT_MS` 设置请求超时，默认 `180000` 毫秒。基础地址上会追加 `/chat/completions`。凭据只在服务端使用。
- 需要单独运行时，在 Web 服务设置 `SNAPISLE_MODEL3D_WORKER=external`，从项目根目录启动 `pnpm exec tsx --env-file=.env.local scripts/model-worker.ts`。两个进程必须使用相同的 SQLite 库和媒体目录。此模式由部署者负责启动独立进程。

公共任务使用有效公开缩略图，私人任务使用申请人私藏的缩略图。不发送私人原片、备注或回信。公开图撤回后，相关模型失效，旧摆放收起，迟到的生成结果作废。返回内容只解析为几何描述，不执行脚本。响应截断、格式或几何校验失败时，任务以 `FAILED / MODEL_PARSE_FAILED` 结束，不再发图纠错。只有用户点击「重新生成 3D 模型」才发起新任务。
