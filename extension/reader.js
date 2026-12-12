/* Only public product fields leave the supplier tab. No cookies, account fields,
   storage, form values (except public quantity min/step) or full HTML are sent. */
(function(root){
 'use strict';
 const vendors=[['ozdisan.com','Özdisan','TR'],['robotistan.com','Robotistan','TR'],['motorobit.com','Motorobit','TR'],['direnc.net','Direnç.net','TR'],['robocombo.com','Robocombo','TR'],['digikey.com','DigiKey','GLOBAL'],['digikey.com.tr','DigiKey','GLOBAL'],['lcsc.com','LCSC','GLOBAL'],['mouser.com','Mouser','GLOBAL'],['mouser.com.tr','Mouser','GLOBAL'],['tme.eu','TME','GLOBAL']];
 const clean=s=>String(s??'').replace(/\s+/g,' ').trim().slice(0,2000),text=n=>n?.innerText??n?.textContent??'';
 function number(s,integer=false){s=clean(s).replace(/\s/g,'');if(integer){if(/^\d{1,3}(?:[,.]\d{3})+$/.test(s))s=s.replace(/[,.]/g,'');return /^\d+$/.test(s)&&Number(s)<1e12?Number(s):null;}if(s.includes(',')&&s.includes('.'))s=s.lastIndexOf('.')>s.lastIndexOf(',')?s.replace(/,/g,''):s.replace(/\./g,'').replace(',','.');else s=s.replace(',','.');const n=Number(s);return s!==''&&Number.isFinite(n)&&n>=0&&n<1e12?n:null;}
 function currency(s){return /\bUSD\b|\$/.test(s)?'USD':/\bEUR\b|€/.test(s)?'EUR':/\bTRY\b|\bTL\b|₺/.test(s)?'TRY':null;}
 function labelValue(s,label){const e=label.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),m=s.match(new RegExp('(?:^|\\n)[ \\t]*'+e+'(?:[ \\t]*[:：|][ \\t\\r\\n]*|[ \\t]*\\n[ \\t\\r\\n]*|\\t+| {2,})([^\\n]+)','i'));return m?clean(m[1]):null;}
 function fieldsFromLabels(s,f,labels){for(const [key,label]of labels){const v=labelValue(s,label);if(v)f[key]=v;}}
 function numericLabel(s,label){const escaped=label.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');const m=s.match(new RegExp('(?:^|\\n)\\s*'+escaped+'\\s*[:：]?\\s*(?:\\n\\s*)?([\\d.,]+)(?:\\s|$)','i'));return m?number(m[1],true):null;}
function readOzdisanTiers(doc, body) {
 const names = [
  ['Cut Tape', /^(?:Cut\s*Tape|Kesik\s*Bant)\b/i],
  ['AMMO PACK', /^AMMO\s*(?:PACK|BOX)\b/i], ['Bulk', /^(?:Bulk|Dökme)\b/i], ['BOX', /^BOX\b/i],
  ['Tube', /^(?:Tube|Tüp)\b/i], ['Tape & Reel', /^(?:Tape\s*&\s*)?Reel\b/i],
  ['Tray', /^(?:Tray|Tepsi)\b/i]
 ];
 const quantityHeading = /^(?:miktar|adet|quantity|qty)\b/i;
 const unitHeading = /^(?:birim\s*fiyat|unit\s*price)\b/i;
 const totalHeading = /^(?:toplam\s*fiyat|ext(?:ended)?\.?\s*price|total\s*price)\b/i;
 const quantity = /^\d[\d.,]*\+?$/;
 const lines = body.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
 const packagingFrom = line => names.find(([, pattern]) => pattern.test(line))?.[0] || '';
 const prices = value => [...value.matchAll(/(?:([$€₺])\s*(\d[\d.,]*)|(\d[\d.,]*)\s*(USD|EUR|TRY|TL|[$€₺]))/gi)]
  .map(m => ({price:number(m[2] || m[3]), currency:currency((m[1] || m[4]).toUpperCase())}))
  .filter(p => p.price !== null && p.currency);
 const choose = (packaging, rows) => {
  const first = rows[0]?.prices;
  const source = first?.find(p => p.currency !== 'TRY')?.currency || first?.[0]?.currency;
  if (!source) return null;
  const tiers = rows.map(r => ({qty:r.qty, ...r.prices.find(p => p.currency === source)}))
   .filter(r => r.price !== undefined);
  return {packaging, tiers};
 };
 const tables = [];
 for (const table of doc.querySelectorAll('table,[role="table"],[role="grid"]')) {
  if (table.getClientRects && !table.getClientRects().length) continue;
  const rows = [...table.querySelectorAll('tr,[role="row"]')].map(row =>
   [...row.children].filter(cell => cell.matches('th,td,[role="cell"],[role="columnheader"],[role="gridcell"]')).map(cell => text(cell).trim()));
  const header = rows.findIndex(row => row.some(c => quantityHeading.test(c)) &&
   row.some(c => unitHeading.test(c)) && row.some(c => totalHeading.test(c)));
  if (header < 0) continue;
  const qi = rows[header].findIndex(c => quantityHeading.test(c)), pi = rows[header].findIndex(c => unitHeading.test(c));
  let packaging = '';
  for (let node = table, depth = 0; node && depth < 4 && !packaging; node = node.parentElement, depth++) {
   packaging = packagingFrom(text(node.querySelector('caption')).trim());
   for (let sibling = node.previousElementSibling, n = 0; sibling && n < 4 && !packaging; sibling = sibling.previousElementSibling, n++) {
    const label = text(sibling).trim();
    if (label.length < 100) packaging = packagingFrom(label);
   }
  }
  const parsed = choose(packaging, rows.slice(header + 1).map(row => ({
   qty: number((row[qi] || '').replace(/\+$/, ''), true), prices: prices(row[pi] || '')
  })).filter(row => row.qty && row.prices.length));
  if (parsed) tables.push(parsed);
 }
 const preferred = tables.find(table => table.packaging === 'Cut Tape') || tables.find(table => table.packaging);
 if (preferred) return preferred;
 // Some Özdisan layouts use DIVs. The text starts with an identified pricing section
 // and each row repeats the same currencies in the unit and total columns.
 for (const [packaging, pattern] of names) {
  for (let i = 0; i < lines.length; i++) {
   if (!pattern.test(lines[i])) continue;
   const header = i + 1, first = lines[header] || '';
   let j = quantityHeading.test(first) && unitHeading.test(lines[header + 1] || '') &&
    totalHeading.test(lines[header + 2] || '') ? header + 3 :
    /^(?:miktar|adet|quantity|qty)\s+(?:birim\s*fiyat|unit\s*price)\b/i.test(first) && /toplam\s*fiyat|ext\.?\s*price|total\s*price/i.test(first) ? header + 1 : -1;
   if (j < 0) continue;
   if (/^\(?\s*(?:KDV|VAT)\b/i.test(lines[j] || '')) j++;
   const rows = [];
   while (j < lines.length && rows.length < 40) {
    const start = lines[j].match(/^(\d[\d.,]*\+?)(?:\s+(.*))?$/);
    if (!start) break;
    const qty = number(start[1].replace(/\+$/, ''), true);
    let values = prices(start[2] || '');
    j++;
    while (j < lines.length && !quantity.test(lines[j]) && values.length < 6) {
     const next = prices(lines[j]);
     if (!next.length) break;
     values = values.concat(next); j++;
    }
    const split = values.length / 2;
    if (!qty || !split || !Number.isInteger(split) ||
        values.slice(0, split).some((p, index) => p.currency !== values[index + split].currency)) break;
    rows.push({qty, prices:values.slice(0, split)});
   }
   const parsed = choose(packaging, rows);
   if (parsed) return parsed;
  }
 }
 return tables.length === 1 ? tables[0] : null;
}

 function readVisibleTiers(body,headings,defaultCurrency){
  const lines=body.split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
  const quantity=/^\d[\d.,]*\+?$/;
  for(const [packaging,heading] of headings){
   for(let i=0;i<lines.length;i++){
    if(!heading.test(lines[i]))continue;
    const first=lines[i+1]||'';
    const one=/^(?:miktar|adet|quantity|qty)\s+(?:birim\s*fiyat|unit\s*price)\b/i.test(first);
    const three=/^(?:miktar|adet|quantity|qty)$/i.test(first)&&/^(?:birim\s*fiyat|unit\s*price)$/i.test(lines[i+2]||'')&&
     /^(?:toplam\s*fiyat|ext\.?\s*price)/i.test(lines[i+3]||'');
    if(!one&&!three)continue;
    const tiers=[];
    for(let j=i+(one?2:4);j<lines.length&&tiers.length<40;){
     const line=lines[j],cells=line.split(/\t+| {2,}/);
     let qtyCell,priceCell;
     if(cells.length>=2&&quantity.test(cells[0])){qtyCell=cells[0];priceCell=cells[1];j++;}
     else if(quantity.test(line)&&j+2<lines.length){qtyCell=line;priceCell=lines[j+1];j+=3;}
     else {
      const m=line.match(/^(\d[\d.,]*\+?)\s+((?:[$€₺]\s*)?[\d.,]+\s*(?:USD|EUR|TRY|TL)?)(?:\s+|$)/i);
      if(!m)break;
      [,qtyCell,priceCell]=m;j++;
     }
     const qty=number(qtyCell.replace(/\+$/,''),true),digits=priceCell.match(/[\d.,]+/);
     const price=digits?number(digits[0]):null,c=currency(priceCell)||defaultCurrency;
     if(!qty||price===null||!c)break;
     tiers.push({qty,price,currency:c});
    }
    if(tiers.length)return {packaging,tiers};
   }
  }
  return null;
 }

 function read(doc,url){
  const u=new URL(url),vendor=vendors.find(([d])=>u.hostname===d||u.hostname.endsWith('.'+d));if(!vendor)throw Error('Tarayıcı bağlantısı bu tedarikçiyi desteklemiyor.');
  const [domain,supplier,region]=vendor,h1=clean(text(doc.querySelector('h1')));
  if(/just a moment|access denied|verify.*human|checking.*browser|erişim engellendi/i.test(h1+' '+doc.title))return {error:'Tedarikçi tarayıcıda erişim doğrulaması istiyor. Ürün sekmesini kontrol edip işlemi tekrar başlatın.'};
  if(!h1)return {url,fields:{},error:'Ürün başlığı bulunamadı. Sayfanın yüklenmesini / giriş durumunu kontrol edin.'};
  const f={supplier,region,productTitle:h1},result={url,requestedUrl:url,supplier,region,source:'browser',fetchedAt:new Date().toISOString(),fields:f,breaks:[],warnings:[]};
  let body=text(doc.body).slice(0,500000),products=[],schemaOffer=null;
  function visit(o,depth=0){if(depth>8||!o)return;if(Array.isArray(o)){o.slice(0,100).forEach(v=>visit(v,depth+1));return;}if(typeof o!=='object')return;if([o['@type']].flat().includes('Product'))products.push(o);if(o['@graph'])visit(o['@graph'],depth+1);}
  for(const node of doc.querySelectorAll('script[type="application/ld+json"]')){try{if(node.textContent.length<1000000)visit(JSON.parse(node.textContent));}catch{}}
  const product=products.find(p=>p.mpn&&h1.toUpperCase().includes(String(p.mpn).toUpperCase()))||products.find(p=>p.url&&new URL(p.url,url).pathname===u.pathname)||(products.length===1?products[0]:null);
  if(product){
   f.mpn=clean(product.mpn||product.sku||product.name);f.brand=clean(typeof product.brand==='object'?product.brand?.name:product.brand)||clean(typeof product.manufacturer==='object'?product.manufacturer?.name:product.manufacturer);f.notes=clean(product.description);
   schemaOffer=[product.offers].flat().find(o=>o&&number(o.price)!==null&&['TRY','USD','EUR'].includes(o.priceCurrency));
   // An availability flag does not give a stock quantity, MOQ or order multiple.
  }
  const visibleCurrency=body.match(/All prices are in\s*([A-Z]{3})\b/i);if(visibleCurrency){if(!['TRY','USD','EUR'].includes(visibleCurrency[1]))throw Error('Kaynak para birimi '+visibleCurrency[1]+'; desteklenmeyen para birimi dolara çevrilmeden aktarılamaz.');f.currency=visibleCurrency[1];}
  let quantity=null;
  if(supplier==='Özdisan'){
   fieldsFromLabels(body,f,[['brand','Üretici Firma'],['mpn','Üretici Ürün Kodu'],['notes','Ürün Açıklaması'],['actualPackage','Kılıf / Kasa'],['ratedTolerance','Tolerans'],['ratedDielectric','Dielektrik Malzeme']]);
   fieldsFromLabels(body,f,[['ratedResistance','Direnç Değeri'],['ratedResistance','Resistance']]);
   if(!f.brand)fieldsFromLabels(body,f,[['brand','Manufacturer Name'],['brand','Manufacturer']]);
   if(!f.notes)fieldsFromLabels(body,f,[['notes','Product Description']]);
   f.mpn=f.mpn||labelValue(body,'Manufacturer Part Number')||labelValue(body,'Manufacturer Product Code')||h1;
   for(const [key,label]of [['stock','Stok'],['stock','Stock'],['moq','MOQ'],['moq','Minimum Sipariş Miktarı'],['moq','Minimum Sipariş Adedi'],
    ['multiple','Multiple'],['multiple','Sipariş Katı'],['multiple','Order Multiple']]){const n=numericLabel(body,label);if(n!==null)f[key]=n;}
   delete f.price;delete f.currency;
   const tiers=readOzdisanTiers(doc,body);
   if(tiers){f.packaging=tiers.packaging;result.breaks=tiers.tiers;}
  }else if(supplier==='DigiKey'){
   fieldsFromLabels(body,f,[['mpn','Manufacturer Product Number'],['brand','Manufacturer'],['sku','DigiKey Part Number'],['notes','Detailed Description']]);
   const stock=body.match(/\bIn[- ]Stock\s*:\s*([\d,.]+)/i);if(stock)f.stock=number(stock[1],true);
   quantity=doc.querySelector('#quantity-input, input[data-testid="quantity-input"]');
   const tiers=readVisibleTiers(body,[['Cut Tape',/^Cut Tape/i],['Tape & Reel',/^Tape & Reel/i],['Bulk',/^Bulk$/i],['Tube',/^Tube$/i],['Tray',/^Tray$/i]],f.currency);
   if(tiers){
    f.packaging=tiers.packaging;result.breaks=tiers.tiers;
    if(tiers.packaging==='Cut Tape'&&tiers.tiers.some(t=>t.qty===1)){f.moq=1;f.multiple=1;}
   }
   if(/D2.?PAK|TO-263/i.test((labelValue(body,'Supplier Device Package')||'')+' '+f.notes))f.actualPackage='D2PAK';

  }else if(supplier==='Robotistan'){
   const main=doc.querySelector('.product-right')||doc.querySelector('#product-right');body=text(main||doc.body).split('BİRLİKTE SATIN ALINANLAR')[0];
   const mpn=h1.match(/\s[-–]\s*([A-Z][A-Z0-9,/_-]{4,})\s*$/i);if(mpn)f.mpn=mpn[1].toUpperCase();
   f.brand=clean(text(doc.querySelector('#brand-title')))||f.brand;
   for(const [label,tax]of [['KDV Dahil Fiyat','included'],['Fiyat','excluded']]){const m=body.match(new RegExp(label+'\\s*[:：]?\\s*([\\d.,]+)\\s*(TL|TRY|USD|EUR)','i'));if(m){f.price=number(m[1]);f.currency=/TL|TRY/i.test(m[2])?'TRY':m[2].toUpperCase();f.tax=tax;break;}}
   quantity=(main||doc).querySelector('input[id^="ProductCount"]');
   const stock=numericLabel(body,'Stok');if(stock!==null)f.stock=stock;
  }else if(supplier==='LCSC'){
   // Ignore recommendation sections and match the supplier code in the requested URL.
   const requested=u.pathname.match(/(?:\/|_)(C\d+)\.html$/i)?.[1]?.toUpperCase();
   fieldsFromLabels(body,f,[['mpn','MPN'],['brand','Manufacturer'],['sku','LCSC Part #'],['actualPackage','Packaging'],['notes','Key Attributes']]);
   if(f.sku&&requested&&f.sku.toUpperCase()!==requested)throw Error('LCSC ürün kodu bağlantıyla uyuşmuyor.');
   if(requested)f.sku=requested;
   fieldsFromLabels(body,f,[['ratedDielectric','Temperature Coefficient'],['ratedTolerance','Tolerance']]);
   f.brand=(f.brand||'').replace(/Asian Brands.*$/i,'').trim();
   const mainText=body.split(/Products Specifications|Similar Products/i)[0];
   const tiers=readVisibleTiers(mainText,[['Cut Tape',/^(?:Cut Tape|Cut Tape & Reel)\b/i],['Tape & Reel',/^(?:Tape & Reel|Reel)\b/i]]);
   if(tiers){f.packaging=tiers.packaging;result.breaks=tiers.tiers;}
   const stock=mainText.match(/(?:In[- ]Stock|Stock)\s*[:：]?\s*([\d,.]+)/i)||mainText.match(/([\d,.]+)\s*(?:In[- ]Stock|Available)\b/i);if(stock)f.stock=number(stock[1],true);
   for(const [key,label]of [['moq','MOQ'],['multiple','Order Multiple']]){const n=numericLabel(mainText,label);if(n!==null)f[key]=n;}
  }
  const rated=['Voltage Rating','Rated Voltage','Voltage - Rated','Voltage - Supply','Voltage - DC Reverse (Vr) (Max)',
   'Drain to Source Voltage (Vdss)','Drain-Source Voltage (Vdss)','Voltaj Değeri'].map(label=>labelValue(body,label)).find(Boolean);
  const vds=body.match(/Drain to Source Voltage[^\d\n]*\s([\d.,]+\s*V)\b/i)?.[1];
  const explicitCurrent=['Current Rating','Rated Current','Current Rating (Amps)','Continuous Drain Current']
   .map(label=>labelValue(body,label)).find(Boolean);
  const drain=explicitCurrent||body.match(/Current\s*-\s*Continuous Drain[^\n]*\s([\d.,]+\s*A)\b/i)?.[1];
  if(rated||vds)f.ratedVoltage=vds||rated;
  if(drain)f.ratedCurrent=drain;
  if(quantity)for(const [key,attr]of [['moq','min'],['multiple','step']]){const n=number(quantity.getAttribute(attr),true);if(n&&n>0)f[key]=n;}
  if(supplier!=='Özdisan'&&!result.breaks.length){
   const dkId=u.pathname.split('/').pop(),tables=supplier==='DigiKey'?[...doc.querySelectorAll('table[data-testid="pricing-table-'+dkId+'"]')]:[...doc.querySelectorAll('table')];
   for(const table of tables){
    const rows=[...table.querySelectorAll('tr')].map(row=>[...row.querySelectorAll('th,td')].map(cell=>clean(text(cell))));if(!rows.length)continue;
    const qi=rows[0].findIndex(c=>/^(quantity|qty|adet|miktar)/i.test(c)),pi=rows[0].findIndex(c=>/unit\s*price|birim.*fiyat/i.test(c));if(qi<0||pi<0)continue;
    const tiers=[];for(const row of rows.slice(1)){const qty=number(row[qi]?.replace(/\+$/,''),true),cell=row[pi]||'',p=cell.match(/[0-9][0-9.,]*/),price=p?number(p[0]):null,c=currency(cell)||currency(rows[0][pi])||f.currency;if(qty&&price!==null&&c)tiers.push({qty,price,currency:c});}
    if(tiers.length){result.breaks=tiers;break;}
   }
  }
  if(result.breaks.length){result.breaks.sort((a,b)=>a.qty-b.qty);const first=result.breaks[0];Object.assign(f,{price:first.price,priceQty:first.qty,currency:first.currency});}
  // JSON-LD may show an anonymous / default-currency price different from the page.
  // Use it only when the same amount and currency are explicitly visible in the product area.
  else if(f.price===undefined&&schemaOffer&&!['Özdisan','DigiKey','LCSC'].includes(supplier)){
   const visible=text(doc.querySelector('main')||doc.body).slice(0,120000).split(/Related Products|Recommended Products|Birlikte Satın Alınanlar/i)[0];
   for(const line of visible.split('\n')){const c=currency(line),m=line.match(/[0-9][0-9.,]*/);if(c===schemaOffer.priceCurrency&&m&&number(m[0])===number(schemaOffer.price)&&line.trim().length<100){f.price=number(schemaOffer.price);f.currency=c;break;}}
  }
  if(!result.breaks.length&&f.price!==undefined&&f.moq)result.breaks=[{qty:f.moq,price:f.price,currency:f.currency}];
  if(!f.priceQty&&result.breaks.length)f.priceQty=result.breaks[0].qty;
  const pkg=(f.notes||'')+' '+h1,m=pkg.match(/(?:^|[^\d])(0402|0603|0805|1206|1210|2010|2512)(?!\d)/);if(!f.actualPackage&&m)f.actualPackage=m[1];
  for(const key of Object.keys(f))if(f[key]===null||f[key]===''||f[key]===undefined)delete f[key];
  if(!f.mpn)throw Error('Üretici ürün kodu bu sayfadan doğrulanamadı; veri aktarılmadı.');
  for(const [key,label]of [['stock','Stok adedi'],['moq','Minimum adet'],['multiple','Sipariş katı'],['price','Fiyat']])if(f[key]===undefined)result.warnings.push(label+' ürün sayfasında doğrulanamadı; boş bırakıldı.');
  return result;
 }
 root.BOMProductReader={read,number,labelValue};
})(globalThis);
