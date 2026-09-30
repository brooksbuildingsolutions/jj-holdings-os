let lastToast=''
let scheduled=false

function scheduleRefresh(text){
  if(!document.querySelector('[data-jj-v6-deal]'))return
  if(!text||text===lastToast||scheduled)return
  lastToast=text;scheduled=true
  window.setTimeout(()=>{
    scheduled=false
    const refresh=document.querySelector('#refresh')
    if(refresh)refresh.click()
  },180)
}

const observer=new MutationObserver((mutations)=>{
  for(const mutation of mutations){
    for(const node of mutation.addedNodes){
      if(!(node instanceof HTMLElement))continue
      if(node.matches('.jj-v62-toast'))scheduleRefresh(node.textContent?.trim())
      else node.querySelectorAll?.('.jj-v62-toast').forEach(x=>scheduleRefresh(x.textContent?.trim()))
    }
  }
})
observer.observe(document.documentElement,{childList:true,subtree:true})
