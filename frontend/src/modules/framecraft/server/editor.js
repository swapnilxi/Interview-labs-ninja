import {execFile} from 'node:child_process';
import {createHash,randomUUID} from 'node:crypto';
import {createWriteStream,mkdirSync} from 'node:fs';
import {open,readFile,readdir,rename,rm,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {Transform} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {promisify} from 'node:util';
import {serveVideo} from './video-stream.js';

const run=promisify(execFile);
const idPattern=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const maxBytes=60*1024*1024;
const formats={'16:9':[1280,720],'9:16':[720,1280],'1:1':[960,960]};
const imageBytes=8*1024*1024;

function imageType(data) {
  if(data.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))return 'image/png';
  if(data.subarray(0,3).equals(Buffer.from([255,216,255])))return 'image/jpeg';
  if(data.toString('ascii',0,4)==='RIFF'&&data.toString('ascii',8,12)==='WEBP')return 'image/webp';
}

function bounded(value,min,max) {
  return typeof value==='number'&&Number.isFinite(value)&&value>=min&&value<=max;
}

export function applyChunkEdit(edit,chunk,segments,duration) {
  if(!Array.isArray(segments)||segments.length>8)throw new Error('Return up to eight cuts for this chunk.');
  const length=chunk.end-chunk.start;
  const middle=segments.map(segment=>{
    if(!bounded(segment?.start,0,length)||!bounded(segment.end,segment.start+.25,length)){
      throw new Error('A suggested cut falls outside the selected chunk.');
    }
    return {start:chunk.start+segment.start,end:segment.end===length?chunk.end:chunk.start+segment.end};
  });
  const cut=edit.segments[chunk.cutIndex];
  const replacement=[
    ...(cut.start<chunk.start?[{start:cut.start,end:chunk.start}]:[]),
    ...middle,
    ...(chunk.end<cut.end?[{start:chunk.end,end:cut.end}]:[])
  ];
  const combined=[...edit.segments.slice(0,chunk.cutIndex),...replacement,...edit.segments.slice(chunk.cutIndex+1)];
  // Only coalesce boundaries introduced by splitting the selected cut.
  const merged=[];
  for(const segment of replacement){
    const last=merged.at(-1);
    if(last?.end===segment.start)last.end=segment.end;
    else merged.push({...segment});
  }
  combined.splice(chunk.cutIndex,replacement.length,...merged);
  return normalizeEdit({...edit,segments:combined},duration);
}

export function normalizeEdit(input,duration) {
  if(!Array.isArray(input?.segments)||!input.segments.length||input.segments.length>8)throw new Error('Choose one to eight cuts.');
  const segments=input.segments.map(({start,end})=>{
    if(!bounded(start,0,duration)||!bounded(end,start+.25,duration))throw new Error('Each cut must be at least 0.25 seconds and within the source.');
    return {start,end};
  });
  const ratio=input.ratio;
  const speed=input.speed,volume=input.volume;
  if((ratio!=='source'&&!Object.hasOwn(formats,ratio))||!bounded(speed,.5,2)||!bounded(volume,0,2))throw new Error('Choose a valid format, speed and volume.');
  if(segments.reduce((total,segment)=>total+segment.end-segment.start,0)/speed>180)throw new Error('Keep the edited video within three minutes.');
  return {segments,ratio,speed,volume};
}

function filterGraph(edit,audio) {
  const {ratio,speed,volume,segments}=edit;
  const format=formats[ratio];
  const crop=format?',scale='+format.join(':')+':force_original_aspect_ratio=increase,crop='+format.join(':'):',scale=trunc(iw/2)*2:trunc(ih/2)*2';
  const graph=[];
  segments.forEach(({start,end},index)=>{
    graph.push(`[0:v:0]trim=start=${start}:end=${end},setpts=(PTS-STARTPTS)/${speed}${crop},setsar=1,fps=30[v${index}]`);
    if(audio)graph.push(`[0:a:0]atrim=start=${start}:end=${end},asetpts=PTS-STARTPTS,atempo=${speed},volume=${volume}[a${index}]`);
  });
  const inputs=segments.map((_,index)=>`[v${index}]`+(audio?`[a${index}]`:'')).join('');
  graph.push(inputs+`concat=n=${segments.length}:v=1:a=${audio?1:0}[video]`+(audio?'[audio]':''));
  return graph.join(';');
}

