import {it,expect,vi} from 'vitest';
import {Engine as E} from '../src/game/engine.js';
import {createStorage,parseSave,validateState,MAX_SAVE_BYTES,SAVE_VERSION} from '../src/game/storage.js';
import {exportRules,applyExternalData} from '../src/game/data.js';
const state=()=>E.createInitialState(123,'PRC','Standard','SOLO');
const envelope=s=>({version:SAVE_VERSION,hash:E.computeStateHash(s),state:s,rules:exportRules()});
it('imports JSON and gzip exports and verifies their integrity',async()=>{
 const s=state(),text=JSON.stringify(envelope(s));
 expect((await parseSave(new Blob([text]))).state.hash).toBe(E.computeStateHash(s));
 const gz=await new Response(new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'))).blob();
 expect((await parseSave(gz)).state.seed).toBe(123);
 const e=envelope(s);e.state.turn=3;await expect(parseSave(new Blob([JSON.stringify(e)]))).rejects.toThrow('integrity');
});
it('rejects scripts, attribute injection, malformed state, and unknown versions',async()=>{
 for(const value of ['<img src=x onerror=alert(1)>','<svg onload=alert(1)>']){
  const s=state();s.blocs.PRC.name=value;await expect(parseSave(new Blob([JSON.stringify(envelope(s))]))).rejects.toThrow('unsafe');
 }
 expect(()=>validateState({phase:'CABLE'})).toThrow();const s=state();s.straits.malacca.status='INVALID';expect(()=>validateState(s)).toThrow();
 await expect(parseSave(new Blob(['{"version":13,"state":{}}']))).rejects.toThrow('version');
});
it('starts clean for new users with blocked storage or stale v13 autosaves without false error toasts',()=>{
 const notifyBlocked=vi.fn();
 const blocked=createStorage({storage:()=>{throw Error('SecurityError')},notify:notifyBlocked});
 expect(blocked.load()).toBeNull();
 expect(notifyBlocked).not.toHaveBeenCalled();

 const map=new Map([['chokepoint_v13_autosave','{"version":13,"state":{"legacy":true}}']]);
 const notifyLegacy=vi.fn();
 const fresh=createStorage({storage:()=>({getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)}),notify:notifyLegacy});
 expect(fresh.load()).toBeNull();
 expect(notifyLegacy).not.toHaveBeenCalled();
 expect(map.has('chokepoint_v13_autosave')).toBe(false);
});
it('limits both compressed inputs and expanded payloads',async()=>{
 await expect(parseSave(new Blob(['x'.repeat(MAX_SAVE_BYTES+1)]))).rejects.toThrow('limit');
 const gz=await new Response(new Blob(['x'.repeat(MAX_SAVE_BYTES+1)]).stream().pipeThrough(new CompressionStream('gzip'))).blob();
 await expect(parseSave(gz)).rejects.toThrow('limit');
});
it('preserves good saves when an import fails and reports unavailable storage',async()=>{
 const map=new Map(),notify=vi.fn();const storage=createStorage({storage:()=>({setItem:(k,v)=>map.set(k,v),getItem:k=>map.get(k)}),notify});
 expect(storage.save(state())).toBe(true);const original=[...map.values()][0];
 await expect(storage.importGzip(new Blob(['{"state":{}}']))).rejects.toThrow();expect([...map.values()][0]).toBe(original);expect(storage.load().state.seed).toBe(123);
 const broken=createStorage({storage:()=>{throw Error('QuotaExceededError')},notify});expect(broken.save(state())).toBe(false);expect(notify).toHaveBeenCalledWith(expect.stringContaining('not saved'));
});
it('validates custom data atomically without enabling HTML or executable behavior',()=>{
 const before=exportRules();const bad=structuredClone(before);bad.crises[0].title='<script>alert(1)</script>';
 expect(()=>applyExternalData(bad)).toThrow();expect(exportRules()).toEqual(before);
 bad.crises[0].title='Valid<br>title';bad.crises[0].options[0].c='red" onclick="alert(1)';expect(()=>applyExternalData(bad)).toThrow();
});
it('rejects corrupt resolution rows before they can poison autosave rendering',async()=>{
 let s=E.applyCableChoice(state(),'B');s=E.resolveTurn(s,{orders:['pact','escort'],straitId:'malacca',rivalId:'EAR',ult:false,stake:10,intent:'HONOUR'});
 for(const key of ['tiers','cascade','ministryBriefs','rivalLedger']){
  const bad=structuredClone(s);bad.lastResolution[key][0]=null;
  await expect(parseSave(new Blob([JSON.stringify(envelope(bad))]))).rejects.toThrow();
 }
});

it('reconstructs presentation attributes and preserves safe quoted narrative text',async()=>{
 const s=state();s.blocs.PRC.flag='red" onmouseover="alert(1)';s.blocs.PRC.name='x" onmouseover="alert(1)';s.turnCaptions=['A "quoted" dispatch'];
 const saved=await parseSave(new Blob([JSON.stringify(envelope(s))]));
 expect(saved.state.blocs.PRC.flag).not.toContain('onmouseover');expect(saved.state.blocs.PRC.name).toBe('Malacca Nusantara');expect(saved.state.turnCaptions[0]).toContain('"quoted"');
});
