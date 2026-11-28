importScripts('extension-catalog.js');
'use strict';
const allowed=['ozdisan.com','robotistan.com','motorobit.com','direnc.net','robocombo.com','digikey.com','digikey.com.tr','lcsc.com','mouser.com','mouser.com.tr','tme.eu'];
function productUrl(value){if(typeof value!=='string'||value.length>4096)throw Error('Geçerli bir ürün linki girin.');const u=new URL(value);if(u.protocol!=='https:'||u.username||u.password||u.port||!allowed.some(d=>u.hostname===d||u.hostname.endsWith('.'+d))||/^\/$/.test(u.pathname)||/(?:^|\/)(?:login|account|cart|checkout|basket|sepet|hesabim|myaccount)(?:\/|$)/i.test(u.pathname))throw Error('Desteklenen bir tedarikçinin HTTPS ürün linkini girin.');u.hash='';for(const k of [...u.searchParams.keys()])if(/^utm_|^(gclid|fbclid|catSequenceId|tab)$/i.test(k))u.searchParams.delete(k);u.searchParams.sort();return u;}
function identity(value){const u=productUrl(value),p=u.pathname;let id;if(u.hostname.endsWith('ozdisan.com'))id=p.match(/-(\d+)\/?$/)?.[1];else if(/digikey\.com(?:\.tr)?$/.test(u.hostname))id=p.match(/\/products\/detail\/[^/]+\/[^/]+\/(\d+)/)?.[1];else if(u.hostname.endsWith('lcsc.com'))id=p.match(/(?:\/|_)(C\d+)\.html$/i)?.[1];return id?u.hostname.replace(/^www\./,'')+'|'+id.toUpperCase():u.hostname.replace(/^www\./,'')+p.replace(/\/$/,'')+u.search;}
function waitComplete(id, deadline=22000, accepts=()=>true, allowPartial=false){return new Promise((resolve,reject)=>{let finished=false;const finish=e=>{if(finished)return;finished=true;clearTimeout(timer);chrome.tabs.onUpdated.removeListener(onUpdate);chrome.tabs.onRemoved.removeListener(onRemove);e?reject(e):resolve();};const onUpdate=(tabId,info,tab)=>{if(tabId===id&&info.status==='complete'&&!tab?.pendingUrl&&accepts(tab?.url))finish();},onRemove=tabId=>{if(tabId===id)finish(Error('Ürün sekmesi kapatıldı.'));};const timer=setTimeout(()=>{
 const error=Error('Ürün sayfası zamanında yüklenmedi. Sayfayı kontrol edip tekrar deneyin.');
 if(!allowPartial){finish(error);return;}
 chrome.tabs.get(id).then(tab=>finish(!tab.pendingUrl&&accepts(tab.url)?null:error),finish);
},deadline);chrome.tabs.onUpdated.addListener(onUpdate);chrome.tabs.onRemoved.addListener(onRemove);chrome.tabs.get(id).then(t=>{if(t.status==='complete'&&!t.pendingUrl&&accepts(t.url))finish();},finish);});}
const catalogTabs = new Map();
const catalogIdleMs = 20000;

function closeCatalogTab(session) {
 clearTimeout(session.timer);
 if (catalogTabs.get(session.key) === session) catalogTabs.delete(session.key);
 session.closed = true;
 const id=session.tabId;
 if(id!==undefined)void chrome.tabs.get(id).then(tab=>{
  if(tab&&!tab.active)return chrome.tabs.remove(id);
 }).catch(()=>{});
}

function acquireCatalogTab(key) {
 let session = catalogTabs.get(key);
 if (!session) {
  if (catalogTabs.size >= 4) throw Error('Başka taramalar sürüyor.');
  session = {key, publicSearchUnavailable:new Set()};
  catalogTabs.set(key, session);
 }
 if (session.busy) throw Error('Bir önceki tarayıcı işlemi sürüyor.');
 clearTimeout(session.timer);
 session.busy = true;
 return session;
}

function releaseCatalogTab(session) {
 if (session.closed) return;
 session.busy = false;
 session.timer = setTimeout(() => closeCatalogTab(session), catalogIdleMs);
}

