/* Taka Log command understanding — works offline.
   interpret(text, ctx) -> an intent the app carries out:
   {type:'add'} | {type:'delete', ...} | {type:'edit', ...} | {type:'query', ...} | {type:'rule'} |
   {type:'undo'} | {type:'confirm'} | {type:'cancel'} | {type:'help'} | {type:'unknown'} */
(function (root) {
  const P = root.ExpenseParser || (typeof require !== 'undefined' ? require('./parser.js') : null);
  const N = s => P.normalize(s);
  const WORDNUM = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
  const STOP = new Set(['the', 'a', 'an', 'my', 'entry', 'entries', 'one', 'ones', 'expense', 'expenses', 'item', 'items', 'record', 'records', 'for', 'of', 'on', 'in', 'from', 'that', 'this', 'it', 'please', 'pls', 'hey', 'ok', 'okay', 'can', 'you', 'could', 'would', 'i', 'me', 'just', 'was', 'is', 'to', 'tk', 'taka', 'bdt', 'and', 'with', 'about', 'said', 'say', 'mentioned', 'dollar', 'dollars', 'usd', 'income', 'earning', 'earnings', 'earned', 'received', 'item', 'items', 'name', 'information', 'info', 'details', 'detail', 'description', 'title', 'amount', 'price', 'cost', 'note', 'notes', 'date', 'previous', 'last', 'latest', 'recent', 'entered', 'logged', 'added', 'spent', 'paid', 'all', 'every', 'everything', 'both', 'two', 'three', 'four', 'five', 'these', 'those', 'thing', 'things', 'stuff', 'ones', 'today', 'yesterday', 'month', 'week', 'this', 'entire', 'whole', 'list', 'sheet', 'data', 'under', 'category', 'currency', 'currencies', 'transaction', 'transactions', 'type', 'kind']);

  const pad = n => String(n).padStart(2, '0');
  const ymd = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];

  // Time window mentioned in the text -> {label, test(dateStr)}
  function timeFilter(t, now) {
    now = now || new Date();
    const today = ymd(now);
    const y = new Date(now); y.setDate(y.getDate() - 1);
    const mk = (now.getFullYear()) + '-' + pad(now.getMonth() + 1);
    const lm = new Date(now.getFullYear(), now.getMonth() - 1, 1); const lmk = lm.getFullYear() + '-' + pad(lm.getMonth() + 1);
    if (/\btoday\b|\btoday's\b/.test(t)) return { label: 'today', test: d => d === today };
    if (/\byesterday\b/.test(t)) return { label: 'yesterday', test: d => d === ymd(y) };
    if (/\b(this|past|last) (7 days|week)\b/.test(t)) { const w = new Date(now); w.setDate(w.getDate() - 6); const ws = ymd(w); return { label: 'the last 7 days', test: d => d >= ws && d <= today }; }
    if (/\blast month\b|\bprevious month\b/.test(t)) return { label: 'last month', test: d => d.startsWith(lmk) };
    if (/\bthis month\b|\bmonth so far\b/.test(t)) return { label: 'this month', test: d => d.startsWith(mk) };
    for (let i = 0; i < 12; i++) if (new RegExp('\\b' + MONTHS[i] + '\\b').test(t)) {
      let yr = now.getFullYear(); if (i > now.getMonth()) yr--; const k = yr + '-' + pad(i + 1);
      return { label: MONTHS[i][0].toUpperCase() + MONTHS[i].slice(1), test: d => d.startsWith(k) };
    }
    if (/\b(all time|ever|overall|in total)\b/.test(t)) return { label: 'all time', test: () => true };
    return null;
  }

  // Category explicitly named in the text (by its name, or a keyword that maps to it)
  function categoryIn(t, ctx) {
    const cats = (ctx.categories || []).concat(P.CATEGORIES);
    let best = null;
    for (const c of cats) { const n = N(c); if (n && new RegExp('\\b' + n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + 's?\\b').test(t) && (!best || n.length > N(best).length)) best = c; }
    return best;
  }

  function firstNumber(t) {
    const tokens = t.split(' ');
    const m = t.match(/\b(\d+(?:\.\d+)?)\b/);
    if (m) return parseFloat(m[1]);
    const r = P.parse(t + ' tk'); return r.ok ? r.amount : null;
  }

  function contentWords(t, extraStop) {
    return t.split(' ').filter(w => w && !/^cur[a-z]{3}$/.test(w) && !STOP.has(w) && !(extraStop && extraStop.has(w)) && !/^\d/.test(w));
  }

  // Score entries against a spoken description ("the expressway one", "the 80 taka entry")
  function findMatches(entries, words, amount, category) {
    const scored = entries.map(e => {
      let s = 0; const item = ' ' + N(e.item) + ' ' + N(e.said || '') + ' ';
      if (amount != null && Number(e.amount) === amount) s += 3;
      for (const w of words) if (item.includes(' ' + w + ' ') || item.includes(' ' + w + 's ') || N(e.category) === w) s += 2;
      if (category && e.category === category) s += 1;
      return { e, s };
    }).filter(x => x.s > 0);
    const top = Math.max(0, ...scored.map(x => x.s));
    return scored.filter(x => x.s === top).map(x => x.e).sort((a, b) => (b.date + b.time + b.id).localeCompare(a.date + a.time + a.id));
  }

  function interpret(raw, ctx) {
    ctx = ctx || {};
    const t = N(raw).replace(/^(hey|hi|ok|okay|so|taka log|jarvis|friday)\b[ ,]*/g, '').trim()
      .replace(/\b(transactions|txns|logs)\b/g, 'entries').replace(/\b(transaction|txn)\b/g, 'entry');
    if (!t) return { type: 'unknown' };

    if (ctx.awaiting) {
      if (/^(no|nope|nah|cancel|stop|never mind|nevermind|forget it|abort|leave it)\b/.test(t)) return { type: 'cancel' };
      // a fresh, complete command wins over treating it as the answer
      const fresh = interpret(raw, Object.assign({}, ctx, { awaiting: false, pending: false }));
      const isFresh = ['ask', 'delete', 'query', 'rule', 'undo', 'help', 'save'].includes(fresh.type)
        || (fresh.type === 'edit' && fresh.scope === 'match' && (fresh.words || []).length)
        || (fresh.type === 'add' && /\b(spent|spend|paid|pay|bought|log|logged|cost)\b/.test(t));
      if (isFresh) return fresh;
      return { type: 'answer', text: t, raw: String(raw).trim(), sub: fresh };
    }
    if (ctx.pending) {
      if (/^(yes|yeah|yep|yup|sure|confirm|confirmed|do it|go ahead|ok|okay|correct|right|affirmative|please do)\b/.test(t)) return { type: 'confirm' };
      if (/^(no|nope|nah|cancel|stop|don't|dont|never mind|nevermind|wait|abort)\b/.test(t)) return { type: 'cancel' };
    }
    // ---- notes: "the note is radiator fan motors", "add a note to the car entry: …", "under car, the note is …"
    const noteM = t.match(/^(.*?)\b(?:add (?:a )?note|put (?:a )?note|note|notes|remark|details?)\b\s*(?:to|for|on)?\s*(.*)$/);
    if (noteM && !/\b(how|what|show|read)\b/.test(noteM[1]) && !(P.parse(noteM[1] + ' tk').ok && /\b(spent|paid|bought|log|cost)\b/.test(noteM[1]))) {
      let before = noteM[1], rest = noteM[2];
      // "note to the car entry is radiator fan motors" -> target "car", note "radiator fan motors"
      const sep = rest.match(/^(?:the )?(.+?)\s+(?:entry|one|expense|item)\s+(?:is|says|saying|that says|as|:)?\s*(.+)$/);
      let note = rest;
      if (sep) { before += ' ' + sep[1]; note = sep[2]; }
      note = note.replace(/^(?:should be|should say|will be|would be|needs to be|has to be|is|says|saying|that says|as|of|:)\s+/, '').replace(/^(?:should be|is)\s+/, '').replace(/^(?:is|as)\s+/, '').trim();
      if (note && !/^(it|that|this)$/.test(note)) {
        const tf = timeFilter(before, ctx.now);
        const cat = categoryIn(before, ctx);
        const words = contentWords(before.replace(/\b(the|for|to|on|under|category|entry|one|add|put|a|set|change|update|edit|make|write)\b/g, ' ')).filter(w => !cat || (w !== N(cat) && w !== N(cat) + 's'));
        const amount = /\d/.test(before) ? firstNumber(before) : null;
        const target = (!words.length && amount == null && !cat) ? { scope: 'last' } : { scope: 'match', words, amount, category: cat, time: tf };
        return Object.assign({ type: 'edit', changes: { note: note.charAt(0).toUpperCase() + note.slice(1) } }, target);
      }
    }
    if (/^(help|what can you do|what can i say|commands|how do i use (this|you))\b/.test(t)) return { type: 'help' };
    if (/^(undo|undo (that|it|last|the last one|last entry|my last entry)|oops|revert( that)?|go back)$/.test(t)) return { type: 'undo' };

    // ---- savings: "put 5000 into savings", "save 10k", "take 2000 out of savings",
    //      "spent 3000 from savings on a phone", "I already have 2 lakh in savings", "how much have I saved?"
    {
      const SAVN = '(?:savings? account|savings?|piggy ?bank|saving account)';
      const savWord = new RegExp('\\b' + SAVN + '\\b|\\b(?:set|put|keep|kept|putting|setting|keeping) aside\\b');
      const amtLike = /\d|\b(hundred|thousand|lakh|lac|crore|k)\b/;
      const savQ = /^(how much|what|what's|whats|show|tell|give|check|do i have|have i|did i)\b/.test(t) || /\?\s*$/.test(String(raw)) || /\bhow much\b/.test(t);
      if (savQ && (savWord.test(t) || /\b(saved|save|saving)\b/.test(t)) && !/\b(spent|spend|spending|earn|earned|earning|earnings|income)\b/.test(t))
        return { type: 'query', what: 'savings', time: timeFilter(t, ctx.now) };
      if (!savQ && amtLike.test(t) && !/\b(entry|entries|category|categories|change|update|edit|correct|fix|rename|delete|always|from now on)\b/.test(t)) {
        const fromSav = new RegExp('\\b(?:out of|from|using|with)\\s+(?:my |the |our )?' + SAVN + '\\b');
        const spendVerb = /\b(spent|spend|paid|pay|bought|buy|purchased)\b/;
        const outVerb = /\b(withdraw|withdrew|withdrawn|took|take|taking|pulled|pull|used|use|moved|move|transferred|transfer|got|get|borrowed|borrow|removed|remove|cashed|broke|break)\b/;
        const opening = /\b(already|currently|starting|opening|existing|so far)\b/.test(t) || new RegExp("^(?:i have|i have got|i've got|i got|there is|there's|i've)\\b.*\\b(?:in|as) (?:my |the )?" + SAVN).test(t) || new RegExp(SAVN + ' (?:balance )?(?:is|are|of|stands at)\\b').test(t);
        let dir = null;
        if (fromSav.test(t) && spendVerb.test(t)) dir = 'spend';
        else if (fromSav.test(t) || (outVerb.test(t) && savWord.test(t) && !/\b(to|into|in)\s+(?:my |the |our )?(?:savings?|piggy)/.test(t))) dir = 'out';
        else if (savWord.test(t) || (/^(?:i |i've |i have |just )*(save|saved|saving)\b/.test(t) && !/\b(on|off)\b/.test(t))) dir = 'in';
        if (dir === 'spend') {
          const r = P.parse(String(raw).replace(new RegExp('\\b(?:out of|from|using|with)\\s+(?:my |the |our )?' + SAVN + '\\b', 'i'), ' '), { rules: ctx.rules, categories: ctx.categories, defaultCurrency: ctx.currency });
          if (r.ok) return { type: 'save', dir: 'spend', parsed: Object.assign(r, { type: 'expense' }) };
        } else if (dir) {
          const forM = t.match(/\b(?:for|towards?|toward)\s+(?:a |an |the |my |our )?([a-z][a-z '\-]*?)(?:\s+(?:today|yesterday))?$/);
          const stripped = String(raw)
            .replace(new RegExp('\\b(?:in|into|to|out of|from|toward|towards|inside)?\\s*(?:my |the |our )?' + SAVN + '\\b', 'gi'), ' ')
            .replace(/\b(?:set|put|keep|kept|putting|setting|keeping) aside\b/gi, ' ')
            .replace(/\b(?:for|towards?)\s+(?:a |an |the |my |our )?[a-z][a-z '\-]*$/i, ' ')
            .replace(/\b(?:i|i've|i have|have|has|already|currently|just|put|putting|move|moved|moving|transfer|transferred|save|saved|saving|deposit|deposited|add|added|withdraw|withdrew|withdrawn|took|take|taking|pulled|pull|used|use|got|get|borrowed|borrow|removed|remove|cashed|broke|break|there is|there's|balance|is|are|of|stands at|starting|opening|existing|so far|out|my|the|a|in|into|to|from)\b/gi, ' ');
          const r = P.parse(stripped, { defaultCurrency: ctx.currency });
          if (r.ok) {
            const item = forM && !/^(savings?|later|now|future)$/.test(forM[1].trim()) ? forM[1].trim().replace(/\b[a-z]/, c => c.toUpperCase()) : '';
            return { type: 'save', dir: dir === 'in' && opening ? 'opening' : dir, amount: r.amount, currency: r.currency, item, dayOffset: r.dayOffset || 0 };
          }
        }
      }
    }

    const commandy = /\b(update|change|edit|correct|fix|modify|rename|delete|remove|move|put|set|make)\b/.test(t) && !/\bhow much\b/.test(t);
    const isQuestion = !commandy && (/^(how much|how many|what|what's|whats|which|show|tell|give|total|sum|did i|have i|list|read)\b/.test(t) || /\?\s*$/.test(String(raw)) || /\bhow much\b/.test(t));
    const delVerb = /\b(delete|remove|clear|erase|wipe|scratch|get rid of|drop|reset)\b/.test(t) || /^cancel (the|that|my|last)\b/.test(t);
    const ruleVerb = /\b(always|from now on|in future|in the future|every time)\b/.test(t);
    const editVerb = /\b(change|make|mark|update|edit|correct|fix|set|move|put|rename|switch|should be|should have been|should go|should have gone|goes|belongs|was actually|is actually|actually|meant)\b/.test(t);

    // ---- rules: "from now on put steering under car" / "always log uber as transport"
    if (ruleVerb && !delVerb) {
      const m = t.match(/(?:put|log|file|count|treat|make|mark|consider)?\s*([a-z][a-z '\-]*?)\s+(?:goes |go |should go |should be |is |are )?(?:under|as|in|into|to)\s+([a-z][a-z &\-]*?)(?:\s+category)?$/);
      if (m) {
        const kw = m[1].replace(/^(always|from now on|in (the )?future|every time)\s*/, '').replace(/^(put|log|file|count|treat|make|mark|consider)\s+/, '').trim();
        const cat = m[2].trim();
        if (kw && cat) return { type: 'rule', keyword: kw, category: (ctx.categories || []).concat(P.CATEGORIES).find(c => N(c) === cat) || cat.replace(/\b[a-z]/g, c => c.toUpperCase()) };
      }
    }

    // ---- delete
    if (delVerb && !isQuestion) {
      const tf = timeFilter(t, ctx.now);
      const cat = categoryIn(t.replace(/\b(delete|remove|clear|erase|wipe|entries|entry)\b/g, ' '), ctx);
      const nM = t.match(/\blast (\d+|two|three|four|five|six|seven|eight|nine|ten) (entries|ones|expenses|items)\b/);
      if (nM) return { type: 'delete', scope: 'lastN', n: WORDNUM[nM[1]] || parseInt(nM[1], 10) };
      const delWords = contentWords(t.replace(/\b(delete|remove|clear|erase|wipe|scratch|get rid of|drop|reset)\b/g, ' ')).filter(w => !cat || (w !== N(cat) && w !== N(cat) + 's'));
      const multi = /\b(all|every|everything|entire|whole|both|two|three|four|five|these|those)\b/.test(t) || /\b(entries|ones|things|expenses|items)\b/.test(t) || /\breset\b/.test(t);
      if (multi) return { type: 'delete', scope: 'all', time: tf, category: cat, words: delWords, amount: /\d/.test(t) ? firstNumber(t) : null };
      if (/\b(last|latest|that|it|recent|previous)\b/.test(t) && !/\b(entries|ones)\b/.test(t) && contentWords(t).length === 0) return { type: 'delete', scope: 'last' };
      if (tf && contentWords(t).length === 0 && !cat) return { type: 'delete', scope: 'all', time: tf };
      const words = contentWords(t.replace(/\b(delete|remove|clear|erase|wipe|scratch|get rid of|drop)\b/g, ' '));
      const amount = /\d/.test(t) ? firstNumber(t) : null;
      if (!words.length && amount == null && !cat) return { type: 'delete', scope: 'last' };
      return { type: 'delete', scope: 'match', words, amount, category: cat, time: tf };
    }

    // ---- questions
    if (isQuestion) {
      const tf = timeFilter(t, ctx.now) || { label: 'this month', test: d => d.startsWith(ymd(ctx.now || new Date()).slice(0, 7)) };
      const cat = categoryIn(t, ctx);
      const kind = /\b(profit|net|balance|left over|leftover|saved|savings|save|difference)\b/.test(t) ? 'net' : /\b(earn|earned|earning|earnings|income|made|make|received|receive|revenue|got paid)\b/.test(t) ? 'income' : 'expense';
      const cm = t.match(/\bcur([a-z]{3})\b/); const cur = cm ? cm[1].toUpperCase() : null;
      const tag = q => Object.assign(q, { kind, cur });
      if (/\b(biggest|largest|highest|most expensive|top)\b/.test(t)) return tag({ type: 'query', what: 'biggest', time: tf, category: cat });
      if (/\b(break ?down|by category|categories|summary|summarize|where did my money go)\b/.test(t)) return tag({ type: 'query', what: 'breakdown', time: tf });
      if (/\b(last|latest|recent) (entry|expense|one|thing)\b|what did i (just )?(log|add)/.test(t)) return { type: 'query', what: 'last' };
      if (/\bhow many\b/.test(t)) return tag({ type: 'query', what: 'count', time: tf, category: cat });
      const m = t.match(/\b(?:on|for)\s+([a-z][a-z \-]*?)(?:\s+(?:today|yesterday|this|last|in|so far)\b.*)?$/);
      const words = !cat && m ? contentWords(m[1]) : [];
      return tag({ type: 'query', what: kind === 'net' ? 'net' : 'total', time: tf, category: cat, words });
    }

    // ---- edits: "change the last entry to 100", "move expressway to transport", "that was yesterday", "rename it to lunch"
    if (editVerb || /^(it|that|the last one|last one) (was|is)\b/.test(t)) {
      const changes = {};
      let toPart = (t.match(/\b(?:to|be|was|is|as|into|under)\s+(.+)$/) || [])[1] || '';
      let tt = t;
      { const mk = t.match(/^(?:make|mark|set|count|log) (?:it|that|this|the last one|the last entry)(?: as)? (.+)$/); if (mk && !/\d/.test(mk[1])) { toPart = mk[1]; tt = t.replace(mk[1], 'to ' + mk[1]); } }
      // "make the steering one 145000" / "set lunch 300" — amount at the end, no "to"
      if (!toPart && /\b(make|set|change|update)\b/.test(t)) { const mm = t.match(/^(.*?)\s+(\d[\d.]*\s*(?:k|lakh|lac|thousand)?(?:\s*(?:tk|taka))?)$/); if (mm) { toPart = mm[2]; tt = mm[1] + ' to ' + mm[2]; } }
      const field = (t.split(/\b(?:to|be|as)\s/)[0].match(/\b(item|name|description|title|note|notes|amount|price|cost|category)\b/) || [])[1];
      const toVal = (t.match(/\b(?:to|be|as)\s+(.+)$/) || [])[1];
      const tp = (toPart || '').replace(/^(?:in|an?|the)\s+/, '').trim();
      if (/^cur[a-z]{3}$/.test(tp)) changes.currency = tp.slice(3).toUpperCase();
      else if (/^(income|earnings?|money (?:in|coming in)|payment received)$/.test(tp)) changes.type = 'income';
      else if (/^(expense|expenses|expenditure|spending|cost)$/.test(tp)) changes.type = 'expense';
      else if (/^(savings?|saving|my savings|savings deposit)$/.test(tp)) changes.type = 'save';
      if (changes.currency || changes.type) { toPart = ''; }
      if (/\brename\b/.test(t) || (toVal && /^(item|name|description|title)$/.test(field || ''))) { if (toVal) changes.item = toVal.replace(/\b[a-z]/, c => c.toUpperCase()); }
      else if (toVal && /^notes?$/.test(field || '')) changes.note = toVal.replace(/\b[a-z]/, c => c.toUpperCase());
      else if (toVal && /^(amount|price|cost)$/.test(field || '')) { const a2 = P.parse(toVal + ' tk'); if (a2.ok) changes.amount = a2.amount; }
      if (/\byesterday\b/.test(toPart || t)) changes.dayOffset = -1; else if (/\btoday\b/.test(toPart)) changes.dayOffset = 0;
      if (!changes.item) {
        const amt = /\d|\b(hundred|thousand|lakh|k)\b/.test(toPart) ? P.parse(toPart + ' tk') : null;
        if (amt && amt.ok) { changes.amount = amt.amount; if (/\bcur[a-z]{3}\b/.test(toPart)) changes.currency = amt.currency; }
        const kwCat = toPart && /\b(under|category|in|as|into|to)\b/.test(t) ? P.categorize(toPart, ctx.rules, ctx.categories) : 'Other';
        const cat = categoryIn(toPart, ctx) || (kwCat !== 'Other' ? kwCat : null) || ((toPart.match(/\b(?:under|category)\s+([a-z][a-z &\-]*)$/) || [])[1] ? (toPart.match(/\b(?:under|category)\s+([a-z][a-z &\-]*)$/))[1].replace(/\b[a-z]/g, c => c.toUpperCase()) : null);
        if (cat && !(amt && amt.ok && !/\b(under|category|as|into|move|put|switch)\b/.test(t))) changes.category = cat;
        else if (cat && /\b(move|put|switch|under|category|as|into)\b/.test(t)) changes.category = cat;
      }
      // what they actually said the thing is ("…to tolls", "…under expressway tolls") — used to fix a misheard item name
      if (changes.category && toPart) {
        const hint = toPart.replace(/\b(the|a|an|category|categories|under|in|into|as|to|section|instead|please|it|that|one)\b/g, ' ').replace(/\s+/g, ' ').trim();
        if (hint && !/\d/.test(hint)) changes.itemHint = hint.replace(/\b[a-z]/g, c => c.toUpperCase());
      }
      if (Object.keys(changes).length) {
        const before = tt.split(/\b(?:to|be|was|as|into|under|should|goes|belongs)\b/)[0];
        const words = contentWords(before.replace(/\b(change|make|mark|update|edit|correct|fix|set|move|put|rename|switch|should|have|been|actually|is|go|gone|meant)\b/g, ' '));
        const amount = /\d/.test(before) ? firstNumber(before) : null;
        const target = (!words.length && amount == null) ? { scope: 'last' } : { scope: 'match', words, amount };
        return Object.assign({ type: 'edit', changes }, target);
      }
    }

    // ---- "update the item for the last entry" (no new value given) -> ask what it should be
    if ((editVerb || /\b(update|change|edit|correct|fix|modify|rename)\b/.test(t)) && !/\d/.test(t.replace(/\b(last|previous)\b/g, ''))) {
      const fm = t.match(/\b(item name|item|name|description|title|category|categories|amount|price|cost|total|note|notes|date|day|currency|currencies)\b/);
      const field = !fm ? null : /item|name|description|title/.test(fm[1]) ? 'item' : /categor/.test(fm[1]) ? 'category' : /amount|price|cost|total/.test(fm[1]) ? 'amount' : /note/.test(fm[1]) ? 'note' : /currenc/.test(fm[1]) ? 'currency' : 'date';
      if (fm || /\b(entry|entries|it|that|last|previous|record|one)\b/.test(t)) {
        const rest = t.replace(/\b(can|could|would|you|please|update|change|edit|correct|fix|modify|rename|the|a|an|currency|currencies|item|name|description|title|category|categories|amount|price|cost|total|note|notes|date|day|information|info|details|detail|for|of|on|in|my|entry|entries|record|it|that|this|one|last|previous|latest|recent|i|want|to|need|just|logged|added)\b/g, ' ').trim();
        const words = contentWords(rest);
        return Object.assign({ type: 'ask', field }, words.length ? { scope: 'match', words, amount: null } : { scope: 'last' });
      }
    }

    // ---- never log a correction as a new expense: "update the entry…", "change the category…"
    if ((editVerb || /\b(update|change|edit|correct|fix)\b/.test(t)) && /\b(entry|entries|category|categories|it|that|last|previous|amount|item|record)\b/.test(t)) return { type: 'unknown' };

    // ---- new expense
    let noteText = null, rawMain = raw;
    const nm = String(raw).match(/^(.*?)[,.;]?\s+\b(?:note|notes|remark|details?|specifically|which (?:is|was) for)\b\s*(?:is|:|-)?\s*(.+)$/i);
    if (nm && P.parse(nm[1]).ok) { rawMain = nm[1]; noteText = nm[2].trim(); }
    const r = P.parse(rawMain, { rules: ctx.rules, categories: ctx.categories, defaultCurrency: ctx.currency });
    if (r.ok && noteText) r.note = noteText.charAt(0).toUpperCase() + noteText.slice(1);
    if (r.ok && !isQuestion) return { type: 'add', parsed: r };
    return { type: 'unknown' };
  }

  // Apply a filter to entries
  function select(entries, intent, now) {
    let list = entries.slice();
    if (intent.time) list = list.filter(e => intent.time.test(e.date));
    if (intent.category) list = list.filter(e => e.category === intent.category);
    if (intent.amount != null) list = list.filter(e => Number(e.amount) === intent.amount);
    if (intent.words && intent.words.length) list = findMatches(list, intent.words, null, null);
    return list;
  }

  const api = { interpret, findMatches, select, timeFilter, ymd };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.TakaCommands = api;
})(typeof self !== 'undefined' ? self : this);
