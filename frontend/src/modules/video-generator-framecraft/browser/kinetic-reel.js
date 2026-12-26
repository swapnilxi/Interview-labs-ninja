import {mouthOpening} from './avatar.js';
import {lcb} from '../shared/campaigns.js';

const clamp = value => Math.max(0, Math.min(1, value));
const fontFamily = '"Inter", "Noto Sans Devanagari Variable", system-ui, sans-serif';

// Unit step response of an underdamped spring. A fixed timeline makes scrubbing
// and the exported video show the same motion at the same time.
export function spring(time) {
  const t = Math.max(0, time);
  const decay = 8;
  const frequency = 16;
  return 1 - Math.exp(-decay*t)*(Math.cos(frequency*t)+decay/frequency*Math.sin(frequency*t));
}

function panel(ctx,x,y,w,h,r,color) {
  ctx.beginPath();
  ctx.roundRect(x,y,w,h,r);
  ctx.fillStyle = color;
  ctx.fill();
}

function text(ctx,value,x,y,size,color,maxWidth,weight=800) {
  ctx.font = weight+' '+size+'px '+fontFamily;
  ctx.fillStyle = color;
  ctx.fillText(value,x,y,maxWidth);
}

function ellipse(ctx,x,y,rx,ry,color) {
  ctx.beginPath();
  ctx.ellipse(x,y,rx,ry,0,0,Math.PI*2);
  ctx.fillStyle = color;
  ctx.fill();
}

function leaf(ctx,x,y,angle,scale,color) {
  ctx.save();
  ctx.translate(x,y);
  ctx.rotate(angle);
  ctx.scale(scale,scale);
  ctx.beginPath();
  ctx.moveTo(0,0);
  ctx.quadraticCurveTo(-54,-27,0,-104);
  ctx.quadraticCurveTo(55,-34,0,0);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();
}

function mascot(ctx,x,y,scale,time,mouth) {
  ctx.save();
  ctx.translate(x,y);
  ctx.scale(scale,scale);
  ellipse(ctx,0,147,109,18,'#0b211c48');
  ctx.translate(0,Math.sin(time*3)*6+mouth*4);
  ctx.rotate(Math.sin(time*2.6)*.045);
  leaf(ctx,2,-88,-.76+Math.sin(time*3)*.09,.9,'#81b940');
  leaf(ctx,4,-88,.65+Math.sin(time*3+.5)*.09,1.1,'#bee552');
  ellipse(ctx,-62,121,39,23,'#324923');
  ellipse(ctx,62,121,39,23,'#324923');
  ellipse(ctx,-105,22,35,19,'#9ac542');
  ellipse(ctx,105,22,35,19,'#9ac542');
  ellipse(ctx,0,11,112,113,'#557d31');
  ellipse(ctx,0,0,109,107,'#dbe98a');
  ellipse(ctx,-42,-41,35,28,'#f5f5c4');
  const blink = (time+.82)%3.4;
  const eye = blink<.15 ? 2 : 13;
  ellipse(ctx,-36,-7,9,eye,'#172a20');
  ellipse(ctx,36,-7,9,eye,'#172a20');
  if (eye>2) {
    ellipse(ctx,-33,-11,3,4,'#fff');
    ellipse(ctx,39,-11,3,4,'#fff');
  }
  ellipse(ctx,-62,20,17,7,'#f4b97a');
  ellipse(ctx,62,20,17,7,'#f4b97a');
  ellipse(ctx,0,35,15+mouth*4,4+mouth*12,'#243621');
  if (mouth>.3) ellipse(ctx,0,36+mouth*6,10,3,'#e78974');
  ctx.restore();
}

function tiltCard(ctx,label,x,y,angle,fill) {
  const w=252;
  const h=68;
  const focal=430;
  function project(px,py) {
    const depth=px*Math.sin(angle);
    const scale=focal/(focal+depth);
    return [px*Math.cos(angle)*scale,py*scale];
  }
  ctx.save();
  ctx.translate(x,y);
  ctx.rotate(angle*.23);
  ctx.beginPath();
  for (const [px,py] of [[-w/2,-h/2],[w/2,-h/2],[w/2,h/2],[-w/2,h/2]]) {
    ctx.lineTo(...project(px,py));
  }
  ctx.closePath();
  ctx.shadowColor='#0b211c45';
  ctx.shadowBlur=16;
  ctx.shadowOffsetY=8;
  ctx.fillStyle=fill;
  ctx.fill();
  ctx.shadowColor='transparent';
  ctx.textAlign='center';
  text(ctx,label,0,9,27,'#203721',213);
  ctx.restore();
}

function captionIndex(words,speech,voiceTime,progress) {
  const activity=speech?.activity;
  const total=activity?.at(-1);
  const frame=speech?Math.min(speech.levels.length,Math.max(0,Math.floor(voiceTime*speech.rate))):0;
  const spoken=total ? activity[frame]/total : clamp(progress);
  const weights=words.map(word=>Math.max(2,Array.from(word).length));
  let remaining=spoken*weights.reduce((sum,value)=>sum+value,0);
  for (const [index,weight] of weights.entries()) {
    remaining-=weight;
    if (remaining<0) return index;
  }
  return words.length-1;
}

