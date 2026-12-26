import devanagariUrl from '@fontsource-variable/noto-sans-devanagari/files/noto-sans-devanagari-devanagari-wght-normal.woff2?url';
import {gsap} from 'gsap';
import {brandPhotos,scenePhoto,shelfPhoto} from './commons.js';
import {drawAvatar,mouthOpening} from './avatar.js';
import {lcb,usesKineticMascot} from '../shared/campaigns.js';
import {lcbMedia} from './lcb-media.js';
import {renderKineticReel} from './kinetic-reel.js';

const themes = {
  flat:{bg:'#e9e5ff',ink:'#20143d',accent:'#7551e8',second:'#ffb480',paper:'#f9f6ff'},
  whiteboard:{bg:'#faf8ef',ink:'#252733',accent:'#3a69d8',second:'#f2bc51',paper:'#ffffff'},
  dashboard:{bg:'#10182c',ink:'#edf5ff',accent:'#65e9ce',second:'#9f8cff',paper:'#202d48'},
  ugc:{bg:'#11212e',ink:'#ffffff',accent:'#e1ff68',second:'#63e2c0',paper:'#43355e'},
  kinetic:{bg:'#231338',ink:'#fff3dd',accent:'#ffb779',second:'#ff82b3',paper:'#3d2357'}
};

let devanagariReady;
export function prepareVideoFonts() {
  devanagariReady ??= new FontFace(
    'Noto Sans Devanagari Variable',
    'url('+JSON.stringify(devanagariUrl)+')',
    {weight:'100 900'}
  ).load().then(font=>document.fonts.add(font)).catch(()=>{});
  return devanagariReady;
}

export function dimensions(ratio) {
  return ratio === '9:16' ? [720,1280] : ratio === '1:1' ? [960,960] : [1280,720];
}

export function locate(story,time) {
  let start = 0;
  for (const [index,scene] of story.scenes.entries()) {
    if (time < start+scene.seconds || index === story.scenes.length-1) return {scene,index,elapsed:time-start,start};
    start += scene.seconds;
  }
}

const ease = gsap.parseEase('power3.out');
const bounce = gsap.parseEase('back.out(1.4)');
const clamp = gsap.utils.clamp(0,1);
const chartNumber = new Intl.NumberFormat('en',{notation:'compact',maximumFractionDigits:2});

