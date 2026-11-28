(function(root){
'use strict';
const presets={blue:{mask:'#082a56',copper:'#0866b5',pads:'#e3bc50',silk:'#f2f7ff'},green:{mask:'#063d27',copper:'#148653',pads:'#d8b64e',silk:'#f5fff8'},red:{mask:'#590e1b',copper:'#b22c40',pads:'#dfbc59',silk:'#fff4f5'},black:{mask:'#15191f',copper:'#424b57',pads:'#dec36c',silk:'#f7f8fa'}};
function theme(value={}){const out={...presets.blue};for(const k of Object.keys(out))if(/^#[0-9a-f]{6}$/i.test(value[k]||''))out[k]=value[k];return out;}
function unit(board,calibration){const n=calibration?.unitMm??board.unitMm;return typeof n==='number'&&Number.isFinite(n)&&n>0&&n<1000?n:null;}
function world(board,nx,ny,width,height,side='top'){const v=BOMPCB.viewport(board,width,height),b=board.bounds;return {x:side==='bottom'?b.maxX-(nx*width-v.left)/v.scale:b.minX+(nx*width-v.left)/v.scale,y:b.maxY-(ny*height-v.top)/v.scale};}
function measure(a,b,mm){const dx=(b.x-a.x)*(mm||1),dy=(b.y-a.y)*(mm||1);return {dx,dy,distance:Math.hypot(dx,dy),unit:mm?'mm':'çizim birimi'};}
function validateMeasurements(items){return Array.isArray(items)?items.slice(-100).filter(m=>typeof m?.assetId==='string'&&[m.a?.x,m.a?.y,m.b?.x,m.b?.y].every(n=>typeof n==='number'&&Number.isFinite(n)&&Math.abs(n)<1e8)).map(m=>({assetId:m.assetId,a:{x:m.a.x,y:m.a.y},b:{x:m.b.x,y:m.b.y}})):[];}
root.BOMPCBTools={presets,theme,unit,world,measure,validateMeasurements};
})(globalThis);
