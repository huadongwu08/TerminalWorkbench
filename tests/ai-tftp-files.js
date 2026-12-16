const assert=require('assert/strict'),fs=require('fs'),os=require('os'),path=require('path');
const files=require('../ai-tftp-files');
(async()=>{const root=fs.mkdtempSync(path.join(os.tmpdir(),'tw-ai-tftp-'));try{
  const first=Buffer.from('hello '),second=Buffer.from('device');
  const a=await files.write(root,'device.bin',0,first.toString('base64'));assert.equal(a.nextOffset,first.length);
  await files.write(root,'device.bin',a.nextOffset,second.toString('base64'));
  const one=await files.read(root,'device.bin',0,4),two=await files.read(root,'device.bin',one.nextOffset,100);
  assert.equal(Buffer.concat([Buffer.from(one.data,'base64'),Buffer.from(two.data,'base64')]).toString(),'hello device');assert.equal(two.eof,true);
  assert((await files.list(root)).items.some(x=>x.name==='device.bin'&&x.size===12));
  await assert.rejects(files.write(root,'device.bin',0,first.toString('base64')),/exist/i);
  await assert.rejects(files.write(root,'device.bin',4,first.toString('base64')),/offset/i);
  await assert.rejects(files.read(root,'../outside',0,10),/path/i);
  await assert.rejects(files.write(root,'../outside',0,first.toString('base64')),/path/i);
  console.log('AI TFTP file transfer checks passed');
}finally{fs.rmSync(root,{recursive:true,force:true})}})().catch(e=>{console.error(e);process.exitCode=1});
