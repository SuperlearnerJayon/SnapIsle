# 当代大名与私人爱称

`PUT /api/entities/[entityId]/vote` 接收 `VoteEntityNameRequest`，返回 `VoteEntityNameResponse`。前端直接展示服务端的 `currentName`、`names`、`crownHistory`。公共名字变化不修改岛上的 `privateName`。

| 请求正文 | 含义 |
| --- | --- |
| `{"nameId":"N_E17_2"}` | 投已有名字，换名时替换原票 |
| `{"newName":"门卫","nameSource":"INDEPENDENT"}` | 未看过公共答案且未借助 AI，独立输入的名字 |
| `{"newName":"小橘","nameSource":"ASSISTED"}` | 看过公共名字或用过「帮我想」后输入 |
| `{}` | 撤回本人在该实体的票 |

`nameId` 和 `newName` 不能同时提供。只有独立输入与已有名字重合时，`matchedHeart` 才为真；未传来源不触发。每人每实体一张有效票，重复投同名不刷新票龄或累计数。

热度为各有效票的 `2 ** (-票龄天数 / 180)` 之和，`totalLikes` 是历史累计数。换票或撤票后重算，平分保留现名，首次平分选较早提名。只有大名更替才新增登顶记录。例：两年前的 20 票现在约为 1.2，今天的 8 票胜出。
