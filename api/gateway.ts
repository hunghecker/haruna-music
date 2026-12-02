import type { IncomingMessage, ServerResponse } from 'node:http';
import { handleMusicApi } from '../server/music-api.js';

export default async (req: IncomingMessage, res: ServerResponse) => {
  const url = new URL(req.url || '/', 'http://localhost');
  const endpoint = url.searchParams.get('__haruna_route');
  const route = endpoint ? `/api/${endpoint}.php` : url.pathname;
  try {
    await handleMusicApi(req, res, route);
  } catch {
    if (res.headersSent) {
      res.destroy();
      return;
    }
    res.statusCode = 502;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ error: 'Music provider unavailable' }));
  }
};
