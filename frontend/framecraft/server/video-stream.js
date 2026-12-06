import {constants} from 'node:fs';
import {open} from 'node:fs/promises';
import {pipeline} from 'node:stream/promises';

export async function serveVideo(req,res,path,type,extraHeaders={}) {
  let file;
  try {
    let stat;
    try{
      file=await open(path,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
      stat=await file.stat();
      if(!stat.isFile()||!stat.size)throw new Error();
    }catch{
      res.writeHead(404).end();return;
    }
    const size=stat.size;
    const headers={'Content-Type':type,'Cache-Control':'private, no-store','Accept-Ranges':'bytes',
      'X-Content-Type-Options':'nosniff',...extraHeaders};
    let start=0,end=size-1,status=200;
    if(req.headers.range){
      const match=/^bytes=(\d*)-(\d*)$/.exec(req.headers.range);
      const low=match?.[1],high=match?.[2];
      if(low){start=Number(low);if(high)end=Math.min(end,Number(high));}
      else if(high)start=Math.max(0,size-Number(high));
      if((!low&&!high)||start>=size||start>end){
        res.writeHead(416,{'Content-Range':'bytes */'+size}).end();return;
      }
      headers['Content-Range']='bytes '+start+'-'+end+'/'+size;
      status=206;
    }
    res.writeHead(status,{...headers,'Content-Length':end-start+1});
    if(req.method==='HEAD'){res.end();return;}
    await pipeline(file.createReadStream({start,end,autoClose:false}),res).catch(()=>{});
  }finally{await file?.close().catch(()=>{});}
}