export function render(canvas,story,time,{speechMotion,sceneAudioTime,narrationOffset=0}={}) {
  const [w,h] = dimensions(story.ratio);
  if (canvas.width !== w || canvas.height !== h) {canvas.width=w; canvas.height=h;}
  const c = canvas.getContext('2d');
  const {scene,index,elapsed} = locate(story,time);
  const intro = ease(clamp((elapsed+.13)/.48));
  const progress=clamp(elapsed/scene.seconds);
  const brand=brandPhotos(story);
  const campaignMedia=lcbMedia(story);
  const pack=index===0&&!scene.values?campaignMedia.pack:undefined;
  const product=scene.skipImage?undefined:shelfPhoto(scene)||brand?.[scene.brandImage]||(index===0?brand?.image:undefined)||pack;
  const photo=scene.skipImage?undefined:product||scenePhoto(scene);
  if(usesKineticMascot(story)){
    renderKineticReel(c,story,{scene,index,elapsed,time,w,h,photo,pack:photo===pack?pack:undefined,
      logo:campaignMedia.logo,speech:speechMotion?.[index],voiceTime:sceneAudioTime??(elapsed-narrationOffset)});
    return;
  }
  const landscape = w > h;
  const unit = Math.min(w,h);
  const theme = story.lcbPreset
    ? {bg:'#1b3323',ink:'#ffffff',accent:'#a8c246',second:'#d5e498',paper:'#2d4934'}
    : {...themes[story.style]};
  if (story.palette?.length) {
    theme.second = story.palette[0];
    if (story.style !== 'whiteboard') theme.accent = story.palette[1] || theme.accent;
    theme.bg = story.palette[2] || theme.bg;
    theme.paper = story.palette[3] || theme.paper;
    theme.ink = story.palette[4] || theme.ink;
  }
  if (/^#[0-9a-f]{6}$/i.test(story.brand?.profile?.accent||'')) theme.accent=story.brand.profile.accent;
  if (/^#[0-9a-f]{6}$/i.test(story.brand?.profile?.secondary||'')) theme.second=story.brand.profile.secondary;
  const {bg,ink,accent,second,paper} = theme;
  const typeface=story.brand?.profile?.typography;
  const brandedFont=typeof typeface==='string'&&/^[a-z\d -]{1,40}$/i.test(typeface)?'"'+typeface+'", ':'';
  const backdrop=c.createLinearGradient(0,0,w,h);
  backdrop.addColorStop(0,bg);backdrop.addColorStop(1,paper);
  c.fillStyle=backdrop;c.fillRect(0,0,w,h);
  c.save();
  c.globalAlpha=.12;
  c.fillStyle=ink;
  for(let x=23;x<w;x+=29) for(let y=23;y<h;y+=29) c.fillRect(x,y,2,2);
  c.restore();
  const round = (x,y,width,height,r,color) => {
    c.beginPath(); c.roundRect(x,y,width,height,r); c.fillStyle=color; c.fill();
  };
  const circle = (x,y,r,color) => {
    c.beginPath(); c.arc(x,y,r,0,Math.PI*2); c.fillStyle=color; c.fill();
  };
  const line = (points,color,width=3) => {
    c.beginPath(); points.forEach(([x,y],i)=>i ? c.lineTo(x,y) : c.moveTo(x,y));
    c.lineCap='round'; c.lineJoin='round'; c.lineWidth=width; c.strokeStyle=color; c.stroke();
  };
  const write = (value,x,y,max,size,color,weight=700,maxLines=3) => {
    c.font=weight+' '+size+'px '+brandedFont+'"Inter", "Noto Sans Devanagari Variable", system-ui, sans-serif';
    c.fillStyle=color;
    const words=value.split(/\s+/);
    if (!/\s/.test(value) && c.measureText(value).width > max) {
      c.fillText(value,x,y,max); return y+size*1.13;
    }
    let row='', rows=[];
    for(const word of words) {
      if(row && c.measureText(row+' '+word).width>max) {rows.push(row);row=word;}
      else row+=(row?' ':'')+word;
    }
    if(row) rows.push(row);
    for(const [i,text] of rows.slice(0,maxLines).entries()) {
      c.fillText(i===maxLines-1&&rows.length>maxLines ? text+'…' : text,x,y+i*size*1.13,max);
    }
    return y+Math.min(rows.length,maxLines)*size*1.13;
  };
  const contain=scene.fit==='contain'||Boolean(scene.image?.title?.toLowerCase().endsWith('.svg'));
  const drawPhoto = (x,y,width,height,r) => {
    if(product){
      const scale=Math.min(width/product.width,height/product.height);
      const imageW=product.width*scale,imageH=product.height*scale;
      round(x,y,width,height,r,paper);
      c.drawImage(product,x+(width-imageW)/2,y+(height-imageH)/2,imageW,imageH);
      return;
    }
    if(contain){
      const pad=28;
      const scale=Math.min((width-pad*2)/photo.width,(height-pad*2)/photo.height)*(.92+.08*intro);
      const imageW=photo.width*scale,imageH=photo.height*scale;
      const floatY=Math.sin(elapsed*2.4)*5;
      round(x,y,width,height,r,paper);
      c.save();c.beginPath();c.roundRect(x,y,width,height,r);c.clip();
      c.drawImage(photo,x+(width-imageW)/2,y+(height-imageH)/2+floatY,imageW,imageH);
      c.restore();
      return;
    }
    const zoom=Math.max(width/photo.width,height/photo.height)*(1.035+progress*.12);
    const imageW=photo.width*zoom,imageH=photo.height*zoom;
    c.save();c.beginPath();c.roundRect(x,y,width,height,r);c.clip();
    c.drawImage(photo,x-(imageW-width)*(.36+progress*.24),y-(imageH-height)*.5,imageW,imageH);
    c.restore();
  };

  const margin=unit*.095;
  const drawLogo=()=>{
    if(story.lcbPreset){
      const logo=campaignMedia.logo;
      if(logo){
        const side=unit*.123;
        round(w-margin-side,unit*.055,side,side,side*.17,'#fff');
        c.drawImage(logo,w-margin-side+side*.08,unit*.055+side*.08,side*.84,side*.84);
      }else{
        write(lcb.name,margin,unit*.107,w*.5,unit*.026,'#fff',750,1);
      }
      if(index===story.scenes.length-1){
        const baseline=h*(story.style==='ugc'?.875:.948);
        const width=unit*.49;
        round((w-width)/2,baseline-unit*.05,width,unit*.066,unit*.03,'#d5e498');
        c.save();
        c.textAlign='center';
        write(lcb.website,w/2,baseline,width*.9,unit*.035,'#203721',800,1);
        c.restore();
      }
      return;
    }
    if(!brand?.logo)return;
    const logo=brand.logo;
    const scale=Math.min(unit*.16/logo.width,unit*.059/logo.height);
    const width=logo.width*scale,height=logo.height*scale;
    round(w-margin-width-8,unit*.053-7,width+16,height+14,8,'#ffffff');
    c.drawImage(logo,w-margin-width,unit*.053,width,height);
  };
  if (story.style==='ugc') {
    c.save();
    if(photo){
      // Preserve product shots in full when a portrait crop would cut off the subject.
      const fit=contain||product;
      const scale=(fit?Math.min:Math.max)(w/photo.width,h/photo.height)*(photo===pack?.72:1);
      const zoom=scale*(fit?1:1+.075*(index%2?1-progress:progress));
      const pw=photo.width*zoom,ph=photo.height*zoom;
      c.drawImage(photo,(w-pw)/2,(h-ph)/2,pw,ph);
    }else if(!story.avatar){
      c.globalAlpha=.22;
      circle(w*(.2+.6*progress),h*.42,unit*.36,second);
      circle(w*(.8-.6*progress),h*.46,unit*.26,accent);
      c.globalAlpha=1;
    }
    const shade=c.createLinearGradient(0,0,0,h);
    shade.addColorStop(0,'#000b');shade.addColorStop(.47,'#0001');shade.addColorStop(1,'#000c');
    c.fillStyle=shade;c.fillRect(0,0,w,h);
    c.textAlign='center';
    c.shadowColor='#000b';c.shadowBlur=unit*.015;
    const headingPosition=story.avatar&&!photo ? .15 : photo ? .21 : .36;
    const y=h*headingPosition+(1-intro)*unit*.05;
    write(scene.heading,w/2,y,w*.8,unit*.067,'white',850,story.avatar?2:3);
    c.shadowBlur=0;
    if(story.avatar){
      const avatarScale=landscape ? .18 : .22;
      const audioTime=sceneAudioTime??(elapsed-narrationOffset);
      drawAvatar(c,{
        x:w*(photo ? .20 : .5),
        y:h*(photo ? .58 : .45),
        radius:unit*(photo ? .13 : avatarScale),
        time,
        mouth:mouthOpening(speechMotion?.[index],audioTime)
      });
    }
    const words=scene.narration.trim().split(/\s+/u);
    const active=Math.min(words.length-1,Math.floor(progress*words.length));
    const start=active-active%3;
    const phrase=words.slice(start,start+3).join(' ');
    const size=unit*.055;
    c.font='800 '+size+'px '+brandedFont+'"Inter", "Noto Sans Devanagari Variable", system-ui, sans-serif';
    const width=Math.min(w*.76,c.measureText(phrase).width);
    const baseline=h*.73;
    round((w-width)/2-size*.48,baseline-size*1.15,width+size*.96,size*1.65,size*.34,'#101016ed');
    c.fillStyle='#fff';c.fillText(phrase,w/2,baseline,w*.76);
    round(w*.1,h*.82,w*.8*(index+progress)/story.scenes.length,unit*.006,2,accent);
    c.restore();
    drawLogo();
    return;
  }
  if (shelfPhoto(scene)&&!scene.skipImage) {
    const left=unit*.075, top=unit*.12;
    const frameWidth=w-left*2, frameHeight=h*.62;
    const drift=(1-intro)*10;
    round(left-3,top-3,frameWidth+6,frameHeight+6,22,accent);
    drawPhoto(left,top,frameWidth,frameHeight,20);
    c.save();
    c.translate(0,drift);c.globalAlpha=intro;
    const baseline=top+frameHeight+unit*.076;
    write(scene.heading,left,baseline,frameWidth,unit*.046,ink,850,1);
    write(scene.caption,left,baseline+unit*.045,frameWidth,unit*.027,ink,550,2);
    c.restore();
    round(left,h-unit*.048,frameWidth,4,2,second);
    round(left,h-unit*.048,frameWidth*(index+progress)/story.scenes.length,4,2,accent);
    drawLogo();
    return;
  }
  if (story.style==='kinetic') {
    if (photo) {
      c.save();c.globalAlpha=.23;drawPhoto(0,0,w,h,0);c.restore();
    }
    const wide=w-margin*2;
    const headingSize=unit*(landscape?.15:.116);
    const shift=(1-intro)*42;
    c.save();
    c.translate(0,shift);
    c.globalAlpha=intro;
    round(margin,h*.16,unit*.145,8,4,accent);
    const baseline=h*.42;
    const headingEnd=write(scene.heading,margin,baseline,wide,headingSize,ink,900,3);
    const underline=Math.min(h*.80,headingEnd-headingSize*.65);
    round(margin,underline,wide*progress,unit*.017,6,second);
    write(scene.caption,margin,Math.min(h*.88,underline+unit*.081),wide,unit*.036,accent,600,2);
    c.restore();
    const step=wide/story.scenes.length;
    story.scenes.forEach((item,i)=>round(margin+i*step,h-unit*.054,step-7,4,2,i<=index?accent:paper));
    drawLogo();
    return;
  }
  c.save();
  c.globalAlpha=intro;
  c.translate(0,(1-intro)*24);
  const top = landscape ? h*.34 : h*.19;
  const end=write(scene.heading,margin,top,landscape?w*.46:w-margin*2,unit*(landscape?.107:.087),ink,850);
  write(scene.caption,margin,end+9,landscape?w*.39:w-margin*2,unit*.032,ink,500,2);
  c.restore();

  c.save();
  const size=unit*(landscape?.76:.81);
  c.translate(landscape?w*.745-size/2:w/2-size/2,landscape?h*.49-size/2:h*.65-size/2);
  c.scale(size/500,size/500);
  const appear=story.style==='whiteboard' ? 1 : bounce(clamp((elapsed+.25)/.75));
  const bob=Math.sin(elapsed*2.6)*7;
  const nodes=scene.labels?.filter(Boolean)||[];
  const graphicElapsed=Math.max(0,elapsed);
  if (photo) {
    round(13,38,474,421,30,accent);
    drawPhoto(22,47,456,403,24);
  } else {
  if(story.style === 'dashboard') {
    round(18,40,464,420,25,paper);
    line([[40,108],[460,108]],'#344363',2);
    [accent,second,'#8196b9'].forEach((color,i)=>circle(48+i*18,75,4,color));
  } else if(story.style === 'whiteboard') {
    c.setLineDash([10,8]);
    line([[54,110],[439,91],[464,410],[58,428],[54,110]],accent,2);
    c.setLineDash([]);
  }
  c.translate(250,250+(story.style==='whiteboard'?0:bob)); c.scale(appear,appear); c.translate(-250,-250);
  c.save();
  if(story.style==='whiteboard') {
    c.beginPath();c.rect(0,0,500*ease(clamp((elapsed+.18)/1.55)),430);c.clip();
  }
  if (scene.visual === 'bars' && scene.values) {
    const bars=scene.visual==='bars';
    const values=bars?scene.values:null;
    const heights=values ? values.map(value=>Math.max(2,value/Math.max(...values,1)*210)) : [100,160,230];
    const grow=ease(clamp((elapsed+.22)/1.2));
    heights.forEach((height,i)=>{
      const x=250-(heights.length-1)*56.5-43+i*113;
      const y=365-height*grow;
      round(x,y,86,height*grow,bars?12:4,[second,accent,ink][i]);
      write(nodes[i]||'',x,397,86,16,ink,700,1);
      if(values)write(chartNumber.format(values[i]),x,y-12,86,22,ink,800,1);
    });
    line([[70,365],[430,365]],ink,2);
  } else if(scene.visual==='steps' || scene.visual==='bars') {
    const count=Math.max(2,nodes.length);
    for(let i=0;i<count;i++){
      const x=35+i*(430/count),y=310-i*57;
      const show=ease(clamp((graphicElapsed-i*.33)/.55));
      c.save();c.globalAlpha=show;
      round(x,y,430/count-12,92,18,i%2?accent:second);
      write(String(i+1),x+13,y+41,62,32,i%2?paper:ink,850,1);
      write(nodes[i]||'',x+13,y+70,430/count-33,16,i%2?paper:ink,700,1);
      c.restore();
      if(i>0)line([[x-11,y+93],[x-11,y+48],[x-3,y+48]],ink,3);
    }
  } else if(scene.visual==='network') {
    const points=[[95,165],[405,150],[343,365],[130,370]];
    points.forEach(([x,y],i)=>{
      const pulse=(Math.sin(graphicElapsed*3-i)+1)/2;
      line([[245,250],[x,y]],accent,4);circle(x,y,31+7*pulse,i%2?second:paper);
      circle(245+(x-245)*pulse,250+(y-250)*pulse,5,ink);
    });
    circle(245,250,67,accent);circle(245,250,29,paper);
  } else if(scene.visual==='focus' || scene.visual==='spark') {
    const star=[];
    for(let i=0;i<17;i++){
      const angle=i*Math.PI/8-Math.PI/2;
      const radius=i%2?76:155;
      star.push([250+Math.cos(angle)*radius,244+Math.sin(angle)*radius]);
    }
    c.beginPath();star.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));c.closePath();
    c.fillStyle=second;c.fill();circle(250,244,56,accent);circle(250,244,24,paper);
    circle(405,122,15,accent);circle(103,352,13,ink);
  } else {
    c.save(); c.translate(250,245);c.rotate(-.40+graphicElapsed*.16);c.strokeStyle=accent;c.lineWidth=2.5;
    c.beginPath();c.ellipse(0,0,183,94,0,0,Math.PI*2);c.stroke();
    c.beginPath();c.ellipse(0,0,172,93,1.2,0,Math.PI*2);c.stroke();c.restore();
    circle(250,245,105,accent);
    circle(110,299,46,second);circle(405,187,33,ink);circle(296,102,26,paper);
    line([[218,245],[240,269],[286,219]],paper,11);
    circle(390,336,8,accent);circle(111,133,6,ink);
  }
  c.restore();
  if(story.style==='whiteboard') {
    const limit=clamp(elapsed/1.5);
    line([[110,454],[110+260*limit,448]],accent,4);
  }
  }
  c.restore();
  if (nodes.length && !scene.values && (photo || !['steps','bars'].includes(scene.visual))) {
    const width=Math.min(landscape?w*.42:w-margin*2,unit*.63);
    const x=landscape?w*.745-width/2:(w-width)/2;
    const y=landscape?h*.87:h*.9;
    const itemWidth=width/nodes.length;
    nodes.forEach((label,i)=>{
      const reveal=ease(clamp((elapsed-.2-i*scene.seconds/(nodes.length+1))/.36));
      if(!reveal)return;
      c.save();c.globalAlpha=reveal;
      c.translate(0,(1-reveal)*12);
      round(x+i*itemWidth,y,itemWidth-6,unit*.044,9,i%2?accent:ink);
      write(label,x+i*itemWidth+8,y+unit*.029,itemWidth-22,unit*.022,paper,700,1);
      c.restore();
    });
  }
  const step=(w-margin*2)/story.scenes.length;
  story.scenes.forEach((item,i)=>{
    const x=margin+i*step,y=h-unit*.054;
    round(x,y,step-7,4,2,i<index?accent:second);
    if(i===index)round(x,y,(step-7)*progress,4,2,accent);
  });
  if(photo && !product && scene.image){
    const label=['Ref:',scene.image.title,scene.image.credit,scene.image.license,'commons.wikimedia.org'].filter(Boolean).join(' · ');
    c.save();c.globalAlpha=.58;
    write(label,margin,h-unit*.017,w-margin*2,Math.max(9.5,unit*.0135),ink,500,1);
    c.restore();
  }
  drawLogo();
}
