# 拍拍岛 SnapIsle

[下一版产品方案与分工](docs/product/README.md) · [队友提示词](docs/product/sources/teammate.txt) · [Jayon 补充稿](docs/product/sources/jayon.txt)

> 微派 2026 π客松（主题「我爱你」）参赛项目：拍下现实世界里你偏爱的具体事物，带回你的小岛，并遇见所有同样在意它的人。

## 快速启动

使用 Node.js 22 或 24 和 pnpm。默认启动真实 API，使用本地 SQLite，无需密钥即可手选实体、保存、建模、分享和完成心愿。

```bash
pnpm install --frozen-lockfile
pnpm seed
pnpm dev
```

要启用云端识图，请按 [识图服务配置](docs/recognition/backend.md) 在 .env.local 设置服务商、模型和密钥后重启。缺少密钥时可选「本机找相似」或「从公共档案手选」。专属 3D 模型需另行配置并启动 [模型 worker](docs/models/backend.md)，基础模板可离线生成。演示照片可以用拍摄页的橘猫样片。

见 [双窗口联调、3D 资源和自动验收](docs/integration/frontend.md)。只有显式使用 `NEXT_PUBLIC_SNAPISLE_FIXTURES=1 pnpm dev` 才切回浏览器样例库。两种模式数据分开，使用生产模式时切换后要重新构建。

| 页面 | 路径 | 主任务 |
|---|---|---|
| 我的岛 | `/` | 切换主题岛、过桥、拖动布置和查看原片 |
| 拍一下 | `/capture` | 拍照/选照片、圈选主体、识别候选、带回或发起公共建档 |
| 遇见地图 | `/map` | 浏览真实地图上的个人照片、公共照片和重叠偏爱 |
| 实体档案 | `/e/:entityId` | 时间顺序看公开后来、分享照片、命名、讨论和实体活动 |
| 我的图鉴 | `/me` | 看自己带回的实体收藏 |

地图使用 Leaflet 和 OpenStreetMap 底图，运行时需要网络，界面保留地图数据署名。真实服务已接心愿与 Coins 账本、评论和档案。免费闪聚可从地图或实体页直接发起。众筹仍为本机样例。

## 仓库约定（双线并行）

- **共享契约**：`src/contracts/types.ts`、`src/contracts/world.ts`、`src/contracts/flash.ts`（零 React / Three.js / SQLite 依赖，两端共同遵循）。
- **核心契约样例**：
  - `src/contracts/examples/shared-entity.ts`（甲私存、乙公开与撤回，按访问者裁剪响应）
  - `src/contracts/examples/similar-cats.ts`（两只同色猫不同实体 ID，低置信度歧义候选与不误合并）
- **分支分工**：
  - `feat/island-capture`（Jayon）：`src/app/**/page.tsx`、`src/features/`、`src/ui/`、`src/styles/`、`src/client/`
  - `feat/entity-api`（Movoid）：`src/app/api/`、`src/server/`、`scripts/`、`tests/api/`
- **数据隔离**：运行时数据库与受控照片统一落在 `.local/`（已加入 `.gitignore`），严禁提交真实密钥或私人照片。
