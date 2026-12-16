let browserClient;
async function supabaseClient(url,key) {
  if(!url||!key)throw new Error('Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in the frontend environment.');
  const {createClient}=await import('@supabase/supabase-js');
  browserClient ||= createClient(url,key);
  return browserClient;
}

// Supabase sends revision notifications only. Replay always comes from the API,
// so a missed notification, reconnect, or retried HTTP request cannot lose a turn.
export class RelayClient {
  constructor({onMessage,onStatus,onError,supabase,supabaseURL,supabaseKey,captchaSiteKey,
    fetcher=(...args)=>globalThis.fetch(...args),timers=globalThis,sessionId=()=>crypto.randomUUID()}) {
    Object.assign(this,{onMessage,onStatus,onError,fetcher,timers,sessionId,captchaSiteKey,supabase,supabaseURL,supabaseKey});
    this.generation=0;this.stopped=true;this.queue=Promise.resolve();
    this.leaveOnPageHide=()=>this.leaveRoom();
  }
  prepare(url,join) {
    this.disconnect();
    const base=new URL(url,globalThis.location?.href);
    if(!['http:','https:'].includes(base.protocol))throw new Error('VITE_RELAY_URL must be the Go API HTTPS URL.');
    if(base.protocol!=='https:'&&!['localhost','127.0.0.1','[::1]'].includes(base.hostname))throw new Error('Secure relay required');
    this.url=new URL('/room',base).href;
    this.join={...join};this.session=this.sessionId();this.stopped=false;
    this.historyLength=0;this.chatCursor=0;this.revision=0;this.retries=0;this.ready=false;this.welcomed=false;this.leaveSent=false;
    this.controller=new AbortController();this.queue=Promise.resolve();
  }
  async authenticate(generation) {
    this.supabase ||= await supabaseClient(this.supabaseURL,this.supabaseKey);
    if(!this.active(generation))return;
    let {data,error}=await this.supabase.auth.getSession();
    if(error)throw error;
    if(!data.session) {
      const captchaToken=this.captchaSiteKey?await turnstileToken(this.captchaSiteKey,this.controller.signal):undefined;
      ({data,error}=await this.supabase.auth.signInAnonymously({options:{captchaToken}}));
      if(error)throw error;
    }
    if(!this.active(generation))return;
    this.userToken=data.session.access_token;
  }
  async preview(url,roomId,type='PREVIEW_ROOM',nationId) {
    this.prepare(url,{roomId});
    const generation=this.generation;
    try {
      await this.authenticate(generation);
      if(this.active(generation))return await this.request({type,nationId},generation);
    } finally {
      if(this.active(generation))this.disconnect();
    }
  }
  connect(url,join) {
    this.prepare(url,join);
    globalThis.addEventListener?.('pagehide',this.leaveOnPageHide);
    const generation=this.generation;
    this.onStatus('CONNECTING');
    this.enqueue(async()=>{
      await this.authenticate(generation);
      if(!this.active(generation))return;
      await this.welcome(generation);
      if(!this.active(generation))return;
      this.channel=this.supabase.channel(`room:${this.join.roomId}:${this.session}`)
        .on('postgres_changes',{event:'*',schema:'public',table:'relay_updates',filter:`room_id=eq.${this.join.roomId}`},()=>this.sync())
        .subscribe(status=>{
          if(!this.active(generation))return;
          if(status==='SUBSCRIBED')this.sync(); // Close the join/subscription race.
          if(status==='CHANNEL_ERROR'||status==='TIMED_OUT')this.onError('Live updates interrupted; the room will refresh automatically.');
        });
      this.scheduleHeartbeat(generation);
    },generation);
  }
  active(generation){return !this.stopped&&generation===this.generation;}
  enqueue(operation,generation=this.generation) {
    const run=this.queue.then(async()=>{if(this.active(generation))await operation();});
    this.queue=run.catch(error=>{if(this.active(generation))this.failed(error,generation);});
    return this.queue;
  }
  async request(message,generation=this.generation) {
    const {data,error}=await this.supabase.auth.getSession();
    if(error)throw error;
    if(!data.session)throw Object.assign(new Error('Your sign-in expired; reconnect.'),{status:401});
    this.userToken=data.session.access_token;
    const response=await this.fetcher(this.url,{
      method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${this.userToken}`},
      body:JSON.stringify({roomId:this.join.roomId,token:this.join.token||'',sessionId:this.session,since:this.historyLength,chatSince:this.chatCursor,...message}),
      signal:AbortSignal.any([this.controller.signal,AbortSignal.timeout(20000)]),
    });
    if(!this.active(generation))return null;
    let result;
    try{result=await response.json();}catch{throw new Error('Relay returned an invalid response');}
    if(!response.ok)throw Object.assign(new Error(result.message||'Relay rejected the request'),{status:response.status,code:result.code});
    this.leaveSent=false;
    return result;
  }
  async emit(message) {
    try{await this.onMessage(message);}catch(error){error.fatal=true;throw error;}
  }
  async welcome(generation) {
    const result=await this.request({...this.join,type:'JOIN_ROOM',since:0},generation);
    if(!result||!this.active(generation))return;
    if(result.type!=='WELCOME'||typeof result.token!=='string'||!Array.isArray(result.history)||!result.room)throw new Error('Relay replay is incomplete');
    this.join.token=result.token;this.historyLength=result.history.length;this.revision=result.revision;
    this.chatCursor=result.chatCursor??0;
    this.ready=true;this.retries=0;this.onStatus('CONNECTED');
    await this.emit(result);
    this.welcomed=true;
  }
  async receive(result,generation=this.generation) {
    if(!result||!this.active(generation))return;
    if(!Array.isArray(result.history)||result.historyFrom!==this.historyLength||!result.room||result.revision<this.revision)throw new Error('Relay replay is incomplete; reconnect.');
    this.ready=true;
    result.room.receipt=result.receipt;
    result.room.acceptedAt=result.acceptedAt;
    // Initialize a match before replaying if the start notification was missed.
    await this.emit(result.room);
    for(const entry of result.history) {
      if(!this.active(generation))return;
      this.historyLength++;
      await this.emit({type:'TURN_READY',entry});
    }
    const chat=result.chat??[], cursor=result.chatCursor??this.chatCursor;
    if(!Array.isArray(chat)||!Number.isSafeInteger(cursor)||cursor<this.chatCursor||chat.some(m=>!Number.isSafeInteger(m.sequence)||m.sequence>cursor))throw new Error('Room chat history is incomplete; reconnect.');
    const fresh=chat.filter(m=>m.sequence>this.chatCursor);
    if(fresh.length)await this.emit({type:'ROOM_CHAT',messages:fresh});
    this.chatCursor=cursor;
    this.revision=result.revision;
    if(this.active(generation)) {
      if(Array.isArray(result.covertView))await this.emit({type:'COVERT_VIEW',ops:result.covertView});
      await this.emit(result.room);
      this.ready=true;this.retries=0;this.onStatus('CONNECTED');
      if(result.desync)await this.emit({type:'DESYNC_ALERT',message:'State mismatch; reconnect to replay the canonical command log'});
    }
  }
  sync() {
    if(this.stopped||!this.ready||this.refreshQueued)return;
    this.refreshQueued=true;
    const generation=this.generation;
    this.enqueue(async()=>{try{await this.receive(await this.request({type:'SYNC_ROOM'},generation),generation);}finally{this.refreshQueued=false;}},generation);
  }
  send(message) {
    if(this.stopped||!this.ready)throw new Error('Relay is disconnected. Reconnect before locking orders.');
    const generation=this.generation;
    let accepted=false;
    return this.enqueue(async()=>{
      try {
        const result=await this.request(message,generation);
        if(!this.active(generation))return;
        await this.receive(result,generation);accepted=true;
      } catch(error) {
        if(['SEND_CHAT','RENAME_PLAYER'].includes(message.type)&&[400,409,429].includes(error.status)){this.onError(error.message);return;}
        throw error;
      }
    },generation).then(()=>accepted);
  }
  scheduleHeartbeat(generation) {
    this.timers.clearTimeout(this.heartbeat);
    this.heartbeat=this.timers.setTimeout(()=>{
      if(!this.active(generation))return;
      this.enqueue(async()=>{
        try{await this.receive(await this.request({type:'HEARTBEAT'},generation),generation);}
        finally{if(this.active(generation))this.scheduleHeartbeat(generation);}
      },generation);
    },25000);
  }
  failed(error,generation) {
    this.onError(error.message||'Relay connection failed');
    if(error.status===401)Promise.resolve(this.supabase.auth.signOut?.({scope:'local'})).catch(()=>{});
    if((!this.welcomed&&[400,404,409].includes(error.status))||error.fatal||[401,403,410].includes(error.status)||error.code==='SEAT_REPLACED') {this.disconnect();return;}
    // A rejected order may still have been committed before a lost response.
    // Read the saved state before allowing the UI to submit anything again.
    this.ready=false;this.onStatus('CONNECTING');this.refreshQueued=false;
    this.timers.clearTimeout(this.heartbeat);
    this.timers.clearTimeout(this.retry);
    this.retry=this.timers.setTimeout(()=>{
      if(!this.active(generation))return;
      this.enqueue(async()=>{
        if(!this.welcomed)await this.welcome(generation);
        else await this.receive(await this.request({type:'SYNC_ROOM'},generation),generation);
        if(this.active(generation)&&!this.channel) {
          this.channel=this.supabase.channel(`room:${this.join.roomId}:${this.session}`)
            .on('postgres_changes',{event:'*',schema:'public',table:'relay_updates',filter:`room_id=eq.${this.join.roomId}`},()=>this.sync())
            .subscribe(status=>{if(status==='SUBSCRIBED'&&this.active(generation))this.sync();});
        }
        if(this.active(generation))this.scheduleHeartbeat(generation);
      },generation);
    },error.status===429?60000:Math.min(15000,500*2**Math.min(this.retries++,5)));
  }
  leaveRoom() {
    if(!this.stopped&&this.ready&&this.userToken&&this.join?.token&&!this.leaveSent) {
      this.leaveSent=true;
      // Best effort presence update; leases also expire after a closed browser.
      Promise.resolve(this.fetcher(this.url,{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${this.userToken}`},body:JSON.stringify({type:'LEAVE_ROOM',roomId:this.join.roomId,token:this.join.token,sessionId:this.session}),keepalive:true})).catch(()=>{});
    }
  }
  disconnect() {
    this.leaveRoom();
    globalThis.removeEventListener?.('pagehide',this.leaveOnPageHide);
    this.stopped=true;this.ready=false;this.generation++;this.refreshQueued=false;
    this.controller?.abort();this.timers.clearTimeout(this.retry);this.timers.clearTimeout(this.heartbeat);
    if(this.channel)Promise.resolve(this.supabase.removeChannel(this.channel)).catch(()=>{});
    this.channel=null;this.onStatus?.('DISCONNECTED');
  }
}

let turnstileScript;
async function turnstileToken(sitekey,signal) {
  if(!globalThis.turnstile) {
    turnstileScript ||= new Promise((resolve,reject)=>{
      const script=document.createElement('script');script.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      script.onload=resolve;script.onerror=()=>{turnstileScript=null;reject(new Error('Could not load the sign-in verification.'));};document.head.appendChild(script);
    });
    await turnstileScript;
  }
  if(signal.aborted)throw new DOMException('Aborted','AbortError');
  return new Promise((resolve,reject)=>{
    const target=document.createElement('div');target.style.cssText='position:fixed;bottom:48px;left:16px;z-index:100';document.body.appendChild(target);
    let widget;
    const finish=(error,token)=>{signal.removeEventListener('abort',abort);if(widget!==undefined)globalThis.turnstile.remove(widget);target.remove();error?reject(error):resolve(token);};
    const abort=()=>finish(new DOMException('Aborted','AbortError'));
    signal.addEventListener('abort',abort,{once:true});
    widget=globalThis.turnstile.render(target,{sitekey,callback:token=>finish(null,token),'error-callback':()=>finish(new Error('Sign-in verification failed; reconnect.')),'expired-callback':()=>finish(new Error('Sign-in verification expired; reconnect.'))});
  });
}
