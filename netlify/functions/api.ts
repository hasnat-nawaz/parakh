// Netlify Function entry point. netlify.toml sends every /api/* request here.
// All logic lives in server/router.ts so it can also run locally (scripts/local-server.ts).
import { handle } from '../../server/router';

export default async (req: Request): Promise<Response> => handle(req);
