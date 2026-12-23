const $ = s => document.querySelector(s);
let voice = true;

const store = {
  get(k, d) {
    try { return JSON.parse(localStorage.getItem('sexta:' + k)) ?? d; }
    catch { return d; }
  },
  set(k, v) { localStorage.setItem('sexta:' + k, JSON.stringify(v)); }
};

const SEED_MEMORIES = [
  'Nome: Lucas',
  'Prefere respostas curtas em português',
  'Trabalha das 8h às 18h',
  'Serafins Produções Musicais: música ao vivo para casamentos, com os sócios André, Bia e Jorge',
  'Violima: projeto solo de violino do Lucas',
  'Lima Fest Assessoria: empresa da Erika, esposa do Lucas',
  'Sexta-feira só age com permissão do Lucas'
];

let memories = store.get('memories', []);
let tasks = store.get('tasks', []);
let messages = store.get('messages', []);
let brainState = store.get('brain', { learned: [], unknown: [], context: {} });
let routines = store.get('routines', []);

// Seed uma única vez: se o Lucas apagar uma memória depois, ela não volta.
if (!store.get('seeded-v2', false)) {
  for (const m of SEED_MEMORIES) if (!memories.includes(m)) memories.push(m);
  store.set('seeded-v2', true);
}

function save() {
  store.set('memories', memories);
  store.set('tasks', tasks);
  store.set('messages', messages);
  store.set('brain', brainState);
  store.set('routines', routines);
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function render() {
  $('#messages').innerHTML = messages.map(m => `<div class="msg ${m.who}">${escapeHtml(m.text)}</div>`).join('');
  $('#messages').scrollTop = 1e9;
  $('#memories').innerHTML = memories.map((m, i) =>
    `<li>${escapeHtml(m)}<button data-del-memory="${i}">apagar</button></li>`).join('')
    || '<li>Nenhuma memória ainda.</li>';
  const uq = $('#unknown'); if (uq) uq.innerHTML = brainState.unknown.map((u,i)=>`<li>${escapeHtml(u)}<button data-del-unknown="${i}">apagar</button></li>`).join('') || '<li>Nada na fila. 🎉</li>';
  $('#tasksList').innerHTML = tasks.map((t, i) =>
    `<li><label><input type="checkbox" data-task="${i}" ${t.done ? 'checked' : ''}> ${escapeHtml(t.text)}${t.due ? ' <small>(' + escapeHtml(t.due) + ')</small>' : ''}</label><button data-del-task="${i}">apagar</button></li>`).join('')
    || '<li>Nenhuma tarefa.</li>';
  const rl = $('#routinesList');
  if (rl) rl.innerHTML = routines.map((r, i) => `<li>${escapeHtml(r)}<button data-del-routine="${i}">apagar</button></li>`).join('') || '<li>Nenhuma rotina. Fala: “cria rotina ...”.</li>';
}

// Normaliza para casar intenções sem depender de acento/caixa/pontuação.
function norm(s) {
  return String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[?!.,;:\-]+/g, ' ').replace(/\bsexta feira\b/g, ' ').replace(/\s+/g, ' ').trim();
}

