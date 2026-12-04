<p align="center">
  <img src="public/kaka-logo.png" width="128" height="128" alt="KAKA BIAN Logo">
</p>

<h1 align="center">KAKA 消痕工坊</h1>

<p align="center"><strong>去 AI 味 · 朱雀检测 · 中文文本精修</strong></p>
<p align="center">让表达回归自然，让修改有迹可循。</p>

<p align="center">
  面向小说、剧本、公众号文章与报告的中文改写工作台。<br>
  将逐段改写、审校护栏、原稿对照与朱雀复检放进同一条可追踪的处理流程。
</p>

<p align="center">
  <a href="#-界面预览">🖼️ 界面预览</a> ·
  <a href="#-核心能力">✨ 核心能力</a> ·
  <a href="#-快速开始">🚀 快速开始</a> ·
  <a href="#-模型与检测接入">🔌 接口配置</a> ·
  <a href="COPYRIGHT.md">📜 版权声明</a>
</p>

<p align="center">
  <img src="docs/badges/version.svg" alt="Version 1.0.0">
  <img src="docs/badges/node.svg" alt="Node.js 18+">
  <img src="docs/badges/dependencies.svg" alt="Zero third-party npm dependencies">
  <img src="docs/badges/interface.svg" alt="Native HTML CSS JavaScript">
  <img src="docs/badges/license.svg" alt="License UNLICENSED">
</p>

---

## 📦 下载与版本选择

