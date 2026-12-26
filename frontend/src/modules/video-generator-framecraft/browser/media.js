import {prepareVideoFonts,render} from './render.js';
import {narrationLeadIn,renderSoundtrack,scheduleNarration} from './soundtrack.js';
import {preparePhotos} from './commons.js';
import {measureSpeech} from './avatar.js';
import {usesKineticMascot} from '../shared/campaigns.js';

const seek = (video,time) => new Promise((resolve,reject) => {
  if (Math.abs(video.currentTime-time)<.002 && video.readyState>=2) return resolve();
  const timer=setTimeout(()=>finish(new Error('The reference video could not be read.')),6000);
  function finish(error) {
    clearTimeout(timer);video.removeEventListener('seeked',done);video.removeEventListener('error',failed);
    error?reject(error):resolve();
  }
  const done=()=>finish();
  const failed=()=>finish(new Error('This video format could not be decoded.'));
  video.addEventListener('seeked',done,{once:true});video.addEventListener('error',failed,{once:true});
  video.currentTime=time;
});

export async function readReference(source) {
  const localFile=typeof source!=='string';
  if (localFile&&!source.type.startsWith('video/')&&!/\.(mp4|webm|mov)$/i.test(source.name||'')) {
    throw new Error('Choose a supported video file.');
  }
  const url=localFile?URL.createObjectURL(source):source;
  const video=document.createElement('video');
  video.muted=true;video.preload='auto';
  // A reference served by another origin (the FastAPI backend) must be CORS-loaded or the frames cannot be read.
  if(!localFile)video.crossOrigin='anonymous';
  try {
    await new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(new Error('The reference took too long to load.')),8000);
      video.onloadeddata=()=>{clearTimeout(timer);resolve();};
      video.onerror=()=>{clearTimeout(timer);reject(new Error('This video format could not be decoded.'));};
      video.src=url;
    });
    if (!Number.isFinite(video.duration)||video.duration<=0) throw new Error('Choose a video with a known duration.');
    const canvas=document.createElement('canvas');
    const scale=Math.min(1,480/Math.max(video.videoWidth,video.videoHeight));
    canvas.width=Math.round(video.videoWidth*scale);canvas.height=Math.round(video.videoHeight*scale);
    const c=canvas.getContext('2d',{willReadFrequently:true});
    const frames=[], colors=new Map();
    const timestamps=[.1,.35,.6,.85].map(fraction=>Number((video.duration*fraction).toFixed(3)));
    for(const time of timestamps){
      await seek(video,time);
      c.drawImage(video,0,0,canvas.width,canvas.height);
      frames.push(canvas.toDataURL('image/jpeg',.64));
      const {data}=c.getImageData(0,0,canvas.width,canvas.height);
      for(let i=0;i<data.length;i+=64){
        const rgb=[data[i],data[i+1],data[i+2]];
        const max=Math.max(...rgb),min=Math.min(...rgb);
        if(max-min<65 || max<105 || (max+min)/2<90) continue;
        const hex='#'+rgb.map(value=>Math.min(255,Math.round(value/48)*48).toString(16).padStart(2,'0')).join('');
        colors.set(hex,(colors.get(hex)||0)+1);
      }
    }
    const palette=[...colors].sort((a,b)=>b[1]-a[1]).slice(0,2).map(([hex])=>hex);
    return {frames,palette,info:{duration:video.duration,width:video.videoWidth,height:video.videoHeight,timestamps}};
  } finally {
    video.onloadeddata=null;video.onerror=null;video.removeAttribute('src');video.load();
    if(localFile)URL.revokeObjectURL(url);
  }
}

export async function record(canvas,story,audio=[],onProgress=()=>{},{signal,loadAsset,includeSound=false,videoBitsPerSecond=5_000_000}={}) {
  signal?.throwIfAborted();
  const types=['video/mp4;codecs=avc1.42001f,mp4a.40.2','video/mp4','video/webm;codecs=vp9,opus','video/webm;codecs=vp8,opus'];
  const mimeType=types.find(type=>globalThis.MediaRecorder?.isTypeSupported(type));
  if(!mimeType || !canvas.captureStream) throw new Error('Video export requires a browser with canvas recording support.');
  const audioContext=audio.some(Boolean)?new AudioContext():null;
  let stream, source, recorder, frame, timer;
  const abort=()=>{if(recorder?.state==='recording')recorder.stop();};
  try {
    if(audioContext) await audioContext.resume();
    await Promise.all([prepareVideoFonts(),preparePhotos(story,signal,{loadAsset})]);
    const buffers=audioContext ? await Promise.all(audio.map(blob=>blob ? blob.arrayBuffer().then(buffer=>audioContext.decodeAudioData(buffer)) : null)) : [];
    const avatarTiming={speechMotion:story.avatar||usesKineticMascot(story)?buffers.map(buffer=>buffer&&measureSpeech(buffer)):undefined,
      narrationOffset:narrationLeadIn};
    signal?.throwIfAborted();
    const dest=audioContext?.createMediaStreamDestination();
    const tracks=dest?.stream.getAudioTracks() || [];
    render(canvas,story,0);
    stream=canvas.captureStream(30);
    tracks.forEach(track=>stream.addTrack(track));
    recorder=new MediaRecorder(stream,{mimeType,videoBitsPerSecond});
    const chunks=[];
    const output=new Promise((resolve,reject)=>{
      recorder.ondataavailable=event=>{if(event.data.size) chunks.push(event.data);};
      recorder.onerror=()=>reject(new Error('Video recording failed.'));
      recorder.onstop=()=>chunks.length ? resolve(new Blob(chunks,{type:recorder.mimeType})) : reject(new Error('The browser returned an empty recording.'));
    });
    const duration=story.scenes.reduce((sum,scene)=>sum+scene.seconds,0);
    recorder.start(250);
    signal?.addEventListener('abort',abort,{once:true});
    if(audioContext)source=scheduleNarration(audioContext,dest,story,buffers,audioContext.currentTime);
    const start=performance.now();
    const tick=now=>{
      const elapsed=Math.min(duration,(now-start)/1000);
      render(canvas,story,elapsed,avatarTiming);onProgress(elapsed);
      if(elapsed<duration) frame=requestAnimationFrame(tick);
    };
    frame=requestAnimationFrame(tick);
    timer=setTimeout(()=>{if(recorder.state!=='inactive') recorder.stop();},duration*1000);
    const blob=await output;
    signal?.throwIfAborted();
    const sound=includeSound?await renderSoundtrack(story,buffers,duration):undefined;
    signal?.throwIfAborted();
    return {blob,extension:blob.type.includes('mp4')?'mp4':'webm',...(includeSound?{sound}:{})};
  } finally {
    signal?.removeEventListener('abort',abort);
    clearTimeout(timer);cancelAnimationFrame(frame);
    if(recorder && recorder.state!=='inactive') recorder.stop();
    source?.forEach(node=>node?.disconnect());
    stream?.getTracks().forEach(track=>track.stop());
    await audioContext?.close();
  }
}
