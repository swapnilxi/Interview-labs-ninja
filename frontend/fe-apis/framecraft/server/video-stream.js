import {constants} from 'node:fs';
import {open} from 'node:fs/promises';
import {Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';

// Shared by both adapters: opens the file and works out the byte range to send.
async function prepare(method,range,path,type,extraHeaders) {
  let file;
  try{
    file=await open(path,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
    const stat=await file.stat();
    if(!stat.isFile()||!stat.size)throw new Error();
    const size=stat.size;
    const headers={'Content-Type':type,'Cache-Control':'private, no-store','Accept-Ranges':'bytes',
      'X-Content-Type-Options':'nosniff',...extraHeaders};
    let start=0,end=size-1,status=200;
    if(range){
      const match=/^bytes=(\d*)-(\d*)$/.exec(range);
      const low=match?.[1],high=match?.[2];
      if(low){start=Number(low);if(high)end=Math.min(end,Number(high));}
      else if(high)start=Math.max(0,size-Number(high));
      if((!low&&!high)||start>=size||start>end){
        await file.close();
        return {status:416,headers:{'Content-Range':'bytes */'+size}};
      }
      headers['Content-Range']='bytes '+start+'-'+end+'/'+size;
      status=206;
    }
    headers['Content-Length']=String(end-start+1);
    if(method==='HEAD'){await file.close();return {status,headers};}
    return {status,headers,file,start,end};
  }catch{
    await file?.close().catch(()=>{});
    return {status:404,headers:{}};
  }
}

export async function serveVideo(req,res,path,type,extraHeaders={}) {
  const result=await prepare(req.method,req.headers.range,path,type,extraHeaders);
  res.writeHead(result.status,result.headers);
  if(!result.file){res.end();return;}
  try{await pipeline(result.file.createReadStream({start:result.start,end:result.end,autoClose:false}),res).catch(()=>{});}
  finally{await result.file.close().catch(()=>{});}
}

export async function videoResponse(request,path,type,extraHeaders={}) {
  const result=await prepare(request.method,request.headers.get('range'),path,type,extraHeaders);
  if(!result.file)return new Response(null,{status:result.status,headers:result.headers});
  const stream=result.file.createReadStream({start:result.start,end:result.end,autoClose:true});
  return new Response(Readable.toWeb(stream),{status:result.status,headers:result.headers});
}