function learn(text) {
  if (/meu nome n[aã]o/i.test(text)) return [];
  const rules = [
    [/meu nome (?:é|e) ([^,.]+)/i, m => `Nome: ${m[1].trim()}`],
    [/(?:eu )?prefiro ([^,.]+)/i, m => `Prefere ${m[1].trim()}`],
    [/(?:eu )?n[aã]o gosto de ([^,.]+)/i, m => `Não gosta de ${m[1].trim()}`],
    [/(?:eu )?gosto de ([^,.]+)/i, m => `Gosta de ${m[1].trim()}`],
    [/trabalho (?:das|de|entre) ([^,.]+)/i, m => `Trabalha ${m[1].trim()}`],
    [/(?:eu )?moro em ([^,.]+)/i, m => `Mora em ${m[1].trim()}`],
    [/minha esposa (?:é|e|se chama) ([^,.]+)/i, m => `Esposa: ${m[1].trim()}`],
    [/meu anivers[aá]rio (?:é|e) ([^,.]+)/i, m => `Aniversário: ${m[1].trim()}`],
    [/(?:eu )?trabalho com ([^,.]+)/i, m => `Trabalha com ${m[1].trim()}`],
    [/(?:lembra|anota|saiba) que ([^.]+)/i, m => m[1].trim()]
  ];
  const added = [];
  const explicit = /^(?:lembra|anota|saiba) que/i.test(text.trim());
  for (const [re, fn] of rules) {
    if (explicit && !/lembra\|anota\|saiba/.test(re.source)) continue;
    const m = text.match(re);
    if (!m) continue;
    const v = fn(m).replace(/\s+/g, ' ').trim();
    if (v && !memories.some(x => norm(x) === norm(v))) { memories.push(v); added.push(v); }
  }
  return added;
}

function fmtNum(n) {
  return Number.isInteger(n) ? n.toLocaleString('pt-BR')
    : n.toLocaleString('pt-BR', { maximumFractionDigits: 4 });
}

// Calculadora segura (sem eval): números, + - * / x ÷, parênteses, % de.
function tryCalc(text) {
  const t = String(text).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[?!;:]+/g, ' ').replace(/(\d),(\d)/g, '$1.$2').replace(/\s+/g, ' ').trim();
  const pct = t.match(/(-?\d+(?:\.\d+)?)\s*(?:%|por cento)\s+de\s+(-?\d+(?:\.\d+)?)/);
  if (pct) return `Dá ${fmtNum(+pct[1] / 100 * +pct[2])}.`;
  const half = t.match(/(?:metade|dobro) de (-?\d+(?:\.\d+)?)/);
  if (half) return `Dá ${fmtNum(t.includes('metade') ? +half[1] / 2 : +half[1] * 2)}.`;

  const expr = t.replace(/^(quanto (?:e|da)|calcula|calcule|resolve)\s+/, '')
    .replace(/x/g, '*').replace(/÷/g, '/');
  if (!/^[\d\s+\-*/().]+$/.test(expr) || !/\d\s*[-+*/]\s*\d/.test(expr)) return null;

  const tokens = expr.match(/\d+(?:\.\d+)?|[-+*/()]/g);
  let pos = 0;
  function parseExpr() {
    let v = parseTerm();
    while (tokens[pos] === '+' || tokens[pos] === '-') {
      const op = tokens[pos++]; const r = parseTerm();
      v = op === '+' ? v + r : v - r;
    }
    return v;
  }
  function parseTerm() {
    let v = parseFactor();
    while (tokens[pos] === '*' || tokens[pos] === '/') {
      const op = tokens[pos++]; const r = parseFactor();
      if (op === '/' && r === 0) throw new Error('div0');
      v = op === '*' ? v * r : v / r;
    }
    return v;
  }
  function parseFactor() {
    if (tokens[pos] === '(') { pos++; const v = parseExpr(); pos++; return v; }
    if (tokens[pos] === '-') { pos++; return -parseFactor(); }
    return parseFloat(tokens[pos++]);
  }
  try {
    const r = parseExpr();
    if (pos !== tokens.length || !Number.isFinite(r)) return null;
    return `Dá ${fmtNum(r)}.`;
  } catch { return 'Não dá pra dividir por zero.'; }
}

function aboutLucas() {
  if (!memories.length) return 'Ainda sei pouco de você. Me conta algo, tipo “lembra que...”, que eu guardo.';
  return 'O que eu sei de você: ' + memories.join('; ') + '.';
}


