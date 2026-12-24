// Build-only webfont embedding. Do not commit font binaries to the public repository.
const fs=require('node:fs/promises'),path=require('node:path');
const entries=require('./font-sources.json');
(async()=>{
 const dir=path.resolve(__dirname,'../../desk/assets/fonts');
 await fs.mkdir(dir,{recursive:true});
 let css='/* 강원교육서체 — 강원특별자치도교육청 / 헤움디자인 */\n';
 for(const item of entries){
  const response=await fetch(item.url,{signal:AbortSignal.timeout(60000)});
  if(!response.ok)throw Error(item.name+' download: '+response.status);
  const bytes=Buffer.from(await response.arrayBuffer());
  if(bytes.length<1000||bytes.toString('ascii',0,4)!=='wOFF')throw Error('Invalid WOFF: '+item.name);
  await fs.writeFile(path.join(dir,item.name+'.woff'),bytes);
  css+='@font-face { font-family: "'+item.family+'"; src:url("'+item.name+'.woff") format("woff"); font-weight:400; font-style:normal; font-display:swap; }\n';
 }
 await fs.writeFile(path.join(dir,'embedded.css'),css);
 console.log('Prepared '+entries.length+' cross-platform embedded fonts');
})().catch(e=>{console.error(e);process.exitCode=1;});
