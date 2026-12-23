/* Optional partner sync. See supabase/DUO.md before enabling. */
window.GymieDuo = (() => {
  'use strict';
  const config = { url: '', publishableKey: '', vapidPublicKey: '' };
  const enabled = /^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(config.url)
    && /^sb_publishable_[\w-]+$/.test(config.publishableKey);
  const bucket = 'gymie-duo';
  const zone = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Africa/Johannesburg' });
  const today = () => zone.format(new Date());
  const monday = date => {
    const d = new Date(date + 'T00:00:00Z');
    d.setUTCDate(d.getUTCDate() - (d.getUTCDay() + 6) % 7);
    return d.toISOString().slice(0, 10);
  };
  function score(profile) {
    const end = today(), start = monday(end);
    const count = list => (list || []).filter(log => !log.demo && log.date >= start && log.date <= end).length;
    return Math.min(900, 100 * count(profile.history) + 50 * count(profile.recoveryLogs));
  }

  let link, loading;
  const escape = value => String(value).replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[c]);
  const visible = () => !document.hidden && state.nav === 'progress' && state.progressTab === 'community';
  function repaint() {
    if (!visible()) return;
    const scroller = document.getElementById('main-scroll');
    const offset = scroller?.scrollTop;
    renderProgress();
    if (scroller) scroller.scrollTop = offset;
  }
  const button = 'px-3 py-2 rounded-xl bg-blue-600 text-white text-xs font-bold min-h-[44px]';
  function panel() {
    if (!enabled) return '';
    const conn = link;
    if (!conn) return `<section class="rounded-3xl p-4 bg-white dark:bg-surface space-y-2">
      <h3 class="font-bold">Private partner sync</h3>
      <p class="text-sm">This board is on your phone. Sign in to share scores and selected photos with your partner.</p>
      <button class="${button}" onclick="GymieDuo.login()">Connect this profile</button></section>`;
    if (state.activeProfile !== conn.member.slot) return `<button class="${button}" onclick="GymieDuo.logout()">Disconnect other profile</button>`;
    if (Date.now() - conn.lastRead > 60000 && !conn.reading) queueMicrotask(() => refresh(conn));
    return `<section class="rounded-3xl p-4 bg-white dark:bg-surface space-y-2">
      <div class="flex items-center justify-between gap-2">
        <h3 class="font-bold">Private partner sync</h3>
        <button class="${button}" onclick="GymieDuo.logout()">Sign out</button>
      </div>
      <p role="status" class="text-sm">${conn.pending || conn.readError ? 'Sync pending. Check your connection.' :
        !conn.lastRead ? 'Connecting…' : conn.live ? 'Connected in real time.' : 'Connected. Refreshing periodically.'}
        ${!conn.partner ? 'Waiting for your partner’s first sync.' : ''}</p>
      <button class="text-sm font-bold text-blue-600 min-h-[44px]" onclick="GymieDuo.retry()">Refresh now</button>
      ${conn.photos.length ? `<h4 class="font-bold">Shared photos</h4>
      <div class="grid grid-cols-2 gap-2">
        ${conn.photos.map(ph => `<figure class="rounded-2xl overflow-hidden bg-slate-50 dark:bg-surface2">
          ${conn.urls.has(ph.id) ? `<img loading="lazy" class="w-full h-28 object-cover" src="${conn.urls.get(ph.id)}" alt="${escape(ph.caption)}">` : '<p class="p-2 text-xs">Photo unavailable</p>'}
          <figcaption class="p-2 text-xs break-words">${ph.user_id === conn.member.user_id ? 'You' : 'Partner'} · ${escape(ph.caption)}</figcaption>
          ${ph.user_id === conn.member.user_id ? `<button class="px-2 text-sm min-h-[44px] text-rose-600" onclick="GymieDuo.remove('${escape(ph.id)}')">Unshare</button>` : ''}
        </figure>`).join('')}
      </div>` : '<p class="text-sm">Choose a local photo below to share it.</p>'}
    </section>`;
  }
  function rows(local) {
    if (!link || state.activeProfile !== link.member.slot) return local;
    const other = link.partner;
    return local.flatMap(row => {
      const slot = row.badge === 'M' ? 'male' : 'female';
      if (slot === link.member.slot) return [row];
      if (slot !== other?.slot) return [];
      return [{ ...row, sess: other.sessions, vol: other.volume_kg,
        pts: other.week_start === monday(today()) ? other.points : 0 }];
    });
  }

  function loadSDK() {
    if (!loading) loading = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.121.0/dist/umd/supabase.js';
      script.integrity = 'sha384-8iyj9fdzaHyaEbnrpV+/XO7DfQDpyCLUCXjvf8ZUSCdo2V6Tl2aFEkgp+PKsaN+p';
      script.crossOrigin = 'anonymous';
      script.onload = () => resolve(window.supabase);
      script.onerror = () => { loading = null; reject(new Error('SDK unavailable')); };
      document.head.append(script);
    });
    return loading;
  }

  function login() {
    if (!enabled || link) return;
    openSheet(`<form id="duo-login" class="space-y-3">
      <h2 class="font-bold">Connect ${escape(state.profiles[state.activeProfile].name)}</h2>
      <p class="text-sm">Share this profile’s weekly points, session count and total kg with your partner while signed in. Photos stay on this phone until you share them. Your last shared totals and photos remain available after sign out.</p>
      <label class="block text-sm">Email<input class="w-full p-3 rounded-xl bg-slate-100 dark:bg-surface2 text-base" type="email" autocomplete="username" required></label>
      <label class="block text-sm">Password<input class="w-full p-3 rounded-xl bg-slate-100 dark:bg-surface2 text-base" type="password" autocomplete="current-password" required></label>
      <p role="alert" class="text-sm text-rose-600"></p>
      <button type="submit" class="${button}">Sign in and share scores</button>
      <button type="button" class="p-3 text-sm" onclick="this.form.reset();closeSheet()">Cancel</button>
    </form>`);
    const form = document.getElementById('duo-login');
    const slot = state.activeProfile;
    form.onsubmit = async event => {
      event.preventDefault();
      const [email, password, submit] = form.elements;
      if (submit.disabled) return;
      submit.disabled = true;
      form.querySelector('[role=alert]').textContent = 'Connecting…';
      let db;
      try {
        const sdk = await loadSDK();
        db = sdk.createClient(config.url, config.publishableKey, {
          auth: { detectSessionInUrl: false, persistSession: false },
          global: { fetch: (input, init) => fetch(input, { ...init, cache: 'no-store' }) }
        });
        const { data, error } = await db.auth.signInWithPassword({ email: email.value.trim(), password: password.value });
        password.value = '';
        if (error) throw error;
        const { data: member } = await db.from('gymie_duo_members').select('user_id,pair_id,slot')
          .eq('user_id', data.user.id).single();
        if (!member || member.slot !== slot || state.activeProfile !== slot || !form.isConnected ||
          form.closest('.hidden') || link) throw new Error('Pair unavailable');
        closeSheet();
        form.reset();
        const conn = link = { db, member, urls: new Map(), photos: [], lastRead: 0 };
        db.auth.onAuthStateChange(event => {
          if (event === 'SIGNED_OUT' && link === conn) disconnect(conn);
        });
        const channel = db.channel('duo-' + member.pair_id);
        for (const table of ['gymie_duo_photos','gymie_duo_scores']) {
          for (const event of ['INSERT','UPDATE']) {
            channel.on('postgres_changes', { event, schema: 'public', table, filter: 'pair_id=eq.' + member.pair_id },
              () => refresh(conn));
          }
        }
        channel.subscribe(status => {
          if (link !== conn) return;
          conn.live = status === 'SUBSCRIBED';
          if (conn.live) refresh(conn);
          else repaint();
        });
        conn.timer = setInterval(() => { if (visible()) retry(); }, 60000);
        retry();
        repaint();
      } catch {
        if (db && link?.db === db) logout();
        else if (db) db.auth.signOut({scope: 'local'}).finally(() => db.auth.dispose()).catch(() => {});
        form.querySelector('[role=alert]').textContent = 'Check your connection, credentials and assigned profile.';
      } finally {
        password.value = '';
        submit.disabled = false;
      }
    };
  }

  function disconnect(conn) {
    if (link !== conn) return;
    link = null;
    clearInterval(conn.timer);
    conn.db.auth.dispose().catch(() => {});
    conn.db.removeAllChannels().catch(() => {});
    conn.urls.forEach(url => URL.revokeObjectURL(url));
    conn.urls.clear();
    repaint();
  }
  function logout() {
    const conn = link;
    if (!conn) return;
    disconnect(conn);
    conn.db.auth.signOut({scope: 'local'}).catch(() => {});
  }
  function changed() {
    const conn = link;
    if (!conn) return;
    if (state.activeProfile !== conn.member.slot) return logout();
    const p = state.profiles[conn.member.slot];
    const history = (p.history || []).filter(h => !h.demo);
    const data = { ...conn.member, sessions: history.length,
      volume_kg: Math.round(history.reduce((a,h) => a + (Number(h.vol) || 0), 0)),
      week_start: monday(today()), points: score(p) };
    const version = JSON.stringify(data);
    if (conn.writing) { conn.dirty = true; return; }
    if (version === conn.written && !conn.pending) return;
    conn.writing = true;
    conn.db.from('gymie_duo_scores').upsert(data, { onConflict: 'user_id' })
      .throwOnError().then(() => { conn.written = version; conn.pending = false; })
      .catch(() => { conn.pending = true; })
      .finally(() => {
        if (conn !== link) return;
        conn.writing = false;
        repaint();
        if (conn.dirty) { conn.dirty = false; changed(); }
      });
  }
  const path = ph => ph.pair_id + '/' + ph.user_id + '/' + ph.id + '.jpg';
  async function refresh(conn) {
    if (conn !== link || !visible()) return;
    if (conn.reading) { conn.again = true; return; }
    conn.reading = true;
    try {
      const { db, member } = conn;
      const [scores, photos] = await Promise.all([
        db.from('gymie_duo_scores').select('slot,sessions,volume_kg,week_start,points')
          .eq('pair_id', member.pair_id).throwOnError(),
        db.from('gymie_duo_photos').select('id,user_id,pair_id,caption').eq('pair_id',member.pair_id)
          .eq('removed',false).order('created_at',{ascending:false}).limit(12).throwOnError()
      ]);
      if (link !== conn) return;
      conn.partner = scores.data.find(row => row.slot !== member.slot);
      conn.photos = photos.data;
      conn.readError = false;
      conn.urls.forEach((url,id) => {
        if (!conn.photos.some(ph => ph.id === id)) { URL.revokeObjectURL(url); conn.urls.delete(id); }
      });
      await Promise.all(conn.photos.filter(ph => !conn.urls.has(ph.id)).map(async ph => {
        const { data } = await db.storage.from(bucket).download(path(ph));
        if (link === conn && data?.type === 'image/jpeg') conn.urls.set(ph.id, URL.createObjectURL(data));
      }));
    } catch { conn.readError = true; }
    finally {
      conn.reading = false;
      conn.lastRead = Date.now();
      if (link === conn) {
        repaint();
        if (conn.again) { conn.again = false; refresh(conn); }
      }
    }
  }
  function retry() {
    changed();
    if (link) refresh(link);
  }

  function canShare(photo) {
    return link && link.member.slot === state.activeProfile && photo &&
      (photo.profileId ? photo.profileId === state.activeProfile : photo.author === state.profiles[state.activeProfile].name)
      && /^data:image\/(?:png|jpe?g|webp);base64,/i.test(photo.img);
  }
  function shareButton(photo) {
    const idx = state.communityPhotos?.indexOf(photo) ?? -1;
    if (idx < 0 || !canShare(photo)) return '';
    return `<button class="text-sm text-blue-600 min-h-[44px]" onclick="GymieDuo.share(${idx})">Share with partner</button>`;
  }
  async function share(idx) {
    const conn = link, ph = state.communityPhotos?.[idx];
    if (!canShare(ph) || conn.busy) return;
    const caption = prompt('Share this photo with your partner? Edit the caption or cancel.', ph.caption || '');
    if (caption == null) return;
    conn.busy = true;
    try {
      // Re-encode locally to bound transfer size and discard camera metadata.
      const img = new Image();
      img.src = ph.img;
      await img.decode();
      const canvas = document.createElement('canvas');
      const scale = Math.min(1, 960 / Math.max(img.naturalWidth,img.naturalHeight));
      canvas.width = Math.max(1,Math.round(img.naturalWidth * scale));
      canvas.height = Math.max(1,Math.round(img.naturalHeight * scale));
      canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);
      const blob = await new Promise(resolve => canvas.toBlob(resolve,'image/jpeg',0.78));
      if (!blob || blob.size > 1048576) throw new Error('Photo size');
      if (conn !== link) return;
      const row = { ...conn.member, id: crypto.randomUUID(), caption: Array.from(caption.trim()).slice(0,120).join('') };
      const store = conn.db.storage.from(bucket);
      const upload = await store.upload(path(row), blob, { contentType:'image/jpeg', cacheControl:'0' });
      if (upload.error) throw upload.error;
      if (conn !== link) return;
      const insert = await conn.db.from('gymie_duo_photos').insert(row);
      if (insert.error) {
        if (insert.status >= 400 && insert.status < 500) await store.remove([path(row)]);
        throw insert.error;
      }
      if (conn === link) { showToast('Shared with your partner'); refresh(conn); }
    } catch { showToast('Could not confirm sharing. Refresh to check.'); }
    finally { conn.busy = false; }
  }
  async function remove(id) {
    const conn = link;
    const ph = conn?.photos.find(p => p.id === id && p.user_id === conn.member.user_id);
    if (!ph || !confirm('Remove this photo from your shared wall?')) return;
    try {
      await conn.db.from('gymie_duo_photos').update({ removed:true, caption:'' }).eq('id',id)
        .select('id').single().throwOnError();
      refresh(conn);
      const { error } = await conn.db.storage.from(bucket).remove([path(ph)]);
      showToast(error ? 'Hidden. Storage clean-up pending.' : 'Removed from the shared wall');
    } catch { showToast('Removal not confirmed. Refresh to check.'); }
  }
  function pushControls() {
    if (!enabled || !config.vapidPublicKey) return '';
    if (!('serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window))
      return '<p class="text-sm">On iPhone, add Gymie to your Home Screen and open it there for notifications.</p>';
    return `<div class="space-y-2">
      <h4 class="font-bold">Push notifications</h4>
      <p class="text-sm">The last applied schedule runs on workout days in Johannesburg time, even after sign out. Apply again after editing times or rest days. Stop here to cancel.</p>
      ${link ? `<button class="${button}" onclick="GymieDuo.push(true)">Apply push schedule</button>` :
        '<p class="text-sm">Connect in Progress › Duo &amp; Club to apply your schedule.</p>'}
      <button class="p-3 text-sm font-bold text-rose-600" onclick="GymieDuo.push(false)">Stop on this phone</button>
      <p id="duo-push-note" class="text-sm" role="status"></p>
    </div>`;
  }
  let pushBusy = false;
  async function push(apply) {
    if (pushBusy || !enabled || !config.vapidPublicKey) return;
    const conn = link, prefs = state.profiles[state.activeProfile].prefs || {};
    const note = document.getElementById('duo-push-note');
    if (!note) return;
    const times = [...new Set(prefs.reminders || [])];
    const days = [0,1,2,3,4,5,6].filter(day => !(prefs.restDays || []).includes(day));
    if (apply && (!conn || !prefs.remindersOn || !days.length || !times.length || times.length > 8)) {
      note.textContent = 'Sign in, enable reminders and choose 1 to 8 times and at least one training day.';
      return;
    }
    pushBusy = true;
    note.textContent = 'Updating…';
    let created;
    try {
      if (apply && await Notification.requestPermission() !== 'granted') {
        note.textContent = 'Notifications are off in your system settings.';
        return;
      }
      const registration = await navigator.serviceWorker.getRegistration();
      if (!registration?.active) throw Error('Worker unavailable');
      const manager = registration.pushManager;
      let sub = await manager.getSubscription();
      if (!apply) {
        if (sub) {
          if (!await sub.unsubscribe()) throw Error('Unsubscribe failed');
          if (conn) {
            const { error } = await conn.db.from('gymie_duo_push').delete()
              .eq('user_id', conn.member.user_id).eq('endpoint', sub.endpoint);
            if (error) { note.textContent = 'Stopped on phone. Server clean-up pending.'; return; }
          }
        }
        note.textContent = 'Push stopped on this phone.';
        return;
      }
      if (!sub) {
        const base64 = config.vapidPublicKey.replace(/-/g,'+').replace(/_/g,'/');
        const applicationServerKey = Uint8Array.from(atob(base64), c => c.charCodeAt(0));
        sub = created = await manager.subscribe({ userVisibleOnly: true, applicationServerKey });
      }
      if (link !== conn) throw Error('Account changed');
      const { endpoint, keys } = sub.toJSON();
      await conn.db.from('gymie_duo_push').upsert({
        user_id: conn.member.user_id, endpoint, p256dh: keys.p256dh, auth_key: keys.auth, times, days
      }, { onConflict: 'user_id' }).throwOnError();
      note.textContent = 'Scheduled on this phone at ' + times.join(', ') + ' SAST.';
    } catch {
      if (created) await created.unsubscribe().catch(() => {});
      note.textContent = 'Update not confirmed. Check your connection and try again.';
    } finally { pushBusy = false; }
  }
  if (enabled) {
    window.addEventListener('online',retry);
    document.addEventListener('visibilitychange',() => { if (!document.hidden) retry(); });
  }
  return { pushControls, push, score, today, panel, rows, shareButton, login, logout, changed, retry, share, remove };
})();
