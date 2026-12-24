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
  globalThis.GymieJournal = { topics, validArticles, validIssue };
})();
