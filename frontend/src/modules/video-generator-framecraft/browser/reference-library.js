// Reference video folders (<root>/<folder>/<video>) in Studio and Research.
// Studio: pick one or more folders, then a video from them. Research: manage one folder at a time.
const storageKey='framecraft.referenceFolders';

function savedFolders() {
  try{
    const value=JSON.parse(localStorage.getItem(storageKey)||'null');
    return Array.isArray(value)?value.filter(name=>typeof name==='string'):null;
  }catch{return null;}
}

export function mountReferenceLibrary($,client,{useReference,clearReference}) {
  let pending=false,refreshId=0,known=new Map(),folders=[],writable=false,chosen=savedFolders();
  const research=$('reference-library-select');
  const researchFolder=$('reference-library-folder');
  const studio=$('studio-reference-select');
  const studioFolders=$('studio-reference-folders');
  const uploadFolder=$('studio-reference-upload-folder');
  const archive=$('reference-archive-select');
  const preview=$('reference-library-preview');
  const status=message=>{$('reference-library-status').textContent=message;$('studio-reference-status').textContent=message;};
  const videos=()=>folders.flatMap(folder=>folder.videos);
  const find=path=>videos().find(video=>video.path===path);
  const option=(video,label)=>new Option(label,video.path);
  function fill(select,entries,emptyLabel,label=video=>video.name,preferred=select.value) {
    select.replaceChildren(new Option(entries.length?'Choose a saved video':emptyLabel,''),...entries.map(video=>option(video,label(video))));
    if(entries.some(item=>item.path===preferred))select.value=preferred;
  }
  function folderOptions(select,preferred=select.value) {
    select.replaceChildren(...(folders.length?folders.map(({name})=>new Option(name,name)):[new Option('No folders yet','')]));
    if(folders.some(item=>item.name===preferred))select.value=preferred;
  }
  function selectedFolders() {
    const names=folders.map(folder=>folder.name);
    return chosen?names.filter(name=>chosen.includes(name)):names;
  }
  function renderFolderChoices() {
    const active=new Set(selectedFolders());
    studioFolders.replaceChildren(...folders.map(({name,videos:items})=>{
      const label=document.createElement('label');
      label.className='reference-folder';
      const box=document.createElement('input');
      box.type='checkbox';box.value=name;box.checked=active.has(name);
      box.onchange=()=>{
        chosen=[...studioFolders.querySelectorAll('input:checked')].map(input=>input.value);
        try{localStorage.setItem(storageKey,JSON.stringify(chosen));}catch{}
        fillStudio();
      };
      const text=document.createElement('span');
      text.textContent=name+' ('+items.length+')';
      label.append(box,text);
      return label;
    }));
    $('studio-reference-empty').hidden=folders.length>0;
  }
  function fillStudio() {
    const active=selectedFolders();
    const entries=folders.filter(folder=>active.includes(folder.name)).flatMap(folder=>folder.videos);
    const current=studio.value;
    fill(studio,entries,active.length?'These folders are empty':'Choose a folder first',
      video=>active.length>1?video.path.replace('/',' / '):video.name);
    if(current&&!studio.value)clearReference();
  }
  function fillResearch(preferred) {
    const folder=folders.find(item=>item.name===researchFolder.value);
    fill(research,folder?.videos||[],folder?'Folder is empty':'Create a folder first',undefined,preferred);
    fill(archive,folder?.archived||[],'Choose a video to restore');
    archive.options[0].textContent='Choose a video to restore';
    $('reference-library-archived').hidden=!folder?.archived.length;
    showSelection();
  }
  function showSelection() {
    const video=find(research.value);
    $('reference-library-details').hidden=!video;
    if(video){
      const url=client.referenceUrl(video);
      if(preview.getAttribute('src')!==url)preview.src=url;
      $('reference-library-name').value=video.name;
    }else if(preview.hasAttribute('src')){
      preview.removeAttribute('src');preview.load();
    }
    $('reference-library-restore').disabled=pending||!writable||!archive.value;
  }
  async function refresh(preferred) {
    const request=++refreshId;
    try{
      const result=await client.references({operation:'list'});
      if(request!==refreshId)return;
      folders=result.folders;writable=result.writable!==false;
      const current=studio.value;
      const next=new Map(videos().map(video=>[video.path,video.modified+':'+video.size]));
      const preferredFolder=preferred?.split('/')[0];
      folderOptions(researchFolder,preferredFolder||researchFolder.value);
      folderOptions(uploadFolder,preferredFolder||uploadFolder.value);
      if(preferredFolder&&chosen&&!chosen.includes(preferredFolder))chosen=[...chosen,preferredFolder];
      renderFolderChoices();
      fillStudio();
      fillResearch(preferred);
      if(current&&studio.value&&known.get(current)!==next.get(current))useReference(client.referenceUrl(find(current)),find(current).name);
      known=next;
      for(const id of ['reference-library-manage','studio-reference-manage'])$(id).hidden=!writable;
      $('reference-library').hidden=false;
      $('studio-reference-library').hidden=false;
    }catch(error){
      if(request===refreshId&&!$('reference-library').hidden)status(error.message);
    }
  }
  const fields=['reference-library-upload','reference-library-archive','reference-library-restore','reference-library-name',
    'reference-library-select','reference-archive-select','reference-library-folder','studio-reference-upload',
    'studio-reference-upload-folder','reference-library-new-folder-name','studio-reference-new-folder-name'];
  async function task(action) {
    if(pending)return;
    pending=true;
    for(const id of fields)$(id).disabled=true;
    try{await action();}
    catch(error){status(error.message);}
    finally{
      pending=false;
      for(const id of fields)$(id).disabled=false;
      showSelection();
    }
  }
  researchFolder.onchange=()=>fillResearch();
  research.onchange=()=>{
    if(research.value)$('analysis-video').value='';
    showSelection();
  };
  $('analysis-video').addEventListener('change',()=>{
    if($('analysis-video').files.length){research.value='';showSelection();}
  });
  studio.onchange=()=>{
    const video=find(studio.value);
    if(video){
      $('reference').value='';
      useReference(client.referenceUrl(video),video.name);
    }else clearReference();
  };
  archive.onchange=showSelection;
  for(const id of ['reference-library-refresh','studio-reference-refresh'])$(id).onclick=()=>refresh();
  async function upload(files,folder) {
    if(!files.length)return;
    if(!folder){status('Create a folder first.');return;}
    await task(async()=>{
      const errors=[];
      let last;
      for(const file of files){
        status('Saving '+file.name+' to '+folder+'…');
        try{last=await client.uploadReference(file,folder);}
        catch(error){errors.push(file.name+' — '+error.message);}
      }
      if(last)$('analysis-video').value='';
      await refresh(last?.path);
      status(errors.length?errors.join(' '):'Videos saved in '+folder+'/.');
    });
  }
  const filesOf=event=>{const input=event.target;const files=Array.from(input.files);input.value='';return files;};
  $('reference-library-upload').onchange=event=>upload(filesOf(event),researchFolder.value);
  $('studio-reference-upload').onchange=event=>upload(filesOf(event),uploadFolder.value);
  $('reference-library-drop').ondragover=event=>event.preventDefault();
  $('reference-library-drop').ondrop=event=>{event.preventDefault();upload(Array.from(event.dataTransfer.files),researchFolder.value);};
  const createNewFolder=prefix=>{
    const input=$(prefix+'-new-folder-name');
    if(!input||!input.value.trim())return;
    task(async()=>{
      const {folder}=await client.references({operation:'createFolder',folder:input.value});
      input.value='';
      if(chosen&&!chosen.includes(folder))chosen=[...chosen,folder];
      researchFolder.value=folder;uploadFolder.value=folder;
      await refresh(folder+'/');
      status('Folder '+folder+' created.');
    });
  };
  const researchFolderForm=$('reference-library-new-folder');
  if(researchFolderForm){
    researchFolderForm.onsubmit=event=>{
      event.preventDefault();
      createNewFolder('reference-library');
    };
  }
  const studioFolderBtn=$('studio-reference-new-folder-submit');
  if(studioFolderBtn)studioFolderBtn.onclick=()=>createNewFolder('studio-reference');
  const studioFolderInput=$('studio-reference-new-folder-name');
  if(studioFolderInput){
    studioFolderInput.onkeydown=event=>{
      if(event.key==='Enter'){
        event.preventDefault();
        createNewFolder('studio-reference');
      }
    };
  }
  $('reference-library-rename').onsubmit=event=>{
    event.preventDefault();
    task(async()=>{
      const row=await client.references({operation:'rename',path:research.value,newName:$('reference-library-name').value});
      await refresh(row.path);status('Reference renamed.');
    });
  };
  $('reference-library-archive').onclick=()=>task(async()=>{
    const folder=researchFolder.value;
    await client.references({operation:'archive',path:research.value});
    await refresh(folder+'/');status('Moved to '+folder+'/_archive/.');
  });
  $('reference-library-restore').onclick=()=>task(async()=>{
    const row=await client.references({operation:'restore',path:archive.value});
    await refresh(row.path);status('Reference restored.');
  });
  return {refresh};
}
