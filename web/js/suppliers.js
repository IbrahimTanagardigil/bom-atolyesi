// User-defined suppliers belong to the saved work, including suppliers with no offers yet.
function upgradeSupplierRegistry(target){if(!target.cfg.supplierRegistryVersion){if(!target.cfg.suppliers.includes('LCSC'))target.cfg.suppliers.push('LCSC');target.cfg.supplierRegistryVersion=1;}if(!Array.isArray(target.cfg.customSuppliers))target.cfg.customSuppliers=[];return target;}
const suppliersMigrate=migrate;migrate=function(data){return upgradeSupplierRegistry(suppliersMigrate(data));};BOMApp.migrate=migrate;upgradeSupplierRegistry(state);
function supplierDefinitions(){
 const names=new Set(),result=[];
 for(const [domain,name,region] of BOMQuotes.vendors)if(!names.has(name)){names.add(name);result.push({name,domain,region,builtin:true});}
 for(const v of state.cfg.customSuppliers||[])if(v&&typeof v.name==='string'&&!names.has(v.name)){names.add(v.name);result.push({name:v.name,domain:v.domain||'',region:v.region==='GLOBAL'?'GLOBAL':'TR',builtin:false});}
 for(const name of [...state.cfg.suppliers,...state.offers.map(o=>o.supplier)])if(typeof name==='string'&&name&&!names.has(name)){names.add(name);result.push({name,domain:'',region:'TR',builtin:false});}
 return result;
}
function customSupplierForUrl(url){try{const host=new URL(url).hostname.toLowerCase();return supplierDefinitions().filter(v=>v.domain).find(v=>host===v.domain||host.endsWith('.'+v.domain));}catch{return null;}}
function saveSupplier(name,site='',region='TR'){
 name=String(name||'').trim().replace(/\s+/g,' ');if(!name||name.length>100)throw Error('Firma adını girin (en fazla 100 karakter).');
 let domain='';if(site.trim()){const u=new URL(/^https:\/\//i.test(site.trim())?site.trim():'https://'+site.trim());if(u.protocol!=='https:'||u.username||u.password||u.port||!u.hostname.includes('.')||u.hostname==='localhost'||/^[\d.]+$/.test(u.hostname))throw Error('Firmanın HTTPS web adresini girin.');domain=u.hostname.toLowerCase().replace(/^www\./,'').replace(/\.$/,'');const existing=BOMQuotes.supplier('https://'+domain);if(existing&&existing.name!==name)throw Error('Bu alan adı '+existing.name+' firmasına ait.');}
 const found=supplierDefinitions().find(v=>v.name.toLocaleLowerCase('tr-TR')===name.toLocaleLowerCase('tr-TR'));if(found?.builtin)throw Error('Bu firma zaten listede.');if(found)name=found.name;
 if(domain&&supplierDefinitions().some(v=>v.domain===domain&&v.name!==name))throw Error('Bu web adresi başka firmaya kayıtlı.');
 state.cfg.customSuppliers=(state.cfg.customSuppliers||[]).filter(v=>v.name!==name);state.cfg.customSuppliers.push({name,domain,region:region==='GLOBAL'?'GLOBAL':'TR'});
 if(!state.cfg.suppliers.includes(name))state.cfg.suppliers.push(name);log('Tedarikçi elle eklendi / düzenlendi',null,'',name);renderSuppliers();render();return name;
}
renderSuppliers=function(){const defs=supplierDefinitions().sort((a,b)=>a.name==='Özdisan'?-1:b.name==='Özdisan'?1:a.name.localeCompare(b.name,'tr'));$('suppliers').innerHTML=defs.map(s=>`<label class="check"><input type="checkbox" data-supplier="${esc(s.name)}" ${state.cfg.suppliers.includes(s.name)?'checked':''}>${esc(s.name)} <span class="pill">${state.offers.filter(o=>o.supplier===s.name).length}</span></label>`).join('');$('supplierNames').innerHTML=defs.map(v=>`<option value="${esc(v.name)}"></option>`).join('');};
supplierSearchItems=function(g){const query=searchTerm(g);return supplierDefinitions().filter(v=>v.domain&&(v.region==='TR'?state.cfg.regionTR:state.cfg.regionGlobal)&&state.cfg.suppliers.includes(v.name)).map(v=>({name:v.name,url:'https://'+v.domain+'/'}));};
$('supplierSaveBtn').onclick=()=>{try{const name=saveSupplier($('supplierNameInput').value,$('supplierSiteInput').value,$('supplierRegionInput').value);$('supplierNameInput').value='';$('supplierSiteInput').value='';$('supplierEditStatus').textContent=name+' eklendi. Teklif formunda seçebilir veya adını yazabilirsiniz.';}catch(e){$('supplierEditStatus').textContent=e.message;}};
const customFill=fillOfferFromSource;fillOfferFromSource=function(data,snapshot){const v=customSupplierForUrl(data.url);if(v&&!BOMQuotes.supplier(data.url))data={...data,fields:{...data.fields,supplier:v.name,region:v.region}};return customFill(data,snapshot);};
$('offerForm').addEventListener('input',e=>{if(e.target.name!=='url'||BOMQuotes.supplier(e.target.value))return;const v=customSupplierForUrl(e.target.value);if(v){$('offerForm').elements.namedItem('supplier').value=v.name;$('offerForm').elements.namedItem('region').value=v.region;}});
BOMApp.saveSupplier=saveSupplier;BOMApp.supplierSearchItems=supplierSearchItems;
renderSuppliers();render();
