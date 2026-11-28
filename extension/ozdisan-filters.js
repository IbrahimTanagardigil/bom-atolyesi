async function scanOzdisanFilters(criteria, phase) {
 const site=BOMCatalogSites.find('Özdisan'), here=new URL(location.href);
 if(!BOMCatalogSites.belongs(site,here)||here.pathname!=='/ps/smt-smd-ve-mlcc-kapasitorler-184')return {links:[],unconfirmed:true};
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
 const packageMatches=value=>new RegExp('^'+criteria.package+'(?:\\s|$)').test(value);
 const capMatches=value=>exact(capacitance(value),criteria.value);
 const voltMatches=value=>!criteria.voltage||exact(voltage(value),criteria.voltage);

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
   const labels=['stok','kilif / kasa','kapasitans','voltaj degeri','tolerans','dielektrik malzeme'];
   const header=rows.map(row=>getCells(row).map(cell=>norm(text(cell))))
    .find(cells=>labels.slice(0,4).every(label=>cells.includes(label)));
   if(!header)continue;
   const indices=labels.map(label=>header.indexOf(label));
   for(const row of rows){
    const cells=getCells(row);
    const values=indices.map(i=>i>=0&&cells[i]?text(cells[i]):'');
    if(!packageMatches(values[1])||!capMatches(values[2])||!voltMatches(values[3]))continue;
    const url=[...row.querySelectorAll('a[href]')].map(a=>BOMCatalogSites.product(site,a.href,here.href)).find(Boolean);
    if(!url)continue;
    found.set(url,{url,stock:stock(values[0]),package:values[1].slice(0,45),
     capacitance:values[2].slice(0,36),voltage:values[3].slice(0,36),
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
     const pack=lines.find(packageMatches),cap=lines.find(capMatches),rated=lines.find(line=>Number.isFinite(voltage(line))&&voltMatches(line));
     if(!pack||!cap||criteria.voltage&&!rated)continue;
     found.set(url,{url,stock:listing?stock(listing[1]):0,package:pack,capacitance:cap,voltage:rated||'',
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
  const headings=[...document.querySelectorAll('h4,h5,h6,legend,label,[role="heading"],span,div')];
  for(const el of headings){
   if(!visible(el)||norm(text(el).slice(0,75))!==label||[...el.children].some(child=>norm(text(child).slice(0,75))===label))continue;
   for(let box=el.parentElement,level=0;box&&level<5;box=box.parentElement,level++){
    if(text(box).length>8000)break;
    const options=[...box.querySelectorAll('label,button,li,[role="option"],[role="checkbox"],span,div')].filter(item=>{
     const value=text(item);
     return visible(item)&&value.length<60&&matches(value)&&![...item.children].some(child=>text(child)===value);
    });
    const ranked=options.find(item=>item.matches('button,label,[role="option"],[role="checkbox"],li'))||options[0];
    if(ranked)return ranked;
   }
  }
  return null;
 }

 function select(option) {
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
   if(/0\s+sonuç|sonuç bulunamadı|ürün bulunamadı/i.test((document.body?.innerText||'').slice(0,12000)))break;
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
 const filters=[['kilif / kasa',packageMatches],['kapasitans',capMatches]];
 if(criteria.voltage)filters.push(['voltaj degeri',voltMatches]);
 let selected=0;
 for(const [label,matches] of filters){
  const option=optionIn(label,matches);
  if(!option)continue;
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
