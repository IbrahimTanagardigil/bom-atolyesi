const catalogScan={active:null,waiting:false,message:'BOM yüklenince seçili, desteklenen tedarikçilerde arama yapılır.'};
function activeSearchSites(){
 return BOMCatalogSites.sites.filter(s=>(s.region==='TR'?state.cfg.regionTR:state.cfg.regionGlobal)&&state.cfg.suppliers.includes(s.name));
}
const catalogEnabled=()=>activeSearchSites().length>0;
const elapsed=start=>{
 const seconds=Math.max(0,Math.floor((performance.now()-start)/1000));
 return (seconds>=60?Math.floor(seconds/60)+' dk ':'')+seconds%60+' sn';
};
function supplierSearchItems(g){
 const effective=BOMSpecs.effective(g,state.cfg);
 const query=BOMCatalogMatch.queryFor(effective).queries[0];
 return supplierDefinitions().filter(v=>v.domain&&(v.region==='TR'?state.cfg.regionTR:state.cfg.regionGlobal)&&state.cfg.suppliers.includes(v.name)).map(v=>{
  const site=BOMCatalogSites.find(v.name);
  const direct=site&&(BOMCatalogSites.supplierPartUrl(site,g)||
   referencesFor(g,site).find(ref=>Q5.code(ref.mpn)===BOMCatalogMatch.mpnFor(g))?.url);
  const term=v.name==='LCSC' ? BOMCatalogMatch.mpnFor(g)||query : query;
  const native=site?.search&&term;
  const category=site?.name==='Özdisan'&&ozdisanSearchFor(effective)?BOMCatalogSites.ozdisanCategories[effective.type]:null;
  return {name:v.name,url:direct||(native?site.search+encodeURIComponent(term):category?new URL(category,site.home).href:site?.home||'https://'+v.domain+'/'),
   action:direct?'ürünü aç':native?'ara':category?'kategoriyi aç':'siteyi aç'};
 });
}
function showCatalogStatus(){
 const job=catalogScan.active;
 const label=job ? `${catalogScan.message} · ${elapsed(job.started)}` : catalogScan.message;
 if ($('discoverStatus').textContent !== label) $('discoverStatus').textContent=label;
 const modal=$('compareCatalogStatus');
 if(modal && $('compareDialog').open && job && job.groupId===currentGroup?.id && modal.textContent!==label)modal.textContent=label;
 $('discoverStop').hidden=!job;
 $('discoverBtn').disabled=!!job||!groups.length||!catalogEnabled();
 $('discoverProgress').hidden=!job;
 $('technicalBOMBtn').disabled=!groups.length;
 if(job){
  const bar=$('discoverProgress');
  if(job.checked){bar.max=job.total;bar.value=job.checked;}
  else bar.removeAttribute?.('value');
 }
 $('discoverAuto').checked=state.cfg.autoCatalogSearch!==false;
 $('discoverMode').value=state.cfg.catalogScanMode==='fast'?'fast':'coverage';
 $('discoverMode').disabled=!!job;
}
function finishCatalogScan(message,clear=false){
 const job=catalogScan.active;
 if(job){
  job.controller.abort();
  for(const catalogId of job.catalogIds)
   window.postMessage({channel:'BOM_APP_LINK_V5',type:'release',id:newId(),catalogId},location.origin);
 }
 catalogScan.active=null;catalogScan.waiting=false;catalogScan.message=message;
 if(clear){
  sessionOffers.clear();ozdisanListings.clear();catalogRowStatus.clear();refreshMessages.clear();BOMSpecs.reset();
  for(const controller of offerRefreshes.values())controller.abort();
 }
 showCatalogStatus();
}
function referencesFor(g,site){
 const mpn=BOMCatalogMatch.mpnFor(g),direct=BOMCatalogSites.supplierPartUrl(site,g);
 const refs=[];
 if(mpn&&direct)refs.push({supplier:site.name,target:mpn,mpn,url:direct,
  brand:g.rows.find(row=>row.manufacturer)?.manufacturer,notes:BOMSpecs.display(g,state.cfg),actualPackage:g.fp.family});
 return refs;
}
function sameCandidate(g,a,url){return a.matchKey===g.matchKey&&Q5.sameProduct(a.url,url);}
function addReference(g,site,ref){
 const previous=[...sessionOffers.values()].find(o=>sameCandidate(g,o,ref.url));
 if(previous && ref.verifiedProduct && previous.quoteOrigin==='reference'){
  Object.assign(previous,ref,{catalogMatch:ref.label});return;
 }
 if(previous||state.offers.some(o=>sameCandidate(g,o,ref.url)))return;
 const id='discovered-'+newId();
 sessionOffers.set(id,{...ref,id,matchKey:g.matchKey,region:site.region,brandTier:'standard',compatibility:'review',
  quoteOrigin:'reference',sessionCandidate:true,catalogMatch:ref.label||(ref.mpn===ref.target?'BOM ürün koduna ait bağlantı':'Muadil · ömür ve dalgalanma akımı teyit edilmeli'),
  stock:null,moq:null,multiple:null,currency:'',breaks:[],tax:'unknown',observedAt:'',checkedAt:'',selectionNote:''});
}
function addLive(g,quote,match){
 const matches=o=>sameCandidate(g,o,quote.url)&&(o.quoteOrigin==='reference'||normalizedPackaging(o.packaging)===normalizedPackaging(quote.packaging));
 const saved=state.offers.find(matches);
 if(saved){
  if(saved.quoteOrigin==='browser' && quote.quoteOrigin==='live')return;
  if(!offerRefreshes.has(saved.id))replaceOfferFromSource(saved,{...saved,...quote,catalogMatch:match.label});
  return;
 }
 const prev=[...sessionOffers.values()].find(matches);
 const id=prev?.id||'discovered-'+newId();
 sessionOffers.set(id,{...prev,...quote,id,matchKey:g.matchKey,compatibility:'review',brandTier:prev?.brandTier||'standard',
  selectionNote:prev?.selectionNote||'',catalogMatch:match.label,sessionCandidate:true});
}
async function completeCapacitorSpec(g, job) {
 const mpn = BOMCatalogMatch.mpnFor(g);
 if (g.spec.type!=='C' || g.spec.voltage || !mpn || job.technicalTried.has(mpn)) return;
 job.technicalTried.add(mpn);
 const site = BOMCatalogSites.find('LCSC');
 const direct = BOMCatalogSites.supplierPartUrl(site,g);
 const parent = job.controller.signal;
 const controller = new AbortController(), signal = controller.signal;
 const stop = () => controller.abort();
 const timer = setTimeout(stop,job.thorough ? 13000 : 5500);
 parent.addEventListener('abort',stop,{once:true});

 function learn(data, url) {
  signal.throwIfAborted();
  if (!BOMCatalogSites.product(site,data?.url) || !Q5.sameProduct(data.url,url) ||
      BOMCatalogMatch.match(g,data)?.score!==3 || !['live','browser'].includes(data.source)) return false;
  BOMSpecs.learn(g,data.fields,data.url);
  return !!BOMSpecs.effective(g,state.cfg).spec.voltage;
 }

 async function readSpec(url) {
  if (!BOMCatalogSites.product(site,url)) return false;
  try {
   const product = await readFromBrowser(url,signal,{transient:true,catalogId:job.id,thorough:job.thorough});
   return learn(product,url);
  } catch (error) {
   if (/HTTP 429|erişim doğrulaması/i.test(error.message)) throw error;
   signal.throwIfAborted();
   return false;
  }
 }

 try {
  parent.throwIfAborted();
  if (job.unavailable.has(site.name)) return;
  if (direct && await readSpec(direct)) return;
  const key = site.name+'\n'+mpn;
  const response = job.searches.get(key) ||
   await browserLinkRequest('search',{supplier:site.name,query:mpn,catalogId:job.id,thorough:job.thorough},signal);
  const urls = (response.links || []).filter(url => !direct || !Q5.sameProduct(direct,url));
  urls.sort((a,b)=>Number(linkMatchesMpn(b,mpn))-Number(linkMatchesMpn(a,mpn)));
  for (const url of urls.slice(0,job.thorough ? 4 : 2)) if (await readSpec(url)) return;
 } catch (error) {
  parent.throwIfAborted();
  if (/HTTP 429|erişim doğrulaması/i.test(error.message)) job.unavailable.set(site.name,error.message);
 } finally {
  clearTimeout(timer);
  parent.removeEventListener('abort',stop);
 }
}

