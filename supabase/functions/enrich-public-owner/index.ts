import 'jsr:@supabase/functions-js/edge-runtime.d.ts'
import { createClient } from 'npm:@supabase/supabase-js@2'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const SUPABASE_ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY')!
const PARCEL_URL = 'https://maps.nj.gov/arcgis/rest/services/Framework/Cadastral/MapServer/0/query'
const PARCEL_SOURCE = 'https://maps.nj.gov/arcgis/rest/services/Framework/Cadastral/MapServer/0'
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Content-Type': 'application/json',
}

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: CORS })
}
function clean(value: unknown) { return String(value ?? '').replace(/\s+/g, ' ').trim() }
function sql(value: string) { return value.replaceAll("'", "''") }
function normalize(value: unknown) {
  return clean(value).toUpperCase()
    .replace(/\bPARKWAY\b/g, 'PKWY').replace(/\bAVENUE\b/g, 'AVE')
    .replace(/\bSTREET\b/g, 'ST').replace(/\bROAD\b/g, 'RD')
    .replace(/\bDRIVE\b/g, 'DR').replace(/\bLANE\b/g, 'LN')
    .replace(/\bBOULEVARD\b/g, 'BLVD').replace(/\bCOURT\b/g, 'CT')
    .replace(/[^A-Z0-9]/g, '')
}
function normalizeMunicipality(value: unknown) {
  return clean(value).toUpperCase()
    .replace(/\bTWP\.?\b/g, 'TOWNSHIP').replace(/\bBORO\.?\b/g, 'BOROUGH')
    .replace(/\bBOROUGH\b/g, '').replace(/\bTOWNSHIP\b/g, '')
    .replace(/[^A-Z0-9]/g, '')
}
function prefix(address: string) {
  const parts = clean(address).split(/\s+/).filter(Boolean)
  return parts.length >= 2 ? `${parts[0]} ${parts[1]}`.toUpperCase() : clean(address).toUpperCase()
}
function parseDeedDate(value: unknown) {
  const s = clean(value).replace(/\D/g, '')
  if (s.length !== 6) return null
  const yy = Number(s.slice(0,2)), mm = Number(s.slice(2,4)), dd = Number(s.slice(4,6))
  if (!mm || mm > 12 || !dd || dd > 31) return null
  const year = yy >= 70 ? 1900 + yy : 2000 + yy
  const d = new Date(Date.UTC(year, mm - 1, dd))
  return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0,10)
}
function score(feature: any, property: any) {
  const a = feature?.attributes || {}
  let points = 0
  if (property.block && property.lot && clean(a.PCLBLOCK) === clean(property.block) && clean(a.PCLLOT) === clean(property.lot)) points += 60
  if (property.county && clean(a.COUNTY).toUpperCase() === clean(property.county).toUpperCase()) points += 15
  if (property.municipality && normalizeMunicipality(a.MUN_NAME) === normalizeMunicipality(property.municipality)) points += 15
  if (property.address_line1 && normalize(a.PROP_LOC) === normalize(property.address_line1)) points += 30
  else if (property.address_line1 && normalize(a.PROP_LOC).includes(normalize(prefix(property.address_line1)))) points += 15
  return points
}
async function arcgis(where: string) {
  const url = new URL(PARCEL_URL)
  const fields = ['PAMS_PIN','PCLBLOCK','PCLLOT','COUNTY','MUN_NAME','PROP_LOC','OWNER_NAME','ST_ADDRESS','CITY_STATE','ZIP_CODE','DEED_BOOK','DEED_PAGE','DEED_DATE','SALE_PRICE','NET_VALUE','PCL_PBDATE'].join(',')
  const params = { f:'json', where, outFields:fields, returnGeometry:'false', resultRecordCount:'75' }
  for (const [k,v] of Object.entries(params)) url.searchParams.set(k,v)
  const response = await fetch(url, { headers:{'User-Agent':'JJHoldingsOS/1.0 public-owner-enrichment'}, signal:AbortSignal.timeout(20000) })
  if (!response.ok) throw new Error(`NJ parcel service HTTP ${response.status}`)
  const data = await response.json()
  if (data?.error) throw new Error(data.error.message || 'NJ parcel query failed')
  return data.features || []
}
async function findParcel(property: any) {
  const county = property.county ? ` AND UPPER(COUNTY)='${sql(clean(property.county).toUpperCase())}'` : ''
  const queries: string[] = []
  if (property.block && property.lot) queries.push(`PCLBLOCK='${sql(clean(property.block))}' AND PCLLOT='${sql(clean(property.lot))}'${county}`)
  if (property.address_line1) queries.push(`UPPER(PROP_LOC) LIKE '${sql(prefix(property.address_line1))}%'${county}`)
  const candidates: any[] = []
  for (const where of queries) candidates.push(...await arcgis(where))
  if (!candidates.length) return null
  return candidates.map(feature => ({ feature, score:score(feature, property) })).sort((a,b)=>b.score-a.score)[0]
}
function mailingAddress(a: any) {
  return [clean(a.ST_ADDRESS), clean(a.CITY_STATE), clean(a.ZIP_CODE)].filter(Boolean).join(', ')
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers:CORS })
  if (req.method !== 'POST') return json({ error:'POST required' }, 405)
  try {
    const auth = req.headers.get('Authorization') || ''
    const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { global:{headers:{Authorization:auth}}, auth:{persistSession:false,autoRefreshToken:false} })
    const { data:userData, error:userError } = await supabase.auth.getUser()
    if (userError || !userData?.user) return json({ error:'Unauthorized' }, 401)
    const body = await req.json().catch(()=>({}))
    const propertyId = body?.property_id
    if (!propertyId) return json({ error:'property_id required' }, 400)

    const { data:property, error:propertyError } = await supabase.from('properties')
      .select('id,address_line1,municipality,county,block,lot,verification_status')
      .eq('id', propertyId).single()
    if (propertyError || !property) return json({ error:propertyError?.message || 'Property not found' }, 404)

    const matched = await findParcel(property)
    if (!matched || matched.score < 45) return json({ ok:true, property_id:propertyId, matched:false, score:matched?.score || 0 })
    const a = matched.feature.attributes || {}
    const ownerName = clean(a.OWNER_NAME)
    const mailing = mailingAddress(a)
    const deedDate = parseDeedDate(a.DEED_DATE)
    const deedPrice = Number(a.SALE_PRICE) > 1000 ? Number(a.SALE_PRICE) : null
    const now = new Date().toISOString()

    let contactAction = 'none'
    if (ownerName) {
      const { data:existing } = await supabase.from('property_contacts')
        .select('id,do_not_contact').eq('property_id', propertyId).eq('source_url', PARCEL_SOURCE)
        .order('updated_at',{ascending:false}).limit(1)
      const contactPayload = {
        contact_role:'Owner', full_name:ownerName, mailing_address:mailing || null,
        source_url:PARCEL_SOURCE, verification_status:'Needs review',
        notes:'NJ statewide parcel/MOD-IV owner and mailing record. Confirm current deed/title before relying on ownership or beginning outreach.',
        updated_at:now,
      }
      if (existing?.[0]?.id) {
        const { error } = await supabase.from('property_contacts').update(contactPayload).eq('id', existing[0].id)
        if (error) throw error
        contactAction = 'updated'
      } else {
        const { error } = await supabase.from('property_contacts').insert({ property_id:propertyId, ...contactPayload })
        if (error) throw error
        contactAction = 'inserted'
      }
    }

    const { data:profile } = await supabase.from('property_signal_profiles').select('data_confidence,source_notes').eq('property_id',propertyId).maybeSingle()
    const note = `NJ MOD-IV owner/deed record refreshed ${now.slice(0,10)}. Assessment and parcel records do not establish current payoff, equity, or market value.`
    const profilePayload:any = {
      property_id:propertyId,
      data_confidence:Math.max(Number(profile?.data_confidence || 0), 65),
      source_notes:[profile?.source_notes, note].filter(Boolean).join('\n').slice(0,5000),
      updated_at:now,
    }
    if (deedDate) profilePayload.last_deed_date = deedDate
    if (deedPrice) profilePayload.last_deed_price = deedPrice
    const { error:profileError } = await supabase.from('property_signal_profiles').upsert(profilePayload,{onConflict:'property_id'})
    if (profileError) throw profileError

    const { data:sourceExisting } = await supabase.from('source_records')
      .select('id').eq('property_id',propertyId).eq('source_url',PARCEL_SOURCE).eq('source_type','public_owner_record').limit(1)
    if (!sourceExisting?.length) {
      const { error } = await supabase.from('source_records').insert({
        property_id:propertyId, source_type:'public_owner_record', source_org:'NJ Office of GIS / NJ Treasury MOD-IV composite',
        source_url:PARCEL_SOURCE, reference_number:a.PAMS_PIN || null, match_confidence:matched.score >= 70 ? 'High':'Medium',
        verification_status:'Needs review', notes:'Public owner/mailing/deed context. Current ownership must be confirmed with deed/title records before acquisition action.'
      })
      if (error) throw error
    }

    return json({ ok:true, property_id:propertyId, matched:true, score:matched.score, owner_found:Boolean(ownerName), mailing_found:Boolean(mailing), deed_date:deedDate, deed_price:deedPrice, contact_action:contactAction })
  } catch (error) {
    return json({ error:error instanceof Error ? error.message : String(error) }, 500)
  }
})