function findTask(alvo) {
  const a = norm(alvo || '');
  let i = tasks.findIndex(t => !t.done && norm(t.text) === a);
  if (i < 0) i = tasks.findIndex(t => !t.done && (norm(t.text).includes(a) || a.includes(norm(t.text))));
  if (i < 0 && a) { const aw = a.split(' ').filter(w => w.length > 2);
    i = tasks.findIndex(t => !t.done && aw.some(w => norm(t.text).includes(w))); }
  return i;
}
function dueLabel(e) {
  const QUANDO = { hoje: 'hoje', amanha: 'amanhã', 'depois de amanha': 'depois de amanhã', ontem: 'ontem' };
  const DIA = { segunda: 'segunda', terca: 'terça', quarta: 'quarta', quinta: 'quinta', sexta: 'sexta', sabado: 'sábado', domingo: 'domingo' };
  const parts = [];
  if (e.quando) parts.push(QUANDO[e.quando] || e.quando);
  if (e.dataMarcada) parts.push(e.dataMarcada);
  if (e.diaSemana && !e.quando) parts.push(DIA[e.diaSemana] || e.diaSemana);
  if (e.horaMarcada) parts.push('às ' + e.horaMarcada);
  return parts.join(' ');
}
// Data real do lembrete (ISO), pra "amanhã 9h" tocar amanhã, não hoje.
function isoDate(d){return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');}
function dueDate(e) {
  const d = new Date(); d.setHours(0, 0, 0, 0);
  if (e.quando === 'amanha') d.setDate(d.getDate() + 1);
  else if (e.quando === 'depois de amanha') d.setDate(d.getDate() + 2);
  else if (e.dataMarcada) {
    const m = e.dataMarcada.match(/(\d{1,2})(?:\/(\d{1,2})(?:\/(\d{2,4}))?)?/);
    if (m) {
      let y = m[3] ? +m[3] : d.getFullYear(); if (y < 100) y += 2000;
      const cand = new Date(y, (m[2] ? +m[2] : d.getMonth() + 1) - 1, +m[1]);
      if (!m[3] && cand < d) cand.setFullYear(cand.getFullYear() + (m[2] ? 1 : 0), m[2] ? cand.getMonth() : cand.getMonth() + 1);
      return isoDate(cand);
    }
  } else if (e.diaSemana) {
    const alvo = { domingo: 0, segunda: 1, terca: 2, quarta: 3, quinta: 4, sexta: 5, sabado: 6 }[e.diaSemana];
    let diff = (alvo - d.getDay() + 7) % 7;
    if (diff === 0 && e.horaMarcada) {
      const [h, mi] = e.horaMarcada.split(':').map(Number);
      const now = new Date();
      if (h < now.getHours() || (h === now.getHours() && mi <= now.getMinutes())) diff = 7;
    }
    d.setDate(d.getDate() + diff);
  } else if (!e.quando && !e.horaMarcada) return null;
  return isoDate(d);
}
function daySummary() {
  const open = tasks.filter(t => !t.done);
  const today = open.filter(t => !t.due || /hoje/.test(t.due));
  const d = new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
  let out = `Hoje é ${d}. `;
  out += today.length ? 'Pra hoje: ' + today.map(t => t.text + (t.due ? ` (${t.due})` : '')).join('; ') + '. ' : 'Nada pendente pra hoje. ';
  const rest = open.length - today.length;
  if (rest > 0) out += `Mais ${rest} tarefa(s) aberta(s) pra depois. `;
  if (routines.length) out += 'Rotinas: ' + routines.join('; ') + '.';
  return out.trim();
}
const PEOPLE = {
  jorge: 'O Jorge é seu sócio na Serafins: tráfego pago e contratação de músicos.',
  andre: 'O André é seu sócio na Serafins: briefings e a carteira dele.',
  bia: 'A Bia (Beatriz) é sua sócia na Serafins: marketing, plataformas e vendas.',
  beatriz: 'A Bia (Beatriz) é sua sócia na Serafins: marketing, plataformas e vendas.',
  erika: 'A Erika é sua esposa, da Lima Fest Assessoria.'
};

function reply(text, learned) {
  const nome = (memories.find(m => /^Nome:/.test(m)) || 'Nome: Lucas').replace('Nome:', '').trim();
  const r = SextaBrain.think(text, brainState, { nome });
  if (r.action === 'calc') return tryCalc(text) || 'Não consegui fazer essa conta.';
  if (r.action === 'add_task') {
    if (!r.entities.tarefa) { brainState.context.pending = 'task'; return 'O que eu anoto?'; }
    const due = dueLabel(r.entities);
    const data = dueDate(r.entities);
    if (!tasks.some(t => !t.done && norm(t.text) === norm(r.entities.tarefa) && (t.dueDate || null) === data && (t.hora || null) === (r.entities.horaMarcada || null)))
      tasks.push({ text: r.entities.tarefa, done: false, due, dueDate: data, hora: r.entities.horaMarcada || null, quando: r.entities.quando || null });
    return `Anotado: ${r.entities.tarefa}${due ? ' (' + due + ')' : ''}.`;
  }
  if (r.action === 'complete_task' || r.action === 'delete_task') {
    const i = findTask(r.entities.alvo);
    if (i < 0) return 'Não achei essa tarefa aberta. Fala “minhas tarefas” que eu listo.';
    const t = tasks[i];
    if (r.action === 'complete_task') { t.done = true; return `Feito: ${t.text}. ✔`; }
    tasks.splice(i, 1); return `Apaguei a tarefa: ${t.text}.`;
  }
  if (r.action === 'next_task') {
    const t = tasks.find(x => !x.done);
    return t ? `Próxima: ${t.text}${t.due ? ' (' + t.due + ')' : ''}.` : 'Nenhuma tarefa aberta. 🎉';
  }
  if (r.action === 'day_summary') return daySummary();
  if (r.action === 'person') return PEOPLE[r.entities.alvo] || 'Essa pessoa eu ainda não conheço.';
  if (r.action === 'add_routine' && r.entities.alvo) {
    if (!routines.some(x => norm(x) === norm(r.entities.alvo))) routines.push(r.entities.alvo);
    return `Rotina criada: ${r.entities.alvo}.`;
  }
  if (r.action === 'list_routines')
    return routines.length ? 'Suas rotinas: ' + routines.join('; ') + '.' : 'Nenhuma rotina ainda. Fala: “cria rotina ...”';
  if (r.action === 'list_learned')
    return brainState.learned.length
      ? 'O que você me ensinou: ' + brainState.learned.map(l => `“${l.pergunta}” → “${l.resposta}”`).join('; ') + '.'
      : 'Você ainda não me ensinou nenhuma frase. Fala: “quando eu disser X, responda Y”.';
  if (r.action === 'forget') {
    const a = norm(r.entities.alvo || '');
    const before = memories.length + brainState.learned.length;
    if (a) {
      memories = memories.filter(m => !norm(m).includes(a) && !a.includes(norm(m).replace(/^[^:]+: /, '')));
      brainState.learned = brainState.learned.filter(l => norm(l.pergunta) !== a);
    }
    return (memories.length + brainState.learned.length) < before ? 'Esquecido. 🗑️' : 'Não achei isso na minha memória.';
  }
  if (r.action === 'correct_name' && r.entities.alvo) {
    memories = memories.filter(m => !/^Nome:/.test(m));
    memories.unshift('Nome: ' + r.entities.alvo);
    return `Corrigido: ${r.entities.alvo}.`;
  }
  if (r.action === 'memory')
    return learned.length ? 'Guardado na memória: ' + learned.join('; ') + '.' : 'Guardado.';
  if (r.action === 'voice_on' || r.action === 'voice_off') {
    voice = r.action === 'voice_on';
    $('#voiceToggle').textContent = 'Voz: ' + (voice ? 'ligada' : 'desligada');
    if (!voice) window.speechSynthesis?.cancel();
    return voice ? 'Voz ligada.' : 'Voz desligada.';
  }
  if (r.action === 'list_tasks') {
    const open = tasks.filter(x => !x.done);
    return open.length ? 'Suas tarefas abertas: ' + open.map(x => x.text).join('; ') + '.'
      : 'Você não tem tarefas abertas.';
  }
  if (r.action === 'about_me') return aboutLucas();
  if (r.action === 'time')
    return 'Agora são ' + new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) + '.';
  if (r.action === 'date') {
    const d = new Date();
    if (r.arg === 'amanha') d.setDate(d.getDate() + 1);
    if (r.arg === 'depois de amanha') d.setDate(d.getDate() + 2);
    if (r.arg === 'ontem') d.setDate(d.getDate() - 1);
    const label = r.arg === 'amanha' ? 'Amanhã é ' : r.arg === 'depois de amanha' ? 'Depois de amanhã é ' : r.arg === 'ontem' ? 'Ontem foi ' : 'Hoje é ';
    return label + d.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) + '.';
  }
  if (r.response) {
    brainState.context.lastResponse = r.response;
    return learned.length && r.intent !== 'ensino'
      ? r.response + ' (Anotei: ' + learned.join('; ') + '.)' : r.response;
  }
  if (learned.length) return 'Anotado: ' + learned.join('; ') + '.';
  return 'Entendi.';
}

