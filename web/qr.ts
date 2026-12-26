import qrcode from 'qrcode-generator'

// The encoder runs entirely on the host. The invitation stays in the page.
export function drawCode(qr: HTMLCanvasElement, link: string) {
  const code = qrcode(0, 'M')
  code.addData(link)
  code.make()
  const n = code.getModuleCount()
  qr.width = qr.height = (n + 8) * 8
  const c = qr.getContext('2d')!
  c.fillStyle = '#fff9ef'
  c.fillRect(0, 0, qr.width, qr.height)
  c.fillStyle = '#09090a'
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++) if (code.isDark(i, j)) c.fillRect(32 + j * 8, 32 + i * 8, 8, 8)
}
