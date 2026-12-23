import {CainActorSheet} from "../../../systems/cain/module/sheets/actor-sheet.mjs";
import {askRollOptions} from "./roll-dialog.mjs";
import {activateItemSearch,ownPicture} from "./item-search.mjs";
import {edit,openItem,registerNameSync,removeFrom,resolve,withOurWindow} from "./links.mjs";
import {biographyHtml,chatContent,toChat} from "./text.mjs";
import {ABILITIES,AGENDA_TYPES,BOLD,PLAIN,agendaContext,attachAgendaItem,createAgendaItem,registerAgendaHooks,removeAgenda} from "./agenda.mjs";
import {BLASPHEMIES,BLASPHEMY_TYPES,POWERS,attachBlasphemyItem,blasphemyContext,createBlasphemyItem,removeBlasphemy} from "./blasphemy.mjs";
import {AFFLICTIONS,MARKS,MARK_ABILITIES,SIN_TYPES,attachSinItem,clearMarks,createSinItem,evolveMark,removeMark,rollMark,rollResist,rollSin,sinContext} from "./sin.mjs";
import {BOND_TYPES,attachBond,bondAbilityToChat,bondContext,breakStricture,removeBond,setBondLevel,surviveMission,toggleActiveBond,useBondAbility} from "./bonds.mjs";
import {endSession,gainXp} from "./progress.mjs";
import {restDice,rollRest} from "./rest.mjs";
import {addTalisman,markTalisman,removeTalisman,renameTalisman,resizeTalisman,syncExecution,talismanContext,ensureExecution} from "./talismans.mjs";
import {usePsycheBurst} from "./burst-dialog.mjs";
import {registerItemWindow,showDetails} from "./item-window.mjs";
import {ItemLists} from "./item-list.mjs";
import {abilitiesPicker} from "./abilities.mjs";
const ID = "cain-castle";
// Actor fields whose ids the sheet's buttons may edit or remove.
const LINK_FIELDS = ["currentAgenda",PLAIN,BOLD,ABILITIES,BLASPHEMIES,POWERS,AFFLICTIONS,MARKS,MARK_ABILITIES];
const attachers = [[AGENDA_TYPES,attachAgendaItem],[BLASPHEMY_TYPES,attachBlasphemyItem],[SIN_TYPES,attachSinItem],[BOND_TYPES,attachBond]];
const attacherOf = type => attachers.find(([types])=>types.includes(type))?.[1];
const TEMPLATE = `modules/${ID}/templates/exorcist.hbs`;
const groups = [
  {id:"hooks", title:"Hooks", tracker:true, initial:3},
  {id:"afflictions", title:"Legacy affliction notes", legacy:true},
  {id:"sinMarks", title:"Legacy sin mark notes", legacy:true},
  {id:"talismans", title:"Legacy talisman notes", tracker:true, initial:4, legacy:true},
  {id:"blasphemies", title:"Legacy blasphemy notes", legacy:true, parentLabel:"Blasphemy", childLabel:"Power"},
  {id:"agendas", title:"Legacy agenda notes", legacy:true, parentLabel:"Agenda", childLabel:"Ability"},
  {id:"equipment", title:"Legacy equipment notes", legacy:true}
];
// The trackers on the left appear in this order, most important first.
const resourceDefs = [
  ["psycheBurst","Burst","burst",0,5], ["divineAgony","Divine Agony","agony",1,10],
  ["injuries","Injuries","wound",1,10], ["stress","Stress","paper",1,15],
  ["sinOverflow","Sin","eye",1,20], ["xp","XP","bar",4,10],
  ["advancements","Advances","chevron",0,4], ["kitPoints","Kit points","dot",0,10]
];
const vitalDefs = [["sex","Sex"],["height","Height"],["weight","Weight"],["hair","Hair"],["eyes","Eyes"]];
// v13+ namespaces these; v12 exposes them as globals.
const enrich = (html, options) => (foundry.applications?.ux?.TextEditor?.implementation ?? globalThis.TextEditor).enrichHTML(html ?? "", options);
const number = (v, fallback=0) => Number.isFinite(Number(v)) ? Math.trunc(Number(v)) : fallback;
const clamp = (v,min,max) => Math.min(max,Math.max(min,number(v,min)));
const pips = (value,max) => Array.from({length:clamp(max,0,60)},(_,i)=>({n:i+1,on:i<value}));
// The system has seven sin eyes, each with its own blink. An unmarked sin is a closed one.
const EYES = 7;
const eye = (i,on) => ({index:i%EYES,src:`systems/cain/assets/sheet/CAIN-eye-${on?`${i%EYES}-0`:"closed"}.png`});
const clone = v => foundry.utils.deepClone(v);
const roman = ["0","I","II","III","IV","V","VI","VII"];
const newRecord = (g) => ({id:foundry.utils.randomID(),name:"",description:"",...(g.tracker?{max:g.initial,value:0}:{}),...(g.childLabel?{children:[]}: {})});
function readRecords(actor, group) {const v=actor.getFlag(ID,group);return Array.isArray(v)?clone(v):[];}
function makeGroup(actor,id) {
  const g=groups.find(x=>x.id===id);
  return {...g,records:readRecords(actor,id).map(r=>({...r,segments:pips(r.value,r.max),full:g.tracker&&r.value>=r.max,group:id,legacy:g.legacy,tracker:g.tracker,childLabel:g.childLabel,children:(r.children??[]).map(c=>({...c,group:id,parent:r.id}))}))};
}
Hooks.once("init", () => {
  if(game.system.id!=="cain") return;
  try {
    if(!CainActorSheet || typeof CainActorSheet.prototype._performRoll!=="function") throw new Error("Compatible CAIN sheet / roller not found");
    // Use the core V1 listener wiring, not the original template-specific listeners.
    const coreSheet=Object.getPrototypeOf(CainActorSheet.prototype);
    class CastleExorcistSheet extends CainActorSheet {
      static get defaultOptions(){return foundry.utils.mergeObject(super.defaultOptions,{
        classes:["cain-castle","sheet","actor"],width:960,height:800,resizable:true,
        tabs:[{navSelector:".castle-tabs",contentSelector:".castle-body",initial:"overview"}],
        dragDrop:[{dragSelector:"[data-item-id]",dropSelector:null}]
      });}
      get template(){return TEMPLATE;}
      _getHeaderButtons(){
        const buttons=coreSheet._getHeaderButtons.call(this);
        if(!game.user.isGM)return buttons;
        const look=()=>this.actor.system.hideFromTracker?["fas fa-eye","Show in Agony tracker"]:["fas fa-eye-slash","Hide from Agony tracker"];
        const [icon,label]=look();
        buttons.unshift({class:"castle-tracker-toggle",icon,label,onclick:async ev=>{
          const button=ev.currentTarget;
          await this.actor.update({"system.hideFromTracker":!this.actor.system.hideFromTracker});
          ui.pathosTracker?.render({force:true});
          // Rendering the sheet leaves its header alone.
          const [icon,label]=look();
          button.innerHTML=`<i class="${icon}"></i> ${label}`;
        }});
        return buttons;
      }
      async close(...args){
        this._castleLists?.close();
        return super.close(...args);
      }
      _castleSaveScroll(root){
        this._castleScroll = {};
        for(const selector of ['.castle-rail','.castle-body']){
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
      // Foundry drops a render requested while another is running, which would leave old data on
      // the sheet. Remember the request and render once more when the current one is done.
      _render(force,options){
        if(this._castleRendering){
          this._castleNextRender={force:force||this._castleNextRender?.force,options:{...this._castleNextRender?.options,...options}};
          return this._castleRendering;
        }
        const run=async()=>{
          try{
            for(let next={force,options};next;){
              this._castleNextRender=null;
              // Rendering replaces the DOM, so store the text of an open editor first or it is lost.
              await this._castleStoreOpenEditors();
              await super._render(next.force,next.options);
              next=this._castleNextRender;
            }
          }finally{this._castleRendering=this._castleNextRender=null;}
        };
        return this._castleRendering=run();
      }
      // Saving one field re-renders the sheet while the user may already be typing in the next.
      // Carry that field's text and caret over to the new DOM.
      _replaceHTML(element,html,...args){
        const old=document.activeElement;
        const typing=old?.name && old.matches("input:not([type=checkbox]),textarea") && element[0]?.contains(old) && old.value!==old.defaultValue;
        super._replaceHTML(element,html,...args);
        if(!typing)return;
        const field=[...this.element[0].querySelectorAll(old.tagName)].find(el=>el.name===old.name);
        if(!field)return;
        field.value=old.value;
        field.focus();
        if(old.selectionStart!=null)field.setSelectionRange(old.selectionStart,old.selectionEnd);
        // The browser sees no edit in a pre-filled field, so report the change on leaving it.
        let reported=false;
        field.addEventListener("change",()=>{reported=true;},{once:true});
        field.addEventListener("blur",()=>{if(!reported && field.isConnected)field.dispatchEvent(new Event("change",{bubbles:true}));},{once:true});
      }
      async activateEditor(name,options={},initialContent=""){
        if(name!=="system.biography")return super.activateEditor(name,options,initialContent);
        this._castleUnedited=undefined;
        const editor=await super.activateEditor(name,options,biographyHtml(this.actor.system.biography));
        const doc=this.editors[name]?.instance?.view?.state?.doc;
        // To tell real edits from the conversion above.
        if(doc)this._castleUnedited=(foundry.prosemirror??globalThis.ProseMirror).dom.serializeString(doc.content);
        return editor;
      }
      async _castleStoreOpenEditors(){
        if(!this.isEditable)return;
        const prosemirror=foundry.prosemirror ?? globalThis.ProseMirror;
        const changes={};
        for(const editor of Object.values(this.editors??{})){
          const doc=editor.active && editor.instance?.view?.state?.doc;
          if(!doc)continue;
          const html=prosemirror.dom.serializeString(doc.content);
          if(html!==this._castleUnedited && html!==foundry.utils.getProperty(this.actor,editor.target))changes[editor.target]=html;
        }
        if(!foundry.utils.isEmpty(changes))await this.actor.update(changes,{render:false});
      }
      // Called for drops and for search picks. Other types have no list on this sheet yet, and
      // the core handler would embed them where nobody can see or remove them.
      async _onDropItemCreate(itemData,event){
        const data=itemData instanceof Array?itemData:[itemData];
        const supported=data.filter(d=>d.type==="item"),linked=data.filter(d=>attacherOf(d.type));
        if(supported.length+linked.length<data.length)ui.notifications.warn("This sheet has no place for some of these items. Bond abilities come with their bond.");
        for(const d of linked)await attacherOf(d.type)(this.actor,d);
        const last=this._castleLastSort();
        return supported.length?super._onDropItemCreate(supported.map((d,i)=>({...withOurWindow(d),sort:last+(i+1)*CONST.SORT_INTEGER_DENSITY})),event):[];
      }
      // New items go to the end. With tied sort values, drag reordering lands in the wrong place.
      _castleLastSort(){return Math.max(0,...this.actor.items.map(i=>i.sort));}
      async _castleRoll(skill){
        if(skill!=="psyche"&&!this.actor.system.skills[skill])return;
        const o=await askRollOptions(this.actor,skill);
        if(!o)return;
        if(o.burst){
          // Read it again: it may have been spent while the dialog was open.
          const bursts=number(this.actor.system.psycheBurst.value);
          if(bursts<1){ui.notifications.warn("No psyche bursts left. Nothing was rolled.");return;}
          await this.actor.update({"system.psycheBurst.value":bursts-1});
        }
        await this._performRoll(skill,o.agony,o.teamwork,o.setup,o.hard,o.extra+(o.burst?1:0));
      }
      // The system lists the missions an exorcist must survive for each CAT, with "X" where none apply.
      _castleCatLabel(label,value){
        const missions=this.sheetConstants?.CATSessionNumbers?.[value];
        return Number.isFinite(Number(missions??NaN))?`${label} (${missions} ${missions==="1"?"mission":"missions"})`:label;
      }
      // Only marks added or removed since the last render are animated, one after another.
      _castleChanges(key,value,segments){
        const seen=this._castleSeen??={},before=seen[key]??value;
        for(const segment of segments){
          if(segment.on&&segment.n>before)Object.assign(segment,{change:"is-fresh",order:segment.n-before});
          else if(!segment.on&&segment.n<=before)Object.assign(segment,{change:"is-gone",order:before-segment.n+1});
        }
        seen[key]=value;
        return segments;
      }
      async getData(){
        const ctx=await coreSheet.getData.call(this);
        const s=this.actor.system;
        const resources=resourceDefs.filter(([key])=>s[key] && typeof s[key]==="object" && Number.isFinite(Number(s[key].max))).map(([key,label,kind,min,cap])=>{
          const max=number(s[key].max);const value=number(s[key].value);
          const segments=pips(value,max);
          // As on the vanilla sheet, each sheet starts at a random eye.
          if(kind==="eye")for(const segment of segments)segment.eye=eye(segment.n+(this.sheetConstants?.SINVisualOffset??0),segment.on);
          return {key,label,kind,min,cap,max,value,segments:this._castleChanges(key,value,segments)};
        });
        const skills=Object.entries(s.skills??{}).map(([key,v])=>({key,label:game.i18n.localize(`CAIN.Skill.${key}.long`),tooltip:game.i18n.localize(`CAIN.Skill.${key}.description`),value:number(v.value),segments:this._castleChanges(`skill-${key}`,number(v.value),pips(v.value,4)),max:4}));
        const enrichedBiography=await enrich(biographyHtml(s.biography),{secrets:this.actor.isOwner,rollData:this.actor.getRollData(),relativeTo:this.actor});
        const hooks=makeGroup(this.actor,"hooks"),talismans=talismanContext(this.actor);
        for(const hook of hooks.records)this._castleChanges(`hook-${hook.id}`,number(hook.value),hook.segments);
        for(const talisman of talismans)this._castleChanges(`talisman-${talisman.index}-${talisman.name}`,talisman.value,talisman.segments);
        return {...ctx,actor:this.actor,system:s,editable:this.isEditable,enrichedBiography,
          // The CAIN character schema has no appearance field, so it lives in a module flag.
          appearance:this.actor.getFlag(ID,"appearance")??"",vitals:vitalDefs.map(([key,label])=>({key,label,value:s[key]})),
          editMode:!!this._castleEdit,skills,psyche:s.psyche,resources:resources.filter(r=>!["xp","advancements","kitPoints"].includes(r.key)),
          advancement:resources.filter(r=>["xp","advancements"].includes(r.key)),kit:resources.filter(r=>r.key==="kitPoints"),
          cat:roman[number(s.CATLEVEL?.value)]??s.CATLEVEL?.value,
          cats:roman.map((label,value)=>({label:this._castleCatLabel(label,value),value,on:number(s.CATLEVEL?.value)===value})),
          hooks,talismans,talismanNotes:makeGroup(this.actor,"talismans"),
          rest:{dice:Math.max(0,restDice(this.actor)),modifier:s.restDiceModifier},
          blasphemy:await blasphemyContext(this.actor),bursts:number(s.psycheBurst.value),blasphemies:makeGroup(this.actor,"blasphemies"),
          sin:await sinContext(this.actor,this._castleToggled??=new Set()),afflictionNotes:makeGroup(this.actor,"afflictions"),sinMarkNotes:makeGroup(this.actor,"sinMarks"),sinMarkCount:s.sinMarks.length,
          bonds:await bondContext(this.actor),
          agenda:await agendaContext(this.actor),agendas:makeGroup(this.actor,"agendas"),equipment:makeGroup(this.actor,"equipment"),
          gearPictures:this.actor.items.some(i=>i.type==="item"&&ownPicture(i)),
          gear:this.actor.items.filter(i=>i.type==="item").sort((a,b)=>a.sort-b.sort).map(i=>({id:i.id,name:i.name,img:ownPicture(i),
            type:i.system.type,scrip:i.system.scripValue,kit:i.system.kitPoint,quantity:i.system.quantity>1?i.system.quantity:null}))
        };
      }
      activateListeners(html){
        coreSheet.activateListeners.call(this,html);
        // Viewing an item needs no edit rights on the character.
        html.on("click","[data-item-open]",ev=>{ev.preventDefault();const item=this.actor.items.get(ev.currentTarget.dataset.itemOpen);if(item)openItem(item);});
        this._castleLists??=new ItemLists(this);
        this._castleLists.activate(html[0],{abilities:abilitiesPicker(this.actor,item=>this._onDropItemCreate(item.toObject()))});
        if(!this.isEditable)return;
        // Does nothing when the character has it. Otherwise the save renders the sheet again.
        ensureExecution(this.actor).catch(e=>console.error(`${ID} | Could not add the Execution talisman`,e));
        const root=html[0];
        this._castleRestoreScroll(html);
        const guarded=fn=>async ev=>{try{this._castleSaveScroll(root);await fn(ev);}catch(e){console.error(`${ID} |`,e);ui.notifications.error(`CASTLE: ${e.message}`);}};
        const act=(selector,fn)=>html.on("click",selector,guarded(async ev=>{ev.preventDefault();if(!this.actor.isOwner)return;await fn(ev.currentTarget,ev);}));
        const change=(selector,fn)=>html.on("change",selector,guarded(async ev=>{if(!this.actor.isOwner)return;await fn(ev.currentTarget,ev);}));
        act("[data-edit-toggle]",async()=>{this._castleEdit=!this._castleEdit;this.render(false);});
        change("[data-cat]",async el=>this.actor.update({"system.CATLEVEL.value":clamp(el.value,0,roman.length-1)}));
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
        act("[data-xp-gain]",()=>gainXp(this.actor));
        act("[data-session-end]",()=>endSession(this.actor));
        act("[data-rest-roll]",()=>rollRest(this.actor));
        change("[data-rest-modifier]",el=>this.actor.update({"system.restDiceModifier":clamp(el.value,-3,3)}));
        act("[data-talisman-add]",()=>{this._castleEdit=true;return addTalisman(this.actor);});
        act("[data-talisman-remove]",el=>removeTalisman(this.actor,number(el.dataset.talismanRemove)));
        act("[data-talisman-mark]",el=>markTalisman(this.actor,number(el.dataset.talismanMark),1));
        html.on("contextmenu","[data-talisman-mark]",guarded(async ev=>{ev.preventDefault();if(this.actor.isOwner)await markTalisman(this.actor,number(ev.currentTarget.dataset.talismanMark),-1);}));
        change("[data-talisman-name]",el=>renameTalisman(this.actor,number(el.dataset.talismanName),el.value));
        change("[data-talisman-max]",el=>resizeTalisman(this.actor,number(el.dataset.talismanMax),el.value));
        act("[data-skill-pip]",async el=>{
          const key=el.dataset.skillPip;if(!this.actor.system.skills[key])return;
          const n=number(el.dataset.n);const current=number(this.actor.system.skills[key].value);
          await this.actor.update({[`system.skills.${key}.value`]:n===current?n-1:n});
        });
        act("[data-roll-skill]",el=>this._castleRoll(el.dataset.rollSkill));
        activateItemSearch(root,{
          onPick:item=>guarded(()=>this._onDropItemCreate(item.toObject()))(),
          detail:item=>item.type==="item"?`${item.system.type} / ${item.system.kitPoint} KP / ${item.system.scripValue} scrip`:""
        });
        for(const entry of root.querySelectorAll("details[data-entry]"))entry.addEventListener("toggle",()=>{
          // Remember only what differs from how the entry starts out.
          if(entry.open===(entry.dataset.start==="open"))this._castleToggled.delete(entry.dataset.entry);else this._castleToggled.add(entry.dataset.entry);
        });
        const link=(selector,fn)=>act(selector,async el=>{if(LINK_FIELDS.includes(el.dataset.field))await fn(el.dataset.field,el.dataset.link);});
        link("[data-link-edit]",(field,id)=>edit(this.actor,field,id));
        act("[data-link-details]",async el=>{const item=resolve(this.actor,el.dataset.linkDetails);if(item)showDetails(this.actor,item);});
        link("[data-link-remove]",(field,id)=>removeFrom(this.actor,field,id));
        link("[data-link-chat]",async(field,id)=>{
          const item=resolve(this.actor,id);
          if(item)await toChat(this.actor,chatContent(this.actor,item));
        });
        act("[data-agenda-remove]",()=>removeAgenda(this.actor));
        act("[data-blasphemy-remove]",el=>removeBlasphemy(this.actor,el.dataset.blasphemyRemove));
        act("[data-bond-pip]",async el=>{
          if(!this._castleEdit)return;
          const id=el.dataset.bond,n=number(el.dataset.bondPip),bond=this.actor.system.bonds.find(b=>b.bondId===id);
          if(bond)await setBondLevel(this.actor,id,n===bond.currentLevel?n-1:n);
        });
        act("[data-bond-remove]",el=>removeBond(this.actor,el.dataset.bondRemove));
        act("[data-bond-active]",el=>toggleActiveBond(this.actor,el.dataset.bondActive));
        act("[data-bond-survived]",el=>surviveMission(this.actor,el.dataset.bondSurvived));
        act("[data-bond-break]",()=>breakStricture(this.actor));
        act("[data-bond-chat]",el=>bondAbilityToChat(this.actor,el.dataset.bondChat));
        act("[data-bond-use]",el=>useBondAbility(this.actor,el.dataset.bondUse));
        act("[data-mark-remove]",el=>removeMark(this.actor,el.dataset.markRemove));
        act("[data-mark-evolve]",el=>evolveMark(this.actor,el.dataset.markEvolve));
        act("[data-mark-roll]",()=>rollMark(this.actor));
        act("[data-mark-clear]",()=>clearMarks(this.actor));
        act("[data-sin-roll]",()=>rollSin(this.actor));
        act("[data-sin-resist]",()=>rollResist(this.actor));
        act("[data-create]",el=>{
          const type=el.dataset.create;
          if(AGENDA_TYPES.includes(type))return createAgendaItem(this.actor,type);
          return (SIN_TYPES.includes(type)?createSinItem:createBlasphemyItem)(this.actor,type,el.dataset.parent);
        });
        act("[data-add]",async el=>{const item=resolve(this.actor,el.dataset.add);if(item)await this._onDropItemCreate(item.toObject());});
        act("[data-use-burst]",el=>usePsycheBurst(this.actor,el.dataset.useBurst));
        act("[data-item-create]",async el=>{
          const [item]=await this.actor.createEmbeddedDocuments("Item",[withOurWindow({name:"New item",type:el.dataset.itemCreate,sort:this._castleLastSort()+CONST.SORT_INTEGER_DENSITY})]);
          if(item)await openItem(item);
        });
        act("[data-item-chat]",async el=>{const item=this.actor.items.get(el.dataset.itemChat);if(item)await toChat(this.actor,chatContent(this.actor,item));});
        act("[data-item-delete]",async el=>{await this.actor.items.get(el.dataset.itemDelete)?.deleteDialog();});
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
    registerItemWindow();
    registerNameSync();
    registerAgendaHooks();
    // Only for characters on our sheet: on the vanilla sheet the two stay separate, as the system has them.
    Hooks.on("preUpdateActor",(actor,changes)=>{
      if(actor.type==="character" && (changes.system?.stress||changes.system?.talismans) && actor.sheet instanceof CastleExorcistSheet)syncExecution(actor,changes);
    });
    console.info(`${ID} | Registered CASTLE character sheet`);
  } catch(e){console.error(`${ID} | Registration failed`,e);Hooks.once("ready",()=>ui.notifications.error(`CASTLE could not register: ${e.message}`));}
});
