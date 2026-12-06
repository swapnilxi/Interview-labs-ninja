export function mountReferenceLibrary($,client,{useReference,clearReference}) {
  let pending=false,refreshId=0,known=new Map();
  const research=$('reference-library-select');
  const studio=$('studio-reference-select');
  const archive=$('reference-archive-select');
  const preview=$('reference-library-preview');
  const status=message=>{$('reference-library-status').textContent=message;};
  const fill=(select,entries,label,preferred=select.value)=>{
    select.replaceChildren(new Option(label,''),...entries.map(({name})=>new Option(name,name)));
    if(entries.some(item=>item.name===preferred))select.value=preferred;
  };
  function showSelection() {
    const name=research.value;
    $('reference-library-details').hidden=!name;
    if(name){
      const url=client.referenceUrl(name);
      if(preview.getAttribute('src')!==url)preview.src=url;
      $('reference-library-name').value=name;
    }else if(preview.hasAttribute('src')){
      preview.removeAttribute('src');preview.load();
    }
    $('reference-library-restore').disabled=!archive.value;
  }
  async function refresh(preferred) {
    const request=++refreshId;
    try{
      const {videos,archived}=await client.references({operation:'list'});
      if(request!==refreshId)return;
      const current=studio.value;
      const next=new Map(videos.map(video=>[video.name,video.modified+':'+video.size]));
      fill(research,videos,videos.length?'Choose a saved video':'Folder is empty',preferred);
      fill(studio,videos,videos.length?'Choose a saved video':'Folder is empty');
      fill(archive,archived,'Choose a video to restore');
      if(current&&!studio.value)clearReference();
      else if(current&&known.get(current)!==next.get(current))useReference(client.referenceUrl(current),current);
      known=next;
      $('reference-library').hidden=false;
      $('studio-reference-library').hidden=false;
      $('reference-library-archived').hidden=!archived.length;
      showSelection();
    }catch(error){
      if(request===refreshId&&!$('reference-library').hidden)status(error.message);
    }
  }
  async function task(action) {
    if(pending)return;
    pending=true;
    const fields=['reference-library-upload','reference-library-archive','reference-library-restore',
      'reference-library-name','reference-library-select','reference-archive-select'];
    for(const id of fields)$(id).disabled=true;
    try{await action();}
    catch(error){status(error.message);}
    finally{
      pending=false;
      for(const id of fields)$(id).disabled=false;
      $('reference-library-restore').disabled=!archive.value;
    }
  }
  research.onchange=()=>{
    if(research.value)$('analysis-video').value='';
    showSelection();
  };
  $('analysis-video').addEventListener('change',()=>{
    if($('analysis-video').files.length){research.value='';showSelection();}
  });
  studio.onchange=()=>{
    if(studio.value){
      $('reference').value='';
      useReference(client.referenceUrl(studio.value),studio.value);
    }else clearReference();
  };
  archive.onchange=()=>{$('reference-library-restore').disabled=!archive.value;};
  for(const id of ['reference-library-refresh','studio-reference-refresh'])$(id).onclick=()=>refresh();
  async function upload(files) {
    if(!files.length)return;
    await task(async()=>{
      const errors=[];
      let last;
      for(const file of files){
        status('Saving '+file.name+'…');
        try{last=await client.uploadReference(file);}
        catch(error){errors.push(file.name+' — '+error.message);}
      }
      if(last)$('analysis-video').value='';
      await refresh(last?.name);
      status(errors.length?errors.join(' '):'Videos saved in reference-videos/.');
    });
  }
  $('reference-library-upload').onchange=event=>{
    const input=event.target;
    const files=Array.from(input.files);input.value='';
    upload(files);
  };
  $('reference-library-drop').ondragover=event=>event.preventDefault();
  $('reference-library-drop').ondrop=event=>{event.preventDefault();upload(Array.from(event.dataTransfer.files));};
  $('reference-library-rename').onsubmit=event=>{
    event.preventDefault();
    task(async()=>{
      const row=await client.references({operation:'rename',name:research.value,newName:$('reference-library-name').value});
      await refresh(row.name);status('Reference renamed.');
    });
  };
  $('reference-library-archive').onclick=()=>task(async()=>{
    await client.references({operation:'archive',name:research.value});
    await refresh();status('Moved to reference-videos/_archive/.');
  });
  $('reference-library-restore').onclick=()=>task(async()=>{
    const row=await client.references({operation:'restore',name:archive.value});
    await refresh(row.name);status('Reference restored.');
  });
  return {refresh};
}
