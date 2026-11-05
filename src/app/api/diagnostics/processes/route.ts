import {guard} from '@/lib/http.mjs';
import {ownedProcessStats} from '@/lib/process-registry.mjs';
export const runtime='nodejs';
export async function GET(req:Request){const denied=guard(req);if(denied)return denied;const processes=ownedProcessStats();return Response.json({count:processes.length,processes},{headers:{'Cache-Control':'no-store'}});}
