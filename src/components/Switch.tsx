export default function Switch({
  checked,
  onChange,
  disabled,
}: {
  checked: boolean
  onChange: () => void
  disabled?: boolean
}) {
  return (
    <button
      className={checked ? 'switch on' : 'switch'}
      onClick={onChange}
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      type="button"
    >
      <span className="knob" />
    </button>
  )
}
