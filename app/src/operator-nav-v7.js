function ensureStyles(){
  if(document.querySelector('[data-jj-nav-v7-style]'))return
  const style=document.createElement('style');style.dataset.jjNavV7Style='true';style.textContent=`
    .nav .nav-label{display:none!important}
    .jj-system-tools{margin-top:10px;border-top:1px solid var(--line);padding-top:10px}.jj-system-tools summary{cursor:pointer;color:var(--muted);font-size:12px;font-weight:800;letter-spacing:.04em;padding:8px 9px;list-style:none}.jj-system-tools summary::-webkit-details-marker{display:none}.jj-system-tools summary:after{content:' +';float:right}.jj-system-tools[open] summary:after{content:' −'}.jj-system-tools .jj-system-tools-body{display:grid;gap:5px;margin-top:5px}.jj-system-tools .jj-system-tools-body button{width:100%;text-align:left}
    .jj-v7-build{display:inline-flex;align-items:center;margin-top:8px;padding:4px 7px;border:1px solid #31577d;border-radius:999px;color:#9ecbfa;font-size:10px;font-weight:800;letter-spacing:.04em;background:rgba(49,87,125,.14)}
  `;document.head.appendChild(style)
}

function byText(nav,text){
  return [...nav.querySelectorAll('button')].find((button)=>button.textContent.trim()===text) || null
}

function mount(){
  ensureStyles()
  const nav=document.querySelector('.nav');if(!nav)return

  const pipeline=nav.querySelector('[data-jj-v62-view="pipeline"]') || byText(nav,'Pipeline')
  if(pipeline)pipeline.textContent='Pipeline'

  const capital=nav.querySelector('[data-jj-v62-view="capital"]') || byText(nav,'Capital') || byText(nav,'Capital & Buyers')
  if(capital)capital.textContent='Capital & Buyers'

  let details=nav.querySelector('.jj-system-tools')
  if(!details){
    details=document.createElement('details');details.className='jj-system-tools';details.innerHTML='<summary>Data & Sources</summary><div class="jj-system-tools-body"></div>';nav.appendChild(details)
  }
  const summary=details.querySelector('summary');if(summary)summary.textContent='Data & Sources'
  const body=details.querySelector('.jj-system-tools-body')

  const feed=nav.querySelector('[data-view="feeds"]') || byText(nav,'Source Health')
  const sources=nav.querySelector('[data-view="sources"]') || byText(nav,'Source Registry')
  if(feed && feed.parentElement!==body)body.appendChild(feed)
  if(sources && sources.parentElement!==body)body.appendChild(sources)
  const movedFeed=body.querySelector('[data-view="feeds"]') || byText(body,'Source Health');if(movedFeed)movedFeed.textContent='Source Health'
  const movedSources=body.querySelector('[data-view="sources"]') || byText(body,'Source Registry');if(movedSources)movedSources.textContent='Source Registry'
  if(body.querySelector('button.active'))details.open=true

  const brand=document.querySelector('.brand')
  if(brand){
    const p=brand.querySelector('p');if(p)p.textContent='Find → Verify → Seller → Underwrite → Offer → Exit'
    if(!brand.querySelector('[data-jj-v7-build]')){
      const badge=document.createElement('div');badge.className='jj-v7-build';badge.dataset.jjV7Build='true';badge.textContent='OPERATOR V7';brand.appendChild(badge)
    }
  }
}

const observer=new MutationObserver(()=>{clearTimeout(window.__jjNavV7);window.__jjNavV7=setTimeout(mount,60)})
observer.observe(document.documentElement,{childList:true,subtree:true})
setInterval(mount,700)
mount()
