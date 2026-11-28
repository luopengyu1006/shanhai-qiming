import type { SystemEntry } from '../types'
import { ORIGIN_LABEL } from '../types'

export default function SystemPanel({
  entries,
  appInfo,
  onRefresh,
}: {
  entries: SystemEntry[]
  appInfo: { version: string; exePath: string; startupFolder: string } | null
  onRefresh: () => void
}) {
  const groups = ['hkcu', 'hklm', 'startup-folder', 'scheduled', 'app-self'] as const

  return (
    <section className="panel">
      <header className="panel-head">
        <div>
          <h2>系统启动项</h2>
          <p>只读扫描注册表、启动文件夹与任务计划程序</p>
        </div>
        <button className="btn ghost" onClick={onRefresh}>
          ↻ 刷新
        </button>
      </header>

      {appInfo && (
        <div className="info-grid">
          <div className="info-item">
            <span>版本</span>
            <b>v{appInfo.version}</b>
          </div>
          <div className="info-item">
            <span>程序路径</span>
            <b title={appInfo.exePath}>{appInfo.exePath}</b>
          </div>
          <div className="info-item">
            <span>启动文件夹</span>
            <b title={appInfo.startupFolder}>{appInfo.startupFolder}</b>
          </div>
        </div>
      )}

      {entries.length === 0 && (
        <div className="empty">
          <div className="empty-art">
            <div className="empty-ring" />
            <div className="empty-icon">🔍</div>
          </div>
          <h3>未发现系统启动项</h3>
          <p>当前用户在注册表、启动文件夹与任务计划程序中均无自启动条目</p>
        </div>
      )}

      {groups.map((g) => {
        const list = entries.filter((e) => e.origin === g)
        if (list.length === 0) return null
        return (
          <div key={g} className="group">
            <div className="group-title">
              {ORIGIN_LABEL[g]} <em>{list.length}</em>
            </div>
            <div className="sys-list">
              {list.map((e, i) => (
                <div className="sys-row" key={`${g}-${e.name}-${i}`}>
                  <div className="sys-name">{e.name}</div>
                  <div className="sys-cmd" title={e.command}>
                    {e.command}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )
      })}
    </section>
  )
}
