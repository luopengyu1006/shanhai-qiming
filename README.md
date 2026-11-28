# 山海启明 (Shanhai Qiming)

Windows 桌面工具：登记 / 管理随系统自动运行的脚本与程序。

> 「启明」是《山海经》意象中的晨星——正是天将亮、系统初启之时。与同系列「山海烛龙」同宗。

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Platform: Windows](https://img.shields.io/badge/platform-Windows-0078D4?logo=windows)](https://electronjs.org)
[![Electron](https://img.shields.io/badge/Electron-31-47848F?logo=electron)](https://electronjs.org)

## 下载

前往 [Releases](https://github.com/luopengyu1006/shanhai-qiming/releases) 下载：

| 版本 | 文件 |
|---|---|
| 安装版 | `山海启明-<版本>-x64-setup.exe` |
| 便携版 | `山海启明-<版本>-x64-portable.exe` |

> 未做代码签名，Windows 可能显示 SmartScreen 提示，可选「仍要运行」。

## 功能

- **我的任务**：把任意 `.py` / `.bat` / `.cmd` / `.ps1` / `.vbs` / `.js` / `.exe` 登记为开机自启动
  - 触发时机：登录时（HKCU Run）、开机（HKLM Run，支持仅当前用户 / 所有用户）、启动文件夹快捷方式、计划任务（可延迟 N 分钟）
  - 每个任务支持名称、目标路径、启动参数、工作目录、Python 解释器指定
  - 一键启用 / 停用 / 编辑 / 删除
- **Python 脚本支持**：选 `.py` 文件即可登记；自动探测解释器（优先 `pythonw.exe`，其次 `python.exe` / `py -3`），也可手动指定
- **全后台静默运行**：所有自启动项统一指向本工具的运行器进程，子进程以 `CREATE_NO_WINDOW` 方式拉起，**不弹出 cmd / PowerShell / Python 控制台窗口**
- **运行状态可视化**：卡片上以醒目徽标显示 `运行中` / `已启动` / `启动失败` / `未运行` / `已停用`，每 2.5 秒自动刷新
- **失败错误日志**：启动失败或进程异常退出时，卡片直接显示错误原因，可点「查看日志」查看完整 stdout / stderr
- **界面配色**：三套主题随时切换，侧边栏「界面配色」处选择，选择结果持久化
  - **玄夜**（默认）：深蓝夜色
  - **暖色系**：朱炉暖调（深褐底 + 琥珀/朱砂强调）
  - **明亮系**：素瓷浅色（浅底清透）
- **系统启动项**：只读扫描 HKCU、HKLM Run 键、启动文件夹、任务计划程序
- **本工具自启**：一键把自身登记为登录时自启动（静默驻留托盘）
- **导入 / 导出**：整套任务配置以 JSON 备份与恢复
- **单实例**：重复启动只会聚焦已有窗口，不会开多个实例
- 无边框自定义窗口，含最小化 / 关闭按钮；三套主题随时切换

## 使用

安装或直接运行便携版即可：

```
山海启明-1.1.0-x64-setup.exe      # 安装版（可选安装目录、创建桌面快捷方式）
山海启明-1.1.0-x64-portable.exe   # 便携版
```

添加自启动项的步骤：

1. 点左侧「我的任务」→「添加任务」
2. 选择目标文件（`.py` / `.bat` / `.cmd` / `.ps1` / `.vbs` / `.js` / `.exe` 均可）
3. 选触发时机（登录时 / 开机 / 启动文件夹 / 计划任务），按需设置延迟分钟数
4. 保存后卡片上会实时显示 `运行中` / `已启动` / `启动失败` 徽标

## 开发

```bash
npm install
npm run dev     # vite 开发服务器
npm run build   # 构建渲染层 + 编译主进程
npm start       # 运行已构建版本
npm run dist    # 打包 nsis 安装包 + portable 单文件
```

> 网络受限时可设置镜像：
> `set ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/`
> `set ELECTRON_BUILDER_BINARIES_MIRROR=https://npmmirror.com/mirrors/electron-builder-binaries/`

## 测试

```bash
npm run build
node scripts/smoke.js              # 真实写入/清理注册表、启动文件夹、计划任务
node scripts/cleanup-check.js      # 确认测试未在系统中残留条目
node scripts/verify-runtime.js     # 验证启动方式 / 单实例 / 静默驻留行为
node scripts/verify-runner.js      # 验证 Python 探测 / 状态流转 / 错误日志
node scripts/verify-run-task-window.js # 验证 --run-task 模式不弹 cmd 窗口
node scripts/verify-packaged.js    # 验证打包产物 exe 实跑 Python 脚本
node scripts/publish-release.js    # 把 release-new 的产物归位到 release\
node scripts/verify-reg-encoding.js # 验证注册表/计划任务中文不乱码
node scripts/bench.js            # 性能基准测试
npx electron scripts/verify-themes.js # 验证三套主题真实生效 + WCAG 对比度达标
```

## 界面配色

三套主题定义在 `src/styles.css`（由 `scripts/build-themes.js` 生成）：

| 主题 | 标识 | 说明 |
|---|---|---|
| 玄夜 | `dark` | 深蓝夜色，默认主题 |
| 暖色系 | `warm` | 朱炉暖调：深褐底 + 琥珀/朱砂强调 |
| 明亮系 | `light` | 素瓷浅色：浅底清透 |

- 切换方式：`document.documentElement.dataset.theme = 'warm' | 'light' | 'dark'`
- 选择持久化在 `%APPDATA%\ShanhaiQiming\theme.txt`（主进程）+ localStorage（渲染层兜底）
- 主进程按主题同步 `BrowserWindow.backgroundColor`，明亮系下不会出现闪黑

> 改配色请改 `scripts/build-themes.js` 里的 `THEMES` 定义，再执行 `node scripts/build-themes.js` 重新生成，
> 不要直接手改 `styles.css` 的主题块（会被覆盖）。
> 所有颜色必须使用 CSS 变量，禁止硬编码色值，否则换肤会失效。
> 新增变量时同步更新三套主题，脚本会自动校验是否有主题漏定义。

## 系统命令输出编码（重要）

Windows 的 `reg.exe` / `schtasks.exe` / `where.exe` 输出使用**当前系统的 ANSI 代码页**
（中文 Windows = 936 / GBK），而 Node 默认按 UTF-8 解码 → **中文全部乱码**。

统一处理方式：`electron/sysenc.ts` 提供 `decodeSystem(buf)`，按系统代码页解码。
调用系统命令时用 `execSys()`（`electron/autostart.ts`）或 `encoding: 'buffer'`，
**不要**直接用默认的 utf8 解码。

```bash
node scripts/verify-reg-encoding.js  # 真写一个含中文的注册表项 → 扫描 → 检查无乱码
```

## 退出行为与自启动的关系

关闭程序**不会影响任何已配置的自启动条目**——它们写在系统里（注册表 / 启动文件夹 / 任务计划），与本程序是否运行无关。任务清单也会即时落盘到 `tasks.json`。

两种启动方式行为不同：

| 启动方式 | 点 X 的结果 |
|---|---|
| 用户手动双击启动 | 彻底退出进程，不再驻留 |
| 开机自启（带 `--hidden`） | 隐藏窗口、静默驻留托盘；右键托盘图标可「打开主界面」或「退出」 |

自启条目只写入 `HKCU\...\Run` 一处，值为 `"<exe路径>" --hidden`。再次双击程序会唤出已驻留的窗口（单实例锁）。

## 运行机制：统一运行器

所有自启动项（注册表 / 启动文件夹 / 计划任务）写入的值统一为：

```
"<山海启明.exe 路径>" --run-task <任务ID>
```

触发后本工具以**运行器模式**启动：不申请单实例锁、不创建窗口与托盘，只在后台拉起目标进程并记录状态。

| 文件类型 | 实际执行 |
|---|---|
| `.py` | 探测到的 Python 解释器（优先 `pythonw.exe`）+ 脚本路径 |
| `.bat` / `.cmd` | `cmd.exe /c <脚本>`（`windowsHide` 无窗口） |
| `.ps1` | `powershell.exe -WindowStyle Hidden -File <脚本>` |
| `.vbs` | `wscript.exe <脚本>` |
| `.js` / `.mjs` | `node.exe <脚本>` |
| 其他 | 直接执行目标程序 |

所有子进程均以 `windowsHide: true`（`CREATE_NO_WINDOW`）启动，**不会弹出黑色控制台窗口**。

## 状态与日志

- 状态文件：`%APPDATA%\ShanhaiQiming\status-<任务ID>.json`
- 日志文件：`%APPDATA%\ShanhaiQiming\logs\<任务ID>.log`

状态取值：`idle`（未运行）、`running`（运行中）、`success`（已启动）、`failed`（启动失败）。

界面每 2.5 秒轮询一次状态。若状态为 `running` 但进程实际已消失（崩溃 / 被杀），会被自动修正为 `failed` 并给出原因，避免界面长期误显示「运行中」。

## 注意事项

- 「开机 / 所有用户」模式写入 `HKLM`，需要 UAC 管理员授权，会弹出提权确认框。
- 「计划任务」在部分受管控的机器上会被系统策略拒绝（`拒绝访问`）。此时工具自动降级为「登录时」运行，并在卡片上以黄色提示标明原因。
- 「启动文件夹」方式的用户可在 `Win+R` 输入 `shell:startup` 自行管理快捷方式。
- 未做代码签名，Windows 可能显示 SmartScreen 提示。

## 数据存放

- 任务配置：`%APPDATA%\ShanhaiQiming\tasks.json`
- 运行状态：`%APPDATA%\ShanhaiQiming\status-<任务ID>.json`
- 运行日志：`%APPDATA%\ShanhaiQiming\logs\<任务ID>.log`

> 旧版本（AutostartManager）的任务配置会在首次启动时自动迁移到新目录。

## 贡献

欢迎提交 Issue 与 Pull Request。开发约定与踩坑记录见 [AGENTS.md](AGENTS.md)，
贡献流程详见 [CONTRIBUTING.md](CONTRIBUTING.md)。

## 致谢

- [Electron](https://electronjs.org) —— 跨平台桌面框架
- [React](https://react.dev) + [Vite](https://vitejs.dev) —— 渲染层
- [electron-builder](https://www.electron.build) —— 打包与分发

## License

[MIT](LICENSE) © luopengyu1006
