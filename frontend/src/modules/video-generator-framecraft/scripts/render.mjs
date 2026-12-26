import {access,mkdir,readFile,writeFile} from 'node:fs/promises';
import {basename,dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';
import {chromium} from 'playwright';
import {unzipSync} from 'fflate';
import {createServer} from 'vite';
import {sample} from '../shared/story.js';

const usage = `Usage
  npm run render -- --story video.json [--out output/video]
  npm run render -- --prompt "Explain rainbows" [--reference clip.mp4]
  npm run render -- --reference clip.mp4 [--provider sarvam]
  npm run render -- --sample

Options
  --provider sarvam|gemini|openai|deepseek   --model MODEL_ID
  --style flat|whiteboard|dashboard|kinetic|ugc --ratio 16:9|9:16|1:1
  --duration 15|30|60                      --language en-IN|hi-IN|hinglish|...
  --speech none|sarvam|openai              --voice VOICE_ID
  --avatar                                Add an animated presenter to a UGC storyboard
  --commons                               Fetch public-domain and CC0 images
  --browser chrome|chromium                --out PROJECT_FOLDER
`;

async function main() {
  const {values:args}=parseArgs({options:{
    help:{type:'boolean'},sample:{type:'boolean'},story:{type:'string'},prompt:{type:'string'},reference:{type:'string'},
    provider:{type:'string',default:'sarvam'},model:{type:'string'},style:{type:'string',default:'flat'},
    ratio:{type:'string'},duration:{type:'string',default:'30'},language:{type:'string'},
    speech:{type:'string',default:'none'},voice:{type:'string'},browser:{type:'string'},out:{type:'string'},commons:{type:'boolean'},
    avatar:{type:'boolean'}
  }});
  if (args.help) {console.log(usage);return;}
  if ([Boolean(args.story),Boolean(args.sample),Boolean(args.prompt || args.reference)].filter(Boolean).length !== 1) {
    throw new Error(usage);
  }
  if (!['none','sarvam','openai'].includes(args.speech)) throw new Error('Choose a supported speech provider.');
  if (args.browser && !['chrome','chromium'].includes(args.browser)) throw new Error('Choose Chrome or Chromium.');
  let story=args.story?JSON.parse(await readFile(args.story,'utf8')):args.sample?structuredClone(sample):null;
  if(args.avatar&&(story?.style??args.style)!=='ugc')throw new Error('The animated presenter requires the UGC style.');
  const root=fileURLToPath(new URL('../',import.meta.url));
  const server=await createServer({root,mode:'development',server:{host:'127.0.0.1',port:0,hmr:false,watch:null}});
  let browser;
  try {
    await server.listen();
    let channel=args.browser==='chrome'?'chrome':undefined;
    if (!args.browser) {
      try {await access(chromium.executablePath());}
      catch {channel='chrome';}
    }
    browser=await chromium.launch({channel,args:['--autoplay-policy=no-user-gesture-required','--disable-background-timer-throttling','--disable-renderer-backgrounding']});
    const page=await browser.newPage({acceptDownloads:true});
    await page.goto('http://127.0.0.1:'+server.httpServer.address().port+'/?render');
    await page.waitForFunction(()=>typeof window.renderFramecraft==='function');
    if(!story){
      if(args.reference){
        await page.locator('#reference').setInputFiles(args.reference);
        await page.waitForFunction(()=>window.framecraftReferenceReady());
        const status=await page.locator('#status.error').textContent({timeout:250}).catch(()=>null);
        if(status)throw new Error(status);
      }
      console.log('Planning storyboard…');
      story=await page.evaluate(input=>window.planFramecraft(input),{
        provider:args.provider,model:args.model,prompt:args.prompt,style:args.style,
        ratio:args.ratio??(args.style==='ugc'?'9:16':'16:9'),duration:Number(args.duration),language:args.language||'en-IN'
      });
    }
    if(args.avatar)story.avatar=true;
    console.log('Rendering video'+(args.speech==='none'?'':' with '+args.speech+' narration')+'…');
    const [download]=await Promise.all([
      page.waitForEvent('download',{timeout:650000}),
      page.evaluate(({story,options})=>window.renderFramecraft(story,options),{
        story,options:{provider:args.speech,voice:args.voice||(args.speech==='openai'?'marin':'auto'),
          language:args.language,commons:args.commons,tightTiming:Boolean(args.prompt||args.reference) && !args.story}
      })
    ]);
    const name=basename(download.suggestedFilename(),'.zip');
    const files=unzipSync(new Uint8Array(await readFile(await download.path())));
    const prefix=name+'/';
    const entries=Object.entries(files);
    const allowed=/^(?:video\.(?:mp4|webm|html)|asset\.html|sound\.wav|script\.txt|storyboard\.json|captions\.srt|manifest\.json)$/;
    if(!entries.length||entries.some(([path])=>!path.startsWith(prefix)||!allowed.test(path.slice(prefix.length)))) {
      throw new Error('The exported project contains an unexpected path.');
    }
    const requested=resolve(args.out||join('output',name));
    await mkdir(dirname(requested),{recursive:true});
    let output=requested;
    for(let suffix=2;;suffix++){
      try {await mkdir(output);break;}
      catch(error){if(error.code!=='EEXIST')throw error;output=requested+'-'+suffix;}
    }
    await Promise.all(entries.map(([path,bytes])=>writeFile(join(output,path.slice(prefix.length)),bytes)));
    console.log(output);
    console.log(join(output,'video.html'));
  } finally {
    try {await browser?.close();} finally {await server.close();}
  }
}

main().catch(error=>{console.error(error.message);process.exitCode=1;});
