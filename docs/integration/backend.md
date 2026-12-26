# 首轮后端联调

在包含 `src/app/api/` 和 `scripts/seed.ts` 的版本上，从项目根目录执行：

```bash
pnpm install --frozen-lockfile
pnpm seed
pnpm dev
```

`pnpm seed` 补齐缺少的演示档案，重复运行保留已有数据。开发服务默认使用 `.local/snapisle.sqlite` 和 `.local/uploads/`。建号、私存、查看、公开、撤回和投票都可以离线联调。真实识图需要[服务端模型配置](../recognition/backend.md)。

## 用两份会话走一遍

用普通窗口和无痕窗口分别代表甲、乙，在同一个服务上各调用一次 `POST /api/session`。两个普通标签页会共享身份。除演示实体外，后续 ID 都取上一步的实际响应。

1. **甲先私存。** 用 [私人收藏](../island/backend.md) 保存到 `E17`，填一个独有私名。刷新后取 `primaryMemoryId` 打开原片。也可传 `entityId: null` 验证不定位、不识图直接带回。
2. **乙公开一张新照片。** 乙也保存到 `E17`，用乙的 `memoryId` [发布贡献](../archive/backend.md)，记下公开的 `contributionId` 和两条媒体地址。乙在详情里只能看见自己的私人记忆。
3. **甲查看后来。** 刷新收藏，确认 `NEW_PUBLIC_PHOTO`；点开后出现乙的照片，提示消失。双方可[提名和投票](../naming/backend.md)，公共大名变化后甲的私名保持不变。
4. **乙撤回。** 乙按 `contributionId` 撤回。甲重新请求两条旧公开地址应都返回 `404`，双方仍能打开自己的原片。

识图时可选武汉校园片区（例如 `lat: 30.5371, lng: 114.3652, zoneLabel: '中心草坪', source: 'MANUAL_ZONE'`）。`E17`、`E18` 是不同的橘白猫，`E19` 是老银杏，`E20` 是花窗咖啡馆，`E21` 是草坪小队长。手选片区时不显示实测距离。模型输出以实际响应为准。

## 重开演示

只补样例时用 `pnpm seed`。要从空岛重新演示，先停掉本地服务，再运行 `pnpm reset:demo`。它会把原有的默认数据库和库中登记的照片移到 `.local/backup-*/`，再创建演示库。重启服务后重新建立会话。此命令不支持自定义存储路径。

要恢复旧数据，先停服并把当前数据库和照片另行备份，再把所需备份中的 `snapisle.sqlite` 和 `uploads/` 下的照片按原相对路径放回 `.local/`。备份含私人数据，请始终保留在本地。

## 自动复验

```bash
pnpm typecheck
pnpm build
pnpm test:api
```

[测试入口](../../tests/api/slice-1.test.ts) 使用上一步的生产构建，独立启动临时服务、数据库和照片目录。只有外部模型使用本机 HTTP 测试服务，无需真实密钥。测试覆盖请求与持久化行为；云端识别准确率、相机和前端操作仍需单独实测。
