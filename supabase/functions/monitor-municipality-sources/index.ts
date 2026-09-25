import 'jsr:@supabase/functions-js/edge-runtime.d.ts'
import { createClient } from 'npm:@supabase/supabase-js@2'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const SECRET_KEYS = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') || '{}')
const ADMIN_KEY = SECRET_KEYS.default || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const admin = createClient(SUPABASE_URL, ADMIN_KEY, { auth: { persistSession: false } })
const USER_AGENT = 'JJHoldingsOS-MunicipalSourceMonitor/1.0 (public-record change monitor)'

type RegistryRow = {
  owner_user_id: string
  municipality_id: string
  tax_sale_source_url: string | null
  vacant_property_source_url: string | null
  code_source_url: string | null
  water_sewer_source_url: string | null
  tax_sale_status: string
  vacant_property_status: string
  code_status: string
  water_sewer_status: string
}

type Endpoint = {
  owner_user_id: string
  municipality_id: string
  category: 'tax_sale' | 'vacant_property' | 'code' | 'water_sewer'
  source_url: string
  status_field: 'tax_sale_status' | 'vacant_property_status' | 'code_status' | 'water_sewer_status'
  status: string
}

function isPrivateHost(hostname: string) {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, '')
  if (h === 'localhost' || h.endsWith('.local') || h === '::1' || h === '0.0.0.0') return true
  if (/^127\./.test(h) || /^10\./.test(h) || /^192\.168\./.test(h) || /^169\.254\./.test(h)) return true
  const m = h.match(/^172\.(\d{1,3})\./)
  if (m && Number(m[1]) >= 16 && Number(m[1]) <= 31) return true
  return false
}

function publicUrl(value: string) {
  const u = new URL(value)
  if (!['http:', 'https:'].includes(u.protocol)) throw new Error('Unsupported URL protocol')
  if (isPrivateHost(u.hostname)) throw new Error('Private/local URL blocked')
  return u
}

async function fetchPublicText(startUrl: string) {
  let url = publicUrl(startUrl)
  for (let hop = 0; hop < 4; hop++) {
    const response = await fetch(url, {
      headers: { 'User-Agent': USER_AGENT, 'Accept': 'text/html,text/plain,application/xhtml+xml,*/*;q=.5' },
      redirect: 'manual',
      signal: AbortSignal.timeout(20000),
    })
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get('location')
      if (!location) throw new Error(`Redirect ${response.status} without Location`)
      url = publicUrl(new URL(location, url).href)
      continue
    }
    if (!response.ok) throw Object.assign(new Error(`HTTP ${response.status}`), { httpStatus: response.status })
    if ((response.headers.get('content-type') || '').toLowerCase().includes('application/pdf')) {
      return { text: new TextDecoder().decode(new Uint8Array(await response.arrayBuffer())), status: response.status, finalUrl: url.href }
    }
    return { text: await response.text(), status: response.status, finalUrl: url.href }
  }
  throw new Error('Too many redirects')
}

function normalizeContent(text: string) {
  return text.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ').replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ').replace(/<!--([\s\S]*?)-->/g, ' ').replace(/\s+/g, ' ').trim()
}