function caption(ctx,narration,speech,voiceTime,progress) {
  const words=narration.trim().split(/\s+/u).filter(Boolean);
  if (!words.length) return;
  const index=captionIndex(words,speech,voiceTime,progress);
  const start=index-index%4;
  const block=words.slice(start,start+4);
  const size=39;
  ctx.font='850 '+size+'px '+fontFamily;
  const widths=block.map(word=>ctx.measureText(word).width+25);
  const total=widths.reduce((sum,width)=>sum+width,0);
  ctx.save();
  ctx.translate(360,976);
  const scale=Math.min(1,596/total);
  ctx.scale(scale,scale);
  let x=-total/2;
  for (const [offset,word] of block.entries()) {
    const active=start+offset===index;
    if (active) panel(ctx,x,-42,widths[offset]-3,56,24,'#dbf067');
    text(ctx,word,x+11,0,size,active?'#23351e':'#fff',widths[offset]-22,850);
    x+=widths[offset];
  }
  ctx.restore();
}

export function renderKineticReel(ctx,story,{scene,index,elapsed,time,w,h,photo,pack,logo,speech,voiceTime}) {
  ctx.save();
  ctx.scale(w/720,h/1280);
  const cut=Math.floor(elapsed/1.32);
  const close=cut%2===1;
  const otherSide=index%2===1;
  const entrance=spring(elapsed);
  const layoutColors=index%2===0?['#193a2d','#244737']:['#2a3d23','#365237'];
  const background=ctx.createLinearGradient(0,0,720,1280);
  background.addColorStop(0,layoutColors[0]);
  background.addColorStop(1,'#112922');
  ctx.fillStyle=background;
  ctx.fillRect(0,0,720,1280);

  if (photo&&!pack){
    const scale=Math.max(720/photo.width,660/photo.height)*(close?1.13:1);
    const pw=photo.width*scale,ph=photo.height*scale;
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(40,301,640,558,38);
    ctx.clip();
    ctx.globalAlpha=.20;
    ctx.drawImage(photo,360-pw/2,580-ph/2,pw,ph);
    ctx.restore();
  }
  ctx.strokeStyle='#d5ed9440';
  ctx.lineWidth=1.4;
  for (let y=365;y<870;y+=55){
    ctx.beginPath();
    ctx.moveTo(45,y);
    ctx.quadraticCurveTo(385,y-110,675,y+22);
    ctx.stroke();
  }

  if (story.lcbPreset) {
    panel(ctx,52,63,255,59,29,'#eff2e5');
    if (logo) ctx.drawImage(logo,62,69,47,47);
    text(ctx,lcb.name,logo?120:72,101,23,'#29442f',logo?167:210);
  }

  const headline=scene.heading.split(/\s+/u);
  const middle=Math.ceil(headline.length/2);
  const split=scene.heading.length>20&&headline.length>2;
  const titleY=story.lcbPreset?211:177;
  ctx.save();
  ctx.translate(0,(1-entrance)*37);
  text(ctx,split?headline.slice(0,middle).join(' '):scene.heading,52,titleY,62,'#fff',614,900);
  if (split) text(ctx,headline.slice(middle).join(' '),52,titleY+68,62,'#e2ef9f',614,900);
  ctx.restore();

  const y=close?577:605;
  const x=pack?190:otherSide?462:249;
  ellipse(ctx,x,614,close?225:206,close?237:218,layoutColors[1]);
  ellipse(ctx,x,614,close?196:172,close?209:185,'#b8d56819');
  const labels=scene.labels?.filter(Boolean).slice(0,3);
  if (pack) {
    const scale=Math.min(348/pack.width,352/pack.height)*(close?1.08:1);
    const width=pack.width*scale;
    const height=pack.height*scale;
    panel(ctx,366,380,304,389,37,'#f7f6dc');
    ctx.drawImage(pack,518-width/2,573-height/2,width,height);
  }
  mascot(ctx,x,y+(1-entrance)*101,(close?1.25:1.05)*(.78+.22*entrance)*(pack?.87:1),time,mouthOpening(speech,voiceTime));

  const cards=labels?.length?labels:scene.caption?[scene.caption]:[];
  (pack?cards.slice(0,2):cards).forEach((label,i)=>{
    const local=elapsed-.15-i*.19;
    if (local<=0) return;
    const bounce=spring(local);
    const direction=otherSide?-1:1;
    const cardX=pack?210+i*295:otherSide?183:535;
    const cardY=pack?830:401+i*94;
    const angle=(close?.28:.16)*direction+(1-bounce)*.54*direction;
    ctx.save();
    ctx.globalAlpha=clamp(local/.11);
    tiltCard(ctx,label,cardX+direction*(1-bounce)*130,cardY+(1-bounce)*23,angle,i===0?'#e0ed98':'#f7f6e7');
    ctx.restore();
  });

  caption(ctx,scene.narration,speech,voiceTime,elapsed/scene.seconds);
  if (story.lcbPreset&&index===story.scenes.length-1) {
    panel(ctx,166,1045,388,63,31,'#e2eea6');
    ctx.textAlign='center';
    text(ctx,lcb.website,360,1085,30,'#213c2a',335);
  }
  ctx.restore();
}
