const refreshStarted = new Map();
let manualStarted = null;
function activityMarkup(id, label) {
 return `<div id="${id}" class="read-progress"><progress aria-label="${label}"></progress><small id="${id}Time">0 sn</small></div>`;
}
function updateOperationClocks() {
 if (catalogScan.active) showCatalogStatus();
 if (manualStarted !== null) $('offerReadProgressTime').textContent = elapsed(manualStarted);
 for (const [id, start] of refreshStarted) {
  const node = $('refreshTime-' + id + 'Time');
  if (node) node.textContent = elapsed(start);
 }
}
const fetchOfferWithProgress = fetchOfferUrl;
fetchOfferUrl = async function(...args) {
 const started = performance.now();
 manualStarted = started;
 $('offerReadProgress').hidden = false;
 updateOperationClocks();
 try {
  return await fetchOfferWithProgress(...args);
 } finally {
  if (manualStarted === started) clearManualProgress();
 }
};
function clearManualProgress() {
 manualStarted = null;
 $('offerReadProgress').hidden = true;
}
$('manualDialog').addEventListener('close', clearManualProgress);
globalThis.setInterval?.(updateOperationClocks, 250);
