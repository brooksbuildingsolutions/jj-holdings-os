// Correct legacy dossier copy after NJ-specific legal research.
// 82% is not a blanket minimum offer rule for every distressed-property purchase.
function repair(){
 const dossier=document.querySelector('[data-jj-property-dossier]');if(!dossier)return
 dossier.querySelectorAll('.jj-dossier-card').forEach(card=>{
  const label=card.querySelector('small')?.textContent?.trim()||''
  if(label.startsWith('82% screen')||label.startsWith('$500K offer screen')) card.style.display='none'
 })
 dossier.querySelectorAll('.jj-dossier-callout').forEach(box=>{
  if((box.textContent||'').includes('Offer-law screen:')) box.style.display='none'
 })
 if(!dossier.querySelector('[data-jj-nj-structure-gate]')){
  const box=document.createElement('div');box.className='jj-dossier-callout';box.dataset.jjNjStructureGate='true'
  box.innerHTML='<strong>NJ transaction-structure gate:</strong> JJ does not apply an automatic 82%-of-FMV minimum to every distressed purchase. Before a live offer/contract, determine whether the Foreclosure Rescue Fraud Prevention Act and its conditional-conveyance provisions apply to the actual structure.'
  const grid=dossier.querySelector('.jj-dossier-grid');grid?.insertAdjacentElement('afterend',box)
 }
}
new MutationObserver(()=>queueMicrotask(repair)).observe(document.documentElement,{childList:true,subtree:true});setInterval(repair,1500);repair()
