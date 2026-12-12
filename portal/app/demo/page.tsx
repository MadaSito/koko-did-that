import { Suspense } from 'react';
import { Workspace } from '@/components/workspace/Workspace';
export default function DemoPage() { return <Suspense fallback={<div className="loading-page">Loading demo workspace…</div>}><Workspace demo /></Suspense>; }
