// Rappels sur le téléphone (appli Android).
import { isNative } from '../health.js';
import { logError } from '../errlog.js';
import { plannedReminders, scheduleReminders } from '../notify.js';
import { drawAdmin } from './admin.js';
import { S, save } from './core.js';
import { dayOf } from './plan.js';
import { $, dkey, esc, monday } from './util.js';

/* ---------- rappels (appli Android) ---------- */
function drawRappels() {
  const r = S.rappels || {}, box = $('#rapBox'); if (!box) return;
  if (!isNative()) { box.innerHTML = '<p class="small mut" style="margin:0">Disponible dans l\'appli Android : rappel du check-in le matin et de chaque séance 1 h avant.</p>'; return; }
  box.innerHTML = `<label class="row small" style="gap:8px;margin:0"><input type="checkbox" id="rapOn" ${r.on ? 'checked' : ''} style="width:22px;min-height:22px"> Activer les rappels</label>
  <div class="row" style="margin-top:8px"${r.on ? '' : ' hidden'}><div style="flex:1"><label for="rapCi">Check-in du matin</label><input id="rapCi" type="time" step="300" value="${esc(r.checkin || '07:30')}"></div>
  <label class="row small" style="gap:8px;flex:1;margin:22px 0 0"><input type="checkbox" id="rapSes" ${r.seances !== false ? 'checked' : ''} style="width:22px;min-height:22px"> Séances 1 h avant</label></div>
  <p class="small mut" id="rapMsg" style="margin:8px 0 0"></p>`;
  const upd = async ask => { await save('rappels', { on: $('#rapOn').checked, checkin: $('#rapCi')?.value || '07:30', seances: $('#rapSes')?.checked !== false }); drawRappels(); planReminders(ask); };
  $('#rapOn').onchange = () => upd(true); $('#rapCi') && ($('#rapCi').onchange = () => upd(false)); $('#rapSes') && ($('#rapSes').onchange = () => upd(false));
}
async function planReminders(ask = false) {
  if (!isNative()) return;
  const p = S.plan, cur = dkey(monday(new Date()));
  const list = plannedReminders({ plan: p && p.semaine === cur ? p : null, monday: monday(new Date()), prefs: S.rappels, dayOf });
  try {
    const r = await scheduleReminders(list, ask);
    const m = $('#rapMsg'); if (m) m.textContent = !S.rappels?.on ? '' : r.ok ? `${list.length} rappel${list.length > 1 ? 's' : ''} programmé${list.length > 1 ? 's' : ''}.` : 'Notifications refusées : autorise-les dans les réglages Android de Mon Coach.';
  } catch (e) { logError('rappels', e); }
}

$('#admQ').oninput = drawAdmin; $('#admF').onchange = drawAdmin;

export { drawRappels, planReminders };
