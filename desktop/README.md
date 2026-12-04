# Windows 独立窗口版

GitHub Releases 提供源码 ZIP 与 Windows x64 便携 ZIP。便携版内置 Node.js 与桌面窗口运行组件，使用同一份业务源码，没有省略改写或检测功能；无需另装 Node.js、Python 或 npm 依赖。

## 使用

1. 将 `KAKA-DeAI-Studio-v1.0.0-windows-x64.zip` **完整解压**到可写目录。
2. 双击根目录的 `KAKA消痕工坊.exe`。默认使用独立窗口，不打开浏览器标签页。
3. 首次在设置中填写自己的模型和检测服务配置。
4. 需要桌面入口时双击 `创建桌面快捷方式.vbs`。快捷方式指向解压后的目录，移动目录后请重新创建。

支持 Windows 10/11 x64，需要系统具备 Microsoft Edge WebView2 Runtime 与 .NET Framework 4.8。大多数较新的 Windows 已有这些组件；本包未包含 WebView2 离线安装器。若提示缺失，请从 [Microsoft 官方页面](https://developer.microsoft.com/microsoft-edge/webview2/) 安装 Evergreen Runtime。

启动器动态选择空闲本机端口，与原来的 5180 浏览器版互不冲突。关闭窗口后结束本次启动的 Node 服务，不结束其他应用。同一解压目录重复启动会提示已有窗口。

## 数据与更新

- `app/.runtime.json`：本机模型/检测配置，可能包含明文密钥。
- `app/data/`：历史正文及结果。
- `.desktop-local/`：窗口配置、WebView 缓存和日志。

下载包不包含维护者的配置、密钥或正文历史。使用后不要把整个运行目录重新上传到公开仓库。更新前备份自己的配置和数据，**不要用清空用户目录的方式覆盖更新**。

## 构建构成

- `Launcher.cs`：原生 Windows 入口源码，由系统 .NET Framework C# 编译器生成 GUI EXE。
- `Start-Desktop.ps1`：按便携包当前位置生成窗口配置，选择本机端口并启动窗口。
- `window_app.py`：与既有 KaKa 独立窗口同路线的通用 pywebview 窗口宿主源码，提供菜单、服务启动和关闭时的回收。
- `desktop-host/`：便携包内的已冻结窗口宿主及其 Python / pywebview 运行依赖；不在源码仓库提交二进制。
- `runtime/node.exe`：官方 Node.js 运行时。便携包附带原始许可证及第三方说明。

完整打包脚本见 `scripts/build-windows.py`。源码包保留全部业务源码与桌面启动器源码；窗口宿主可按 `desktop/WindowHost.spec` 用 PyInstaller 从 `window_app.py` 构建，也可以显式传入已验证的本机窗口宿主目录复用。

当前桌面构建未做代码签名，Windows 可能显示“未知发布者”；这不等同于已取得数字签名或商标注册。
