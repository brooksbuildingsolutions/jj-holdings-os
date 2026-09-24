import 'jsr:@supabase/functions-js/edge-runtime.d.ts'
import { createClient } from 'npm:@supabase/supabase-js@2'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const SECRET_KEYS = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') || '{}')
const ADMIN_KEY = SECRET_KEYS.default || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const admin = createClient(SUPABASE_URL, ADMIN_KEY, { auth: { persistSession: false } })
const PARCEL_URL = 'https://maps.nj.gov/arcgis/rest/services/Framework/Cadastral/MapServer/0/query'
const PARCEL_SOURCE = 'https://maps.nj.gov/arcgis/rest/services/Framework/Cadastral/MapServer/0'
const USER_AGENT = 'JJHoldingsOS/1.3 public-record parcel matcher'

type Signal = {
  id:string; owner_user_id:string; address_line1:string; municipality:string|null; county:string; state:string|null; zip:string|null;
  block:string|null; lot:string|null; property_id:string|null; signal_type:string; event_date:string|null; source_url:string|null;
}

function clean(value:unknown){ return String(value ?? '').replace(/\s+/g,' ').trim() }
function sql(value:string){ return value.replaceAll("'","''") }
function normalize(value:unknown){
  return clean(value).toUpperCase()
    .replace(/\bPARKWAY\b/g,'PKWY').replace(/\bAVENUE\b/g,'AVE').replace(/\bSTREET\b/g,'ST')
    .replace(/\bROAD\b/g,'RD').replace(/\bDRIVE\b/g,'DR').replace(/\bLANE\b/g,'LN')
    .replace(/\bBOULEVARD\b/g,'BLVD').replace(/\bCOURT\b/g,'CT')
    .replace(/[^A-Z0-9]/g,'')
}
function normalizeMunicipality(value:unknown){
  return clean(value).toUpperCase().replace(/\bTWP\.?\b/g,'').replace(/\bTOWNSHIP\b/g,'').replace(/\bBORO(?:UGH)?\.?\b/g,'').replace(/\bPT\.?\b/g,'POINT').replace(/\bBCH\.?\b/g,'BEACH').replace(/[^A-Z0-9]/g,'')
}
function streetPrefix(address:string){
  const parts=clean(address).replace(/\bNJ\s+\d{5}(?:-\d{4})?\b/i,'').replace(/\bNEW JERSEY\b/i,'').split(/\s+/).filter(Boolean)
  return parts.slice(0,2).join(' ').toUpperCase()
}
async function arcgis(where:string){
  const url=new URL(PARCEL_URL)
  const params={f:'json',where,outFields:'PAMS_PIN,PCLBLOCK,PCLLOT,PCLQCODE,COUNTY,MUN_NAME,PROP_CLASS,PROP_LOC,ZIP5,LAND_VAL,IMPRVT_VAL,NET_VALUE,LAST_YR_TX,BLDG_DESC,LAND_DESC,CALC_ACRE,PROP_USE,BLDG_CLASS,DEED_BOOK,DEED_PAGE,DEED_DATE,YR_CONSTR,SALES_CODE,SALE_PRICE,PCL_PBDATE',returnGeometry:'false',resultRecordCount:'40'}
  for(const [k,v] of Object.entries(params)) url.searchParams.set(k,v)
  const r=await fetch(url,{headers:{'User-Agent':USER_AGENT},signal:AbortSignal.timeout(15000)})
  if(!r.ok) throw new Error(`NJGIS HTTP ${r.status}`)
  const data=await r.json()
  if(data?.error) throw new Error(data.error?.message || 'NJGIS query failed')
  return data.features || []
}
function score(feature:any, signal:Signal){
  const a=feature?.attributes || {}
  let points=0
  const prop=normalize(a.PROP_LOC)
  const wanted=normalize(signal.address_line1)
  if(prop && (wanted.startsWith(prop) || wanted.includes(prop))) points+=55
  if(clean(a.COUNTY).toUpperCase()===clean(signal.county).toUpperCase()) points+=15
  if(signal.zip && clean(a.ZIP5)===clean(signal.zip).slice(0,5)) points+=20
  if(signal.municipality && normalizeMunicipality(a.MUN_NAME)===normalizeMunicipality(signal.municipality)) points+=20
  return points
}
function parcelFacts(a:any, matchScore:number){
  return {match_status:'Auto-matched from public signal',match_score:matchScore,pams_pin:a.PAMS_PIN||null,block:a.PCLBLOCK||null,lot:a.PCLLOT||null,qualifier:a.PCLQCODE||null,county:a.COUNTY||null,municipality:a.MUN_NAME||null,property_location:a.PROP_LOC||null,zip:a.ZIP5||null,property_class:a.PROP_CLASS||null,property_use:a.PROP_USE||null,building_class:a.BLDG_CLASS||null,building_description:a.BLDG_DESC||null,land_description:a.LAND_DESC||null,acreage:a.CALC_ACRE??null,land_value:a.LAND_VAL??null,improvement_value:a.IMPRVT_VAL??null,net_value:a.NET_VALUE??null,last_year_tax:a.LAST_YR_TX??null,year_built:a.YR_CONSTR??null,deed_book:a.DEED_BOOK||null,deed_page:a.DEED_PAGE||null,deed_date:a.DEED_DATE||null,sale_price:a.SALE_PRICE??null,sales_code:a.SALES_CODE||null,parcel_publication_date:a.PCL_PBDATE??null,source:PARCEL_SOURCE}
}

