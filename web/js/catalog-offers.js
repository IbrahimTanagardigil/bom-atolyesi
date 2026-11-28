// Offers from a catalog scan are kept in memory until the user chooses or saves them.
const sessionOffers = new Map();
const catalogRowStatus = new Map();
const offerRefreshes = new Map();
globalThis.BOMOfferRefreshes = offerRefreshes;
const refreshMessages = new Map();
const persistentAllowedOffers = allowedOffers;
const findOffer = id => state.offers.find(offer => offer.id === id) || sessionOffers.get(id);

allowedOffers = function () {
 const saved = persistentAllowedOffers();
 const temporary = [...sessionOffers.values()].filter(offer =>
  (offer.region==='GLOBAL'?state.cfg.regionGlobal:state.cfg.regionTR) && state.cfg.suppliers.includes(offer.supplier));
 return saved.concat(temporary.filter(offer => !saved.some(record =>
  record.matchKey === offer.matchKey && Q5.sameProduct(record.url,offer.url) &&
  normalizedPackaging(record.packaging) === normalizedPackaging(offer.packaging))));
};

function normalizedPackaging(value) {
 const text = String(value || '').trim().toLowerCase();
 if (/cut\s*tape|kesik bant/.test(text)) return 'cut-tape';
 if (/reel|makara/.test(text)) return 'reel';
 return text;
}

function sourceQuote(data, expectedUrl, previous = {}) {
 const url = safeLink(data?.url);
 const at = Date.parse(data?.fetchedAt || '');
 if (!['live','browser'].includes(data?.source) || !data.fields || !url ||
     !Q5.sameProduct(url,expectedUrl) || !Number.isFinite(at) || Math.abs(Date.now()-at)>10*60*1000) {
  throw Error('Bu bağlantı için yeni ve doğrulanabilir bir ürün yanıtı alınamadı.');
 }
 const fields = data.fields;
 const mpn = B.clean(fields.mpn);
 if (!mpn || mpn.length>200) throw Error('Üretici kodu doğrulanamadı.');
 const domain = Q5.supplier(url);
 const integer = (value,min) => {
  const number = numberField(value);
  return Number.isSafeInteger(number) && number >= min ? number : null;
 };
 const amount = value => {
  const number = numberField(value);
  return number !== null && number >= 0 && number < 1e12 ? number : null;
 };
 const currency = ['USD','TRY','EUR'].includes(fields.currency) ? fields.currency : '';
 const moq = integer(fields.moq,1), multiple = integer(fields.multiple,1);
 const stock = integer(fields.stock,0);
 const priceQty = integer(fields.priceQty,1);
 const breaks = new Map();
 for (const tier of (Array.isArray(data.breaks) ? data.breaks : []).slice(0,100)) {
  const qty = integer(tier.qty,1), price = amount(tier.price);
  if (qty && price !== null && currency && (tier.currency || currency) === currency) breaks.set(qty,{qty,price,currency});
 }
 const unitPrice = currency ? amount(fields.price) : null;
 if (!breaks.size && priceQty && unitPrice !== null) breaks.set(priceQty,{qty:priceQty,price:unitPrice,currency});
 const tiers = [...breaks.values()].sort((a,b) => a.qty-b.qty);
 if (stock === null && unitPrice === null && !tiers.length) throw Error('Sayfa açıldı fakat güncel fiyat veya stok okunamadı.');
 return {
  ...previous, url, sourceUrl:url, supplier:domain?.name || previous.supplier || B.clean(fields.supplier),
  region:domain?.region || previous.region || (fields.region === 'GLOBAL' ? 'GLOBAL' : 'TR'),
  mpn, sku:B.clean(fields.sku) || mpn, brand:B.clean(fields.brand) || 'Belirtilmemiş',
  currency, stock, moq, multiple,
  stockIsLowerBound:stock !== null && fields.stockIsLowerBound === true,
  sourceUnitPrice:tiers[0]?.price ?? unitPrice, sourcePriceQty:tiers[0]?.qty ?? priceQty, ratedTolerance:B.clean(fields.ratedTolerance || previous.ratedTolerance),
  breaks:tiers, tax:['included','excluded'].includes(fields.tax) ? fields.tax : 'unknown',
  packaging:B.clean(fields.packaging), actualPackage:B.clean(fields.actualPackage),
  notes:B.clean(fields.notes), productTitle:B.clean(fields.productTitle), quoteOrigin:data.source,
  observedAt:new Date(at).toISOString(), checkedAt:new Date(at).toISOString().slice(0,10),
  quoteVerified:false, refreshFailedAt:''
 };
}

function redrawOfferViews() {
 render();
 if ($('compareDialog').open && currentGroup && groups.some(g => g.id === currentGroup.id)) {
  const active = document.activeElement;
  const scroll = $('compareBody').querySelector('.compare-scroll');
  const left = scroll?.scrollLeft || 0;
  const top = $('compareBody').scrollTop;
  openCompare(currentGroup.id);
  const next = $('compareBody').querySelector('.compare-scroll');
  if (next) next.scrollLeft = left;
  if (Number.isFinite(top)) $('compareBody').scrollTop = top;
  if (active?.dataset?.refreshOffer && typeof CSS !== 'undefined') {
   $('compareBody').querySelector(`[data-refresh-offer="${CSS.escape(active.dataset.refreshOffer)}"]`)?.focus();
  }
 }
}

function invalidateOfferConfirmation(offer, technicalChanged) {
 if (state.cfg.quoteConfirmations) delete state.cfg.quoteConfirmations[offer.id];
 if (!technicalChanged) return;
 for (const confirmations of Object.values(state.cfg.confirmations || {})) {
  if (confirmations) delete confirmations[offer.id];
 }
}

