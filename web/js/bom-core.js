(function(root){
 'use strict';
 const observed=new Map();
 const key=value=>String(value||'').trim().toUpperCase();
 function rating(value,unit,bare=false){
  const text=String(value??'').trim();
  const match=text.match(unit==='V'?/(?<![\w.])(\d+(?:[.,]\d+)?)\s*(k?V)(?:DC|AC)?\b/i:/(?<![\w.])(\d+(?:[.,]\d+)?)\s*([mµu]?A)\b/i);
  if(match){
   const factor={KV:1000,MA:.001,'ΜA':1e-6,UA:1e-6};
   return Number(match[1].replace(',','.'))*(factor[match[2].toUpperCase()]||1)||null;
  }
  return bare&&/^\d+(?:[.,]\d+)?$/.test(text)?Number(text.replace(',','.'))||null:null;
 }
 function groupSpec(group){
  const rows=group.rows||[],ids=new Set(rows.map(r=>key(r.mpn)).filter(Boolean));
  const mpn=key(group.originalMpn||group.comment);
  const verified=ids.size<=1?observed.get(mpn):null;
  const isMosfet=verified?.kind==='MOSFET'||/mosfet|\bvds\b/i.test([group.comment,...rows.flatMap(r=>[r.category,r.notes])].join(' '));
  const values=(field,unit)=>[...new Set(rows.map(r=>rating(r[field],unit,true)||rating(r.comment,unit)||rating(r.notes,unit)).filter(Boolean))];
  const v=values('voltage','V'),a=values('current','A');
  return {type:isMosfet?'MOSFET':group.type,voltage:v.length===1?v[0]:v.length?null:rating(group.comment,'V')||verified?.voltage||null,
   current:a.length===1?a[0]:a.length?null:rating(group.comment,'A')||verified?.current||null,verified};
 }
 function effective(g,cfg){
  const spec=groupSpec(g),over=cfg?.edits?.[g.id]?.electrical||{};
  return {...g,spec:{...spec,voltage:over.voltage??spec.voltage,current:over.current??spec.current}};
 }
 function display(g,cfg,missing=false){
  const spec=effective(g,cfg).spec;
  let label=g.comment;
  if(spec.voltage&&!rating(label,'V'))label+=(spec.type==='C'?'/':' · ')+spec.voltage+'V';
  if(spec.current&&!rating(label,'A'))label+=' · '+spec.current+'A';
  if(missing&&['C','MOSFET'].includes(spec.type)&&!spec.voltage)label+=' · gerilim belirtilmemiş';
  if(missing&&spec.type==='MOSFET'&&!spec.current)label+=' · akım belirtilmemiş';
  return label;
 }
 function splitKey(row){
  const value=(field,unit)=>rating(row[field],unit,true)||rating(row.comment,unit)||rating(row.notes,unit)||0;
  return value('voltage','V')+'V/'+value('current','A')+'A';
 }
 function learn(g,f,sourceUrl){
  const mpn=key(g.originalMpn||g.comment);
  if(!mpn||mpn!==key(f.mpn))return;
  const type=groupSpec(g).type;
  let voltage=rating(f.ratedVoltage,'V',true),current=rating(f.ratedCurrent,'A',true);
  if(!voltage&&type==='C'){
   const vs=new Set([...String(f.notes||'').matchAll(/(?<![\w.])(\d+(?:[.,]\d+)?)\s*V(?:DC|AC)?\b/gi)].map(m=>Number(m[1].replace(',','.'))));
   if(vs.size===1)voltage=[...vs][0];
  }
  if(voltage||current){
   const previous=observed.get(mpn)||{};
   const ratedCurrent=current||previous.current||null;
   const dielectric=String(f.ratedDielectric||'').trim()||previous.dielectric||'';
   const tolerance=String(f.ratedTolerance||'').trim()||previous.tolerance||'';
   observed.set(mpn,{kind:type,voltage:previous.voltage||voltage,current:ratedCurrent,dielectric,tolerance,
    sourceUrl:previous.sourceUrl||sourceUrl||''});
  }
 }
 root.BOMSpecs={rating,groupSpec,effective,display,splitKey,learn,reset:()=>observed.clear()};
})(globalThis);

