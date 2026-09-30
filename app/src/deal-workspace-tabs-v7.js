const TAB_RULES = [
  ['Overview', ['Deal numbers','Deal control','Open tasks']],
  ['Seller', ['Public owner & deed snapshot','Owner / contact research','Seller situation','Outreach log']],
  ['Numbers', ['Title & equity research','Underwriting','BBS rehab scope']],
  ['Offer', ['Offer Lab','Transaction gates']],
  ['Buyer / Exit', ['Capital / buyer network','Buyer / disposition','Buyer match suggestions','Actual results & lessons']],
  ['Records', ['Evidence trail','Deal documents']],
]

function propertyId(){
  return document.querySelector('#refresh-intelligence[data-property-id]')?.dataset.propertyId || 'unknown'
}

function cardTitle(card){
  return card.querySelector(':scope > h3, :scope > .jj-v6-head h3')?.textContent?.trim() || ''
}

function tabForCard(card){
  const title=cardTitle(card)
  for(const [tab,titles] of TAB_RULES) if(titles.includes(title)) return tab
  return 'Records'
}

function ensureStyles(){
  if(document.querySelector('[data-jj-v7-tabs-style]'))return
  const style=document.createElement('style');style.dataset.jjV7TabsStyle='true';style.textContent=`
    .jj-v7-tabs{display:flex;gap:7px;flex-wrap:wrap;padding:10px;border:1px solid var(--line);border-radius:10px;background:var(--panel);position:sticky;top:8px;z-index:25;box-shadow:0 5px 20px rgba(0,0,0,.18)}
    .jj-v7-tab{border:1px solid #405d79;background:#111f32;color:#dcecff;border-radius:8px;padding:8px 11px;font-weight:700;cursor:pointer}.jj-v7-tab.active{background:#20466c;border-color:#74b8fa;color:white}
    .jj-v7-tab-note{display:flex;align-items:center;margin-left:auto;color:var(--muted);font-size:12px;padding:0 6px}
    .jj-v7-card-hidden{display:none!important}
    @media(max-width:800px){.jj-v7-tabs{position:static}.jj-v7-tab-note{width:100%;margin-left:0}}
  `;document.head.appendChild(style)
}

function activeTab(id){ return sessionStorage.getItem(`jj-deal-tab:${id}`) || 'Overview' }

function applyTab(deal,tab){
  const id=propertyId();sessionStorage.setItem(`jj-deal-tab:${id}`,tab)
  deal.querySelectorAll('.jj-v7-tab').forEach(b=>b.classList.toggle('active',b.dataset.jjV7Tab===tab))
  const grid=deal.querySelector('.jj-v6-grid');if(!grid)return
  for(const card of grid.querySelectorAll(':scope > .jj-v6-card')){
    const category=tabForCard(card);card.dataset.jjV7Category=category;card.classList.toggle('jj-v7-card-hidden',category!==tab)
  }
}

function addSellerReadiness(deal){
  const pipe=deal.querySelector('.jj-v6-pipeline');if(!pipe)return
  const sellerCard=deal.querySelector('[data-jj-v62-seller]')
  const status=sellerCard?.querySelector('select[name="conversation_status"]')?.value || 'Not contacted'
  const ready=['Qualified','Follow-up'].includes(status)
  let step=pipe.querySelector('[data-jj-v7-seller-step]')
  if(!step){
    step=document.createElement('div');step.dataset.jjV7SellerStep='true'
    const children=[...pipe.children];const underwrite=children.find(x=>x.querySelector('small')?.textContent?.includes('Underwrite'))
    if(underwrite)pipe.insertBefore(step,underwrite);else pipe.appendChild(step)
  }
  step.className=`jj-v6-step ${ready?'good':'warn'}`
  step.innerHTML=`<small>Seller situation</small><strong>${ready?'READY':'NEXT'}</strong><span class="tiny">${ready?'Real seller goal/timeline recorded':'Learn the seller’s actual goal, timeline and constraints'}</span>`
  pipe.style.gridTemplateColumns='repeat(6,minmax(0,1fr))'
}

function mount(){
  ensureStyles()
  const deal=document.querySelector('[data-jj-v6-deal]');if(!deal)return
  const id=propertyId()
  let tabs=deal.querySelector('[data-jj-v7-tabs]')
  if(!tabs){
    tabs=document.createElement('div');tabs.className='jj-v7-tabs';tabs.dataset.jjV7Tabs='true'
    tabs.innerHTML=TAB_RULES.map(([name])=>`<button type="button" class="jj-v7-tab" data-jj-v7-tab="${name}">${name}</button>`).join('')+'<span class="jj-v7-tab-note">One deal, one workflow. Open only the section you are working on.</span>'
    const pipeline=deal.querySelector('.jj-v6-pipeline');if(pipeline)pipeline.insertAdjacentElement('afterend',tabs);else deal.prepend(tabs)
  }
  addSellerReadiness(deal)
  applyTab(deal,activeTab(id))
}

document.addEventListener('click',(event)=>{
  const button=event.target.closest('[data-jj-v7-tab]');if(!button)return
  const deal=button.closest('[data-jj-v6-deal]');if(deal)applyTab(deal,button.dataset.jjV7Tab)
})

const observer=new MutationObserver(()=>{clearTimeout(window.__jjV7Tabs);window.__jjV7Tabs=setTimeout(mount,90)})
observer.observe(document.documentElement,{childList:true,subtree:true})
setInterval(mount,1600)
mount()
