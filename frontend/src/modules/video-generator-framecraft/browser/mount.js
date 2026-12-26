import css from './styles.css.txt?raw';
import {importStory,languages,providers,sample,styles} from '../shared/story.js';
import {lcb,lcbContext,usesKineticMascot} from '../shared/campaigns.js';
import {locate,prepareVideoFonts,render} from './render.js';
import {readReference,record} from './media.js';
import {createStudioClient} from './client.js';
import {narrateScript,narrateStory,narrationMotion} from './narration.js';
import {addCommonsPhotos,preparePhotos} from './commons.js';
import {mountWorkspace} from './workspace.js';
import {mountEditor} from './editor.js';
import {mountImageShelf} from './image-shelf.js';
import {mountAssetFinder} from './asset-finder.js';
import {mountReferenceLibrary} from './reference-library.js';
import {mountVideoLibrary} from './video-library.js';
import {packageProject} from './project-export.js';
import {renderInfographic} from './infographic.js';
import {mountPromptStudio} from './prompt-studio.js';
import {creationModes,icon,options,studioMarkup} from './view.js';

/** @param {HTMLElement} host @param {{endpoint?:string, fetcher?:typeof fetch, brandOnly?:boolean}} [options] */
export function mountStudio(host,{endpoint,fetcher,brandOnly=false}={}) {
  const lifetime=new AbortController();
  const client=createStudioClient({endpoint,fetcher,signal:lifetime.signal});
  const loadAsset=client.asset;
  const container=document.createElement('div');
  const shadow=container.attachShadow({mode:'open'});
  const stylesheet=document.createElement('style');
  stylesheet.textContent=css;
  const content=document.createElement('div');
  content.className='framecraft';
  content.innerHTML=studioMarkup();
  shadow.append(stylesheet,content);
  host.append(container);

  const $=id=>shadow.getElementById(id);
  const canvas=$('canvas');
  const library=mountVideoLibrary($,lifetime.signal);
  let story=structuredClone(sample), audio=[], reference=null, referenceLoad=0, readingReference=false, time=0, isSample=true;
  let playing=false, animation, player, activeScene=-1, muted=false, locked=false;

  function tab(page='studio') {
    for (const id of ['studio','prompt-studio','script','library','audio','settings','brand','research','assets','styles','internet','footage']) {
      $(id).hidden=id!==page;
      $(id+'-tab')?.classList.toggle('active',id===page);
    }
    $('breadcrumb').textContent=({'prompt-studio':'Prompt Studio',brand:'Brand Factory',styles:'Creative Styles',internet:'Internet Access',footage:'Video Editor',assets:'Asset Finder'})[page]||page[0].toUpperCase()+page.slice(1);
    if(page!=='library')library.close();
    if(page!=='brand')workspace.closeAssets();
    if(page!=='audio')$('audio-preview').pause();
    if(page!=='research')$('reference-library-preview').pause();
    if(page!=='footage') {
      $('footage-original').pause();$('footage-edited').pause();
    }
  }
  $('studio-tab').onclick=()=>tab();
  $('prompt-studio-tab').onclick=()=>{if(!locked){pause();tab('prompt-studio');}};
  $('script-tab').onclick=()=>{if(!locked){pause();tab('script');}};
  $('assets-tab').onclick=()=>{if(!locked){pause();tab('assets');assetFinder.open();}};
  $('library-tab').onclick=()=>{if(!locked){pause();tab('library');library.open();}};
  $('audio-tab').onclick=()=>{if(!locked){pause();tab('audio');}};
  $('settings-tab').onclick=()=>{if(!locked){pause();tab('settings');}};
  for(const page of ['brand','research','styles','footage']){
    $(page+'-tab').onclick=()=>{
      if(locked)return;
      pause();tab(page);workspace.open(page);
      if(page==='footage')shelf.refresh();
      if(page==='research')referenceLibrary.refresh();
    };
  }
  const voices={sarvam:['auto','shubh','ritu','priya','aditya','neha'],openai:['marin','cedar','coral','alloy','onyx'],none:[]};
  function updateVoice(provider='voice-provider',voice='voice') {
    const list=voices[$(provider).value];
    $(voice).innerHTML=options(list.map(name=>[name,name==='auto'?'Auto · match language':name[0].toUpperCase()+name.slice(1)]));
    $(voice).disabled=!list.length;
  }
  $('voice-provider').onchange=()=>updateVoice();
  updateVoice();
  $('duration').value='30';
  $('provider').value='deepseek';
  $('language').value='hi-IN';

  const defaults=['provider','language','ratio','duration'];
  const settingsFields=[
    ...defaults.map(id=>'default-'+id),'deepseek-effort','voice-provider','voice',
    ...Object.keys(providers).map(id=>'model-'+id)
  ];
  const settingsKey='framecraft:settings:'+(endpoint||'/api/studio').replace(/^https?:\/\/[^/]+/,'');
  for (const id of defaults) {
    $('default-'+id).innerHTML=$(id).innerHTML;
    $('default-'+id).value=$(id).value;
  }
  let savedSettings;
  try {
    savedSettings=JSON.parse(localStorage.getItem(settingsKey));
  } catch {
    // Browser storage can be unavailable in embedded contexts.
  }
  for (const id of settingsFields) {
    const field=$(id);
    const value=savedSettings?.[id];
    if (typeof value==='string' && (!field.options || Array.from(field.options).some(option=>option.value===value))) {
      field.value=value;
    }
    if (id==='voice-provider') updateVoice();
  }
  function applyDefaults() {
    for (const id of defaults) $(id).value=$('default-'+id).value;
  }
  applyDefaults();
  $('audio-language').value=$('default-language').value;
  $('audio-provider').value=$('voice-provider').value==='openai'?'openai':'sarvam';
  $('audio-provider').onchange=()=>updateVoice('audio-provider','audio-voice');
  $('audio-provider').onchange();
  if ($('voice-provider').value===$('audio-provider').value) $('audio-voice').value=$('voice').value;
  let audioURL;
  $('audio-form').onsubmit=async event=>{
    event.preventDefault();
    if($('audio-generate').disabled)return;
    const text=$('audio-script').value.trim();
    if(!text||text.length>6000){status('audio-status','Enter a script of up to 6,000 characters.',true);return;}
    $('audio-generate').disabled=true;
    $('audio-preview').pause();
    const provider=$('audio-provider').value;
    try {
      const wav=await narrateScript(client,text,{provider,key:$('key-'+provider).value,
        language:$('audio-language').value,voice:$('audio-voice').value},
        (current,total)=>status('audio-status','Generating audio '+current+' of '+total+'…'));
      lifetime.signal.throwIfAborted();
      if(audioURL)URL.revokeObjectURL(audioURL);
      audioURL=URL.createObjectURL(wav);
      $('audio-preview').src=audioURL;
      $('audio-download').href=audioURL;
      $('audio-result').hidden=false;
      status('audio-status','Audio ready.');
    } catch(error){status('audio-status',error.message,true);}
    finally{$('audio-generate').disabled=false;}
  };
  $('save-settings').onclick=()=>{
    applyDefaults();
    try {
      const preferences=Object.fromEntries(settingsFields.map(id=>[id,$(id).value]));
      localStorage.setItem(settingsKey,JSON.stringify(preferences));
    } catch {
      tab();
      status('status','Settings applied for this session. Browser storage is unavailable.');
      return;
    }
    tab();
  };

  function status(id,message,error=false) {
    const el=$(id);el.hidden=!message;el.textContent=message;el.classList.toggle('error',error);
  }

  const sourceDrafts = {};
  let creationMode='topic';

  function updateCreationMode(mode) {
    sourceDrafts[creationMode]=$('prompt').value;
    creationMode=mode;
    $('prompt-label').textContent=creationModes[mode].label;
    $('prompt').placeholder=creationModes[mode].placeholder;
    $('prompt').value=sourceDrafts[mode]||'';
    $('prompt').maxLength=mode==='script'?2400:2500;
    $('reference-fields').hidden=mode!=='reference';
    $('mode-hint').hidden=mode!=='script';
    $('generate').disabled=locked||(mode==='reference'&&readingReference);
    status('status','');
    if(mode==='reference')referenceLibrary.refresh();
  }

  $('source-modes').onchange=event=>updateCreationMode(event.target.value);
  updateCreationMode(creationMode);
  $('brief').addEventListener('change',event=>{
    if(event.target.name!=='style')return;
    const creator=event.target.value==='ugc';
    $('ugc-tip').hidden=!creator;
    $('avatar-option').hidden=!creator||$('lcb-preset').value==='reel';
    if(creator)$('ratio').value='9:16';
  });
  $('shelf-style').onchange=()=>{
    const creator=$('shelf-style').value==='ugc';
    $('shelf-avatar-option').hidden=!creator;
    if(creator)$('shelf-ratio').value='9:16';
  };
  $('presenter').onchange=()=>{
    if($('presenter').value==='mascot')$('ratio').value='9:16';
  };
  $('lcb-preset').onchange=()=>{
    const preset=lcb.presets[$('lcb-preset').value];
    $('lcb-pack-option').hidden=!preset;
    if(!preset){
      $('avatar-option').hidden=!$('brief').querySelector('input[value="ugc"]').checked;
      return;
    }
    $('source-modes').querySelector('[value="brief"]').checked=true;
    updateCreationMode('brief');
    const previousBrief=Object.values(lcb.presets).some(item=>item.brief===$('prompt').value);
    if(!$('prompt').value.trim()||previousBrief)$('prompt').value=preset.brief;
    const style=$('brief').querySelector('input[name="style"][value="'+preset.style+'"]');
    style.checked=true;
    style.dispatchEvent(new Event('change',{bubbles:true}));
    $('ratio').value=preset.ratio;
    $('duration').value=preset.duration;
  };
  mountPromptStudio($,{usePrompt:({prompt,style,presenter,project,ratio,duration,language})=>{
    if(locked)return;
    $('lcb-preset').value=project;
    $('lcb-preset').onchange();
    $('lcb-pack').checked=false;
    $('source-modes').querySelector('[value="brief"]').checked=true;
    updateCreationMode('brief');
    const visualStyle=$('brief').querySelector('input[name="style"][value="'+style+'"]');
    visualStyle.checked=true;
    visualStyle.dispatchEvent(new Event('change',{bubbles:true}));
    $('presenter').value=presenter;
    $('ratio').value=ratio;
    $('duration').value=duration;
    $('language').value=language;
    $('video-context').value='';
    $('prompt').value=prompt;
    tab();
    $('prompt').focus();
  }});
  const workspace=mountWorkspace($,client,{endpoint,brandOnly,signal:lifetime.signal,issue:tab,usePrompt:topic=>{
    updateCreationMode('topic');
    $('source-modes').querySelector('[value="topic"]').checked=true;
    $('prompt').value=topic;
    tab();
  }});
  const assetFinder=mountAssetFinder($,client,{endpoint,
    activeBrand:()=>{
      const {brand}=workspace.config();
      return brand.mode==='manual'?brand.id:brand.mode==='none'?'none':story.brand?.id||'auto';
    },
    modelOptions:()=>{
      const provider=$('provider').value;
      return {provider,model:$('model-'+provider).value,key:$('key-'+provider).value};
    }
  });
  $('script-assets').onclick=()=>{
    if(locked)return;
    tab('assets');assetFinder.open($('script-draft').value.trim()||$('script-topic').value.trim());
  };
  for(const field of ['provider','language','duration'])$('script-'+field).value=$('default-'+field).value;
  let scriptBusy=false,previousDraft;
  async function writeScript(regenerate=false) {
    if(scriptBusy)return;
    const draft=$('script-draft');
    const text=draft.value;
    const topic=$('script-topic').value.trim();
    const language=$('script-language').value;
    if(regenerate?!text.trim():!topic){
      status('script-status',regenerate?'Add a script draft first.':'Enter a topic or brief first.',true);return;
    }
    scriptBusy=true;
    for(const id of ['script-generate','script-regenerate','script-undo','script-video','script-audio'])$(id).disabled=true;
    draft.readOnly=true;
    status('script-status',regenerate?'Regenerating script…':'Writing script…');
    const provider=$('script-provider').value;
    try{
      const result=await client.writeScript({
        brand:workspace.config().brand,provider,topic,language,duration:Number($('script-duration').value),
        model:$('model-'+provider).value,key:$('key-'+provider).value,reasoningEffort:$('deepseek-effort').value,
        previous:regenerate?text:undefined,revision:regenerate?$('script-notes').value:undefined
      });
      previousDraft=text?{text,language}:undefined;
      draft.value=result.script;
      $('script-language').value=result.language;
      status('script-status','Draft ready to edit or use.');
    }catch(error){status('script-status',error.message,true);}
    finally{
      scriptBusy=false;draft.readOnly=false;
      for(const id of ['script-generate','script-regenerate','script-video','script-audio'])$(id).disabled=false;
      $('script-undo').disabled=!previousDraft;
    }
  }
  $('script-form').onsubmit=event=>{event.preventDefault();writeScript();};
  $('script-regenerate').onclick=()=>writeScript(true);
  $('script-undo').onclick=()=>{
    if(!previousDraft||scriptBusy)return;
    $('script-draft').value=previousDraft.text;
    $('script-language').value=previousDraft.language;
    previousDraft=undefined;
    $('script-undo').disabled=true;
    status('script-status','Previous draft restored.');
  };
  $('edit-full-script').onclick=()=>{
    if(locked||scriptBusy)return;
    pause();tab('script');
    previousDraft=$('script-draft').value?{text:$('script-draft').value,language:$('script-language').value}:undefined;
    $('script-undo').disabled=!previousDraft;
    $('script-topic').value=story.title;
    $('script-draft').value=story.scenes.map(scene=>scene.narration).join('\n\n');
    $('script-language').value=story.language||$('language').value;
    status('script-status','Storyboard narration loaded. Edit it before generating a new video or audio track.');
  };
  $('script-video').onclick=()=>{
    if(locked||scriptBusy)return;
    const text=$('script-draft').value.trim();
    if(!text||text.length>2400){status('script-status','Enter a script of up to 2,400 characters for video.',true);return;}
    updateCreationMode('script');
    $('source-modes').querySelector('[value="script"]').checked=true;
    $('prompt').value=text;
    $('video-context').value=$('script-video-context').value;
    $('language').value=$('script-language').value;
    $('duration').value=$('script-duration').value;
    tab();
    $('brief').requestSubmit();
  };
  $('script-audio').onclick=()=>{
    if(scriptBusy)return;
    const text=$('script-draft').value.trim();
    if(!text||text.length>6000){status('script-status','Enter a script of up to 6,000 characters for audio.',true);return;}
    if($('audio-generate').disabled){status('script-status','An audio generation is already in progress.',true);return;}
    $('audio-script').value=text;
    $('audio-language').value=$('script-language').value;
    tab('audio');
    $('audio-form').requestSubmit();
  };
  const editor=mountEditor($,client,{endpoint,signal:lifetime.signal,provider:()=>$('provider').value});
  for(const field of ['language','duration','ratio'])$('shelf-'+field).value=$('default-'+field).value;
  const shelf=mountImageShelf($,client,{endpoint,generate:async({speech,avatar,...input},progress)=>{
    if(locked)throw new Error('Framecraft is already generating a project.');
    busy(true);
    try{
      progress('Planning a video from your image sequence…');
      const next=await client.plan({...workspace.config(),...input,mode:'images',
        model:$('model-'+input.provider).value,key:$('key-'+input.provider).value});
      if(next.style==='ugc'&&avatar)next.avatar=true;
      next.language??=input.language;
      const voice=$('voice-provider').value===speech?$('voice').value:speech==='sarvam'?'auto':'marin';
      let narrationError;
      const clips=await narrateStory(client,next,{provider:speech,voice,language:next.language,
        key:$('key-'+speech).value,tightTiming:next.brand?.level!=='Strict'||!next.brand.profile.duration},
        (index,total)=>progress('Generating voiceover '+index+' of '+total+'…')).catch(error=>{narrationError=error;return [];});
      await preparePhotos(next,lifetime.signal,{loadAsset});
      tab();load(next,clips);
      status('export-status','');
      status('status',narrationError?'Storyboard ready. Voiceover failed. '+narrationError.message:'Narrated image video ready to preview and export.',Boolean(narrationError));
      progress('');
    }finally{busy(false);}
  }});
  let revisionUndo;

  function busy(value) {
    locked=value;
    for(const id of ['generate','export','export-infographic','lcb-preset','edit-generated-video','import','scrub','play','overlay-play','mute','narrate','reference','remove-reference','edit-scene','find-photos','studio-reference-select','studio-reference-refresh']) $(id).disabled=value;
    $('source-modes').disabled=value;
    $('generate').disabled=value||(creationMode==='reference'&&readingReference);
  }

  function duration() {return story.scenes.reduce((sum,scene)=>sum+scene.seconds,0);}
  function clock(seconds) {return Math.floor(seconds/60)+':'+String(Math.floor(seconds%60+.00001)).padStart(2,'0');}
  function draw(at) {
    time=at;
    const renderTime=at===0&&!playing ? Math.min(.56,story.scenes[0].seconds*.9) : at;
    render(canvas,story,renderTime,{
      speechMotion:story.avatar||usesKineticMascot(story)?audio.map(narrationMotion):undefined,
      sceneAudioTime:playing?player?.currentTime:undefined
    });
    $('scrub').value=at;$('scrub').style.setProperty('--progress',(at/duration()*100)+'%');
    $('time').textContent=clock(at);
    const {index}=locate(story,at);
    $('scenes').querySelectorAll('button').forEach((item,i)=>item.classList.toggle('current',i===index));
  }

  function load(next,clips=[],sampleProject=false) {
    pause();story=next;isSample=sampleProject; audio=clips;
    workspace.showBrand(next.brand);
    $('undo-scene').disabled=revisionUndo?.applied!==next;
    $('quality-result').hidden=true;
    $('project-name').textContent=story.title;
    $('export-infographic').hidden=!story.lcbPreset;
    $('preview-badge').textContent=isSample?'Sample video':audio.filter(Boolean).length===story.scenes.length?'Narrated':audio.some(Boolean)?'Partial voiceover':'Ready';
    $('scrub').max=duration();$('total').textContent=clock(duration());
    $('scene-count').textContent=story.scenes.length+' scenes · '+styles[story.style];
    const list=story.scenes.map((scene,index)=>{
      const button=document.createElement('button');button.className='scene';
      const number=document.createElement('span');number.className='scene-number';number.textContent=String(index+1).padStart(2,'0');
      const name=document.createElement('span');name.className='scene-title';name.textContent=scene.heading;
      const length=document.createElement('span');length.className='scene-length';length.textContent=scene.seconds.toFixed(1)+'s';
      button.append(number,name,length);button.title=scene.narration;
      button.onclick=()=>{if(!locked){pause();draw(story.scenes.slice(0,index).reduce((sum,item)=>sum+item.seconds,0));}};
      return button;
    });
    $('scenes').replaceChildren(...list);draw(0);
    if (next.brand||next.lcbPreset||next.scenes.some(scene=>scene.image||scene.shelfImage)) preparePhotos(next,lifetime.signal,{loadAsset}).then(()=>{
      if(story===next&&!playing&&!locked)draw(time);
    }).catch(()=>{});
  }

  function stopAudio() {
    if(player){player.pause();URL.revokeObjectURL(player.src);player=null;}
  }
  function pause() {
    playing=false;cancelAnimationFrame(animation);stopAudio();activeScene=-1;
    $('play').innerHTML=icon('play');$('play').setAttribute('aria-label','Play');
    $('overlay-play').hidden=false;
  }
  function play() {
    if(locked)return;
    if(playing)return pause();
    if(time>=duration()-.02)draw(0);
    playing=true;$('overlay-play').hidden=true;
    $('play').innerHTML=icon('pause');$('play').setAttribute('aria-label','Pause');
    const start=performance.now()-time*1000;
    const tick=now=>{
      const next=Math.min(duration(),(now-start)/1000);
      const scene=locate(story,next);
      if(scene.index!==activeScene){
        activeScene=scene.index;stopAudio();
        if(audio[scene.index]){
          player=new Audio(URL.createObjectURL(audio[scene.index]));
          player.currentTime=Math.max(0,scene.elapsed);player.muted=muted;
          player.play().catch(()=>{});
        }
      }
      draw(next);
      if(next>=duration())pause();else animation=requestAnimationFrame(tick);
    };
    tick(performance.now());
  }
  $('play').onclick=play;$('overlay-play').onclick=play;
  $('scrub').oninput=event=>{pause();draw(Number(event.target.value));};
  $('mute').onclick=()=>{
    muted=!muted;if(player)player.muted=muted;
    $('mute').innerHTML=icon(muted?'volume-x':'volume-2');$('mute').setAttribute('aria-label',muted?'Unmute':'Mute');
  };

  async function useReference(source,name) {
    if(locked)return;
    const request=++referenceLoad;readingReference=true;
    reference=null;$('reference-title').textContent='Reading reference…';$('remove-reference').hidden=false;
    if(creationMode==='reference')$('generate').disabled=true;
    try {
      const result=await readReference(source);
      if(request!==referenceLoad)return;
      reference=result;$('reference-title').textContent=name;
      if(typeof source==='string'&&$('provider').value==='deepseek'){
        $('provider').value='sarvam';
        status('status','Reference loaded. Sarvam vision selected for frame analysis.');
      }else status('status','');
    } catch(error) {
      if(request!==referenceLoad)return;
      $('reference-title').textContent='Add a reference video';$('remove-reference').hidden=true;
      $('reference').value='';$('studio-reference-select').value='';status('status',error.message,true);
    } finally {if(request===referenceLoad){readingReference=false;$('generate').disabled=locked;}}
  }
  function clearReference() {
    referenceLoad++;readingReference=false;reference=null;$('reference').value='';$('reference-title').textContent='Add a reference video';
    $('studio-reference-select').value='';
    $('remove-reference').hidden=true;$('generate').disabled=locked;
  }
  const referenceLibrary=mountReferenceLibrary($,client,{useReference,clearReference});
  $('reference').onchange=event=>{
    const file=event.target.files[0];
    if(file){$('studio-reference-select').value='';useReference(file,file.name);}
  };
  $('remove-reference').onclick=clearReference;


  $('brief').onsubmit=async event=>{
    event.preventDefault();
    const mode=creationMode;
    if(locked||(mode==='reference'&&readingReference))return;
    const prompt=$('prompt').value.trim();
    const ref=mode==='reference'?reference:null;
    if(mode==='reference'?!ref:!prompt){
      status('status',mode==='reference'?'Attach a reference video.':'Enter a '+creationModes[mode].label.toLowerCase()+'.',true);
      return;
    }
    const lcbPreset=$('lcb-preset').value;
    const preset=lcb.presets[lcbPreset];
    const style=new FormData(event.target).get('style');
    const kineticMascot=style==='ugc'&&$('presenter').value==='mascot';
    const context=$('video-context').value.trim();
    const motionDirection='Give each scene a short headline, conversational narration, and two or three labels of up to three words for staggered cards. Start with an immediate hook and give each scene a different visual beat.';
    const templateContext=preset?lcbContext(preset):kineticMascot?motionDirection:'';
    const additionalContext=[templateContext,context].filter(Boolean).join('\n\n');
    if(additionalContext.length>1500){
      status('status','Shorten Additional context to fit the template instructions.',true);
      return;
    }
    const navyakoshPack=$('lcb-pack').checked;
    const provider=$('provider').value;
    const voiceProvider=lcbPreset==='infographic'?'none':$('voice-provider').value;
    const avatar=style==='ugc'&&lcbPreset!=='reel'&&$('presenter').value==='avatar';
    const language=$('language').value, voice=$('voice').value;
    const key=$('key-'+provider).value, voiceKey=voiceProvider==='none'?'':$('key-'+voiceProvider).value;
    pause();busy(true);status('export-status','');status('status','Planning your storyboard…');
    try {
      const next=await client.plan({mode,provider,model:$('model-'+provider).value,key,prompt,language,...workspace.config(),
        ...(preset?{brand:{mode:'none'},creativeStyle:undefined}:{}),additionalContext,
        reasoningEffort:provider==='deepseek'?$('deepseek-effort').value:undefined,
        duration:Number($('duration').value),ratio:$('ratio').value,style,frames:ref?.frames,referenceInfo:ref?.info});
      if(next.style==='ugc'&&avatar)next.avatar=true;
      if(kineticMascot)next.kineticMascot=true;
      next.language??=language;
      if(preset){
        next.lcbPreset=lcbPreset;
        if(navyakoshPack)next.navyakoshPack=true;
      }else{
        next.palette=ref?.palette;
      }
      let photos;
      if (lcbPreset!=='infographic'&&$('commons-images').checked&&(preset||workspace.allowsCommons())) {
        status('status','Finding public-domain and CC0 images…');
        photos=await addCommonsPhotos(next,lifetime.signal);
      }
      const clips=await narrateStory(client,next,{provider:voiceProvider,voice,language:next.language,key:voiceKey,tightTiming:next.brand?.level!=='Strict'||!next.brand.profile.duration},(i,max)=>status('status','Generating voiceover '+i+' of '+max+'…'))
        .catch(error=>{status('status','Storyboard ready. Voiceover failed. '+error.message,true);return null;});
      if(preset)await preparePhotos(next,lifetime.signal,{loadAsset});
      lifetime.signal.throwIfAborted();
      load(next,clips||[]);
      if(clips)status('status',lcbPreset==='infographic'?'Infographic ready. Review the panels and download the PNG.':avatar&&voiceProvider==='none'
        ?'Presenter ready. Select a speech provider and generate voiceover to animate speech.'
        :photos===undefined?'Video ready to preview.':photos?'Video ready with '+photos+' Commons images.':'Video ready. No matching Commons images loaded.');
    } catch(error){status('status',error.message,true);}
    finally {busy(false);}
  };

  function download(blob,filename) {
    lifetime.signal.throwIfAborted();
    const url=URL.createObjectURL(blob), link=document.createElement('a');
    link.href=url;link.download=filename;link.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
  }
  const filename=()=>story.title.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')||'framecraft-video';
  $('story-download').onclick=()=>download(new Blob([JSON.stringify(story,null,2)],{type:'application/json'}),filename()+'.json');
  $('export-infographic').onclick=async()=>{
    if(locked||!story.lcbPreset)return;
    pause();
    busy(true);
    try{
      download(await renderInfographic(story),filename()+'-infographic.png');
      status('export-status','Infographic PNG downloaded.');
    }catch(error){
      status('export-status',error.message,true);
    }finally{
      busy(false);
    }
  };



  $('import').onchange=async event=>{
    const input=event.target;
    const file=input.files[0];if(!file)return;
    tab();
    try{
      if(file.size>200000)throw new Error('Choose a storyboard JSON file under 200 KB.');
      const next=importStory(JSON.parse(await file.text()));
      lifetime.signal.throwIfAborted();
      load(next);status('status','Storyboard imported.');status('export-status','');
    } catch(error){status('status',error.message,true);}
    finally {input.value='';}
  };
  $('find-photos').onclick=async()=>{
    if(locked||!workspace.allowsCommons())return;
    pause();busy(true);
    try {
      status('export-status','Finding public-domain and CC0 images…');
      const count=await addCommonsPhotos(story,lifetime.signal);
      status('export-status',count?'Commons images ready for '+count+' scenes.':'No matching Commons images loaded. Animated graphics are available.');
      draw(time);
    } catch(error){status('export-status',error.message,true);}
    finally{busy(false);}
  };
  function projectChecks() {
    const issues=[];
    const rules=typeof story.brand?.profile?.restricted==='string'?
      story.brand.profile.restricted.split(/[\n,]/).map(term=>term.trim().toLowerCase()).filter(term=>term.length>=4):[];
    for(const [index,scene] of story.scenes.entries()){
      const label='Scene '+(index+1);
      if(!audio[index])issues.push(label+' has no generated voiceover.');
      if(scene.seconds>10)issues.push(label+' runs longer than 10 seconds. Review its pacing.');
      if(story.sources?.length&&!scene.sourceIds?.some(id=>story.sources[id-1]))issues.push(label+' has no linked research source. Check factual claims.');
      if(rules.some(rule=>[scene.heading,scene.caption,scene.narration].join(' ').toLowerCase().includes(rule)))issues.push(label+' contains a restricted brand phrase.');
    }
    $('quality-result').hidden=false;
    $('quality-feedback').hidden=!story.brand;
    $('quality-list').replaceChildren(...(issues.length?issues:['No issues found in the automated timeline and phrase checks.']).map(issue=>{
      const item=document.createElement('li');item.textContent=issue;return item;
    }));
  }
  $('review-project').onclick=projectChecks;
  for (const [id,decision] of [['feedback-approve','approved'],['feedback-reject','rejected']]){
    $(id).onclick=async()=>{
      if(!story.brand)return;
      try {
        await workspace.saveFeedback(story,decision,$('feedback-note').value);
        $('feedback-note').value='';status('export-status','Brand feedback saved.');
      }catch(error){status('export-status',error.message,true);}
    };
  }
  $('revise-scene').onclick=async()=>{
    if(locked)return;
    const instruction=$('revision-text').value.trim();
    if(!instruction){status('export-status','Enter instructions for the selected scene.',true);return;}
    pause();busy(true);
    const {index,start,scene}=locate(story,time);
    try {
      const provider=$('provider').value;
      status('export-status','Revising scene '+(index+1)+'…');
      const updated=await client.reviseScene({provider,model:$('model-'+provider).value,key:$('key-'+provider).value,scene,
        brand:story.brand&&{id:story.brand.id,version:story.brand.version},language:story.language||$('language').value,instruction});
      const next=structuredClone(story);
      next.scenes[index]={...updated,seconds:scene.seconds,
        ...(scene.shelfImage?{shelfImage:scene.shelfImage}:{}),...(scene.skipImage?{skipImage:true}:{})};
      const clips=audio.slice();
      clips[index]=null;
      revisionUndo={story,audio,applied:next,start};
      load(next,clips);draw(start);
      status('export-status','Scene revised. Generate voiceover to update its audio.');
    }catch(error){status('export-status',error.message,true);}
    finally{busy(false);}
  };
  $('undo-scene').onclick=()=>{
    if(locked||revisionUndo?.applied!==story)return;
    const previous=revisionUndo;revisionUndo=undefined;
    load(previous.story,previous.audio);draw(previous.start);
    status('export-status','AI revision undone.');
  };
  $('export').onclick=async()=>{
    pause();busy(true);
    projectChecks();
    try {
      const result=await record(canvas,story,audio,elapsed=>status('export-status','Rendering '+Math.floor(elapsed/duration()*100)+'%. Keep this tab visible.'),{signal:lifetime.signal,loadAsset,includeSound:true});
      status('export-status','Packaging video and project files…');
      const project=await packageProject(story,{...result,hasNarration:audio.some(Boolean)},{signal:lifetime.signal,loadAsset});
      download(project.blob,project.name+'.zip');
      try {
        const saved=await library.save({...result,name:project.name});
        status('export-status',saved?'Project ZIP downloaded and video saved to Library.':'Project ZIP downloaded. Unzip it to open video.html.');
      } catch(error) {
        status('export-status','Project ZIP downloaded. Could not save to Library: '+error.message,true);
      }
    } catch(error){status('export-status',error.message,true);}
    finally{busy(false);draw(0);}
  };
  $('edit-generated-video').onclick=async()=>{
    if(locked)return;
    if(!editor.available()){status('export-status','Wait for the current editor job to finish.',true);return;}
    if(duration()>180){status('export-status','Shorten the video to three minutes or less before opening it in Video Editor.',true);return;}
    pause();busy(true);
    try{
      const {blob}=await record(canvas,story,audio,elapsed=>
        status('export-status','Preparing video for editing · '+Math.floor(elapsed/duration()*100)+'%. Keep this tab visible.'),
        {signal:lifetime.signal,videoBitsPerSecond:2_000_000});
      status('export-status','Opening rendered footage in Video Editor…');
      await editor.loadFile(blob);
      tab('footage');
      $('footage-controls').scrollIntoView({block:'start'});
      status('export-status','Video opened in Video Editor.');
    }catch(error){status('export-status',error.message,true);}
    finally{busy(false);if(!lifetime.signal.aborted)draw(0);}
  };

  let editIndex=0;
  $('edit-scene').onclick=()=>{
    pause();
    const {index,scene}=locate(story,time);
    editIndex=index;
    $('editor-title').textContent='Edit scene '+(index+1);
    $('edit-seconds').setCustomValidity('');
    $('edit-visual').value=scene.visual;$('edit-seconds').value=Number(scene.seconds.toFixed(2));
    $('edit-heading').value=scene.heading;$('edit-caption').value=scene.caption;$('edit-narration').value=scene.narration;
    $('edit-image-query').value=scene.imageQuery||'';
    $('edit-skip-image').checked=Boolean(scene.skipImage);
    $('scene-editor').showModal();
  };
  $('edit-seconds').oninput=()=>$('edit-seconds').setCustomValidity('');
  $('cancel-edit').onclick=()=>$('scene-editor').close();
  $('scene-form').onsubmit=event=>{
    event.preventDefault();
    const next=structuredClone(story);
    const scene=next.scenes[editIndex];
    const heading=$('edit-heading').value.trim(), narration=$('edit-narration').value.trim();
    if(!heading||!narration)return;
    const seconds=Number($('edit-seconds').value);
    const changed=scene.narration!==narration, shortened=seconds<scene.seconds-.005;
    scene.heading=heading;scene.caption=$('edit-caption').value.trim();scene.narration=narration;
    scene.visual=$('edit-visual').value;scene.seconds=seconds;
    const query=$('edit-image-query').value.trim();
    if($('edit-skip-image').checked)scene.skipImage=true;
    else delete scene.skipImage;
    if(query!==(scene.imageQuery||'')) {
      delete scene.image;
      delete scene.brandImage;
      if(query)scene.imageQuery=query;
      else delete scene.imageQuery;
    }
    const clips=[...audio];
    const needsVoice=(changed||shortened)&&Boolean(clips[editIndex]);
    if(needsVoice)clips[editIndex]=null;
    if(next.scenes.reduce((sum,item)=>sum+item.seconds,0)>180){
      $('edit-seconds').setCustomValidity('Keep the storyboard within 180 seconds.');
      $('edit-seconds').reportValidity();return;
    }
    $('scene-editor').close();
    load(next,clips);draw(next.scenes.slice(0,editIndex).reduce((sum,item)=>sum+item.seconds,0));
    status('export-status',needsVoice?'Scene saved. Generate voiceover to update its audio.':'Scene saved.');
  };

  $('narrate').onclick=async()=>{
    if(locked)return;
    const provider=$('voice-provider').value;
    if(provider==='none'){status('export-status','Select a speech provider in Settings.',true);return;}
    pause();busy(true);
    try{
      const next=structuredClone(story);
      const clips=await narrateStory(client,next,{provider,voice:$('voice').value,language:next.language||$('language').value,key:$('key-'+provider).value},
        (i,max)=>status('export-status','Generating voiceover '+i+' of '+max+'…'));
      lifetime.signal.throwIfAborted();
      load(next,clips);status('export-status','Voiceover ready.');
    } catch(error){status('export-status',error.message,true);}
    finally{busy(false);}
  };

  load(structuredClone(sample),[],true);
  prepareVideoFonts().then(()=>{if(!lifetime.signal.aborted&&!locked&&!playing)draw(time);});


  return {
    getStoryboard:()=>structuredClone(story),
    loadStoryboard:raw=>{
      lifetime.signal.throwIfAborted();
      if(locked) throw new Error('Framecraft is busy.');
      tab();
      load(importStory(raw));
    },
    async plan(input) {
      const next=await client.plan({...input,frames:input.frames??reference?.frames,referenceInfo:input.referenceInfo??reference?.info});
      return {...next,language:next.language??input.language,palette:reference?.palette};
    },
    async exportVideo(raw,{provider='none',voice='auto',language,key='',includeSound=false,commons=false,tightTiming=false}={}) {
      lifetime.signal.throwIfAborted();
      if(locked) throw new Error('Framecraft is busy.');
      const next=importStory(raw);
      if(language!==undefined){
        if(!Object.hasOwn(languages,language))throw new Error('Choose a supported narration language.');
        next.language=language;
      }
      pause();
      busy(true);
      try {
        if(commons)await addCommonsPhotos(next,lifetime.signal);
        const clips=await narrateStory(client,next,{provider,voice,language:next.language,key,tightTiming});
        const result=await record(canvas,next,clips,()=>{},{signal:lifetime.signal,loadAsset,includeSound});
        return {...result,story:next,hasNarration:clips.some(Boolean)};
      } finally {
        busy(false);
        if(!lifetime.signal.aborted)draw(time);
      }
    },
    destroy() {
      lifetime.abort();
      referenceLoad++;
      pause();
      $('audio-preview').pause();
      if(audioURL)URL.revokeObjectURL(audioURL);
      $('scene-editor').close();
      container.remove();
    }
  };
}
