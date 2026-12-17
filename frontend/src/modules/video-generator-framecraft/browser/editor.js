import {editChunks} from '../shared/edit-chunks.js';

export function mountEditor($,client,{endpoint='/api/studio',signal,provider}) {
  const key='framecraft:footage:'+endpoint;
  let source,edit,job,undo,rendering=false,uploading=false,revision=0;
  const scope=$('footage-scope');
  const status=message=>{$('footage-status').textContent=message;};
  function save() {
    try {localStorage.setItem(key,JSON.stringify({source,edit,job}));}catch{}
  }
  function showSource() {
    $('footage-controls').hidden=!source;
    $('footage-preview').hidden=!source;
    if(!source)return;
    $('footage-original').src=endpoint+'?footage='+encodeURIComponent(source.id);
    $('footage-details').textContent=source.width+' × '+source.height+' · '+source.duration.toFixed(2)+' seconds';
    showEdit();
  }
  function showEdit() {
    $('footage-format').value=edit.ratio;
    $('footage-speed').value=edit.speed;
    $('footage-volume').value=edit.volume;
    $('footage-add-cut').disabled=edit.segments.length>=8;
    $('footage-undo').disabled=!undo;
    $('footage-cuts').replaceChildren(...edit.segments.map((cut,index)=>{
      const row=document.createElement('div');
      row.className='fields cut-row';
      for(const side of ['start','end']){
        const label=document.createElement('label');
        label.textContent=(side==='start'?'Start':'End')+' (seconds)';
        const input=document.createElement('input');
        input.type='number';input.step='any';input.min='0';input.max=source.duration;input.value=cut[side];
        input.required=true;input.dataset.edge=side;
        input.setAttribute('aria-label','Cut '+(index+1)+' '+side);
        label.append(input);row.append(label);
      }
      const remove=document.createElement('button');
      remove.type='button';remove.className='button secondary';remove.textContent='Remove';
      remove.setAttribute('aria-label','Remove cut '+(index+1));
      remove.disabled=edit.segments.length===1;
      remove.onclick=()=>{
        const next=readEdit();
        next.segments.splice(index,1);apply(next);
      };
      row.append(remove);return row;
    }));
    showChunks();
  }
  function scopeHint() {
    const chunk=scope.selectedOptions[0];
    $('footage-scope-hint').textContent=scope.value
      ?'Use seconds from the start of this chunk (0 to '+chunk.dataset.duration+' seconds). Other cuts and global settings stay as they are.'
      :'Choose a chunk to trim one section. Use the whole video for changes to format, speed or volume.';
  }
  function showChunks() {
    const selected=scope.selectedOptions[0];
    const chunks=editChunks(edit.segments);
    const options=chunks.map(({id,cutIndex,start,end})=>{
      const option=new Option('Cut '+(cutIndex+1)+' · '+start.toFixed(2)+'–'+end.toFixed(2)+' s',id);
      option.dataset.range=start+':'+end;
      option.dataset.duration=Number((end-start).toFixed(3));
      if(selected?.value===id&&selected.dataset.range===option.dataset.range)option.selected=true;
      return option;
    });
    scope.replaceChildren(new Option('Whole video',''),...options);
    scopeHint();
  }
  scope.onchange=scopeHint;
  function readEdit() {
    return {
      segments:Array.from($('footage-cuts').children,row=>({
        start:row.querySelector('[data-edge="start"]').valueAsNumber,end:row.querySelector('[data-edge="end"]').valueAsNumber
      })),
      ratio:$('footage-format').value,speed:$('footage-speed').valueAsNumber,volume:$('footage-volume').valueAsNumber
    };
  }
  function apply(next) {
    undo=edit;edit=next;revision++;showEdit();save();
  }
  async function loadFile(file) {
    if(rendering||uploading)throw new Error('Wait for the current editor job to finish.');
    if(file.size>60*1024*1024)throw new Error('Choose an MP4 or WebM under 60 MiB.');
    uploading=true;
    $('footage-file').disabled=true;status('Uploading and inspecting footage…');
    try {
      source=await client.uploadFootage(file);
      edit={ratio:'source',speed:1,volume:1,segments:[{start:0,end:source.duration}]};
      scope.value='';revision++;
      undo=undefined;job=undefined;
      $('footage-output').hidden=true;
      $('footage-edited').removeAttribute('src');$('footage-edited').load();
      showSource();save();status('Footage ready.');
    }catch(error){status(error.message);throw error;}
    finally{uploading=false;$('footage-file').disabled=false;}
  }
  $('footage-file').onchange=event=>{
    const input=event.target;
    const file=input.files[0];input.value='';
    if(file)loadFile(file).catch(error=>status(error.message));
  };
  $('footage-add-cut').onclick=()=>{
    const next=readEdit();
    if(next.segments.length>=8)return;
    next.segments.push({start:0,end:source.duration});apply(next);
  };
  $('footage-controls').onchange=event=>{
    if(event.target===scope||!event.target.matches('input[type=number],select'))return;
    undo=edit;edit=readEdit();revision++;showChunks();$('footage-undo').disabled=false;save();
  };
  $('footage-undo').onclick=()=>{
    if(!undo)return;
    edit=undo;undo=undefined;revision++;showEdit();save();
  };
  $('footage-suggest').onclick=async()=>{
    const button=$('footage-suggest');
    if(button.disabled||!source||rendering||uploading)return;
    const instruction=$('footage-instruction').value.trim();
    if(!instruction){status('Describe the cuts or format you want.');return;}
    const id=source.id,requestedRevision=revision,chunk=scope.value;
    button.disabled=true;status(chunk?'Planning an edit for the selected chunk…':'Planning an edit from your instructions…');
    try {
      const next=await client.suggestEdit({id,instruction,provider:provider(),...(chunk?{chunk,edit:readEdit()}:{})});
      if(source.id!==id)return;
      if(revision!==requestedRevision||rendering){status('The edit changed while the suggestion was running. Request a new suggestion.');return;}
      apply(next);status('Edit draft ready. Review the cuts before exporting.');
    }catch(error){status(error.message);}
    finally{button.disabled=false;}
  };
  async function monitor(id) {
    rendering=true;$('footage-export').disabled=true;$('footage-file').disabled=true;
    try {
      while(!signal.aborted) {
        job=await client.editStatus(id);save();
        if(job.status==='ready'){
          const url=endpoint+'?edit='+encodeURIComponent(id);
          $('footage-edited').src=url;
          $('footage-download').href=url+'&download=1';
          $('footage-output').hidden=false;
          status('Edited MP4 ready.');return;
        }
        if(!['queued','rendering'].includes(job.status)){status(job.message||'This edit did not finish.');return;}
        status(job.status==='queued'?'Edit queued…':'Rendering the edit…');
        await new Promise(resolve=>setTimeout(resolve,900));
      }
    }catch(error){if(!signal.aborted)status(error.message);}
    finally{rendering=false;$('footage-export').disabled=false;$('footage-file').disabled=false;}
  }
  $('footage-controls').onsubmit=async event=>{
    event.preventDefault();
    if(rendering||uploading||!source)return;
    rendering=true;$('footage-file').disabled=true;$('footage-export').disabled=true;
    try {
      edit=readEdit();
      job=await client.renderEdit(source.id,edit);
      save();
      await monitor(job.id);
    }catch(error){status(error.message);}
    finally{rendering=false;$('footage-file').disabled=false;$('footage-export').disabled=false;}
  };
  try {
    const saved=JSON.parse(localStorage.getItem(key));
    if(saved?.source?.id&&Array.isArray(saved.edit?.segments)){
      ({source,edit,job}=saved);showSource();
      if(job?.id)monitor(job.id);
    }
  }catch{}
  return {loadFile,available:()=>!rendering&&!uploading};
}
