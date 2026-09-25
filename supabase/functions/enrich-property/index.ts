import 'jsr:@supabase/functions-js/edge-runtime.d.ts'
import { createClient } from 'npm:@supabase/supabase-js@2'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const SUPABASE_ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY')!
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Content-Type': 'application/json',
}

const PARCEL_URL = 'https://maps.nj.gov/arcgis/rest/services/Framework/Cadastral/MapServer/0/query'
const CONTAM_URL = 'https://mapsdep.nj.gov/arcgis/rest/services/Features/Environmental_NJEMS/MapServer/0/query'
const PARCEL_SOURCE = 'https://maps.nj.gov/arcgis/rest/services/Framework/Cadastral/MapServer/0'
const CONTAM_SOURCE = 'https://mapsdep.nj.gov/arcgis/rest/services/Features/Environmental_NJEMS/MapServer/0'
const PRIMARY_COUNTIES = new Set(['MONMOUTH', 'OCEAN'])

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: CORS })
}
function sql(value: string) { return value.replaceAll("'", "''") }
function clean(value: unknown) { return String(value ?? '').replace(/\s+/g, ' ').trim() }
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
    .replace(/\bPT\.?\b/g, 'POINT').replace(/\bBCH\.?\b/g, 'BEACH')
    .replace(/\bTWP\.?\b/g, 'TOWNSHIP').replace(/\bBORO\.?\b/g, 'BOROUGH')
    .replace(/\bBOROUGH\b/g, '').replace(/\bTOWNSHIP\b/g, '')
    .replace(/[^A-Z0-9]/g, '')
}
function expandSecondToken(token: string) {
  const map: Record<string, string> = { PKWY:'PARKWAY', AVE:'AVENUE', RD:'ROAD', ST:'STREET', DR:'DRIVE', LN:'LANE', BLVD:'BOULEVARD', CT:'COURT' }
  return map[token.toUpperCase()] || token
}
function streetPrefixes(address: string) {
  const stripped = clean(address).replace(/\bNJ\s+\d{5}(?:-\d{4})?\b/i, '').replace(/\bNEW JERSEY\b/i, '')
  const parts = stripped.split(/\s+/).filter(Boolean)
  if (!parts.length) return []
  const raw = parts.length <= 2 ? parts.join(' ') : parts.slice(0, 2).join(' ')
  const variants = new Set<string>([raw.toUpperCase()])
  if (parts.length >= 2) variants.add([parts[0], expandSecondToken(parts[1])].join(' ').toUpperCase())
  return [...variants].filter(Boolean)
}
function polygonCenter(geometry: any): { lon:number, lat:number } | null {
  const rings = geometry?.rings
  if (!Array.isArray(rings)) return null
  let minX=Infinity,maxX=-Infinity,minY=Infinity,maxY=-Infinity,count=0
  for (const ring of rings) for (const point of (Array.isArray(ring)?ring:[])) {
    if (!Array.isArray(point) || point.length<2) continue
    const x=Number(point[0]), y=Number(point[1])
    if (!Number.isFinite(x)||!Number.isFinite(y)) continue
    minX=Math.min(minX,x); maxX=Math.max(maxX,x); minY=Math.min(minY,y); maxY=Math.max(maxY,y); count++
  }
  return count ? { lon:(minX+maxX)/2, lat:(minY+maxY)/2 } : null
}
function haversineMiles(a:{lon:number,lat:number}, b:{lon:number,lat:number}) {
  const R=3958.7613, rad=(v:number)=>v*Math.PI/180
  const dLat=rad(b.lat-a.lat), dLon=rad(b.lon-a.lon)
  const s=Math.sin(dLat/2)**2 + Math.cos(rad(a.lat))*Math.cos(rad(b.lat))*Math.sin(dLon/2)**2
  return 2*R*Math.asin(Math.sqrt(s))
}
function parseDeedDate(value: unknown): Date | null {
  const s=clean(value).replace(/\D/g,'')
  if (s.length!==6) return null
  const yy=Number(s.slice(0,2)), mm=Number(s.slice(2,4)), dd=Number(s.slice(4,6))
  if (!mm || mm>12 || !dd || dd>31) return null
  const year=yy>=70 ? 1900+yy : 2000+yy
  const d=new Date(Date.UTC(year,mm-1,dd))
  return Number.isNaN(d.getTime())?null:d
}
function buildingToken(value: unknown) { return clean(value).toUpperCase().replace(/[^A-Z0-9.]/g,'').slice(0,6) }
function median(values:number[]) {
  if (!values.length) return null
  const x=[...values].sort((a,b)=>a-b), m=Math.floor(x.length/2)
  return x.length%2 ? x[m] : Math.round((x[m-1]+x[m])/2)
}
async function arcgis(url:string, params:Record<string,string>) {
  const u=new URL(url)
  for (const [k,v] of Object.entries(params)) u.searchParams.set(k,v)
  const r=await fetch(u,{headers:{'User-Agent':'JJHoldingsOS/1.2 public-record-enrichment'},signal:AbortSignal.timeout(20000)})
  if(!r.ok) throw new Error(`ArcGIS HTTP ${r.status}`)
  const data=await r.json()
  if(data?.error) throw new Error(data.error?.message||'ArcGIS query failed')
  return data
}
function parcelScore(feature:any, property:any) {
  const a=feature?.attributes||{}
  let score=0
  const full=normalize(`${a.PROP_LOC||''} ${a.MUN_NAME||''} NJ ${a.ZIP5||''}`)
  const wanted=normalize(`${property.address_line1||''} ${property.municipality||''} NJ ${property.zip||''}`)
  if(a.PROP_LOC && wanted.includes(normalize(a.PROP_LOC))) score+=50
  if(property.county && clean(a.COUNTY).toUpperCase()===clean(property.county).toUpperCase()) score+=15
  if(property.zip && clean(a.ZIP5)===clean(property.zip).slice(0,5)) score+=15
  if(property.block && property.lot && clean(a.PCLBLOCK)===clean(property.block) && clean(a.PCLLOT)===clean(property.lot)) score+=35
  if(property.municipality && normalizeMunicipality(a.MUN_NAME)===normalizeMunicipality(property.municipality)) score+=20
  if(full&&wanted&&(full.includes(wanted)||wanted.includes(full))) score+=10
  return score
}
async function findParcel(property:any) {
  const fields=['PAMS_PIN','PCLBLOCK','PCLLOT','PCLQCODE','COUNTY','MUN_NAME','PROP_CLASS','PROP_LOC','ZIP5','LAND_VAL','IMPRVT_VAL','NET_VALUE','LAST_YR_TX','GIS_PIN','BLDG_DESC','LAND_DESC','CALC_ACRE','PROP_USE','BLDG_CLASS','DEED_BOOK','DEED_PAGE','DEED_DATE','YR_CONSTR','SALES_CODE','SALE_PRICE','PCL_PBDATE'].join(',')
  const county=property.county?` AND UPPER(COUNTY)='${sql(clean(property.county).toUpperCase())}'`:''
  const queries:string[]=[]
  if(property.block&&property.lot) queries.push(`PCLBLOCK='${sql(clean(property.block))}' AND PCLLOT='${sql(clean(property.lot))}'${county}`)
  for(const prefix of streetPrefixes(property.address_line1||'')) queries.push(`UPPER(PROP_LOC) LIKE '${sql(prefix)}%'${county}`)
  const candidates:any[]=[], seen=new Set<string>()
  for(const where of queries){
    const data=await arcgis(PARCEL_URL,{f:'json',where,outFields:fields,returnGeometry:'true',outSR:'4326',resultRecordCount:'75'})
    for(const feature of data.features||[]){
      const a=feature?.attributes||{}
      const key=`${a.PAMS_PIN||''}|${a.PROP_LOC||''}|${a.PCLBLOCK||''}|${a.PCLLOT||''}`
      if(seen.has(key))continue
      seen.add(key)
      candidates.push(feature)
    }
    if(candidates.length&&where.includes('PCLBLOCK=')) break
  }
  if(!candidates.length) return null
  return candidates.map(feature=>({feature,score:parcelScore(feature,property)})).sort((a,b)=>b.score-a.score)[0]
}
async function nearbyEnvironment(center:{lon:number,lat:number}) {
  const data=await arcgis(CONTAM_URL,{f:'json',geometry:`${center.lon},${center.lat}`,geometryType:'esriGeometryPoint',inSR:'4326',spatialRel:'esriSpatialRelIntersects',distance:'0.25',units:'esriSRUnit_StatuteMile',outFields:'SITE_ID,PI_NAME,ADDRESS,PI_NUMBER,STATUS,REM_LEVEL,REMEDIAL_L,CEA_STATUS,DN_STATUS,EC_STATUS,NPL_STATUS,COUNTY,MUNIC,ZIP_CODE,STATUS_DT',returnGeometry:'false',resultRecordCount:'50'})
  const sites=(data.features||[]).map((f:any)=>f.attributes||{})
  return {search_radius_miles:0.25,screening_radius_miles:0.25,nearby_known_contaminated_sites:sites.length,sites:sites.slice(0,50),source:CONTAM_SOURCE}
}
async function smartNearbySales(center:{lon:number,lat:number}, target:any) {
  const data=await arcgis(PARCEL_URL,{f:'json',where:'SALE_PRICE > 1000',geometry:`${center.lon},${center.lat}`,geometryType:'esriGeometryPoint',inSR:'4326',spatialRel:'esriSpatialRelIntersects',distance:'2',units:'esriSRUnit_StatuteMile',outFields:'PAMS_PIN,PROP_LOC,MUN_NAME,COUNTY,ZIP5,SALE_PRICE,DEED_DATE,YR_CONSTR,BLDG_DESC,NET_VALUE,CALC_ACRE,PCLBLOCK,PCLLOT,PROP_CLASS,PROP_USE,SALES_CODE',returnGeometry:'true',outSR:'4326',resultRecordCount:'250'})
  const targetMuni=normalizeMunicipality(target.municipality), targetClass=clean(target.property_class), targetYear=Number(target.year_built)||null, targetAcre=Number(target.acreage)||null, targetBldg=buildingToken(target.building_description)
  const currentYear=new Date().getUTCFullYear()
  const candidates=(data.features||[]).map((f:any)=>{
    const a=f.attributes||{}, c=polygonCenter(f.geometry), distance=c?haversineMiles(center,c):99
    const deed=parseDeedDate(a.DEED_DATE), ageYears=deed?Math.max(0,currentYear-deed.getUTCFullYear()):99
    const sameMuni=targetMuni&&normalizeMunicipality(a.MUN_NAME)===targetMuni
    const sameParcel=(target.pams_pin&&a.PAMS_PIN===target.pams_pin)||(clean(a.PCLBLOCK)===clean(target.block)&&clean(a.PCLLOT)===clean(target.lot))
    let score=0
    const reasons:string[]=[], rejects:string[]=[]
    if(sameMuni){score+=35;reasons.push('same municipality')} else reasons.push('different municipality')
    if(distance<=0.5){score+=25;reasons.push('within 0.5 mi')} else if(distance<=1){score+=18;reasons.push('within 1 mi')} else if(distance<=2){score+=10;reasons.push('within 2 mi')}
    if(targetClass&&clean(a.PROP_CLASS)===targetClass){score+=15;reasons.push('same property class')}
    const yr=Number(a.YR_CONSTR)||null
    if(targetYear&&yr){const diff=Math.abs(targetYear-yr);if(diff<=10){score+=10;reasons.push('similar age')}else if(diff<=25){score+=5}}
    const acre=Number(a.CALC_ACRE)||null
    if(targetAcre&&acre){const ratio=Math.abs(acre-targetAcre)/Math.max(targetAcre,0.01);if(ratio<=0.35){score+=8;reasons.push('similar lot size')}else if(ratio<=0.75){score+=4}}
    if(targetBldg&&buildingToken(a.BLDG_DESC)===targetBldg){score+=7;reasons.push('similar building description')}
    if(ageYears<=2){score+=10;reasons.push('recent sale')} else if(ageYears<=5){score+=5}
    const price=Number(a.SALE_PRICE)||0
    if(sameParcel) rejects.push('target parcel')
    if(price<25000) rejects.push('sale price too low for comp screening')
    if(ageYears>8) rejects.push('sale older than 8 years')
    if(!sameMuni&&distance>0.75) rejects.push('outside municipality and beyond 0.75 mi')
    if(score<50) rejects.push('similarity score below 50')
    return {...a,distance_miles:Number(distance.toFixed(3)),similarity_score:score,similarity_reasons:reasons,reject_reasons:rejects,deed_date_iso:deed?.toISOString().slice(0,10)||null}
  }).sort((a:any,b:any)=>b.similarity_score-a.similarity_score||a.distance_miles-b.distance_miles)
  const accepted=candidates.filter((x:any)=>x.reject_reasons.length===0).slice(0,8)
  const rejected=candidates.filter((x:any)=>x.reject_reasons.length>0).slice(0,20)
  const prices=accepted.map((x:any)=>Number(x.SALE_PRICE)).filter((x:number)=>x>0)
  const sameMuniCount=accepted.filter((x:any)=>normalizeMunicipality(x.MUN_NAME)===targetMuni).length
  const confidence=accepted.length>=5&&sameMuniCount>=3?'High':accepted.length>=3&&sameMuniCount>=1?'Medium':'Low'
  return {
    nearby_public_sales:candidates.slice(0,50),
    comp_analysis:{
      method_version:'nj_smart_comps_v1',candidate_count:candidates.length,accepted_count:accepted.length,rejected_count:Math.max(0,candidates.length-accepted.length),same_municipality_accepted:sameMuniCount,confidence,
      public_sale_range:prices.length?{low:Math.min(...prices),median:median(prices),high:Math.max(...prices)}:null,
      accepted_comps:accepted,rejected_examples:rejected,
      note:'Public-record sale context for acquisition research only; not an appraisal or adjusted ARV.'
    }
  }
}

