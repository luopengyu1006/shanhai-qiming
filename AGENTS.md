# 项目约定（强制）

## 项目标识

- **名称**：山海启明（Shanhai Qiming）——「启明」为《山海经》意象中的晨星，天将亮、系统初启之时；与同系列「山海烛龙」同宗。
- **图标**：朱砂方印 + 铜金回纹框 + 居中「启」字，源文件 `build/icon-source.svg`，与 codeL 的「山海烛龙」图标同设计语言。
- **数据目录**：`%APPDATA%\ShanhaiQiming`（旧版 `AutostartManager` 目录会在首次启动时自动迁移）。

### 图标改动流程

```bash
npm run icons   # 渲染 build/icon.png + build/tray.png + src/assets/logo.png，并做像素级校验
```

- 渲染脚本：`scripts/render-icons.js`（用 Electron 的 Chromium + canvas 精确输出目标尺寸）。
- 像素校验：`scripts/check-icon-pixels.js`（解码 PNG，统计宣纸白笔画占比，确认汉字确实渲染出来了）。
- **踩过的坑**：
  - `capturePage()` 返回整页尺寸且受设备像素比影响（曾输出 1792×1598）→ 改用 canvas `drawImage` + `toDataURL` 才能精确得到 1024×1024。
  - 同一进程内创建第二个 `BrowserWindow` 时 `loadFile` 会 `ERR_FAILED` → 改为单窗口复用、逐张 `loadFile` 截图。
  - `data:text/html` + 内嵌 base64 SVG 过长会加载失败 → 改用临时 HTML 文件 + `loadFile`。
  - 托盘图标缩到 16×16 时汉字必然糊成一团 → 托盘单独用「日轮破晓」纹样，不放汉字。

## 主题与配色（强制）

- 三套主题（玄夜 / 暖色系 / 明亮系）定义在 `scripts/build-themes.js` 的 `THEMES` 中，
  由该脚本生成 `src/styles.css` 的主题块。**改配色改脚本，不要手改 styles.css**（会被覆盖）。
- **所有颜色必须用 CSS 变量，禁止硬编码色值** —— 否则换肤失效。
  新增颜色时：先用 `node scripts/extract-colors.js` 统计残留字面量，
  再在 `build-themes.js` 的三套主题中同步定义（脚本会自动校验漏定义）。
- 切换主题要同步处理 `BrowserWindow.backgroundColor`（`electron/main.ts` 的 `THEME_WINDOW_BG`），
  否则明亮系会闪黑。

```bash
node scripts/build-themes.js          # 重新生成主题块（自动校验变量覆盖，幂等可重跑）
npx electron scripts/verify-themes.js # 验证三套主题真实生效 + WCAG 对比度达标
npx electron scripts/check-sidebar-contrast.js # 逐元素测量侧边栏/主区文字对比度
```

- **改完配色必须跑 `check-sidebar-contrast.js`**：它会逐元素测量「实际渲染背景 + 前景色」的对比度，
  能抓出肉眼容易漏掉的组合（如亮色主题下选中态白字压半透明浅色渐变 → 1.01:1 完全隐形）。
- 亮色主题的两个高频坑：
  - 选中态背景是**半透明渐变**，不能用 `--on-accent`（白字）→ 单独用 `--nav-active-fg` 变量；
  - 灰字类变量（`--muted` / `--muted-dim` / `--text-3`）在白底上要 ≥ 4.5:1，深色主题的值直接搬过去会不够。

## 系统命令输出编码（强制）

- `reg.exe` / `schtasks.exe` / `where.exe` 的输出是**系统 ANSI 代码页**（中文 Windows = 936/GBK），
  用 Node 默认的 utf8 解码 → **中文乱码**。
- 统一走 `electron/sysenc.ts` 的 `decodeSystem(buf)`：
  - `electron/autostart.ts` → 用 `execSys()`（内部 `encoding: 'buffer'`）
  - `electron/runner.ts` 的 `whichSync()` → 用 `encoding: 'buffer'` + `decodeSystem()`
- **新增系统命令调用时必须用 buffer 编码 + `decodeSystem()`**，不要直接用 utf8。

```bash
node scripts/verify-reg-encoding.js  # 真写含中文的注册表项 → 扫描 → 确认无乱码
```

## 性能（强制）

- **`schtasks /query` 绝对不要不带 `/tn` 跑** —— 会遍历系统全部任务（本机 404 个），
  实测 **4.8~25.6 秒**。本工具的计划任务名固定为 `ShanhaiQiming_<id>`，
  必须用 `/tn ShanhaiQiming_*` 按名查（实测 24~30ms，快 60~160 倍）。