export function createEditor(workspaceDir) {
  const directory=join(workspaceDir,'footage');
  mkdirSync(directory,{recursive:true,mode:0o700});
  const filename=(id,extension)=>{
    if(!idPattern.test(id||''))throw new Error('Media item was not found.');
    return join(directory,id+'.'+extension);
  };
  const read=async(id,kind)=>JSON.parse(await readFile(filename(id,kind+'.json'),'utf8'));
  async function write(id,kind,value) {
    const destination=filename(id,kind+'.json');
    await writeFile(destination+'.tmp',JSON.stringify(value),{mode:0o600});
    await rename(destination+'.tmp',destination);
  }
  const jobs=new Set();
  let imageWrites=Promise.resolve();
  let queue=Promise.resolve();
  const tools={cwd:directory,timeout:90000,maxBuffer:500000,windowsHide:true};
  const demuxer=type=>type==='mp4'?['-f','mov','-enable_drefs','0']:['-f','matroska'];
  async function render(job,input) {
    const file=filename(job.id,'mp4');
    try {
      job.status='rendering';
      await write(job.id,'job',job);
      await run('ffmpeg',['-hide_banner','-loglevel','error','-nostdin','-y','-filter_complex_threads','2',
        '-protocol_whitelist','file,pipe',...demuxer(input.type),'-threads','2',
        '-i',filename(input.id,'source'),'-filter_complex',filterGraph(job.edit,input.audio),
        '-map','[video]',...(input.audio?['-map','[audio]','-c:a','aac','-b:a','128k']:[]),
        '-c:v','libx264','-threads','2','-preset','veryfast','-crf','21','-pix_fmt','yuv420p',
        '-map_metadata','-1','-movflags','+faststart',file],tools);
      job.status='ready';
    }catch{
      await rm(file,{force:true});
      job.status='failed';
      job.message='FFmpeg could not export these cuts. Check that FFmpeg is installed and try shorter cuts.';
    }finally{
      try {await write(job.id,'job',job);} finally {jobs.delete(job.id);}
    }
  }
  return {
    async images() {
      const files=(await readdir(directory)).filter(name=>name.endsWith('.image.json')&&idPattern.test(name.split('.')[0]));
      return (await Promise.all(files.map(name=>read(name.split('.')[0],'image'))))
        .sort((a,b)=>a.created.localeCompare(b.created));
    },
    async uploadImage(req,name) {
      if(Number(req.headers['content-length'])>imageBytes)throw new Error('Choose an image under 8 MiB.');
      const chunks=[];
      let size=0;
      for await(const chunk of req){
        size+=chunk.length;
        if(size>imageBytes)throw new Error('Choose an image under 8 MiB.');
        chunks.push(chunk);
      }
      const data=Buffer.concat(chunks);
      const type=imageType(data);
      if(!type)throw new Error('Choose a PNG, JPG or WebP image.');
      const hash=createHash('sha256').update(data).digest('hex');
      const result=imageWrites.then(async()=>{
        const images=await this.images();
        const duplicate=images.find(item=>item.hash===hash);
        if(duplicate)return duplicate;
        if(images.length>=80)throw new Error('The image shelf holds up to 80 images.');
        const image={id:randomUUID(),name:String(name||'Untitled image').trim().slice(0,150),type,created:new Date().toISOString(),hash};
        await writeFile(filename(image.id,'image'),data,{mode:0o600,flag:'wx'});
        try {await write(image.id,'image',image);}catch(error){await rm(filename(image.id,'image'),{force:true});throw error;}
        return image;
      });
      imageWrites=result.catch(()=>{});
      return result;
    },
    image(id){return read(id,'image');},
    async serveImage(res,id) {
      try{
        const image=await read(id,'image');
        const data=await readFile(filename(id,'image'));
        res.writeHead(200,{'Content-Type':image.type,'Content-Length':data.length,'X-Content-Type-Options':'nosniff','Cache-Control':'private, no-store'}).end(data);
      }catch{res.writeHead(404).end();}
    },
    async upload(req) {
      if(Number(req.headers['content-length'])>maxBytes)throw new Error('Choose a video under 60 MiB.');
      const id=randomUUID(),file=filename(id,'source');
      let size=0;
      try{
        const limiter=new Transform({transform(chunk,_,callback){
          size+=chunk.length;
          callback(size>maxBytes?new Error('Choose a video under 60 MiB.'):null,chunk);
        }});
        await pipeline(req,limiter,createWriteStream(file,{flags:'wx',mode:0o600}));
        const handle=await open(file,'r');
        const head=Buffer.alloc(12);
        try{await handle.read(head,0,head.length,0);}finally{await handle.close();}
        const type=head.toString('ascii',4,8)==='ftyp'?'mp4':
          head.subarray(0,4).equals(Buffer.from([26,69,223,163]))?'webm':undefined;
        if(!type)throw new Error('Upload an MP4 or WebM video.');
        let probe,duration;
        try{
          const result=await run('ffprobe',['-v','error','-protocol_whitelist','file,pipe',...demuxer(type),
            '-show_entries','format=duration:stream=codec_type,width,height','-of','json',file],{...tools,timeout:12000});
          probe=JSON.parse(result.stdout);
          duration=Number(probe.format?.duration);
          // Some browser-recorded WebM files omit the container duration.
          if(type==='webm'&&!Number.isFinite(duration)&&probe.streams?.some(stream=>stream.codec_type==='video')){
            const packets=await run('ffprobe',['-v','error','-protocol_whitelist','file,pipe',...demuxer(type),
              '-select_streams','v:0','-show_entries','packet=pts_time,duration_time','-of','csv=p=0',file],{...tools,timeout:12000});
            duration=packets.stdout.split('\n').reduce((end,row)=>{
              const [start,length]=row.split(',').map(Number);
              return Number.isFinite(start)?Math.max(end,start+(Number.isFinite(length)?length:1/30)):end;
            },0);
          }
        }catch(error){
          throw new Error(error.code==='ENOENT'?'Install FFprobe alongside FFmpeg to edit videos.':'FFprobe could not read this video.');
        }
        const video=probe.streams?.find(stream=>stream.codec_type==='video');
        if(!video||!bounded(duration,.25,180)||!bounded(video.width,16,3840)||!bounded(video.height,16,3840)||
          video.width*video.height>3840*2160)throw new Error('Use a video up to three minutes long and no larger than 4K.');
        const input={id,type,duration,width:video.width,height:video.height,audio:probe.streams.some(stream=>stream.codec_type==='audio')};
        await write(id,'source',input);
        return input;
      }catch(error){await rm(file,{force:true});throw error;}
    },
    source(id){return read(id,'source');},
    async start(id,input) {
      const source=await read(id,'source');
      if(jobs.size>=3)throw new Error('The local render queue is full. Try again after a render finishes.');
      const job={id:randomUUID(),source:id,edit:normalizeEdit(input,source.duration),status:'queued',created:new Date().toISOString()};
      jobs.add(job.id);
      try{await write(job.id,'job',job);}catch(error){jobs.delete(job.id);throw error;}
      queue=queue.then(()=>render(job,source)).catch(()=>{});
      return job;
    },
    async status(id) {
      const job=await read(id,'job');
      if(['queued','rendering'].includes(job.status)&&!jobs.has(id)){
        job.status='interrupted';job.message='Framecraft restarted. Submit the edit again to retry.';
      }
      return job;
    },
    async media(req,res,id,output,download) {
      let record;
      try {
        record=await read(id,output?'job':'source');
        if(output&&record.status!=='ready')throw new Error();
      }catch{res.writeHead(404).end();return;}
      const type=output||record.type==='mp4'?'video/mp4':'video/webm';
      const headers=output&&download?{'Content-Disposition':'attachment; filename="framecraft-edit.mp4"'}:{};
      return serveVideo(req,res,filename(id,output?'mp4':'source'),type,headers);
    }
  };
}
