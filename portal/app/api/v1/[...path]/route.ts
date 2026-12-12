import { handleApi } from '@/lib/api';
export const runtime='nodejs';
export const dynamic='force-dynamic';
type RouteContext={params:Promise<{path:string[]}>};
async function route(request:Request,context:RouteContext):Promise<Response>{return handleApi(request,(await context.params).path);}
export const GET=route;
export const POST=route;
export const PATCH=route;
export const DELETE=route;
export const PUT=route;
export const OPTIONS=route;
export const HEAD=route;
