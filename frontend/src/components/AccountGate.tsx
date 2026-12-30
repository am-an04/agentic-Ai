import React, {useEffect, useState} from 'react';
import axios from 'axios';

export const FileLimit = React.createContext(50);
type Identity = {maxFileMB?:number; enabled:boolean; email?:string; inviteRequired?:boolean};
axios.interceptors.request.use(config => {
  if (config.url?.startsWith('/api/')) config.headers.set('X-DataPilot','1');
  return config;
});

export default function AccountGate({children}:{children:React.ReactNode}) {
  const [user,setUser] = useState<Identity>();
  const [register,setRegister] = useState(false);
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  useEffect(()=>{
    let active = true;
    axios.get('/api/auth/me').then(r=>{if(active) setUser(r.data);})
      .catch(()=>{if(active) setError('Could not connect to DataPilot.');});
    const id = axios.interceptors.response.use(r=>r,err=>{
      if (err.response?.status===401 && !err.config?.url?.startsWith('/api/auth/')) {
        setUser(prev=>({...prev, enabled:true,email:undefined}));
        setRegister(false);
        setError('Session expired. Sign in again.');
      }
      return Promise.reject(err);
    });
    return ()=>{active=false;axios.interceptors.response.eject(id);};
  },[]);
  async function submit(event:React.FormEvent<HTMLFormElement>){
    event.preventDefault();
    setBusy(true);setError('');
    try {
      const body = Object.fromEntries(new FormData(event.currentTarget));
      const {data} = await axios.post(register?'/api/auth/register':'/api/auth/login',body);
      setUser(prev=>({...prev, enabled:true,email:data.email}));
    } catch(err:any) { setError(err.response?.data?.error || 'Connection failed. Try again.'); }
    finally {setBusy(false);}
  }
  if (!user) return <main className="p-10 text-white">{error||'Opening DataPilot…'} {error && <button onClick={()=>location.reload()}>Retry</button>}</main>;
  if (!user.enabled) return <FileLimit.Provider value={user.maxFileMB || 50}>{children}</FileLimit.Provider>;
  if (user.email) return <>
    <div className="flex items-center justify-end gap-4 px-6 py-2 bg-neutral-950 text-xs text-neutral-300">
      <span className="truncate">{user.email}</span>
      <button className="text-teal-300 shrink-0" onClick={async()=>{
        try {await axios.post('/api/auth/logout'); location.reload();}
        catch {setError('Sign out failed. Please retry.');}
      }}>Sign out</button>
      {error && <span role="alert">{error}</span>}
    </div>
    <FileLimit.Provider value={user.maxFileMB || 50}>{children}</FileLimit.Provider>
  </>;
  const input = 'block mt-2 w-full rounded-lg border border-neutral-700 bg-black p-3 text-white focus:outline-teal-400';
  return <main className="min-h-screen bg-black flex items-center justify-center px-5 text-white">
    <form onSubmit={submit} className="w-full max-w-md bg-neutral-950 rounded-2xl border border-neutral-800 p-8 space-y-5 text-sm">
      <div className="font-bold text-teal-300">DataPilot</div>
      <h1 className="text-2xl font-bold">{register?'Create your account':'Sign in to your workspace'}</h1>
      <label className="block">Email<input required type="email" name="email" autoComplete="email" className={input}/></label>
      <label className="block">Password<input required minLength={10} name="password" type="password" autoComplete={register?'new-password':'current-password'} className={input}/></label>
      {register && <p className="text-xs text-neutral-400">Use at least 10 characters.</p>}
      {register && user.inviteRequired && <label className="block">Invitation code<input type="password" required name="invite" className={input}/></label>}
      {error && <p role="alert" className="text-rose-300">{error}</p>}
      <button disabled={busy} className="w-full p-3 bg-white rounded-lg font-bold text-black disabled:opacity-40">{busy?'Please wait…':register?'Create account':'Sign in'}</button>
      <button type="button" disabled={busy} className="text-teal-300" onClick={()=>{setRegister(!register);setError('');}}>{register?'Already registered? Sign in':'Create an account'}</button>
      <p className="text-xs text-neutral-400 leading-relaxed">Questions, dataset details and analysis results may be sent to Gemini. Use public or synthetic data for demonstrations.</p>
    </form>
  </main>;
}
