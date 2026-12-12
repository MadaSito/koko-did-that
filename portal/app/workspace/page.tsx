import { Suspense } from 'react';
import { WorkspaceGate } from '@/components/auth/WorkspaceGate';
export default function WorkspacePage(){return <Suspense fallback={<div className="loading-page">Loading workspace…</div>}><WorkspaceGate/></Suspense>;}