- **不要用 PowerShell 探测系统代码页** —— `chcp` 只需 20~30ms，PowerShell 要 800~1500ms。
  （`electron/sysenc.ts` 已改用 `chcp`，PowerShell 仅作兜底）
- 注册表查询加了 2 秒 TTL 缓存（`regCache`）；**写/删后必须调 `invalidateRegCache()`**。
  用户手动点「刷新」时走 `scanSystemEntries(true)` 绕过缓存，否则看不到最新值。
- 任务列表有内存缓存（`electron/store.ts` 的 `cache`），`saveTasks()` 时同步更新。

```bash
node scripts/bench.js   # 基准测试：定位性能瓶颈
```

当前实测（本机）：

| 环节 | 优化前 | 优化后 |
|---|---|---|
| `scanSystemEntries()` | 9047 ms | **87 ms** |
| `systemEncoding()` 首次 | 780 ms | 44 ms |
| `loadTasks()` | 2 ms | 0 ms（缓存） |
| 进程 rss | 93.2 MB | **45.0 MB** |
| 进程 heapUsed | 16.6 MB | **5.1 MB** |

## 交付即打包（重要）

**功能改完后必须直接产出可用的安装包，不要停下来问用户要不要打包。**

- 改完代码 → 立即执行 `npm run dist`，产出：
  - `release\山海启明-<version>-x64-setup.exe`（安装版）
  - `release\山海启明-<version>-x64-portable.exe`（便携版）
- 打包是交付的一部分，不是可选项。汇报结果时**必须给出产物的实际路径**。
- 若打包失败，自行排查并修复（常见原因见下），修好再打包；实在无法解决才向用户说明。

### 打包常见坑（均已实际踩过）

1. **`env TARGET_FLAVOR is not defined`** → 不要在 `artifactName` 里用 `${env.XXX}`，
   那要求构建前额外设环境变量。改为固定名字。

2. **`configuration.win.target[0] has an unknown property 'artifactName'`**
   → electron-builder 25.x **不允许**在 `win.target[]` 内嵌 `artifactName`。
   正确写法是分两个配置段：
   ```json
   "nsis":     { "artifactName": "${productName}-${version}-${arch}-setup.${ext}" },
   "portable": { "artifactName": "${productName}-${version}-${arch}-portable.${ext}" }
   ```

3. **`app.asar` 被占用** → `release\win-unpacked\resources\app.asar` 删除时报
   `The process cannot access the file because it is being used by another process`。
   多为残留的 `app-builder.exe` / `electron.exe` 进程，或安全软件正在扫描该文件。
   处理：
   ```cmd
   powershell -NoProfile -Command "Get-Process app-builder,electron,山海启明 -ErrorAction SilentlyContinue | Stop-Process -Force"
   ```
   若仍被占用（第三方杀软扫描），**换全新输出目录构建，再归位**：
   ```cmd
   npx electron-builder --win nsis portable --config.directories.output=release-new
   node scripts/publish-release.js   # 把 release-new 的 exe/blockmap 复制回 release\
   ```

4. **打包耗时长**（解压 Electron 运行时 + nsis 压缩可能超过 10 分钟）→ 用 `terminal_create`
   后台跑并读日志，不要用短超时的前台命令（前台命令会超时但后台进程其实还活着）。

5. **打包前先 `npm run build`** → `npm run dist` 已包含该步骤。

6. **cmd 里的 `copy` 带引号路径易被吞掉** → 复制产物用 Node 脚本（`scripts/publish-release.js`），
   不要用 `copy /Y "..."` 这种写法。

## 验证纪律

改动主进程（`electron/`）或渲染层（`src/`）后：

```bash
npm run build                        # 类型检查 + 构建，必须通过
node scripts/verify-runner.js        # Python 探测 / 状态流转 / 错误日志
node scripts/verify-run-task-window.js # --run-task 模式不弹 cmd 窗口
node scripts/smoke.js                # 注册表 / 快捷方式 / 计划任务写入与清理
```

打包后额外验证产物本身可用（不能只看编译通过）：

```bash
node scripts/verify-packaged.js      # 用打包出的 exe 实跑 Python 脚本 + 查 asar 内容
```

验证脚本会真实写注册表与启动文件夹，跑完务必确认已清理干净（`scripts/cleanup-check.js`）。