function speak(text) {
  if (!voice || !('speechSynthesis' in window)) return;
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'pt-BR';
  speechSynthesis.cancel();
  speechSynthesis.speak(u);
}

function send(text) {
  if (!text.trim()) return;
  messages.push({ who: 'me', text });
  const learned = learn(text);
  const r = reply(text, learned);
  messages.push({ who: 'her', text: r });
  save(); render(); speak(r);
}

$('#form').onsubmit = e => { e.preventDefault(); send($('#input').value); $('#input').value = ''; };
$('#taskForm').onsubmit = e => {
  e.preventDefault();
  if ($('#taskInput').value.trim()) tasks.push({ text: $('#taskInput').value.trim(), done: false });
  $('#taskInput').value = ''; save(); render();
};
document.onclick = e => {
  const tab = e.target.dataset.tab;
  if (tab) ['chat', 'memory', 'tasks'].forEach(id => $('#' + id).hidden = id !== tab);
  if (e.target.dataset.delMemory !== undefined) { memories.splice(+e.target.dataset.delMemory, 1); save(); render(); }
  if (e.target.dataset.delUnknown !== undefined) { brainState.unknown.splice(+e.target.dataset.delUnknown, 1); save(); render(); }
  if (e.target.dataset.delTask !== undefined) { tasks.splice(+e.target.dataset.delTask, 1); save(); render(); }
  if (e.target.dataset.delRoutine !== undefined) { routines.splice(+e.target.dataset.delRoutine, 1); save(); render(); }
};
document.onchange = e => {
  if (e.target.dataset.task !== undefined) { tasks[+e.target.dataset.task].done = e.target.checked; save(); }
};
$('#voiceToggle').onclick = () => {
  voice = !voice;
  $('#voiceToggle').textContent = 'Voz: ' + (voice ? 'ligada' : 'desligada');
  if (!voice) window.speechSynthesis?.cancel();
};
$('#mic').onclick = () => {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) { alert('Este navegador não ouve o microfone. Digita pra mim.'); return; }
  const r = new SR();
  r.lang = 'pt-BR';
  r.onresult = e => send(e.results[0][0].transcript);
  r.onerror = () => alert('Não consegui ouvir. Tenta de novo ou digita.');
  r.start();
};
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
if (!messages.length) messages.push({ who: 'her', text: 'Oi, Lucas! Sou a Sexta-feira. Fala ou digita comigo.' });
save(); render();

// Lembrete com horário: avisa na conversa quando chega a hora (app aberto).
setInterval(() => {
  const now = new Date();
  const hhmm = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
  let changed = false;
  for (const t of tasks) {
    if (!t.done && !t.reminded && t.hora === hhmm && (t.dueDate ? t.dueDate === isoDate(now) : (!t.quando || t.quando === 'hoje'))) {
      t.reminded = true; changed = true;
      const msg = `⏰ Lembrete: ${t.text}.`;
      messages.push({ who: 'her', text: msg }); speak(msg);
    }
  }
  if (changed) { save(); render(); }
}, 20000);
