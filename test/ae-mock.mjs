import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

export function executeAE(directory){
  const builds=[],imports=[],alerts=[];
  class Prop {
    setValue(v){this.value=v;}
    setValuesAtTimes(t,v){this.keys=t.map((x,i)=>[x,v[i]]);this.numKeys=t.length;}
    setValueAtTime(){this.numKeys=(this.numKeys||0)+1;}
    setInterpolationTypeAtKey(){}
  }
  class Layer {
    constructor(source,comp){this.source=source;this.name=source.name;this.outPoint=comp.duration;this.startTime=0;this.props={};}
    property(name){
      if(/Group$/.test(name))return this;
      return this.props[name]??=new Prop();
    }
  }
  class Comp {
    constructor(name,w,h,pa,d,f){
      Object.assign(this,{name,width:w,height:h,duration:d,frameRate:f,list:[],markerProperty:new Prop()});
      this.layers={add:s=>{const l=new Layer(s,this);this.list.unshift(l);return l;},
        addSolid:(s,n)=>this.layers.add({name:n})};
      builds.push(this);
    }
    openInViewer(){}
  }
  class File {
    constructor(p){this.fsName=String(p);this.name=path.basename(this.fsName);this.parent={fsName:path.dirname(this.fsName)};this.exists=fs.existsSync(this.fsName);}
    open(){try{this.text=fs.readFileSync(this.fsName,'utf8');return true;}catch{return false;}}
    read(){return this.text;}
    close(){}
  }
  const project=()=>({
    items:{addFolder:name=>({name}),addComp:(...args)=>new Comp(...args)},
    importFile(io){imports.push(io.file.fsName);return {name:io.file.name};},save(){},
  });
  const script=path.join(directory,'build_ae_project.jsx');
  const app={project:project(),newProject(){this.project=project();},beginUndoGroup(){},endUndoGroup(){}};
  const sandbox={File,ImportOptions:class {constructor(file){this.file=file;}canImportAs(){return true;}},
    ImportAsType:{FOOTAGE:'footage'},KeyframeInterpolationType:{LINEAR:1,HOLD:2},BlendingMode:{ADD:'add'},
    MarkerValue:class {constructor(comment){this.comment=comment;}},app,alert:m=>alerts.push(String(m)),confirm:()=>false,
    $:{fileName:script,global:{}}};
  vm.runInNewContext(fs.readFileSync(script,'utf8'),sandbox,{timeout:15000});
  return {builds,imports,alerts,stats:sandbox.$.global.__LETTER_RING_BUILD_STATS};
}

export async function compare(page,dir,timeline,snap,rendered){
  const comp=timeline.comps.find(c=>c.id===timeline.mainComp);
  const assets=Object.fromEntries(timeline.assets.filter(a=>/\.png$/.test(a.file)).map(a=>[a.id,`data:image/png;base64,${fs.readFileSync(path.join(dir,a.file)).toString('base64')}`]));
  const actual=rendered?`data:image/png;base64,${fs.readFileSync(rendered).toString('base64')}`:'';
  return page.evaluate(async ({comp,assets,snap,actual})=>{
    const load=url=>new Promise((ok,fail)=>{const i=new Image();i.onload=()=>ok(i);i.onerror=fail;i.src=url;});
    const sprites=new Map();
    if(!actual)await Promise.all(Object.entries(assets).map(async ([id,url])=>sprites.set(id,await load(url))));
    const c=Object.assign(document.createElement('canvas'),{width:comp.w,height:comp.h}),g=c.getContext('2d',{willReadFrequently:true});
    const prop=(p,t)=>{
      if(!p?.t)return p;
      let i=0;while(i+1<p.t.length&&p.t[i+1]<=t)i++;
      if(t<=p.t[0]||p.hold||i===p.t.length-1)return p.v[i];
      const u=(t-p.t[i])/(p.t[i+1]-p.t[i]),a=p.v[i],b=p.v[i+1];
      return Array.isArray(a)?a.map((x,n)=>x+(b[n]-x)*u):a+(b-a)*u;
    };
    if(actual)g.drawImage(await load(actual),0,0,c.width,c.height);
    else for(const layer of comp.layers){
      const img=sprites.get(layer.src.asset),p=layer.tr,t=snap.t;
      if(!img||t<layer.in||t>=layer.out)continue;
      const [x,y]=prop(p.position,t),[sx,sy]=prop(p.scale,t);
      g.save();g.translate(x,y);g.rotate(prop(p.rotation,t)*Math.PI/180);
      g.scale(sx/100,sy/100);g.globalAlpha=prop(p.opacity,t)/100;g.drawImage(img,-p.anchor[0],-p.anchor[1]);g.restore();
    }
    const result=g.getImageData(0,0,c.width,c.height).data;
    g.clearRect(0,0,c.width,c.height);g.drawImage(await load(snap.url),0,0,c.width,c.height);
    const expected=g.getImageData(0,0,c.width,c.height).data;
    let error=0,count=0;
    for(let k=0;k<result.length;k+=4)for(let i=0;i<3;i++){error+=(result[k+i]-expected[k+i])**2;count++;}
    return error?10*Math.log10(255*255*count/error):99;
  },{comp,assets,snap,actual});
}
