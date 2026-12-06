import {assetCategories,brandSections,enforcementLevels} from '../shared/brand.js';
import {readReference} from './media.js';
import {escapeHtml as esc} from './project-pages.js';
import {strFromU8,unzipSync} from 'fflate';
import {languages} from '../shared/story.js';

const selectOptions=(values,current)=>values.map(([id,label])=>
  '<option value="'+esc(id)+'"'+(id===current?' selected':'')+'>'+esc(label)+'</option>').join('');
const field=(name,label,value='')=>'<label class="workspace-field">'+esc(label)+'<textarea name="'+name+'" maxlength="1200">'+esc(value)+'</textarea></label>';
const styleFields={script:'Script and hooks',visual:'Visual direction',audio:'Audio',editing:'Editing and transitions'};
const readBase64=file=>new Promise((resolve,reject)=>{
  const reader=new FileReader();
  reader.onload=()=>resolve(reader.result.split(',')[1]);reader.onerror=()=>reject(reader.error);
  reader.readAsDataURL(file);
});

async function docxText(file) {
  const entry=unzipSync(new Uint8Array(await file.arrayBuffer()),{
    filter:item=>item.name==='word/document.xml'&&item.originalSize<=1000000
  })['word/document.xml'];
  if(!entry)throw new Error('The DOCX could not be read.');
  const document=new DOMParser().parseFromString(strFromU8(entry),'application/xml');
  const namespace='http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  const paragraphs=Array.from(document.getElementsByTagNameNS(namespace,'p'),paragraph=>
    Array.from(paragraph.getElementsByTagNameNS(namespace,'t'),run=>run.textContent).join(''));
  return paragraphs.join('\n\n').slice(0,16000);
}

