import {initializeApp} from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js';
import {getAuth,onAuthStateChanged,signInWithEmailAndPassword,signOut} from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js';
import {initializeFirestore,persistentLocalCache,persistentMultipleTabManager,collection,doc,getDocs,getDoc,query,where,runTransaction,onSnapshot} from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js';
const app=initializeApp({apiKey:"AIzaSyAmeHD0feJmZ2m5Jaerf6RtvHbkJOHNWy4",authDomain:"riwa-6f60f.firebaseapp.com",projectId:"riwa-6f60f",storageBucket:"riwa-6f60f.firebasestorage.app",messagingSenderId:"691544305316",appId:"1:691544305316:web:e13f40ac156ca29a52c031"});
export const auth=getAuth(app),db=initializeFirestore(app,{localCache:persistentLocalCache({tabManager:persistentMultipleTabManager()})});
const tables=new Set(['books','reading_sessions','reading_challenges','reading_quotes','reading_journal']);
export function scope(uid,table){if(!uid||!tables.has(table))throw Error('Invalid scope');return collection(db,'users',uid,table)}
const stamp=()=>new Date().toISOString();
const identity=u=>u?{id:u.uid,email:u.email}:null;
const clean=o=>Object.fromEntries(Object.entries(o).filter(([,v])=>v!==undefined));
const row=s=>({...s.data(),id:s.id});
class Request {
 constructor(table){this.table=table;this.uid=auth.currentUser?.uid;this.filters=[];this.mode='read';this.columns='*'}
 select(c='*'){this.columns=c;return this}
 eq(k,v){this.filters.push([k,v]);return this}
 order(k,o={}){this.sort=[k,o.ascending!==false];return this}
 range(a,b){this.bounds=[a,b];return this}
 maybeSingle(){this.single=true;return this}
 insert(v){this.mode='insert';this.value=v;return this}
 update(v){this.mode='update';this.value=v;return this}
 upsert(v){this.mode='upsert';this.value=v;return this}
 delete(){this.mode='delete';return this}
 matches(r){return this.filters.every(([k,v])=>r[k]===v)}
 project(r){return this.columns==='*'?r:Object.fromEntries(this.columns.split(',').map(k=>[k.trim(),r[k.trim()]]))}
 async execute(){try{
 const uid=this.uid;if(!uid||auth.currentUser?.uid!==uid)throw Error('Not signed in');
 const col=scope(uid,this.table);
 if(this.filters.some(([k,v])=>k==='user_id'&&v!==uid))throw Error('Invalid owner');
 let rows=[];
 if(this.mode==='insert'||this.mode==='upsert'){
 const v=this.value;if(v.user_id&&v.user_id!==uid)throw Error('Invalid owner');
 const ref=this.mode==='upsert'?doc(col,String(v.year)):v.id?doc(col,String(v.id)):doc(col);
 const result=await runTransaction(db,async tx=>{const snap=await tx.get(ref);if(snap.exists()&&this.mode==='insert')throw Object.assign(Error('Duplicate ID'),{code:'23505'});const old=snap.exists()?snap.data():{};const now=stamp();const data=clean({...old,...v,id:ref.id,user_id:uid,created_at:old.created_at||v.created_at||now,updated_at:now});if(this.table==='books'){data.deleted=v.deleted??old.deleted??false;data.summary=v.summary??old.summary??'';data.notes=v.notes??old.notes??'';}tx.set(ref,data);return data});rows=[result];
 }else{
 const id=this.filters.find(([k])=>k==='id')?.[1];
 let docs;if(this.mode==='read'){if(id!==undefined){const s=await getDoc(doc(col,String(id)));docs=s.exists()?[s]:[]}else{const fs=this.filters.filter(([k])=>k==='book_id'||k==='year'||k==='deleted');docs=(await getDocs(query(col,...fs.map(([k,v])=>where(k,'==',v))))).docs}
 rows=docs.map(row).filter(r=>this.matches(r))}
 else{if(id===undefined)throw Error('Mutation requires ID');const ref=doc(col,String(id));rows=await runTransaction(db,async tx=>{const s=await tx.get(ref);if(!s.exists()||!this.matches(row(s)))return [];const old=row(s);if(this.mode==='delete'){tx.delete(ref);return [old]}const data=clean({...old,...this.value,id:ref.id,user_id:uid,updated_at:new Date(Math.max(Date.now(),Date.parse(old.updated_at||'')+1||0)).toISOString()});tx.set(ref,data);return [data]})}
 }
 if(this.sort){const [k,asc]=this.sort;rows.sort((a,b)=>(String(a[k]??'').localeCompare(String(b[k]??'')))*(asc?1:-1))}
 if(this.bounds)rows=rows.slice(this.bounds[0],this.bounds[1]+1);
 const data=rows.map(r=>this.project(r));return {data:this.single?data[0]??null:data,error:null};
 }catch(error){return {data:null,error}}}
 then(resolve,reject){return this.execute().then(resolve,reject)}
}
export function createFirebaseClient(){
 return {from:table=>new Request(table),auth:{
 onAuthStateChange:fn=>onAuthStateChanged(auth,u=>fn(u?'SIGNED_IN':'SIGNED_OUT',u?{user:identity(u)}:null)),
 signInWithPassword:async({email,password})=>{try{await signInWithEmailAndPassword(auth,email,password);return {error:null}}catch(error){return {error}}},
 signOut:async()=>{try{await signOut(auth);return {error:null}}catch(error){return {error}}}
 },channel:()=>({on(event,config,fn){this.fn=fn;return this},subscribe(status){const uid=auth.currentUser?.uid;this.unsubscribe=onSnapshot(query(scope(uid,'books'),where('deleted','==',false)),{includeMetadataChanges:true},snapshot=>{if(snapshot.metadata.hasPendingWrites)return;if(!snapshot.metadata.fromCache){this.fn({eventType:'SNAPSHOT',rows:snapshot.docs.map(row)});status('SUBSCRIBED')}else{status('CACHE');if(snapshot.size)this.fn({eventType:'CACHE_SNAPSHOT',rows:snapshot.docs.map(row)})}},error=>status(error.code==='resource-exhausted'?'QUOTA':'CHANNEL_ERROR'));return this}}),removeChannel:c=>c.unsubscribe?.()};
}