async function hashText(text: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

function endpointsFromRow(row: RegistryRow): Endpoint[] {
  const out: Endpoint[] = []
  const allowed = new Set(['Candidate', 'Monitored'])
  const candidates = [
    ['tax_sale', row.tax_sale_source_url, 'tax_sale_status', row.tax_sale_status],
    ['vacant_property', row.vacant_property_source_url, 'vacant_property_status', row.vacant_property_status],
    ['code', row.code_source_url, 'code_status', row.code_status],
    ['water_sewer', row.water_sewer_source_url, 'water_sewer_status', row.water_sewer_status],
  ] as const
  for (const [category, source_url, status_field, status] of candidates) {
    if (source_url && allowed.has(status)) out.push({ owner_user_id: row.owner_user_id, municipality_id: row.municipality_id, category, source_url, status_field, status })
  }
  return out
}

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') return Response.json({ error: 'POST required' }, { status: 405 })
  const supplied = req.headers.get('x-jj-cron-secret') || ''
  const { data: config, error: configError } = await admin.from('system_config').select('value').eq('key', 'cron_secret').single()
  if (configError || !config?.value || supplied !== config.value) return Response.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await req.json().catch(() => ({})) as { limit?: number }
  const limit = Math.max(1, Math.min(Number(body.limit) || 40, 100))
  const { data: registry, error: registryError } = await admin.from('municipality_source_registry').select('owner_user_id,municipality_id,tax_sale_source_url,vacant_property_source_url,code_source_url,water_sewer_source_url,tax_sale_status,vacant_property_status,code_status,water_sewer_status')
  if (registryError) return Response.json({ error: registryError.message }, { status: 500 })

  const endpoints = (registry || []).flatMap((row: RegistryRow) => endpointsFromRow(row))
  const { data: checks } = await admin.from('municipality_source_checks').select('owner_user_id,municipality_id,category,content_hash,last_checked_at,last_changed_at')
  const checkMap = new Map((checks || []).map((c: any) => [`${c.owner_user_id}:${c.municipality_id}:${c.category}`, c]))
  endpoints.sort((a, b) => new Date(checkMap.get(`${a.owner_user_id}:${a.municipality_id}:${a.category}`)?.last_checked_at || 0).getTime() - new Date(checkMap.get(`${b.owner_user_id}:${b.municipality_id}:${b.category}`)?.last_checked_at || 0).getTime())

  const selected = endpoints.slice(0, limit)
  const results: any[] = []
  for (const endpoint of selected) {
    const key = `${endpoint.owner_user_id}:${endpoint.municipality_id}:${endpoint.category}`
    const previous = checkMap.get(key)
    const now = new Date().toISOString()
    try {
      const fetched = await fetchPublicText(endpoint.source_url)
      const newHash = await hashText(normalizeContent(fetched.text))
      const changed = Boolean(previous?.content_hash && previous.content_hash !== newHash)
      if (changed) await admin.from('municipality_source_changes').insert({ owner_user_id: endpoint.owner_user_id, municipality_id: endpoint.municipality_id, category: endpoint.category, source_url: fetched.finalUrl, prior_hash: previous.content_hash, new_hash: newHash, detected_at: now })
      const { error: upsertError } = await admin.from('municipality_source_checks').upsert({ owner_user_id: endpoint.owner_user_id, municipality_id: endpoint.municipality_id, category: endpoint.category, source_url: fetched.finalUrl, content_hash: newHash, http_status: fetched.status, last_checked_at: now, last_success_at: now, last_changed_at: changed ? now : (previous?.last_changed_at || null), last_error: null, updated_at: now }, { onConflict: 'owner_user_id,municipality_id,category' })
      if (upsertError) throw new Error(upsertError.message)
      if (endpoint.status === 'Candidate') await admin.from('municipality_source_registry').update({ [endpoint.status_field]: 'Monitored', updated_at: now }).eq('owner_user_id', endpoint.owner_user_id).eq('municipality_id', endpoint.municipality_id)
      results.push({ municipality_id: endpoint.municipality_id, category: endpoint.category, ok: true, changed, http_status: fetched.status })
    } catch (error: any) {
      const httpStatus = Number(error?.httpStatus) || null
      await admin.from('municipality_source_checks').upsert({ owner_user_id: endpoint.owner_user_id, municipality_id: endpoint.municipality_id, category: endpoint.category, source_url: endpoint.source_url, http_status: httpStatus, last_checked_at: now, last_error: error instanceof Error ? error.message : String(error), updated_at: now }, { onConflict: 'owner_user_id,municipality_id,category' })
      results.push({ municipality_id: endpoint.municipality_id, category: endpoint.category, ok: false, error: error instanceof Error ? error.message : String(error), http_status: httpStatus })
    }
  }
  return Response.json({ checked_at: new Date().toISOString(), candidates: endpoints.length, processed: selected.length, succeeded: results.filter((r) => r.ok).length, failed: results.filter((r) => !r.ok).length, changed: results.filter((r) => r.changed).length, results })
})
