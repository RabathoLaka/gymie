// Private Supabase pair, optional at build time. See supabase/DUO.md.
const config = {
  url: import.meta.env?.VITE_DUO_URL || '',
  publishableKey: import.meta.env?.VITE_DUO_PUBLISHABLE_KEY || '',
  vapidPublicKey: import.meta.env?.VITE_DUO_VAPID_PUBLIC_KEY || '',
};
export const enabled = import.meta.env?.VITE_HOUSEHOLD_SERVER !== 'true' &&
  /^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(config.url) &&
  /^sb_publishable_[\w-]+$/.test(config.publishableKey);
export const pushEnabled = enabled && /^[A-Za-z0-9_-]{87}$/.test(config.vapidPublicKey);

const zone = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Africa/Johannesburg' });
const today = () => zone.format(new Date());
const monday = date => {
  const d = new Date(date + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() - (d.getUTCDay() + 6) % 7);
  return d.toISOString().slice(0, 10);
};

// Compatible with v13 partner records. Do not upload workout or route details.
export function pairStats(slot, workouts, trails, date = today()) {
  const week_start = monday(date);
  const mine = row => row.profileKey === slot && !row.demo && row.loggedDate <= date;
  const history = workouts.filter(mine);
  const weekly = row => row.loggedDate >= week_start;
  return {
    week_start,
    sessions: history.length,
    volume_kg: Math.round(history.reduce((n, row) => n + Math.max(0, Number(row.totalVolumeKg) || 0), 0)),
    points: Math.min(900, 100 * history.filter(weekly).length + 50 * trails.filter(mine).filter(weekly).length)
  };
}
let loading;
export function createDuo(slot, notify, message) {
  const bucket = 'gymie-duo';
  let link, disposed = false, showing = false, connecting = false;
  let workouts = [], trails = [];
  const visible = () => showing && !document.hidden && !disposed;
  const showToast = text => { if (!disposed) message(text); };
  const repaint = () => {
    if (disposed) return;
    if (!link) { notify(null); return; }
    const { partner, member, lastRead, pending, readError, live, photos, urls } = link;
    const own = pairStats(slot, workouts, trails);
    notify({
      own, live, pending: pending || readError, connected: Boolean(lastRead),
      other: partner && {...partner, points: partner.week_start === own.week_start ? partner.points : 0},
      photos: photos.map(p => ({id:p.id, own:p.user_id === member.user_id, caption:p.caption, url:urls.get(p.id)}))
    });
  };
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

  async function login(email, password) {
    if (!enabled || link || connecting || disposed) return;
    connecting = true;
    let db;
    try {
      const sdk = await loadSDK();
      if (disposed) return;
      db = sdk.createClient(config.url, config.publishableKey, {
        auth: { detectSessionInUrl: false, persistSession: false },
        global: { fetch: (input, init) => fetch(input, { ...init, cache: 'no-store' }) }
      });
      const { data, error } = await db.auth.signInWithPassword({ email: email.trim(), password });
      if (error || disposed) throw Error('Login unavailable');
      const { data: member } = await db.from('gymie_duo_members').select('user_id,pair_id,slot')
        .eq('user_id', data.user.id).single();
      if (!member || member.slot !== slot || member.user_id !== data.user.id || disposed) throw Error('Pair unavailable');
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
      conn.timer = setInterval(() => { if (!document.hidden) retry(); }, 60000);
      retry();
      repaint();
    } catch {
      if (db && link?.db === db) logout();
      else if (db) closeClient(db);
      showToast('Check your connection, credentials and assigned profile.');
    } finally { connecting = false; }
  }

  function closeClient(db) {
    db.removeAllChannels().catch(() => {});
    db.auth.signOut({scope: 'local'}).finally(() => db.auth.dispose?.()).catch(() => {});
  }

  function logout() {
    const conn = link;
    if (!conn) return;
    disconnect(conn);
    closeClient(conn.db);
  }
  function disconnect(conn) {
    if (link !== conn) return;
    link = null;
    clearInterval(conn.timer);
    conn.db.removeAllChannels().catch(() => {});
    conn.urls.forEach(url => URL.revokeObjectURL(url));
    conn.urls.clear();
    repaint();
  }
  function changed() {
    const conn = link;
    if (!conn || disposed) return;
    const data = { ...conn.member, ...pairStats(slot, workouts, trails) };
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

  async function share(ph) {
    const conn = link;
    if (!conn || conn.busy || ph?.profileKey !== slot ||
        !/^data:image\/(?:png|jpe?g|webp);base64,/i.test(ph.imageData)) return;
    const caption = prompt('Share this photo with your partner? Edit the caption or cancel.', ph.caption || '');
    if (caption == null) return;
    conn.busy = true;
    try {
      // Re-encode locally to bound transfer size and discard camera metadata.
      const img = new Image();
      img.src = ph.imageData;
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
      if (conn !== link) { await store.remove([path(row)]); return; }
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
  let pushBusy = false;
  async function push(apply, times, days) {
    if (pushBusy || !pushEnabled || disposed) return;
    const conn = link;
    if (apply && (!conn || !days.length || !times.length || times.length > 8 ||
        times.some(time => !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)))) {
      showToast('Sign in, select training days and add one to eight times.');
      return;
    }
    pushBusy = true;
    showToast('Updating…');
    let created;
    try {
      if (apply && await Notification.requestPermission() !== 'granted') {
        showToast('Notifications are off in your system settings.');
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
            if (error) { showToast('Stopped on phone. Server clean-up pending.'); return; }
          }
        }
        showToast('Push stopped on this phone.');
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
      showToast('Scheduled on this phone at ' + times.join(', ') + ' SAST.');
    } catch {
      if (created) await created.unsubscribe().catch(() => {});
      showToast('Update not confirmed. Check your connection and try again.');
    } finally { pushBusy = false; }
  }
  const wake = () => { if (!document.hidden) retry(); };
  if (enabled) {
    window.addEventListener('online', retry);
    document.addEventListener('visibilitychange', wake);
  }
  return {
    login, logout, retry, share, remove, push,
    update(newWorkouts, newTrails, visibleNow) {
      workouts = newWorkouts;
      trails = newTrails;
      showing = visibleNow;
      changed();
      if (link && visible()) refresh(link);
    },
    dispose() {
      disposed = true;
      window.removeEventListener('online', retry);
      document.removeEventListener('visibilitychange', wake);
      logout();
    },
  };
}