const ozdisanListings=new Map();

function catalogStockRank(g,offer) {
 const stock=offer.stock;
 if(!Number.isFinite(stock))return 1;
 if(stock<=0)return 0;
 const evaluated=B.evaluate(g,offer,state.cfg);
 if(stock<(evaluated.qty??evaluated.required))return 2;
 return evaluated.qty!==null&&evaluated.unit>0&&['USD','TRY','EUR'].includes(offer.currency)?4:3;
}

function ozdisanSearchFor(g) {
 const value=BOMCatalogMatch.queryFor(g).value, pack=g.fp.family;
 if(!BOMCatalogSites.ozdisanCategories[g.type]||!/^(?:01005|0201|0402|0603|0805|1008|1206|1210|1812|2010|2512)$/.test(pack))return null;
 if(g.type==='R'){
  if(!Number.isFinite(value)||value<0||value>1e12)return null;
  return {query:value+' Ohms',criteria:{type:'R',package:pack,value,voltage:0}};
 }
 if(!(value>0&&value<1))return null;
 const voltage=g.spec?.voltage||0;
 const units=[[1e-3,'m'],[1e-6,'u'],[1e-9,'n'],[1e-12,'p']];
 const [scale,unit]=units.find(([limit])=>value>=limit*.999999)||units.at(-1);
 const quantity=Number((value/scale).toPrecision(8));
 return {query:quantity+unit+(voltage?' '+voltage+'v':''),criteria:{type:'C',package:pack,value,voltage}};
}

