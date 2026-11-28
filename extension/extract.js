(async()=>{
 try{
  let result;
  for(let n=0;n<6;n++){
   result=BOMProductReader.read(document,location.href);
   if(result.error && !result.error.startsWith('Ürün başlığı bulunamadı'))break;
   if(result.fields?.price!==undefined && result.fields?.stock!==undefined)break;
   if(n<5)await new Promise(resolve=>setTimeout(resolve,450));
  }
  return result;
 }catch(e){return {error:e.message||'Ürün sayfası okunamadı.'};}
})();
