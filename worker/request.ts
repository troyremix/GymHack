// The RSC request pipeline and HTTP/2 may omit Content-Length. Enforce
// limits while reading the actual stream, regardless of the declared size.
export async function readLimited(request: Request, maximum: number) {
  if (Number(request.headers.get("Content-Length")) > maximum) return null
  if (!request.body) return new Uint8Array()
  const reader = request.body.getReader()
  const pieces: Uint8Array[] = []
  let count = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      count += value.byteLength
      if (count > maximum) {
        await reader.cancel().catch(() => {})
        return null
      }
      pieces.push(value)
    }
  } finally {
    reader.releaseLock()
  }
  const bytes = new Uint8Array(count)
  let offset = 0
  for (const piece of pieces) {
    bytes.set(piece, offset)
    offset += piece.byteLength
  }
  return bytes
}
