let browserLinkVersion = 0;
const browserLinkRequests = new Map();
let browserLinkQueue = Promise.resolve();
if (typeof window !== 'undefined' && window.postMessage) {
 window.addEventListener('message',event => {
  const message = event.data;
  if (event.source !== window || event.origin !== location.origin ||
      message?.channel !== 'BOM_BROWSER_LINK_V1') return;
  if (message.type === 'ready') {
   const previous = browserLinkVersion;
   browserLinkVersion = Math.max(previous,Number(message.version) || 1);
   if(browserLinkVersion>=7){
    supplierServiceStatus='ready';
    checkSupplierService();
    $('browserLinkInfo').textContent='Tarayıcı bağlantısı hazır · Ürün bilgileri kendi tarayıcınızdan okunur.';
   }
   if (previous < 7 && browserLinkVersion >= 7 && typeof Event !== 'undefined') {
    globalThis.dispatchEvent?.(new Event('bom-browser-catalog-ready'));
   }
   return;
  }
  const request = browserLinkRequests.get(message.id);
  if (!request) return;
  if (message.type === 'error') request.reject(Error(message.error));
  if (message.type === 'result') request.resolve(message.data);
 });
 window.postMessage({channel:'BOM_APP_LINK_V1',type:'ping',id:'hello-'+newId()},location.origin);
}

function browserLinkRequest(type, payload, signal) {
 const modern = browserLinkVersion >= 4;
 const channel = browserLinkVersion >= 5 ? 'BOM_APP_LINK_V5' : modern ? 'BOM_APP_LINK_V4' : browserLinkVersion >= 3 ? 'BOM_APP_LINK_V3' :
  browserLinkVersion >= 2 ? 'BOM_APP_LINK_V2' : 'BOM_APP_LINK_V1';
 const run = () => new Promise((resolve, reject) => {
  if (signal?.aborted) {reject(Error('İşlem durduruldu.')); return;}
  const id = newId();
  const send = (action, fields = {}) => window.postMessage({channel,type:action,id,...fields},location.origin);
  const finish = (error, data) => {
   if (!browserLinkRequests.delete(id)) return;
   clearTimeout(timer);
   signal?.removeEventListener('abort', abort);
   if (error) reject(error);
   else resolve(data);
  };
  const abort = () => {
   if (modern) send('cancel');
   finish(Error('İşlem durduruldu.'));
  };
  const timer = setTimeout(() => {
   if (modern) send('cancel');
   finish(Error('Tarayıcıdan zamanında yanıt alınamadı.'));
  }, modern ? (payload.catalogId ? (payload.thorough ? 27500 : 15000) : type === 'search' ? 47000 : 34000) : (type === 'search' ? 57000 : 36000));
  browserLinkRequests.set(id, {resolve:data=>finish(null,data),reject:error=>finish(error)});
  if (modern) signal?.addEventListener('abort', abort, {once:true});
  send(type, payload);
 });
 if (modern) return run();
 const request = browserLinkQueue.then(run);
 browserLinkQueue = request.catch(() => {});
 return request.then(data => {
  signal?.throwIfAborted();
  return data;
 });
}

function readFromBrowser(url,signal,{transient=false,catalogId,temporaryRead=false,thorough=false}={}) {
 return browserLinkRequest('read',{url,transient,catalogId,temporaryRead,thorough,background:$('browserBackground').checked},signal);
}
fetchOfferUrl=async function(){
 clearTimeout(offerAutoTimer);
 const url=$('offerForm').elements.namedItem('url').value.trim();
 const canonical=BOMQuotes.canonical(url);
 if(!canonical){offerUrlStatus('Geçerli bir ürün linki girin.');return false;}
 if(!BOMQuotes.supplier(url)){offerUrlStatus('Bu tedarikçi için teklif bilgilerini elle girebilirsiniz.');return false;}
 if(browserLinkVersion<7){
  checkSupplierService();
  offerUrlStatus('Ürün bilgilerini okumak için Tarayıcı Yardımcısı 1.6.0 eklentisini yükleyip sayfayı yenileyin.');
  return false;
 }
 const epoch=++offerImportEpoch,snapshot=new Map(offerDirty);offerFetchController?.abort();offerFetchController=new AbortController();$('urlFetchBtn').disabled=true;$('offerForm').elements.namedItem('priceVerified').checked=false;offerUrlStatus(($('browserBackground').checked?'Ürün tarayıcınızın arka plan sekmesinde':'Ürün sizin tarayıcınızda')+' açılıyor; görünen fiyat / stok bilgisi okunuyor…');
 try{const data=await readFromBrowser(url,offerFetchController.signal);if(epoch!==offerImportEpoch||BOMQuotes.canonical($('offerForm').elements.namedItem('url').value)!==canonical)return false;if(data?.source!=='browser'||!data?.fields||!BOMQuotes.sameProduct(data.url,url))throw Error('Tarayıcı yanıtı bu ürüne ait değil.');fillOfferFromSource(data,snapshot);return true;}
 catch(error){if(epoch!==offerImportEpoch)return false;markOfferRefreshFailed(url);const old=cachedProduct(url,v5EditingOfferId);if(old)fillOfferFromSource(old,snapshot);else offerImport=null;offerUrlStatus('GÜNCELLENEMEDİ: '+error.message+(old?' Eski kayıt korundu; güncel fiyat sayılmaz.':''));return false;}
 finally{if(epoch===offerImportEpoch)$('urlFetchBtn').disabled=false;}
};
BOMApp.fetchOfferUrl=(...args)=>fetchOfferUrl(...args);
function updateOfferCurrencyPreview(){const f=$('offerForm'),price=numberField(f.elements.namedItem('price').value),currency=f.elements.namedItem('currency').value,node=$('offerUsdPreview');node.hidden=price===null||!currency;if(node.hidden)return;const usd=B.toUsd(price,currency,state.cfg),tl=B.toTry(price,currency,state.cfg),tier=numberField(f.elements.namedItem('priceQty').value);node.textContent='Kaynak: '+v5NativePrice(price,currency,true)+' / adet'+(tier?' · '+int(tier)+'+ adet kademesi':'')+' · USD: '+(usd===null?'kur gerekli':fmt(usd,'USD',true))+' · TL: '+(tl===null?'kur gerekli':fmt(tl,'TRY',true))+' · Kaynağın para birimi korunur.';}
const previewFill=fillOfferFromSource;fillOfferFromSource=function(...args){const result=previewFill(...args);updateOfferCurrencyPreview();return result;};
$('offerForm').addEventListener('input',updateOfferCurrencyPreview);$('offerForm').addEventListener('change',updateOfferCurrencyPreview);
const previewOpen=openManual;openManual=function(...args){const result=previewOpen(...args);$('browserBackground').checked=state.cfg.browserBackground!==false;updateOfferCurrencyPreview();return result;};
$('browserBackground').checked=state.cfg.browserBackground!==false;
$('browserBackground').onchange=e=>{state.cfg.browserBackground=!!e.target.checked;persist();};
$('manualDialog').addEventListener('close',()=>{offerImportEpoch++;offerFetchController?.abort();clearTimeout(offerAutoTimer);$('urlFetchBtn').disabled=false;});
