function ensureStyles(){
  if(document.querySelector('[data-jj-nav-v7-style]'))return
  const style=document.createElement('style');style.dataset.jjNavV7Style='true';style.textContent=`
    .jj-system-tools{margin-top:10px;border-top:1px solid var(--line);padding-top:10px}.jj-system-tools summary{cursor:pointer;color:var(--muted);font-size:12px;font-weight:800;letter-spacing:.04em;padding:8px 9px;list-style:none}.jj-system-tools summary::-webkit-details-marker{display:none}.jj-system-tools summary:after{content:' +';float:right}.jj-system-tools[open] summary:after{content:' −'}.jj-system-tools .jj-system-tools-body{display:grid;gap:5px;margin-top:5px}.jj-system-tools .jj-system-tools-body button{width:100%;text-align:left}.nav>.nav-label{display:none!important}
  `;document.head.appendChild(style)
}

function mount(){
  ensureStyles()
  const nav=document.querySelector('.nav');if(!nav)return
  let details=nav.querySelector('.jj-system-tools')
  if(!details){
    details=document.createElement('details');details.className='jj-system-tools';details.innerHTML='<summary>Data & Sources</summary><div class="jj-system-tools-body"></div>';nav.appendChild(details)
  }
  const body=details.querySelector('.jj-system-tools-body')
  for(const selector of ['[data-view="feeds"]','[data-view="sources"]']){
    const button=nav.querySelector(`:scope > ${selector}`)
    if(button)body.appendChild(button)
  }
  const feed=details.querySelector('[data-view="feeds"]');if(feed)feed.textContent='Source Health'
  const sources=details.querySelector('[data-view="sources"]');if(sources)sources.textContent='Source Registry'
}

const observer=new MutationObserver(()=>{clearTimeout(window.__jjNavV7);window.__jjNavV7=setTimeout(mount,80)})
observer.observe(document.documentElement,{childList:true,subtree:true})
setInterval(mount,1600)
mount()
