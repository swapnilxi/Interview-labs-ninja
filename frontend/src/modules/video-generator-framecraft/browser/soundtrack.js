const sampleRate=24000;
export const narrationLeadIn=.05;

export function scheduleNarration(context,destination,story,buffers,origin) {
  let offset=narrationLeadIn;
  return story.scenes.map((scene,index)=>{
    const buffer=buffers[index];
    const start=origin+offset;
    offset+=scene.seconds;
    if(!buffer)return null;
    const source=context.createBufferSource();
    source.buffer=buffer;
    source.connect(destination);
    source.start(start);
    return source;
  });
}

export async function renderSoundtrack(story,buffers,seconds) {
  const frames=Math.max(1,Math.round(seconds*sampleRate));
  let samples;
  if(buffers.some(Boolean)){
    const context=new OfflineAudioContext(1,frames,sampleRate);
    scheduleNarration(context,context.destination,story,buffers,0);
    samples=(await context.startRendering()).getChannelData(0);
  }
  const wav=new ArrayBuffer(44+frames*2);
  const view=new DataView(wav);
  const label=(position,value)=>Array.from(value).forEach((char,index)=>view.setUint8(position+index,char.charCodeAt(0)));
  label(0,'RIFF');view.setUint32(4,wav.byteLength-8,true);
  label(8,'WAVE');label(12,'fmt ');
  view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,1,true);
  view.setUint32(24,sampleRate,true);view.setUint32(28,sampleRate*2,true);
  view.setUint16(32,2,true);view.setUint16(34,16,true);
  label(36,'data');view.setUint32(40,frames*2,true);
  if(samples){
    for(let index=0;index<frames;index++){
      const sample=Math.max(-1,Math.min(1,samples[index]));
      view.setInt16(44+index*2,sample*(sample<0?32768:32767),true);
    }
  }
  return new Blob([wav],{type:'audio/wav'});
}
