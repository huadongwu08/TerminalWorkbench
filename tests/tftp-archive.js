const assert=require('assert/strict'),fs=require('fs'),os=require('os'),path=require('path'),tar=require('tar');
const {createFolderArchive}=require('../tftp-archive');
(async()=>{const root=fs.mkdtempSync(path.join(os.tmpdir(),'tw-folders-')),outside=fs.mkdtempSync(path.join(os.tmpdir(),'tw-outside-'));try{
  fs.mkdirSync(path.join(root,'parent','bosa'),{recursive:true});fs.writeFileSync(path.join(root,'parent','bosa','one.txt'),'one');
  fs.mkdirSync(path.join(root,'other','second'),{recursive:true});fs.writeFileSync(path.join(root,'other','second','two.txt'),'two');
  const packed=await createFolderArchive(root,['parent/bosa','other/second']),names=[];await tar.t({file:path.join(root,...packed.path.split('/')),onentry:entry=>names.push(entry.path)});
  assert(names.includes('bosa/one.txt')&&names.includes('second/two.txt'));assert(!names.some(name=>name.startsWith('parent/')||name.startsWith('other/')));
  const extracted=path.join(outside,'extracted');fs.mkdirSync(extracted);await tar.x({cwd:extracted,file:path.join(root,...packed.path.split('/'))});assert.equal(fs.readFileSync(path.join(extracted,'bosa','one.txt'),'utf8'),'one');assert.equal(fs.readFileSync(path.join(extracted,'second','two.txt'),'utf8'),'two');assert.deepEqual(fs.readdirSync(extracted).sort(),['bosa','second']);
  fs.mkdirSync(path.join(root,'other','bosa'));await assert.rejects(createFolderArchive(root,['parent/bosa','other/bosa']),/同名/);
  await assert.rejects(createFolderArchive(root,[outside]),/TFTP/);await assert.rejects(createFolderArchive(root,['../outside']),/TFTP/);
  console.log('PASS archive uses selected folder names as top-level directories; duplicate names and outside paths are rejected');
}finally{fs.rmSync(root,{recursive:true,force:true});fs.rmSync(outside,{recursive:true,force:true})}})().catch(error=>{console.error(error);process.exitCode=1});