function catalogTolerances(value) {
 const m=String(value||'').match(/(?:±|\+\/-)\s*(\d+(?:[.,]\d+)?)\s*%/);
 return m?Number(m[1].replace(',','.')):null;
}

function capacitorTolerances(g,offer) {
 const verified=BOMSpecs.effective(g,state.cfg).spec.verified;
 const needed=catalogTolerances([g.comment,...g.rows.map(row=>row.notes),verified?.tolerance].filter(Boolean).join(' '));
 const actual=catalogTolerances(offer.ratedTolerance || offer.notes);
 return {needed,actual};
}

function catalogToleranceRank(g,offer) {
 if(g.type!=='C')return 2;
 const {actual,needed}=capacitorTolerances(g,offer);
 return needed===null||actual!==null&&actual<=needed?2:actual===null?1:0;
}

function catalogToleranceNote(g,offer) {
 if(g.type!=='C')return '';
 const {actual,needed}=capacitorTolerances(g,offer);
 if(actual===null){
  if(offer.ratedTolerance)return 'Tolerans '+offer.ratedTolerance+(needed===null?'':' · teyit gerekli');
  return needed===null?'':'Tolerans doğrulanamadı';
 }
 const label='Tolerans ±'+actual.toLocaleString('tr-TR')+'%';
 return needed===null?label:label+(actual>needed?' · istenen ±'+needed.toLocaleString('tr-TR')+'%, teyit gerekli':
  actual===needed?' · istenen değer':' · daha dar');
}

function catalogListCard(id) {
 const info=ozdisanListings.get(id);
 if(!info)return '';
 const tolerance=info.tolerances.length?' · Stoklu seçeneklerde tolerans '+info.tolerances.map(t=>'±'+t.toLocaleString('tr-TR')+'%').join(', '):'';
 return `<p class="hint catalog-row-status"><a href="${esc(info.url)}" target="_blank" rel="noopener">${info.applied?'Özdisan filtreli listesini aç':'Özdisan sonuç listesini aç'}</a>${esc(tolerance)}</p>`;
}

function recordOzdisanList(g,response,need) {
 if(!response.rows?.length)return;
 let url;
 try {url=new URL(response.catalogUrl);}catch{return;}
 if(!BOMCatalogSites.belongs(BOMCatalogSites.find('Özdisan'),url)||url.pathname!==BOMCatalogSites.ozdisanCategories[g.type])return;
 const tolerances=[...new Set((response.rows||[]).filter(row=>Number.isFinite(row.stock)&&row.stock>=need)
  .map(row=>catalogTolerances(row.tolerance)).filter(t=>t!==null))].sort((a,b)=>a-b);
 if(tolerances.length||!ozdisanListings.has(g.id))ozdisanListings.set(g.id,{url:url.href,tolerances,applied:response.applied===true});
}

