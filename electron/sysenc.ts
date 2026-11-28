/**
 * Windows 系统编码处理
 * ------------------------------------------------------------
 * `reg.exe` / `schtasks.exe` / `where.exe` 等系统命令的输出使用
 * **当前系统的 ANSI 代码页**（中文 Windows = 936 / GBK），
 * 而 Node 默认按 UTF-8 解码 → 中文全部变成替换字符（乱码）。
 *
 * 解决：读取系统 ANSI 代码页，用对应的 TextDecoder 解码。
 */
import { execFileSync } from 'node:child_process'

/** 常见 ANSI 代码页 → TextDecoder 编码名 */
const CP_MAP: Record<number, string> = {
  65001: 'utf-8',
  936: 'gbk',
  950: 'big5',
  932: 'shift_jis',
  949: 'euc-kr',
  1252: 'windows-1252',
  1251: 'windows-1251',
  1250: 'windows-1250',
  1253: 'windows-1253',
  1254: 'windows-1254',
  1255: 'windows-1255',
  1256: 'windows-1256',
  1257: 'windows-1257',
  1258: 'windows-1258',
}

let cached: string | null = null

/**
 * 取当前系统的 ANSI 代码页对应的编码名。
 * 查一次即缓存。
 *
 * 用 `chcp` 而非 PowerShell：
 *   chcp        ≈ 20~30 ms
 *   PowerShell  ≈ 800~1500 ms（进程启动开销大）
 * chcp 的输出本身是系统 ANSI 编码，用 latin1 读原始字节再抽数字即可。
 */
export function systemEncoding(): string {
  if (cached) return cached
  cached = 'utf-8'

  // 1) 首选 chcp（快）
  try {
    const out = execFileSync('chcp', { encoding: 'latin1', windowsHide: true, timeout: 5000 })
    const m = out.match(/(\d{3,5})/)
    const cp = m ? parseInt(m[1], 10) : 0
    if (cp && CP_MAP[cp]) {
      cached = CP_MAP[cp]
      return cached
    }
  } catch {
    /* chcp 不可用 → 走 PowerShell */
  }

  // 2) 兜底：PowerShell
  try {
    const out = execFileSync(
      'powershell',
      ['-NoProfile', '-NonInteractive', '-Command', '[Text.Encoding]::Default.CodePage'],
      { encoding: 'utf8', windowsHide: true, timeout: 8000 },
    )
    const cp = parseInt(out.trim(), 10)
    if (cp && CP_MAP[cp]) cached = CP_MAP[cp]
  } catch {
    /* 取不到 → 保持 utf-8，后面还有启发式兜底 */
  }
  return cached
}

/**
 * 用系统代码页解码系统命令的输出。
 * 若 UTF-8 解码出现替换字符且系统编码不可用，则退回 GBK 猜测。
 */
export function decodeSystem(buf: Buffer): string {
  const enc = systemEncoding()
  if (enc === 'utf-8') {
    const utf8 = buf.toString('utf8')
    if (!utf8.includes('\uFFFD')) return utf8
    // 声称是 UTF-8 但出现替换字符 → 实际不是，退回 GBK
    try {
      return new TextDecoder('gbk').decode(buf)
    } catch {
      return utf8
    }
  }
  try {
    return new TextDecoder(enc).decode(buf)
  } catch {
    return buf.toString('utf8')
  }
}
