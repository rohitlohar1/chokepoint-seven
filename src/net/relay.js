// Rejoin on every socket open. A replay, rather than a host snapshot, restores state.
export class RelayClient {
  constructor({onMessage,onStatus,onError,WebSocketClass=WebSocket,timers=globalThis}) {
    Object.assign(this,{onMessage,onStatus,onError,WebSocketClass,timers});this.generation=0;this.retries=0;this.stopped=true;this.timer=null;
  }
  connect(url,join) {
    this.disconnect();this.url=url;this.join=join;this.stopped=false;this.open(++this.generation);
  }
  open(generation) {
    if(this.stopped||generation!==this.generation)return;
    this.onStatus('CONNECTING');
    const ws=new this.WebSocketClass(this.url);this.ws=ws;
    ws.onopen=()=>{if(generation!==this.generation)return;ws.send(JSON.stringify({...this.join,type:'JOIN_ROOM'}));};
    ws.onmessage=event=>{
      if(generation!==this.generation)return;
      let msg;try{msg=JSON.parse(String(event.data));}catch{this.onError('Relay sent an invalid message');return;}
      if(msg.type==='WELCOME') {
        if(typeof msg.token!=='string'||!Array.isArray(msg.history)||!msg.room){this.onError('Relay replay is incomplete');return;}
        this.join.token=msg.token;this.retries=0;this.onStatus('CONNECTED');
      }
      if(msg.type==='ERROR'){this.onError(msg.message||'Relay rejected the request');return;}
      Promise.resolve(this.onMessage(msg)).catch(e=>{this.onError(e.message||'Could not replay match');this.disconnect();});
    };
    ws.onerror=()=>this.onError('Relay connection failed; check that the relay is running');
    ws.onclose=()=>{
      if(generation!==this.generation)return;this.onStatus('DISCONNECTED');
      if(!this.stopped)this.timer=this.timers.setTimeout(()=>this.open(generation),Math.min(15000,500*2**Math.min(this.retries++,5)));
    };
  }
  send(message) {
    if(!this.ws||this.ws.readyState!==1)throw new Error('Relay is disconnected. Reconnect before locking orders.');
    this.ws.send(JSON.stringify(message));
  }
  disconnect() {
    this.stopped=true;this.generation++;if(this.timer!==null)this.timers.clearTimeout(this.timer);
    this.timer=null;const old=this.ws;this.ws=null;old?.close();this.onStatus('DISCONNECTED');
  }
}
