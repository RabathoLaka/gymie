// Shared validation runs on the publisher and again on the phone.
(() => {
  const labels = {
    smoothies: 'Smoothies', recipes: 'Snacks & recipes', blood_types: 'Blood types',
    gear: 'Gym gear', walking: 'Walk & hike'
  };
  const topics = Object.keys(labels);
  function exactKeys(value, keys) {
    return !!value && typeof value === 'object' && !Array.isArray(value) &&
      Object.keys(value).length === keys.length &&
      keys.every(key => Object.prototype.hasOwnProperty.call(value, key));
  }
  function safeText(text, min, max) {
    return typeof text === 'string' && text.length >= min && text.length <= max &&
      text === text.trim() && !/[<>@{}`\\]|[\p{Cc}\p{Cf}]|https?:|www\.|\d{7}/iu.test(text);
  }
  function validArticles(articles) {
    if (!exactKeys(articles, topics)) return false;
    const titles = new Set();
    for (const key of topics) {
      const article = articles[key];
      if (!exactKeys(article, ['title', 'body']) ||
          !safeText(article.title, 4, 85) || !safeText(article.body, 120, 900)) return false;
      const text = article.title + ' ' + article.body;
      // The evidence statement is fixed copy. AI supplies only a practical example.
      if (/\b(blood|ABO|(?:type|group)[ -]+(?:AB|[ABO])|genetic\w*|cures?|detox\w*|diagnos\w*|treatments?|disease\w*|medicat\w*|supplements?|guarantee\w*|fat[ -]burn\w*|weight loss|insulin|cortisol|dosage|fasting|injur\w*|miracle\w*|pain|doctor|therapy|therapies)\b/iu.test(text)) return false;
      titles.add(article.title.toLowerCase());
    }
    return titles.size === topics.length && /\b(joburg|jozi|johannesburg|emmarentia|delta park|klipriviersberg|melville)\b/i.test(articles.walking.body);
  }
  function validIssue(data) {
    if (!exactKeys(data, ['date', 'articles']) || typeof data.date !== 'string' ||
        !/^20\d\d-\d\d-\d\d$/.test(data.date)) return false;
    const day = Date.parse(data.date + 'T00:00:00Z');
    return Number.isFinite(day) && new Date(day).toISOString().slice(0, 10) === data.date &&
      day <= Date.now() + 86400000 && validArticles(data.articles);
  }
  if (typeof window === 'undefined') {
    globalThis.GymieJournal = { topics, validArticles, validIssue };
    return;
  }

  const guides = {
    smoothies: [
      ['Banana and oat shake', 'For a filling breakfast, blend a frozen banana with 40 g rolled oats, 250 ml milk, a spoonful of peanut butter and a pinch of cinnamon. Add water if the oats thicken it too much.'],
      ['Berry and spinach', 'Blend 100 g frozen berries, a handful of baby spinach, 150 g plain yoghurt and cold water. Add a spoonful of chia seeds for a thicker shake.'],
      ['Before class', 'Blend a banana with 150 ml orange juice and a handful of ice. Start with a small glass if you prefer something light before a workout.'],
      ['After a walk', 'Blend 100 g pineapple, 100 g plain yoghurt and a little fresh ginger. Top up with cold water and serve over ice.']
    ],
    recipes: [
      ['A snack on the way', 'Pair an apple with biltong or a handful of roasted chickpeas. For a desk snack, try plain yoghurt, berries and chopped almonds.'],
      ['Joburg peri-peri bowl', 'Mix a squeeze of lemon, smoked paprika and a little peri-peri sauce. Toss with cooked chicken or drained canned beans. Spoon over warm cooked rice, then add baby spinach, avocado and pickled red onion.']
    ],
    blood_types: [
      ['Planning for two', 'Choose a shared base such as rice, samp or roast vegetables. Let each person add their preferred beans, eggs or cooked chicken. Adjust portions to your appetite, preferences and any advice from your own clinician.'],
      ['Training together', 'Pick a route that suits both of you. If your paces differ, agree on a meeting point or a turn-around time before setting off.']
    ],
    gear: [
      ['What will you use?', 'Start with the movement you repeat most. For pulling exercises, ask a trainer to demonstrate straps before buying. Check that wrist wraps, gloves and knee sleeves fit comfortably and allow free movement.'],
      ['Space at home', 'For a small training area, compare a fabric resistance band with a skipping rope. A rope needs clear floor space and overhead clearance. Try the gym’s foam roller or massage gun before buying one.']
    ],
    walking: [
      ['Find a familiar stretch', 'Choose a short stretch at Emmarentia or Delta Park in daylight. Check access, weather and local conditions before leaving. If conditions change, keep an indoor option ready.'],
      ['Make the next outing easier to plan', 'Note your start point, time and how the walk felt. Use the same route next time, or add a short detour if you feel comfortable.']
    ]
  };
  const storageKey = 'gymie.journal.v1';
  let saved = null;
  let pending = null;
  let checked = 0;
  try {
    const local = JSON.parse(localStorage.getItem(storageKey));
    if (validIssue(local)) saved = local;
  } catch { /* Private browsing can restrict storage. */ }

  async function refresh() {
    if (pending) return pending;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    pending = (async () => {
      try {
        const response = await fetch('./journal.json', {
          cache: 'no-store', credentials: 'omit', redirect: 'error', signal: controller.signal
        });
        if (!response.ok) throw new Error();
        const data = await response.json();
        if (exactKeys(data, ['issue']) && data.issue === null) return 'No new issue yet';
        if (!validIssue(data)) throw new Error();
        if (saved && data.date <= saved.date) return 'No newer issue';
        saved = data;
        try { localStorage.setItem(storageKey, JSON.stringify(data)); } catch { /* Session only. */ }
        return 'New issue available';
      } catch {
        return saved ? 'Could not check for updates. Showing your saved issue.' : 'Showing the built-in guides. Try again when online.';
      } finally {
        checked = Date.now();
        clearTimeout(timer);
      }
    })();
    try { return await pending; } finally { pending = null; }
  }
  window.openJournalModal = function openJournalModal(requested) {
    const topic = topics.includes(requested) ? requested : ({ simple: 'recipes', blood: 'blood_types' })[requested] || 'smoothies';
    if (!topics.includes(topic)) return;
    const image = typeof V13_IMGS === 'undefined' ? '' :
      topic === 'walking' ? V13_IMGS.trail : topic === 'gear' ? V13_IMGS.studio : V13_IMGS.food;
    openSheet(`
      <div id="gymie-journal" class="space-y-3">
        <div class="flex items-center justify-between gap-2">
          <div>
            <p data-edition class="text-xs font-bold text-blue-600 dark:text-blue-400"></p>
            <h2 class="text-lg font-black">Gymie AI Coach Journal</h2>
          </div>
          <button onclick="closeSheet()" aria-label="Close journal" style="min-width:44px;min-height:44px" class="rounded-full bg-slate-100 dark:bg-surface2 font-bold">✕</button>
        </div>
        ${image ? `<img src="${image}" alt="" class="w-full h-32 object-cover rounded-2xl">` : ''}
        <div class="flex gap-1.5 overflow-x-auto pb-1" role="group" aria-label="Topics">
          ${topics.map(key => `<button data-topic="${key}" aria-pressed="${topic === key}" style="min-height:44px" class="px-3 rounded-full text-xs font-bold whitespace-nowrap ${topic === key ? 'bg-blue-600 text-white' : 'bg-slate-100 dark:bg-surface2'}">${labels[key]}</button>`).join('')}
        </div>
        ${topic === 'blood_types' ? `<p class="text-sm leading-relaxed">Evidence does not support choosing a diet by blood group. The same ideas below are open to people with A, B, AB or O blood. <a class="underline" target="_blank" rel="noopener noreferrer" href="https://pubmed.ncbi.nlm.nih.gov/23697707/">Read the systematic review</a>.</p>` : ''}
        <article hidden class="space-y-2">
          <h3 class="text-base font-black"></h3>
          <p class="text-sm leading-relaxed"></p>
          <small>AI generated for general information. Check details before relying on them.</small>
        </article>
        ${guides[topic].map(([title, body]) => `<section class="p-3.5 rounded-2xl bg-slate-50 dark:bg-surface2"><h3 class="text-sm font-bold">${title}</h3><p class="mt-1 text-sm leading-relaxed text-slate-600 dark:text-slate-300">${body}</p></section>`).join('')}
        <button data-update style="min-height:44px" class="w-full rounded-xl bg-slate-900 dark:bg-white dark:text-slate-900 text-white text-sm font-bold">Check for updates</button>
        <p data-result role="status" class="text-xs"></p>
      </div>
    `);
    const root = document.getElementById('gymie-journal');
    const update = root.querySelector('[data-update]');
    const tabs = root.querySelectorAll('[data-topic]');
    for (const tab of tabs) {
      tab.onclick = () => openJournalModal(tab.dataset.topic);
      if (tab.dataset.topic === topic) tab.parentElement.scrollLeft = tab.offsetLeft - tabs[0].offsetLeft;
    }
    function render() {
      const edition = root.querySelector('[data-edition]');
      edition.textContent = 'Built-in guides';
      if (!saved) return;
      edition.textContent = 'Issue of ' + new Date(saved.date + 'T12:00:00Z').toLocaleDateString('en-GB', {
        day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Africa/Johannesburg'
      });
      const article = root.querySelector('article');
      article.querySelector('h3').textContent = saved.articles[topic].title;
      article.querySelector('p').textContent = saved.articles[topic].body;
      article.hidden = false;
    }
    async function check(manual) {
      update.disabled = true;
      update.textContent = 'Checking…';
      const status = await refresh();
      if (!root.isConnected) return;
      render();
      update.disabled = false;
      update.textContent = 'Check for updates';
      if (manual) root.querySelector('[data-result]').textContent = status;
    }
    update.onclick = () => check(true);
    render();
    if (pending || Date.now() - checked > 15 * 60 * 1000) check(false);
  };
})();
