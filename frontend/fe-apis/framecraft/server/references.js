// Reference video folders: <root>/<folder>/<video>, each folder with its own _archive/.
// Twin: backend/modules/framecraft/references.py (same rules, error texts and JSON). Change both.
import {createHmac,randomUUID,timingSafeEqual} from 'node:crypto';
import {createWriteStream} from 'node:fs';
import {link,lstat,mkdir,open,readdir,unlink} from 'node:fs/promises';
import {extname,join} from 'node:path';
import {Transform} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {serveVideo,videoResponse} from './video-stream.js';

const types={'.mp4':'video/mp4','.webm':'video/webm','.mov':'video/quicktime'};
const maxSize=250*1024*1024;
const tokenSeconds=6*60*60;
const folderPattern=/^[A-Za-z0-9](?:[A-Za-z0-9 _.-]{0,58}[A-Za-z0-9_-])?$/;
const typeOf=name=>types[extname(name).toLowerCase()];
const compare=(a,b)=>a<b?-1:a>b?1:0;
const tooLarge='Choose a reference video under 250 MiB.';
const missingFolder='The reference folder was not found. Refresh the list.';

export function fileName(value) {
  const name=typeof value==='string'?value:'';
  if(!name||name.startsWith('.')||name.length>180||/[\\/:\x00-\x1f\x7f]/u.test(name)||!typeOf(name)) {
    throw new Error('Use a filename ending in .mp4, .webm or .mov.');
  }
  return name;
}

export function folderName(value) {
  const name=typeof value==='string'?value:'';
  if(!folderPattern.test(name))throw new Error('Use a folder name of up to 60 letters, numbers, spaces, dots, dashes or underscores.');
  return name;
}

function splitPath(value) {
  const text=typeof value==='string'?value:'';
  const index=text.indexOf('/');
  if(index<1)throw new Error('Choose a video from a reference folder.');
  return {folder:folderName(text.slice(0,index)),name:fileName(text.slice(index+1))};
}

export function createReferenceLibrary(root,{secret}={}) {
  const signature=(path,expires)=>createHmac('sha256',secret).update('framecraft-reference:'+path+':'+expires).digest('base64url');
  const token=path=>{
    const expires=Math.floor(Date.now()/1000)+tokenSeconds;
    return expires+'.'+signature(path,expires);
  };
  function verified(path,value) {
    if(!secret)return true;
    const [expires,given]=typeof value==='string'?value.split('.'):[];
    if(!/^\d{1,12}$/.test(expires||'')||Number(expires)<Date.now()/1000||!given)return false;
    const expected=Buffer.from(signature(path,expires)),actual=Buffer.from(given);
    return expected.length===actual.length&&timingSafeEqual(expected,actual);
  }
  async function base() {
    await mkdir(root,{recursive:true});
    if(!(await lstat(root)).isDirectory())throw new Error('The reference root must be a folder.');
    return root;
  }
  async function directory(folder,archived=false) {
    const parent=join(await base(),folderName(folder));
    const info=await lstat(parent).catch(()=>null);
    if(!info?.isDirectory())throw new Error(missingFolder);
    if(!archived)return parent;
    const archive=join(parent,'_archive');
    await mkdir(archive,{recursive:true});
    if(!(await lstat(archive)).isDirectory())throw new Error('_archive must be a folder.');
    return archive;
  }
  async function files(folder,archived) {
    const location=join(root,folder,...(archived?['_archive']:[]));
    const info=await lstat(location).catch(()=>null);
    if(!info?.isDirectory())return [];
    const entries=await readdir(location,{withFileTypes:true});
    return (await Promise.all(entries.filter(item=>item.isFile()).map(async ({name})=>{
      try{
        fileName(name);
        const stat=await lstat(join(location,name));
        if(!stat.isFile())return;
        const path=folder+'/'+name;
        return {name,path,size:stat.size,modified:Math.floor(stat.mtimeMs),archived,
          ...(secret&&!archived?{token:token(path)}:{})};
      }catch{}
    }))).filter(Boolean).sort((a,b)=>compare(a.name,b.name));
  }
  async function move(source,destination) {
    try{await link(source,destination);}
    catch(error){if(error.code==='EEXIST')throw new Error('A video with that name already exists.');throw error;}
    try{await unlink(source);}catch(error){await unlink(destination).catch(()=>{});throw error;}
  }
  async function located(path,value) {
    let folder,name;
    try{({folder,name}=splitPath(path));}catch{return;}
    if(!verified(folder+'/'+name,value))return;
    try{return {file:join(await directory(folder),name),type:typeOf(name)};}catch{}
  }
  return {
    async list() {
      const entries=await readdir(await base(),{withFileTypes:true});
      const names=entries.filter(item=>item.isDirectory()&&folderPattern.test(item.name)).map(item=>item.name).sort(compare);
      return {folders:await Promise.all(names.map(async name=>({
        name,videos:await files(name,false),archived:await files(name,true)
      })))};
    },
    // `body` is any async iterable of bytes: a Node request or a Web ReadableStream.
    async upload(body,{folder:rawFolder,name:rawName,length}) {
      const name=fileName(rawName),folder=folderName(rawFolder),location=await directory(folder);
      if(Number(length)>maxSize)throw new Error(tooLarge);
      const temporary=join(location,'.upload-'+randomUUID());
      let total=0;
      try{
        const limiter=new Transform({transform(chunk,_,done){
          total+=chunk.length;done(total>maxSize?new Error(tooLarge):null,chunk);
        }});
        await pipeline(body,limiter,createWriteStream(temporary,{flags:'wx',mode:0o600}));
        const file=await open(temporary,'r'),header=Buffer.alloc(12);
        try{await file.read(header,0,12,0);}finally{await file.close();}
        const webm=header.subarray(0,4).equals(Buffer.from([26,69,223,163]));
        const quicktime=['ftyp','moov','mdat','wide','free'].includes(header.toString('ascii',4,8));
        if(total<12||!(typeOf(name)==='video/webm'?webm:quicktime))throw new Error('The file does not match its video format.');
        await move(temporary,join(location,name));
        return {name,path:folder+'/'+name};
      }finally{await unlink(temporary).catch(()=>{});}
    },
    async change(input) {
      const operation=input?.operation;
      if(operation==='createFolder') {
        const folder=folderName(input.folder);
        try{await mkdir(join(await base(),folder));}
        catch(error){if(error.code==='EEXIST')throw new Error('A folder with that name already exists.');throw error;}
        return {folder};
      }
      const {folder,name}=splitPath(input?.path);
      const source=join(await directory(folder,operation==='restore'),name);
      const info=await lstat(source).catch(()=>null);
      if(!info?.isFile())throw new Error('The reference video is no longer in the folder. Refresh the list.');
      const target=operation==='rename'?fileName(input.newName):name;
      if(operation==='rename'&&typeOf(target)!==typeOf(name))throw new Error('Keep the existing file extension.');
      if(operation==='rename'&&name===target)return {name,path:folder+'/'+name};
      await move(source,join(await directory(folder,operation==='archive'),target));
      return {name:target,path:folder+'/'+target};
    },
    // Node request/response (standalone Vite server).
    async media(req,res,path,value) {
      const found=await located(path,value);
      if(!found){res.writeHead(404).end();return;}
      return serveVideo(req,res,found.file,found.type);
    },
    // Web Request/Response (Next.js route).
    async response(request,path,value) {
      const found=await located(path,value);
      if(!found)return new Response(null,{status:404});
      return videoResponse(request,found.file,found.type);
    }
  };
}