function commitCatalogCandidates(g,records,limit) {
 const rank=item=>item.quote?catalogStockRank(g,item.quote):1;
 const stocked=new Set(records.filter(item=>rank(item)>=2).map(item=>item.site.name));
 const winners=records.filter(item=>!stocked.has(item.site.name)||rank(item)>=2).sort((a,b)=>
  rank(b)-rank(a)||catalogToleranceRank(g,b.quote||b.ref)-catalogToleranceRank(g,a.quote||a.ref)||
  (b.match?.score||0)-(a.match?.score||0)||
  (a.quote&&b.quote?comparePrices(B.evaluate(g,a.quote,state.cfg),B.evaluate(g,b.quote,state.cfg)):0)).slice(0,limit);
 let count=0,links=0;
 for(const item of winners){
  if(item.quote){addLive(g,item.quote,item.match);count++;}
  else{addReference(g,item.site,item.ref);links++;}
 }
 const kept=new Set(winners.map(item=>Q5.identity(item.quote?.url||item.ref.url)));
 const acceptedStock=new Set(winners.filter(item=>rank(item)>=2).map(item=>item.site.name));
 const nowEmpty=new Set(records.filter(item=>item.quote?.stock===0).map(item=>Q5.identity(item.quote.url)));
 for(const [id,offer] of sessionOffers){
  const key=Q5.identity(offer.url);
  if(offer.matchKey===g.matchKey&&(offer.stock===0||nowEmpty.has(key))&&acceptedStock.has(offer.supplier)&&
     !kept.has(key)&&state.selections[g.id]!==id&&!offerRefreshes.has(id))sessionOffers.delete(id);
 }
 return {count,links};
}

