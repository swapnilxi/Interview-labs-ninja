import {createHash} from 'node:crypto';

const cache=new Map();

export async function getJson(url,{headers={},cacheResponse=true}={}) {
  const key=createHash('sha256').update(url.href).digest('hex');
  const hit=cacheResponse&&cache.get(key);
  if(hit&&hit.expires>Date.now())return hit.data;
  const response=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(7000),
    headers:{'User-Agent':'Framecraft/1.0 (local creative studio)','Accept':'application/json',...headers}});
  if(!response.ok)throw new Error('The source returned HTTP '+response.status+'.');
  const reader=response.body.getReader();
  const decoder=new TextDecoder();
  let text='', size=0;
  try {
    for(;;) {
      const {done,value}=await reader.read();
      if(done)break;
      size+=value.length;
      if(size>180000)throw new Error('The source response was too large.');
      text+=decoder.decode(value,{stream:true});
    }
    const data=JSON.parse(text+decoder.decode());
    if(cacheResponse){
      if(cache.size>=64)cache.delete(cache.keys().next().value);
      cache.set(key,{data,expires:Date.now()+600000});
    }
    return data;
  } finally {await reader.cancel().catch(()=>{});}
}

export async function researchTopic(topic) {
  topic=typeof topic==='string'?topic.trim().slice(0,160):'';
  if(!topic)throw new Error('Enter a research topic.');
  const url=new URL('https://en.wikipedia.org/w/api.php');
  url.search=new URLSearchParams({action:'query',format:'json',formatversion:'2',generator:'search',
    gsrsearch:topic,gsrnamespace:'0',gsrlimit:'4',prop:'extracts',exintro:'1',explaintext:'1',exchars:'850',exlimit:'4'});
  const result=await getJson(url);
  return (result.query?.pages||[]).sort((a,b)=>a.index-b.index).filter(page=>page.extract).map(page=>({
    title:page.title,text:page.extract,url:'https://en.wikipedia.org/?curid='+page.pageid
  }));
}

export async function referenceMetadata(value) {
  let url;
  try {url=new URL(value);}catch{throw new Error('Enter a public YouTube video URL.');}
  if(url.protocol!=='https:'||url.username||url.password||url.port)throw new Error('Use a public HTTPS YouTube URL.');
  const parts=url.pathname.split('/').filter(Boolean);
  const id=url.hostname==='youtu.be'?parts[0]:
    ['youtube.com','www.youtube.com','m.youtube.com'].includes(url.hostname)?
      (['shorts','embed'].includes(parts[0])?parts[1]:url.searchParams.get('v')):'';
  if(!/^[\w-]{11}$/.test(id||''))throw new Error('Use a YouTube video or Short URL.');
  const source='https://www.youtube.com/watch?v='+id;
  const endpoint=new URL('https://www.youtube.com/oembed');
  endpoint.search=new URLSearchParams({url:source,format:'json'});
  const result=await getJson(endpoint);
  return {title:result.title,creator:result.author_name,url:source,embed:'https://www.youtube-nocookie.com/embed/'+id};
}

export const assetKinds=['images','videos','audio','effects'];

export function publicUrl(value,hosts,prefix='/') {
  try{
    const url=new URL(value);
    if(url.protocol==='https:'&&hosts.includes(url.hostname)&&!url.username&&!url.password&&!url.port&&url.pathname.startsWith(prefix))return url.href;
  }catch{}
}

const mediaHosts=['upload.wikimedia.org','thumb.wikimedia.org'];
const plain=value=>typeof value==='string'?value.replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim().slice(0,250):'';

export function assetQuery(value) {
  return plain(value).replace(/[^\p{L}\p{M}\p{N}\s-]/gu,' ').replace(/\s+/g,' ').trim().slice(0,100);
}

