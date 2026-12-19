import {CainActorSheet} from "../../../systems/cain/module/sheets/actor-sheet.mjs";
const ID = "cain-castle";
const TEMPLATE = `modules/${ID}/templates/exorcist.hbs`;
const groups = [
  {id:"hooks", title:"Hooks", tracker:true, initial:3},
  {id:"afflictions", title:"Afflictions"},
  {id:"sinMarks", title:"Sin marks"},
  {id:"talismans", title:"Talismans", tracker:true, initial:4},
  {id:"blasphemies", title:"Blasphemies", parentLabel:"Blasphemy", childLabel:"Power"},
  {id:"agendas", title:"Agendas", parentLabel:"Agenda", childLabel:"Ability"},
  {id:"equipment", title:"Kit and items"}
];
const resourceDefs = [
  ["psycheBurst","Burst","dot",0,5], ["stress","Execution","strike",1,15],
  ["injuries","Injuries","dot",1,10], ["sinOverflow","Sin","strike",1,20],
  ["divineAgony","Pathos","star",1,10], ["xp","XP","dot",4,10],
  ["advancements","Advances","dot",0,4], ["kitPoints","Kit points","dot",0,10]
];
const number = (v, fallback=0) => Number.isFinite(Number(v)) ? Math.trunc(Number(v)) : fallback;
const clamp = (v,min,max) => Math.min(max,Math.max(min,number(v,min)));
const pips = (value,max) => Array.from({length:clamp(max,0,60)},(_,i)=>({n:i+1,on:i<value}));
const clone = v => foundry.utils.deepClone(v);
const roman = ["0","I","II","III","IV","V","VI","VII"];
const newRecord = (g) => ({id:foundry.utils.randomID(),name:"",description:"",...(g.tracker?{max:g.initial,value:0}:{}),...(g.childLabel?{children:[]}: {})});
function readRecords(actor, group) {const v=actor.getFlag(ID,group);return Array.isArray(v)?clone(v):[];}
function makeGroup(actor,id) {
  const g=groups.find(x=>x.id===id);
  return {...g,records:readRecords(actor,id).map(r=>({...r,segments:pips(r.value,r.max),group:id,tracker:g.tracker,childLabel:g.childLabel,children:(r.children??[]).map(c=>({...c,group:id,parent:r.id}))}))};
}
Hooks.once("init", () => {
  if(game.system.id!=="cain") return;
  try {
    if(!CainActorSheet || typeof CainActorSheet.prototype._performRoll!=="function") throw new Error("Compatible CAIN sheet / roller not found");
    // Use the core V1 listener wiring, not the original template-specific listeners.
    const coreSheet=Object.getPrototypeOf(CainActorSheet.prototype);
    class CastleExorcistSheet extends CainActorSheet {
      static get defaultOptions(){return foundry.utils.mergeObject(super.defaultOptions,{
        classes:["cain-castle","sheet","actor"],width:880,height:800,resizable:true,
        tabs:[{navSelector:".castle-tabs",contentSelector:".castle-body",initial:"overview"}]
      });}
      get template(){return TEMPLATE;}
      _getHeaderButtons(){return coreSheet._getHeaderButtons.call(this);}
      _castleSaveScroll(root){
        this._castleScroll = {};
        for(const selector of ['.castle-form','.castle-body']){
          const el=root?.matches?.(selector)?root:root?.querySelector?.(selector);
          if(el)this._castleScroll[selector]=el.scrollTop;
        }
      }
      _castleRestoreScroll(html){
        const root=html?.[0];
        const positions={...this._castleScroll};
        requestAnimationFrame(()=>{
          for(const [selector,top] of Object.entries(positions)){
            const el=root?.matches?.(selector)?root:root?.querySelector?.(selector);
            if(el?.isConnected)el.scrollTop=top;
          }
        });
      }
      async getData(){
        const ctx=await coreSheet.getData.call(this);
        const s=this.actor.system;
        const resources=resourceDefs.filter(([key])=>s[key] && typeof s[key]==="object" && Number.isFinite(Number(s[key].max))).map(([key,label,kind,min,cap])=>{
          const max=number(s[key].max);const value=number(s[key].value);
          return {key,label,kind,min,cap,max,value,segments:pips(value,max)};
        });
        const skills=Object.entries(s.skills??{}).map(([key,v])=>({key,label:game.i18n.localize(`CAIN.Skill.${key}.long`),value:number(v.value),segments:pips(v.value,Math.max(3,number(v.value))),max:4}));
        return {...ctx,actor:this.actor,system:s,editable:this.isEditable,
          editMode:!!this._castleEdit,skills,psyche:s.psyche,resources:resources.filter(r=>!["xp","advancements","kitPoints"].includes(r.key)),
          advancement:resources.filter(r=>["xp","advancements"].includes(r.key)),kit:resources.filter(r=>r.key==="kitPoints"),
          cats:roman.map((label,value)=>({label,value,on:number(s.CATLEVEL?.value)===value})),
          overviewGroups:["hooks","afflictions","sinMarks","talismans"].map(id=>makeGroup(this.actor,id)),
          blasphemies:makeGroup(this.actor,"blasphemies"),agendas:makeGroup(this.actor,"agendas"),equipment:makeGroup(this.actor,"equipment"),
          nativeItems:this.actor.items.filter(i=>i.type==="item").map(i=>({id:i.id,name:i.name})),
          selectedSkill:this._castleSkill??skills[0]?.key,rollOptions:[...skills,{key:"psyche",label:"Psyche"}].map(x=>({...x,selected:x.key===(this._castleSkill??skills[0]?.key)}))
        };
      }
      activateListeners(html){
        coreSheet.activateListeners.call(this,html);
        if(!this.isEditable)return;
        const root=html[0];
        this._castleRestoreScroll(html);
        const guarded=fn=>async ev=>{try{this._castleSaveScroll(root);await fn(ev);}catch(e){console.error(`${ID} |`,e);ui.notifications.error(`CASTLE: ${e.message}`);}};
        const act=(selector,fn)=>html.on("click",selector,guarded(async ev=>{ev.preventDefault();if(!this.actor.isOwner)return;await fn(ev.currentTarget,ev);}));
        const change=(selector,fn)=>html.on("change",selector,guarded(async ev=>{if(!this.actor.isOwner)return;await fn(ev.currentTarget,ev);}));
        act("[data-edit-toggle]",async()=>{this._castleEdit=!this._castleEdit;this.render(false);});
        act("[data-cat]",async el=>this.actor.update({"system.CATLEVEL.value":number(el.dataset.cat)}));
        act("[data-resource-pip]",async el=>{
          const key=el.dataset.resourcePip;if(!resourceDefs.some(r=>r[0]===key))return;
          const n=number(el.dataset.n),current=number(this.actor.system[key].value);
          await this.actor.update({[`system.${key}.value`]:n===current?n-1:n});
        });
        change("[data-resource-max]",async el=>{
          const key=el.dataset.resourceMax,def=resourceDefs.find(r=>r[0]===key);if(!def)return;
          const max=clamp(el.value,def[3],def[4]);const value=Math.min(max,number(this.actor.system[key].value));
          await this.actor.update({[`system.${key}.max`]:max,[`system.${key}.value`]:value});
        });
        act("[data-skill-pip]",async el=>{
          const key=el.dataset.skillPip;if(!this.actor.system.skills[key])return;
          const n=number(el.dataset.n);const current=number(this.actor.system.skills[key].value);
          await this.actor.update({[`system.skills.${key}.value`]:n===current?n-1:n});
        });
        // Select a skill by clicking its name, then use the original system roll implementation.
        act("[data-select-skill]",async el=>{const select=root.querySelector("[data-roll-skill]");select.value=el.dataset.selectSkill;this._castleSkill=select.value;select.focus();});
        change("[data-roll-skill]",async el=>{this._castleSkill=el.value;});
        act("[data-castle-roll]",async()=>{
          const skill=root.querySelector("[data-roll-skill]").value;
          if(skill!=="psyche"&&!this.actor.system.skills[skill])return;
          const checked=k=>root.querySelector(`[data-roll-option="${k}"]`).checked;
          await this._performRoll(skill,checked("pathos"),checked("teamwork"),checked("setup"),checked("hard"),clamp(root.querySelector("[data-roll-extra]").value,0,30));
        });
        act("[data-native-item]",async el=>this.actor.items.get(el.dataset.nativeItem)?.sheet.render(true));
        const mutate=async(el,fn)=>{const group=el.dataset.group;if(!groups.some(g=>g.id===group))return;const list=readRecords(this.actor,group);await fn(list,groups.find(g=>g.id===group));if(el.dataset.recordField && el.dataset.recordField!=="max" || el.dataset.childField){await this.actor.update({[`flags.${ID}.${group}`]:list},{render:false});}else{await this.actor.setFlag(ID,group,list);}};
        act("[data-record-add]",el=>{this._castleEdit=true;return mutate(el,(list,g)=>list.push(newRecord(g)));});
        act("[data-record-remove]",el=>mutate(el,list=>{const i=list.findIndex(r=>r.id===el.dataset.recordRemove);if(i>=0)list.splice(i,1);}));
        change("[data-record-field]",el=>mutate(el,list=>{
          const r=list.find(r=>r.id===el.dataset.id);if(!r)return;
          if(el.dataset.recordField==="max"){r.max=clamp(el.value,1,60);r.value=Math.min(r.value,r.max);}
          else if(["name","description"].includes(el.dataset.recordField))r[el.dataset.recordField]=el.value;
        }));
        act("[data-record-pip]",el=>mutate(el,list=>{const r=list.find(r=>r.id===el.dataset.id);if(!r)return;const n=clamp(el.dataset.recordPip,1,r.max);r.value=r.value===n?n-1:n;}));
        act("[data-child-add]",el=>{this._castleEdit=true;return mutate(el,list=>{const r=list.find(r=>r.id===el.dataset.childAdd);if(r)(r.children??=[]).push({id:foundry.utils.randomID(),name:"",description:""});});});
        act("[data-child-remove]",el=>mutate(el,list=>{const r=list.find(r=>r.id===el.dataset.parent);if(r)r.children=r.children.filter(c=>c.id!==el.dataset.childRemove);}));
        change("[data-child-field]",el=>mutate(el,list=>{const r=list.find(r=>r.id===el.dataset.parent);const c=r?.children?.find(c=>c.id===el.dataset.id);if(c&&["name","description"].includes(el.dataset.childField))c[el.dataset.childField]=el.value;}));
      }
    }
    const registry=foundry.documents?.collections?.Actors ?? globalThis.Actors;
    const options={types:["character"],makeDefault:false,label:"CAIN: CASTLE (Experimental)"};
    registry.registerSheet(ID,CastleExorcistSheet,options);
    console.info(`${ID} | Registered CASTLE character sheet`);
  } catch(e){console.error(`${ID} | Registration failed`,e);Hooks.once("ready",()=>ui.notifications.error(`CASTLE could not register: ${e.message}`));}
});
