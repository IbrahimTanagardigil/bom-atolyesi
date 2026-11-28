'use strict';

async function showLocalVersion() {
 const label = document.getElementById('appVersion');
 try {
  const response = await fetch('version.json', {cache:'no-store'});
  if(!response.ok)return;
  const {version} = await response.json();
  if(/^\d+\.\d+\.\d+$/.test(version||'')) {
   label.textContent = 'Yerel sürüm '+version;
   document.title = 'BOM Atölyesi v'+version+' (Yerel)';
  }
 } catch {
  // The version label is optional when opening the frontend separately.
 }
}

void showLocalVersion();
