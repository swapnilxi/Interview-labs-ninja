import {createHash,randomUUID} from 'node:crypto';
import {mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {assetCategories,brandSections,enforcementLevels} from '../../../src/modules/video-generator-framecraft/shared/brand.js';
import {stockAvailability} from './stock-images.js';

const clean=(value,max=1200)=>typeof value==='string'?value.trim().slice(0,max):'';
const fields=Object.keys(Object.assign({},...Object.values(brandSections)));
const words=value=>new Set(clean(value,16000).toLowerCase().match(/[\p{L}\p{M}\p{N}]{3,}/gu)||[]);
const relevance=(value,query)=>[...words(value)].reduce((sum,word)=>sum+Number(query.has(word)),0);

function kindOf(bytes) {
  if(bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))return 'image/png';
  if(bytes.subarray(0,3).equals(Buffer.from([255,216,255])))return 'image/jpeg';
  if(bytes.toString('ascii',0,4)==='RIFF') {
    if(bytes.toString('ascii',8,12)==='WEBP')return 'image/webp';
    if(bytes.toString('ascii',8,12)==='WAVE')return 'audio/wav';
  }
  if(bytes.toString('ascii',4,8)==='ftyp')return 'video/mp4';
  if(bytes.toString('ascii',0,3)==='ID3'||(bytes[0]===255&&(bytes[1]&224)===224))return 'audio/mpeg';
  if(bytes.subarray(0,4).equals(Buffer.from([26,69,223,163])))return 'video/webm';
}

export function openWorkspace(directory) {
  mkdirSync(directory,{recursive:true,mode:0o700});
  const db=new DatabaseSync(join(directory,'workspace.sqlite'));
  db.exec(`
    PRAGMA foreign_keys=ON;
    PRAGMA busy_timeout=5000;
    PRAGMA journal_mode=WAL;
    CREATE TABLE IF NOT EXISTS brands (id TEXT PRIMARY KEY, data TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS versions (brand TEXT NOT NULL REFERENCES brands(id), version INTEGER NOT NULL, data TEXT NOT NULL, PRIMARY KEY(brand,version));
    CREATE TABLE IF NOT EXISTS assets (id TEXT PRIMARY KEY, brand TEXT NOT NULL REFERENCES brands(id), data TEXT NOT NULL, bytes BLOB NOT NULL);
    CREATE TABLE IF NOT EXISTS projects (id TEXT PRIMARY KEY, brand TEXT NOT NULL REFERENCES brands(id), data TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS styles (id TEXT PRIMARY KEY, data TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS settings (name TEXT PRIMARY KEY, data TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS feedback (brand TEXT NOT NULL REFERENCES brands(id), data TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS stock_cache (key TEXT PRIMARY KEY, expires INTEGER NOT NULL, data TEXT NOT NULL);
  `);
  const store={
    async select(table,where={}, {columns='data', order='', limit}={}) {
      const entries=Object.entries(where);
      const sql='SELECT '+columns+' FROM '+table+
        (entries.length?' WHERE '+entries.map(([key])=>key+'=?').join(' AND '):'')+
        (order?' ORDER BY '+order:'')+(limit?' LIMIT '+limit:'');
      return db.prepare(sql).all(...entries.map(([,value])=>value));
    },
    async insert(table,record,conflict=[]) {
      const keys=Object.keys(record);
      const update=keys.filter(key=>!conflict.includes(key));
      const sql='INSERT INTO '+table+' ('+keys.join(',')+') VALUES ('+keys.map(()=>'?').join(',')+')'+
        (conflict.length?' ON CONFLICT ('+conflict.join(',')+') DO UPDATE SET '+
          update.map(key=>key+'=excluded.'+key).join(','):'');
      db.prepare(sql).run(...Object.values(record));
    },
    async copyAsset(source,{id,brand,data}) {
      db.prepare('INSERT INTO assets SELECT ?, ?, ?, bytes FROM assets WHERE id=?').run(id,brand,data,source);
    },
    async purgeStock(now) {
      db.prepare('DELETE FROM stock_cache WHERE expires<=?').run(now);
    },
    async transaction(action) {
      db.exec('BEGIN IMMEDIATE');
      try {const result=await action();db.exec('COMMIT');return result;}
      catch(error){db.exec('ROLLBACK');throw error;}
    },
    close:()=>db.close()
  };
  // Standalone requests share one SQLite connection, so isolate async transactions.
  const workspace=createWorkspace(store);
  let pending=Promise.resolve();
  const serialized=Object.fromEntries(Object.entries(workspace).map(([name,method])=>[name,(...args)=>{
    const next=pending.then(()=>method.apply(workspace,args));
    pending=next.catch(()=>{});
    return next;
  }]));
  return /** @type {ReturnType<typeof createWorkspace>} */ (serialized);
}