function nextBookVersion(book) {
 return new Date(Math.max(Date.now(), Date.parse(book.updated_at || '') + 1 || 0)).toISOString();
}

function finishedBookPatch(book, day) {
 return {
  status:'read',
  current_page:Number(book.page_count) || Number(book.current_page) || 0,
  finished_at:day,
  started_at:book.started_at || day,
  target_finish:null,
 };
}

export async function setReadingStatus({bookId,status,day}) {
 const uid = auth.currentUser?.uid;
 if (!uid) throw Object.assign(Error('Not signed in'), {code:'unauthenticated'});
 const ref = doc(scope(uid,'books'), String(bookId));
 return runTransaction(db, async tx => {
  const snap = await tx.get(ref);
  if (!snap.exists() || snap.data().deleted) throw Object.assign(Error('Book unavailable'), {code:'not-found'});
  const book = row(snap);
  const starting = status === 'reading' && book.status === 'toread';
  const completed = status === 'read' && book.status === 'reading';
  if (!starting && !completed) return {book, completed:false};
  const patch = starting ? {status, started_at:book.started_at || day} : finishedBookPatch(book, day);
  patch.updated_at = nextBookVersion(book);
  tx.update(ref, patch);
  return {book:{...book,...patch}, completed};
 });
}

export async function saveReadingSession({bookId,seconds,lastPage,sessionId,day}){
 const uid=auth.currentUser?.uid;if(!uid)throw Error('Not signed in');
 if(!Number.isInteger(seconds)||seconds<1)throw Error('Invalid duration');
 const bookRef=doc(scope(uid,'books'),bookId),sessionRef=doc(scope(uid,'reading_sessions'),sessionId);
 return runTransaction(db,async tx=>{
 const oldSession=await tx.get(sessionRef),snap=await tx.get(bookRef);
 if(oldSession.exists())return row(oldSession);
 if(!snap.exists()||snap.data().deleted)throw Error('Book unavailable');
 const book=snap.data(),current=Number(book.current_page)||0,total=Number(book.page_count)||0;
 if(lastPage!==null&&(!Number.isInteger(lastPage)||lastPage<current||(total>0&&lastPage>total)))throw Error('Invalid page');
 const now=stamp(),data={id:sessionRef.id,user_id:uid,book_id:bookId,duration_seconds:seconds,pages_read:lastPage===null?0:lastPage-current,created_at:now,updated_at:now};
 tx.set(sessionRef,data);
 const starting = Boolean(day && book.status === 'toread');
 if (lastPage === null && !starting) return data;
 const completed = Boolean(day && total > 0 && lastPage === total && book.status !== 'read');
 const patch = {updated_at:nextBookVersion(book)};
 if (lastPage !== null) patch.current_page = lastPage;
 if (completed) Object.assign(patch, finishedBookPatch(book, day));
 else if (starting) Object.assign(patch, {status:'reading', started_at:book.started_at || day});
 tx.update(bookRef, patch);
 return day ? {...data,book:{...book,...patch,id:snap.id},completed} : data;
 });
}

export async function saveBookProgress({bookId,lastPage,expectedPage,day}){
 const uid=auth.currentUser?.uid;
 if(!uid)throw Object.assign(Error('Not signed in'),{code:'unauthenticated'});
 const ref=doc(scope(uid,'books'),String(bookId));
 return runTransaction(db,async tx=>{
  const snap=await tx.get(ref);
  if(!snap.exists()||snap.data().deleted)throw Object.assign(Error('Book unavailable'),{code:'not-found'});
  const b=snap.data(),total=Number(b.page_count)||0,current=Number(b.current_page)||0;
  if(!Number.isInteger(lastPage)||lastPage<0||lastPage>total)throw Object.assign(Error('Invalid page'),{code:'invalid-argument'});
  if ((current!==expectedPage&&current!==lastPage) || (day&&b.status==='read'&&current!==lastPage)) {
   throw Object.assign(Error('Progress changed'),{code:'progress-conflict'});
  }
  const completed = Boolean(day && total > 0 && lastPage === total && b.status !== 'read');
  const patch = {current_page:lastPage, updated_at:nextBookVersion(b)};
  if (completed) Object.assign(patch, finishedBookPatch(b, day));
  else if (b.status === 'toread' && lastPage > 0) {
   patch.status = 'reading';
   patch.started_at = b.started_at || day || stamp().slice(0,10);
  }
  tx.update(ref,patch);
  const book = {...b,...patch,id:snap.id};
  return day ? {book,completed} : book;
 });
}
