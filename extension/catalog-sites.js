(function(root){
 'use strict';
 const sites=[
  {name:'Özdisan',region:'TR',home:'https://www.ozdisan.com/',domains:['ozdisan.com'],path:/^\/(?:en\/)?p\/[^/]+\/[^/]+-\d+\/?$/i},
  {name:'DigiKey',region:'GLOBAL',home:'https://www.digikey.com/en/',search:'https://www.digikey.com/en/products?keywords=',domains:['digikey.com','digikey.com.tr'],path:/\/products\/detail\/[^/]+\/[^/]+\/\d+\/?$/i},
  {name:'LCSC',region:'GLOBAL',home:'https://www.lcsc.com/',search:'https://www.lcsc.com/search?q=',domains:['lcsc.com'],path:/\/product-detail\/(?:[^/]+_)?C\d+\.html$/i},
  {name:'Direnç.net',region:'TR',home:'https://www.direnc.net/',domains:['direnc.net'],path:/^\/(?:urun\/)?[a-z0-9][a-z0-9-]{7,}\/?$/i},
  {name:'Motorobit',region:'TR',home:'https://www.motorobit.com/',domains:['motorobit.com'],path:/^\/(?:urun\/)?[a-z0-9][a-z0-9-]{7,}\/?$/i},
  {name:'Robocombo',region:'TR',home:'https://robocombo.com/',domains:['robocombo.com'],path:/^\/(?:urun\/)?[a-z0-9][a-z0-9-]{6,}-\d+\/?$/i},
  {name:'Robotistan',region:'TR',home:'https://www.robotistan.com/',domains:['robotistan.com'],path:/^\/(?:urun\/)?[a-z0-9][a-z0-9-]{7,}\/?$/i},
  {name:'Mouser',region:'GLOBAL',home:'https://www.mouser.com/',domains:['mouser.com','mouser.com.tr'],path:/\/ProductDetail\/[^/]+\/[^/]+\/?$/i,keepQuery:true},
  {name:'TME',region:'GLOBAL',home:'https://www.tme.eu/tr/',domains:['tme.eu'],path:/\/(?:tr|en)\/details\/[^/]+\//i}
 ];
 const find=name=>sites.find(site=>site.name===name);
 const ozdisanCategories={
  C:'/ps/smt-smd-ve-mlcc-kapasitorler-184',
  R:'/ps/smt-smd-ve-cip-direncler-194'
 };
 function belongs(site,url){
  return url.protocol==='https:'&&!url.username&&!url.password&&!url.port&&
   site.domains.some(domain=>url.hostname===domain||url.hostname.endsWith('.'+domain));
 }
 function product(site,value,base){
  try{
   const url=new URL(value,base);
   if(!belongs(site,url)||!site.path.test(url.pathname)||
      /\/(?:blog|kategori|category|arama|search|sepet|cart|login|hesap|iletisim|contact)(?:\/|$)/i.test(url.pathname))return '';
   url.hash='';
   if(!site.keepQuery)url.search='';
   return url.href;
  }catch{return '';}
 }
 function supplierPartUrl(site,group){
  if(site.name!=='LCSC')return '';
  const ids=new Set((group.rows||[]).filter(r=>!r.supplier||/lcsc|jlcpcb|lcsc electronics/i.test(r.supplier)).map(r=>String(r.supplierPart||'').trim().toUpperCase()).filter(s=>/^C\d+$/.test(s)));
  return ids.size===1?site.home+'product-detail/'+[...ids][0]+'.html':'';
 }
 root.BOMCatalogSites={sites,find,belongs,product,supplierPartUrl,ozdisanCategories};
})(globalThis);
