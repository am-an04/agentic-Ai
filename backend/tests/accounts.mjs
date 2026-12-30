// Run against a disposable instance only. Does not call a model provider.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
const base='http://127.0.0.1:'+ (process.env.PORT || '5000') +'/api';
const password = randomUUID();
const invite = process.env.SIGNUP_CODE;
const email = () => randomUUID()+'@example.org';
async function call(path, method='GET', data, cookie='', status=200) {
  const headers={'X-DataPilot':'1',cookie};
  let body=data;
  if(data && !(data instanceof FormData)){
    body=JSON.stringify(data);
    headers['Content-Type']='application/json';
  }
  const r=await fetch(base+path,{method,headers,body});
  const text=await r.text();
  assert.equal(r.status,status,method+' '+path+' '+text.slice(0,150));
  return {json:text && JSON.parse(text),cookie:r.headers.get('set-cookie')?.split(';')[0]};
}
async function register(address){
  return (await call('/auth/register','POST',{email:address,password,invite})).cookie;
}
async function upload(cookie){
  const form=new FormData();
  form.append('file',new Blob(['hour,rate\n1,10\n2,20\n3,30\n']),'sample.csv');
  const {json}=await call('/datasets/upload','POST',form,cookie,201);
  assert.equal(json.dataset.filePath,undefined);
  assert.equal(json.dataset.uploadBytes,undefined);
  return json.dataset._id;
}
await call('/datasets','GET',null,'',401);
if(invite) await call('/auth/register','POST',{email:email(),password},'',403);
const address=email(), a=await register(address), b=await register(email());
assert.equal((await call('/auth/me','GET',null,a)).json.email,address);
const one=await upload(a), two=await upload(b);
await call('/datasets/'+one,'GET',null,b,404);
await call('/datasets/'+one,'DELETE',null,b,404);
await call('/datasets/combine','POST',{ids:[one,two],mode:'stack'},a,404);
await call('/analysis/start','POST',{datasetId:one,userQuestion:'Average rate'},b,404);
await call('/analysis/benchmark','POST',{datasetId:one,target:'rate',task:'regression'},b,404);
assert.deepEqual((await call('/datasets','GET',null,a)).json.map(d=>d._id),[one]);
if(process.env.TEST_MONGO_URI){
  const {default:mongoose}=await import('mongoose');
  await mongoose.connect(process.env.TEST_MONGO_URI);
  const owner=await mongoose.connection.collection('accounts').findOne({email:address});
  const {insertedId}=await mongoose.connection.collection('analysissessions').insertOne({
    owner:owner._id,datasetId:new mongoose.Types.ObjectId(one),status:'approval_required',userQuestion:'Test'
  });
  await mongoose.disconnect();
  await call('/analysis/approve','POST',{sessionId:String(insertedId),approved:true},b,404);
  await call('/analysis/session/'+insertedId,'GET',null,b,404);
  await call('/analysis/session/'+insertedId,'DELETE',null,b,404);
  await call('/analysis/sessions','DELETE',null,b);
  assert.equal((await call('/analysis/sessions','GET',null,a)).json.length,1);
  await call('/analysis/sessions','DELETE',null,a);
}
if (process.env.TEST_FREE_RESTORE === '1') {
  const {unlink} = await import('node:fs/promises');
  const {join,basename}=await import('node:path');
  const removeCache=async id=>{
    const {json}=await call('/datasets/'+id,'GET',null,a);
    assert.equal(json.uploadBytes,undefined);
    await unlink(join(process.env.UPLOAD_DIR,basename(json.filename)));
  };
  const three = await upload(a);
  await removeCache(one);
  await removeCache(three);
  const {json:{dataset:stack}}=await call('/datasets/combine','POST',{ids:[one,three],mode:'stack'},a,201);
  assert.equal(stack.rowCount,6);
  await removeCache(stack._id);
  const {json:result}=await call('/analysis/start','POST',{datasetId:stack._id,userQuestion:'Distribution of rate',enableMl:false},a);
  assert.equal(result.status,'completed');
  await call('/datasets/'+stack._id,'DELETE',null,a);
  await call('/datasets/'+three,'DELETE',null,a);
  console.log('Restored two original uploads and combined table after removing the cached files.');
}
await call('/datasets/'+one,'DELETE',null,a);
await call('/datasets/'+two,'DELETE',null,b);
await call('/auth/logout','POST',null,a,204);
await call('/datasets','GET',null,a,401);
const login=await call('/auth/login','POST',{email:address,password});
assert.ok(login.cookie);
await call('/datasets','GET',null,login.cookie);
console.log('Passed registration, login, logout, upload, isolation and deletion checks.');
