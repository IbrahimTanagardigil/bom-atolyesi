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


(function (root) {
 'use strict';
 const smdSizes = /\b(?:01005|0201|0402|0603|0805|1008|1206|1210|1812|2010|2512)\b/g;
 const code = value => String(value || '').trim().toUpperCase();
 const numericPattern = {
  C: /(?<![\w.])\d+(?:[.,]\d+)?\s*[pnumµμ]?F\b/gi,
  L: /(?<![\w.])\d+(?:[.,]\d+)?\s*[pnumµμ]?H\b/gi,
  R: /(?<![\w.])(?:\d+[RrKkMm]\d+|\d+(?:[.,]\d+)?\s*(?:[ukKmMµμGg]?\s*(?:Ω|Ω|ohms?)|[RrKkMm](?=\s|$)))(?![\w.])/gi
 };
 function passiveValues(text, type) {
  const pattern = numericPattern[type];
  if (!pattern) return [];
  return (String(text || '').match(pattern) || []).map(value =>
   root.BOMCore.valueNumber(value,type)).filter(value => value !== null);
 }
 const equal = (a,b) => Math.abs(a-b) <= Math.max(Math.abs(b)*1e-8,1e-15);
 function spec(text, pattern) {
  return [...String(text || '').matchAll(pattern)].map(match => Number(match[1].replace(',','.')));
 }
 const voltages = text => spec(text, /(?<![\d.])(\d+(?:[.,]\d+)?)\s*V(?:DC|AC)?\b/gi);
 const tolerances = text => spec(text, /(?:±|\+\/-)\s*(\d+(?:[.,]\d+)?)\s*%/g);
 const dielectrics = text => String(text || '').toUpperCase().match(/\b(?:C0G|NP0|X[578][RUST]|Y5V|Z5U)\b/g) || [];
 const ceramic = value => value === 'NP0' ? 'C0G' : value;
 const isFamily = (a,b) => root.BOMQuotes.sameFamily(a,b);
 function packageIn(text) {
  const source = code(text);
  if(/\b(?:D[²2][- ]?PAK|TO[- ]?263)(?![\d-])/.test(source))return 'D2PAK';
  const otherSot = source.match(/\b(?:T?SOT)[- ]?23[- ]?([34568])(?:L|N)?(?=$|[^A-Z0-9])/);
  if (otherSot) return 'SOT23-'+otherSot[1];
  if (/\b(?:SOD[- ]?80C?|LL[- ]?34|MINI[- ]?MELF)\b/.test(source)) return 'MINIMELF';
  const known = source.match(/\b(?:SOIC[- ]?8|SOT[- ]?23|SOT[- ]?223|TO[- ]?252|TO[- ]?263-5|DIP[- ]?4|DO[- ]?214AC|ESP32-S3-WROOM-1)\b/);
  if (known) return root.BOMCore.footprint(known[0].replace(/SOIC /,'SOIC-')).family;
  if (/^(?:SMA|SMC)$/.test(source)) return source;
  return '';
 }
 function mpnFor(g) {
  const explicit = [...new Set((g.rows || []).map(row => code(row.mpn)).filter(Boolean))];
  if (explicit.length > 1) return '';
  if (explicit.length) return explicit[0];
  if (g.type !== 'OTHER') return '';
  const comment = code(g.comment);
  return /^[A-Z0-9][A-Z0-9_.,/+\-]{2,70}$/.test(comment) && /[A-Z]/.test(comment) && /\d/.test(comment) ? comment : '';
 }
 function queryFor(g) {
  const codes = new Set((g.rows || []).map(row => code(row.mpn)).filter(Boolean));
  if (codes.size > 1) return {queries:[],reason:'Kalemde birden fazla üretici kodu var.'};
  const mpn = mpnFor(g);
  const family = g.fp.family;
  const spec=g.spec||root.BOMSpecs.groupSpec(g);
  const standard=root.BOMQuotes.family(mpn),mcp=mpn.match(/^(MCP\d+)T?-([IE])\/SN(?:VAO)?$/);
  const partQueries=[...new Set([mpn,mcp?.[1]||standard].filter(Boolean))];
  if (/^(TERM|FEMALE)-/.test(family) && g.fp.pins && g.fp.pitch) {
   const kind = family.startsWith('TERM-') ? 'klemens' : 'dişi header';
   return {mpn,connector:kind,queries:[...partQueries,`${kind} ${g.fp.pins} pin ${g.fp.pitch}mm`,`${kind} ${g.fp.pitch}mm`]};
  }
  const value = g.numeric ?? passiveValues(g.comment,g.type)[0];
  if (value === undefined || !numericPattern[g.type]) return {mpn,queries:partQueries,reason:'Arama için üretici kodu veya açık bir elektriksel değer gerekli.'};
  const detected = String(g.comment).match(numericPattern[g.type])?.[0] || g.comment;
  const shortValue = detected.replace(/[µμ]/g,'u').replace(/[ΩΩ]/g,'').replace(/\s+/g,'');
  const category = {R:'direnç',C:'kondansatör',L:'bobin'}[g.type];
  const size=/^\d{4}$/.test(family)?family:g.fp.diameter?(spec.verified?.height?`${g.fp.diameter}x${spec.verified.height}`:`${g.fp.diameter}mm`):g.fp.length&&g.fp.width?`${g.fp.length}x${g.fp.width}`:'';
  const terms=[shortValue,spec.voltage?spec.voltage+'V':'',spec.current?spec.current+'A':''].filter(Boolean);
  return {mpn,value,queries:[...new Set([...partQueries,[...terms,size].filter(Boolean).join(' '),[...terms,category].join(' ')])]};
 }
 function match(g, data) {
  const f = data.fields || {};
  if (!f.mpn) return null;
  const requested = queryFor(g);
  const description = [f.notes,f.productTitle,f.actualPackage,f.ratedDielectric,f.ratedTolerance].filter(Boolean).join(' ');
  const explicitlyListed = [...new Set(description.match(smdSizes) || [])];
  const observedPackage = packageIn(f.actualPackage) || packageIn(description) ||
   (f.actualPackage ? root.BOMCore.footprint(f.actualPackage).family : explicitlyListed.length === 1 ? explicitlyListed[0] : '');
  const expected = packageIn(g.fp.raw)||packageIn(g.fp.family)||g.fp.family;
  const knownExpected = /^\d{4}$/.test(expected) || /^(D2PAK|SOT|SOIC|TO\d|DIP|MINIMELF|SMA|SMC|ESP32)/.test(expected);
  if (knownExpected && observedPackage && expected !== observedPackage) return null;
  const rated=g.spec||root.BOMSpecs.groupSpec(g);
  const labeledVoltage=root.BOMSpecs.rating(f.ratedVoltage,'V',true);
  const actualV=labeledVoltage?[labeledVoltage]:voltages(description);
  if(g.type==='C'&&rated.voltage&&actualV.length&&Math.max(...actualV)<rated.voltage)return null;
  if (requested.mpn) {
   const candidate = code(f.mpn);
   if (requested.mpn === candidate) return {label:'Tam üretici kodu',score:3};
   const a = root.BOMCore.functionalPartIdentity(requested.mpn, expected);
   const b = root.BOMCore.functionalPartIdentity(candidate, observedPackage);
   if ((isFamily(requested.mpn,candidate) || a && a === b) && knownExpected && observedPackage === expected) {
    return {label:'Muadil adayı · teknik teyit gerekli',score:2};
   }
  }
  if (requested.connector) {
   const terminal = requested.connector === 'klemens';
   const kind = terminal ? /klemens|terminal block/i : /dişi|female|socket header/i;
   const pins = spec(description,/(?<![\d.])(\d+)\s*(?:pin|kutup|pole|position|ways?)\b/gi);
   const pitches = spec(description,/(\d+(?:[.,]\d+)?)\s*mm\b/gi);
   if (!kind.test(description) || !pins.includes(g.fp.pins) ||
       !pitches.some(pitch=>equal(pitch,g.fp.pitch))) return null;
   return {label:'Pin sayısı / ölçü adayı · pin aralığını ve montajı teyit edin',score:1};
  }
  if (requested.value === undefined) return null;
  // Match documented value, product kind and package independently.
  const kindLabels = {R:/diren[cç]|resist(?:or|ance)|\bohms?\b|Ω/i,C:/kapasit|kondansat|capacitor|capacitance|cap\.\s*alu|mlcc|\bX[578][RUST]\b/i,L:/end[üu]kt|induct|bobin|choke/i};
  const category = decodeURIComponent(new URL(data.url).pathname.split('/').slice(-2,-1)[0] || '');
  if (!kindLabels[g.type].test(description + ' ' + category.replace(/-/g,' '))) return null;
  const ratedResistance = g.type==='R' ? root.BOMCore.valueNumber(f.ratedResistance,'R') : null;
  const observedValues = ratedResistance===null ? passiveValues(description,g.type) : [ratedResistance];
  if (!observedValues.some(value => equal(value,requested.value))) return null;
  if (/^\d{4}$/.test(expected)) {
   if (observedPackage !== expected) return null;
  } else if (g.fp.length && g.fp.width) {
   const dims = [...description.matchAll(/(\d+(?:[.,]\d+)?)\s*[x×]\s*(\d+(?:[.,]\d+)?)\s*mm/gi)];
   if (!dims.some(m => equal(+m[1].replace(',','.'),g.fp.length) && equal(+m[2].replace(',','.'),g.fp.width))) return null;
  } else if (g.fp.diameter && g.fp.pitch) {
   if(!/radial|electrolytic|elektrolitik|cap\.\s*alu|\bTHT\b/i.test(description))return null;
   const rated=g.spec||root.BOMSpecs.groupSpec(g);
   const diameter=spec(description,/(?:ø|⌀|çap\s*[:=]?\s*)(\d+(?:[.,]\d+)?)\s*mm/gi);
   const pitch=spec(description,/(?:pitch|pin aralığı|bacak aralığı|pin spacing|adım|\bp)\s*[:=]?\s*(\d+(?:[.,]\d+)?)\s*mm/gi);
   const compact=description.match(/\b(\d+(?:[.,]\d+)?)\s*[x×]\s*(\d+(?:[.,]\d+)?)\s*(?:mm\s*)?\s+(\d+(?:[.,]\d+)?)\s*mm\b/i);
   if(compact)pitch.push(Number(compact[3].replace(',','.')));
   const dims=[...description.matchAll(/(\d+(?:[.,]\d+)?)\s*[x×]\s*(\d+(?:[.,]\d+)?)/gi)];
   const fits=dims.some(m=>equal(Number(m[1].replace(',','.')),g.fp.diameter)&&
    (!rated.verified?.height||Number(m[2].replace(',','.'))<=rated.verified.height));
   if(!(fits||(!rated.verified?.height&&diameter.some(n=>equal(n,g.fp.diameter))))||!pitch.some(n=>equal(n,g.fp.pitch)))return null;
  } else return null;
  const requiredText = [g.comment,...(g.rows || []).map(row => row.notes),rated.verified?.dielectric,rated.verified?.tolerance].filter(Boolean).join(' ');
  const requiredV=rated.voltage?[rated.voltage]:voltages(requiredText);
  const actualA=root.BOMSpecs.rating(f.ratedCurrent,'A',true)||root.BOMSpecs.rating(description,'A');
  if(rated.current&&(!actualA||actualA<rated.current))return null;
  const requiredT = tolerances(requiredText), actualT = tolerances(description);
  const requiredD = dielectrics(requiredText).map(ceramic), actualD = dielectrics(description).map(ceramic);
  if (requiredV.length && (!actualV.length||Math.max(...actualV) < Math.max(...requiredV))) return null;
  if (g.type!=='C' && requiredT.length && actualT.length && Math.min(...actualT) > Math.min(...requiredT)) return null;
  if (requiredD.length && actualD.length && !requiredD.some(d => actualD.includes(d))) return null;
  const missing = (requiredV.length && !actualV.length) || (requiredT.length && !actualT.length) || (requiredD.length && !actualD.length);
  return {label:missing?'Değer / kılıf uyuyor · bazı teknik bilgiler eksik':(requested.mpn?'Değer ve ölçüye göre muadil · teknik teyit gerekli':'Değer / kılıf adayı · teknik teyit gerekli'),score:1};
 }
 root.BOMCatalogMatch = {queryFor,match,mpnFor};
})(globalThis);
