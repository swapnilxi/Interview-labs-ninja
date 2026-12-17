const labels={images:'Images',videos:'Video clips',audio:'Audio clips',effects:'Sound effects'};
const externalHosts=['commons.wikimedia.org','upload.wikimedia.org','thumb.wikimedia.org',
  'creativecommons.org','openverse.org','freesound.org','cdn.freesound.org',
  'pexels.com','www.pexels.com','images.pexels.com','unsplash.com','images.unsplash.com','plus.unsplash.com',
  'pixabay.com','www.pixabay.com','cdn.pixabay.com'];

function external(value) {
  try {
    const url=new URL(value);
    if(url.protocol==='https:'&&externalHosts.includes(url.hostname)&&!url.username&&!url.password&&!url.port)return url.href;
  }catch{}
}

export function mountAssetFinder($,client,{endpoint='/api/studio',modelOptions,activeBrand}) {
  const storageKey='framecraft:saved-assets:'+endpoint;
  let saved=new Map(),latest,searching=false,opened=false;
  try {
    const items=JSON.parse(localStorage.getItem(storageKey));
    if(Array.isArray(items))saved=new Map(items.filter(asset=>asset&&typeof asset.id==='string').slice(0,80).map(asset=>[asset.id,asset]));
  }catch{}
  const create=(tag,text,className)=>{
    const element=document.createElement(tag);
    if(text)element.textContent=text;
    if(className)element.className=className;
    return element;
  };
  const status=(message,error=false)=>{
    const element=$('assets-status');
    element.hidden=!message;element.textContent=message;element.classList.toggle('error',error);
  };
  function link(label,value) {
    const url=external(value);
    if(!url)return;
    const anchor=create('a',label);
    anchor.href=url;anchor.target='_blank';anchor.rel='noopener noreferrer';
    return anchor;
  }
  function card(asset) {
    const tile=create('article','','brand-tile asset-card');
    const local=asset.provider==='Brand Factory'&&/^[a-f0-9-]{36}$/i.test(asset.id);
    const source=local?endpoint+'?asset='+encodeURIComponent(asset.id):
      (!asset.previewExpires||asset.previewExpires>Date.now()?external(asset.preview):undefined);
    if(source&&Object.hasOwn(labels,asset.kind)){
      const media=create(asset.kind==='images'?'img':asset.kind==='videos'?'video':'audio');
      media.src=source;
      if(asset.kind==='images'){media.alt=asset.title;media.loading='lazy';media.referrerPolicy='no-referrer';}
      else{
        media.controls=true;media.preload='none';media.setAttribute('aria-label',asset.title);
        if(asset.kind==='videos'){
          media.playsInline=true;
          const poster=external(asset.thumbnail);
          if(poster)media.poster=poster;
        }
      }
      tile.append(media);
    }
    tile.append(create('strong',asset.title,'asset-title'));
    const details=[asset.provider,asset.category,asset.creator,asset.license].filter(Boolean).join(' · ');
    tile.append(create('span',details));
    const links=create('div','','asset-links');
    for(const [label,value] of [[asset.provider,asset.providerUrl],[asset.creator,asset.creatorUrl],['Source page',asset.source],['Media file',asset.file],['Licence',asset.licenceUrl]]){
      const anchor=link(label,value);
      if(anchor)links.append(anchor);
    }
    if(links.childElementCount)tile.append(links);
    const button=create('button',saved.has(asset.id)?'Remove from saved':'Save asset','text-button');
    button.type='button';
    button.onclick=()=>{
      if(saved.has(asset.id))saved.delete(asset.id);
      else{
        if(saved.size>=80){status('The saved list holds up to 80 assets.',true);return;}
        saved.set(asset.id,asset);
      }
      try{localStorage.setItem(storageKey,JSON.stringify([...saved.values()]));}
      catch{status('This browser can keep the shortlist for this session only.');}
      render();
    };
    tile.append(button);
    return tile;
  }
  function group(title,assets,empty,query) {
    const section=create('section');
    section.append(create('h2',title,'asset-heading'));
    if(query)section.append(create('p','Search: '+query,'mode-hint'));
    if(!assets.length)section.append(create('p',empty,'mode-hint'));
    else{
      const grid=create('div','','brand-grid');
      grid.append(...assets.map(card));section.append(grid);
    }
    return section;
  }
  function render() {
    $('assets-count').textContent='('+saved.size+')';
    $('assets-shortlist').replaceChildren(...(saved.size?[...saved.values()].map(card):[create('p','Save results to keep their source and licence links together.','mode-hint')]));
    if(!latest)return;
    const sections=[];
    if(latest.brand)sections.push(group(latest.brand+' asset library',latest.library,'This brand has no assets for the selected media types.'));
    for(const [kind,label] of Object.entries(labels)){
      if(!Object.hasOwn(latest.groups,kind))continue;
      const assets=latest.groups[kind];
      sections.push(group(label,assets,latest.unavailable.includes(kind)?'A source was unavailable for this search.':'No reusable media matched this query.',latest.queries?.[kind]));
    }
    if(latest.sites?.length&&latest.queries?.images){
      const section=create('section');
      section.append(create('h2','Search more websites','asset-heading'));
      const links=create('div','','scene-tools');
      for(const site of latest.sites){
        const url=new URL('https://www.google.com/search');
        url.search=new URLSearchParams({q:'site:'+site.host+' '+latest.queries.images});
        const anchor=create('a','Search '+site.name,'button secondary');
        anchor.href=url.href;anchor.target='_blank';anchor.rel='noopener noreferrer';
        links.append(anchor);
      }
      section.append(links);sections.push(section);
    }
    $('assets-results').replaceChildren(...sections);
  }

  async function open(text) {
    if(text)$('assets-text').value=text;
    render();
    try{
      const brands=(await client.workspace({operation:'list'})).filter(brand=>!brand.archived);
      const select=$('assets-brand');
      const chosen=opened?select.value:activeBrand();
      const entries=[['auto','Automatic'],['none','Brand-free'],...brands.map(brand=>[brand.id,brand.name])];
      select.replaceChildren(...entries.map(([id,title])=>new Option(title,id)));
      if(entries.some(([id])=>id===chosen))select.value=chosen;
      opened=true;
    }catch(error){status(error.message,true);}
  }
  $('assets-brand').append(new Option('Automatic','auto'),new Option('Brand-free','none'));
  $('assets-form').onsubmit=async event=>{
    event.preventDefault();
    if(searching)return;
    const text=$('assets-text').value.trim();
    const kinds=new FormData($('assets-form')).getAll('kind');
    if(!text||!kinds.length){status('Enter a search and choose at least one media type.',true);return;}
    const choice=$('assets-brand').value;
    const brand=choice==='auto'||choice==='none'?{mode:choice}:{mode:'manual',id:choice};
    searching=true;$('assets-submit').disabled=true;status('Finding assets…');
    try{
      latest=await client.findAssets({...modelOptions(),text,kinds,brand,ai:$('assets-ai').checked});
      render();
      const count=latest.library.length+Object.values(latest.groups).reduce((sum,items)=>sum+items.length,0);
      const notes=[count?count+' assets found.':'No assets found.',
        latest.ai===false?'AI keywords were unavailable. Searched using keywords from your input.':'',
        latest.webDisabled?'No automatic sources are available for the selected media types.':
          latest.unavailable.length?'Some web sources were unavailable.':''].filter(Boolean);
      status(notes.join(' '));
    }catch(error){status(error.message,true);}
    finally{searching=false;$('assets-submit').disabled=false;}
  };
  return {open};
}