export function createWorkspace(store) {
  const json=row=>typeof row.data==='string'?JSON.parse(row.data):row.data;
  const list=async (table,where,options)=>(await store.select(table,where,options)).map(json);
  const insert=(table,record,conflict)=>store.insert(table,record,conflict);
  const all=()=>list('brands');
  const get=async id=>{
    const [brand]=await list('brands',{id:clean(id,36)});
    if(!brand)throw new Error('Brand was not found.');
    return brand;
  };
  const assetList=id=>list('assets',{brand:id});
  const history=id=>list('projects',{brand:id},{order:'rowid DESC',limit:30});
  async function save(value,previous) {
    const name=clean(value.name,100);
    if(!name)throw new Error('Enter a brand name.');
    const brand={
      id:previous?.id||randomUUID(),name,version:(previous?.version||0)+1,
      archived:Boolean(value.archived),default:Boolean(value.default)&&!value.archived,
      level:enforcementLevels.includes(value.level)?value.level:'Preferred',
      profile:Object.fromEntries(fields.map(field=>[field,clean(value.profile?.[field])])),
      documents:(Array.isArray(value.documents)?value.documents:[]).slice(0,24).map(row=>({
        title:clean(row.title,160),text:clean(row.text,16000)
      })).filter(row=>row.title&&row.text)
    };
    await insert('brands',{id:brand.id,data:JSON.stringify(brand)},['id']);
    await insert('versions',{brand:brand.id,version:brand.version,data:JSON.stringify(brand)});
    if(brand.default) {
      const defaults=(await all()).filter(other=>other.default&&other.id!==brand.id);
      for(const other of defaults)await save({...other,default:false},other);
    }
    return brand;
  }
  const publicData=async brand=>({...brand,assets:await assetList(brand.id),history:await history(brand.id)});
  const url=(endpoint,id)=>endpoint+'?asset='+encodeURIComponent(id);

  return {
    async asset(id) {
      const [row]=await store.select('assets',{id:clean(id,36)},{columns:'data,bytes'});
      return row?{...json(row),bytes:row.bytes}:null;
    },
    async context({mode,id,prompt,overrides},endpoint) {
      if(mode==='none'||!mode)return;
      const query=words(prompt);
      let brand;
      if(mode==='manual')brand=await get(id);
      else if(mode==='auto') {
        const available=(await all()).filter(item=>!item.archived);
        const ranked=available.map(item=>({item,score:relevance(item.name,query)*4+relevance(item.profile.products,query)}))
          .sort((a,b)=>b.score-a.score);
        brand=ranked[0]?.score?ranked[0].item:available.find(item=>item.default);
      }
      if(!brand)return;
      if(brand.archived)throw new Error('Choose an active brand.');
      const excerpts=brand.documents.flatMap(document=>document.text.split(/\n\s*\n/).flatMap(paragraph=>
        (paragraph.match(/[\s\S]{1,650}/g)||[]).map(text=>({title:document.title,text,score:relevance(text,query)}))))
        .filter(row=>row.score).sort((a,b)=>b.score-a.score).slice(0,4).map(({title,text})=>({title,text}));
      const assets=await assetList(brand.id);
      const logo=assets.find(asset=>asset.type.startsWith('image/')&&['Logo','Watermark'].includes(asset.category));
      const pictures=assets.filter(asset=>asset.type.startsWith('image/')&&['Product image','Photography','Character'].includes(asset.category));
      const image=pictures.map(asset=>({asset,score:relevance(asset.name+' '+asset.tags,query)}))
        .sort((a,b)=>b.score-a.score).find(entry=>entry.score>0)?.asset;
      const snapshot={id:brand.id,version:brand.version,name:brand.name,level:brand.level,
        profile:brand.profile,excerpts,overrides:brand.level==='Strict'?'':clean(overrides,600),
        ...(logo?{logo:{id:logo.id,url:url(endpoint,logo.id)}}:{}),
        ...(image?{image:{id:image.id,url:url(endpoint,image.id)}}:{})};
      return snapshot;
    },
    async remember(snapshot,story) {
      if(!snapshot)return;
      await insert('projects',{id:randomUUID(),brand:snapshot.id,data:JSON.stringify({
        title:story.title,created:new Date().toISOString(),version:snapshot.version,scenes:story.scenes.length,snapshot
      })});
    },
    async matchSceneAssets(brandId,scenes) {
      const assets=(await assetList(brandId)).filter(asset=>asset.type.startsWith('image/')&&['Product image','Photography','Character'].includes(asset.category));
      const used=new Set();
      for(const scene of scenes){
        const query=words([scene.heading,scene.narration,scene.imageQuery].join(' '));
        const ranked=assets.filter(asset=>!used.has(asset.id))
          .map(asset=>({asset,score:relevance(asset.name+' '+asset.tags,query)})).sort((a,b)=>b.score-a.score);
        if(ranked[0]?.score&&!scene.values){
          scene.brandImage=ranked[0].asset.id;
          used.add(ranked[0].asset.id);
        }
      }
    },
    async findAssets(brandId,prompt,kinds,endpoint) {
      const query=words(prompt);
      return (await assetList(brandId)).map(asset=>{
        const kind=asset.type.startsWith('image/')?'images':asset.type.startsWith('video/')?'videos':'audio';
        return {id:asset.id,title:asset.name,kind,preview:url(endpoint,asset.id),provider:'Brand Factory',category:asset.category,
          score:relevance(asset.name+' '+asset.tags+' '+asset.category,query)};
      }).filter(asset=>kinds.includes(asset.kind)||(asset.kind==='audio'&&kinds.includes('effects')))
        .sort((a,b)=>b.score-a.score).slice(0,8).map(({score,...asset})=>asset);
    },
    async style(id) {
      return (await list('styles',{id:clean(id,36)}))[0];
    },
    async profileAt(id,version) {
      if(!Number.isInteger(version))return;
      const [revision]=await list('versions',{brand:clean(id,36),version});
      if(!revision)return;
      const {name,level,profile}=revision;
      return {name,level,profile};
    },
    async internet() {
      const [settings]=await list('settings',{name:'internet'});
      return {wikipedia:true,youtube:true,commons:true,openverse:true,pexels:true,unsplash:true,pixabay:true,...settings};
    },
    async assetSites() {
      return (await list('settings',{name:'assetSites'}))[0]||[];
    },
    async cachedStock(key) {
      const [row]=await store.select('stock_cache',{key},{columns:'data,expires'});
      if(row&&Number(row.expires)>Date.now())return json(row);
    },
    async cacheStock(key,assets,ttl) {
      await store.purgeStock(Date.now());
      await insert('stock_cache',{key,expires:Date.now()+ttl,data:JSON.stringify(assets)},['key']);
    },
    async action(input) {
      const execute=async()=>{
        switch(input.operation) {
          case 'list': return (await all()).map(({id,name,version,default:isDefault,archived,profile})=>({id,name,version,default:isDefault,archived,accent:profile.accent,description:profile.description}));
          case 'styles': return list('styles');
          case 'internet': return this.internet();
          case 'assetSites': return {sites:await this.assetSites(),configured:stockAvailability()};
          case 'saveAssetSites': {
            if(!Array.isArray(input.sites)||input.sites.length>20)throw new Error('Add up to 20 websites.');
            const sites=new Map();
            for(const item of input.sites){
              const address=clean(item?.host,200);
              let url;
              try{url=new URL(address.includes('://')?address:'https://'+address);}catch{}
              if(!url||url.protocol!=='https:'||url.username||url.password||url.port||
                !/^(?:[a-z0-9-]+\.)+[a-z][a-z0-9-]+$/i.test(url.hostname))throw new Error('Enter a public HTTPS website address.');
              const host=url.hostname.replace(/^www\./,'');
              sites.set(host,{host,name:clean(item.name,60)||host});
            }
            const values=[...sites.values()];
            await insert('settings',{name:'assetSites',data:JSON.stringify(values)},['name']);
            return {sites:values,configured:stockAvailability()};
          }
          case 'saveInternet': {
            const settings=Object.fromEntries(Object.keys(await this.internet()).map(key=>[key,input.settings?.[key]===true]));
            await insert('settings',{name:'internet',data:JSON.stringify(settings)},['name']);
            return settings;
          }
          case 'feedback': {
            const brand=await get(input.id);
            const note=clean(input.note,800);
            if(!note||!['approved','rejected'].includes(input.decision))throw new Error('Choose a decision and enter feedback.');
            await insert('feedback',{brand:brand.id,data:JSON.stringify({note,decision:input.decision,
              title:clean(input.title,100),created:new Date().toISOString()})});
            return {saved:true};
          }
          case 'saveStyle': {
            const name=clean(input.style?.name,100);
            if(!name)throw new Error('Enter a style name.');
            const id=(await this.style(input.style.id))?.id||randomUUID();
            const brand=input.style.brand?(await get(input.style.brand)).id:'';
            const style={id,name,brand,...Object.fromEntries(['script','visual','audio','editing']
              .map(field=>[field,clean(input.style[field],1200)]))};
            await insert('styles',{id,data:JSON.stringify(style)},['id']);
            return style;
          }
          case 'read': {
            const brand=await get(input.id);
            const feedback=await list('feedback',{brand:brand.id},{order:'rowid DESC',limit:20});
            return {...await publicData(brand),feedback};
          }
          case 'save': {
            const previous=input.id?await get(input.id):undefined;
            if(previous&&previous.version!==input.version)throw new Error('This brand changed in another tab. Reopen it before saving.');
            return publicData(await save(input.brand||{},previous));
          }
          case 'duplicate': {
            const source=await get(input.id);
            const copy=await save({...source,name:source.name+' copy',default:false,archived:false});
            for(const asset of await assetList(source.id)){
              const id=randomUUID();
              await store.copyAsset(asset.id,{id,brand:copy.id,data:JSON.stringify({...asset,id})});
            }
            return publicData(copy);
          }
          case 'upload': {
            const brand=await get(input.id);
            if(brand.archived)throw new Error('Restore this brand before uploading assets.');
            const category=clean(input.category,30);
            if(!assetCategories.includes(category))throw new Error('Choose an asset category.');
            const bytes=Buffer.from(clean(input.data,11200000),'base64');
            const type=kindOf(bytes);
            if(!type||!bytes.length||bytes.length>8*1024*1024)throw new Error('Upload a JPG, PNG, WebP, MP4, WebM, MP3, or WAV file below 8 MiB.');
            const sha256=createHash('sha256').update(bytes).digest('hex');
            const existing=await assetList(brand.id);
            if(existing.some(asset=>asset.sha256===sha256&&asset.category===category))return publicData(brand);
            if(existing.length>=60)throw new Error('This brand has reached its 60-file limit.');
            const asset={id:randomUUID(),name:clean(input.name,160)||'Untitled asset',tags:clean(input.tags,200),category,type,sha256};
            await insert('assets',{id:asset.id,brand:brand.id,data:JSON.stringify(asset),bytes});
            return publicData(brand);
          }
          default: throw new Error('Choose a workspace operation.');
        }
      };
      return ['list','styles','internet','assetSites','read'].includes(input.operation)?execute():store.transaction(execute);
    },
    close:()=>store.close()
  };
}
