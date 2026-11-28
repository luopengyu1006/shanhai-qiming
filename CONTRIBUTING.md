# 贡献指南

感谢你关注山海启明！本项目欢迎 Issue 与 Pull Request。

## 开发环境

- Node.js 18+
- Windows 10/11（本项目仅支持 Windows，涉及注册表 / 计划任务 / 启动文件夹）

```bash
git clone https://github.com/luopengyu1006/shanhai-qiming.git
cd shanhai-qiming
npm install
npm run dev
```

## 常用命令

| 命令 | 说明 |
|---|---|
| `npm run dev` | 启动 Vite 开发服务器 |
| `npm run build` | 构建渲染层 + 编译主进程（类型检查） |
| `npm start` | 运行已构建版本 |
| `npm run dist` | 打包 nsis 安装包 + portable 单文件 |
| `npm run icons` | 重新渲染图标并做像素级校验 |
| `npm run lint` | 仅做类型检查 |

## 提交前请务必跑验证

改动主进程（`electron/`）或渲染层（`src/`）后：

```bash
npm run build
node scripts/smoke.js               # 注册表 / 快捷方式 / 计划任务写入与清理
node scripts/cleanup-check.js       # 确认测试未在系统中残留
node scripts/verify-runner.js       # Python 探测 / 状态流转 / 错误日志
node scripts/verify-reg-encoding.js # 注册表中文不乱码
node scripts/bench.js               # 性能基准
```

这些脚本会**真实写入**注册表与启动文件夹，跑完务必执行 `cleanup-check.js` 确认已清理。

## 项目约定（务必阅读）

完整的开发约定与踩坑记录见 [AGENTS.md](AGENTS.md)，几条最容易踩的：

1. **禁止硬编码颜色值** —— 所有颜色必须用 CSS 变量，否则换肤失效。
   改配色请改 `scripts/build-themes.js` 的 `THEMES`，再跑 `node scripts/build-themes.js` 重新生成，
   **不要手改 `src/styles.css` 的主题块**（会被覆盖）。
2. **系统命令输出必须按系统 ANSI 代码页解码** —— `reg.exe` / `schtasks.exe` / `where.exe`
   输出的是 GBK（代码页 936），用 Node 默认 utf8 解码会中文乱码。
   统一用 `electron/sysenc.ts` 的 `decodeSystem(buf)`，调用时用 `encoding: 'buffer'`。
3. **`schtasks /query` 绝对不要不带 `/tn` 跑** —— 会遍历系统全部任务（本机 404 个），
   实测 4.8~25.6 秒。本工具任务名固定为 `ShanhaiQiming_<id>`，用 `/tn ShanhaiQiming_*` 按名查。
4. **不要用 PowerShell 探测系统代码页** —— `chcp` 只需 20~30ms，PowerShell 要 800~1500ms。

## 代码风格

- TypeScript 严格模式，不使用 `any` 兜底（确有必要时写明原因）
- 注释用中文，说明「为什么」而非「做了什么」
- 新增功能请同步更新 README

## 提交信息

建议使用中文描述，格式参考：

```
feat: 支持 .py 脚本自动探测解释器
fix: 明亮系下选中态白字压半透明渐变导致不可见
perf: 计划任务改按名查询，加载从 9s 降到 87ms
```

## 许可

提交贡献即表示你同意你的代码以 [MIT](LICENSE) 协议开源。