async function findExistingProperty(signal:Signal,a:any){
  if(a.PCLBLOCK && a.PCLLOT){
    const q=await admin.from('properties').select('id').eq('owner_user_id',signal.owner_user_id).eq('county',signal.county).eq('block',clean(a.PCLBLOCK)).eq('lot',clean(a.PCLLOT)).limit(1).maybeSingle()
    if(q.data?.id) return q.data.id
  }
  const q=await admin.from('properties').select('id,address_line1').eq('owner_user_id',signal.owner_user_id).eq('county',signal.county)
  const target=normalize(a.PROP_LOC || signal.address_line1)
  return (q.data || []).find((p:any)=>normalize(p.address_line1)===target)?.id || null
}

async function matchSignal(signal:Signal){
  const prefix=streetPrefix(signal.address_line1)
  if(!prefix) return {id:signal.id,ok:false,reason:'no street prefix'}
  const county=clean(signal.county).toUpperCase()
  const features=await arcgis(`UPPER(PROP_LOC) LIKE '${sql(prefix)}%' AND UPPER(COUNTY)='${sql(county)}'`)
  if(!features.length) return {id:signal.id,ok:false,reason:'no parcel candidates'}
  const ranked=features.map((feature:any)=>({feature,score:score(feature,signal)})).sort((a:any,b:any)=>b.score-a.score)
  const best=ranked[0]
  const runnerUp=ranked[1]
  if(best.score<70) return {id:signal.id,ok:false,reason:`low confidence ${best.score}`}
  if(runnerUp && best.score-runnerUp.score<15 && best.score<90) return {id:signal.id,ok:false,reason:`ambiguous ${best.score}/${runnerUp.score}`}
  const a=best.feature.attributes || {}
  let propertyId=await findExistingProperty(signal,a)
  let created=false
  if(!propertyId){
    const insert=await admin.from('properties').insert({
      owner_user_id:signal.owner_user_id,
      address_line1:clean(a.PROP_LOC || signal.address_line1),
      municipality:clean(a.MUN_NAME || signal.municipality) || null,
      county:signal.county,
      state:'NJ',zip:clean(a.ZIP5 || signal.zip) || null,
      block:clean(a.PCLBLOCK) || null,lot:clean(a.PCLLOT) || null,qualifier:clean(a.PCLQCODE) || null,
      property_type:'Residential',verification_status:best.score>=90?'Verified':'Needs review'
    }).select('id').single()
    if(insert.error) throw new Error(insert.error.message)
    propertyId=insert.data.id
    created=true
  }else{
    await admin.from('properties').update({
      municipality:clean(a.MUN_NAME || signal.municipality) || null,
      zip:clean(a.ZIP5 || signal.zip) || null,
      block:clean(a.PCLBLOCK) || null,lot:clean(a.PCLLOT) || null,qualifier:clean(a.PCLQCODE) || null,
      verification_status:best.score>=90?'Verified':'Needs review'
    }).eq('id',propertyId).eq('owner_user_id',signal.owner_user_id)
  }
  const linked=await admin.from('public_signals').update({property_id:propertyId,block:clean(a.PCLBLOCK)||null,lot:clean(a.PCLLOT)||null,zip:clean(a.ZIP5||signal.zip)||null,municipality:clean(signal.municipality||a.MUN_NAME)||null}).eq('id',signal.id).eq('owner_user_id',signal.owner_user_id)
  if(linked.error) throw new Error(linked.error.message)
  if(created){
    const intel=await admin.from('property_intelligence').insert({owner_user_id:signal.owner_user_id,property_id:propertyId,status:'Matched — analyze',territory_score:100,parcel_facts:parcelFacts(a,best.score),data_confidence:Math.min(100,best.score),next_best_action:'Promote + analyze this matched public signal to build comps, risk and underwriting.'})
    if(intel.error) throw new Error(intel.error.message)
  }
  const existingSource=await admin.from('source_records').select('id').eq('owner_user_id',signal.owner_user_id).eq('property_id',propertyId).eq('source_url',PARCEL_SOURCE).limit(1).maybeSingle()
  if(!existingSource.data){
    await admin.from('source_records').insert({owner_user_id:signal.owner_user_id,property_id:propertyId,source_type:'parcel_assessment',source_org:'NJ Office of GIS / NJ Treasury MOD-IV composite',source_url:PARCEL_SOURCE,reference_number:a.PAMS_PIN||null,match_confidence:best.score>=90?'High':'Medium',verification_status:best.score>=90?'Verified':'Needs review',notes:'Automatically matched from a public foreclosure signal; owner-name fields excluded.'})
  }
  return {id:signal.id,ok:true,property_id:propertyId,created,score:best.score,address:a.PROP_LOC,block:a.PCLBLOCK,lot:a.PCLLOT}
}

