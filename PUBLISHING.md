# GitHub 发布清单

请使用整理后的源码发布副本或 ZIP，不要将旧运行目录整包拖入 GitHub。

## 可提交

server.mjs、lib/、public/、scripts/、package.json、.env.example，以及 README、版权、第三方、发布与安全说明、.gitignore、.gitattributes。

## 不提交

- `.env`、`.env.*`（仅空模板 `.env.example` 例外）。
- `.runtime.json` 与运行时密钥/账号配置。
- `data/`：历史正文、改写结果、检测结果、日志、测试文章。
- `RULE-NOTES.md`、旧 `verify.mjs`、对比研究报告与私人路径/样稿。
- node_modules、缓存、构建产物、编辑器配置和备份。

`.gitignore` 不会自动清除已经跟踪的文件，也不保护浏览器直接上传整个文件夹。不要使用 `git add -f` 绕过排除规则。发布前检查 staged 文件和 Git 历史；真实密钥如曾外发或提交，删除文件不足以撤销访问能力，应去对应服务商撤销/轮换。

## 授权状态

本次只补充 KaKa 标识、权利边界和第三方说明，没有擅自把现有源码改成 MIT 等开源授权。若要正式开放使用与再分发，应先核实来源，再由权利人选择 LICENSE。GitHub 说明：
https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/licensing-a-repository

仓库标题和介绍可以使用“KAKA 消痕工坊”；不要宣称属于腾讯官方、任何竞品官方或保证检测通过。不要上传与本项目无关的软件、账户资料和用户作品。
