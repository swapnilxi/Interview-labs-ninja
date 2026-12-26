import {lcb} from '../shared/campaigns.js';
import {lcbMedia,prepareLcbMedia} from './lcb-media.js';
import {prepareVideoFonts} from './render.js';

const width = 1080;
const height = 1350;
const colors = {green:'#203721', lime:'#d7e69d', ivory:'#f3f4e9', ink:'#263925', muted:'#4a6148'};

export async function renderInfographic(story) {
  await Promise.all([prepareLcbMedia(story),prepareVideoFonts()]);
  const {logo, pack} = lcbMedia(story);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  const box = (x,y,w,h,r,color) => {
    ctx.beginPath();
    ctx.roundRect(x,y,w,h,r);
    ctx.fillStyle = color;
    ctx.fill();
  };
  const text = (value,x,y,maxWidth,size,color,weight,maxLines) => {
    ctx.font = `${weight} ${size}px "Inter", "Noto Sans Devanagari Variable", system-ui, sans-serif`;
    const lines = [];
    for (const word of value.trim().split(/\s+/u)) {
      const last = lines.at(-1);
      if (last && ctx.measureText(last+' '+word).width<=maxWidth) lines[lines.length-1] += ' '+word;
      else lines.push(word);
    }
    ctx.fillStyle = color;
    lines.slice(0,maxLines).forEach((line,index) => {
      const clipped = index===maxLines-1 && lines.length>maxLines;
      ctx.fillText(clipped?line+'…':line,x,y+index*size*1.18,maxWidth);
    });
    return y+Math.min(maxLines,lines.length)*size*1.18;
  };

  box(0,0,width,height,0,colors.ivory);
  box(40,40,1000,334,34,colors.green);
  if (logo) {
    box(80,76,74,74,14,'#fff');
    ctx.drawImage(logo,85,81,64,64);
  }
  const nameX = logo ? 173 : 80;
  text(lcb.name,nameX,122,550,28,colors.lime,700,1);
  text(story.title,80,224,pack?596:890,61,'#fff',800,2);
  if (pack) {
    const scale = Math.min(325/pack.width,280/pack.height);
    ctx.drawImage(pack,835-pack.width*scale/2,208-pack.height*scale/2,pack.width*scale,pack.height*scale);
  }

  const count = story.scenes.length;
  const columns = count>4 ? 2 : 1;
  const panelWidth = columns===2 ? 490 : 1000;
  const gap = 20;
  const rows = Math.ceil(count/columns);
  const panelHeight = Math.min(275,(794-(rows-1)*gap)/rows);
  story.scenes.forEach((scene,index) => {
    const x = 40+(index%columns)*(panelWidth+gap);
    const y = 400+Math.floor(index/columns)*(panelHeight+gap);
    box(x,y,panelWidth,panelHeight,24,'#ffffff');
    box(x+20,y+23,6,panelHeight-46,3,'#8fa84a');
    const headingSize = columns===2 ? 28 : 37;
    const headingEnd = text(scene.heading,x+42,y+50,panelWidth-76,headingSize,colors.ink,800,2);
    const body = scene.caption || scene.narration;
    const data = scene.values?.length===scene.labels?.length
      ? scene.values?.map((value,i)=>scene.labels[i]+' '+new Intl.NumberFormat(story.language).format(value)).join('  ·  ')
      : undefined;
    const bodySize = columns===2 ? 23 : 30;
    const bodyLines = Math.max(1,Math.min(3,Math.floor((y+panelHeight-headingEnd-(data?36:6))/(bodySize*1.18))));
    text(body,x+42,headingEnd+6,panelWidth-76,bodySize,colors.muted,500,bodyLines);
    if (data) text(data,x+42,y+panelHeight-21,panelWidth-76,21,colors.ink,700,1);
  });
  box(40,1222,1000,88,23,colors.lime);
  text(lcb.website,78,1278,920,32,colors.green,800,1);

  return new Promise((resolve,reject)=>canvas.toBlob(blob=>{
    if (blob) resolve(blob);
    else reject(new Error('The browser could not export the infographic.'));
  },'image/png'));
}
