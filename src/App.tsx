import { useCallback, useEffect, useMemo, useState } from 'react'
import type { AutoTask, SystemEntry, TaskStatus } from './types'
import { TRIGGER_LABEL } from './types'
import { getApi } from './api'
import TaskEditor from './components/TaskEditor'
import SystemPanel from './components/SystemPanel'
import TitleBar from './components/TitleBar'
import Toast from './components/Toast'
import Switch from './components/Switch'
import logo from './assets/logo-ui.png'
import { THEMES, applyTheme, loadTheme, saveTheme, DEFAULT_THEME } from './theme'
import type { ThemeKey } from './theme'

interface ToastMsg {
  id: number
  text: string
  kind: 'ok' | 'err'
}

const api = getApi()

export default function App() {
  const [tasks, setTasks] = useState<AutoTask[]>([])
  const [system, setSystem] = useState<SystemEntry[]>([])
  const [selfOn, setSelfOn] = useState(false)
  const [appInfo, setAppInfo] = useState<{
    version: string
    exePath: string
    startupFolder: string
  } | null>(null)
  const [tab, setTab] = useState<'tasks' | 'system'>('tasks')
  const [editing, setEditing] = useState<AutoTask | 'new' | null>(null)
  const [toasts, setToasts] = useState<ToastMsg[]>([])
  const [busy, setBusy] = useState(false)
  const [theme, setTheme] = useState<ThemeKey>(DEFAULT_THEME)
  const [statuses, setStatuses] = useState<Record<string, TaskStatus>>({})
  const [logView, setLogView] = useState<{
    id: string
    name: string
    text: string
    path: string
    status: TaskStatus
  } | null>(null)

  const notify = useCallback((text: string, kind: 'ok' | 'err' = 'ok') => {
    const id = Date.now() + Math.random()
    setToasts((t) => [...t, { id, text, kind }])
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3200)
  }, [])

  const refresh = useCallback(
    async (fresh = false) => {
      const [t, s, self, info] = await Promise.all([
        api.listTasks(),
        api.scanSystem(fresh),
        api.selfStatus(),
        api.appInfo(),
      ])
      setTasks(t)
      setSystem(s)
      setSelfOn(self)
      setAppInfo(info)
    },
    [],
  )

  useEffect(() => {
    refresh().catch((e: any) => notify(`加载失败：${e.message}`, 'err'))
  }, [refresh, notify])

  /** 恢复上次选择的主题（主进程为准，localStorage 兜底） */
  useEffect(() => {
    let alive = true
    const init = async () => {
      let key: ThemeKey = loadTheme()
      try {
        const r = await api.themeGet()
        if (r === 'dark' || r === 'warm' || r === 'light') key = r
      } catch {
        /* 用 localStorage 的值 */
      }
      if (!alive) return
      applyTheme(key)
      saveTheme(key)
      setTheme(key)
    }
    init()
    return () => {
      alive = false
    }
  }, [])

  const onTheme = useCallback(
    async (k: ThemeKey) => {
      applyTheme(k)
      saveTheme(k)
      setTheme(k)
      try {
        await api.themeSet(k)
      } catch {
        /* 主进程写盘失败不影响本次显示 */
      }
    },
    [],
  )

  /** 轮询运行状态（2.5s 一次），让「运行中 / 失败」标记实时更新 */
  const pollStatus = useCallback(async () => {
    try {
      const list = await api.statuses()
      const map: Record<string, TaskStatus> = {}
      for (const s of list) map[s.id] = s
      setStatuses(map)
    } catch {
      /* 忽略轮询错误 */
    }
  }, [])

  useEffect(() => {
    pollStatus()
    let timer = setInterval(pollStatus, 2500)

    // 窗口隐藏（最小化 / 切到托盘）时暂停轮询，减少无谓的 IPC 与 CPU 占用
    const onVisibility = () => {
      if (document.hidden) {
        clearInterval(timer)
        timer = setInterval(pollStatus, 10000) as unknown as ReturnType<typeof setInterval>
      } else {
        clearInterval(timer)
        timer = setInterval(pollStatus, 2500)
        pollStatus()
      }
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [pollStatus])

  const statusOf = useCallback(
    (id: string): TaskStatus => statuses[id] ?? { id, state: 'idle' },
    [statuses],
  )

  const openLog = useCallback(
    async (task: AutoTask) => {
      try {
        const r = await api.taskLog(task.id)
        setLogView({ id: task.id, name: task.name, text: r.text, path: r.path, status: r.status })
      } catch (e: any) {
        notify(`读取日志失败：${e.message}`, 'err')
      }
    },
    [notify],
  )

  const runNow = useCallback(
    async (task: AutoTask) => {
      try {
        const s = await api.runTask(task.id)
        notify(
          s.state === 'failed'
            ? `启动失败：${s.error ?? '未知错误'}`
            : `已在后台启动「${task.name}」`,
          s.state === 'failed' ? 'err' : 'ok',
        )
        pollStatus()
        setTimeout(pollStatus, 800)
      } catch (e: any) {
        notify(`启动失败：${e.message}`, 'err')
      }
    },
    [notify, pollStatus],
  )

  const stats = useMemo(() => {
    const total = tasks.length
    const enabled = tasks.filter((t) => t.enabled).length
    return { total, enabled, off: total - enabled }
  }, [tasks])

  const onToggleSelf = async (on: boolean) => {
    try {
      await api.selfToggle(on)
      setSelfOn(on)
      notify(on ? '已加入开机自启动' : '已从开机自启动移除')
      refresh()
    } catch (e: any) {
      notify(`操作失败：${e.message}`, 'err')
    }
  }

  const onToggleTask = async (id: string) => {
    try {
      await api.toggleTask(id)
      notify('已更新')
      refresh()
    } catch (e: any) {
      notify(`操作失败：${e.message}`, 'err')
    }
  }

  const onDeleteTask = async (id: string) => {
    try {
      await api.deleteTask(id)
      notify('任务已删除')
      setEditing(null)
      refresh()
    } catch (e: any) {
      notify(`删除失败：${e.message}`, 'err')
    }
  }

  const onSaveTask = async (task: AutoTask, isNew: boolean) => {
    setBusy(true)
    try {
      if (isNew) await api.createTask(task)
      else await api.updateTask(task)
      notify(isNew ? '任务已创建并生效' : '任务已保存')
      setEditing(null)
      refresh()
    } catch (e: any) {
      notify(`保存失败：${e.message}`, 'err')
    } finally {
      setBusy(false)
    }
  }

  const onExport = async () => {
    const file = await api.exportJson(JSON.stringify(tasks, null, 2))
    if (file) notify(`已导出到 ${file}`)
  }

  const onImport = async () => {
    const raw = await api.importJson()
    if (!raw) return
    try {
      const arr = JSON.parse(raw)
      if (!Array.isArray(arr)) throw new Error('文件格式不正确')
      await api.saveTasks(arr)
      notify(`已导入 ${arr.length} 条任务`)
      refresh()
    } catch (e: any) {
      notify(`导入失败：${e.message}`, 'err')
    }
  }

  return (
    <div className="app">
      <TitleBar version={appInfo?.version} />

      <div className="app-body">
        <aside className="sidebar">
          <div className="brand">
            <img className="brand-logo" src={logo} alt="山海启明" />
            <div className="brand-text">
              <div className="brand-title">山海启明</div>
              <div className="brand-sub">Shanhai Qiming</div>
            </div>
          </div>

          <nav className="nav">
            <button
              className={tab === 'tasks' ? 'nav-item active' : 'nav-item'}
              onClick={() => setTab('tasks')}
            >
              {classIcon('tasks')}
              <span className="nav-text">我的任务</span>
              <em>{stats.total}</em>
            </button>
            <button
              className={tab === 'system' ? 'nav-item active' : 'nav-item'}
              onClick={() => setTab('system')}
            >
              {classIcon('system')}
              <span className="nav-text">系统启动项</span>
              <em>{system.length}</em>
            </button>
          </nav>

          <div className="stats">
            <div className="stat">
              <span className="stat-num">{stats.enabled}</span>
              <span className="stat-label">运行中</span>
            </div>
            <div className="stat">
              <span className="stat-num dim">{stats.off}</span>
              <span className="stat-label">已停用</span>
            </div>
          </div>

          <div className="self-card">
            <div className="self-head">
              <span className="self-title">本工具开机自启</span>
              <Switch checked={selfOn} onChange={() => onToggleSelf(!selfOn)} />
            </div>
            <p className="self-hint">在系统登录时自动打开本窗口</p>
          </div>

          <div className="theme-picker">
            <div className="theme-picker-title">界面配色</div>
            <div className="theme-list">
              {THEMES.map((t) => (
                <button
                  key={t.key}
                  type="button"
                  className={theme === t.key ? 'theme-item active' : 'theme-item'}
                  onClick={() => onTheme(t.key)}
                  title={t.hint}
                >
                  <span className="theme-swatch">
                    <i style={{ background: t.swatch[0] }} />
                    <i style={{ background: t.swatch[1] }} />
                    <i style={{ background: t.swatch[2] }} />
                  </span>
                  <span className="theme-label">{t.label}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="sidebar-foot">
            <button className="link-btn" onClick={onImport}>
              <span className="link-ico">↓</span> 导入
            </button>
            <button className="link-btn" onClick={onExport}>
              <span className="link-ico">↑</span> 导出
            </button>
          </div>
        </aside>

        <main className="main">
          {tab === 'tasks' ? (
            <section className="panel">
              <header className="panel-head">
                <div className="panel-head-text">
                  <h2>我的自启动任务</h2>
                  <p>配置脚本或程序，随系统自动运行</p>
                </div>
                <button className="btn primary" onClick={() => setEditing('new')}>
                  <span className="btn-ico">＋</span> 新建任务
                </button>
              </header>

              {tasks.length === 0 ? (
                <div className="empty">
                  <div className="empty-art">
                    <div className="empty-ring" />
                    <div className="empty-icon">🗂️</div>
                  </div>
                  <h3>还没有配置任何任务</h3>
                  <p>把 .bat / .ps1 / .exe 登记为开机自启动，配置一次，长期生效</p>
                  <button className="btn primary lg" onClick={() => setEditing('new')}>
                    <span className="btn-ico">＋</span> 新建任务
                  </button>
                </div>
              ) : (
                <div className="cards">
                  {tasks.map((t) => {
                    const st = statusOf(t.id)
                    const state = t.enabled ? st.state : 'idle'
                    return (
                      <article
                        key={t.id}
                        className={`card ${t.enabled ? '' : 'off'} state-${state}`}
                      >
                        <div className="card-status" />
                        <div className="card-main">
                          <div className="card-title">
                            <span className="card-name">{t.name}</span>
                            <span className={`tag tag-${t.trigger}`}>
                              {TRIGGER_LABEL[t.trigger]}
                            </span>
                            {isPy(t.target) && <span className="tag tag-py">Python</span>}
                            {t.trigger === 'boot' && t.scope === 'all' && (
                              <span className="tag tag-sys">需管理员</span>
                            )}
                            {t.trigger === 'scheduled' && t.delayed && (
                              <span className="tag tag-delay">延迟 {t.delayMin} 分钟</span>
                            )}
                            <StatusBadge state={state} enabled={t.enabled} />
                          </div>
                          <div className="card-cmd" title={t.target + ' ' + t.args}>
                            <span className="card-path">{t.target}</span>
                            {t.args && <span className="card-args">{t.args}</span>}
                          </div>
                          {st.error && state === 'failed' && (
                            <div className="card-error">
                              <span className="card-error-ico">✖</span>
                              <span className="card-error-text">{st.error}</span>
                              <button
                                className="link-mini"
                                onClick={() => openLog(t)}
                                type="button"
                              >
                                查看日志
                              </button>
                            </div>
                          )}
                          {t.note && <div className="card-note">⚠ {t.note}</div>}
                        </div>
                        <div className="card-actions">
                          <button
                            className="icon-btn"
                            title="立即在后台运行一次"
                            onClick={() => runNow(t)}
                          >
                            ▶
                          </button>
                          <button
                            className="icon-btn"
                            title="查看日志"
                            onClick={() => openLog(t)}
                          >
                            ▤
                          </button>
                          <Switch
                            checked={t.enabled}
                            onChange={() => onToggleTask(t.id)}
                          />
                          <button className="icon-btn" title="编辑" onClick={() => setEditing(t)}>
                            ✎
                          </button>
                          <button
                            className="icon-btn danger"
                            title="删除"
                            onClick={() => onDeleteTask(t.id)}
                          >
                            ✕
                          </button>
                        </div>
                      </article>
                    )
                  })}
                </div>
              )}
            </section>
          ) : (
            <SystemPanel
              entries={system}
              appInfo={appInfo}
              onRefresh={() => refresh(true)}
            />
          )}
        </main>
      </div>

      {editing && (
        <TaskEditor
          task={editing === 'new' ? null : editing}
          busy={busy}
          onClose={() => setEditing(null)}
          onSave={(t) => onSaveTask(t, editing === 'new')}
          onDelete={onDeleteTask}
        />
      )}

      {logView && (
        <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && setLogView(null)}>
          <div className="modal log-modal" role="dialog" aria-modal="true">
            <header className="modal-head">
              <div>
                <h3>运行日志 · {logView.name}</h3>
                <p className="modal-sub">
                  <StatusBadge
                    state={logView.status.state}
                    enabled={logView.status.state !== 'idle'}
                  />
                  {logView.status.cmd && <code className="log-cmd">{logView.status.cmd}</code>}
                </p>
              </div>
              <button className="btn ghost" onClick={() => setLogView(null)} type="button">
                关闭
              </button>
            </header>
            <div className="log-body">
              {logView.status.error && (
                <div className="error-box log-error">✖ {logView.status.error}</div>
              )}
              {logView.text ? (
                <pre className="log-pre">{logView.text}</pre>
              ) : (
                <p className="log-empty">暂无日志内容。任务启动后，输出与错误信息会自动记录在这里。</p>
              )}
            </div>
            <footer className="modal-foot">
              <span className="log-path" title={logView.path}>
                日志文件：{logView.path || '—'}
              </span>
              <div className="spacer" />
              <button className="btn ghost" onClick={() => api.openLogDir()} type="button">
                打开日志目录
              </button>
              <button className="btn primary" onClick={() => setLogView(null)} type="button">
                知道了
              </button>
            </footer>
          </div>
        </div>
      )}

      <Toast items={toasts} />
    </div>
  )
}

function isPy(p: string): boolean {
  return /\.py$/i.test(p)
}

/** 状态徽标：运行中 / 已启动 / 启动失败 / 未启动 —— 颜色与文字都很明显 */
function StatusBadge({ state, enabled }: { state: string; enabled: boolean }) {
  if (!enabled) {
    return <span className="status-badge status-off">已停用</span>
  }
  switch (state) {
    case 'running':
      return (
        <span className="status-badge status-running">
          <i className="status-dot" /> 运行中
        </span>
      )
    case 'success':
      return (
        <span className="status-badge status-success">
          <i className="status-dot" /> 已启动
        </span>
      )
    case 'failed':
      return (
        <span className="status-badge status-failed">
          <i className="status-dot" /> 启动失败
        </span>
      )
    default:
      return <span className="status-badge status-idle">未运行</span>
  }
}

function classIcon(kind: 'tasks' | 'system') {
  return (
    <span className={`nav-ico nav-ico-${kind}`}>
      {kind === 'tasks' ? (
        <svg viewBox="0 0 16 16" width="15" height="15" fill="none">
          <rect x="2" y="2.5" width="12" height="11" rx="2" stroke="currentColor" strokeWidth="1.4" />
          <path d="M5 6h6M5 9h6M5 12h3.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
        </svg>
      ) : (
        <svg viewBox="0 0 16 16" width="15" height="15" fill="none">
          <rect x="1.5" y="2.5" width="13" height="9" rx="1.6" stroke="currentColor" strokeWidth="1.4" />
          <path d="M5.5 14h5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
        </svg>
      )}
    </span>
  )
}
