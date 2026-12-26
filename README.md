# 拍拍岛 SnapIsle

> 微派 2026 π客松（主题「我爱你」）参赛项目：拍下现实世界里你偏爱的具体事物，带回你的小岛，并遇见所有同样在意它的人。

## 快速启动

环境要求：Node.js >= 20，`pnpm`（统一包管理器与锁文件）。

```bash
# 1. 安装依赖
pnpm install

# 2. 复制环境变量模板并按需填入服务端 API Key
cp .env.example .env.local

# 3. 类型检查与生产构建
pnpm typecheck
pnpm build

# 4. 本地开发启动
pnpm dev
```

## 仓库约定（双线并行）

- **唯一共享契约**：`src/contracts/types.ts`（零 React / Three.js / SQLite 依赖，两端共同遵循）。
- **核心契约样例**：
  - `src/contracts/examples/shared-entity.ts`（甲私存、乙公开与撤回，按访问者裁剪响应）
  - `src/contracts/examples/similar-cats.ts`（两只同色猫不同实体 ID，低置信度歧义候选与不误合并）
- **分支分工**：
  - `feat/island-capture`（Jayon）：`src/app/**/page.tsx`、`src/features/`、`src/ui/`、`src/styles/`、`src/client/`
  - `feat/entity-api`（Movoid）：`src/app/api/`、`src/server/`、`scripts/`、`tests/api/`
- **数据隔离**：运行时数据库与受控照片统一落在 `.local/`（已加入 `.gitignore`），严禁提交真实密钥或私人照片。
