import {lcb} from './campaigns.js';

export const styles = {
  flat: 'Flat illustration',
  whiteboard: 'Whiteboard',
  dashboard: 'Data dashboard',
  ugc: 'UGC creator',
  kinetic: 'Kinetic typography'
};

export const visuals = ['orbit','bars','steps','focus','network','spark'];
export const commonsLicenses = ['Public domain','CC0'];

export function commonsImage(image) {
  if (!commonsLicenses.includes(image?.license)) return;
  try {
    const url=new URL(image.url), source=new URL(image.source);
    if (!['https://upload.wikimedia.org','https://thumb.wikimedia.org'].includes(url.origin) || !url.pathname.startsWith('/wikipedia/commons/') ||
        source.origin!=='https://commons.wikimedia.org' || !source.pathname.startsWith('/wiki/File:') ||
        [url,source].some(link=>link.username||link.password)) return;
    return {url:url.href,source:source.href,license:image.license,
      title:String(image.title||'Wikimedia Commons image').slice(0,200),credit:String(image.credit||'').slice(0,200)};
  } catch {
    return;
  }
}
export const languages = {'en-IN':'English','hi-IN':'Hindi',hinglish:'Hinglish','ta-IN':'Tamil','te-IN':'Telugu','bn-IN':'Bengali','mr-IN':'Marathi','gu-IN':'Gujarati','kn-IN':'Kannada','ml-IN':'Malayalam','pa-IN':'Punjabi','od-IN':'Odia'};
export const providers = {
  sarvam:{label:'Sarvam Token Factory', model:'sarvam-105b'},
  gemini:{label:'Google Gemini', model:'gemini-3.5-flash-lite'},
  openai:{label:'OpenAI', model:'gpt-5.4-mini'},
  deepseek:{label:'DeepSeek', model:'deepseek-flash'}
};

export const sample = {
  title:'The power of small steps',
  style:'flat',
  ratio:'16:9',
  scenes:[
    {heading:'Small steps. Big things.',caption:'Progress starts with one move.',narration:'Big things rarely start big. They start with one small step.',visual:'orbit',seconds:5,labels:['IDEA','ACTION','PROGRESS']},
    {heading:'Make it easy to start.',caption:'Lower the bar for the first move.',narration:'Choose a step so small that starting feels easier than putting it off.',visual:'steps',seconds:5,labels:['01','02','03']},
    {heading:'Build a rhythm.',caption:'Repeat what works.',narration:'Repeat the step at a time and place you can count on.',visual:'bars',seconds:5,labels:['MON','WED','FRI']},
    {heading:'Keep moving.',caption:'One step today is enough.',narration:'Look back at how far you have come, then take the next small step.',visual:'spark',seconds:5,labels:['TODAY','NEXT','AHEAD']}
  ]
};

export function normalizeStory(raw, {style,ratio,duration}) {
  if (!raw || !Array.isArray(raw.scenes) || raw.scenes.length < 2 || raw.scenes.length > 8) {
    throw new Error('The model did not return a usable storyboard. Try generating again.');
  }
  const clean = (value, max) => typeof value === 'string' ? Array.from(value.trim()).slice(0,max).join('') : '';
  const scenes = raw.scenes.map((item,index) => ({
    heading:clean(item?.heading,55),
    caption:clean(item?.caption,90),
    narration:clean(item?.narration,450),
    visual:visuals.includes(item?.visual) ? item.visual : visuals[index % visuals.length],
    labels:Array.isArray(item?.labels) ? item.labels.slice(0,3).map(label => clean(label,16)) : [],
    ...(typeof item?.imageQuery==='string' && item.imageQuery.trim() ? {imageQuery:clean(item.imageQuery,85)} : {}),
    ...(Array.isArray(item?.sourceIds)?{sourceIds:[...new Set(item.sourceIds.filter(id=>Number.isInteger(id)&&id>=1&&id<=4))]}:{}),
    ...(Array.isArray(item?.values) && item.values.length >= 2 && item.values.length <= 3 &&
      item.values.every(value => Number.isFinite(value) && value >= 0) ? {values:item.values} : {}),
    seconds:Math.max(3,Math.min(15,Number(item?.seconds) || 5))
  }));
  if (scenes.some(scene => !scene.heading || !scene.narration)) throw new Error('The model returned an incomplete storyboard.');
  const total = scenes.reduce((sum,scene) => sum + scene.seconds,0);
  for (const scene of scenes) scene.seconds = scene.seconds / total * duration;
  return {title:clean(raw.title,70) || scenes[0].heading,style,ratio,scenes};
}

export function importStory(raw) {
  if(!Object.hasOwn(styles,raw?.style)||!['16:9','9:16','1:1'].includes(raw.ratio) || !Array.isArray(raw.scenes) ||
    raw.scenes.some(scene=>!Number.isFinite(scene?.seconds)||scene.seconds<.5||scene.seconds>60)) throw new Error('This file is not a valid Framecraft storyboard.');
  const length=raw.scenes.reduce((sum,scene)=>sum+scene.seconds,0);
  if(length>180) throw new Error('Storyboards can be up to 180 seconds.');
  const next=normalizeStory(raw,{style:raw.style,ratio:raw.ratio,duration:length});
  if(raw.style==='ugc'&&raw.avatar===true)next.avatar=true;
  if(raw.style==='ugc'&&raw.kineticMascot===true)next.kineticMascot=true;
  if(Object.hasOwn(lcb.presets,raw.lcbPreset)){
    next.lcbPreset=raw.lcbPreset;
    if(raw.navyakoshPack===true)next.navyakoshPack=true;
  }
  next.scenes.forEach((scene,index)=>{
    scene.seconds=raw.scenes[index].seconds;
    const image=commonsImage(raw.scenes[index].image);
    if(image)scene.image=image;
    if(raw.scenes[index].skipImage===true)scene.skipImage=true;
    if(['contain','cover'].includes(raw.scenes[index].fit))scene.fit=raw.scenes[index].fit;
    if(typeof raw.scenes[index].shelfImage==='string'&&/^[a-f0-9-]{36}$/i.test(raw.scenes[index].shelfImage)) {
      scene.shelfImage=raw.scenes[index].shelfImage;
    }
    if(raw.brand&&typeof raw.scenes[index].brandImage==='string'&&/^[a-f0-9-]{36}$/i.test(raw.scenes[index].brandImage)) {
      scene.brandImage=raw.scenes[index].brandImage;
    }
  });
  next.language=Object.hasOwn(languages,raw.language)?raw.language:'en-IN';
  next.palette=Array.isArray(raw.palette)?raw.palette.filter(color=>typeof color==='string'&&/^#[0-9a-f]{6}$/i.test(color)).slice(0,5):undefined;
  if(raw.brand && typeof raw.brand.name==='string' && Number.isInteger(raw.brand.version)){
    const snapshot=JSON.stringify(raw.brand);
    if(snapshot.length<=36000)next.brand=JSON.parse(snapshot);
  }
  if(raw.creativeStyle&&typeof raw.creativeStyle.name==='string')next.creativeStyle=raw.creativeStyle;
  if(Array.isArray(raw.sources))next.sources=raw.sources.slice(0,4).filter(item=>
    typeof item?.title==='string'&&typeof item.url==='string'&&/^https:\/\/en\.wikipedia\.org\/\?curid=\d+$/.test(item.url));
  return next;
}