| 版本 | 下载 | 适合谁 |
| --- | --- | --- |
| 🪟 Windows 独立窗口便携版 | [下载 Windows x64 ZIP](https://github.com/kakabian/KAKA-DeAI-Studio/releases/download/v1.0.0/KAKA-DeAI-Studio-v1.0.0-windows-x64.zip) | 希望解压后双击启动、使用独立窗口的用户；内置 Node.js 与窗口组件。 |
| 🧑‍💻 干净源码包 | [下载源码 ZIP](https://github.com/kakabian/KAKA-DeAI-Studio/releases/download/v1.0.0/KAKA-DeAI-Studio-v1.0.0-source.zip) | 希望阅读、配置或在现有 Node.js 环境运行源码的用户。 |

[查看发布记录与 SHA-256 校验文件](https://github.com/kakabian/KAKA-DeAI-Studio/releases/tag/v1.0.0) · [独立窗口使用说明](desktop/README.md)

Windows 版请完整解压后双击 `KAKA消痕工坊.exe`，需要时运行包内“创建桌面快捷方式”。支持 Windows 10/11 x64，依赖系统 WebView2 Runtime 与 .NET Framework 4.8；未包含 WebView2 离线安装器。两份下载包均不带维护者的密钥和正文历史，首次使用需要自行配置服务。

## 🧭 项目介绍

**KAKA 消痕工坊**围绕“读得自然、改得可控、结果可对照”设计，为中文创作者提供去 AI 味、文本润色与 AIGC 检测辅助工具。它将模型改写与程序校验结合，让用户能够看到处理步骤、检查原文差异，并据此决定是否采用修改稿。

如果你在寻找**去AI味、朱雀检测、朱雀去AI、中文润色、小说改写**等相关工具，可以从这里开始：导入自己的内容，选择改写模式与强度，检查人物名称、数字和文本变化，再用检测结果辅助复核。

这里的“**朱雀去AI**”指本工具串联的“模型改写 → 朱雀检测 → 关注风险片段 → 复核调整”辅助流程。它不是朱雀官方改写功能，也不代表官方合作或检测通过承诺。人工特征、疑似 AI 与 AI 特征占比只能作为参考，不能证明作者身份或原创性。

## 🖼️ 界面预览

### 🪟 独立窗口，开箱即用

Windows 便携版使用正式 KAKA Logo，在独立窗口中打开同一套改写与检测工作台；下图是实际窗口启动截图。

![KAKA 消痕工坊：Windows 独立窗口实测](docs/images/desktop-window.png)

### 📝 原稿与修改稿，同屏对照

支持逐行查看原稿和修改结果，结合字数统计与差异展示，检查改动是否符合自己的表达要求。

![KAKA 消痕工坊：中文文本改写与原稿对照](docs/images/rewrite-comparison.png)

### 🔍 朱雀检测，查看整体与分段结果

展示整体 AIGC 值、人工特征 / 疑似 AI / AI 特征占比及片段检测信息，帮助定位需要进一步阅读和复核的部分。

![KAKA 消痕工坊：原稿朱雀检测与分段结果](docs/images/detection-before.png)

### 🛡️ 执行过程与复检结果

从实体提取、逐段改写、整体润色到审校和朱雀复检，页面持续展示处理进度与提示；改写前后的检测信息可放在一起查看。

![KAKA 消痕工坊：处理流程与改写后朱雀复检](docs/images/detection-after.png)

### ⚙️ 模型服务，自行选择

在设置中选择服务商，填写 Base URL、模型和自己的 API Key；检测服务单独配置。下图为无密钥的隔离演示页面，没有使用真实凭据。

![KAKA 消痕工坊：模型与朱雀接口配置](docs/images/model-settings.png)

<details>
<summary>📊 查看用户提供的第三方检测页面样例</summary>

![用户提供的朱雀 AI 检测页面样例](docs/images/zhuque-sample.png)

此图来自用户提供的单次检测截图，展示第三方页面的结果形式。本仓库维护过程未重新提交该文本或复现该结果；截图中的分数不构成性能基准、通过率或普遍效果证明。

</details>

> 图中部分功能演示来自历史版本，标识和页面文字可能与当前版本不同。不同模型、检测入口、分段方式及服务版本可能得到不同结果，请结合原文与人工判断使用。

## ✨ 核心能力

| 能力 | 你可以做什么 |
| --- | --- |
| 🖋️ 多种改写模式 | 在降重、自然、网文模式之间切换，并选择低 / 中 / 高强度。降重指表达调整，不等同于已接入论文查重服务。 |
| 📚 多类中文内容 | 面向小说、剧本、公众号文章、报告 / 论文选择处理体裁，并使用快速、审校、学术版本选项。 |
| 🧩 逐段处理 | 拆分文本、提取关键实体、逐段改写，再进行整体润色；执行步骤在页面中可见。 |
| 🛡️ 审校与护栏 | 校验实体、数字、引号、篇幅及部分叙述约束，提示风险并对部分问题尝试重写；最终仍需人工审稿。 |
| 🔎 朱雀检测与复检 | 独立发起检测，或在完成后复检；可选择对高风险片段再尝试一轮改写。 |
| ↔️ 原稿差异对照 | 查看改写前后文字、字数和逐行变化，复制或下载结果。 |
| 🗂️ 批量与历史记录 | 导入 TXT / Markdown 进行批量处理，预览单份文件，并查看本机历史记录。 |
| 🔌 多模型接口 | 切换预设服务商，或接入自定义 OpenAI 兼容接口；也提供 Ollama 本地服务预设。 |

## 🔄 工作流程

```mermaid
flowchart LR
    A[导入或粘贴原文] --> B[选择体裁、模式与强度]
    B --> C[实体提取与逐段改写]
    C --> D[整体润色与可选审校]
    D --> E[可选朱雀检测与风险片段调整]
    E --> F[原稿对照、人工复核与导出]
```

需要先查看原稿检测信息时，可在开始改写前单独点击“朱雀检测”。改写与检测都使用用户自行配置的服务和额度。

## 🚀 快速开始

这是可直接运行的 **Node.js 源码**，不是编译好的 Windows EXE。需要 **Node.js 18 或更高版本**，无需前端构建，也无需安装第三方 npm 依赖。

```bash
git clone https://github.com/kakabian/KAKA-DeAI-Studio.git
cd KAKA-DeAI-Studio
node server.mjs
```

打开 <http://127.0.0.1:5180>。Windows 默认端口下也可以双击 `start.bat`；或者在项目目录运行 `npm start`。

1. 打开右上角“设置”，选择模型服务商并填写自己的配置。
2. 需要检测时，填写朱雀 Key（EdgeOne Makers 接口）；模型 Key 与检测 Key 分开设置。
3. 导入文本，选择体裁、版本、强度与引擎，按需开启审校、复检与原稿对照。
4. 检查处理日志及修改稿，人工确认后复制或下载。

`.env.example` 是空密钥模板，需要时复制为 `.env`。可用 `PORT` 指定其他端口；自定义端口时请按实际端口打开页面，`start.bat` 的浏览器入口使用默认 5180。

`restart.bat` 不会按端口结束未知进程。重新启动前，请先在旧服务窗口按 Ctrl+C 停止。

离线语法检查：

```bash
npm run check
```

此命令只检查 JavaScript 语法，不调用模型或检测服务。

## 🔌 模型与检测接入

| 接入方式 | 说明 |
| --- | --- |
| DeepSeek、通义千问 / DashScope、OpenAI | 提供服务预设，可编辑模型与 Base URL。 |
| Kimi / Moonshot、智谱 GLM、硅基流动、OpenRouter | 通过各自兼容接口调用用户选择的模型。 |
| Ollama | 提供本地服务预设，实际可用性取决于本机服务及已安装模型。 |
| 自定义兼容接口 | 填写自己的 Base URL、模型和凭据，适配 `/chat/completions` 请求。 |
| 朱雀文本检测 | 通过 EdgeOne Makers 检测接口获取结果，需单独配置相应权限与 Key。 |

模型预设是配置入口，不代表所有模型始终可用或已逐一实测。模型名称、接口兼容性、费用及额度以实际服务为准。

## 🔐 数据与使用边界

- **本机运行不等于全部离线。** 页面、流程与历史记录由本机管理；调用云端模型、朱雀检测或中转接口时，相应文本会发送至所配置的服务。使用本地 Ollama 改写时，若仍开启云端检测，文本也会外发。
- `.env`、`.runtime.json` 可能明文保存本机密钥，`data/` 保存历史正文和处理结果；这些内容已被 Git 忽略，不应公开上传。
- 只处理自己拥有使用权或已获授权的内容。模型输出可能改变含义、事实或细节，请在采用前人工复核。
- AI 检测结果是统计参考；本项目不承诺特定分数、通过率、查重结果或机构认可。报告 / 论文处理不能替代学术诚信要求及专业审核。
- 默认仅监听本机回环地址，不应未经额外加固直接暴露到公网或供多人共用。

## 🧱 技术与目录

**Node.js · 原生 HTTP · HTML / CSS / JavaScript · 零第三方 npm 依赖**

```text
server.mjs                本地 HTTP 服务
lib/                      模型调用、检测适配、改写流程与护栏
public/                   页面、样式、浏览器脚本及正式 KAKA Logo
docs/images/              README 界面截图与演示图片
docs/badges/              本地 SVG 项目信息徽章
scripts/check-source.mjs  离线语法检查
.env.example              空密钥模板
```

## 📜 品牌、版权与第三方说明

项目使用维护者提供的 **KAKA BIAN Logo**。品牌与权利边界见 [COPYRIGHT.md](COPYRIGHT.md)，第三方说明见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)，发布规则见 [PUBLISHING.md](PUBLISHING.md)，本机安全说明见 [SECURITY.md](SECURITY.md)。

当前授权状态为 **UNLICENSED**，未授予 MIT、Apache 等开放源代码许可。第三方服务、商标、截图及其他受保护内容的权利归原权利人；本项目不表示获得相关服务商的官方背书。GitHub 平台条款明示的权利仍依其执行。

---

<p align="center"><strong>KAKA 消痕工坊</strong><br>让表达回归自然，让修改有迹可循。</p>
