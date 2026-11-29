/* 离线缓存（仅 Pages / http(s) 生效；file:// 双击时不会注册）
   策略：HTML 走网络优先（保证改了立刻生效，离线才回落到缓存），
        其余同源静态资源走「缓存优先 + 节流回填」（命中缓存立即返回，
        同一地址 60 秒内只静默回填一次，避免弱网/离线时白耗流量）。跨源（CDN）一律不拦。 */
const CACHE = 'whimsical-v4'
const CORE = ['./', './index.html']

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(CORE)).catch(() => {}).then(() => self.skipWaiting()))
})

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  )
})

/* 回填节流：同一请求 60 秒内只拉一次，避免 cache-first 命中后反复请求 */
const REVAL_STAMP = new Map()
function revalidate(req) {
  const key = req.url
  const now = Date.now()
  const last = REVAL_STAMP.get(key) || 0
  if (now - last < 60000) return
  REVAL_STAMP.set(key, now)
  fetch(req).then((r) => {
    if (r && r.ok) {
      const cp = r.clone()
      caches.open(CACHE).then((c) => c.put(req, cp)).catch(() => {})
    }
  }).catch(() => {})
}

self.addEventListener('fetch', (e) => {
  const req = e.request
  if (req.method !== 'GET') return
  let url
  try { url = new URL(req.url) } catch (x) { return }
  if (url.origin !== location.origin) return            // CDN / 外部资源不接管

  const isDoc = req.mode === 'navigate' ||
    (req.headers.get('accept') || '').indexOf('text/html') >= 0

  if (isDoc) {
    e.respondWith(
      fetch(req).then((r) => {
        const cp = r.clone()
        caches.open(CACHE).then((c) => c.put(req, cp)).catch(() => {})
        return r
      }).catch(() =>
        caches.match(req).then((m) => m || caches.match('./index.html')).then((m) => m || offlineResponse())
      )
    )
    return
  }

  e.respondWith(
    caches.match(req).then((m) => {
      if (m) { revalidate(req); return m }
      return fetch(req).then((r) => {
        if (r && r.ok) {
          const cp = r.clone()
          caches.open(CACHE).then((c) => c.put(req, cp)).catch(() => {})
        }
        return r
      }).catch(() => offlineResponse())
    })
  )
})

/* 无缓存且网络失败时给出明确的 504，避免 respondWith(undefined) 导致白页 */
function offlineResponse() {
  return new Response('离线且没有缓存副本', {
    status: 504,
    statusText: 'Offline',
    headers: { 'Content-Type': 'text/plain; charset=utf-8' }
  })
}
//（注：内容由AI生成）
