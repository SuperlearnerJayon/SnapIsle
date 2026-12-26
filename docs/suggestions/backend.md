# 帮我想：名字与心愿

[建立会话](../session/backend.md)后，用户点击「帮我想」才发 `POST /api/ai/suggest`。按 `AiSuggestRequest` 传文字，`visualSummary` 可取[识图结果](../recognition/backend.md)的画面描述，`entityName` 可省略。两项文本传入时均不能只含空白。

| 用途 | JSON 正文 |
| --- | --- |
| 想名字 | `{"kind":"NAME","visualSummary":"南门纸箱里睡着一只橘白猫"}` |
| 写心愿 | `{"kind":"WISH","visualSummary":"南门纸箱里睡着一只橘白猫","entityName":"小橘"}` |

- 成功返回 `200 AiSuggestResponse`，例如 `{"suggestions":["纸箱大王","橘子枕头","南门小困包"]}`。展示 3 条中文建议，用户选中后填入输入框，允许编辑。采用建议提名[公共名字](../naming/backend.md)时传 `nameSource: "ASSISTED"`；[心愿](../actions/backend.md)仍需用户确认发布。
- 配置无效、模型失败、超时或结果格式错误返回 `200 {"suggestions":[]}`。保留已有输入，允许手写或重试。缺会话返回 `401 UNAUTHORIZED`，参数错误返回 `400 VALIDATION_ERROR`。

服务端用 `DEEPSEEK_BASE_URL` 和 `DEEPSEEK_TEXT_MODEL` 配置文本模型（默认 `deepseek-flash`）。`SNAPISLE_SUGGEST_TIMEOUT_MS` 默认 `8000` 毫秒（8 秒）。
