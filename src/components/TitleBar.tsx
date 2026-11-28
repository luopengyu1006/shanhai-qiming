import { getApi } from '../api'

const api = getApi()

export default function TitleBar({ version }: { version?: string }) {
  return (
    <header className="titlebar">
      <div className="tb-left">
        <span className="tb-dot r" />
        <span className="tb-dot y" />
        <span className="tb-dot g" />
      </div>
      <div className="tb-title">山海启明 · 开机自启动管理器</div>
      <div className="tb-right">
        {version && <span className="tb-ver">v{version}</span>}
        <button className="tb-btn" title="最小化" onClick={() => api?.minimize?.()}>
          ─
        </button>
        <button className="tb-btn" title="关闭" onClick={() => api?.close?.()}>
          ✕
        </button>
      </div>
    </header>
  )
}
