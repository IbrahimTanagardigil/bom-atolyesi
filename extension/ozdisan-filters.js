async function scanOzdisanFilters(criteria, phase) {
 const site=BOMCatalogSites.find('Özdisan'), here=new URL(location.href);
 const type=criteria.type||'C';
 if(!BOMCatalogSites.belongs(site,here)||here.pathname!==BOMCatalogSites.ozdisanCategories[type])return {links:[],unconfirmed:true};
 const text=el=>(el.innerText||el.textContent||'').trim();
 const norm=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/ı/g,'i').toLowerCase().replace(/\s*\/\s*/g,' / ').replace(/\s+/g,' ').trim();
 const visible=el=>!!el.getClientRects().length&&!el.disabled;
 const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
 const blocked=()=>/just a moment|access denied|verify.*human|request blocked|checking.*browser|erişim engellendi/i.test(
  document.title+' '+(document.querySelector('h1')?.innerText||''));
 const exact=(a,b)=>Math.abs(a-b)<=Math.max(Math.abs(b)*1e-8,1e-16);
 const capacitance=value=>{
  const m=norm(value).match(/^(\d+(?:[.,]\d+)?)\s*([pnuµμm]?)f$/);
  return m?Number(m[1].replace(',','.'))*({'':1,p:1e-12,n:1e-9,u:1e-6,'µ':1e-6,'μ':1e-6,m:1e-3}[m[2]]):NaN;
 };
 const voltage=value=>{
  const m=norm(value).match(/^(\d+(?:[.,]\d+)?)\s*(k?)v(?:dc)?$/);
  return m?Number(m[1].replace(',','.'))*(m[2]?1000:1):NaN;
 };
 const resistance=value=>{
  const m=value.match(/^(\d+(?:[.,]\d+)?)\s*([ukKmMµμGg]?)\s*(?:[ΩΩ]|[Oo][Hh][Mm][Ss]?)$/u);
  return m?Number(m[1].replace(',','.'))*({'':1,u:1e-6,'µ':1e-6,'μ':1e-6,m:1e-3,k:1e3,K:1e3,M:1e6,G:1e9,g:1e9}[m[2]]):NaN;
 };
 const valueLabel=type==='R'?'direnc degeri':'kapasitans';
 const packageLabel='kilif / kasa', voltageLabel='voltaj degeri';
 const packagePattern=new RegExp('^'+criteria.package+'(?:\\s|$)');
 const packageMatches=value=>packagePattern.test(value)&&(type!=='R'||!/\b(?:wide|reverse|genis|ters)\b/.test(norm(value)));
 const valueMatches=value=>exact((type==='R'?resistance:capacitance)(value),criteria.value);
 const voltMatches=value=>type==='R'||!criteria.voltage||exact(voltage(value),criteria.voltage);
 const partCode=anchors=>anchors.map(a=>text(a)).find(value=>/^[A-Z0-9][A-Z0-9._/+()-]{2,99}$/i.test(value)&&/\d/.test(value)&&/[A-Z]/i.test(value))||'';

 function stock(value) {
  if(/stokta yok|stok talep|out of stock/i.test(value))return 0;
  const line=value.split('\n').map(s=>s.trim()).find(s=>/^(?:\d+|\d{1,3}(?:[., \u00a0]\d{3})+)(?:\s+(?:stokta|in stock))?$/i.test(s));
  if(!line)return null;
  const count=Number(line.replace(/\s+(?:stokta|in stock)$/i,'').replace(/[.,\s]/g,''));
  return Number.isSafeInteger(count)?count:null;
 }

 function tableRows() {
  const found=new Map();
  for(const table of document.querySelectorAll('table,[role="table"],[role="grid"],[role="treegrid"]')){
   if(!visible(table))continue;
   const rows=[...table.querySelectorAll('tr,[role="row"]')].slice(0,105);
   const getCells=row=>[...row.querySelectorAll('td,th,[role="cell"],[role="gridcell"],[role="columnheader"]')];
   const labels=['stok',packageLabel,valueLabel,voltageLabel,'tolerans','dielektrik malzeme'];
   const required=type==='R'?labels.slice(0,3):labels.slice(0,4);
   const header=rows.map(row=>getCells(row).map(cell=>norm(text(cell))))
    .find(cells=>required.every(label=>cells.includes(label)));
   if(!header)continue;
   const indices=labels.map(label=>header.indexOf(label));
   for(const row of rows){
    const cells=getCells(row);
    const values=indices.map(i=>i>=0&&cells[i]?text(cells[i]):'');
    if(!packageMatches(values[1])||!valueMatches(values[2])||!voltMatches(values[3]))continue;
    const anchors=[...row.querySelectorAll('a[href]')].filter(a=>BOMCatalogSites.product(site,a.href,here.href));
    if(!anchors.length)continue;
    const url=BOMCatalogSites.product(site,anchors[0].href,here.href);
    const mpn=partCode(anchors.filter(a=>BOMCatalogSites.product(site,a.href,here.href)===url));
    found.set(url,{url,mpn,stock:stock(values[0]),package:values[1].slice(0,45),
     [type==='R'?'resistance':'capacitance']:values[2].slice(0,36),voltage:values[3].slice(0,36),
     tolerance:values[4].slice(0,35),dielectric:values[5].slice(0,35)});
   }
  }
  if(!found.size){
   const links=[...document.querySelectorAll('a[href]')].slice(0,450);
   for(const anchor of links){
    const url=BOMCatalogSites.product(site,anchor.href,here.href);
    if(!url||found.has(url)||!visible(anchor))continue;
    for(let card=anchor.parentElement,depth=0;card&&depth<6;card=card.parentElement,depth++){
     const raw=text(card);
     if(raw.length>2600)break;
     const listing=raw.match(/(?:^|\n)\s*([\d,. \u00a0]+)\s*\n\s*stokta\s*(?:\n|$)/i);
     if(!listing&&!/stokta yok|stok talep/i.test(raw))continue;
     const siblings=new Set([...card.querySelectorAll('a[href]')].map(a=>BOMCatalogSites.product(site,a.href,here.href)).filter(Boolean));
     if(siblings.size!==1)break;
     const lines=raw.split('\n').map(line=>line.trim());
     const pack=lines.find(packageMatches),value=lines.find(valueMatches);
     const rated=type==='C'&&lines.find(line=>Number.isFinite(voltage(line))&&voltMatches(line));
     if(!pack||!value||type==='C'&&criteria.voltage&&!rated)continue;
     found.set(url,{url,mpn:partCode([...card.querySelectorAll('a[href]')].filter(a=>BOMCatalogSites.product(site,a.href,here.href)===url)),
      stock:listing?stock(listing[1]):0,package:pack,
      [type==='R'?'resistance':'capacitance']:value,voltage:rated||'',
      tolerance:lines.find(line=>/^±\s*\d+(?:[.,]\d+)?\s*%$/.test(line))||'',
      dielectric:lines.find(line=>/^(?:C0G|NP0|X[578][RUST]|Y5V|Z5U)\b/i.test(line))||''});
     break;
    }
   }
  }
  return [...found.values()].sort((a,b)=>(b.stock??-1)-(a.stock??-1)).slice(0,35);
 }

 function result(rows, applied) {
  const catalog=new URL(location.href);
  for(const key of [...catalog.searchParams.keys()])if(!['s','f','page'].includes(key))catalog.searchParams.delete(key);
  catalog.hash='';
  return {links:rows.map(row=>row.url),rows,catalogUrl:catalog.href,applied,unconfirmed:rows.length===0};
 }

 function optionIn(label, matches) {
  const headings=[...document.querySelectorAll('h3,h4,h5,h6,legend,label,[role="heading"],span,div')].filter(el=>
   el.textContent.length<90&&visible(el)&&[packageLabel,valueLabel,voltageLabel,'tolerans','guc','uretici firma'].includes(norm(text(el)))&&
   ![...el.children].some(child=>norm(text(child))===norm(text(el))));
  for(const el of headings.filter(el=>norm(text(el))===label)){
   for(let box=el.parentElement,level=0;box&&level<5;box=box.parentElement,level++){
    if(headings.some(other=>other!==el&&norm(text(other))!==label&&box.contains(other))||box.querySelector('table,[role="grid"]'))break;
    const options=[...box.querySelectorAll('option,label,button,li,[role="option"],[role="checkbox"],span,div')].filter(item=>{
     if(item.textContent.length>90)return false;
     const value=text(item);
     const list=item.closest('select');
     const available=item.matches('option')?!!list&&visible(list)&&!item.disabled&&!item.hidden:visible(item);
     return available&&value.length<60&&matches(value)&&![...item.children].some(child=>text(child)===value);
    });
    const ranked=options.find(item=>item.matches('option,button,label,[role="option"],[role="checkbox"],li'))||options[0];
    if(ranked)return ranked;
   }
  }
  return null;
 }

 function select(option) {
  if(option.matches('option')){
   if(option.selected)return;
   option.selected=true;
   const list=option.closest('select');
   list.dispatchEvent(new Event('input',{bubbles:true}));
   list.dispatchEvent(new Event('change',{bubbles:true}));
   return;
  }
  const clickable=option.closest('li,label,button,[role="option"],[role="checkbox"]')||option;
  const input=clickable.matches('label')?clickable.control:clickable.querySelector('input[type="checkbox"]');
  if(input?.checked||['true','checked'].includes(clickable.getAttribute('aria-checked'))||clickable.getAttribute('aria-selected')==='true')return;
  clickable.click();
 }

 if(phase==='results'){
  for(let i=0;i<16;i++){
   if(blocked())return {error:'Tedarikçi tarayıcıda erişim doğrulaması istiyor.'};
   const rows=tableRows();
   if(rows.some(row=>row.stock>0)||i>=14&&rows.length)return result(rows,true);
   if(i>=4&&/(?:^|\n)\s*0\s+(?:sonuç|ürün)\b|sonuç bulunamadı|ürün bulunamadı/i.test((document.body?.innerText||'').slice(0,12000)))break;
   await sleep(250);
  }
  return result(tableRows(),true);
 }

 let apply, rows=[];
 for(let i=0;i<12;i++){
  if(blocked())return {error:'Tedarikçi tarayıcıda erişim doğrulaması istiyor.'};
  apply=[...document.querySelectorAll('button,[role="button"],input[type="submit"]')]
   .find(el=>visible(el)&&norm(text(el)||el.value)==='filtreleri uygula');
  rows=tableRows();
  if(apply||rows.some(row=>row.stock>0))break;
  await sleep(250);
 }
 if(!apply)return result(rows,false);
 const filters=[[packageLabel,packageMatches],[valueLabel,valueMatches]];
 if(type==='C'&&criteria.voltage)filters.push([voltageLabel,voltMatches]);
 let selected=0;
 for(const [label,matches] of filters){
  let option=optionIn(label,matches);
  for(let i=0;type==='R'&&!option&&i<4;i++){
   await sleep(200);
   option=optionIn(label,matches);
  }
  if(!option){
   if(type==='R')return result(rows,false);
   continue;
  }
  select(option);
  selected++;
 }
 const stockOption=[...document.querySelectorAll('label,[role="checkbox"]')].find(el=>visible(el)&&norm(text(el))==='stokta var');
 if(stockOption){select(stockOption);selected++;}
 if(!selected)return result(rows,false);
 const latest=[...document.querySelectorAll('button,[role="button"],input[type="submit"]')]
  .find(el=>visible(el)&&norm(text(el)||el.value)==='filtreleri uygula');
 if(!latest)return result(rows,false);
 setTimeout(()=>latest.click(),0);
 return {submitted:true,snapshot:result(rows,false)};
}
