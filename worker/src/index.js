// Serveur Mon Coach sur Cloudflare Workers (offre gratuite) + base D1.
// Routes : /auth/* (comptes), /db (données de l'appli), /fn/<nom> (Strava, agenda, santé, coach IA, montre…),
// /rpc/rotate_ingest_token, /migrate (reprise des données de l'ancienne version).
import { cors, json } from './util.js';
import { authRoute, requireUser } from './auth.js';
import { dbRoute } from './db.js';
import { stravaConnect, stravaSync, stravaRoutes } from './strava.js';
import { calendarFetch, healthIngest, intervalsPush, deleteAccount, rotateIngestToken, migrate } from './fns.js';
import { coachAI } from './coach-ai.js';

const FNS = {
  'strava-connect': stravaConnect, 'strava-sync': stravaSync, 'strava-routes': stravaRoutes,
  'calendar-fetch': calendarFetch, 'intervals-push': intervalsPush, 'coach-ai': coachAI, 'delete-account': deleteAccount,
};

export default {
  async fetch(req, env) {
    if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
    const path = new URL(req.url).pathname.replace(/\/+$/, '') || '/';
    try {
      if (path === '/') return json({ ok: true, app: 'mon-coach' });
      if (path.startsWith('/auth/')) return await authRoute(path, req, env);
      if (path === '/fn/health-ingest') return await healthIngest(req, env);
      const a = await requireUser(req, env);
      if (a instanceof Response) return a;
      if (path === '/db' && req.method === 'POST') return await dbRoute(req, env, a);
      if (path === '/rpc/rotate_ingest_token') return await rotateIngestToken(env, a);
      if (path === '/migrate' && req.method === 'POST') return await migrate(req, env, a);
      const m = path.match(/^\/fn\/([\w-]+)$/);
      if (m && FNS[m[1]]) return await FNS[m[1]](req, env, a);
      return json({ error: 'introuvable' }, 404);
    } catch (e) {
      console.error(e);
      return json({ error: 'erreur_serveur', detail: String(e?.message || e).slice(0, 300) }, 500);
    }
  },
};
