import {randomUUID} from 'node:crypto';
import {createWriteStream} from 'node:fs';
import {link,lstat,mkdir,open,readdir,unlink} from 'node:fs/promises';
import {extname,join} from 'node:path';
import {Transform} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {serveVideo} from './video-stream.js';

const types={'.mp4':'video/mp4','.webm':'video/webm','.mov':'video/quicktime'};
const maxSize=250*1024*1024;
const typeOf=name=>types[extname(name).toLowerCase()];

function fileName(value) {
  const name=typeof value==='string'?value:'';
  if(!name||name.startsWith('.')||name.length>180||/[\\/:\x00-\x1f\x7f]/u.test(name)||!typeOf(name)) {
    throw new Error('Use a filename ending in .mp4, .webm or .mov.');
  }
  return name;
}

export function createReferenceLibrary(root) {
  async function directory(archived=false) {
    await mkdir(root,{recursive:true});
    if(!(await lstat(root)).isDirectory())throw new Error('reference-videos must be a folder.');
    if(!archived)return root;
    const folder=join(root,'_archive');
    await mkdir(folder,{recursive:true});
    if(!(await lstat(folder)).isDirectory())throw new Error('_archive must be a folder.');
    return folder;
  }
  async function listFolder(archived) {
    const folder=await directory(archived);
    const entries=await readdir(folder,{withFileTypes:true});
    return (await Promise.all(entries.filter(item=>item.isFile()).map(async ({name})=>{
      try{
        fileName(name);
        const info=await lstat(join(folder,name));
        if(info.isFile())return {name,size:info.size,modified:info.mtimeMs,archived};
      }catch{}
    }))).filter(Boolean).sort((a,b)=>a.name.localeCompare(b.name));
  }
  async function move(source,destination) {
    try{await link(source,destination);}
    catch(error){if(error.code==='EEXIST')throw new Error('A video with that name already exists.');throw error;}
    try{await unlink(source);}catch(error){await unlink(destination).catch(()=>{});throw error;}
  }
  return {
    async list(){
      const [videos,archived]=await Promise.all([listFolder(false),listFolder(true)]);
      return {videos,archived};
    },
    async upload(req,value) {
      const name=fileName(value),folder=await directory();
      if(Number(req.headers['content-length'])>maxSize)throw new Error('Choose a reference video under 250 MiB.');
      const temporary=join(folder,'.upload-'+randomUUID());
      let total=0;
      try{
        const limiter=new Transform({transform(chunk,_,done){
          total+=chunk.length;done(total>maxSize?new Error('Choose a reference video under 250 MiB.'):null,chunk);
        }});
        await pipeline(req,limiter,createWriteStream(temporary,{flags:'wx',mode:0o600}));
        const file=await open(temporary,'r'),header=Buffer.alloc(12);
        try{await file.read(header,0,12,0);}finally{await file.close();}
        const webm=header.subarray(0,4).equals(Buffer.from([26,69,223,163]));
        const quicktime=['ftyp','moov','mdat','wide','free'].includes(header.toString('ascii',4,8));
        if(total<12||!(typeOf(name)==='video/webm'?webm:quicktime))throw new Error('The file does not match its video format.');
        await move(temporary,join(folder,name));
        return {name};
      }finally{await unlink(temporary).catch(()=>{});}
    },
    async change({operation,name:rawName,newName}) {
      const name=fileName(rawName);
      const source=join(await directory(operation==='restore'),name);
      const info=await lstat(source).catch(()=>null);
      if(!info?.isFile())throw new Error('The reference video is no longer in the folder. Refresh the list.');
      const target=operation==='rename'?fileName(newName):name;
      if(operation==='rename'&&typeOf(target)!==typeOf(name))throw new Error('Keep the existing file extension.');
      if(operation==='rename'&&name===target)return {name};
      await move(source,join(await directory(operation==='archive'),target));
      return {name:target};
    },
    async media(req,res,value) {
      let folder,name;
      try{folder=await directory();name=fileName(value);}catch{res.writeHead(404).end();return;}
      return serveVideo(req,res,join(folder,name),typeOf(name));
    }
  };
}
