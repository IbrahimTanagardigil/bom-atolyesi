import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {test} from 'node:test';

const fromRoot = path => fs.readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const ctx = vm.createContext({URL});
for (const file of ['quote-rules.js', 'bom-core.js', 'catalog-rules.js']) {
 vm.runInContext(fromRoot('web/js/' + file), ctx);
}

test('empty checkout has no BOM, offers, or saved workspace', () => {
 const html = fromRoot('web/index.html');
 const seed = JSON.parse(html.match(/<script id="seedData" type="application\/json">([\s\S]*?)<\/script>/)[1]);
 assert.deepEqual(seed.bom, []);
 assert.deepEqual(seed.offers, []);
 assert.deepEqual(seed.catalog, []);
});

test('CSV passives use matching capacitance, footprint and minimum voltage', () => {
 const B = ctx.BOMCore;
 const csv = 'Comment,Footprint,Designator,Quantity\n100pF/50V,C0805,C1,8';
 const result = B.normalizeRows(B.parseCSV(csv));
 const [group] = B.groupRows(result.rows);
 const url = 'https://www.ozdisan.com/p/smt-smd-ve-mlcc-kapasitorler-184/test-part-123';
 const testPart = (pack, voltage, tolerance) => ({
  url, fields:{mpn:'DEMO-CAP-1', actualPackage:pack, ratedVoltage:voltage, ratedTolerance:tolerance, notes:'100pF C0G'}
 });
 assert.equal(group.quantity, 8);
 assert.equal(ctx.BOMCatalogMatch.match(group,testPart('0805','25V','±5%')), null);
 assert.equal(ctx.BOMCatalogMatch.match(group,testPart('0603','50V','±5%')), null);
 assert(ctx.BOMCatalogMatch.match(group,testPart('0805','50V','±10%')));
 assert.equal(B.orderQuantity(8,{moq:5,multiple:5}),10);
});

test('extension is available on the loopback application origin', async () => {
 const file = fromRoot('extension/bridge.js');
 const manifest = JSON.parse(fromRoot('extension/manifest.json'));
 for (const hostname of ['127.0.0.1','localhost']) {
  const posts = [];
  const window = {addEventListener(){}, postMessage(message){posts.push(message);}};
  window.top = window;
  const location = new URL('http://'+hostname+':8796/');
  vm.runInNewContext(file,{window, location});
  assert(posts.some(message=>message.type==='ready'&&message.version>=7));
 }
 assert.deepEqual(manifest.content_scripts[0].matches, ['http://127.0.0.1/*','http://localhost/*']);
 assert.equal(manifest.content_scripts[0].all_frames,false);
});
