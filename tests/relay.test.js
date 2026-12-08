import {it,expect,vi} from 'vitest';
import {RelayClient} from '../src/net/relay.js';
class Socket{
 static instances=[];readyState=1;sent=[];
 constructor(url){this.url=url;Socket.instances.push(this)}
 send(raw){this.sent.push(JSON.parse(raw))}
 close(){this.onclose?.()}
}
it('joins after socket open and reuses its server token on reconnect',()=>{
 const timers={setTimeout:vi.fn(fn=>{timers.next=fn;return 1}),clearTimeout:vi.fn()},onStatus=vi.fn(),onMessage=vi.fn(),onError=vi.fn();
 const c=new RelayClient({WebSocketClass:Socket,timers,onStatus,onMessage,onError});
 c.connect('ws://test/ws',{roomId:'TEST',preferredNationId:'PRC'});let ws=Socket.instances.at(-1);expect(ws.sent).toHaveLength(0);ws.onopen();expect(ws.sent[0].type).toBe('JOIN_ROOM');
 ws.onmessage({data:JSON.stringify({type:'WELCOME',token:'server-token',history:[],room:{}})});expect(onStatus).toHaveBeenLastCalledWith('CONNECTED');
 ws.onclose();timers.next();ws=Socket.instances.at(-1);ws.onopen();expect(ws.sent[0].token).toBe('server-token');c.disconnect();expect(onStatus).toHaveBeenLastCalledWith('DISCONNECTED');
});
it('rejects disconnected sends and ignores stale socket callbacks',()=>{
 const status=vi.fn(),message=vi.fn();const c=new RelayClient({WebSocketClass:Socket,onStatus:status,onMessage:message,onError:vi.fn()});
 expect(()=>c.send({type:'SUBMIT_TURN'})).toThrow();c.connect('ws://test',{});const ws=Socket.instances.at(-1);c.disconnect();ws.onmessage({data:'{"type":"TURN_READY"}'});expect(message).not.toHaveBeenCalled();
});
