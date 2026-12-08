// POST {confirm:"SUPPRIMER"} -> supprime le compte et toutes ses données (exigence Play Store).
// Les tables (profil, kv, activités, santé, jetons Strava, erreurs) suivent par « on delete cascade ».
import { cors, json, requireUser } from '../_shared/util.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'methode' }, 405);
  const auth = await requireUser(req);
  if (auth instanceof Response) return auth;
  const { user, db } = auth;
  const body = await req.json().catch(() => ({}));
  if (body.confirm !== 'SUPPRIMER') return json({ error: 'confirmation_manquante' }, 400);
  // Révoque l'accès Strava avant de tout effacer
  const { data: tok } = await db.from('strava_tokens').select('access_token').eq('user_id', user.id).maybeSingle();
  if (tok) await fetch('https://www.strava.com/oauth/deauthorize', { method: 'POST', body: new URLSearchParams({ access_token: tok.access_token }) }).catch(() => {});
  const { error } = await db.auth.admin.deleteUser(user.id);
  if (error) return json({ error: 'suppression_refusee', detail: error.message }, 500);
  return json({ ok: true });
});