async function lookupSupplier(g, site, job, refs, room, budget) {
 const parent=job.controller.signal,slice=new AbortController(),signal=slice.signal;
 const stop=()=>slice.abort();
 parent.addEventListener('abort',stop,{once:true});
 const timer=setTimeout(stop,budget);
 const oz=site.name==='Özdisan'?ozdisanSearchFor(g):null;
 const maxReads=job.thorough?(oz?14:10):5;
 const seen=new Set(), staged=new Map();
 const mpn=BOMCatalogMatch.mpnFor(g), onlyExact=site.name==='LCSC'&&!!mpn;
 let error='', uncertain=false, exact=false, exactPriced=false;
 const enabled=()=>activeSearchSites().some(s=>s.name===site.name)&&!state.cfg.edits[g.id]?.cancelled;
 const hasRoom=()=>seen.size<maxReads&&enabled()&&!job.unavailable.has(site.name);
 const enough=()=>[...staged.values()].filter(item=>item.quote&&catalogStockRank(g,item.quote)===4&&catalogToleranceRank(g,item.quote)===2).length>=room;

 async function getProduct(url,key) {
  const cached=job.products.get(key);
  if(cached&&Date.now()-Date.parse(cached.fetchedAt)<300000)return cached;
  const data=await readFromBrowser(url,signal,{transient:true,catalogId:job.id,thorough:job.thorough});
  if(job.products.size>=150)job.products.delete(job.products.keys().next().value);
  job.products.set(key,data);
  return data;
 }

 async function examine(url,row) {
  signal.throwIfAborted();
  if(!hasRoom()||!BOMCatalogSites.product(site,url))return;
  const key=Q5.identity(url);
  if(!key||seen.has(key))return;
  seen.add(key);
  try {
   const live=await getProduct(url,key);
   signal.throwIfAborted();
   if(!enabled()||!Q5.sameProduct(url,live?.url))return;
   const f={...live.fields};
   if(row&&Q5.sameProduct(row.url,live.url)){
    f.actualPackage||=row.package;
    if(row.capacitance&&!/\d\s*[pnuµμm]?f\b/i.test(f.notes||''))f.notes=[f.notes,row.capacitance].filter(Boolean).join(' ');
    if(row.resistance)f.ratedResistance||=row.resistance;
    f.ratedVoltage||=BOMSpecs.rating(f.notes,'V')||row.voltage;
    f.ratedTolerance||=(catalogTolerances(f.notes)===null?'':f.notes.match(/(?:±|\+\/-)\s*\d+(?:[.,]\d+)?\s*%/)[0])||row.tolerance;
    f.ratedDielectric||=row.dielectric;
   }
   const data={...live,fields:f},match=BOMCatalogMatch.match(g,data);
   if(!match||(onlyExact&&match.score!==3))return;
   if(match.score===3){
    exact=true;
    BOMSpecs.learn(g,f,data.url);
    g.spec=BOMSpecs.effective(g,state.cfg).spec;
   }
   try {
    const quote=sourceQuote(data,url);
    staged.set(key,{site,quote,match});
    if(match.score===3&&catalogStockRank(g,quote)===4&&catalogToleranceRank(g,quote)===2)exactPriced=true;
   } catch(err) {
    if(!/güncel fiyat veya stok okunamadı/.test(err.message))throw err;
    staged.set(key,{site,match,ref:{supplier:site.name,mpn:f.mpn,brand:f.brand,url:data.url,notes:f.notes,
     actualPackage:f.actualPackage,packaging:f.packaging,ratedTolerance:f.ratedTolerance,
     label:match.label,verifiedProduct:true}});
   }
  }catch(err){
   signal.throwIfAborted();
   if(row?.resistance&&row.mpn&&row.stock>0&&enabled()&&!staged.has(key)){
    const fields={mpn:row.mpn,actualPackage:row.package,ratedResistance:row.resistance,ratedTolerance:row.tolerance};
    const match=BOMCatalogMatch.match(g,{url,fields});
    if(match)staged.set(key,{site,match,ref:{...fields,supplier:site.name,url,
     notes:[row.resistance,row.tolerance].filter(Boolean).join(' · '),
     label:'Kategoride stoklu listeleniyor · ürün sayfasında fiyat ve stok teyidi gerekli',verifiedProduct:true}});
   }
   error=err.message;
   if(error.includes('HTTP 429'))job.unavailable.set(site.name,error);
  }
 }

 try{
  for(const ref of refs){
   if(!hasRoom())break;
   const key=Q5.identity(ref.url);
   staged.set(key,{site,ref});
   await examine(ref.url);
  }
  if(!(onlyExact&&exact)&&!(!oz&&!job.deep&&exactPriced)){
   const queries=onlyExact?[mpn]:BOMCatalogMatch.queryFor(g).queries.slice(0,job.thorough?4:2);
   const searches=[...(oz?[oz]:[]),...queries.map(query=>({query}))];
   for(const search of searches){
    if(!hasRoom()||enough()||onlyExact&&exact)break;
    const cacheKey=site.name+'\n'+search.query+'\n'+(search.criteria?.package||'');
    let response=job.searches.get(cacheKey);
    try{
     if(!response){
      response=await browserLinkRequest('search',{supplier:site.name,...search,catalogId:job.id,thorough:job.thorough},signal);
      if(!response.unconfirmed){
       if(job.searches.size>=150)job.searches.delete(job.searches.keys().next().value);
       job.searches.set(cacheKey,response);
      }
     }
    }catch(err){
     signal.throwIfAborted();
     if(!search.criteria||/erişim doğrulaması|HTTP 429/i.test(err.message))throw err;
     error=err.message;
     continue;
    }
    if(search.criteria)recordOzdisanList(g,response,B.need(g,state.cfg));
    uncertain||=!!response.unconfirmed;
    const stockRows=new Map((response.rows||[]).filter(row=>BOMCatalogSites.product(site,row.url)).map(row=>[Q5.identity(row.url),row]));
    const need=B.need(g,state.cfg),links=(response.links||[]).slice(0,35);
    if(stockRows.size)links.sort((a,b)=>{
     const pos=url=>{const stock=stockRows.get(Q5.identity(url))?.stock;return stock>=need?3:stock>0?2:stock===0?0:1;};
     return pos(b)-pos(a)||Number(linkMatchesMpn(b,mpn))-Number(linkMatchesMpn(a,mpn));
    });
    else links.sort((a,b)=>Number(linkMatchesMpn(b,mpn))-Number(linkMatchesMpn(a,mpn)));
    for(const url of links){
     if(!hasRoom()||enough()||onlyExact&&exact||!oz&&!job.deep&&exactPriced)break;
     if(stockRows.get(Q5.identity(url))?.stock===0&&[...staged.values()].some(item=>item.quote?.stock>0))continue;
     await examine(url,stockRows.get(Q5.identity(url)));
    }
   }
  }
 }catch(err){
  parent.throwIfAborted();
  error=signal.aborted?'Bu tedarikçide arama süresi doldu.':err.message;
  if(/erişim doğrulaması|arama alanı bulunamadı|başka bir siteye yönlendi|HTTP 429/i.test(error))job.unavailable.set(site.name,error);
 }finally{
  clearTimeout(timer);
  parent.removeEventListener('abort',stop);
 }
 return {candidates:[...staged.values()],error,uncertain};
}


function linkMatchesMpn(value,mpn) {
 if (!mpn) return false;
 try {
  const path = decodeURIComponent(new URL(value).pathname).split('/').pop().toUpperCase();
  return path.split(/[^A-Z0-9]/).includes(mpn) || path === mpn;
 } catch {return false;}
}

function seedReferences(targets,sites){
 for(const group of targets)for(const site of sites)for(const ref of referencesFor(group,site))addReference(group,site,ref);
}
function alreadyFound(group, sites, offers) {
 const names = new Set(sites.map(site => site.name));
 return offers.some(offer => B.matchesGroup(group,offer) && names.has(offer.supplier) &&
  catalogStockRank(group,offer)===4 && catalogToleranceRank(group,offer)===2 && Q5.priceState(offer,state.cfg).fresh);
}

