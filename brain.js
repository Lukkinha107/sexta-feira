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

  // Tarefa: aceita data/hora antes ou depois, com ou sem "de":
  // "me lembra amanhã 9h testar", "lembra de testar", "anota testar amanhã às 9h".
  const TEMPORAL = String.raw`(?:depois de amanh[aã]|amanh[aã]|hoje|ontem|segunda(?:-feira)?|ter[cç]a(?:-feira)?|quarta(?:-feira)?|quinta(?:-feira)?|sexta(?:-feira)?|s[aá]bado|domingo|dia \d{1,2}(?:\/\d{1,2}(?:\/\d{2,4})?)?|\d{1,2}\/\d{1,2}(?:\/\d{2,4})?|(?:[àa]s )?\d{1,2}(?:[:h]\d{2}h?|h| horas?)?|meio[- ]dia)`;
  function stripTemporal(s) {
    let prev;
    do {
      prev = s;
      s = s.replace(new RegExp(`^(?:de|pra|para)\\s+(?=${TEMPORAL}(?:\\s|$))`, 'i'), '')
        .replace(new RegExp(`^${TEMPORAL}(?:\\s+|$)`, 'i'), '')
        .replace(/^(?:de|pra|para)\s+/i, '')
        .replace(new RegExp(`\\s+(?:${TEMPORAL})$`, 'i'), '')
        .trim();
    } while (s !== prev && s);
    return s;
  }
  function parseTask(text) {
    const t = text.trim();
    if (/^(?:lembra|anota|saiba) que\b/i.test(t)) return null; // memória, não tarefa
    const m = t.match(/^(?:sexta(?:-feira)?[, ]+)?(?:me lembra|me lembre|lembra(?:-me)?|lembre|anota(?: a[ií])?|adiciona(?: uma)? tarefa|cria(?: uma)? tarefa|nova tarefa|tarefa)(?:[: ]+|$)(.*)$/i);
    if (!m) return null;
    const tarefa = stripTemporal(m[1].trim().replace(/\.$/, ''));
    return { tarefa: tarefa || null };
  }

  // Entidades básicas: nome ensinado, tarefa, conta, data/hora pedida.
  function entities(text) {
    const e = {};
    const name = text.match(/meu nome (?:é|e) ([^,.]+)/i);
    if (name) e.nome = name[1].trim();
    const task = parseTask(text);
    if (task) { e.taskCommand = true; if (task.tarefa) e.tarefa = task.tarefa; }
    const nt = norm(text);
    const hm = nt.match(/\b(?:as )?(\d{1,2})h(\d{2})?\b/) || nt.match(/\b(\d{1,2}):(\d{2})\b/)
      || nt.match(/\b(?:as )?(\d{1,2}) horas?\b/);
    if (hm && +hm[1] <= 23) e.horaMarcada = String(+hm[1]).padStart(2, '0') + ':' + (hm[2] || '00');
    if (/meio dia/.test(nt)) e.horaMarcada = '12:00';
    const dm = nt.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/);
    if (dm) e.dataMarcada = dm[0];
    else { const dd = nt.match(/\bdia (\d{1,2})\b/); if (dd && e.taskCommand) e.dataMarcada = 'dia ' + dd[1]; }
    // "sexta" no começo é o nome dela; só conta como dia se aparecer de novo depois.
    const wd = nt.replace(/^sexta\b/, '').match(/\b(segunda|terca|quarta|quinta|sexta|sabado|domingo)(?: feira)?\b/);
    if (wd) e.diaSemana = wd[1];
    if (!e.taskCommand && /\d/.test(text) && /(mais|menos|vezes|dividido|por cento|%|metade|dobro|[+\-*/x÷])/.test(nt)) e.conta = text;
    const qm = nt.match(/\b(depois de amanha|amanha|hoje|ontem)\b/);
    if (qm) e.quando = qm[1];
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


  // Comandos explícitos vencem classificação/aprendido: evita falso positivo
  // tipo "apaga a tarefa X" virar adicionar tarefa.
  function explicit(text, ent) {
    const n = norm(text);
    const grab = re => { const m = text.match(re); return m ? m[1].trim().replace(/\.$/, '') : null; };
    if (/^(nao|nunca) (anota|apaga|remove|exclui|cria|adiciona|lembra)\b/.test(n))
      return { id: 'cancelado', response: 'Beleza, não fiz nada.' };
    let alvo;
    if ((alvo = grab(/meu nome n[aã]o (?:é|e) (.+?)(?:,|;| (?:é|e) )/i)) || /meu nome nao e/.test(n))
      return { id: 'corrigir_nome', action: 'correct_name', alvo: (grab(/meu nome n[aã]o (?:é|e) [^,;]+(?:,|;| (?:é|e) )(.+)$/i) || '').replace(/^(?:é|e) /i, '') || null };
    if ((alvo = grab(/(?:apaga|remove|exclui) (?:a )?tarefa[: ]+(.+)/i)))
      return { id: 'delete_task', action: 'delete_task', alvo };
    if ((alvo = grab(/(?:j[aá] fiz|conclu[ií]|terminei|marca(?: como)? feito)[: ]+(.+)/i)))
      return { id: 'complete_task', action: 'complete_task', alvo };
    if ((alvo = grab(/(?:esquece|apaga da mem[oó]ria|remove da mem[oó]ria)(?: que)?[: ]+(.+)/i)) || /^(esquece isso|apaga essa memoria)$/.test(n))
      return { id: 'forget', action: 'forget', alvo: alvo || '' };
    if ((alvo = grab(/(?:cria|nova|adiciona) rotina[: ]+(.+)/i)))
      return { id: 'rotina_add', action: 'add_routine', alvo };
    if (/^(lembra|anota|saiba) que /.test(n))
      return { id: 'memoria', action: 'memory', alvo: grab(/^(?:lembra|anota|saiba) que (.+)$/i) };
    if (/^(boa noite|tchau).*(dormir|vou sair|fui)/.test(n) || /vou dormir/.test(n))
      return { id: 'despedida', response: 'Boa noite, {nome}. Descansa!' };
    if (/^(nao|sem|nunca) (estou|to|tou)? ?(cansado|triste|estressado|ansioso|com sono|com fome)/.test(n) || /^estou sem (sono|fome|cansaco)/.test(n))
      return { id: 'estado_bem', response: 'Que bom, {nome}! Precisa de alguma coisa?' };
    if (/quanto custa|qual (o )?preco/.test(n))
      return { id: 'preco', response: 'Preço eu ainda não sei consultar. Quer que eu anote pra você verificar?' };
    if (/^(e ai|eae|opa|oi+)$/.test(n)) return { id: 'saudacao', response: 'Eai, {nome}! Pode falar.' };
    const pessoa = n.match(/(?:quem e|fala d[oa]) (?:o |a )?(jorge|andre|bia|beatriz|erika)\b/);
    if (pessoa) return { id: 'pessoa', action: 'person', alvo: pessoa[1] };
    return null;
  }
  // Guardas: intenção só vale se a frase realmente pergunta aquilo.
  function guard(id, text, ent) {
    const n = norm(text).split(' ').map(w => K().synonyms[w] || w).join(' ');
    if (id === 'hora') return /que horas|hora atual|horas sao|que hora e|fala as hora/.test(n);
    if (id === 'data') return /que dia|data de hoje|dia da semana|que data|hoje e que|dia e hoje/.test(n);
    if (id === 'calc') return !!ent.conta;
    if (id === 'resumo_dia') return /resumo|agenda|o que tenho hoje|meu dia/.test(n);
    if (id === 'voz_liga' || id === 'voz_desliga') return /voz|quieta|falar/.test(n) && !/fala pra|fala para/.test(n);
    if (id === 'quem_voce') return /voce|seu nome/.test(n);
    if (id === 'ajuda') return /voce|comandos|ajuda$|me ajuda|o que sabe/.test(n);
    if (['serafins', 'violima', 'lima_fest', 'erika', 'socios'].includes(id))
      return /\?|fala|quem|o que|quais/.test(n) || n.split(' ').length <= 3;
    return true;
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

    const exp = explicit(text, ent);
    if (exp) {
      if (exp.alvo) ent.alvo = exp.alvo;
      return done(state, text, exp.id, 0.97, ent, exp.response ? fill(exp.response) : null, exp.action);
    }
    // Comando de tarefa é determinístico: vence aprendido/classificação.
    if (ent.tarefa) return done(state, text, 'add_task', 0.97, ent, null, 'add_task');
    if (ent.taskCommand) {
      ctx.pending = 'task';
      return done(state, text, 'aguardando_tarefa', 0.9, ent, 'O que eu anoto?');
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
    if (ctx.lastIntent === 'data' && /^(e )?(depois de amanha|amanha|ontem)$/.test(n))
      return done(state, text, 'data', 0.9, ent, null, 'date', ent.quando || n.replace('e ', ''));
    if (ctx.lastIntent === 'como_esta' && /^(bem|tudo bem|otimo|tranquilo|mais ou menos|mal)$/.test(n))
      return done(state, text, 'estado_bem', 0.9, ent, 'Que bom! Precisa de alguma coisa?');
    if (/^(repete|de novo|como)( ai)?$/.test(n) && ctx.lastResponse)
      return done(state, text, 'repetir', 0.9, ent, ctx.lastResponse);

    if (ctx.pending === 'task' && !/^(nao|deixa|cancela)/.test(n)) {
      ctx.pending = null; ent.tarefa = stripTemporal(text.trim().replace(/\.$/, '')) || text.trim();
      return done(state, text, 'add_task', 0.9, ent, null, 'add_task');
    }
    if (ctx.lastIntent === 'cansado' && /^(sim|quero|pode|anota)$/.test(n)) {
      ctx.pending = 'task';
      return done(state, text, 'aguardando_tarefa', 0.9, ent, 'Manda aí: o que eu anoto?');
    }
    if (ctx.lastIntent === 'list_tasks' && /^(e )?(a proxima|qual a proxima|proxima)$/.test(n))
      return done(state, text, 'next_task', 0.9, ent, null, 'next_task');
    if (ent.conta) return done(state, text, 'calc', 0.95, ent, null, 'calc');

    const rest = text.replace(/^\s*(oi+|olá|ola|eai|eae|opa|bom dia|boa tarde|boa noite)[,! ]+/i, '');
    const { intent, score } = classify(rest !== text && tokens(rest).length ? rest : text);
    if (intent && score >= 0.45 && guard(intent.id, text, ent)) {
      if (intent.id === 'add_task' && !ent.tarefa) {
        ctx.pending = 'task';
        return done(state, text, 'aguardando_tarefa', score, ent, 'O que eu anoto?');
      }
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
