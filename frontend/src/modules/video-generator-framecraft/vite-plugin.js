import studio from '../../../fe-apis/framecraft/server/studio.js';
import {openWorkspace} from '../../../fe-apis/framecraft/server/workspace.js';
import {createEditor} from '../../../fe-apis/framecraft/server/editor.js';
import {createReferenceLibrary} from '../../../fe-apis/framecraft/server/references.js';

function localRequest(req) {
  const host=req.headers.host||'';
  const localHost=/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(host);
  const localPeer=['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress);
  return localHost&&localPeer&&req.headers['sec-fetch-site']!=='cross-site'&&
    (!req.headers.origin||req.headers.origin==='http://'+host||req.headers.origin==='https://'+host);
}

export function framecraftApi({endpoint='/api/studio',workspaceDir,referenceDir}={}) {
  let workspace,editor;
  const references=referenceDir?createReferenceLibrary(referenceDir):undefined;
  const mount = server => {
    server.middlewares.use((req,res,next) => {
      if (req.url?.split('?')[0] !== endpoint) return next();
      const local=workspaceDir&&localRequest(req);
      const getWorkspace=local?()=>workspace??=openWorkspace(workspaceDir):undefined;
      const getEditor=local?()=>editor??=createEditor(workspaceDir):undefined;
      const query=new URLSearchParams(req.url.split('?')[1]);
      const assetId=query.get('asset');
      if(['GET','HEAD'].includes(req.method)&&query.has('reference')){
        if(!local||!references){res.writeHead(404).end();return;}
        return references.media(req,res,query.get('reference'),query.get('token'));
      }
      if(req.method==='POST'&&query.get('upload')==='reference'){
        res.setHeader('Content-Type','application/json');res.setHeader('Cache-Control','no-store');
        if(!local||!references){res.writeHead(403).end(JSON.stringify({error:'This feature is available on the local server.'}));return;}
        return references.upload(req,{folder:query.get('folder'),name:query.get('name'),length:req.headers['content-length']})
          .then(video=>res.writeHead(200).end(JSON.stringify(video)))
          .catch(error=>{if(!res.destroyed)res.writeHead(400).end(JSON.stringify({error:error.message}));});
      }
      if(req.method==='GET'&&query.has('image')){
        if(!getEditor){res.writeHead(404).end();return;}
        return getEditor().serveImage(res,query.get('image'));
      }
      if(req.method==='POST'&&query.get('upload')==='image'){
        res.setHeader('Content-Type','application/json');res.setHeader('Cache-Control','no-store');
        if(!getEditor){res.writeHead(403).end(JSON.stringify({error:'This feature is available on the local server.'}));return;}
        return getEditor().uploadImage(req,query.get('name')).then(image=>res.writeHead(200).end(JSON.stringify(image)))
          .catch(error=>res.writeHead(400).end(JSON.stringify({error:error.message})));
      }
      if(req.method==='POST'&&query.get('upload')==='footage'){
        res.setHeader('Content-Type','application/json');res.setHeader('Cache-Control','no-store');
        if(!getEditor){res.writeHead(403).end(JSON.stringify({error:'This feature is available on the local server.'}));return;}
        return getEditor().upload(req).then(media=>res.writeHead(200).end(JSON.stringify(media)))
          .catch(error=>res.writeHead(400).end(JSON.stringify({error:error.message})));
      }
      if(['GET','HEAD'].includes(req.method)&&(query.has('footage')||query.has('edit'))){
        if(!getEditor){res.writeHead(404).end();return;}
        return getEditor().media(req,res,query.get('edit')||query.get('footage'),query.has('edit'),query.has('download'));
      }
      if(req.method==='GET'&&assetId){
        if(!getWorkspace){res.writeHead(404).end();return;}
        return getWorkspace().asset(assetId).then(asset=>{
          if(!asset){res.writeHead(404).end();return;}
          res.writeHead(200,{'Content-Type':asset.type,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'});
          res.end(asset.bytes);
        }).catch(()=>res.writeHead(500).end());
      }
      return studio(req,res,{getWorkspace,getEditor,references:local?references:undefined,endpoint});
    });
  };
  return {name:'framecraft-api',configureServer:mount,configurePreviewServer:mount};
}
