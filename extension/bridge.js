(() => {
 'use strict';
 const local=location.protocol==='http:'&&['localhost','127.0.0.1'].includes(location.hostname);

 if(!local||window.top!==window||!/^\/(?:index\.html)?$/.test(location.pathname))return;
 const announce = id => window.postMessage({channel:'BOM_BROWSER_LINK_V1',id,type:'ready',version:7},location.origin);
 let pending = false;
 window.addEventListener('message',async event => {
  const m = event.data;
  if (event.source !== window || event.origin !== location.origin || !['BOM_APP_LINK_V1','BOM_APP_LINK_V2','BOM_APP_LINK_V3','BOM_APP_LINK_V4','BOM_APP_LINK_V5'].includes(m?.channel) ||
      typeof m.id !== 'string' || m.id.length > 100 || !document.querySelector('#offerForm') ||
      !document.querySelector('#seedData')) return;
  const send = data => window.postMessage({channel:'BOM_BROWSER_LINK_V1',id:m.id,...data},location.origin);
  if (m.type === 'ping') return announce(m.id);
  const catalog = m.channel === 'BOM_APP_LINK_V5';
  const modern = catalog || m.channel === 'BOM_APP_LINK_V4';
  if (catalog && m.type === 'release') {
   await chrome.runtime.sendMessage({type:'BOM_RELEASE_CATALOG_V5',catalogId:m.catalogId}).catch(()=>{});
   return;
  }
  if (modern && m.type === 'cancel') {
   await chrome.runtime.sendMessage({type:'BOM_CANCEL_REQUEST_V4',requestId:m.id}).catch(()=>{});
   return;
  }
  if (!['read','search'].includes(m.type)) return;
  if (!modern && pending) return send({type:'error',error:'Tarayıcı başka bir ürün okuyor.'});
  if (!modern) pending = true;
  try {
   const message = m.type === 'search' ? {type:'BOM_SEARCH_CATALOG_V3',supplier:m.supplier||'Özdisan',query:m.query}
    : {type:'BOM_READ_PRODUCT_V1',url:m.url,background:m.background!==false,transient:m.transient===true};
   if (modern) message.requestId = m.id;
   if (catalog) {message.catalogId = m.catalogId;message.thorough=m.thorough===true;}
   if (catalog && m.type==='search') message.criteria = m.criteria;
   if (catalog && m.type==='read') message.temporaryRead = m.temporaryRead===true;
   const result = await chrome.runtime.sendMessage(message);
   if (result?.error || !result) throw Error(result?.error || 'Tarayıcı bağlantısına ulaşılamadı.');
   send({type:'result',data:result});
  } catch (error) {send({type:'error',error:error.message});}
  finally {if (!modern) pending = false;}
 });
 announce('installed');
})();
