import {strToU8,zip} from 'fflate';
import {prepareVideoFonts,render} from './render.js';
import {assetsPage,videoPage} from './project-pages.js';
import {preparePhotos} from './commons.js';

export function projectName(title) {
  const name=title.normalize('NFKC').replace(/[^\p{L}\p{M}\p{N}]+/gu,'-').replace(/^-|-$/g,'').slice(0,72)||'framecraft-video';
  return /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(name)?'video-'+name:name;
}

function timestamp(seconds) {
  const ms=Math.round(seconds*1000);
  const parts=[Math.floor(ms/3600000),Math.floor(ms/60000)%60,Math.floor(ms/1000)%60];
  return parts.map(value=>String(value).padStart(2,'0')).join(':')+','+String(ms%1000).padStart(3,'0');
}

export async function packageProject(story,{blob,extension,sound,hasNarration=false},{signal,loadAsset}={}) {
  if(!sound)throw new Error('Project export requires a WAV soundtrack.');
  signal?.throwIfAborted();
  await Promise.all([prepareVideoFonts(),preparePhotos(story,signal,{loadAsset})]);
  const name=projectName(story.title);
  const videoFile='video.'+extension;
  let seconds=0;
  const timeline=story.scenes.map(scene=>{
    const start=seconds;
    seconds+=scene.seconds;
    return {scene,start,end:seconds};
  });
  const canvas=document.createElement('canvas');
  const preview=document.createElement('canvas');
  const pictures=timeline.map(({scene,start})=>{
    render(canvas,story,start+Math.min(scene.seconds*.6,1.2));
    const scale=Math.min(1,640/Math.max(canvas.width,canvas.height));
    preview.width=Math.round(canvas.width*scale);
    preview.height=Math.round(canvas.height*scale);
    preview.getContext('2d').drawImage(canvas,0,0,preview.width,preview.height);
    return preview.toDataURL('image/jpeg',.8);
  });
  const files={};
  const add=(file,text)=>{files[name+'/'+file]=strToU8(text);};
  files[name+'/'+videoFile]=[new Uint8Array(await blob.arrayBuffer()),{level:0}];
  files[name+'/sound.wav']=new Uint8Array(await sound.arrayBuffer());
  add('script.txt',story.title+'\n\n'+timeline.map(({scene,start,end},i)=>`Scene ${i+1} · ${timestamp(start)} – ${timestamp(end)}\n${scene.heading}\n${scene.narration}`).join('\n\n')+'\n');
  add('captions.srt',timeline.map(({scene,start,end},i)=>`${i+1}\n${timestamp(start)} --> ${timestamp(end)}\n${scene.narration.replace(/\s+/g,' ')}\n`).join('\n'));
  add('storyboard.json',JSON.stringify(story,null,2)+'\n');
  add('manifest.json',JSON.stringify({
    version:1,title:story.title,language:story.language||'en-IN',style:story.style,ratio:story.ratio,
    durationSeconds:seconds,hasNarration,video:videoFile,sound:'sound.wav',script:'script.txt',
    captions:'captions.srt',storyboard:'storyboard.json',assets:'asset.html',player:'video.html',
    scenes:timeline.map(({scene,start,end})=>({heading:scene.heading,start,end}))
  },null,2)+'\n');
  add('asset.html',assetsPage(story,timeline,pictures,videoFile));
  add('video.html',videoPage(story,timeline,videoFile));
  signal?.throwIfAborted();
  const archive=await new Promise((resolve,reject)=>{
    const stop=zip(files,{level:3},(error,result)=>{
      signal?.removeEventListener('abort',abort);
      if(error)reject(error);else resolve(result);
    });
    const abort=()=>{stop();reject(signal.reason);};
    signal?.addEventListener('abort',abort,{once:true});
  });
  return {name,blob:new Blob([archive],{type:'application/zip'})};
}
