/* Daily plan and activity. Dates follow the Johannesburg training week. */
function todayKey() { return GymieDuo.today(); }
function localDay(delta = 0) {
  const day = new Date(todayKey() + 'T12:00Z');
  day.setUTCDate(day.getUTCDate() + delta);
  return day;
}
function dayKey(delta) { return localDay(delta).toISOString().slice(0,10); }
function weekLogs() {
  const monday = dayKey(-((localDay().getUTCDay() + 6) % 7));
  return P().history.filter(h => h.date >= monday && h.date <= todayKey());
}
function trendWeight() {
  const days = P().measurements.filter(m => m.date >= dayKey(-6) && m.date <= todayKey() && m.weight > 0);
  return days.length ? (days.reduce((s,m) => s + Number(m.weight),0) / days.length).toFixed(1) : '—';
}
function escapeHTML(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}
function recommended() {
  const p = P(), index = (localDay().getUTCDay()+6)%7;
  const plan = buildAdaptiveSession(index);
  const saved = p.dayOverrides?.[index];
  if (saved?.length) plan.exIds = saved;
  if (ensurePrefs(p).restDays.includes(index)) {
    plan.title = 'Recovery & mobility';
    plan.exIds = [];
    plan.recovery = true;
  }
  return plan;
}
function todayWorkout() {
  if (state.activeSession) return navigate('train');
  const plan = recommended();
  if (plan.recovery) return homeTrain('virtual');
  if (!plan.exIds.length) return openAdaptiveBuilder(1);
  startWorkout(plan.title,plan.exIds);
}
function homeTrain(tab) {
  state.trainTab = tab;
  navigate('train');
  if(tab === 'outdoor' && !state.activeSession) requestAnimationFrame(initOutdoorMap);
}
function renderHome() {
  const p = P(), plan = recommended(), current = state.activeSession, logs = weekLogs();
  const idx = (localDay().getUTCDay() + 6) % 7, done = new Set(logs.map(h=>h.date));
  const title = current?.title || plan.title;
  const count = current?.exercises.length ?? plan.exIds.length;
  const sets = current?.exercises.flatMap(e=>e.sets).filter(x=>x.done).length;
  const minutes = /hour/.test(p.adaptive.duration) ? 60 * parseFloat(p.adaptive.duration) : parseInt(p.adaptive.duration,10);
  const date = localDay().toLocaleDateString('en-GB',{weekday:'long',day:'numeric',month:'long',timeZone:'UTC'});
  const fast = [
    ['qr-code','Club pass','openClubQRModal()'],['sparkles','AI coach','openAICoachHub()'],
    ['map-pin','Trails',"homeTrain('outdoor')"],['book-open','Journal','openJournalModal()']
  ];
  const fuel = computePlateTotals();
  const sections = [
    ['studio','Classes','Warm up & recovery',"homeTrain('virtual')"],
    ['trail','Outdoors','Joburg trails',"homeTrain('outdoor')"],
    ['food','Fuel','Smoothie lab',"openJournalModal('smoothies')"]
  ];
  document.getElementById('view-home').innerHTML = `
    <div class="day-title"><div><p>${date}</p><h1>Today</h1></div>
      <button type="button" onclick="openCheckInSheet()"><i data-lucide="plus"></i>Check in</button>
    </div>
    <div class="home-grid">
      <section class="today-plan">
        <img src="${V13_IMGS.studio}" alt="">
        <div class="work-copy">
          <div class="work-label"><span></span>${current?'In progress':('Week '+p.adaptive.currentWeek+' · '+escapeHTML(p.adaptive.goal))}</div>
          <h2>${escapeHTML(title.replace(' · ', ', '))}</h2>
          <p>${!current && plan.recovery ? 'Rest day · Optional guided flow' : count+' exercises · '+(current ? sets+' sets logged' : minutes+' min planned')}</p>
          <div class="work-actions">
            <button onclick="todayWorkout()"><i data-lucide="play"></i>${current?'Resume workout':plan.recovery?'View recovery':count?'Start workout':'Edit plan'}</button>
            <button aria-label="View training plan" onclick="navigate('adaptive')"><i data-lucide="list"></i></button>
          </div>
        </div>
      </section>
      <section class="week-strip">
        <div><h2>This week</h2><button onclick="navigate('progress')">${logs.length} / ${p.adaptive.days} sessions <i data-lucide="chevron-right"></i></button></div>
        <ol>${['M','T','W','T','F','S','S'].map((day,i)=>{
          const hit = done.has(dayKey(i-idx));
          return `<li class="${idx===i?'today':''} ${hit?'trained':''}" ${idx===i?'aria-current="date"':''}>${day}<span>${hit?'<i data-lucide="check" aria-label="Trained"></i>':localDay(i-idx).getUTCDate()}</span></li>`;
        }).join('')}</ol>
      </section>
      <div class="quick-links">${fast.map(([icon,label,fn])=>`<button onclick="${fn}"><span><i data-lucide="${icon}"></i></span>${label}</button>`).join('')}</div>
      <section class="more-today">
        <h2>Explore</h2>
        <div>${sections.map(([img,cat,name,fn])=>`<button onclick="${fn}"><img alt="" src="${V13_IMGS[img]}"><span><small>${cat}</small>${name}</span><i data-lucide="chevron-right"></i></button>`).join('')}</div>
      </section>
      <div class="log-today">
        <button onclick="navigate('fuel')"><i data-lucide="utensils"></i>Today's fuel <b>${fuel.kcal} kcal</b></button>
        <button onclick="openRecapSheet()"><i data-lucide="chart-column"></i>Training recap <b>${p.history.length} sessions</b></button>
        <button onclick="openSettingsSheet('profile')"><i data-lucide="settings"></i>${p.profileSet ? 'Edit profile' : 'Set up your profile'} <i data-lucide="chevron-right"></i></button>
      </div>
    </div>`;
  lucide.createIcons();
}
function openRecapSheet() {
  const year=todayKey().slice(0,4);
  const yearLogs=P().history.filter(h=>h.date.startsWith(year));
  const summary = list => [list.length+' sessions', list.reduce((v,h)=>v+(h.sets||0),0)+' sets',Math.round(list.reduce((v,h)=>v+(h.vol||0),0)).toLocaleString('en-ZA')+' kg'].join(' · ');
  openSheet(`<div class="space-y-4"><h2 class="text-xl font-black">Training recap</h2>
    <p><b>This week</b><br>${summary(weekLogs())}</p><p><b>${year}</b><br>${summary(yearLogs)}</p>
    <button class="w-full rounded-xl bg-blue-600 text-white font-bold" onclick="exportWorkoutsCSV()">Export workouts as CSV</button>
    <button class="w-full" onclick="closeSheet()">Done</button></div>`);
}
function classPlanner() {
  const date = dayKey(state.planOffset || 0);
  return `<section class="p-4 rounded-3xl bg-white dark:bg-surface space-y-3">
    <h2 class="font-black">Plan a class</h2>
    <p class="text-xs">These are personal reminders. Check availability, book or join the waitlist in your club app.</p>
    <div class="flex overflow-x-auto gap-1">${Array.from({length:8},(_,i)=>`<button class="shrink-0 w-12 rounded-xl text-xs font-bold ${date===dayKey(i)?'bg-blue-600 text-white':''}" onclick="state.planOffset=${i}; renderTrain()">${localDay(i).toLocaleDateString('en-GB',{timeZone:'UTC',weekday:'short'})}<br>${localDay(i).getUTCDate()}</button>`).join('')}</div>
    ${VA_TIMETABLE.map(c=>{
      const id = date+'-'+c.id, planned = (P().bookedClasses||[]).includes(id);
      return `<div class="flex justify-between items-center gap-2 text-sm"><div>${c.title}<br><small>${c.time} · ${c.club}</small></div><button class="px-3 bg-blue-50 dark:bg-blue-950 text-blue-700 dark:text-blue-200 rounded-xl font-bold text-xs" aria-pressed="${planned}" onclick="toggleClassBooking('${id}')">${planned?'Remove':'Plan'}</button></div>`;
    }).join('')}
    <button onclick="openClubQRModal()" class="font-bold text-blue-600 dark:text-blue-300">Club access & bookings →</button></section>`;
}
function toggleClassBooking(id) {
  const list = P().bookedClasses ||= [];
  const idx = list.indexOf(id);
  if (idx<0) list.push(id); else list.splice(idx,1);
  if (saveState()) showToast(idx<0 ? 'Added to your plan' : 'Removed from your plan');
  renderTrain();
}
function openClubQRModal() {
  openSheet(`<div class="space-y-4"><h2 class="text-xl font-black">Club access</h2>
    <p class="text-sm">Use your digital membership card in your club’s app at the gate. That’s also where you can confirm a class or check a waitlist.</p>
    <a class="block bg-blue-600 text-white p-3 rounded-xl font-bold" href="https://www.virginactive.co.za/" target="_blank" rel="noopener noreferrer">Virgin Active South Africa ↗</a>
    <a class="block bg-slate-900 text-white p-3 rounded-xl font-bold" href="https://www.planetfitness.co.za/" target="_blank" rel="noopener noreferrer">Planet Fitness South Africa ↗</a>
    <button class="w-full" onclick="closeSheet()">Done</button></div>`);
}