Deno.serve(async(req:Request)=>{
  if(req.method==='OPTIONS') return new Response('ok',{headers:CORS})
  if(req.method!=='POST') return json({error:'POST required'},405)
  try{
    const auth=req.headers.get('Authorization')||''
    const supabase=createClient(SUPABASE_URL,SUPABASE_ANON_KEY,{global:{headers:{Authorization:auth}},auth:{persistSession:false,autoRefreshToken:false}})
    const {data:userData,error:userError}=await supabase.auth.getUser()
    const user=userData?.user
    if(userError||!user) return json({error:'Unauthorized'},401)
    const body=await req.json().catch(()=>({}))
    const propertyId=body?.property_id
    if(!propertyId) return json({error:'property_id required'},400)
    const {data:property,error:propertyError}=await supabase.from('properties').select('id,address_line1,municipality,county,state,zip,block,lot,qualifier,property_type,verification_status').eq('id',propertyId).single()
    if(propertyError||!property) return json({error:propertyError?.message||'Property not found'},404)
    const inPrimaryTerritory=PRIMARY_COUNTIES.has(clean(property.county).toUpperCase())
    const matched=await findParcel(property)
    if(!matched||matched.score<45){
      await supabase.from('property_intelligence').upsert({owner_user_id:user.id,property_id:property.id,status:'Needs review',territory_score:inPrimaryTerritory?100:15,parcel_facts:{match_status:'No confident parcel match',candidate_score:matched?.score||0,source:PARCEL_SOURCE},last_enriched_at:new Date().toISOString()},{onConflict:'owner_user_id,property_id'})
      await supabase.rpc('recompute_property_intelligence',{p_property_id:property.id})
      return json({ok:true,property_id:property.id,parcel_match:false,candidate_score:matched?.score||0,in_primary_territory:inPrimaryTerritory})
    }
    const a=matched.feature.attributes||{}, center=polygonCenter(matched.feature.geometry)
    const parcelFacts={match_status:'Matched',match_score:matched.score,pams_pin:a.PAMS_PIN||null,block:a.PCLBLOCK||null,lot:a.PCLLOT||null,qualifier:a.PCLQCODE||null,county:a.COUNTY||null,municipality:a.MUN_NAME||null,property_location:a.PROP_LOC||null,zip:a.ZIP5||null,property_class:a.PROP_CLASS||null,property_use:a.PROP_USE||null,building_class:a.BLDG_CLASS||null,building_description:a.BLDG_DESC||null,land_description:a.LAND_DESC||null,acreage:a.CALC_ACRE??null,land_value:a.LAND_VAL??null,improvement_value:a.IMPRVT_VAL??null,net_value:a.NET_VALUE??null,last_year_tax:a.LAST_YR_TX??null,year_built:a.YR_CONSTR??null,deed_book:a.DEED_BOOK||null,deed_page:a.DEED_PAGE||null,deed_date:a.DEED_DATE||null,sale_price:a.SALE_PRICE??null,sales_code:a.SALES_CODE||null,parcel_publication_date:a.PCL_PBDATE??null,source:PARCEL_SOURCE,center}
    const updateProperty:Record<string,unknown>={}
    if(!property.address_line1&&a.PROP_LOC) updateProperty.address_line1=clean(a.PROP_LOC)
    if(!property.municipality&&a.MUN_NAME) updateProperty.municipality=clean(a.MUN_NAME)
    if(!property.county&&a.COUNTY) updateProperty.county=clean(a.COUNTY)
    if(!property.zip&&a.ZIP5) updateProperty.zip=clean(a.ZIP5)
    if(!property.block&&a.PCLBLOCK) updateProperty.block=clean(a.PCLBLOCK)
    if(!property.lot&&a.PCLLOT) updateProperty.lot=clean(a.PCLLOT)
    if(!property.qualifier&&a.PCLQCODE) updateProperty.qualifier=clean(a.PCLQCODE)
    updateProperty.verification_status=matched.score>=70?'Verified':'Needs review'
    await supabase.from('properties').update(updateProperty).eq('id',property.id)
    let environmentFacts:Record<string,unknown>={status:'Not checked',source:CONTAM_SOURCE}
    let marketFacts:Record<string,unknown>={nearby_public_sales:[],source:PARCEL_SOURCE}
    let compAnalysis:Record<string,unknown>={method_version:'nj_smart_comps_v1',accepted_count:0,confidence:'Low',note:'No comp screen completed.'}
    if(center){
      const target={pams_pin:a.PAMS_PIN,block:a.PCLBLOCK,lot:a.PCLLOT,municipality:a.MUN_NAME||property.municipality,property_class:a.PROP_CLASS,year_built:a.YR_CONSTR,acreage:a.CALC_ACRE,building_description:a.BLDG_DESC}
      const [envResult,salesResult]=await Promise.allSettled([nearbyEnvironment(center),smartNearbySales(center,target)])
      environmentFacts=envResult.status==='fulfilled'?envResult.value:{status:'Lookup failed',error:String(envResult.reason),source:CONTAM_SOURCE}
      if(salesResult.status==='fulfilled'){
        marketFacts={nearby_public_sales:salesResult.value.nearby_public_sales,search_radius_miles:2,source:PARCEL_SOURCE,ranking_method:'nj_smart_comps_v1'}
        compAnalysis=salesResult.value.comp_analysis
      }else marketFacts={nearby_public_sales:[],search_radius_miles:2,source:PARCEL_SOURCE,error:String(salesResult.reason)}
    }
    const {error:intelError}=await supabase.from('property_intelligence').upsert({owner_user_id:user.id,property_id:property.id,status:'Partial',territory_score:inPrimaryTerritory?100:15,parcel_facts:parcelFacts,environment_facts:environmentFacts,market_facts:marketFacts,comp_analysis:compAnalysis,flood_facts:{status:'Queued',note:'FEMA NFHL parcel-level lookup not yet completed.'},last_enriched_at:new Date().toISOString()},{onConflict:'owner_user_id,property_id'})
    if(intelError) throw new Error(intelError.message)
    const existingSources=await supabase.from('source_records').select('id,source_url').eq('property_id',property.id).in('source_url',[PARCEL_SOURCE,CONTAM_SOURCE])
    const seen=new Set((existingSources.data||[]).map((r:any)=>r.source_url)), rows:any[]=[]
    if(!seen.has(PARCEL_SOURCE)) rows.push({property_id:property.id,source_type:'parcel_assessment',source_org:'NJ Office of GIS / NJ Treasury MOD-IV composite',source_url:PARCEL_SOURCE,reference_number:a.PAMS_PIN||null,match_confidence:matched.score>=70?'High':'Medium',verification_status:matched.score>=70?'Verified':'Needs review',notes:'Automated public parcel/assessment enrichment; owner-name fields intentionally excluded.'})
    if(!seen.has(CONTAM_SOURCE)) rows.push({property_id:property.id,source_type:'environmental_screen',source_org:'NJDEP',source_url:CONTAM_SOURCE,match_confidence:'Medium',verification_status:'Needs review',notes:'0.25-mile NJDEP screening; exact relevance must be confirmed during due diligence.'})
    if(rows.length) await supabase.from('source_records').insert(rows)
    const {data:intel,error:recomputeError}=await supabase.rpc('recompute_property_intelligence',{p_property_id:property.id})
    if(recomputeError) throw new Error(recomputeError.message)
    return json({ok:true,property_id:property.id,parcel_match:true,match_score:matched.score,in_primary_territory:inPrimaryTerritory,opportunity_score:intel?.opportunity_score??null,data_confidence:intel?.data_confidence??null,accepted_comps:(compAnalysis as any)?.accepted_count??0,comp_confidence:(compAnalysis as any)?.confidence??'Low',nearby_public_sales:(marketFacts as any)?.nearby_public_sales?.length??0,nearby_known_contaminated_sites:(environmentFacts as any)?.nearby_known_contaminated_sites??null})
  }catch(error){
    return json({error:error instanceof Error?error.message:String(error)},500)
  }
})
