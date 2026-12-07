const {TftpServer}=require('../tftp-server'),dgram=require('dgram'),fs=require('fs'),os=require('os'),path=require('path'),assert=require('assert');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'tw-tftp-test-'));
const req=(op,name,options=[])=>Buffer.concat([Buffer.from([0,op]),Buffer.from([name,'octet',...options,''].join('\0'))]);
const pkt=(op,n,data=Buffer.alloc(0))=>{const b=Buffer.alloc(4+data.length);b.writeUInt16BE(op);b.writeUInt16BE(n,2);data.copy(b,4);return b};
async function run(){const server=new TftpServer();const address=await server.start(root,0);const client=dgram.createSocket('udp4');const queue=[];let pending;client.on('message',(msg,peer)=>{const item={msg,peer};if(pending){const p=pending;pending=null;p(item)}else queue.push(item)});const receive=()=>new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('TFTP timeout')),3000);const done=x=>{clearTimeout(timer);resolve(x)};if(queue.length)done(queue.shift());else pending=done});const send=(data,port=address.port)=>client.send(data,port,'127.0.0.1');try{
 send(req(2,'test.bin',['blksize','1024','tsize','6']));let r=await receive();assert.equal(r.msg.readUInt16BE(0),6);const port=r.peer.port;send(pkt(3,1,Buffer.from('hello!')),port);r=await receive();assert.equal(r.msg.readUInt16BE(0),4);assert.equal(fs.readFileSync(path.join(root,'test.bin'),'utf8'),'hello!');
 send(req(1,'test.bin'));r=await receive();assert.equal(r.msg.readUInt16BE(0),3);assert.equal(r.msg.subarray(4).toString(),'hello!');send(pkt(4,1),r.peer.port);
 send(req(2,'test.bin'));r=await receive();assert.equal(r.msg.readUInt16BE(0),5);assert.equal(r.msg.readUInt16BE(2),6);
 send(req(1,'../outside'));r=await receive();assert.equal(r.msg.readUInt16BE(0),5);assert.equal(r.msg.readUInt16BE(2),2);
 console.log('TFTP upload, download, options and path checks passed');
 }finally{client.close();server.stop();fs.rmSync(root,{recursive:true,force:true})}}
run().catch(e=>{console.error(e);process.exitCode=1});