(function(root){
'use strict';
const clean=s=>String(s??'').trim();
const key=s=>clean(s).toLocaleLowerCase('tr-TR').replace(/[ıİ]/g,'i').replace(/[^a-z0-9]/g,'');
function valueNumber(s,type){
 if(type==='R'){
  const ohms=clean(s).match(/^(\d+(?:[.,]\d+)?)\s*([ukKmMµμGg]?)\s*(?:[ΩΩ]|[Oo][Hh][Mm][Ss]?)$/u);
  if(ohms)return Number(ohms[1].replace(',','.'))*({'':1,u:1e-6,'µ':1e-6,'μ':1e-6,m:1e-3,k:1e3,K:1e3,M:1e6,G:1e9,g:1e9}[ohms[2]]);
 }
 s=clean(s).replace(/[µμ]/g,'u').replace(/[ΩΩ]/g,'').replace(/,/g,'.').replace(/\s/g,'');
 if(type==='R'){
  let m=s.match(/^(\d+)([RrKkMm])(\d+)$/);if(m)return Number(m[1]+'.'+m[3])*({r:1,k:1e3,m:1e6}[m[2].toLowerCase()]);
  m=s.match(/^(\d+(?:\.\d+)?)([RrKkMm])?$/);if(m)return Number(m[1])*({r:1,k:1e3,m:1e6}[String(m[2]||'r').toLowerCase()]);
 }else{const m=s.match(/^(\d+(?:\.\d+)?)\s*([pnumk]?)\s*[fFhH]$/i);if(m)return Number(m[1])*({'':1,p:1e-12,n:1e-9,u:1e-6,m:1e-3,k:1e3}[m[2].toLowerCase()]);}
 return null;
}
function footprint(raw){
 const s=clean(raw),u=s.toUpperCase();let m;
 if(/^(?:C|R|L)?805(?:$|[_ -])/.test(u))return footprint(s.replace(/^(?:[CRL])?805/i,'0805'));
 if((m=u.match(/CAP-TH_BD([\d.]+)-P([\d.]+)(?:-D([\d.]+))?/)))return {family:`RADIAL-${Number(m[1])}-${Number(m[2])}`,label:`THT Ø${Number(m[1])} mm · P${Number(m[2])} mm`,diameter:+m[1],pitch:+m[2],raw:s};
 if((m=u.match(/(?:^|[CLR]|LED)(0402|0603|0805|1206|1210|2010|2512)/))){const sz={'0402':'1 × 0,5','0603':'1,6 × 0,8','0805':'2 × 1,25','1206':'3,2 × 1,6','1210':'3,2 × 2,5','2010':'5 × 2,5','2512':'6,3 × 3,2'};return {family:m[1],label:`${m[1]} · ${sz[m[1]]} mm`,raw:s};}
 const sot=u.match(/\b(?:T?SOT)[- ]?23[- ]?([34568])(?:L|N)?(?=$|[^A-Z0-9])/);
 if(sot)return {family:'SOT23',label:'SOT23-'+sot[1]+' · '+sot[1]+' pin',raw:s,pins:Number(sot[1])};
 const families=[[/TO-?263-5/,'TO263-5','D²PAK / TO263 · 5 pin'],[/D[²2]-?PAK|TO-?263/,'D2PAK','D²PAK / TO263'],[/TO-?252/,'TO252','DPAK / TO252'],[/TO-?263-5/,'TO263-5','D²PAK / TO263 · 5 pin'],[/SOT-?23/,'SOT23','SOT23 · 3 pin'],[/SOIC-?8/,'SOIC8','SOIC8 · P1,27 mm'],[/SOT-?223/,'SOT223','SOT223'],[/DIP-?4/,'DIP4','DIP4 · sıra arası 7,6 mm'],[/LL-?34/,'MINIMELF','MiniMELF / LL34'],[/SMC_/,'SMC','SMC / DO214AB'],[/SMA_|DO-214AC/,'SMA','SMA / DO214AC'],[/ESP32-S3-WROOM-1/,'ESP32-S3-WROOM-1','ESP32-S3-WROOM-1 · 18 × 25,5 mm']];
 for(const [re,family,label]of families)if(re.test(u))return {family,label,raw:s};
 if((m=u.match(/IND-SMD_L([\d.]+)-W([\d.]+)/)))return {family:`IND-${+m[1]}-${+m[2]}`,label:`SMD ${+m[1]} × ${+m[2]} mm`,length:+m[1],width:+m[2],raw:s};
 if((m=u.match(/CONN-TH_(\d+)P-P([\d.]+)-L([\d.]+)-W([\d.]+)/)))return {family:`TERM-${+m[1]}-${+m[2]}`,label:`${+m[1]} kutup · P${+m[2]} mm · ${+m[3]} × ${+m[4]} mm`,pitch:+m[2],pins:+m[1],raw:s};
 if((m=u.match(/DG127-([\d.]+)-(\d+)P/)))return {family:`TERM-${+m[2]}-${+m[1]}`,label:`${+m[2]} kutup DG127 · P${+m[1]} mm`,pitch:+m[1],pins:+m[2],raw:s};
 if((m=u.match(/HDR-TH_(\d+)P-P([\d.]+)-V-F/)))return {family:`FEMALE-${+m[1]}-${+m[2]}`,label:`Dişi ${+m[1]} pin · P${+m[2]} mm · düz`,pins:+m[1],pitch:+m[2],raw:s};
 if((m=u.match(/SW-SMD_L([\d.]+)-W([\d.]+)-LS([\d.]+)/)))return {family:`TACT-${+m[1]}-${+m[2]}-${+m[3]}`,label:`SMD ${+m[1]} × ${+m[2]} mm · uç açıklığı ${+m[3]} mm`,raw:s};
 return {family:u,label:s||'Kılıf belirtilmemiş',raw:s};
}
function classify(row){
 const fp=footprint(row.footprint),c=clean(row.comment),d=clean(row.designator).toUpperCase();
 let type=/^R\d/.test(d)||/^R\d{4}/i.test(row.footprint)?'R':/^C\d/.test(d)||/^C\d{4}/i.test(row.footprint)?'C':/^L\d/.test(d)?'L':/^LED/.test(d)?'LED':'OTHER';
 if(['R','C','L','LED','OTHER'].includes(row.kind))type=row.kind;
 const numeric=valueNumber(c,type);let value=numeric!==null?Number(numeric.toPrecision(12)).toString():c.toUpperCase();
 if(type==='LED')value=/_GREEN/.test(row.footprint.toUpperCase())?'GREEN':/_RED/.test(row.footprint.toUpperCase())?'RED':c.toUpperCase();
 if(/^BC817$/i.test(c))value='BC817';
 if(fp.family==='ESP32-S3-WROOM-1'&&/2.4/i.test(c))value=clean(row.mpn)||'ESP32-S3-WROOM-1';
 return {type,value,numeric,fp,matchKey:`${type}|${value}|${fp.family}`};
}
function groupRows(rows){
 const map=new Map(),variants=new Map(),partNumbers=new Map();
 for(const row of rows){
  if(!row.comment||!row.footprint)continue;
  const id=classify(row).matchKey;
  if(!variants.has(id))variants.set(id,new Set());
  variants.get(id).add(BOMSpecs.splitKey(row));
  if(!partNumbers.has(id))partNumbers.set(id,new Set());
  partNumbers.get(id).add(clean(row.mpn).toUpperCase());
 }
 rows.forEach((row,i)=>{const r={...row,id:String(row.id??i+1),quantity:Number(row.quantity)};if(!r.comment||!r.footprint||!Number.isFinite(r.quantity)||r.quantity<=0)return;
  const cls=classify(r);
   const hasMultipleParts=partNumbers.get(cls.matchKey)?.size>1;
   if(hasMultipleParts||variants.get(cls.matchKey)?.size>1){
    cls.matchKey=[cls.type,cls.value,BOMSpecs.splitKey(r),...(hasMultipleParts?['MPN='+encodeURIComponent(clean(r.mpn).toUpperCase())]:[]),cls.fp.family].join('|');
    cls.ratingVariant=true;
   }
   if(!map.has(cls.matchKey))map.set(cls.matchKey,{id:cls.matchKey,...cls,comment:r.comment,quantity:0,designators:[],rows:[],originalMpn:r.mpn||''});
  const g=map.get(cls.matchKey);g.quantity+=r.quantity;g.designators.push(...clean(r.designator).split(/[,;\s]+/).filter(Boolean));g.rows.push(r);
 });
 return [...map.values()].map(g=>({...g,quantity:Number(g.quantity.toFixed(8)),designators:[...new Set(g.designators)]}));
}
const baseNeed=(g,cfg)=>Math.ceil(g.quantity*Math.max(1,Number(cfg.boards)||1)*(1+Math.max(0,Number(cfg.spare)||0)/100));
const isManual=(g,cfg)=>Number.isSafeInteger(cfg.edits?.[g.id]?.requiredOverride)&&cfg.edits[g.id].requiredOverride>0;
const need=(g,cfg)=>isManual(g,cfg)?cfg.edits[g.id].requiredOverride:baseNeed(g,cfg);
function orderQuantity(required,offer){const moq=Number(offer.moq),multiple=Number(offer.multiple);if(!Number.isFinite(moq)||moq<1||!Number.isFinite(multiple)||multiple<1)return null;return Math.ceil(Math.max(required,moq)/multiple)*multiple;}
function priceAt(offer,qty){const xs=(offer.breaks||[]).filter(x=>Number(x.qty)<=qty&&Number.isFinite(Number(x.price))&&Number(x.price)>=0).sort((a,b)=>b.qty-a.qty);return xs.length?Number(xs[0].price):null;}
function toTry(amount,currency,cfg){
 if(amount===null||amount===undefined||!Number.isFinite(amount))return null;
 if(currency==='TRY')return amount;
 if(currency==='USD')return Number(cfg.usd)>0?amount*Number(cfg.usd):null;
 if(currency==='EUR')return Number(cfg.eurUsd)>0&&Number(cfg.usd)>0?amount*Number(cfg.eurUsd)*Number(cfg.usd):Number(cfg.eur)>0?amount*Number(cfg.eur):null;
 return null;
}
function toUsd(amount,currency,cfg){
 if(amount===null||amount===undefined||!Number.isFinite(amount))return null;
 if(currency==='USD')return amount;
 if(currency==='EUR'&&Number(cfg.eurUsd)>0)return amount*Number(cfg.eurUsd);
 const tl=toTry(amount,currency,cfg);return tl!==null&&Number(cfg.usd)>0?tl/Number(cfg.usd):null;
}
function technicalApproved(g,o,cfg){const manual=cfg.confirmations?.[g.id]?.[o.id]?.technical;const relation=globalThis.BOMQuotes?.relation(g,o),differentPackage=o.actualPackage&&footprint(o.actualPackage).family!==g.fp.family;return o.compatibility!=='incompatible'&&(typeof manual==='boolean'?manual:o.compatibility==='verified'&&relation?.kind!=='alternative'&&!differentPackage);}
function evaluate(g,o,cfg){
 const required=need(g,cfg),qty=orderQuantity(required,o),unit=qty===null?null:priceAt(o,qty),stock=typeof o.stock==='number'?o.stock:null;
 let reason=o.compatibility==='incompatible'?'Ölçü / işlev uymuyor':!technicalApproved(g,o,cfg)?'Teknik teyit gerekiyor':qty===null?'MOQ / paket katı bilinmiyor':stock===null?'Stok adedi teyit edilmeli':stock<qty?'Stok yetersiz':unit===null?'Fiyat gerekiyor':'';
 const freshness=globalThis.BOMQuotes?.priceState(o,cfg);if(!reason&&freshness&&!freshness.fresh)reason=freshness.reason;const total=unit===null||qty===null?null:unit*qty,tryTotal=total===null?null:toTry(total,o.currency,cfg);
 return {offer:o,required,qty,unit,total,tryTotal,eligible:!reason,reason,excess:qty===null?null:qty-required};
}
function functionalPartIdentity(code,family){const m=clean(code).toUpperCase().match(/^MCP6002T?-(I|E)\/SN(?:VAO)?$/);return m&&family==='SOIC8'?`MCP6002|${m[1]}|SOIC8`:null;}
function matchesGroup(g,o){if(o.matchKey===g.matchKey)return true;if(g.ratingVariant)return false;if(globalThis.BOMQuotes?.sameFamily(g.originalMpn||g.comment,o.mpn)&&g.fp.family===String(o.matchKey||'').split('|').at(-1))return true;const a=functionalPartIdentity(g.comment,g.fp.family)||functionalPartIdentity(g.originalMpn,g.fp.family),b=functionalPartIdentity(o.mpn,String(o.matchKey||'').split('|').at(-1));return !!a&&a===b;}
function rankOptions(g,offers,cfg){
 const scored=offers.filter(o=>matchesGroup(g,o)&&(!cfg.suppliers?.length||cfg.suppliers.includes(o.supplier))).map(o=>evaluate(g,o,cfg));
 const currencyOrder=['EUR','USD','TRY'];
 const cmp=(a,b)=>{if(a.eligible!==b.eligible)return a.eligible?-1:1;if(a.tryTotal!==null&&b.tryTotal!==null)return a.tryTotal-b.tryTotal;
  if(a.offer.currency===b.offer.currency)return (a.total??Infinity)-(b.total??Infinity);
  if(a.offer.supplier!==b.offer.supplier)return a.offer.supplier==='Özdisan'?-1:b.offer.supplier==='Özdisan'?1:0;
  return currencyOrder.indexOf(a.offer.currency)-currencyOrder.indexOf(b.offer.currency);
 };
 scored.sort(cmp);let candidates=scored.filter(x=>x.eligible);
 if(cfg.mode==='ozdisan'){const oz=candidates.filter(x=>x.offer.supplier==='Özdisan');if(oz.length)candidates=oz;}
 let chosen=candidates[0]||null;
 if(chosen&&cfg.mode==='optimum'){
  const good=candidates.filter(x=>x.offer.brandTier==='preferred'&&((x.tryTotal!==null&&chosen.tryTotal!==null&&x.tryTotal<=chosen.tryTotal*1.25)||(x.offer.currency===chosen.offer.currency&&x.total<=chosen.total*1.25)));
  if(good.length)chosen=good.sort(cmp)[0];
 }
 return {options:scored,recommended:chosen?.offer.id||null,mixedCurrency:scored.filter(x=>x.eligible).some(x=>toTry(1,x.offer.currency,cfg)===null)&&new Set(scored.filter(x=>x.eligible).map(x=>x.offer.currency)).size>1};
}
function purchaseLines(groups,offers,cfg,selections={}){
 const pending=[],cancelled=[],combined=new Map();
 for(const g of groups){if(cfg.edits?.[g.id]?.cancelled){cancelled.push(g);continue;}const rank=rankOptions(g,offers,cfg),id=Object.prototype.hasOwnProperty.call(selections,g.id)?selections[g.id]:rank.recommended;const o=offers.find(x=>x.id===id&&matchesGroup(g,x)&&(!cfg.suppliers?.length||cfg.suppliers.includes(x.supplier)));
  if(!o){pending.push({group:g,reason:Object.prototype.hasOwnProperty.call(selections,g.id)?'Seçim kullanıcı tarafından bekletildi':rank.options[0]?.reason||'Teklif bulunamadı'});continue;}
  const ev=evaluate(g,o,cfg);if(!ev.eligible){pending.push({group:g,offer:o,reason:ev.reason});continue;}
  const k=`${o.supplier}|${o.sku||o.mpn}|${o.brand||''}|${o.packaging||''}|${o.actualPackage||''}|${o.currency}`;
  if(!combined.has(k))combined.set(k,{offer:o,required:0,groups:[],designators:[]});
  const line=combined.get(k);line.required+=ev.required;line.groups.push(g);line.designators.push(...g.designators);
 }
 const lines=[];
 for(const line of combined.values()){const {offer:o}=line,qty=orderQuantity(line.required,o),unit=priceAt(o,qty);if(qty>o.stock||unit===null){line.groups.forEach(g=>pending.push({group:g,reason:qty>o.stock?'Birleşik sipariş için stok yetersiz':'Birleşik sipariş için fiyat yok'}));continue;}
 lines.push({...line,qty,unit,total:qty*unit,excess:qty-line.required,tryTotal:toTry(qty*unit,o.currency,cfg)});}
 return {lines:lines.sort((a,b)=>a.offer.supplier.localeCompare(b.offer.supplier,'tr')),pending,cancelled};
}
function normalizeRows(matrix){
 const aliases={quantity:['quantity','qty','miktar','adet'],comment:['comment','value','deger','açıklama','aciklama'],footprint:['footprint','package','kilif','kılıf'],designator:['designator','reference','references','referans'],mpn:['manufacturerpart','manufacturerpartnumber','mpn','ureticiparcakodu'],
 manufacturer:['manufacturer','manufacturername','üretici'],supplierPart:['supplierpart','supplierpartnumber','tedarikciparcakodu','lcscpartnumber','lcscpart','lcsc','lcscpartno','jlcpcbpartnumber','jlcpcbpart'],
 supplier:['supplier','tedarikçi'],category:['secondarycategory','category','primarycategory','kategori'],
 voltage:['voltagerating','ratedvoltage','voltage','voltagev','gerilim','gerilimv','voltaj','voltajv','vds','vdsv'],
 current:['draincurrent','ratedcurrent','current','currenta','akım','akıma','idamax'],
 notes:['notes','not','specifications','technicalspecifications','tekniknot']};
 const headerIndex=matrix.findIndex(row=>row.some(x=>aliases.quantity.map(key).includes(key(x)))&&row.some(x=>aliases.footprint.map(key).includes(key(x))));
 if(headerIndex<0)throw new Error('Quantity / Miktar ve Footprint / Kılıf başlıkları bulunamadı.');
 const h=matrix[headerIndex].map(key),col={};for(const [name,names]of Object.entries(aliases)){let idx=-1;for(const a of names){idx=h.indexOf(key(a));if(idx>=0)break;}col[name]=idx;}
 if(col.comment<0)throw new Error('Comment / Değer sütunu bulunamadı.');
 const rows=[],skipped=[];
 matrix.slice(headerIndex+1).forEach((row,i)=>{if(row.every(x=>!clean(x)))return;let q=Number(clean(row[col.quantity]).replace(',','.'));if(!Number.isFinite(q)||q<=0||!clean(row[col.comment])||!clean(row[col.footprint])){skipped.push(headerIndex+i+2);return;}rows.push({id:String(headerIndex+i+2),quantity:q,comment:clean(row[col.comment]),footprint:clean(row[col.footprint]),designator:col.designator<0?'':clean(row[col.designator]),mpn:col.mpn<0?'':clean(row[col.mpn]),...Object.fromEntries(
 ['manufacturer','supplierPart','supplier','category','voltage','current','notes'].map(field=>[field,col[field]<0?'':clean(row[col[field]])]))});});
 if(!rows.length)throw new Error('Geçerli BOM satırı bulunamadı.');return {rows,skipped};
}
function parseCSV(text){text=String(text).replace(/^\uFEFF/,'');const first=text.split(/\r?\n/)[0],delim=[';',',','\t'].sort((a,b)=>first.split(b).length-first.split(a).length)[0];let rows=[],row=[],cell='',quoted=false;
 for(let i=0;i<text.length;i++){const ch=text[i];if(ch==='"'){if(quoted&&text[i+1]==='"'){cell+='"';i++;}else quoted=!quoted;}else if(ch===delim&&!quoted){row.push(cell);cell='';}else if((ch==='\n'||ch==='\r')&&!quoted){if(ch==='\r'&&text[i+1]==='\n')i++;row.push(cell);rows.push(row);row=[];cell='';}else cell+=ch;}if(quoted)throw new Error('CSV içinde kapanmamış tırnak var.');if(cell||row.length){row.push(cell);rows.push(row);}return rows;
}
function csv(matrix){return '\uFEFF'+matrix.map(row=>row.map(v=>'"'+String(v??'').replace(/^[=+@-]/,"'$&").replaceAll('"','""')+'"').join(';')).join('\r\n');}
root.BOMCore={clean,key,valueNumber,footprint,classify,groupRows,baseNeed,isManual,need,orderQuantity,priceAt,toTry,toUsd,technicalApproved,evaluate,functionalPartIdentity,matchesGroup,rankOptions,purchaseLines,normalizeRows,parseCSV,csv};
})(typeof globalThis!=='undefined'?globalThis:this);
