import {commonsImage} from '../shared/story.js';
import {prepareLcbMedia} from './lcb-media.js';

const decoded=new WeakMap();
const brandMedia=new WeakMap();
const shelfMedia=new WeakMap();

export function scenePhoto(scene) {
  return scene.image && decoded.get(scene.image)?.photo;
}

export const brandPhotos=story=>story.brand?brandMedia.get(story.brand)?.images:undefined;
export const shelfPhoto=scene=>shelfMedia.get(scene)?.photo;

async function loadPrivateImage(kind,id,signal) {
  if(!/^[a-f0-9-]{36}$/i.test(id||''))return;
  try {
    const response=await fetch('/api/studio?'+kind+'='+encodeURIComponent(id),{signal,credentials:'same-origin'});
    if(!response.ok||!/^image\/(png|jpeg|webp)(;|$)/i.test(response.headers.get('content-type')||''))return;
    return await createImageBitmap(await response.blob());
  }catch{return;}
}

async function prepareShelf(scene,signal) {
  if(!scene.shelfImage||scene.skipImage)return;
  const current=shelfMedia.get(scene);
  if(current)return current.promise;
  const entry={};
  entry.promise=loadPrivateImage('image',scene.shelfImage,signal).then(photo=>{
    if(photo)entry.photo=photo;
    else shelfMedia.delete(scene);
  });
  shelfMedia.set(scene,entry);
  return entry.promise;
}

async function prepareBrand(story,signal,loadAsset) {
  const brand=story.brand;
  if(!brand)return;
  if(brandMedia.has(brand))return brandMedia.get(brand).promise;
  const entry={images:{}};
  const requested=new Map([['logo',brand.logo?.id],['image',brand.image?.id]]);
  for(const scene of story.scenes)if(scene.brandImage&&!scene.skipImage)requested.set(scene.brandImage,scene.brandImage);
  entry.promise=Promise.all(Array.from(requested,async ([role,id])=>{
    if(!/^[a-f0-9-]{36}$/i.test(id||''))return;
    const image=loadAsset
      ?await loadAsset(id,signal).then(createImageBitmap).catch(()=>undefined)
      :await loadPrivateImage('asset',id,signal);
    if(image)entry.images[role]=image;
  }));
  brandMedia.set(brand,entry);
  return entry.promise;
}

async function preparePhoto(scene,signal) {
  const image=scene.image;
  if (!commonsImage(image)) return;
  const cached=decoded.get(image);
  if (cached) return cached.promise;
  const entry={};
  entry.promise=(async()=>{
    try {
      const response=await fetch(image.url,{signal,credentials:'omit'});
      if (!response.ok || !/^image\/(jpeg|png|webp)(;|$)/i.test(response.headers.get('content-type')||'')) return;
      entry.photo=await createImageBitmap(await response.blob());
      return entry.photo;
    } catch {
      return;
    } finally {
      if (!entry.photo) decoded.delete(image);
    }
  })();
  decoded.set(image,entry);
  return entry.promise;
}

export async function preparePhotos(story,signal,{loadAsset}={}) {
  const deadline=AbortSignal.any([AbortSignal.timeout(7000),...(signal?[signal]:[])]);
  await Promise.all([prepareLcbMedia(story),prepareBrand(story,deadline,loadAsset),...story.scenes.flatMap(scene=>[
    preparePhoto(scene,deadline),prepareShelf(scene,deadline)
  ])]);
  signal?.throwIfAborted();
}

async function matchPhoto(scene,used,signal) {
  const query=(scene.imageQuery||scene.heading).replace(/[^\p{L}\p{M}\p{N}\s-]/gu,' ').trim();
  if (!query || scene.values) return;
  const params=new URLSearchParams({
    action:'query',format:'json',formatversion:'2',origin:'*',generator:'search',
    gsrsearch:query+' filetype:bitmap',gsrnamespace:'6',gsrlimit:'12',
    prop:'imageinfo',iiprop:'url|mime|extmetadata',iiurlwidth:'800',
    iiextmetadatafilter:'LicenseShortName|Copyrighted|Restrictions|Artist|Attribution',
    iiextmetadatalanguage:'en'
  });
  const response=await fetch('https://commons.wikimedia.org/w/api.php?'+params,{signal,credentials:'omit'});
  if (!response.ok) return;
  const pages=(await response.json()).query?.pages||[];
  pages.sort((a,b)=>a.index-b.index);
  for (const page of pages) {
    const info=page.imageinfo?.[0];
    if (!info?.thumburl || !['image/jpeg','image/png','image/webp'].includes(info.mime)) continue;
    const metadata=info.extmetadata;
    const name=metadata?.LicenseShortName?.value;
    const license=name==='CC0'?'CC0':name==='Public domain'&&metadata?.Copyrighted?.value==='False'?'Public domain':undefined;
    if (!license || metadata.Restrictions?.value || used.has(info.descriptionurl)) continue;
    const credit=(metadata.Attribution?.value||metadata.Artist?.value||'').replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim();
    const image=commonsImage({url:info.thumburl,source:info.descriptionurl,license,title:page.title.replace(/^File:/,''),credit});
    if (!image) continue;
    used.add(image.source);
    scene.image=image;
    if (await preparePhoto(scene,signal)) return;
    delete scene.image;
    used.delete(image.source);
  }
}

export async function addCommonsPhotos(story,signal) {
  const used=new Set(story.scenes.flatMap(scene=>scene.image?[scene.image.source]:[]));
  const shared=AbortSignal.any([AbortSignal.timeout(16000),...(signal?[signal]:[])]);
  for (let i=0;i<story.scenes.length && !shared.aborted;i+=2) {
    await Promise.allSettled(story.scenes.slice(i,i+2).filter((scene,index)=>
      !(story.lcbPreset&&story.navyakoshPack&&i+index===0)&&!scene.image&&!scene.brandImage&&!scene.shelfImage&&!scene.skipImage)
      .map(scene=>matchPhoto(scene,used,shared)));
  }
  signal?.throwIfAborted();
  return story.scenes.filter(scene=>scenePhoto(scene)).length;
}
