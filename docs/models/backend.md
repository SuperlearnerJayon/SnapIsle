# 小岛实体外观：异步 Three.js 模型

先[建立会话](../session/backend.md)。按公共 `entityId` 请求 `/api/entities/[entityId]/model`，同一实体可共用外观；纯私存没有公共 `entityId`，可继续使用本人记忆的即时外观。猫、狗、树、咖啡馆、建筑五类预制槽使用 `GET /api/me/memories/[memoryId]/keepsake?part=model`；通用照片（`object`）和额外槽位使用不带查询参数的 `keepsake` 网格与 `surfaceUrl` 贴图。

| 方法 | 行为 |
| --- | --- |
| `POST`，无正文 | 仅建档人或已收藏该实体的用户可以触发，且必须有有效公开图。新建或已有进行中任务返回 `202`；进行中复用原 `jobId`。已就绪返回 `200` 和现有产物；失败后可再次 POST 重试。 |
| `GET` | `200`，只读当前状态；未申请时为 `IDLE`。轮询不会创建任务。 |

两种成功响应都是 `EntityModelResponse`：`{ entityId, status, jobId: string | null, spec: EntityThreeModelSpec | null, errorCode: string | null }`。状态为 `IDLE / PENDING / GENERATING / READY / FAILED`，仅 `READY` 携带 `spec`；`FAILED` 时检查 `errorCode`：`MODEL_TIMEOUT`（模型超时）、`MODEL_PARSE_FAILED`（几何输出无效）、`MODEL_REQUEST_FAILED`（请求失败）或 `MODEL_SOURCE_FAILED`（来源不可用）。HTTP 非成功响应另读顶层 `ApiError.code`。`Entity.modelStatus?` 和 `PersonalEntity.modelStatus?` 可用于概览，详情和收藏列表不内嵌几何；缺字段时仍可用 `modelHint`。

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

点击「生成」用 `fetchModel(entityId, 'POST')`；`PENDING` 或 `GENERATING` 每隔几秒调用 `fetchModel(entityId)`，到其他状态或视图卸载时停。只有 `READY` 且 `spec` 有值才替换渲染；其他状态继续展示本人 `keepsake` 或预制件。替换时沿用 `personalEntityId`、`primaryMemoryId`、`placement`，拾取保持定位本人收藏、找回本人原片。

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

在服务端项目根目录用 `pnpm exec tsx scripts/model-worker.ts` 启动独立 worker；它与 Web 服务指向同一个 SQLite 数据库。该命令读取进程环境变量；用 `.env.local` 管理配置时可用 `pnpm exec tsx --env-file=.env.local scripts/model-worker.ts` 显式加载。任务持久保存，worker 启动时继续待办并恢复中断任务，慢任务最多并行 2 个。部署时把模型配置给 worker：`SNAPISLE_MODEL3D_PROVIDER=openai` 使用 `OPENAI_BASE_URL` / `OPENAI_API_KEY`，`deepseek` 使用 `DEEPSEEK_BASE_URL` / `DEEPSEEK_API_KEY`；`SNAPISLE_MODEL3D_MODEL` 指定支持看图的慢模型，`SNAPISLE_MODEL3D_TIMEOUT_MS` 设置毫秒超时（默认 `180000`；慢模型演示实测接近此时限，建议显式配置 `240000`）。基础地址上会追加 `/chat/completions`。模型名与超时独立于实时识图配置，凭据不进浏览器。

生成仅使用当前有效的公开缩略图；不发送私人收藏原片、回信或贴纸。来源公开图撤回后，对应产物立即停用，迟到的任务结果也作废；刷新 GET 的状态后若无 `spec`，应移除旧的生成外观并回到本人 `keepsake` 或 `modelHint`。
