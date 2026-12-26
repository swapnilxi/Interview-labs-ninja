import logo from './brand-assets/lcb-logo.jpg';
import pack from './brand-assets/navyakosh.png';

let imagesPromise;
let images;

function decode(asset) {
  const image = new Image();
  image.src = typeof asset==='string'?asset:asset.src;
  return image.decode().then(() => image);
}

export function prepareLcbMedia(story) {
  if (!story.lcbPreset) return;
  imagesPromise ??= Promise.allSettled([decode(logo), decode(pack)]).then(([logoResult, packResult]) => {
    images = {
      logo:logoResult.status==='fulfilled'?logoResult.value:undefined,
      pack:packResult.status==='fulfilled'?packResult.value:undefined
    };
  });
  return imagesPromise;
}

export function lcbMedia(story) {
  if (!story.lcbPreset) return {};
  return {logo: images?.logo, pack: story.navyakoshPack ? images?.pack : undefined};
}
