// 解码 PNG 并统计像素，用于客观判断图标里的汉字是否真的渲染出来了
// 用法：node scripts/check-icon-pixels.js
const fs = require('fs')
const path = require('path')
const zlib = require('zlib')

/** 极简 PNG 解码（仅支持 8bit RGBA/RGB，即 Electron capturePage 输出格式） */
function decodePng(buf) {
  if (buf.slice(1, 4).toString('ascii') !== 'PNG') throw new Error('不是 PNG')

  let pos = 8
  let width = 0
  let height = 0
  let bitDepth = 0
  let colorType = 0
  const idat = []

  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos)
    const type = buf.slice(pos + 4, pos + 8).toString('ascii')
    const data = buf.slice(pos + 8, pos + 8 + len)
    if (type === 'IHDR') {
      width = data.readUInt32BE(0)
      height = data.readUInt32BE(4)
      bitDepth = data[8]
      colorType = data[9]
    } else if (type === 'IDAT') {
      idat.push(data)
    } else if (type === 'IEND') break
    pos += 12 + len
  }

  if (bitDepth !== 8) throw new Error('仅支持 8bit，实际 ' + bitDepth)
  const channels = colorType === 6 ? 4 : colorType === 2 ? 3 : null
  if (!channels) throw new Error('不支持的 colorType: ' + colorType)

  const raw = zlib.inflateSync(Buffer.concat(idat))
  const stride = width * channels
  const out = Buffer.alloc(height * stride)

  // 反滤波
  let rp = 0
  for (let y = 0; y < height; y++) {
    const filter = raw[rp++]
    const line = raw.slice(rp, rp + stride)
    rp += stride
    const cur = out.slice(y * stride, (y + 1) * stride)
    const prev = y > 0 ? out.slice((y - 1) * stride, y * stride) : null

    for (let x = 0; x < stride; x++) {
      const a = x >= channels ? cur[x - channels] : 0
      const b = prev ? prev[x] : 0
      const c = prev && x >= channels ? prev[x - channels] : 0
      let v = line[x]
      switch (filter) {
        case 0: break
        case 1: v = v + a; break
        case 2: v = v + b; break
        case 3: v = v + ((a + b) >> 1); break
        case 4: {
          const p = a + b - c
          const pa = Math.abs(p - a)
          const pb = Math.abs(p - b)
          const pc = Math.abs(p - c)
          v = v + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c)
          break
        }
      }
      cur[x] = v & 0xff
    }
  }
  return { width, height, channels, data: out }
}

function analyze(file, label) {
  const buf = fs.readFileSync(file)
  const img = decodePng(buf)
  const { width, height, channels, data } = img

  // 中央区域（印章中央，汉字所在处）
  const x0 = Math.floor(width * 0.22)
  const x1 = Math.floor(width * 0.78)
  const y0 = Math.floor(height * 0.2)
  const y1 = Math.floor(height * 0.78)

  let white = 0
  let red = 0
  let total = 0
  let minX = 1e9
  let maxX = -1
  let minY = 1e9
  let maxY = -1

  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const i = (y * width + x) * channels
      const r = data[i]
      const g = data[i + 1]
      const b = data[i + 2]
      const a = channels === 4 ? data[i + 3] : 255
      if (a < 32) continue
      total++
      // 宣纸白：偏暖的亮色
      if (r > 225 && g > 210 && b > 190) {
        white++
        if (x < minX) minX = x
        if (x > maxX) maxX = x
        if (y < minY) minY = y
        if (y > maxY) maxY = y
      }
      // 朱砂红
      if (r > 150 && r < 255 && g < 120 && b < 110) red++
    }
  }

  const whitePct = total ? (white / total) * 100 : 0
  const bbox = maxX >= 0 ? `${maxX - minX + 1}x${maxY - minY + 1} @(${minX},${minY})` : '无'

  console.log(`\n=== ${label} (${width}x${height}) ===`)
  console.log(`  中央区采样像素: ${total}`)
  console.log(`  宣纸白像素: ${white} (${whitePct.toFixed(2)}%)`)
  console.log(`  朱砂红像素: ${red} (${total ? ((red / total) * 100).toFixed(1) : 0}%)`)
  console.log(`  白色笔画包围盒: ${bbox}`)

  // 判定：汉字应形成明显的笔画，且分布在中央
  const hasGlyph = white > 200 && maxX - minX > width * 0.15 && maxY - minY > height * 0.15
  console.log(
    hasGlyph
      ? `  ✓ 判定：汉字已正常渲染（白色笔画 ${white} px，包围盒 ${bbox}）`
      : `  ✗ 判定：未检出汉字笔画（白像素 ${white}），字体可能缺失`,
  )
  return hasGlyph
}

const BUILD = path.join(__dirname, '..', 'build')
const ok1 = analyze(path.join(BUILD, 'icon.png'), '主图标 icon.png')
const ok2 = analyze(path.join(BUILD, 'tray.png'), '托盘图标 tray.png')

process.exit(ok1 && ok2 ? 0 : 1)
