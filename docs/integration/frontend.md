# 界面与自动验收

人工验收从[两个独立会话](backend.md)开始。手机竖屏和桌面宽屏各跑一次，检查首张实拍、收藏照片展、档案署名、完整构图、今昔对照、留言、返回位置和快速切换底栏。再测试拒绝定位、拒绝相机、减少动态效果及无 WebGL 的回退。

## 自动检查

```sh
pnpm typecheck
pnpm typecheck:scene
pnpm build
pnpm test:api
```

API 用例使用独立数据库。浏览器用例需能由 Node 解析的 Playwright 和 Chromium。每套分配新的临时目录、独立库和上传目录，串行执行。测试使用没有云端凭据的工作副本，不要在共享服务、个人数据或演示预览上运行。

| 初始状态 | `tests/e2e/` 下的用例 |
| --- | --- |
| 空库 | `capture-memory.cjs`、`atmosphere.cjs`、`island-keepsakes.cjs` |
| 独立测试库，先执行 `pnpm test:seed` | `archive-map.cjs`、`integrated.cjs`、`map-meet.cjs`、`discovery.cjs` |
| 独立测试库、回环模型服务与真实任务进程 | `archipelago.cjs` |

以 `integrated` 为例，第一终端在项目根目录执行：

```sh
D=$(mktemp -d)
export SNAPISLE_DB_PATH="$D/test.sqlite" SNAPISLE_UPLOAD_DIR="$D/uploads"
pnpm test:seed
pnpm start -H 127.0.0.1 -p 3237
```

第二终端同目录执行：

```sh
export TEST_ORIGIN=http://127.0.0.1:3237
node tests/e2e/integrated.cjs
```

可指定 `CHROME_BIN` 为已安装的 Chromium，`SHOTS` 指向预先创建的截图目录。结束后关闭服务。种子程序要求数据库与上传目录处于同一个临时子目录，拒绝默认数据目录。测试图片与固定记录只供自动验收。

`archipelago` 另外需要在新的临时测试库执行 `pnpm test:seed`，启动 `node tests/e2e/vision-stub.cjs`（只监听 `127.0.0.1:3251`）。仅在隔离测试环境设置 `DEEPSEEK_BASE_URL=http://127.0.0.1:3251/v1`、`DEEPSEEK_API_KEY=local-test`、`DEEPSEEK_VISION_MODEL=stub`、`SNAPISLE_IDENTIFY_PROVIDER=deepseek`、`SNAPISLE_MODEL3D_PROVIDER=deepseek`、`SNAPISLE_MODEL3D_MODEL=stub-3d`、`SNAPISLE_SUBJECT_CHECK=off`。网站和 `pnpm exec tsx scripts/model-worker.ts` 共享这些变量和同一对临时数据路径。该测试验证排队、建模结果校验、摆放和布置，不评估云端模型质量。