Deno.serve(async(req:Request)=>{
  if(req.method!=='POST') return Response.json({error:'POST required'},{status:405})
  const supplied=req.headers.get('x-jj-cron-secret')||''
  const {data:config,error:configError}=await admin.from('system_config').select('value').eq('key','cron_secret').single()
  if(configError||!config?.value||supplied!==config.value) return Response.json({error:'Unauthorized'},{status:401})
  const body=await req.json().catch(()=>({})) as {limit?:number}
  const limit=Math.max(1,Math.min(Number(body.limit)||20,50))
  const {data,error}=await admin.from('public_signals')
    .select('id,owner_user_id,address_line1,municipality,county,state,zip,block,lot,property_id,signal_type,event_date,source_url')
    .is('property_id',null).in('county',['Monmouth','Ocean']).eq('signal_type','sheriff_foreclosure_sale').not('address_line1','is',null).neq('review_status','Ignored')
    .order('event_date',{ascending:true,nullsFirst:false}).limit(limit)
  if(error) return Response.json({error:error.message},{status:500})
  const results=[]
  for(const signal of (data || []) as Signal[]){
    try{ results.push(await matchSignal(signal)) }
    catch(error){ results.push({id:signal.id,ok:false,reason:error instanceof Error?error.message:String(error)}) }
  }
  return Response.json({checked_at:new Date().toISOString(),candidates:(data||[]).length,matched:results.filter((r:any)=>r.ok).length,results})
})