export function mountWorkspace($,client,{endpoint='/api/studio',usePrompt,issue,brandOnly=false,signal}) {
  let brands=[], styles=[], brand=null, style=null, section='Overview', sources=[], researchResults=[], internet={commons:true};
  const maxUploadMiB=brandOnly?3:8;
  const maxUploadBytes=maxUploadMiB*1024*1024;
  let assetObserver,assetLoad;
  const assetUrls=new Set();
  function closeAssets() {
    assetObserver?.disconnect();
    assetLoad?.abort();
    for(const url of assetUrls)URL.revokeObjectURL(url);
    assetUrls.clear();
  }
  signal?.addEventListener('abort',closeAssets,{once:true});
  if(brandOnly){
    $('brand-tab').hidden=false;
    $('creative-select').closest('label').hidden=true;
  }
  const workspace=(operation,data={})=>client.workspace({operation,...data});
  const result=(id,message)=>{$(id).textContent=message;};
  const activeBrands=()=>brands.filter(item=>!item.archived);
  async function refresh() {
    [brands,styles]=await Promise.all([workspace('list'),brandOnly?[]:workspace('styles')]);
    const selected=$('brand-select').value;
    $('brand-select').innerHTML=selectOptions([['','Select a brand'],...activeBrands().map(item=>[item.id,item.name])],
      selected||activeBrands().find(item=>item.default)?.id);
    const currentStyle=$('creative-select').value;
    $('creative-select').innerHTML=selectOptions([['','No creative style'],...styles.map(item=>[item.id,item.name])],currentStyle);
    $('brand-controls').hidden=false;
    if(brandOnly)$('ai-edit').hidden=false;
  }
  function brandSelection() {
    const mode=$('brand-mode').value;
    const id=$('brand-select').value;
    $('brand-select').hidden=mode!=='manual';
    $('brand-overrides').hidden=mode==='none';
    return {mode,id,overrides:$('brand-overrides').value};
  }
  $('brand-mode').onchange=brandSelection;
  brandSelection();
  refresh().catch(()=>{});
  function showInternet(settings,active=false) {
    internet=settings;
    for(const [name,enabled] of Object.entries(settings)){
      const field=$('internet-form').elements[name];
      if(field)field.checked=enabled;
    }
    $('commons-images').disabled=!settings.commons;
    if(!settings.commons||active)$('commons-images').checked=settings.commons;
    $('find-photos').hidden=!settings.commons;
    $('ai-edit').hidden=false;
    if(brandOnly)return;
    $('internet-open').hidden=false;
    $('script-assets').hidden=false;
    $('edit-generated-video').hidden=false;
    for(const page of ['brand','research','styles','footage','assets'])$(page+'-tab').hidden=false;
  }
  if(!brandOnly)workspace('internet').then(settings=>showInternet(settings)).catch(()=>{});
  let assetSites=[],savingSites=false;
  function showAssetSites({sites,configured}) {
    assetSites=sites;
    for(const [provider,ready] of Object.entries(configured)){
      result('stock-'+provider,ready?'· Key detected':'· API key needed');
    }
    $('asset-sites-list').replaceChildren(...sites.map(site=>{
      const entry=document.createElement('div');
      entry.className='asset-site-row';
      const name=document.createElement('span');
      name.textContent=site.name+' · '+site.host;
      const remove=document.createElement('button');
      remove.type='button';remove.className='text-button';remove.textContent='Remove';
      remove.setAttribute('aria-label','Remove '+site.name);
      remove.onclick=()=>saveAssetSites(assetSites.filter(item=>item.host!==site.host));
      entry.append(name,remove);
      return entry;
    }));
  }
  async function saveAssetSites(sites) {
    if(savingSites)return;
    savingSites=true;
    $('asset-site-add').disabled=true;
    try {
      showAssetSites(await workspace('saveAssetSites',{sites}));
      result('asset-sites-status','Website list saved.');
      return true;
    }catch(error){result('asset-sites-status',error.message);}
    finally{savingSites=false;$('asset-site-add').disabled=false;}
  }
  function openInternet(){
    issue('internet');
    workspace('assetSites').then(showAssetSites).catch(error=>result('asset-sites-status',error.message));
  }
  $('internet-open').onclick=openInternet;
  $('asset-source-settings').onclick=openInternet;
  $('asset-sites-form').onsubmit=async event=>{
    event.preventDefault();
    const host=$('asset-site-host'),name=$('asset-site-name');
    if(await saveAssetSites([...assetSites,{host:host.value,name:name.value}])){host.value='';name.value='';}
  };
  $('internet-form').onsubmit=async event=>{
    event.preventDefault();
    const form=new FormData(event.target);
    const settings=Object.fromEntries(Object.keys(internet).map(name=>[name,form.has(name)]));
    try {showInternet(await workspace('saveInternet',{settings}),true);result('internet-status','Integrations saved.');}
    catch(error){result('internet-status',error.message);}
  };
  $('internet-test').onclick=async()=>{
    try {
      const output=await client.research('Video production');
      result('internet-status','Wikipedia returned '+output.length+' search results.');
    }catch(error){result('internet-status',error.message);}
  };

  function renderBrand() {
    closeAssets();
    $('brand-list').innerHTML=brands.map(item=>{
      const color=/^#[0-9a-f]{6}$/i.test(item.accent||'')?item.accent:'#7254d7';
      return '<button type="button" class="brand-tile" data-brand="'+esc(item.id)+'" style="--brand-accent:'+color+'"><strong>'+
        esc(item.name)+'</strong><span>'+esc([item.archived?'Archived':item.default?'Default brand':'Active brand',
          item.description].filter(Boolean).join(' · '))+'</span></button>';
    }).join('');
    $('brand-detail').hidden=!brand;
    if(!brand)return;
    $('brand-title').textContent=brand.name||'New brand';
    $('brand-tabs').innerHTML=['Overview','Brand Identity','Knowledge Base','Assets','Preferences','Audience','Video History']
      .map(name=>'<button type="button" data-section="'+name+'" class="button secondary" aria-pressed="'+(name===section)+'">'+name+'</button>').join('');
    let content='';
    if(section==='Overview'){
      content='<label class="workspace-field">Brand name<input type="text" name="name" maxlength="100" value="'+esc(brand.name||'')+'"></label>'+
        '<div class="fields"><label>Enforcement<select name="level">'+selectOptions(enforcementLevels.map(x=>[x,x]),brand.level||'Preferred')+'</select></label></div>'+
        '<label class="media-option"><input type="checkbox" name="default" '+(brand.default?'checked':'')+'> Default brand for automatic selection</label>'+
        (brand.id?'<div class="scene-tools"><button type="button" class="button secondary" data-action="duplicate">Duplicate</button><button type="button" class="button secondary" data-action="archive">'+(brand.archived?'Restore':'Archive')+'</button></div>':'');
    } else if(section==='Knowledge Base'){
      content='<div class="fields"><label>Document title<input type="text" id="knowledge-title" maxlength="160"></label>'+
        '<label>Document file<input type="file" id="knowledge-file" class="workspace-upload" accept=".txt,.md,.docx,.pdf"></label></div>'+
        '<p class="mode-hint">PDF extraction sends the file to Gemini. Review the extracted text before saving.</p>'+
        '<label class="workspace-field">Document text<textarea id="knowledge-text" maxlength="16000"></textarea></label>'+
        '<div class="scene-tools"><button class="button secondary" type="button" data-action="document">Add document</button>'+
        '<button class="button secondary" type="button" data-action="suggest">Suggest profile from documents</button></div>'+
        (brand.documents||[]).map((doc,index)=>'<details><summary>'+esc(doc.title)+'</summary><pre>'+esc(doc.text)+
          '</pre><button class="text-button" type="button" data-remove-document="'+index+'">Remove document</button></details>').join('');
    } else if(section==='Assets'){
      content=brand.id?'<div class="fields"><label>Category<select id="brand-category">'+selectOptions(assetCategories.map(x=>[x,x]))+'</select></label>'+
        '<label>Tags<input type="text" id="brand-tags" maxlength="200"></label></div>'+
        '<label class="workspace-field upload-drop" id="brand-drop">Choose or drop a media file, up to '+maxUploadMiB+' MiB<input class="workspace-upload" type="file" id="brand-file" accept="image/png,image/jpeg,image/webp,video/mp4,video/webm,audio/mpeg,audio/wav"></label>'+
        '<label class="workspace-field">Search assets<input id="brand-search" type="text"></label><div id="brand-assets" class="brand-grid"></div>':
        '<p>Save the brand to start uploading assets.</p>';
    } else if(section==='Video History'){
      content=(brand.history||[]).map(item=>'<p><strong>'+esc(item.title)+'</strong> · '+item.scenes+' scenes · Brand version '+item.version+'<br><small>'+
        esc(new Date(item.created).toLocaleString())+'</small></p>').join('')||'<p>No generated storyboards for this brand yet.</p>';
      content+=(brand.feedback||[]).map(item=>'<p><strong>'+esc(item.decision)+'</strong> · '+esc(item.title)+'<br>'+esc(item.note)+'</p>').join('');
    } else {
      const values={format:[['16:9','16:9'],['9:16','9:16'],['1:1','1:1']],
        duration:[['15','15 seconds'],['30','30 seconds'],['60','60 seconds']],language:Object.entries(languages)};
      content=Object.entries(brandSections[section]).map(([name,label])=>values[name]?
        '<label class="workspace-field">'+esc(label)+'<select name="'+name+'">'+
          selectOptions([['','Use project setting'],...values[name]],brand.profile[name])+'</select></label>':
        field(name,label,brand.profile[name])).join('');
    }
    $('brand-fields').innerHTML=content;
    $('brand-save').hidden=['Assets','Video History'].includes(section);
    if(section==='Assets'&&brand.id) {
      showAssets();
      $('brand-search').oninput=()=>showAssets($('brand-search').value);
      $('brand-file').onchange=()=>upload($('brand-file').files[0]);
      $('brand-drop').ondragover=event=>event.preventDefault();
      $('brand-drop').ondrop=event=>{event.preventDefault();upload(event.dataTransfer.files[0]);};
    }
    if(section==='Knowledge Base')$('knowledge-file').onchange=()=>{
      const file=$('knowledge-file').files[0];
      if(!file)return;
      brandTask(async()=>{
        const extension=file.name.split('.').pop()?.toLowerCase();
        if(!['pdf','docx','txt','md'].includes(extension))throw new Error('Choose a PDF, DOCX, TXT or Markdown file.');
        if(file.size>(['pdf','docx'].includes(extension)?maxUploadBytes:64000))throw new Error('Choose a smaller document.');
        const text=extension==='pdf'?(await client.extractDocument(await readBase64(file),$('key-gemini').value)).text:
          extension==='docx'?await docxText(file):(await file.text()).slice(0,16000);
        $('knowledge-title').value=file.name.slice(0,160);
        $('knowledge-text').value=text;
      },'Review the text and choose Add document.');
    };
  }
  function showAssets(search='') {
    closeAssets();
    $('brand-assets').innerHTML=(brand.assets||[]).filter(asset=>[asset.name,asset.category,asset.tags].join(' ')
      .toLowerCase().includes(search.toLowerCase())).map(asset=>{
      const url=esc(endpoint+'?asset='+encodeURIComponent(asset.id));
      const source=brandOnly?' data-asset="'+esc(asset.id)+'"':' src="'+url+'"';
      const media=asset.type.startsWith('image/')?'<img'+source+' alt="'+esc(asset.name)+'" loading="lazy">':
        asset.type.startsWith('video/')?'<video'+source+' controls preload="metadata"></video>':
        '<audio'+source+' controls preload="metadata"></audio>';
      return '<article class="brand-tile">'+media+'<strong>'+esc(asset.name)+'</strong><span>'+esc(asset.category+' · '+asset.tags)+'</span></article>';
    }).join('');
    if(!brandOnly)return;
    assetLoad=new AbortController();
    const {signal:loadSignal}=assetLoad;
    assetObserver=new IntersectionObserver((entries,observer)=>{
      if(loadSignal.aborted)return;
      for(const {target,isIntersecting} of entries){
        if(!isIntersecting)continue;
        observer.unobserve(target);
        client.asset(target.dataset.asset,loadSignal).then(blob=>{
          if(loadSignal.aborted)return;
          const url=URL.createObjectURL(blob);
          assetUrls.add(url);
          target.src=url;
        }).catch(()=>{if(!loadSignal.aborted)result('brand-status','A brand asset could not be loaded.');});
      }
    });
    $('brand-assets').querySelectorAll('[data-asset]').forEach(element=>assetObserver.observe(element));
  }
  function capture() {
    if(!brand)return;
    const data=new FormData($('brand-form'));
    if(section==='Overview'){
      brand.name=data.get('name').trim();
      brand.level=data.get('level');
      brand.default=data.has('default');
    }
    if(brandSections[section])for(const name of Object.keys(brandSections[section]))brand.profile[name]=data.get(name);
  }
  let pending=false;
  async function brandTask(action,message) {
    if(pending)return;
    pending=true;
    try {result('brand-status','');await action();if(message)result('brand-status',message);}
    catch(error){result('brand-status',error.message);}
    finally{pending=false;}
  }
  async function save() {
    const {history,assets,...record}=brand;
    brand=await workspace('save',{id:brand.id,version:brand.version,brand:record});
    await refresh();renderBrand();
  }
  function upload(file) {
    if(!file)return;
    brandTask(async()=>{
      if(file.size>maxUploadBytes)throw new Error('Choose a file below '+maxUploadMiB+' MiB.');
      const category=$('brand-category').value,tags=$('brand-tags').value,id=brand.id;
      const data=await readBase64(file);
      const updated=await workspace('upload',{id,name:file.name,category,tags,data});
      if(brand?.id===id){brand=updated;renderBrand();}
    },'Asset saved.');
  }
  $('brand-new').onclick=()=>{
    if(pending)return;
    brand={name:'',level:'Preferred',profile:{},documents:[]};section='Overview';renderBrand();
    $('brand-form').elements.name.focus();
  };
  $('brand-list').onclick=event=>{
    const id=event.target.closest('[data-brand]')?.dataset.brand;
    if(id)brandTask(async()=>{brand=await workspace('read',{id});section='Overview';renderBrand();});
  };
  $('brand-tabs').onclick=event=>{
    if(pending||!event.target.dataset.section)return;
    capture();section=event.target.dataset.section;renderBrand();
  };
  $('brand-form').onsubmit=event=>{
    event.preventDefault();
    brandTask(async()=>{capture();await save();},'Brand saved.');
  };
  $('brand-fields').onclick=event=>{
    if(pending)return;
    const {action,removeDocument}=event.target.dataset;
    if(removeDocument!==undefined){
      brand.documents.splice(Number(removeDocument),1);renderBrand();
    }
    if(action==='document'){
      const title=$('knowledge-title').value.trim(),text=$('knowledge-text').value.trim();
      if(!title||!text){result('brand-status','Enter a document title and text.');return;}
      brand.documents.push({title,text});renderBrand();
      result('brand-status','Document added to the draft. Save the brand to keep it.');
    }
    if(action==='duplicate')brandTask(async()=>{
      brand=await workspace('duplicate',{id:brand.id});await refresh();renderBrand();
    },'Brand duplicated.');
    if(action==='archive')brandTask(async()=>{
      capture();brand.archived=!brand.archived;
      try {await save();} catch(error){brand.archived=!brand.archived;throw error;}
    },'Brand status updated.');
    if(action==='suggest')brandTask(async()=>{
      const accepted=(brand.feedback||[]).filter(row=>row.decision==='approved').map(row=>row.note).join('\n');
      const text=(brand.documents.map(doc=>doc.title+'\n'+doc.text).join('\n\n')+'\n'+accepted).trim().slice(0,6000);
      const provider=$(brandOnly?'provider':'analysis-provider').value;
      const suggestion=await client.creativeAnalysis({task:'brand',provider,model:$('model-'+provider).value,
        key:$('key-'+provider).value,text});
      for(const [key,value] of Object.entries(suggestion))if(value&&!brand.profile[key])brand.profile[key]=value;
      section='Brand Identity';renderBrand();
    },'Suggestions added to empty fields. Review and save to apply.');
  };

  $('research-form').onsubmit=async event=>{
    event.preventDefault();
    if($('research-submit').disabled)return;
    $('research-submit').disabled=true;result('research-status','Looking up sources…');
    try {
      researchResults=await client.research($('research-topic').value);
      $('research-results').innerHTML=researchResults.map((row,index)=>'<article class="brand-tile"><label><input type="checkbox" data-source="'+index+'"> Include</label><a href="'+esc(row.url)+
        '" target="_blank" rel="noopener">'+esc(row.title)+'</a><p>'+esc(row.text)+'</p></article>').join('');
      $('research-use').hidden=!researchResults.length;
      result('research-status',researchResults.length?'Select the sources to include in planning.':'No sources found.');
    }catch(error){result('research-status',error.message);}
    finally{$('research-submit').disabled=false;}
  };
  $('research-use').onclick=()=>{
    sources=[...$('research-results').querySelectorAll('[data-source]:checked')].map(input=>researchResults[Number(input.dataset.source)]);
    if(!sources.length){result('research-status','Select one or more sources.');return;}
    $('research-badge').textContent=sources.length+' approved research sources';
    $('research-badge').hidden=false;
    usePrompt($('research-topic').value);
  };
  $('research-badge').onclick=()=>{
    sources=[];$('research-badge').hidden=true;
  };
  $('reference-link-form').onsubmit=async event=>{
    event.preventDefault();
    try {
      const entry=await client.referenceMetadata($('reference-url').value);
      $('reference-link-result').innerHTML='<a href="'+esc(entry.url)+'" target="_blank" rel="noopener">'+esc(entry.title)+'</a> · '+esc(entry.creator||'');
      result('reference-status','Public metadata loaded. Use an authorized local upload to analyze visuals.');
    }catch(error){result('reference-status',error.message);}
  };
  function renderStyles() {
    $('style-list').innerHTML=styles.map(row=>'<button class="brand-tile" type="button" data-style="'+esc(row.id)+'">'+esc(row.name)+'</button>').join('');
    $('style-form').hidden=!style;
    if(!style)return;
    $('style-fields').innerHTML='<label class="workspace-field">Style name<input name="name" type="text" value="'+esc(style.name||'')+'" maxlength="100" required></label>'+
      '<label class="workspace-field">Brand access<select name="brand">'+selectOptions([['','All brands'],...activeBrands().map(row=>[row.id,row.name])],style.brand)+'</select></label>'+
      Object.entries(styleFields).map(([id,label])=>field(id,label,style[id])).join('');
  }
  $('style-new').onclick=()=>{style={};renderStyles();};
  $('style-list').onclick=event=>{
    const row=styles.find(item=>item.id===event.target.dataset.style);
    if(row){style={...row};renderStyles();}
  };
  $('style-duplicate').onclick=()=>{style={...style,id:undefined,name:(style.name||'Untitled')+' copy'};renderStyles();};
  $('style-form').onsubmit=async event=>{
    event.preventDefault();
    try {
      style=await workspace('saveStyle',{style:{...style,...Object.fromEntries(new FormData($('style-form')))}});
      await refresh();renderStyles();result('style-status','Style saved.');
    }catch(error){result('style-status',error.message);}
  };
  $('reference-analyze').onclick=async()=>{
    const button=$('reference-analyze');
    if(button.disabled)return;
    button.disabled=true;result('reference-status','Analyzing reference…');
    try {
      const file=$('analysis-video').files[0],saved=$('reference-library-select').value;
      const sample=file||saved?await readReference(file||client.referenceUrl(saved)):undefined;
      const provider=$('analysis-provider').value;
      const blueprint=await client.creativeAnalysis({provider,model:$('model-'+provider).value,key:$('key-'+provider).value,
        text:$('analysis-text').value,frames:sample?.frames,referenceInfo:sample?.info});
      const name=(file?.name||saved||'Reference blueprint').replace(/\.(mp4|webm|mov)$/i,'').slice(0,100);
      style={name,...blueprint};renderStyles();issue('styles');
      result('style-status','Blueprint ready to edit and save.');
    }catch(error){result('reference-status',error.message);}
    finally{button.disabled=false;}
  };

  return {
    closeAssets,
    open(page) {
      if(page==='brand'||page==='styles')refresh().then(()=>{if(page==='brand')renderBrand();else renderStyles();})
        .catch(error=>result(page==='brand'?'brand-status':'style-status',error.message));
    },
    config:()=>({brand:brandSelection(),creativeStyle:$('creative-select').value,sources}),
    allowsCommons:()=>internet.commons,
    saveFeedback:(story,decision,note)=>workspace('feedback',{id:story.brand.id,title:story.title,decision,note}),
    showBrand(next){$('active-brand').textContent=next?'Active brand: '+next.name+' · v'+next.version:'Brand-free';}
  };
}
