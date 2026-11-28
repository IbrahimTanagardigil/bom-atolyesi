// Runs only inside the extension's temporary Özdisan tab.
function ozdisanProductLinks(doc, currentUrl) {
 const current = new URL(currentUrl);
 const links = new Map();
 const add = value => {
  try {
   const url = new URL(value, current);
   if (url.origin !== current.origin || !/^\/(?:en\/)?p\/[^/]+\/[^/]+-\d+\/?$/i.test(url.pathname)) return;
   url.search = '';
   url.hash = '';
   const id = url.pathname.match(/-(\d+)\/?$/)[1];
   links.set(id, url.href);
  } catch {}
 };
 for (const a of doc.querySelectorAll('a[href]')) {
  if (a.getClientRects().length) add(a.href);
 }
 add(current.href);
 return [...links.values()];
}

async function searchOzdisanTab(query, phase, previousLinks = []) {
 const here = () => new URL(location.href);
 if (!['www.ozdisan.com','ozdisan.com'].includes(here().hostname) || here().protocol !== 'https:') {
  return {error:'Özdisan araması başka bir siteye yönlendi.'};
 }
 const links = () => {
  // This function is executed in an isolated page context. The helper is installed by the worker.
  return globalThis.BOMOzdisanProductLinks(document,location.href);
 };
 const sleep = ms => new Promise(resolve => setTimeout(resolve,ms));
 const scan = () => [...document.querySelectorAll('input:not([type=hidden])')]
  .filter(el => el.getClientRects().length && !el.disabled);
 const findSearchBox = () => scan().find(el =>
  /anahtar\s*kelime|ürün\s*kodu|keyword|part\s*(?:number|#)|ürün\s*ara|search\s*products/i
   .test([el.placeholder,el.getAttribute('aria-label'),el.title].filter(Boolean).join(' ')))
  || scan().find(el => el.type === 'search' && el.closest('header,[role=banner]'));
 const blocked = () => /just a moment|access denied|verify.*human|doğrulama gerekli|erişim engellendi/i.test(
  document.title + ' ' + (document.querySelector('h1')?.innerText || ''));
 if (blocked()) return {error:'Özdisan tarayıcıda erişim doğrulaması istiyor.',blocked:true};
 if (phase === 'results') {
  const seen = new Set(previousLinks);
  for (let n=0;n<16;n++) {
   if (blocked()) return {error:'Özdisan tarayıcıda erişim doğrulaması istiyor.',blocked:true};
   const found = links().filter(url => !seen.has(url));
   if (found.length) return {links:found.slice(0,20)};
   if (/sonuç bulunamadı|ürün bulunamadı|no (?:products|results) found/i.test((document.body?.innerText || '').slice(0,20000))) return {links:[]};
   await sleep(350);
  }
  return {links:[],unconfirmed:true};
 }
 let input;
 for (let n=0;n<12 && !(input=findSearchBox());n++) await sleep(300);
 if (!input) return {error:'Özdisan ürün arama alanı bulunamadı.'};
 const before = links();
 const known = new Set(before);
 input.focus();
 const value = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;
 value.call(input,query);
 input.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertText',data:query}));
 input.dispatchEvent(new Event('change',{bubbles:true}));
 // Prefer the site's search suggestions/results. A real form/link handles any navigation.
 for (let n=0;n<9;n++) {
  await sleep(350);
  const found = links().filter(url => !known.has(url));
  if (found.length) return {links:found.slice(0,20),before};
 }
 const form = input.form;
 const validForm = form && form.method.toLowerCase() === 'get' &&
  new URL(form.action,location.href).origin === here().origin;
 const searchButton = validForm && [...form.querySelectorAll('button,input[type=submit]')].find(el =>
  el.type === 'submit' && el.getClientRects().length && !el.disabled);
 if (searchButton) setTimeout(() => searchButton.click(),0);
 else if (validForm) setTimeout(() => form.requestSubmit(),0);
 else setTimeout(() => {
  for (const type of ['keydown','keypress','keyup']) {
   input.dispatchEvent(new KeyboardEvent(type,{key:'Enter',code:'Enter',keyCode:13,which:13,bubbles:true,cancelable:true}));
  }
 },0);
 return {submitted:true,before};
}

globalThis.BOMOzdisanProductLinks = ozdisanProductLinks;
