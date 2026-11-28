(function(root){
'use strict';
const vendors=[['ozdisan.com','Özdisan','TR'],['robotistan.com','Robotistan','TR'],['direnc.net','Direnç.net','TR'],['motorobit.com','Motorobit','TR'],['robocombo.com','Robocombo','TR'],['digikey.com.tr','DigiKey','GLOBAL'],['digikey.com','DigiKey','GLOBAL'],['lcsc.com','LCSC','GLOBAL'],['mouser.com.tr','Mouser','GLOBAL'],['mouser.com','Mouser','GLOBAL'],['tme.eu','TME','GLOBAL']];
function supplier(url){try{const host=new URL(url).hostname.toLowerCase().replace(/\.$/,'');const v=vendors.find(([d])=>host===d||host.endsWith('.'+d));return v?{name:v[1],region:v[2],domain:v[0]}:null;}catch{return null;}}
function canonical(url){try{const u=new URL(url);if(!['http:','https:'].includes(u.protocol)||u.username||u.password)return '';u.hash='';u.hostname=u.hostname.toLowerCase().replace(/^www\./,'');for(const k of [...u.searchParams.keys()])if(/^utm_|^(gclid|fbclid|catSequenceId|tab)$/i.test(k)||(supplier(url)?.name==='DigiKey'&&k==='s'))u.searchParams.delete(k);u.searchParams.sort();u.pathname=u.pathname.replace(/\/+$/,'');return u.toString().replace(/\/$/,'');}catch{return '';}}
function identity(url){const v=supplier(url);if(!v)return canonical(url);try{const p=new URL(url).pathname;const id=v.name==='DigiKey'?p.match(/\/products\/detail\/[^/]+\/[^/]+\/(\d+)/)?.[1]:v.name==='Özdisan'?p.match(/-(\d+)\/?$/)?.[1]:v.name==='LCSC'?p.match(/(?:\/|_)(C\d+)\.html$/i)?.[1]?.toUpperCase():null;return id?v.name+'|'+id:canonical(url);}catch{return '';}}
function host(url){try{return new URL(url).hostname;}catch{return 'Geçersiz ürün linki';}}
const sameProduct=(a,b)=>!!identity(a)&&identity(a)===identity(b);
const code=s=>String(s||'').trim().toUpperCase().replace(/\s+/g,'');
function family(s){s=code(s);return s.replace(/(?:,(?:115|215|135|235|HT)|-HT)$/,'').replace(/(?:-TR|TR|T\/R)$/,'');}
function relation(group,offer){const original=code(group.originalMpn||(group.type==='OTHER'?group.comment:'')),candidate=code(offer.mpn);if(!original)return {kind:'value',label:'Değer / kılıf adayı'};if(original===candidate)return {kind:'original',label:'BOM’daki orijinal kod'};return {kind:'alternative',label:family(original)===family(candidate)?'Sipariş kodu farklı · muadil adayı':'Muadil adayı · teknik kontrol gerekli'};}
function sameFamily(a,b){a=code(a);b=code(b);return a!==b&&/[A-Z]/.test(a)&&/\d/.test(a)&&family(a)===family(b);}
function fingerprint(o){return JSON.stringify([canonical(o.url),supplier(o.url)?.name||o.supplier,o.mpn,o.currency,o.tax,o.stock,o.moq,o.multiple,o.actualPackage||'',o.sourceUnitPrice??null,o.sourcePriceQty??null,(o.breaks||[]).map(b=>[b.qty,b.price,b.currency||o.currency])]);}
function priceState(o,cfg={},now=Date.now()){if(!canonical(o.url))return {fresh:false,origin:'invalid',at:o.observedAt||o.checkedAt||'',label:'Ürün linkini düzeltin',reason:'Ürün linki geçersiz'};
 const failed=Date.parse(o.refreshFailedAt||''),confirmed=cfg.quoteConfirmations?.[o.id],confirmedTime=Date.parse(confirmed?.at||''),confirmedValid=confirmed?.fingerprint===fingerprint(o)&&Number.isFinite(confirmedTime)&&(!Number.isFinite(failed)||confirmedTime>failed)&&now-confirmedTime>=-300000&&now-confirmedTime<=86400000;
 if(confirmedValid)return {fresh:true,origin:'confirmed',at:confirmed.at,label:'Fiyat / stok kullanıcı tarafından teyitli'};
 const at=o.observedAt||o.fetchedAt||'',time=Date.parse(at),age=now-time,origin=o.quoteOrigin||'legacy';
 if(Number.isFinite(failed)&&(!Number.isFinite(time)||failed>=time))return {fresh:false,origin,at:at||o.checkedAt||'',label:'Son güncelleme başarısız · fiyat / stok teyidi gerekli',reason:'Fiyat / stok güncellemesi gerekiyor'};
 const fresh=(['live','browser'].includes(origin)||(['manual','pasted'].includes(origin)&&o.quoteVerified))&&Number.isFinite(time)&&age>=-300000&&age<=86400000;
 return {fresh,origin,at:at||o.checkedAt||'',label:fresh?({live:'Herkese açık ürün sayfası · liste fiyatı',browser:'Tarayıcıdaki ürün sayfasından okundu',manual:'Elle girildi',pasted:'Önceki kayıttan aktarıldı'}[origin]):'Eski / doğrulanmamış fiyat · güncelleyin',reason:fresh?'':'Fiyat / stok güncellemesi gerekiyor'};
}
function displayDate(value){if(!value)return 'Tarih yok';const d=new Date(value);if(/^\d{4}-\d{2}-\d{2}$/.test(value)&&!Number.isNaN(d.getTime()))return new Intl.DateTimeFormat('tr-TR',{dateStyle:'short',timeZone:'Europe/Istanbul'}).format(d)+' (saat kayıtlı değil)';return Number.isNaN(d.getTime())?String(value):new Intl.DateTimeFormat('tr-TR',{dateStyle:'short',timeStyle:'short',timeZone:'Europe/Istanbul'}).format(d);}
function repair(o){const s=supplier(o.url);if(!s)return false;const changed=o.supplier!==s.name;if(changed){o.previousSupplier=o.supplier;o.supplier=s.name;o.supplierCorrected=true;}o.region=s.region;return changed;}
root.BOMQuotes={vendors,supplier,host,canonical,identity,sameProduct,code,family,relation,sameFamily,fingerprint,priceState,displayDate,repair};
})(globalThis);
