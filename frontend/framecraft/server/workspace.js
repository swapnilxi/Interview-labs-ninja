import {createHash,randomUUID} from 'node:crypto';
import {mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {assetCategories,brandSections,enforcementLevels} from '../shared/brand.js';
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
  const json=row=>JSON.parse(row.data);
  const all=()=>db.prepare('SELECT data FROM brands').all().map(json);
  const get=id=>{
    const row=db.prepare('SELECT data FROM brands WHERE id=?').get(clean(id,36));
    if(!row)throw new Error('Brand was not found.');
    return json(row);
  };
  const assetList=id=>db.prepare('SELECT data FROM assets WHERE brand=?').all(id).map(json);
  const history=id=>db.prepare('SELECT data FROM projects WHERE brand=? ORDER BY rowid DESC LIMIT 30').all(id).map(json);
  const transaction=action=>{
    db.exec('BEGIN IMMEDIATE');
    try {const result=action();db.exec('COMMIT');return result;}
    catch(error){db.exec('ROLLBACK');throw error;}
  };
  function save(value,previous) {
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
    db.prepare('INSERT INTO brands VALUES (?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data').run(brand.id,JSON.stringify(brand));
    db.prepare('INSERT INTO versions VALUES (?,?,?)').run(brand.id,brand.version,JSON.stringify(brand));
    if(brand.default) {
      const defaults=all().filter(other=>other.default&&other.id!==brand.id);
      for(const other of defaults)save({...other,default:false},other);
    }
    return brand;
  }
  const publicData=brand=>({...brand,assets:assetList(brand.id),history:history(brand.id)});
  const url=(endpoint,id)=>endpoint+'?asset='+encodeURIComponent(id);

  return {
    asset(id) {
      const row=db.prepare('SELECT data,bytes FROM assets WHERE id=?').get(clean(id,36));
      return row?{...json(row),bytes:row.bytes}:null;
    },
    context({mode,id,prompt,overrides},endpoint) {
      if(mode==='none'||!mode)return;
      const query=words(prompt);
      let brand;
      if(mode==='manual')brand=get(id);
      else if(mode==='auto') {
        const available=all().filter(item=>!item.archived);
        const ranked=available.map(item=>({item,score:relevance(item.name,query)*4+relevance(item.profile.products,query)}))
          .sort((a,b)=>b.score-a.score);
        brand=ranked[0]?.score?ranked[0].item:available.find(item=>item.default);
      }
      if(!brand)return;
      if(brand.archived)throw new Error('Choose an active brand.');
      const excerpts=brand.documents.flatMap(document=>document.text.split(/\n\s*\n/).flatMap(paragraph=>
        (paragraph.match(/[\s\S]{1,650}/g)||[]).map(text=>({title:document.title,text,score:relevance(text,query)}))))
        .filter(row=>row.score).sort((a,b)=>b.score-a.score).slice(0,4).map(({title,text})=>({title,text}));
      const assets=assetList(brand.id);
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
    remember(snapshot,story) {
      if(!snapshot)return;
      db.prepare('INSERT INTO projects VALUES (?,?,?)').run(randomUUID(),snapshot.id,JSON.stringify({
        title:story.title,created:new Date().toISOString(),version:snapshot.version,scenes:story.scenes.length,snapshot
      }));
    },
    matchSceneAssets(brandId,scenes) {
      const assets=assetList(brandId).filter(asset=>asset.type.startsWith('image/')&&['Product image','Photography','Character'].includes(asset.category));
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
    findAssets(brandId,prompt,kinds,endpoint) {
      const query=words(prompt);
      return assetList(brandId).map(asset=>{
        const kind=asset.type.startsWith('image/')?'images':asset.type.startsWith('video/')?'videos':'audio';
        return {id:asset.id,title:asset.name,kind,preview:url(endpoint,asset.id),provider:'Brand Factory',category:asset.category,
          score:relevance(asset.name+' '+asset.tags+' '+asset.category,query)};
      }).filter(asset=>kinds.includes(asset.kind)||(asset.kind==='audio'&&kinds.includes('effects')))
        .sort((a,b)=>b.score-a.score).slice(0,8).map(({score,...asset})=>asset);
    },
    style(id) {
      const row=db.prepare('SELECT data FROM styles WHERE id=?').get(clean(id,36));
      return row?json(row):undefined;
    },
    profileAt(id,version) {
      if(!Number.isInteger(version))return;
      const row=db.prepare('SELECT data FROM versions WHERE brand=? AND version=?').get(clean(id,36),version);
      if(!row)return;
      const {name,level,profile}=json(row);
      return {name,level,profile};
    },
    internet() {
      const row=db.prepare("SELECT data FROM settings WHERE name='internet'").get();
      return {wikipedia:true,youtube:true,commons:true,openverse:true,pexels:true,unsplash:true,pixabay:true,...(row?json(row):{})};
    },
    assetSites() {
      const row=db.prepare("SELECT data FROM settings WHERE name='assetSites'").get();
      return row?json(row):[];
    },
    cachedStock(key) {
      const row=db.prepare('SELECT data FROM stock_cache WHERE key=? AND expires>?').get(key,Date.now());
      return row?json(row):undefined;
    },
    cacheStock(key,assets,ttl) {
      db.prepare('DELETE FROM stock_cache WHERE expires<=?').run(Date.now());
      db.prepare('INSERT INTO stock_cache VALUES (?,?,?) ON CONFLICT(key) DO UPDATE SET expires=excluded.expires,data=excluded.data')
        .run(key,Date.now()+ttl,JSON.stringify(assets));
    },
    action(input) {
      switch(input.operation) {
        case 'list': return all().map(({id,name,version,default:isDefault,archived,profile})=>({id,name,version,default:isDefault,archived,accent:profile.accent,description:profile.description}));
        case 'styles': return db.prepare('SELECT data FROM styles').all().map(json);
        case 'internet': return this.internet();
        case 'assetSites': return {sites:this.assetSites(),configured:stockAvailability()};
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
          db.prepare("INSERT INTO settings VALUES ('assetSites',?) ON CONFLICT(name) DO UPDATE SET data=excluded.data")
            .run(JSON.stringify(values));
          return {sites:values,configured:stockAvailability()};
        }
        case 'saveInternet': {
          const settings=Object.fromEntries(Object.keys(this.internet()).map(key=>[key,input.settings?.[key]===true]));
          db.prepare("INSERT INTO settings VALUES ('internet',?) ON CONFLICT(name) DO UPDATE SET data=excluded.data").run(JSON.stringify(settings));
          return settings;
        }
        case 'feedback': {
          const brand=get(input.id);
          const note=clean(input.note,800);
          if(!note||!['approved','rejected'].includes(input.decision))throw new Error('Choose a decision and enter feedback.');
          db.prepare('INSERT INTO feedback VALUES (?,?)').run(brand.id,JSON.stringify({note,decision:input.decision,
            title:clean(input.title,100),created:new Date().toISOString()}));
          return {saved:true};
        }
        case 'saveStyle': {
          const name=clean(input.style?.name,100);
          if(!name)throw new Error('Enter a style name.');
          const id=this.style(input.style.id)?.id||randomUUID();
          const brand=input.style.brand?get(input.style.brand).id:'';
          const style={id,name,brand,...Object.fromEntries(['script','visual','audio','editing']
            .map(field=>[field,clean(input.style[field],1200)]))};
          db.prepare('INSERT INTO styles VALUES (?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data')
            .run(id,JSON.stringify(style));
          return style;
        }
        case 'read': {
          const brand=get(input.id);
          const feedback=db.prepare('SELECT data FROM feedback WHERE brand=? ORDER BY rowid DESC LIMIT 20').all(brand.id).map(json);
          return {...publicData(brand),feedback};
        }
        case 'save': return transaction(()=>{
          const previous=input.id?get(input.id):undefined;
          if(previous&&previous.version!==input.version)throw new Error('This brand changed in another tab. Reopen it before saving.');
          return publicData(save(input.brand||{},previous));
        });
        case 'duplicate': return transaction(()=>{
          const source=get(input.id);
          const copy=save({...source,name:source.name+' copy',default:false,archived:false});
          for(const asset of assetList(source.id)){
            const id=randomUUID();
            db.prepare('INSERT INTO assets SELECT ?, ?, ?, bytes FROM assets WHERE id=? AND brand=?')
              .run(id,copy.id,JSON.stringify({...asset,id}),asset.id,source.id);
          }
          return publicData(copy);
        });
        case 'upload': {
          const brand=get(input.id);
          if(brand.archived)throw new Error('Restore this brand before uploading assets.');
          const category=clean(input.category,30);
          if(!assetCategories.includes(category))throw new Error('Choose an asset category.');
          const bytes=Buffer.from(clean(input.data,11200000),'base64');
          const type=kindOf(bytes);
          if(!type||!bytes.length||bytes.length>8*1024*1024)throw new Error('Upload a JPG, PNG, WebP, MP4, WebM, MP3, or WAV file below 8 MiB.');
          const sha256=createHash('sha256').update(bytes).digest('hex');
          const existing=assetList(brand.id);
          if(existing.some(asset=>asset.sha256===sha256&&asset.category===category))return publicData(brand);
          if(existing.length>=60)throw new Error('This brand has reached its 60-file limit.');
          const asset={id:randomUUID(),name:clean(input.name,160)||'Untitled asset',tags:clean(input.tags,200),category,type,sha256};
          db.prepare('INSERT INTO assets VALUES (?,?,?,?)').run(asset.id,brand.id,JSON.stringify(asset),bytes);
          return publicData(brand);
        }
        default: throw new Error('Choose a workspace operation.');
      }
    }
  };
}
