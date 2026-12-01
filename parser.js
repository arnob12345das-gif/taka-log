/* Expense phrase parser — turns "spent 80tk on expressway" into {amount, category, item}.
   Works fully offline. Shared by the app (browser) and the tests (node). */
(function (root) {
  const DEFAULT_RULES = {
    Tolls: ['expressway', 'express way', 'express', 'expressway toll', 'expressway tolls', 'elevated expressway', 'toll', 'bridge toll', 'padma bridge', 'bridge', 'flyover', 'highway toll'],
    Transport: ['uber', 'pathao', 'obhai', 'rickshaw', 'cng', 'auto rickshaw', 'bus', 'metro', 'metro rail', 'train', 'taxi', 'ride', 'fare', 'launch', 'ferry', 'bus ticket', 'train ticket'],
    Fuel: ['fuel', 'petrol', 'octane', 'diesel', 'refuel', 'filling station', 'gas station', 'pump'],
    Car: ['car', 'steering', 'tyre', 'tire', 'tyres', 'mechanic', 'servicing', 'car service', 'car wash', 'parking', 'garage', 'spare parts', 'engine', 'brake', 'brakes', 'car battery', 'oil change', 'mobil', 'driver', 'driver salary', 'workshop'],
    Food: ['food', 'lunch', 'dinner', 'breakfast', 'snack', 'snacks', 'coffee', 'tea', 'cha', 'restaurant', 'cafe', 'foodpanda', 'pathao food', 'burger', 'pizza', 'biryani', 'kacchi', 'juice', 'drinks', 'dessert', 'sweets', 'meal', 'iftar', 'sehri'],
    Groceries: ['grocery', 'groceries', 'bazaar', 'bazar', 'kacha bazar', 'vegetables', 'fish', 'meat', 'chicken', 'beef', 'mutton', 'rice', 'chaldal', 'shwapno', 'meena bazar', 'milk', 'eggs', 'fruits', 'cooking oil', 'household'],
    Bills: ['bill', 'electricity', 'electric bill', 'current bill', 'internet', 'wifi', 'wi-fi', 'broadband', 'gas bill', 'water bill', 'recharge', 'mobile recharge', 'phone bill', 'flexiload', 'dish', 'cable', 'service charge'],
    Rent: ['rent', 'house rent', 'flat rent', 'office rent'],
    Shopping: ['shopping', 'clothes', 'shirt', 'tshirt', 't-shirt', 'pants', 'shoes', 'sneakers', 'daraz', 'gift', 'watch', 'gadget', 'phone', 'mobile phone', 'laptop', 'perfume', 'panjabi'],
    Health: ['medicine', 'medicines', 'pharmacy', 'doctor', 'hospital', 'clinic', 'medical', 'lab test', 'checkup', 'dentist'],
    Subscriptions: ['vpn', 'nordvpn', 'nord vpn', 'expressvpn', 'express vpn', 'surfshark', 'adobe', 'office 365', 'microsoft 365', 'amazon prime', 'prime video', 'apple music', 'youtube', 'disney', 'zee5', 'bongo', 'toffee', 'subscription', 'netflix', 'spotify', 'youtube premium', 'chatgpt', 'claude', 'icloud', 'google one', 'hoichoi', 'chorki', 'canva'],
    Office: ['office', 'team', 'client', 'software', 'stationery', 'printing', 'courier', 'domain', 'hosting', 'ads', 'facebook ads', 'equipment'],
    Personal: ['haircut', 'salon', 'barber', 'gym', 'laundry', 'grooming'],
    Travel: ['flight', 'air ticket', 'hotel', 'travel', 'trip', 'visa', 'resort', 'tour'],
    Family: ['family', 'school', 'school fees', 'tuition', 'kids'],
    Entertainment: ['movie', 'cinema', 'game', 'games', 'concert', 'outing', 'hangout'],
    Charity: ['donation', 'zakat', 'charity', 'sadaqah', 'sadka']
  };

  const ONES = { zero: 0, a: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19 };
  const TENS = { twenty: 20, thirty: 30, forty: 40, fourty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
  const BIG = { k: 1000, thousand: 1000, thousands: 1000, lakh: 100000, lakhs: 100000, lac: 100000, lacs: 100000, crore: 10000000, crores: 10000000 };
  const BDT_WORDS = new Set(['tk', 'tk.', 'taka', 'takas', 'bdt', 'tak', 'takah']);
  const USD_WORDS = new Set(['usd', 'dollar', 'dollars', 'bucks', 'buck']);
  const CURRENCY = new Set([...BDT_WORDS, ...USD_WORDS]);
  // Earnings: words that mean money came in
  const INCOME_RE = /\b(earned|earn|earning|earnings|received|receive|got paid|get paid|getting paid|income|salary|paycheck|revenue|sold|credited|deposited|profit|commission|bonus|refund|refunded|cashback|payment from|paid by|invoice paid|client paid|from (?:a |the |my )?client)\b/;
  const INCOME_RULES = {
    'Salary': ['salary', 'paycheck', 'wage', 'wages', 'payroll'],
    'Client payment': ['client', 'invoice', 'project', 'channel', 'upwork', 'fiverr', 'payoneer', 'retainer'],
    'Freelance': ['freelance', 'gig', 'thumbnail', 'thumbnails', 'video', 'videos', 'editing', 'edits', 'edit', 'design', 'voiceover', 'script', 'scripts', 'website'],
    'Business': ['business', 'sales', 'sold', 'revenue', 'profit', 'shop', 'agency'],
    'Ad revenue': ['adsense', 'youtube', 'ads revenue', 'ad revenue', 'sponsorship', 'sponsor'],
    'Investment': ['dividend', 'interest', 'investment', 'stock', 'stocks', 'shares', 'crypto'],
    'Bonus': ['bonus', 'commission', 'tip', 'tips'],
    'Refund': ['refund', 'refunded', 'cashback', 'cash back', 'returned'],
    'Gift': ['gift', 'salami', 'eid salami', 'present']
  };
  const INCOME_FILLER = new Set(['earned', 'earn', 'earning', 'earnings', 'received', 'receive', 'got', 'get', 'getting', 'income', 'credited', 'deposited', 'paid', 'by', 'payment']);
  const FILLER = new Set(['got', 'get', 'amount', 'another', 'also', 'more', 'had', 'it\'s', 'its', 'it', 'is', 'was', 'were', 'add', 'new', 'entry', 'entries', 'expense', 'hey', 'hi', 'hello', 'ok', 'okay', 'so', 'please', 'pls', 'um', 'uh', 'umm', 'well', 'yo', 'bro', 'also', 'again', 'actually', 'basically', 'i', 'im', "i'm", 'ive', "i've", 'have', 'has', 'had', 'just', 'spent', 'spend', 'spending', 'paid', 'pay', 'paying', 'bought', 'buy', 'gave', 'cost', 'costs', 'expense', 'expenses', 'log', 'add', 'today', 'yesterday', 'and', 'only', 'total', 'of', 'worth', 'around', 'about', 'like']);
  const LEAD = new Set(['on', 'for', 'at', 'to', 'in', 'the', 'a', 'an', 'my', 'from', 'into', 'as']);

  // Join letters spelled out one by one ("n o r d space v p n" -> "nord vpn"); "space" marks a gap between words
  function joinSpelled(str) {
    const t = str.split(' '), out = [];
    for (let i = 0; i < t.length;) {
      if (/^[a-z]$/.test(t[i])) {
        let j = i, word = '';
        while (j < t.length && /^[a-z]$/.test(t[j])) word += t[j++];
        if (word.length >= 2) { out.push(word); i = j; if (t[i] === 'space') i++; continue; }
      }
      if (t[i] === 'space' && /^[a-z]$/.test(t[i + 1] || '') && /^[a-z]$/.test(t[i + 2] || '')) { i++; continue; }
      out.push(t[i]); i++;
    }
    return out.join(' ');
  }

  function normalize(s) {
    return String(s || '')
      .toLowerCase()
      .replace(/[০-৯]/g, d => String('০১২৩৪৫৬৭৮৯'.indexOf(d)))
      .replace(/৳/g, ' tk ')
      .replace(/\$/g, ' usd ')
      .replace(/(\d),(?=\d)/g, '$1')            // 1,50,000 -> 150000
      .replace(/(\d)([a-z])/g, '$1 $2')        // 80tk -> 80 tk, 2k -> 2 k
      .replace(/([a-z])(\d)/g, '$1 $2')        // tk80 -> tk 80
      .replace(/[^a-z0-9.\-'& ]+/g, ' ')
      .replace(/\b(taker|tucker|takka|taca|tako|thaka|takah|takas|tak a)\b/g, 'taka')
      .replace(/\bexpress ?ways?\b/g, 'expressway')
      .replace(/\bt k\b/g, 'tk')
      .replace(/\.(?!\d)/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/^.*$/, m => joinSpelled(m));
  }

  // Find runs of number tokens; returns [{value, start, end}] (token indexes, end exclusive)
  function numberRuns(tokens) {
    const runs = [];
    let i = 0;
    while (i < tokens.length) {
      const t = tokens[i];
      const isNum = /^\d+(\.\d+)?$/.test(t) || (t in ONES && t !== 'a') || t in TENS || (t === 'a' && (tokens[i + 1] === 'hundred' || tokens[i + 1] in BIG));
      if (!isNum) { i++; continue; }
      let total = 0, cur = 0, j = i, lastKind = '', sawDigit = false;
      for (; j < tokens.length; j++) {
        const w = tokens[j];
        if (/^\d+(\.\d+)?$/.test(w)) {
          if (sawDigit || lastKind) break; // "80 150" or "one 145000" are separate numbers
          cur += parseFloat(w); sawDigit = true; lastKind = 'digit';
        } else if (w in ONES && !(w === 'a' && j > i)) {
          if (lastKind === 'digit' || lastKind === 'ones') break;
          cur += ONES[w]; lastKind = 'ones';
        } else if (w in TENS) {
          if (lastKind === 'digit' || lastKind === 'tens') break;
          // "one fifty" (spoken 150) — a single ones-word followed by a tens-word
          if (lastKind === 'ones' && cur > 0 && cur < 20) cur = cur * 100 + TENS[w];
          else cur += TENS[w];
          lastKind = 'tens';
        } else if (w === 'hundred' || w === 'hundreds') {
          cur = (cur || 1) * 100; lastKind = 'hundred';
        } else if (w in BIG) {
          if (lastKind === 'big' && !cur) break;
          total += (cur || 1) * BIG[w]; cur = 0; lastKind = 'big';
        } else if (w === 'and' && lastKind && lastKind !== 'digit' && j + 1 < tokens.length && (tokens[j + 1] in ONES || tokens[j + 1] in TENS)) {
          continue;
        } else break;
      }
      const value = Math.round((total + cur) * 100) / 100;
      if (value > 0) runs.push({ value, start: i, end: j });
      i = Math.max(j, i + 1);
    }
    return runs;
  }

  function titleCase(s) {
    return s.replace(/\b[a-z]/g, c => c.toUpperCase()).trim();
  }

  function buildRuleList(userRules) {
    const list = [];
    for (const [kw, cat] of Object.entries(userRules || {})) list.push({ kw: normalize(kw), cat, user: true });
    for (const [cat, kws] of Object.entries(DEFAULT_RULES)) for (const kw of kws) list.push({ kw: normalize(kw), cat, user: false });
    return list.filter(r => r.kw);
  }

  function categorize(text, userRules, knownCats) {
    const t = ' ' + normalize(text) + ' ';
    let best = null;
    for (const r of buildRuleList(userRules)) {
      const re = new RegExp('(^|[^a-z0-9])' + r.kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + 's?(?=$|[^a-z0-9])');
      if (re.test(t)) {
        const score = (r.user ? 1000 : 0) + r.kw.length;
        if (!best || score > best.score) best = { cat: r.cat, score };
      }
    }
    if (best) return best.cat;
    // The item itself names an existing category ("150 on office")
    for (const c of knownCats || []) if (normalize(text) === normalize(c)) return c;
    return 'Other';
  }

  function categorizeIncome(text, userRules) {
    const t = ' ' + normalize(text) + ' ';
    for (const [kw, cat] of Object.entries(userRules || {})) if (Object.keys(INCOME_RULES).includes(cat) && t.includes(' ' + normalize(kw) + ' ')) return cat;
    let best = null;
    for (const [cat, kws] of Object.entries(INCOME_RULES)) for (const kw of kws) {
      const k = normalize(kw);
      if (new RegExp('(^|[^a-z0-9])' + k + 's?(?=$|[^a-z0-9])').test(t) && (!best || k.length > best.len)) best = { cat, len: k.length };
    }
    return best ? best.cat : 'Other income';
  }

  function parse(raw, opts) {
    opts = opts || {};
    let s = normalize(raw);
    let forced = null;
    // "... under office", "... category office", "... in office category"
    const m = s.match(/\b(?:under|category|cat)\s+([a-z][a-z &\-]*?)(?:\s+category)?$/) || s.match(/\bin\s+([a-z][a-z &\-]*?)\s+category$/);
    if (m) { forced = m[1].trim(); s = s.slice(0, m.index).trim(); }
    let dayOffset = /\byesterday\b/.test(s) ? -1 : 0;
    const type = opts.type || (INCOME_RE.test(s) && !/\b(spent|spend|bought|expense)\b/.test(s) ? 'income' : 'expense');

    const tokens = s.split(' ').filter(Boolean);
    const runs = numberRuns(tokens);
    if (!runs.length) return { ok: false, error: 'No amount found — say something like "spent 80 taka on expressway".' };
    // Prefer the number next to a currency word
    let pick = runs.find(r => CURRENCY.has(tokens[r.end]) || CURRENCY.has(tokens[r.start - 1])) || runs[0];

    const near = [tokens[pick.end], tokens[pick.start - 1]];
    const currency = near.some(w => USD_WORDS.has(w)) ? 'USD' : near.some(w => BDT_WORDS.has(w)) ? 'BDT' : (tokens.some(w => USD_WORDS.has(w)) ? 'USD' : 'BDT');
    const keep = tokens.filter((t, idx) => !(idx >= pick.start && idx < pick.end) && !CURRENCY.has(t));
    let words = keep.filter(t => !FILLER.has(t) && !(type === 'income' && INCOME_FILLER.has(t)));
    while (words.length && LEAD.has(words[0])) words.shift();
    while (words.length && LEAD.has(words[words.length - 1])) words.pop();
    // Drop a leading "on/for" segment marker inside (e.g. "expressway toll for" handled above)
    let item = words.join(' ').replace(/\s+/g, ' ').trim();

    let category;
    const known = opts.categories || [];
    if (forced) {
      const byWord = categorize(forced, opts.rules, known);
      category = known.find(c => normalize(c) === forced) || Object.keys(DEFAULT_RULES).find(c => normalize(c) === forced) || (byWord !== 'Other' ? byWord : titleCase(forced));
    } else if (type === 'income') {
      category = categorizeIncome(item || s, opts.rules);
    } else {
      category = categorize(item || s, opts.rules, known);
    }
    const ACR = /\b(vpn|tv|ac|cng|atm|gps|usb|ssd|ram|pc|it|isp|wifi|ups)\b/g;
    item = item.replace(ACR, m => m === 'wifi' ? 'WiFi' : m.toUpperCase());
    return { ok: true, type, currency, amount: pick.value, category, item: item ? item.charAt(0).toUpperCase() + item.slice(1) : category, dayOffset };
  }

  const api = { parse, normalize, categorize, categorizeIncome, DEFAULT_RULES, INCOME_RULES, CATEGORIES: Object.keys(DEFAULT_RULES).concat('Other'), INCOME_CATEGORIES: Object.keys(INCOME_RULES).concat('Other income') };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.ExpenseParser = api;
})(typeof self !== 'undefined' ? self : this);
