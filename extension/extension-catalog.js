importScripts('catalog-sites.js','ozdisan-filters.js');

async function scanCatalogPage(name,query,phase,previous=[]){
 const registry=globalThis.BOMCatalogSites,site=registry.find(name),here=new URL(location.href);
 if(!site||!registry.belongs(site,here))return {error:'Arama başka bir siteye yönlendi.'};
 const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
 const visible=el=>el.getClientRects().length&&!el.disabled;
 const blocked=()=>/just a moment|access denied|verify.*human|request blocked|checking.*browser|erişim engellendi/i.test(
  document.title+' '+(document.querySelector('h1')?.innerText||''));
 const links=()=>{
  const result=new Set();
  const direct=registry.product(site,here.href);
  if(direct)result.add(direct);
  const productAnchors=[...document.querySelectorAll('a[href]')];
  if(name==='LCSC'||name==='Özdisan'){
   const term=query.toUpperCase();
   const exact=el=>[el.textContent,el.title,el.getAttribute('aria-label')].some(s=>s?.toUpperCase().trim()===term)
    || /^[A-Z0-9]+$/.test(term) && new URL(el.href).pathname.split('/').pop().toUpperCase().split('-').includes(term);
   productAnchors.sort((a,b)=>Number(exact(b))-Number(exact(a)));
  }
  for(const el of productAnchors){
   if(!visible(el))continue;
   const url=registry.product(site,el.href,here.href);
   if(url)result.add(url);
   if(result.size>=240)break;
  }
  return [...result];
 };
 async function waitResults(before,n){
  let fallback=[];
  for(let i=0;i<n;i++){
   if(blocked())return {error:'Tedarikçi tarayıcıda erişim doğrulaması istiyor.'};
   const found=links().filter(url=>!before.has(url));
   if(found.length){
    fallback=found;
    const term=query.toUpperCase();
    const looksLikePart=/^[A-Z][A-Z0-9-]{4,}$/.test(term)&&/\d/.test(term);
    const foundExact=found.some(link=>decodeURIComponent(new URL(link).pathname).toUpperCase().includes(term));
    if(!looksLikePart||foundExact||i>=4)return {links:found.slice(0,18)};
   }
   if(/sonuç bulunamadı|ürün bulunamadı|no (?:products|results) found/i.test((document.body?.innerText||'').slice(0,30000)))return {links:[]};
   await sleep(350);
  }
  return fallback.length?{links:fallback.slice(0,18)}:{links:[],unconfirmed:true};
 }
 if(blocked())return {error:'Tedarikçi tarayıcıda erişim doğrulaması istiyor.'};
 if(phase==='results')return waitResults(new Set(previous),14);
 function findInput(){
  const inputs=[...document.querySelectorAll('input:not([type=hidden])')].filter(visible);
  const label=el=>[el.placeholder,el.getAttribute('aria-label'),el.title].filter(Boolean).join(' ');
  return inputs.find(el=>/anahtar\s*kelime|ürün\s*kodu|keyword|part\s*(?:number|#)|ürün.*ara|search.*products|ürün.*marka|search.*part/i.test(label(el)))||
   inputs.find(el=>el.type==='search'||el.getAttribute('role')==='searchbox')||
   inputs.find(el=>el.closest('header,[role=banner]')&&/search|\bara\b|arama/i.test(label(el)+' '+el.name+' '+el.id));
 }
 let input;
 for(let i=0;i<10&&!(input=findInput());i++)await sleep(300);
 if(!input)return {error:'Tedarikçinin ürün arama alanı bulunamadı.'};
 const before=links();
 input.focus();
 Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,query);
 input.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertText',data:query}));
 input.dispatchEvent(new Event('change',{bubbles:true}));
 const result=await waitResults(new Set(before),8);
 if(!result.unconfirmed)return result;
 const form=input.form;
 const safe=form?.method?.toLowerCase()==='get'&&registry.belongs(site,new URL(form.action,here.href));
 const button=safe&&[...form.querySelectorAll('button,input[type=submit]')].find(el=>el.type==='submit'&&visible(el));
 if(button)setTimeout(()=>button.click(),0);
 else if(safe)setTimeout(()=>form.requestSubmit(),0);
 else setTimeout(()=>{
  for(const type of ['keydown','keypress','keyup'])input.dispatchEvent(new KeyboardEvent(type,{key:'Enter',code:'Enter',keyCode:13,which:13,bubbles:true,cancelable:true}));
 },0);
 return {submitted:true,before};
}

async function readOzdisanFilters(site,query,criteria,sender,job) {
 const type=criteria?.type || 'C';
 const category=Object.hasOwn(BOMCatalogSites.ozdisanCategories,type) && BOMCatalogSites.ozdisanCategories[type];
 if(!criteria||!category||!/^(?:01005|0201|0402|0603|0805|1008|1206|1210|1812|2010|2512)$/.test(criteria.package)||
    !Number.isFinite(criteria.value)||criteria.value<0||(type==='C'?(criteria.value===0||criteria.value>=1):criteria.value>1e12)||
    !Number.isFinite(criteria.voltage)||criteria.voltage<0||criteria.voltage>1000000)return {links:[],unconfirmed:true};
 const url=new URL(category,site.home);
 if(type==='C')url.searchParams.set('s',query);
 const tab=await navigateCatalog(url.href,sender,job);
 const ready=()=>waitComplete(tab.id,job.thorough?6500:2700,
  href=>{try{const u=new URL(href);return BOMCatalogSites.belongs(site,u)&&u.pathname===url.pathname;}catch{return false;}},true);
 async function scan(phase) {
  job.check();
  const current=await chrome.tabs.get(tab.id);
  const u=new URL(current.url);
  if(!BOMCatalogSites.belongs(site,u)||u.pathname!==url.pathname)return {links:[],unconfirmed:true};
  await chrome.scripting.executeScript({target:{tabId:tab.id},files:['catalog-sites.js'],world:'ISOLATED'});
  const [reply]=await chrome.scripting.executeScript({target:{tabId:tab.id},func:scanOzdisanFilters,args:[criteria,phase],world:'ISOLATED'});
  return reply?.result||{links:[],unconfirmed:true};
 }
 await ready();
 const first=await scan('apply');
 if(!first.submitted)return first;
 await new Promise(resolve=>setTimeout(resolve,550));
 await ready();
 const filtered=await scan('results');
 if(filtered.error)return filtered;
 return filtered.links.length?filtered:first.snapshot;
}

async function readCatalogSearch(name,query,sender,job,criteria){
 const site=BOMCatalogSites.find(name);
 if(!site||typeof query!=='string'||!query.trim()||query.length>140||/[\r\n\x00-\x1f]/.test(query))throw Error('Geçerli bir tedarikçi ve arama terimi girin.');
 if(name==='Özdisan'&&criteria)return readOzdisanFilters(site,query.trim(),criteria,sender,job);
 const url=site.search?site.search+encodeURIComponent(query.trim()):site.home;
 const publicResult = await searchPublicCatalog(site,query,job);
 if (publicResult) return publicResult;
 const tab=await navigateCatalog(url,sender,job);
 {
  const run=async(phase,previous=[])=>{
   job.check();
   const current=await chrome.tabs.get(tab.id);
   if(!BOMCatalogSites.belongs(site,new URL(current.url)))throw Error('Arama başka bir siteye yönlendi.');
   await chrome.scripting.executeScript({target:{tabId:tab.id},files:['catalog-sites.js'],world:'ISOLATED'});
   const [reply]=await chrome.scripting.executeScript({target:{tabId:tab.id},func:scanCatalogPage,args:[name,query.trim(),phase,previous],world:'ISOLATED'});
   if(!reply?.result)throw Error('Arama sekmesi yanıt vermedi.');
   return reply.result;
  };
  await waitComplete(tab.id,job.session?(job.thorough?9500:3000):22000,href=>{try{return BOMCatalogSites.belongs(site,new URL(href));}catch{return false;}},!!job.session);
  if(site.search)return await run('results');
  const first=await run('start');
  if(!first.submitted)return first;
  await new Promise(resolve=>setTimeout(resolve,950));
  await waitComplete(tab.id,job.session?(job.thorough?9500:3000):22000,href=>{try{return BOMCatalogSites.belongs(site,new URL(href));}catch{return false;}},!!job.session);
  return await run('results',first.before);
 }
}