async function navigateCatalog(url, sender, job) {
 const session = job.session;
 job.check();
 if (!session) {
  const tab = await chrome.tabs.create({url, active:false, windowId:sender.tab?.windowId});
  job.own(tab);
  return tab;
 }
 if (session.tabId !== undefined) {
  try {
   const tab = await chrome.tabs.get(session.tabId);
   job.check();
   if(tab.active)session.tabId=undefined;
   else {
    if(tab.url===url&&!tab.pendingUrl)return tab;
    return await chrome.tabs.update(session.tabId,{url});
   }
  } catch (error) {
   job.check();
   if (!/No tab with id|Invalid tab ID/i.test(error.message)) throw error;
   session.tabId = undefined;
  }
 }
 const tab = await chrome.tabs.create({url, active:false, windowId:sender.tab?.windowId});
 if (session.closed) {
  void chrome.tabs.remove(tab.id).catch(() => {});
  throw Error('Arama durduruldu.');
 }
 session.tabId = tab.id;
 return tab;
}

async function searchPublicCatalog(site, query, job) {
 if (!site.search || !job.session || job.session.publicSearchUnavailable.has(site.name)) return null;
 const controller=new AbortController();
 const cancel=()=>controller.abort();
 const timer=setTimeout(cancel,2200);
 job.network.signal.addEventListener('abort',cancel,{once:true});
 try {
  const url=site.search+encodeURIComponent(query);
  const response=await fetch(url,{signal:controller.signal,credentials:'omit',redirect:'error',cache:'no-store'});
  if (response.status===429) throw Error('HTTP 429 · Tedarikçi istek sınırına ulaşıldı.');
  if (!response.ok || !/text\/html/i.test(response.headers.get('content-type')||'') || !response.body)
   throw Error('Açık arama sayfası okunamadı.');
  const reader=response.body.getReader();
  const decoder=new TextDecoder();
  let html='', size=0;
  try {
   while (size<1400000) {
    const {done,value}=await reader.read();
    if (done) break;
    size+=value.byteLength;
    html+=decoder.decode(value,{stream:true});
   }
  } finally {void reader.cancel().catch(()=>{});}
  const links = new Set();
  for (const match of html.matchAll(/<a\b[^>]*?\shref\s*=\s*(["'])([^"'<>\r\n]+)\1/gi)) {
   const product=BOMCatalogSites.product(site,match[2].replace(/&amp;/g,'&'),url);
   if (product) links.add(product);
   if (links.size>=18) break;
  }
  if (links.size) return {links:[...links]};
  throw Error('Açık arama sonuçları okunamadı.');
 } catch (err) {
  job.check();
  if (err.message.includes('HTTP 429')) throw err;
  job.session.publicSearchUnavailable.add(site.name);
  return null;
 } finally {
  clearTimeout(timer);
  job.network.signal.removeEventListener('abort',cancel);
 }
}

const activeJobs = new Map();
function workerJob(deadline, session, thorough) {
 let reject, tabId, ended = false;
 const network = new AbortController();
 const done = new Promise((_, stop) => { reject = stop; });
 const closeTab = () => {
  if (tabId === undefined) return;
  const owned = tabId;
  tabId = undefined;
  void chrome.tabs.remove(owned).catch(()=>{});
 };
 const timer = setTimeout(() => cancel('Tarayıcı zamanında yanıt vermedi.'), deadline);
 function cancel(reason) {
  if (ended) return;
  ended = true;
  reject(Error(reason));
  network.abort();
  if(session)closeCatalogTab(session);
  closeTab();
 }
 return {
  done, cancel, session, network, thorough,
  own(tab) {
   tabId = tab.id;
   if (ended) {closeTab();throw Error('İşlem durduruldu.');}
  },
  check() {if (ended||session?.closed) throw Error('İşlem durduruldu.');},
  clean() {ended = true;clearTimeout(timer);network.abort();closeTab();if(session)releaseCatalogTab(session);}
 };
}
chrome.runtime.onMessage.addListener((m,sender,reply)=>{
 if(!['BOM_READ_PRODUCT_V1','BOM_SEARCH_CATALOG_V3','BOM_CANCEL_REQUEST_V4','BOM_RELEASE_CATALOG_V5'].includes(m?.type))return;
 let local;try{local=new URL(sender.url);}catch{return;}
 const localOrigin=local.protocol==='http:'&&['127.0.0.1','localhost'].includes(local.hostname);
 const localRoot=localOrigin&&sender.frameId===0&&/^\/(?:index\.html)?$/.test(local.pathname);
 if(sender.id!==chrome.runtime.id||!localRoot)return;
 const owner = [sender.tab?.id,sender.frameId,local.href].join('|');
 const modern = typeof m.requestId === 'string' && m.requestId.length > 0 && m.requestId.length <= 100;
 const catalogKey = typeof m.catalogId==='string' && /^[A-Za-z0-9-]{1,100}$/.test(m.catalogId)
  ? owner+'|'+m.catalogId : '';
 if (m.type==='BOM_RELEASE_CATALOG_V5') {
  const session=catalogTabs.get(catalogKey);
  if(session)closeCatalogTab(session);
  reply({ok:true});return;
 }
 const slot = owner + '|' + (modern ? m.requestId : 'legacy');
 if (m.type === 'BOM_CANCEL_REQUEST_V4') {
  if (modern) activeJobs.get(slot)?.cancel('İşlem durduruldu.');
  reply({ok:true});return;
 }
 if (activeJobs.has(slot) || activeJobs.size >= 4) {
  reply({error:'Tarayıcıda başka işlemler sürüyor. Biraz sonra yeniden deneyin.'});return;
 }
 let session;
 try {if(catalogKey)session=acquireCatalogTab(catalogKey);}
 catch(error){reply({error:error.message});return;}
 const job = workerJob(session ? (m.thorough===true?25000:14000) : m.type === 'BOM_SEARCH_CATALOG_V3' ? 44000 : 31000,session,m.thorough===true);
 activeJobs.set(slot, job);
 async function run() {
  if (m.type==='BOM_SEARCH_CATALOG_V3') return readCatalogSearch(m.supplier,m.query,sender,job,m.criteria);
  const u=productUrl(m.url),key=identity(u.href);
  const temporary=m.transient===true;
  const tabs=job.session?[]:await chrome.tabs.query({url:allowed.map(d=>'https://*.'+d+'/*')});
  job.check();
  const existing=tabs.find(t=>{try{return identity(t.url)===key;}catch{return false;}});
  const background=temporary||m.background!==false;
  const tab=job.session?await navigateCatalog(u.href,sender,job):existing?(background?existing:await chrome.tabs.update(existing.id,{active:true})):await chrome.tabs.create({url:u.href,active:!background,windowId:sender.tab?.windowId});
  if(!existing&&!job.session&&(temporary||m.temporaryRead===true))job.own(tab);
  job.check();
  await waitComplete(tab.id,job.session?(job.thorough?9500:3000):22000,href=>{try{return identity(href)===key;}catch{return false;}},!!job.session);job.check();const current=await chrome.tabs.get(tab.id);if(identity(current.url)!==key)throw Error('Tarayıcı başka bir ürüne / giriş sayfasına yönlendi; veri aktarılmadı.');
  const results=await chrome.scripting.executeScript({target:{tabId:tab.id},files:['reader.js','extract.js'],world:'ISOLATED'}),data=results[0]?.result;
  if(!data||data.error)throw Error(data?.error||'Ürün bilgisi okunamadı.');
  if(identity(data.url)!==key)throw Error('Okunan ürün linki değişti; veri aktarılmadı.');
  job.check();
  // Do not close the product tab: it remains available for checking the exact price.
  if(!background&&sender.tab?.id)await chrome.tabs.update(sender.tab.id,{active:true});return data;
 }
 const finish = data => {job.clean();activeJobs.delete(slot);reply(data);};
 Promise.race([run(), job.done]).then(finish,error=>finish({error:error.message}));
 return true;
});
