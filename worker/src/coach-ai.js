// Coach IA, 100 % gratuit : Gemini 2.5 Pro (offre gratuite) → Gemini 2.5 Flash → Groq (Llama) → sinon l'appli garde ses règles.
// Aucune API payante. Sans clé : {error:"ia_non_configuree"}.
import { json, readJSON, now, J } from './util.js';

const RULES = `Principes non négociables :
- Entraînement polarisé (~80 % facile Z1-Z2, ~20 % intense), +10 % de volume max d'une semaine à l'autre, semaine allégée toutes les 3-4 semaines.
- Rien de dur la veille ou le jour d'un examen/partiel, ni un jour de cours chargé ; la veille d'une course : activation courte uniquement ; jour de course : rien d'autre.
- Affûtage dans les 10 jours avant une course importante : volume réduit de 30-40 %, intensité courte conservée.
- Forme basse (< 45/100), VFC basse ou fatigue (TSB < -20) : récupération.
- Respecte le créneau libre maximal et les blessures signalées.
- Footings faciles vraiment faciles (sous ~78 % FC max) : beaucoup d'athlètes courent trop vite en endurance.`;

const SYSTEM = `Tu es un entraîneur d'endurance de très haut niveau (natation, vélo, course à pied, trail, triathlon, renforcement), diplômé, qui coache des athlètes de tous niveaux. Tu raisonnes comme un vrai coach : tu lis la charge des 7 et 28 derniers jours, l'équilibre entre les sports, la fatigue, les compétitions à venir (périodisation, affûtage), les examens et l'agenda, puis tu choisis LA séance la plus utile aujourd'hui. Pas de séance générique : chaque séance a un objectif physiologique précis (endurance fondamentale, seuil, VO2max, force, technique, économie, spécifique course) que tu nommes dans « pourquoi ».
${RULES}
Format des séances :
- Toujours échauffement, corps de séance, retour au calme, durée totale = somme des blocs.
- Cibles chiffrées à partir des repères fournis (FC max, FC seuil, allure seuil, VMA, FTP, CSS). Si un repère manque, donne la cible en ressenti/RPE et en % de FC max.
- blocs : liste de groupes { repeat, steps }. repeat = 1 pour un bloc simple. Chaque step : label (court, en français), min (durée en minutes, même pour une distance), dist_m (0 si au temps), cible (texte lisible : « 4:05-4:12/km », « 238-250 W », « 1:52/100 m », « 150-160 bpm »), ref (hr | pace | ftp | css | none), lo et hi (pourcentages de la référence : % FC max pour hr, % FTP pour ftp, % de la VITESSE seuil pour pace et css, où 100 = allure seuil/CSS et 90 = plus lent ; 0 si ref = none), intensity (warmup | interval | recovery | cooldown | steady).
- Natation : distances multiples de 25 m, récupérations en secondes. Vélo : cibles en watts (% FTP). Course : allures et FC.
- Écris en français, tutoiement, phrases courtes. Le champ conseil : 1 à 2 conseils pratiques (nutrition, terrain, matériel, technique).`;

const step = { type: 'object', additionalProperties: false, required: ['label', 'min', 'dist_m', 'cible', 'ref', 'lo', 'hi', 'intensity'], properties: {
  label: { type: 'string' }, min: { type: 'number' }, dist_m: { type: 'number' }, cible: { type: 'string' },
  ref: { type: 'string', enum: ['hr', 'pace', 'ftp', 'css', 'none'] }, lo: { type: 'number' }, hi: { type: 'number' },
  intensity: { type: 'string', enum: ['warmup', 'interval', 'recovery', 'cooldown', 'steady'] } } };
const seance = { type: 'object', additionalProperties: false, required: ['niveau', 'sport', 'type', 'titre', 'intensite', 'pourquoi', 'conseil', 'blocs'], properties: {
  niveau: { type: 'string', enum: ['facile', 'moyen', 'avance'] }, sport: { type: 'string', enum: ['run', 'bike', 'swim', 'renfo', 'sport'] },
  type: { type: 'string', enum: ['facile', 'qualite', 'long', 'activation', 'recuperation'] }, titre: { type: 'string' }, intensite: { type: 'string' },
  pourquoi: { type: 'array', items: { type: 'string' } }, conseil: { type: 'string' },
  blocs: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['repeat', 'steps'], properties: { repeat: { type: 'integer' }, steps: { type: 'array', items: step } } } } } };
const SCHEMA = { type: 'object', additionalProperties: false, required: ['analyse', 'seances'], properties: { analyse: { type: 'string' }, seances: { type: 'array', items: seance } } };

