import {commonsImage} from '../shared/story.js';

export const escapeHtml=value=>String(value).replace(/[&<>"']/g,char=>(
  {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]
));

const pageStyle=`
  :root{font:16px system-ui;color:#eeeaf9;background:#151220;color-scheme:dark}
  body{max-width:1000px;margin:0 auto;padding:2rem 1rem}
  h1{margin:0 0 1rem} a{color:#cbb6ff}
  video,img{display:block;width:100%;border-radius:12px;background:#090810}
  section,article{background:#211c31;border:1px solid #403650;border-radius:12px;padding:1rem;margin:1rem 0}
  pre{white-space:pre-wrap;overflow-wrap:anywhere}
  label{display:grid;gap:.3rem} input,select,button{font:inherit;padding:.5rem}
  .controls{display:flex;gap:.75rem;flex-wrap:wrap;align-items:end;margin-top:1rem}
  .project-actions{display:flex;flex-wrap:wrap;gap:.65rem;margin:1rem 0}
  .project-actions[hidden]{display:none}
  .project-actions a{display:inline-flex;align-items:center;min-height:2.5rem;box-sizing:border-box;padding:.5rem .9rem;border:1px solid #654f8b;border-radius:9px;background:#2c2140;color:#f0e9ff;font-weight:650;text-decoration:none}
  .project-actions a:hover{background:#453365;border-color:#a78bde}
  .project-actions a:focus-visible{outline:2px solid #d3b9ff;outline-offset:3px}
  #caption{min-height:2rem;text-align:center;color:#f5eeff} small{color:#c6bfd5}
  .image-credits{font-size:11px;line-height:1.45;color:#a79fbb;margin:.45rem 0 .25rem}
  .image-credits a{color:#cbb6ff}
`;

