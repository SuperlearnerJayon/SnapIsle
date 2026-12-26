# 拍拍岛开发文档

[下一版产品方案与分工](product/README.md) · [队友提示词](product/sources/teammate.txt) · [Jayon 补充稿](product/sources/jayon.txt)

按要解决的问题找文档。同一模块下，Movoid 维护 `backend.md`；Jayon 自行维护前端说明，例如 `frontend.md`。只在有内容时建文件。

| 要做什么 | 后端接口 | 范围 |
| --- | --- | --- |
| 通过 HTTP 准备演示 | [空库与导入](integration/import.md) | 动态 ID、操作范围、重复导入与中断处理 |
| 跑通首轮联调 | [启动与双人验收](integration/backend.md) | 演示数据、两份独立会话、复现命令 |
| 进入小岛 | [会话与通用约定](session/backend.md) | 建立身份、携带 Cookie、读取错误 |
| 先带回家，之后找到原片 | [私人收藏](island/backend.md) | 本人收藏、每次遇见、受控原图 |
| 为岛上的它生成外观 | [实体模型](models/backend.md) | 异步任务、几何、撤回与预制件 |
| 认出同一个它 | [识图](recognition/backend.md) | 选定裁片、确认候选、超时与未命中 |
| 看见别人留下的后来 | [公共档案](archive/backend.md) | 确认建档、公开副本、撤回、无图状态 |
| 大家怎么叫它 | [公共命名](naming/backend.md) | 投票、名字变迁与独立撞心 |
| 发现两人都收藏的它 | [实拍地图](map/backend.md) | 个人、公共、分享码和授权重叠 |
| 维护外部社群 | [QQ 群号](archive/qq-group.md) | 仅建档人可设置、撤销 |
| 制作捏捏乐素材 | [私有贴纸](stickers/backend.md) | 生图、幂等扣费与全额退款 |
| 想再看看它 | [心愿与回信](actions/backend.md) | 回图权限、验收、Coins 结算与退款 |
| 找取名或许愿的灵感 | [帮我想](suggestions/backend.md) | 按需中文建议与手动输入 |

字段以[共享类型](../src/contracts/types.ts)为准。首轮用[甲私存、乙公开与撤回](../src/contracts/examples/shared-entity.ts)和[两只相似猫](../src/contracts/examples/similar-cats.ts)核对交互。接口约定可供并行开发，联调以实际响应和测试结果为准。启动命令见[项目首页](../README.md)。