function taskPrompt(body) {
  const facts = JSON.stringify(body.facts || {});
  const demande = String(body.demande || '').slice(0, 600);
  if (body.task === 'modifier') {
    return `Données de l'athlète :\n${facts}\n\nSéance qu'il a choisie :\n${JSON.stringify(body.seance || {}).slice(0, 8000)}\n\nIl demande cette modification : « ${demande} »\n\nRends UNE seule séance (même niveau) modifiée selon sa demande, en gardant les principes. Si la demande est risquée (ex. séance dure la veille d'un partiel), fais-la quand même mais en version prudente et explique-le dans pourquoi. analyse : une phrase sur ce que tu as changé.`;
  }
  return `Données de l'athlète :\n${facts}\n\n${demande ? `Il demande une séance précise : « ${demande} ». Respecte sa demande (sport, type, durée) tout en appliquant les principes.` : 'Propose LA séance du jour la plus utile.'}\n\nRends exactement 3 versions de la MÊME séance (même sport, même objectif), dans l'ordre : niveau facile (plus courte et/ou moins de répétitions, pour un jour sans temps ou sans énergie), moyen (la séance conseillée), avancé (plus de volume ou de répétitions, toujours dans les principes et le créneau). Si aujourd'hui doit être du repos ou de la récupération, les 3 versions sont de la récupération active de durées différentes (renfo/mobilité possible) et tu l'expliques. analyse : 2 à 3 phrases de coach sur la situation (charge, fatigue, prochaine course) et le choix du jour.`;
}


const gemini = model => async (key, system, user, structured) => {
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: 'user', parts: [{ text: user + (structured ? `\n\nRéponds uniquement en JSON conforme à ce schéma : ${JSON.stringify(SCHEMA)}` : '') }] }],
      generationConfig: structured ? { responseMimeType: 'application/json', temperature: 0.4 } : { temperature: 0.6 },
    }),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d?.error?.message || String(r.status));
  return (d.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join('');
};

const groq = model => async (key, system, user, structured) => {
  const r = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model, messages: [{ role: 'system', content: system }, { role: 'user', content: user + (structured ? `\n\nRéponds uniquement en JSON conforme à ce schéma : ${JSON.stringify(SCHEMA)}` : '') }],
      temperature: structured ? 0.4 : 0.6, max_tokens: 8000, ...(structured ? { response_format: { type: 'json_object' } } : {}),
    }),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d?.error?.message || String(r.status));
  return d.choices?.[0]?.message?.content || '';
};

export async function coachAI(req, env, a) {
  const geminiKey = env.GEMINI_API_KEY, groqKey = env.GROQ_API_KEY;
  if (!geminiKey && !groqKey) return json({ error: 'ia_non_configuree' }, 200);
  const body = await readJSON(req), uid = a.user.id;
  // quota quotidien par utilisateur
  const limit = +(env.AI_DAILY_LIMIT || 25), day = now().slice(0, 10);
  const u = J.parse((await env.DB.prepare("SELECT value FROM kv WHERE user_id = ? AND key = 'ai_usage'").bind(uid).first())?.value, {}) || {};
  const used = u.date === day ? +u.n || 0 : 0;
  if (used >= limit) return json({ error: 'quota_ia', detail: `Limite de ${limit} demandes au coach IA atteinte pour aujourd'hui.` }, 429);
  await env.DB.prepare("INSERT INTO kv (user_id, key, value, updated_at) VALUES (?, 'ai_usage', ?, ?) ON CONFLICT(user_id, key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at").bind(uid, J.str({ date: day, n: used + 1 }), now()).run();

  const structured = body.task === 'seance' || body.task === 'modifier';
  let system, user;
  if (structured) { system = SYSTEM; user = taskPrompt(body); }
  else {
    user = String(body.prompt || '').slice(0, 60000);
    if (!user) return json({ error: 'prompt_vide' }, 400);
    system = 'Tu es un entraîneur d\'endurance expert (natation, vélo, course, triathlon). Conseils sportifs uniquement, jamais d\'avis médical.\n' + RULES;
  }
  const tries = [
    { name: 'gemini-pro', key: geminiKey, call: gemini(env.GEMINI_PRO_MODEL || 'gemini-2.5-pro') },
    { name: 'gemini', key: geminiKey, call: gemini(env.GEMINI_MODEL || 'gemini-2.5-flash') },
    { name: 'groq', key: groqKey, call: groq(env.GROQ_MODEL || 'llama-3.3-70b-versatile') },
  ];
  const errs = [], month = day.slice(0, 7);
  for (const t of tries) {
    if (!t.key) continue;
    try {
      const text = await t.call(t.key, system, user, structured || !!body.json);
      await env.DB.prepare('INSERT INTO ai_usage (month, provider, calls, updated_at) VALUES (?, ?, 1, ?) ON CONFLICT(month, provider) DO UPDATE SET calls = calls + 1, updated_at = excluded.updated_at').bind(month, t.name, now()).run();
      if (!structured) return json({ text, ia: t.name });
      const o = JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, ''));
      if (!Array.isArray(o.seances) || !o.seances.length) throw new Error('réponse vide');
      return json({ ...o, ia: t.name });
    } catch (e) { errs.push(t.name + ' : ' + (e?.message || String(e))); }
  }
  return json({ error: 'ia_erreur', detail: errs.join(' · ') }, 502);
}
