'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { LoaderCircle } from 'lucide-react';
import Link from 'next/link';
import { Workspace } from '@/components/workspace/Workspace';

type Session={user:{id:string;name:string;email:string;role:string;tenantId:string};csrfToken:string};
export function WorkspaceGate(){
  const router=useRouter();const [session,setSession]=useState<Session|null>(null);const [error,setError]=useState('');
  useEffect(()=>{let active=true;fetch('/api/v1/auth/session',{cache:'no-store'}).then(async r=>{if(r.status===401){router.replace('/login');return}const d=await r.json();if(!r.ok)throw new Error(typeof d.error==='string'?d.error:d.error?.message||'Unable to validate your session.');if(active)setSession(d)}).catch(e=>{if(active)setError(e.message)});return()=>{active=false}},[router]);
  if(error)return <main id="main-content" className="loading-page"><div className="auth-card"><h1>Unable to open your workspace</h1><p role="alert">{error}</p><p>Browser privacy settings may block embedded session cookies. Use your standalone self-hosted application URL to sign in if needed.</p><Link href="/login">Return to sign in</Link></div></main>;
  if(!session)return <main id="main-content" className="loading-page" role="status"><LoaderCircle size={22} className="spin" aria-hidden="true"/> Validating your secure session…</main>;
  return <Workspace demo={false} user={session.user} csrfToken={session.csrfToken}/>;
}