export async function commonsAssets(query,kind) {
  const type={images:'bitmap',videos:'video',audio:'audio',effects:'audio'}[kind];
  const url=new URL('https://commons.wikimedia.org/w/api.php');
  url.search=new URLSearchParams({action:'query',format:'json',formatversion:'2',generator:'search',
    gsrsearch:assetQuery(query)+(kind==='effects'?' sound effect':'')+' filetype:'+type,gsrnamespace:'6',gsrlimit:'12',
    prop:'imageinfo',iiprop:'url|mime|mediatype|extmetadata',iiurlwidth:'480',iiextmetadatalanguage:'en',
    iiextmetadatafilter:'LicenseShortName|LicenseUrl|Copyrighted|Restrictions|Artist|Attribution'});
  const result=await getJson(url);
  if(result.error)throw new Error('Wikimedia Commons could not run this search.');
  return (result.query?.pages||[]).sort((a,b)=>a.index-b.index).flatMap(page=>{
    const info=page.imageinfo?.[0], metadata=info?.extmetadata;
    const license=metadata?.LicenseShortName?.value;
    if(!license||metadata?.Restrictions?.value)return [];
    const approved=(license==='Public domain'&&metadata.Copyrighted?.value==='False')||license==='CC0'||/^CC BY(?:-SA)? [1-4]\.0$/.test(license);
    if(!approved)return [];
    const licenceUrl=license==='Public domain'?'https://commons.wikimedia.org/wiki/Help:Public_domain':
      publicUrl(metadata.LicenseUrl?.value,['creativecommons.org']);
    if(!licenceUrl)return [];
    if(kind==='images'&&!/^image\/(jpeg|png|webp|gif)$/.test(info.mime||''))return [];
    if(kind==='videos'&&!(/^video\//.test(info.mime||'')||info.mediatype==='VIDEO'))return [];
    if((kind==='audio'||kind==='effects')&&!(/^audio\//.test(info.mime||'')||info.mediatype==='AUDIO'))return [];
    const source=publicUrl(info.descriptionurl,['commons.wikimedia.org'],'/wiki/File:');
    const file=publicUrl(info.url,mediaHosts,'/wikipedia/commons/');
    if(!source||!file)return [];
    const thumbnail=publicUrl(info.thumburl,mediaHosts,'/wikipedia/commons/');
    const preview=kind==='images'?thumbnail||file:file;
    return [{id:source,kind,title:String(page.title||'Wikimedia Commons file').replace(/^File:/,'').slice(0,180),
      source,file,preview,thumbnail,license,licenceUrl,creator:plain(metadata.Attribution?.value||metadata.Artist?.value),provider:'Wikimedia Commons'}];
  }).slice(0,6);
}

export async function openverseAudio(query,kind) {
  const url=new URL('https://api.openverse.org/v1/audio/');
  url.search=new URLSearchParams({q:assetQuery(query),page_size:'8',license:'cc0,pdm,by,by-sa',
    ...(kind==='effects'?{source:'freesound'}:{})});
  const result=await getJson(url);
  return (result.results||[]).flatMap(row=>{
    const licences={pdm:'Public domain',cc0:'CC0',by:'CC BY','by-sa':'CC BY-SA'};
    if(!Object.hasOwn(licences,row.license)||!/^[-a-f0-9]{36}$/i.test(row.id||''))return [];
    const licenceUrl=publicUrl(row.license_url,['creativecommons.org']);
    if(!licenceUrl)return [];
    const preview=publicUrl(row.url,['cdn.freesound.org'],'/previews/')||publicUrl(row.url,mediaHosts,'/wikipedia/commons/');
    const source=publicUrl(row.foreign_landing_url,['freesound.org'],'/people/')||'https://openverse.org/audio/'+row.id;
    const license=licences[row.license]+(['by','by-sa'].includes(row.license)&&/^\d\.\d$/.test(row.license_version)?' '+row.license_version:'');
    return [{id:source,kind,title:plain(row.title)||'Openverse audio',source,preview,
      license,licenceUrl,creator:plain(row.creator),provider:row.provider==='freesound'?'Freesound via Openverse':'Openverse'}];
  }).slice(0,5);
}
