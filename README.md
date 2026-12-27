# 拍拍岛 SnapIsle

> 微派 2026 π客松 · 我爱你

你拍下了一家还亮着灯的老店。有人也拍过它，留下了去年冬天的照片。翻开同一份档案，你们能看到彼此记住的细节，也能请下一个路过的人，帮忙看看它现在的样子。

## 从空库开始

使用 Node.js 22 或 24 和 pnpm。在项目根目录运行：

```sh
pnpm install --frozen-lockfile
pnpm dev
```

打开 [拍一拍](http://localhost:3000/capture)。首次访问请先注册账号，已有账号直接登录。网站从项目根目录启动，默认使用 `.local/live/snapisle.sqlite` 和 `.local/live/uploads/`。生产模式使用 `pnpm build` 和 `pnpm start`。

首次启动会在指定路径创建空库。已有 `.local/live/` 数据会继续使用。更早版本的库和上传目录留在原位置。自定义存储请成对设置并备份 `SNAPISLE_DB_PATH` 和 `SNAPISLE_UPLOAD_DIR`。

- **跨设备使用**：在另一台设备打开同一服务，登录同一账号即可查看自己的照片、收藏和小岛。在「我的 → 退出登录」注销本机，重新登录才能使用。演示版暂不支持找回密码。
- **在附近遇见**：先确认拍摄地，再拍照或从相册选图。可使用当前位置、地图选点或粘贴「纬度, 经度」。确认后会在 5 公里内查找。认出同一件东西时，原片默认仅自己可见。新建公共档案或分享照片需另行确认。可以从[实拍导入说明](docs/integration/import.md)开始。
- **只留给自己**：给随身物品抠图、起爱称、写手记。选「只存入拍摄记录」可稍后再收藏。选「保存并加入收藏」会把它放进档案馆的私人绘本。打开私人档案点「再拍一张」能继续记录同一件东西。无需位置，不能转为公共档案。
- **两个视角**：用另一个浏览器或独立无痕窗口，在同一服务打开地图或从附近认出同一件东西。看照片、投名字、留言、约闪聚、发心愿、回图。详见[双人联调](docs/integration/backend.md)。

## 智能功能与隐私

未接云端时，浏览器按颜色与轮廓比对附近的实际公开照片，结果需本人辨认；也可以手选附近档案。相机和定位需要浏览器授权与安全上下文（本机回环或 HTTPS）。地图底图需联网。

- [识图和主体处理](docs/recognition/backend.md)：服务端配置支持图片输入的模型后重启。识别发送选定裁片和有效公开参照。配置图像模型并开启实物检查时，保存前还会发送去元数据的缩略图，包括私人档案。抠图可手动描边；使用 AI 描边会发送框内裁片。
- [3D 造型](docs/models/backend.md)：配置建模服务后，队列随网站自动启动。用户主动申请后，私人档案使用本人缩略图，公共造型使用公开缩略图。模型就绪后才能摆放。未配置时会提示，照片照常保留。
- 测试图和样例记录在 `tests/fixtures/`，测试模型服务在 `tests/e2e/`。应用启动不执行任何数据导入。自动验收请使用[独立的临时目录](docs/integration/frontend.md)。

## 从哪里进入

| 页面 | 路径 | 能做什么 |
| --- | --- | --- |
| 我的空间 | `/` | 漫步，切换晴日、落日和星夜，拖动摆件布置，乘船换岛 |
| 地图 | `/map` | 看公开照片、足迹和共同收藏，发起或参加闪聚 |
| 拍一拍 | `/capture` | 拍照、导入相册、确认地点与相遇，回看识别历史 |
| 档案馆 | `/archive` | 左右翻页或通过目录查找，向上滑阅读档案，也可回看拍摄记录和订阅动态 |
| 我的 | `/me` | 查看岛友、作品、参观权限和 Coins 收支；新用户一次性获得 100000 Coins |
| 相遇档案 | `/e/:entityId` | 翻看实拍时间线、对照今昔，投票、留言、许愿；在「我的」管理自己的原片与分享 |
| 私人档案 | `/memory/:id` | 查看原片、私名、备注、捏一捏与私人造型 |
| 串门和作品 | `/visit/:host`、`/studio` | 只读参观，单向关注；创作者主动展出后，其他人可导入作品 |

拍摄记录来自本人的已保存相遇。识别历史只在当前浏览器按用户保留最近 50 个公共对象的 ID、时间和相似标记，回看时重新读取公开封面。未确认保存的原片不会出现在记录中。

[接口与开发文档](docs/README.md) · [共享契约](src/contracts/types.ts) · [早期设计稿](docs/product/README.md) · [队友原文](docs/product/sources/teammate.txt) · [补充稿](docs/product/sources/jayon.txt)

## 代码许可与素材来源

[MIT 许可证](LICENSE)仅覆盖拍拍岛团队编写的代码。独立文档、图片、用户内容、生成的媒体与模型、地图和第三方依赖均不在这份授权内。**公开发布前，须补齐下列待核素材的权利证明，或替换、移除相应文件及含这些素材的截图。**

### 界面与测试图片

界面使用[手绘 SVG 装饰](public/illustrations)、CSS 与程序生成的 Three.js 场景。测试插图仅存在于 [tests/fixtures](tests/fixtures)，不会进入默认数据库。下列旧截图与概念图只保留在设计文档中。

### 截图、概念图与图标

- [产品设计稿](docs/product/world.md#L7-L17)中的 [个人岛](docs/product/images/island.png)、[群岛入口](docs/product/images/bridge.png)、[夜间地图](docs/product/images/night.png) 为上版演示截图（`3cd6ac4`）。个人岛和地图含样例缩略图，沿用上述授权缺口；夜间地图右下角保留了 Leaflet 和 © OpenStreetMap contributors 署名。
- [晴日、落日、星夜](docs/product/images/time-of-day.png)（`3cd6ac4`）为 AI 生成的氛围概念图，仅供设计参考。生成工具、输入素材授权、生成时适用条款与再分发权限待核。
- [站点图标](public/favicon.svg)为 `bd4e587` 引入的芽形 SVG，文件未标注作者或独立许可，待确认创作来源和授权。

### 第三方资源

- 转场帆船模型及色板来自 Kenney 的 [Watercraft Kit 2.1](https://kenney.nl/assets/watercraft-kit)，遵循 [CC0 1.0](public/models/kenney/License.txt)。随应用本地加载。
- [Leaflet 1.9.4](public/vendor/leaflet) 随仓提供 JS、CSS 和 [BSD-2-Clause 许可](public/vendor/leaflet/LICENSE)。再分发时按许可保留版权声明、条件和免责声明。
- [遇见地图](src/features/map/leaflet.ts)和[拍摄选点](src/features/capture/SearchLocation.tsx)在线请求 `tile.openstreetmap.org`。地图数据 © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright)，按 ODbL 提供。展示时保留可见署名及许可链接；使用公共瓦片须遵守[瓦片政策](https://operations.osmfoundation.org/policies/tiles/)，尊重缓存头，禁止批量预取或打包离线分发。
- [锁定版本](pnpm-lock.yaml)：[Lucide React](https://lucide.dev/license) 0.511.0 图标按 ISC，源自 Feather 的部分按 MIT；[Three.js 0.176.0](https://github.com/mrdoob/three.js/blob/r176/LICENSE) 按 MIT，用于[代码构建的场景](src/features/island/scene)。[其余直接运行依赖](package.json) Next.js、React、React DOM、better-sqlite3、Zod 均按各自 MIT 许可提供。分发时保留对应版本的版权与许可声明。

## AI 工具与使用范围

- **开发协作**：Gemini 辅助规划、调度和界面复核；GPT 通过 OpenCode 辅助需求整理、代码实现、测试、审查和文档编写。美术素材的生成记录见上文。
- **文字建议**：[帮我想](docs/suggestions/backend.md)只把文字摘要和可选的实体名交给 `deepseek-flash`，生成名字或心愿建议。
- **图像处理**：[实物检查、看图起名、描边、公开图特征与比对](docs/recognition/backend.md)和 [3D 建模](docs/models/backend.md) 统一使用 `gpt-6.3-astra`。返回格式或几何校验失败后，由用户决定是否重试。抠图也可以手动点选轮廓。