function page(title,body){
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(title)}</title><style>${pageStyle}</style></head><body>${body}</body></html>`;
}

function projectActions(primary,downloads=false){
  const files=[...primary,['Sound','sound.wav'],['Script','script.txt'],['Storyboard','storyboard.json'],['Captions','captions.srt']];
  return `<nav id="project-links" class="project-actions" aria-label="Project files">${files.map(([label,file],index)=>
    `<a href="./${escapeHtml(file)}"${downloads&&index>=primary.length?' download':''}>${label}</a>`).join('')}</nav>`;
}

export function assetsPage(story,timeline,images,videoFile){
  const assets=timeline.map(({scene,start,end},index)=>{
    const photo=scene.skipImage?undefined:commonsImage(scene.image);
    const credit=photo?`<p><a href="${escapeHtml(photo.source)}">${escapeHtml(photo.title)}</a> · ${escapeHtml(photo.license)}${photo.credit?' · '+escapeHtml(photo.credit):''} · Cropped for video</p>`:'';
    const sources=(scene.sourceIds||[]).map(id=>story.sources?.[id-1])
      .filter(source=>source&&/^https:\/\/en\.wikipedia\.org\/\?curid=\d+$/.test(source.url))
      .map(source=>`<a href="${escapeHtml(source.url)}">${escapeHtml(source.title)}</a>`).join(' · ');
    return `
    <article><h2>Scene ${index+1} · ${escapeHtml(scene.heading)}</h2><small>${start.toFixed(2)}–${end.toFixed(2)} s · ${escapeHtml(scene.visual)}</small>
    <img src="${images[index]}" alt="Scene ${index+1} preview"><p>${escapeHtml(scene.caption)}</p><p>${escapeHtml(scene.narration)}</p>${credit}${sources?'<p>'+sources+'</p>':''}</article>`;
  }).join('');
  return page(story.title+' · Assets',`<h1>${escapeHtml(story.title)} · Assets</h1>
    <p>Scene stills are embedded below. The storyboard records the editable drawing instructions, labels, and timing.</p>
    ${projectActions([['Player','video.html'],['Video file',videoFile]])}
    <section><h2>Soundtrack</h2><audio src="./sound.wav" controls preload="metadata"></audio></section>
    ${assets}<details><summary>Editable scene data</summary><pre>${escapeHtml(JSON.stringify(story,null,2))}</pre></details>`);
}

export function videoPage(story,timeline,videoFile){
  const cues=timeline.map(({scene,start,end})=>({start,end,text:scene.narration}));
  const credits=timeline.map(({scene},index)=>{
    const photo=scene.skipImage?undefined:commonsImage(scene.image);
    return photo?`Scene ${index+1}: <a href="${escapeHtml(photo.source)}">${escapeHtml(photo.title)}</a> (${escapeHtml(photo.license)}${photo.credit?', '+escapeHtml(photo.credit):''})`:'';
  }).filter(Boolean);
  const creditLine=credits.length?`<p id="image-credits" class="image-credits">Image references: ${credits.join(' · ')}</p>`:'';
  const data=JSON.stringify(cues).replace(/</g,'\\u003c');
  return page(story.title,`<h1 id="title">${escapeHtml(story.title)}</h1>
    <video id="video" src="./${escapeHtml(videoFile)}" controls playsinline preload="metadata"></video>
    ${creditLine}
    <p id="caption"></p>
    <section><h2>Customize playback</h2><div class="controls">
      <label>Title<input id="name" value="${escapeHtml(story.title)}"></label>
      <label>Speed<select id="speed"><option>0.5</option><option>0.75</option><option selected>1</option><option>1.25</option><option>1.5</option><option>2</option></select></label>
      <label>Volume<input id="volume" type="range" min="0" max="1" step=".05" value="1"></label>
      <label>Captions<input id="captions" type="checkbox"></label>
      <button id="save">Save player settings</button>
    </div></section>
    <section id="share-section"><h2>Share</h2><p>Send the project ZIP. Extract the whole folder and open <code>video.html</code> to play the video and use the project files.</p><p>For a single HTML player, select the video file to embed it with your settings.</p>
      <div class="controls"><label>Video file<input id="share-file" type="file" accept="video/mp4,video/webm"></label><button id="share" disabled>Share or download player</button></div>
      <p id="status" role="status"></p>
    </section>
    ${projectActions([['Assets','asset.html']],true)}
    <script id="cues" type="application/json">${data}</script>
    <script>
    const $=id=>document.getElementById(id);
    const video=$('video');
    const cues=JSON.parse($('cues').textContent);
    function updateSettings(){
      document.title=$('title').textContent=$('name').value;
      video.playbackRate=Number($('speed').value);
      video.volume=Number($('volume').value);
      updateCaption();
    }
    function updateCaption(){
      const cue=cues.find(cue=>video.currentTime>=cue.start&&video.currentTime<cue.end);
      $('caption').textContent=$('captions').checked&&cue?cue.text:'';
    }
    document.querySelector('.controls').addEventListener('input',updateSettings);
    video.addEventListener('timeupdate',updateCaption);
    video.addEventListener('loadedmetadata',updateSettings);
    updateSettings();
    function player(source){
      const html=document.documentElement.cloneNode(true);
      const field=id=>html.querySelector('#'+id);
      field('name').setAttribute('value',$('name').value);
      field('volume').setAttribute('value',$('volume').value);
      field('captions').toggleAttribute('checked',$('captions').checked);
      for(const option of field('speed').options)option.toggleAttribute('selected',option.value===$('speed').value);
      field('caption').textContent='';
      field('status').textContent='';
      field('share').disabled=true;
      if(source){
        field('video').setAttribute('src',source);
        field('project-links').hidden=true;
        field('share-section').hidden=true;
      }
      return new File(['<!doctype html>'+html.outerHTML],'video.html',{type:'text/html'});
    }
    function download(file){
      const a=document.createElement('a');
      a.href=URL.createObjectURL(file);a.download=file.name;a.click();
      setTimeout(()=>URL.revokeObjectURL(a.href),30000);
    }
    $('save').onclick=()=>download(player());
    $('share-file').onchange=()=>{$('share').disabled=!$('share-file').files[0];};
    $('share').onclick=async()=>{
      const file=$('share-file').files[0];
      if(!file)return;
      $('share').disabled=true;
      try{
        const source=await new Promise((resolve,reject)=>{
          const reader=new FileReader();
          reader.onload=()=>resolve(reader.result);
          reader.onerror=()=>reject(reader.error);
          reader.readAsDataURL(file);
        });
        const result=player(source);
        if(navigator.canShare?.({files:[result]})){
          try{await navigator.share({files:[result]});}
          catch(error){if(error.name!=='AbortError')download(result);}
        }else download(result);
      }catch(error){$('status').textContent=error.message;}
      finally{$('share').disabled=false;}
    };
    </script>`);
}
