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

## 代码许可与素材来源

[MIT 许可证](LICENSE)仅覆盖拍拍岛团队编写的代码。独立文档、图片、用户内容、生成的媒体与模型、地图和第三方依赖均不在这份授权内。**公开发布前，须补齐下列待核素材的权利证明，或替换、移除相应文件及含这些素材的截图。**

### 演示图片

[服务端样例](scripts/seed.ts#L11-L23)和[前端样例](src/client/fixtures.ts#L29-L48)共 12 个 WebP 文件、8 幅不同图像。逐一解码团队原型《心照-漫游我的世界.html》（仓外）的 `pics` 字段后，与下表文件逐字节比对一致。同一行是同一幅图；前端 `gate.webp` 与服务端 `E17.webp` 虽都用于 E17，画面不同。

| 画面 | [scripts/fixtures](scripts/fixtures) | [public/demo](public/demo) | 原型字段 |
| --- | --- | --- | --- |
| 纸箱里的睡猫 | `E17.webp` | — | `pics.o1` |
| 石阶上的橘白猫 | `E18.webp` | `library.webp` | `pics.p1` |
| 银杏 | `E19.webp` | `autumn.webp` | `pics.p0` |
| 花窗咖啡馆 | `E20.webp` | `cafe.webp` | `pics.p2` |
| 草坪小狗 | `E21.webp` | `puppy.webp` | `pics.p3` |
| 逆光台阶上的猫 | — | `gate.webp` | `pics.c0` |
| 雪中猫窝 | — | `snow.webp` | `pics.c1` |
| 钟楼气泡 | — | `tower.webp` | `pics.t4` |

入仓记录：`09760ef`（E17–19）、`38090c0`（E20–21）、`bd4e587`（前端七图）。`seed.ts` 另引《心照-评审体验版.html》及 `review.md`，本仓未附。已比对的原型注明“照片含生成素材”，未逐图标明作者、实拍或生成方式、工具与公开再分发许可。人物、时间和地点关联仅作演示。

### 截图、概念图与图标

- [产品设计稿](docs/product/world.md#L7-L17)中的 [个人岛](docs/product/images/island.png)、[群岛入口](docs/product/images/bridge.png)、[夜间地图](docs/product/images/night.png) 为上版演示截图（`3cd6ac4`）。个人岛和地图含样例缩略图，沿用上述授权缺口；夜间地图右下角保留了 Leaflet 和 © OpenStreetMap contributors 署名。
- [晴日、落日、星夜](docs/product/images/time-of-day.png)（`3cd6ac4`）为 AI 生成的氛围概念图，仅供设计参考。生成工具、输入素材授权、生成时适用条款与再分发权限待核。
- [站点图标](public/favicon.svg)为 `bd4e587` 引入的芽形 SVG，文件未标注作者或独立许可，待确认创作来源和授权。

### 第三方资源

- [Leaflet 1.9.4](public/vendor/leaflet) 随仓提供 JS、CSS 和 [BSD-2-Clause 许可](public/vendor/leaflet/LICENSE)。再分发时按许可保留版权声明、条件和免责声明。
- [遇见地图](src/features/map/leaflet.ts)和[拍摄选点](src/features/capture/SearchLocation.tsx)在线请求 `tile.openstreetmap.org`。地图数据 © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright)，按 ODbL 提供。展示时保留可见署名及许可链接；使用公共瓦片须遵守[瓦片政策](https://operations.osmfoundation.org/policies/tiles/)，尊重缓存头，禁止批量预取或打包离线分发。
- [锁定版本](pnpm-lock.yaml)：[Lucide React](https://lucide.dev/license) 0.511.0 图标按 ISC，源自 Feather 的部分按 MIT；[Three.js 0.176.0](https://github.com/mrdoob/three.js/blob/r176/LICENSE) 按 MIT，用于[代码构建的场景](src/features/island/scene)。[其余直接运行依赖](package.json) Next.js、React、React DOM、better-sqlite3、Zod 均按各自 MIT 许可提供。分发时保留对应版本的版权与许可声明。

## AI 工具与使用范围

- **开发协作**：Gemini 辅助规划、调度和界面复核；GPT 通过 OpenCode 辅助需求整理、代码实现、测试、审查和文档编写。美术素材的生成记录见上文。
- **识图和文案**：团队用 DeepSeek `deepseek-flash` 实测了[识图和中文建议](docs/recognition/smoke.md)。[云端识图](docs/recognition/backend.md)使用用户选定的裁片及有效公开参照图，也支持 OpenAI 兼容接口；[帮我想](docs/suggestions/backend.md)根据文字摘要、可选实体名生成名字或心愿建议。
- **3D 外观**：团队曾通过 OpenAI 兼容接口使用 `gpt-6.2-sol` 测试异步建模。[模型 worker](docs/models/backend.md)使用有效公开缩略图生成受限几何描述；即时模板可在本地生成。模型名为当时接口配置，部署时可更换。
- **私有贴纸**：[独立生图接口](docs/stickers/backend.md)发送公共名称、摘要和用户提交的配文。因生图额度不足，仅有[本地模拟上游测试](tests/api/stickers.test.ts)，尚未确认真实出图。捏捏乐直接对已有图片变形，无需调用生图服务。