async function fetchQuoteFromLink(url,signal){
 if(!Q5.supplier(url))throw Error('Bu tedarikçi için teklifi elle güncelleyebilirsiniz.');
 if(browserLinkVersion<7){
  checkSupplierService();
  throw Error('Tarayıcı Yardımcısı 1.6.0 eklentisini yükleyip sayfayı yenileyin.');
 }
 return readFromBrowser(url,signal,{transient:true,temporaryRead:true});
}

async function refreshComparisonOffer(id) {
 const offer = findOffer(id);
 if (!offer || offerRefreshes.has(id)) return false;
 const work = state;
 const controller = new AbortController();
 offerRefreshes.set(id,controller);
 refreshStarted.set(id,performance.now());
 refreshMessages.set(id,'Ürün sayfası okunuyor…');
 redrawOfferViews();
 try {
  const data = await fetchQuoteFromLink(offer.url,controller.signal);
  if (state !== work || findOffer(id) !== offer) return false;
  const next = sourceQuote(data,offer.url,offer);
  replaceOfferFromSource(offer,next);
  const missing = [next.stock===null?'stok':'',!next.breaks.length?'fiyat kademesi':'',!next.moq?'MOQ':'',!next.multiple?'sipariş katı':''].filter(Boolean);
  refreshMessages.set(id,missing.length ? 'Okundu. Eksik: '+missing.join(', ')+'.' : 'Fiyat ve stok güncellendi.');
  return true;
 } catch (error) {
  if (state !== work || findOffer(id) !== offer || controller.signal.aborted) return false;
  offer.refreshFailedAt = new Date().toISOString();
  offer.quoteVerified = false;
  invalidateOfferConfirmation(offer,false);
  refreshMessages.set(id,'Güncellenemedi. '+error.message);
  return false;
 } finally {
  offerRefreshes.delete(id);
  refreshStarted.delete(id);
  if (state === work) redrawOfferViews();
 }
}

function replaceOfferFromSource(offer,next) {
 const oldPack = offer.quoteOrigin==='reference'?'':normalizedPackaging(offer.packaging), newPack = normalizedPackaging(next.packaging);
 if (oldPack && newPack && oldPack !== newPack) throw Error('Kaynak farklı bir satış ambalajı gösteriyor. Bu teklif ayrı tutuldu.');
 if (oldPack && !newPack && next.breaks.length) throw Error('Okunan fiyatın satış ambalajı doğrulanamadı.');
 const technicalChanged = Q5.code(next.mpn) !== Q5.code(offer.mpn) ||
  next.brand !== offer.brand || next.actualPackage !== (offer.actualPackage || '') ||
  next.notes !== (offer.notes || '');
 if (technicalChanged) next.compatibility = 'review';
 invalidateOfferConfirmation(offer,technicalChanged);
 if (sessionOffers.has(offer.id)) sessionOffers.set(offer.id,next);
 else {
  state.offers = state.offers.map(record => record.id === offer.id ? next : record);
  log('Teklif bağlantıdan güncellendi',null,offer.mpn,next.mpn + ' · ' + Q5.displayDate(next.observedAt),'Ürün sayfası');
 }
}

function promoteSessionOffer(id) {
 const offer = sessionOffers.get(id);
 if (!offer) return;
 sessionOffers.delete(id);
 state.offers.push({...offer,sessionCandidate:false});
}
const selectStoredOffer = selectOffer;
selectOffer = function (id, offerId) {
 if (groups.some(group => group.id === id) && !state.cfg.edits[id]?.cancelled) promoteSessionOffer(offerId);
 return selectStoredOffer(id,offerId);
};
BOMApp.selectOffer = selectOffer;
const confirmStoredOffer = setTechnicalConfirmation;
setTechnicalConfirmation = function (groupId, offerId, checked) {
 if (checked && groups.some(g => g.id === groupId)) promoteSessionOffer(offerId);
 return confirmStoredOffer(groupId,offerId,checked);
};

const storedCachedProduct = cachedProduct;
cachedProduct = function (url, preferredId = '') {
 const candidate = sessionOffers.get(preferredId);
 if (!candidate || !Q5.sameProduct(candidate.url,url)) return storedCachedProduct(url,preferredId);
 const first = candidate.breaks[0];
 return {url:candidate.url,source:'cached',fetchedAt:candidate.observedAt,
  fields:{...candidate,price:first?.price ?? candidate.sourceUnitPrice,priceQty:first?.qty ?? candidate.sourcePriceQty},
  breaks:clone(candidate.breaks),editingId:candidate.id};
};

function catalogOfferBadge(offer) {
 return (offer.quoteOrigin==='reference'?'<span class="badge neutral">Ürün bağlantısı · stok ve fiyat teyit bekliyor</span>':(offer.sessionCandidate ? '<span class="badge neutral">Canlı arama adayı</span>' : '')) +
  (offer.catalogMatch ? `<span class="cell-sub">${esc(offer.catalogMatch)}</span>` : '') +
  (refreshStarted.has(offer.id) ? activityMarkup('refreshTime-'+esc(offer.id),'Linkten güncelleniyor') : '') +
  (refreshMessages.has(offer.id) ? `<span class="cell-sub" role="status">${esc(refreshMessages.get(offer.id))}</span>` : '');
}

function catalogGroupSummary(id) {
 const status = catalogRowStatus.get(id);
 return status ? `<p class="hint catalog-row-status" role="status">${esc(status)}</p>` : '';
}

function comparisonStockLabel(offer) {
 if (offer.stock === null || offer.stock === undefined) return 'Stok adedi bilinmiyor';
 const number = (offer.stockIsLowerBound ? '≥' : '') + int(offer.stock);
 return Q5.priceState(offer,state.cfg).fresh ? number : 'Son okunan: '+number+' · stok teyidi gerekli';
}
