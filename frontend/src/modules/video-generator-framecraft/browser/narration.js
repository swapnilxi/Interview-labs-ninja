import {renderSoundtrack} from './soundtrack.js';
import {measureSpeech} from './avatar.js';
import {usesKineticMascot} from '../shared/campaigns.js';

const motions = new WeakMap();
export const narrationMotion = clip => motions.get(clip);

export async function narrateStory(client, next, {provider,voice,language,key,tightTiming=false}, progress=()=>{}) {
  if(provider==='none')return [];
  const context=new AudioContext();
  try {
    const clips=[];
    for(const [index,scene] of next.scenes.entries()){
      progress(index+1,next.scenes.length);
      const clip=await client.speech({provider,key,text:scene.narration,language,voice});
      const decoded=await context.decodeAudioData(await clip.arrayBuffer());
      if(next.avatar||usesKineticMascot(next))motions.set(clip,measureSpeech(decoded));
      const spoken=decoded.duration+.3;
      scene.seconds=tightTiming ? Math.max(spoken,Math.min(scene.seconds,spoken+.65)) : Math.max(scene.seconds,spoken);
      clips.push(clip);
    }
    return clips;
  } finally {await context.close();}
}

export async function narrateScript(client, text, settings, progress) {
  const words=text.match(/\S+/gu);
  const chunks=[];
  let chunk='';
  for (const word of words) {
    const characters=Array.from(word);
    for (let i=0;i<characters.length;i+=450) {
      const part=characters.slice(i,i+450).join('');
      if (chunk && chunk.length+part.length+1>900) {
        chunks.push(chunk);
        chunk='';
      }
      chunk+=(chunk?' ':'')+part;
    }
  }
  if(chunk)chunks.push(chunk);
  const decoder=new OfflineAudioContext(1,1,24000);
  const buffers=[];
  for (const [index,part] of chunks.entries()) {
    progress(index+1,chunks.length);
    const audio=await client.speech({...settings,text:part});
    buffers.push(await decoder.decodeAudioData(await audio.arrayBuffer()));
  }
  const scenes=buffers.map(buffer=>({seconds:buffer.duration+.12}));
  return renderSoundtrack({scenes},buffers,scenes.reduce((total,scene)=>total+scene.seconds,0));
}
