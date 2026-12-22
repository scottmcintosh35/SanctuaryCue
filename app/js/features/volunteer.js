"use strict";
/* --- volunteer mode: only the controls for running the service --- */
const volOn = () => REHEARSAL || !!(db && db.settings && db.settings.volOn);
function volApply(){ document.body.classList.toggle('vol', volOn()); renderService(); renderSlides(); }
function volEnter(quiet){ db.settings.volOn = true; save(); volApply(); if (!quiet) toast('Volunteer mode: only the controls for running the service. 🔒 at the top goes back to the full app.'); }
async function volLeave(){
  const st = db.settings;
  if (st.volPin) { const p = await ask('Type the PIN to leave volunteer mode', '', 'password'); if (p == null) return;
    if (await sha256b64('sc-vol:' + p) !== st.volPin) return toast('That PIN is not right'); }
  st.volOn = false; save(); volApply(); toast('Back to the full app');
}
function openVolunteer(){
  const st = db.settings;
  const m = modal('🔒 Volunteer mode', `<p class="muted" style="margin-top:0">A simpler screen for whoever runs the service. It keeps the schedule, the slides, Live, audio, alerts, lower thirds, the timer and ☀ Sunday check, and hides the library, editing, settings, Displays, export and import, so nothing gets changed by accident.</p>
    <label>PIN to leave volunteer mode (optional)</label><div class="row" style="align-items:center"><input id="vpPin" type="password" inputmode="numeric" maxlength="12" placeholder="${st.volPin ? 'A PIN is set: type a new one to change it' : 'No PIN: anyone can leave'}" style="width:260px">${st.volPin ? '<button class="sm" id="vpClr">Remove the PIN</button>' : ''}</div>
    <label class="chk" style="margin-top:10px;display:flex"><input type="checkbox" id="vpStart" ${st.volStart ? 'checked' : ''}> Always start SanctuaryCue in volunteer mode</label>
    <p class="muted" style="font-size:12px">The PIN stops accidents; it isn't a password for keeping someone out of this computer. The phone remote and Stream Deck buttons keep working.</p>`,
    async () => { const p = $('#vpPin', m).value.trim(); if (p) { if (p.length < 4) { toast('Use at least 4 digits or letters'); return false; } st.volPin = await sha256b64('sc-vol:' + p); }
      st.volStart = $('#vpStart', m).checked; save(); volEnter(); }, 'Turn on volunteer mode');
  if ($('#vpClr', m)) $('#vpClr', m).onclick = () => { delete st.volPin; save(); toast('PIN removed'); m.classList.remove('open'); openVolunteer(); };
}

