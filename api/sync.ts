// Backend minimo, sin logica de juego: guarda y devuelve blobs JSON por clave en un Redis REST (Upstash, via Vercel Marketplace).
// Claves: 'admin' (hora de inicio + epoch) y '1'..'3' (Pistas alcanzadas de cada Equipo). El merge lo hace el cliente (src/race/engine.ts).
const URL_ = process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL
const TOKEN = process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN
const KEYS = ['admin', '1', '2', '3']
const MAX_BYTES = 2000

const redis = async (cmd: unknown[]) => {
  const r = await fetch(URL_!, { method: 'POST', headers: { Authorization: `Bearer ${TOKEN}` }, body: JSON.stringify(cmd) })
  if (!r.ok) throw new Error('kv')
  return (await r.json()).result
}
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } })

export async function GET() {
  if (!URL_) return json({ error: 'sin almacen' }, 503)
  const v: (string | null)[] = await redis(['MGET', ...KEYS.map((k) => `race:${k}`)])
  return json(Object.fromEntries(KEYS.map((k, i) => [k, v[i] ? JSON.parse(v[i]!) : null])))
}

export async function POST(req: Request) {
  if (!URL_) return json({ error: 'sin almacen' }, 503)
  const text = await req.text()
  let body: { key?: string; value?: unknown }
  try { body = JSON.parse(text) } catch { return json({ error: 'json' }, 400) }
  if (text.length > MAX_BYTES || !KEYS.includes(String(body.key)) || typeof body.value !== 'object' || body.value === null) return json({ error: 'invalido' }, 400)
  await redis(['SET', `race:${body.key}`, JSON.stringify(body.value)])
  return json({ ok: true })
}
