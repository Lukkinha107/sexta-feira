// Motor do cérebro próprio da Sexta-feira. Sem API externa, sem limites:
// roda 100% no aparelho. Conhecimento fica em brain-data.js (editável).
(function (root) {
  const K = () => root.SEXTA_KNOWLEDGE || { synonyms: {}, intents: [] };
  const STOP = new Set(['a', 'o', 'e', 'de', 'da', 'do', 'em', 'para', 'que', 'me', 'te', 'se', 'um', 'uma', 'os', 'as', 'com', 'por', 'ai', 'sexta']);

  function norm(s) {
    return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/sexta[\s-]*feira/g, 'sexta').replace(/[^a-z0-9%+\-*/().\s]/g, ' ')
      .replace(/\s+/g, ' ').trim();
  }
  function stem(w) {
    return w.replace(/(mente|ando|endo|indo|coes|cao|oes|ao|es|s)$/, '') || w;
  }
  function tokens(s) {
    const syn = K().synonyms;
    return norm(s).split(' ').filter(Boolean)
      .map(w => syn[w] || w).filter(w => !STOP.has(w)).map(stem);
  }
  function lev(a, b) {
    if (Math.abs(a.length - b.length) > 2) return 9;
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
    for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return d[a.length][b.length];
  }
  // 1 = igual, ~0.8 = erro de digitação/variação, 0 = diferente.
  function tokenSim(a, b) {
    if (a === b) return 1;
    if (a.length >= 4 && b.length >= 4 && (a.startsWith(b) || b.startsWith(a))) return 0.85;
    if (a.length === b.length) { const dif = [...a].map((c, i) => c !== b[i] ? i : -1).filter(i => i >= 0);
      if (dif.length === 2 && a[dif[0]] === b[dif[1]] && a[dif[1]] === b[dif[0]]) return 0.85; }
    const d = lev(a, b);
    if (d === 1 && Math.min(a.length, b.length) >= 4) return 0.8;
    if (d === 2 && Math.min(a.length, b.length) >= 7) return 0.6;
    return 0;
  }
  function scoreExample(inputToks, example) {
    const ex = tokens(example);
    if (!ex.length || !inputToks.length) return 0;
    let hit = 0;
    for (const e of ex) hit += Math.max(0, ...inputToks.map(t => tokenSim(t, e)));
    const recall = hit / ex.length;                    // quanto do exemplo apareceu
    const precision = hit / Math.max(inputToks.length, ex.length);
    return recall * 0.75 + precision * 0.25;
  }

  function classify(text) {
    const toks = tokens(text);
    const n = ' ' + norm(text) + ' ';
    let best = { intent: null, score: 0 };
    for (const intent of K().intents) {
      let s = Math.max(0, ...intent.examples.map(e => scoreExample(toks, e)));
      for (const kw of intent.keywords || [])
        if (n.includes(' ' + norm(kw)) || scoreExample(toks, kw) >= 0.8) s += 0.1;
      if (s > best.score) best = { intent, score: s };
    }
    return best;
  }

  // Entidades básicas: nome ensinado, tarefa, conta, data/hora pedida.
  function entities(text) {
    const e = {};
    const name = text.match(/meu nome (?:é|e) ([^,.]+)/i);
    if (name) e.nome = name[1].trim();
    const task = text.match(/(?:me lembra de|anota(?: aí| ai)?|adiciona(?: uma)? tarefa|cria(?: uma)? tarefa|tarefa)[: ]+(.+)/i);
    if (task && !/^(?:lembra|anota) que/i.test(text.trim())) e.tarefa = task[1].trim().replace(/\.$/, '');
    if (/\d/.test(text) && /(mais|menos|vezes|dividido|por cento|%|metade|dobro|[+\-*/x÷])/.test(norm(text))) e.conta = text;
    if (/\b(amanha|hoje|ontem)\b/.test(norm(text))) e.quando = norm(text).match(/\b(amanha|hoje|ontem)\b/)[1];
    return e;
  }

  // Ensino/correção pelo usuário. Devolve {pergunta, resposta} ou null.
  function parseTeach(text, context) {
    let m = text.match(/quando eu disser[: ]+["“]?(.+?)["”]?,? (?:responda|responde|fala|diga)[: ]+["“]?(.+?)["”]?$/i)
      || text.match(/(?:aprende|ensina|corrige)[: ]+(.+?)\s*(?:->|=)\s*(.+)$/i);
    if (m) return { pergunta: m[1].trim(), resposta: m[2].trim() };
    m = text.match(/^(?:nao|não)[,. ]+(?:era isso[,. ]*)?(?:o certo e|o certo é|responda|responde)[: ]+(.+)$/i);
    if (m && context && context.lastUser) return { pergunta: context.lastUser, resposta: m[1].trim() };
    return null;
  }

  // state: { learned:[{pergunta,resposta}], unknown:[], context:{} } — quem salva é o app.
  function think(text, state, vars) {
    state = state || {}; state.learned = state.learned || [];
    state.unknown = state.unknown || []; state.context = state.context || {};
    const ctx = state.context;
    const ent = entities(text);
    const fill = s => String(s).replace(/\{nome\}/g, (vars && vars.nome) || 'Lucas');

    const teach = parseTeach(text, ctx);
    if (teach) {
      const i = state.learned.findIndex(l => norm(l.pergunta) === norm(teach.pergunta));
      if (i >= 0) state.learned[i] = teach; else state.learned.push(teach);
      state.unknown = state.unknown.filter(u => norm(u) !== norm(teach.pergunta));
      ctx.lastUser = text; ctx.lastIntent = 'ensino';
      return { intent: 'ensino', score: 1, entities: ent, response: `Aprendi: quando você disser “${teach.pergunta}”, eu respondo “${teach.resposta}”.` };
    }

    // O que o Lucas ensinou vale mais que o conhecimento de fábrica.
    const toks = tokens(text);
    let bestLearned = null;
    for (const l of state.learned) {
      const s = scoreExample(toks, l.pergunta);
      if (!bestLearned || s > bestLearned.score) bestLearned = { l, score: s };
    }
    if (bestLearned && bestLearned.score >= 0.62) {
      ctx.lastUser = text; ctx.lastIntent = 'aprendido';
      return { intent: 'aprendido', score: bestLearned.score, entities: ent, response: fill(bestLearned.l.resposta) };
    }

    // Contexto curto: continuações da conversa anterior.
    const n = norm(text);
    if (ctx.lastIntent === 'data' && /^(e )?(amanha|ontem)$/.test(n))
      return done(state, text, 'data', 0.9, ent, null, 'date', ent.quando || n.replace('e ', ''));
    if (ctx.lastIntent === 'como_esta' && /^(bem|tudo bem|otimo|tranquilo|mais ou menos|mal)$/.test(n))
      return done(state, text, 'estado_bem', 0.9, ent, 'Que bom! Precisa de alguma coisa?');
    if (/^(repete|de novo|como)$/.test(n) && ctx.lastResponse)
      return done(state, text, 'repetir', 0.9, ent, ctx.lastResponse);

    if (ent.conta) return done(state, text, 'calc', 0.95, ent, null, 'calc');
    if (ent.tarefa) return done(state, text, 'add_task', 0.95, ent, null, 'add_task');

    const { intent, score } = classify(text);
    if (intent && score >= 0.45) {
      const resp = intent.responses && intent.responses.length
        ? fill(intent.responses[Math.floor(Math.random() * intent.responses.length)]) : null;
      return done(state, text, intent.id, score, ent, resp, intent.action);
    }

    // Não entendeu: guarda na fila pra revisar/ensinar depois.
    if (!state.unknown.some(u => norm(u) === norm(text))) {
      state.unknown.push(text); if (state.unknown.length > 50) state.unknown.shift();
    }
    ctx.lastUser = text; ctx.lastIntent = 'desconhecido';
    return { intent: 'desconhecido', score, entities: ent,
      response: 'Essa eu ainda não sei responder — guardei na fila pra gente revisar. Me ensina? Fala: “quando eu disser ' + text.trim().replace(/\?$/, '') + ', responda ...”' };
  }
  function done(state, text, id, score, ent, response, action, arg) {
    state.context.lastUser = text; state.context.lastIntent = id;
    if (response) state.context.lastResponse = response;
    return { intent: id, score, entities: ent, response, action, arg };
  }

  root.SextaBrain = { think, classify, entities, norm, tokens };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.SextaBrain;
})(typeof window !== 'undefined' ? window : globalThis);
