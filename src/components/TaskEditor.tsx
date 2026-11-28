import { useEffect, useState } from 'react'
import type { AutoTask } from '../types'
import { TRIGGER_LABEL } from '../types'
import { getApi } from '../api'
import Switch from './Switch'

const api = getApi()

const blank: AutoTask = {
  id: '',
  name: '',
  target: '',
  args: '',
  workDir: '',
  pythonPath: '',
  trigger: 'logon',
  scope: 'user',
  delayMin: 5,
  delayed: false,
  enabled: true,
  createdAt: Date.now(),
}

export default function TaskEditor({
  task,
  busy,
  onClose,
  onSave,
  onDelete,
}: {
  task: AutoTask | null
  busy: boolean
  onClose: () => void
  onSave: (t: AutoTask) => void
  onDelete: (id: string) => void
}) {
  const [form, setForm] = useState<AutoTask>(task ?? blank)
  const [missing, setMissing] = useState<string | null>(null)
  const [preview, setPreview] = useState<{
    exists: boolean
    isPython: boolean
    python: string | null
    plan: string
  } | null>(null)

  useEffect(() => {
    setForm(task ?? blank)
    setMissing(null)
  }, [task])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const set = <K extends keyof AutoTask>(k: K, v: AutoTask[K]) =>
    setForm((f) => ({ ...f, [k]: v }))

  const pickTarget = async () => {
    const p = await api.pickFile()
    if (p) {
      set('target', p)
      if (!form.name) set('name', p.split(/[\\/]/).pop() || '任务')
    }
  }

  const pickPython = async () => {
    const p = await api.pickFile()
    if (p) set('pythonPath', p)
  }

  /** 目标/参数变化时刷新预检信息（是否存在、Python 解释器、最终命令） */
  useEffect(() => {
    let alive = true
    if (!form.target) {
      setPreview(null)
      return
    }
    const timer = setTimeout(async () => {
      try {
        const r = await api.inspect(form)
        if (alive) setPreview(r)
      } catch {
        if (alive) setPreview(null)
      }
    }, 250)
    return () => {
      alive = false
      clearTimeout(timer)
    }
  }, [form.target, form.args, form.pythonPath, form.workDir])

  const pickDir = async () => {
    const p = await api.pickDir()
    if (p) set('workDir', p)
  }

  const submit = () => {
    if (!form.name.trim()) return setMissing('请填写任务名称')
    if (!form.target.trim()) return setMissing('请选择要启动的程序或脚本')
    onSave({
      ...form,
      name: form.name.trim(),
      target: form.target.trim(),
      workDir: form.workDir.trim(),
      args: form.args.trim(),
      delayed: form.trigger === 'scheduled' ? form.delayed : false,
    })
  }

  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true">
        <header className="modal-head">
          <div>
            <h3>{task ? '编辑任务' : '新建自启动任务'}</h3>
            <p>选择触发时机，保存后立即写入系统并生效</p>
          </div>
          <button className="icon-btn" onClick={onClose} title="关闭">
            ✕
          </button>
        </header>

        <div className="modal-body">
          <label className="field">
            <span className="field-label">任务名称</span>
            <input
              value={form.name}
              placeholder="例如：启动本地服务"
              onChange={(e) => set('name', e.target.value)}
              autoFocus
            />
          </label>

          <label className="field">
            <span className="field-label">目标程序 / 脚本</span>
            <div className="field-row">
              <input
                value={form.target}
                placeholder="D:\\scripts\\start.bat"
                onChange={(e) => set('target', e.target.value)}
              />
              <button className="btn ghost" onClick={pickTarget} type="button">
                浏览…
              </button>
            </div>
          </label>

          {/\.py$/i.test(form.target) && (
            <label className="field">
              <span className="field-label">Python 解释器（可选）</span>
              <div className="field-row">
                <input
                  value={form.pythonPath}
                  placeholder="留空自动探测（优先 pythonw.exe，其次 python.exe / py -3）"
                  onChange={(e) => set('pythonPath', e.target.value)}
                />
                <button className="btn ghost" onClick={pickPython} type="button">
                  浏览…
                </button>
              </div>
              <p className="field-hint">
                .py 脚本会以无窗口方式后台运行，不会弹出 cmd / Python 控制台窗口。
              </p>
            </label>
          )}

          {preview && (
            <div className="preview-box">
              <div className="preview-line">
                {preview.exists ? (
                  <span className="preview-ok">✓ 目标文件存在</span>
                ) : (
                  <span className="preview-bad">✖ 目标文件不存在，任务启动后将立即失败</span>
                )}
                {preview.isPython &&
                  (preview.python ? (
                    <span className="preview-ok">✓ 解释器：{preview.python}</span>
                  ) : (
                    <span className="preview-bad">
                      ✖ 未找到 Python 解释器，请手动指定
                    </span>
                  ))}
              </div>
              <div className="preview-cmd">实际执行：{preview.plan}</div>
            </div>
          )}

          <label className="field">
            <span className="field-label">启动参数（可选）</span>
            <input
              value={form.args}
              placeholder="--port 8080"
              onChange={(e) => set('args', e.target.value)}
            />
          </label>

          <label className="field">
            <span className="field-label">工作目录（可选）</span>
            <div className="field-row">
              <input
                value={form.workDir}
                placeholder="默认使用目标所在目录"
                onChange={(e) => set('workDir', e.target.value)}
              />
              <button className="btn ghost" onClick={pickDir} type="button">
                浏览…
              </button>
            </div>
          </label>

          <div className="field">
            <span className="field-label">触发时机</span>
            <div className="segmented">
              {(Object.keys(TRIGGER_LABEL) as AutoTask['trigger'][]).map((k) => (
                <button
                  key={k}
                  type="button"
                  className={form.trigger === k ? 'seg active' : 'seg'}
                  onClick={() => set('trigger', k)}
                >
                  {TRIGGER_LABEL[k]}
                </button>
              ))}
            </div>
            <p className="field-hint">
              {form.trigger === 'logon' && '当前用户登录时运行，无需管理员权限。'}
              {form.trigger === 'boot' && '系统启动阶段运行，写入 HKLM，需要管理员授权。'}
              {form.trigger === 'startup-folder' &&
                '在「启动」文件夹放置快捷方式，用户可见可自行管理。'}
              {form.trigger === 'scheduled' &&
                '通过任务计划程序登录后执行，可设置延迟时间。'}
            </p>
          </div>

          {form.trigger === 'boot' && (
            <div className="field">
              <span className="field-label">作用范围</span>
              <div className="segmented">
                <button
                  type="button"
                  className={form.scope === 'user' ? 'seg active' : 'seg'}
                  onClick={() => set('scope', 'user')}
                >
                  仅当前用户
                </button>
                <button
                  type="button"
                  className={form.scope === 'all' ? 'seg active' : 'seg'}
                  onClick={() => set('scope', 'all')}
                >
                  所有用户（管理员）
                </button>
              </div>
            </div>
          )}

          {form.trigger === 'scheduled' && (
            <div className="field">
              <span className="field-label">延迟启动</span>
              <div className="inline-row">
                <Switch
                  checked={form.delayed}
                  onChange={() => set('delayed', !form.delayed)}
                />
                <input
                  type="number"
                  min={1}
                  max={240}
                  value={form.delayMin}
                  disabled={!form.delayed}
                  onChange={(e) => set('delayMin', Number(e.target.value))}
                  className="num"
                />
                <span className="unit">分钟后</span>
              </div>
            </div>
          )}

          <div className="field">
            <span className="field-label">创建后立即启用</span>
            <div className="inline-row">
              <Switch checked={form.enabled} onChange={() => set('enabled', !form.enabled)} />
              <span className="unit">写入系统并生效</span>
            </div>
          </div>

          {missing && <div className="error-box">{missing}</div>}
        </div>

        <footer className="modal-foot">
          {task && (
            <button className="btn danger" onClick={() => onDelete(task.id)} type="button">
              删除任务
            </button>
          )}
          <div className="spacer" />
          <button className="btn ghost" onClick={onClose} type="button">
            取消
          </button>
          <button className="btn primary" onClick={submit} disabled={busy} type="button">
            {busy ? '保存中…' : '保存并应用'}
          </button>
        </footer>
      </div>
    </div>
  )
}
