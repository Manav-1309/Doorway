export async function limitedJson(request: Request, limit: number): Promise<unknown> {
  if (Number(request.headers.get('content-length')) > limit) throw new Error('Request is too large.')
  const reader = request.body?.getReader()
  if (!reader) return null
  const decoder = new TextDecoder()
  let size = 0
  let body = ''
  while (true) {
    const {done,value} = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > limit) {
      await reader.cancel()
      throw new Error('Request is too large.')
    }
    body += decoder.decode(value,{stream:true})
  }
  return JSON.parse(body + decoder.decode())
}
export function siteOrigin(request: Request) {
  const url = new URL(request.url)
  const host = request.headers.get('host')
  // Next can normalize a loopback request URL to localhost before routing.
  if (host && /^[a-z0-9.\-]+(?::\d{1,5})?$/i.test(host)) {
    const protocol = request.headers.get('x-forwarded-proto') === 'https' ? 'https:' : url.protocol
    return new URL(protocol+'//'+host).origin
  }
  return url.origin
}