async function startCatalogScan(id, supplier='all', deep=false){
 if(catalogScan.active && (!id || catalogScan.active.groupId===id))return false;
 const sites=activeSearchSites().filter(site=>supplier==='all'||site.name===supplier);
 const rows=groups.filter(g=>(!id||g.id===id)&&!state.cfg.edits[g.id]?.cancelled);
 const offers=allowedOffers();
 const plans=rows.map(g=>{
  if(id || !alreadyFound(g,sites,offers))return {g, sites};
  const mpn=BOMCatalogMatch.mpnFor(g);
  const callSites=mpn ? sites.filter(site=>
   (site.name==='LCSC' ) &&
   !offers.some(o=>B.matchesGroup(g,o) && o.supplier===site.name && Q5.code(o.mpn)===mpn &&
    (o.verifiedProduct || ['browser','live'].includes(o.quoteOrigin) || o.breaks?.length))) : [];
  return {g, sites:callSites};
 }).filter(plan=>plan.sites.length);
 const targets=plans.map(plan=>plan.g);
 const skipped=sites.length?rows.length-targets.length:0;
 function announce(message) {
  catalogScan.message=message;
  if(id)catalogRowStatus.set(id,message);
  showCatalogStatus();redrawOfferViews();
 }
 if(!sites.length||!rows.length){announce('Aranacak kalem ve seçili, desteklenen bir tedarikçi gerekli.');return false;}
 if(!targets.length){announce('Aranacak yeni kalem yok · '+skipped+' stoklu ve fiyatlı kalem atlandı.');return false;}
 if(browserLinkVersion<8){
  seedReferences(targets,sites);
  catalogScan.waiting=!id;
  announce('Otomatik arama için Tarayıcı Yardımcısı 1.7.0 sürümünü yükleyip bu sekmeyi yenileyin.');return false;
 }
 if(catalogScan.active)finishCatalogScan('Toplu arama durduruldu. Bulunan teklifler karşılaştırmada.');
 catalogScan.waiting=false;
 if(id)catalogRowStatus.delete(id);
 catalogScan.message='Arama başlatılıyor';
 const thorough=deep||state.cfg.catalogScanMode!=='fast';
 const lanes=id?1:Math.min(2,plans.length);
 const work=state,job={controller:new AbortController(),catalogIds:Array.from({length:lanes},()=>newId()),
  deep,thorough,technicalTried:new Set(),started:performance.now(),
  products:new Map(),searches:new Map(),unavailable:new Map(),
  groupId:id,checked:0,total:targets.length,offers:0,links:0,failed:new Set()};
 catalogScan.active=job;showCatalogStatus();redrawOfferViews();
 let interrupted='', next=0;
 async function scanLane(catalogId){
  const laneJob={...job,id:catalogId};
  while(next<plans.length){
   const rowIndex=next++;
   const {g:original,sites:plannedSites}=plans[rowIndex];
   if(job!==catalogScan.active||state!==work)return false;
   if(!groups.some(g=>g.id===original.id)||state.cfg.edits[original.id]?.cancelled){job.checked++;continue;}
   let g=BOMSpecs.effective(original,state.cfg);
   const start=performance.now(),failures=[];
   if(plannedSites.some(site=>site.name==='Özdisan') && !plannedSites.some(site=>site.name==='LCSC') &&
      g.spec.type==='C' && !g.spec.voltage && BOMCatalogMatch.mpnFor(g)){
    catalogScan.message=[(rowIndex+1)+'/'+job.total,BOMSpecs.display(g,state.cfg), 'LCSC · teknik bilgi'].join(' · ');
    showCatalogStatus();
    await completeCapacitorSpec(g,laneJob);
    if(job!==catalogScan.active||state!==work)return;
    g=BOMSpecs.effective(original,state.cfg);
   }
   const staged=[];
   const order=[...plannedSites].sort((a,b)=>
    Number(b.name==='LCSC'&&!!BOMCatalogMatch.mpnFor(g))-Number(a.name==='LCSC'&&!!BOMCatalogMatch.mpnFor(g)));
   const limit=deep?8:3, deadline=start+(thorough?95000:14000);
   for(const site of order){
    const room=limit-staged.filter(item=>item.quote&&catalogStockRank(g,item.quote)===4&&catalogToleranceRank(g,item.quote)===2).length;
    if(room<=0)break;
    const budget=Math.min(thorough?55000:12500,deadline-performance.now());
    if(budget<1500){failures.push(site.name+' · Kalemin arama süresi doldu.');break;}
    if(job!==catalogScan.active||state!==work)return false;
    if(state.cfg.edits[g.id]?.cancelled)break;
    if(!activeSearchSites().some(s=>s.name===site.name))continue;
    const refs=referencesFor(g,site);
    catalogScan.message=[(rowIndex+1)+'/'+job.total,BOMSpecs.display(g,state.cfg,true),g.fp.label,site.name].join(' · ');
    showCatalogStatus();
    if(job.unavailable.has(site.name)){
     staged.push(...refs.slice(0,room).map(ref=>({site,ref})));
     failures.push(site.name+' · '+job.unavailable.get(site.name));continue;
    }
    const result=await lookupSupplier(g,site,laneJob,refs,room,budget);
    if(job!==catalogScan.active||state!==work)return false;
    g=BOMSpecs.effective(original,state.cfg);
    staged.push(...result.candidates);
    if(result.error||result.uncertain)failures.push(site.name+' · '+(result.error||'sonuçlar doğrulanamadı.'));
   }
   const {count,links}=commitCatalogCandidates(g,staged,limit);
   job.checked++;job.offers+=count;job.links+=links;
   failures.forEach(f=>job.failed.add(f.split(' · ')[0]));
   const summary=count||links?[count+' kaynak teklifi',links?links+' ürün bağlantısı teyit bekliyor':''].filter(Boolean).join(' · ')
    :failures.length?'Uygun teklif doğrulanamadı.':'Taranan sonuçlarda uygun aday bulunamadı.';
   catalogRowStatus.set(g.id,summary+' · '+elapsed(start)+(failures.length?' · '+failures.join(' / '):''));
   redrawOfferViews();
  }
 }
 try{
  await Promise.all(job.catalogIds.map(scanLane));
  return catalogScan.active===job;
 }catch(error){if(!job.controller.signal.aborted)interrupted='Arama kesildi · '+error.message;return false;}
 finally{
  if(job===catalogScan.active){
   const enabledRows=rows.filter(g=>!state.cfg.edits[g.id]?.cancelled);
   const currentOffers=allowedOffers();
   const priced=enabledRows.filter(g=>alreadyFound(g,sites,currentOffers)).length;
   const summary=[job.checked+'/'+job.total+' kalem',job.offers+' teklif',priced+' stoklu ve fiyatlı kalem',
    (enabledRows.length-priced)+' kalem stok veya fiyat bekliyor',
    job.links?job.links+' teyit bekleyen bağlantı':'',skipped?skipped+' stoklu ve fiyatlı kalem atlandı':'','Arama süresi '+elapsed(job.started)].filter(Boolean).join(' · ');
   finishCatalogScan((interrupted||'Arama tamamlandı')+' · '+summary+
    (job.failed.size?' · Okunamayan sonuçlar: '+[...job.failed].join(', '):''));
   redrawOfferViews();
  }
 }
}
function catalogSpecControls(g){
 const spec=BOMSpecs.effective(g,state.cfg).spec;
 const origin=safeLink(spec.verified?.sourceUrl);
 if(!['C','MOSFET','L'].includes(spec.type)&&!spec.voltage&&!spec.current)return '';
 return `<details class="catalog-electrical"><summary>Gerilim / akım bilgisi</summary>
 ${origin?`<a target="_blank" rel="noopener" href="${esc(origin)}">Teknik ürün kaynağı ↗</a>`:''}
 <label>Gerilim (V) <input id="catalogVoltage" type="number" min="0" step="any" value="${spec.voltage??''}"></label>
 ${spec.type!=='C'||spec.current?`<label>Akım (A) <input id="catalogCurrent" type="number" min="0" step="any" value="${spec.current??''}"></label>`:''}
 <button type="button" data-spec-group="${esc(g.id)}">Teknik bilgiyi kaydet</button></details>`;
}
function saveCatalogSpecs(id){
 const g=groups.find(row=>row.id===id);
 if(!g)return;
 const voltage=numberField($('catalogVoltage')?.value),current=numberField($('catalogCurrent')?.value);
 if([voltage,current].some(x=>x!==null&&x<=0)){toast('Gerilim ve akım sıfırdan büyük olmalı.');return;}
 if(catalogScan.active)finishCatalogScan('Teknik bilgi değişti. Aramayı yeniden başlatabilirsiniz.');
 state.cfg.edits[id]={...state.cfg.edits[id],electrical:{voltage,current}};
 for(const [key,o] of sessionOffers)if(o.matchKey===g.matchKey)sessionOffers.delete(key);
 catalogRowStatus.set(id,'Teknik değerler kaydedildi. Bu kalemi yeniden arayabilirsiniz.');
 redrawOfferViews();
}
const applyBOMBeforeCatalog=applyBOM;
applyBOM=function(...args){
 finishCatalogScan('BOM yükleniyor.',true);
 const result=applyBOMBeforeCatalog(...args);
 if(state.cfg.autoCatalogSearch===false)seedReferences(groups,activeSearchSites());
 if(state.cfg.autoCatalogSearch!==false&&groups.length)void startCatalogScan();
 else{catalogScan.message='Seçili tedarikçilerde aramayı başlatabilirsiniz.';showCatalogStatus();redrawOfferViews();}
 return result;
};
BOMApp.applyBOM=applyBOM;
for(const id of ['clearBomBtn','exampleBtn','undoClearBtn']){
 const el=$(id),previous=el.onclick;
 el.onclick=event=>{
  finishCatalogScan('Seçili tedarikçilerde aramayı başlatabilirsiniz.',true);
  const result=previous?.(event);showCatalogStatus();return result;
 };
}
const previousProjectOpen=$('projectInput').onchange;
$('projectInput').onchange=async event=>{
 if(event.target.files?.[0])finishCatalogScan('Çalışma açılıyor.',true);
 await previousProjectOpen(event);
 catalogScan.message='Seçili tedarikçilerde aramayı başlatabilirsiniz.';showCatalogStatus();
};
$('discoverAuto').onchange=event=>{state.cfg.autoCatalogSearch=!!event.target.checked;persist();};
$('discoverStop').onclick=()=>{
 const job=catalogScan.active;
 if(job?.groupId)catalogRowStatus.set(job.groupId,'Arama durduruldu · '+elapsed(job.started));
 finishCatalogScan('Arama durduruldu'+(job?' · '+elapsed(job.started):'')+'. Bulunan teklifler karşılaştırmada.');
 redrawOfferViews();
};
$('discoverMode').onchange=event=>{state.cfg.catalogScanMode=event.target.value==='fast'?'fast':'coverage';persist();};
$('discoverBtn').onclick=()=>void startCatalogScan();
function technicalBOMMatrix(){
 return [['Quantity','Comment','Footprint','Designator','Manufacturer Part','Manufacturer','Supplier Part','Supplier','Gerilim (V)','Akım (A)','Teknik gösterim','Notes'],
  ...groups.flatMap(g=>{
   const spec=BOMSpecs.effective(g,state.cfg).spec;
   return g.rows.map(r=>[r.quantity,r.comment,r.footprint,r.designator,r.mpn||'',r.manufacturer||'',
    r.supplierPart||'',r.supplier||'',spec.voltage??'',spec.current??'',BOMSpecs.display(g,state.cfg,true),r.notes||'']);
  })];
}
$('technicalBOMBtn').onclick=()=>{
 if(groups.length)download(F.writeXLSX([{name:'BOM',rows:technicalBOMMatrix()}]),'BOM_Teknik_Degerler.xlsx');
};
document.addEventListener('click',event=>{
 const button=event.target.closest('button');
 if(button?.dataset.catalogGroup)void startCatalogScan(button.dataset.catalogGroup,v5CompareSupplier,button.dataset.catalogDeep==='yes');
 if(button?.dataset.stopCatalog) $('discoverStop').onclick();
 if(button?.dataset.refreshOffer)void refreshComparisonOffer(button.dataset.refreshOffer);
 if(button?.dataset.specGroup)saveCatalogSpecs(button.dataset.specGroup);
});
document.addEventListener('change',event=>{
 if(event.target.dataset.supplier||['regionTR','regionGlobal'].includes(event.target.id)){
  showCatalogStatus();
  if($('compareDialog').open&&currentGroup)openCompare(currentGroup.id);
 }
});
globalThis.addEventListener?.('bom-browser-catalog-ready',()=>{
 if(catalogScan.waiting&&state.cfg.autoCatalogSearch!==false&&browserLinkVersion>=8)void startCatalogScan();
});
BOMApp.startCatalogScan=startCatalogScan;
BOMApp.refreshComparisonOffer=refreshComparisonOffer;
BOMApp.supplierSearchItems=supplierSearchItems;
BOMApp.technicalBOMMatrix=technicalBOMMatrix;
showCatalogStatus();
