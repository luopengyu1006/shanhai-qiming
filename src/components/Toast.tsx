export default function Toast({ items }: { items: { id: number; text: string; kind: 'ok' | 'err' }[] }) {
  return (
    <div className="toasts">
      {items.map((t) => (
        <div key={t.id} className={t.kind === 'ok' ? 'toast' : 'toast err'}>
          <span className="toast-icon">{t.kind === 'ok' ? '✓' : '!'}</span>
          {t.text}
        </div>
      ))}
    </div>
  )
}
