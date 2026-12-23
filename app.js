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
    `<li><label><input type="checkbox" data-task="${i}" ${t.done ? 'checked' : ''}> ${escapeHtml(t.text)}</label><button data-del-task="${i}">apagar</button></li>`).join('')
    || '<li>Nenhuma tarefa.</li>';
}

// Normaliza para casar intenções sem depender de acento/caixa/pontuação.
function norm(s) {
  return String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[?!.,;:\-]+/g, ' ').replace(/\bsexta feira\b/g, ' ').replace(/\s+/g, ' ').trim();
}

function learn(text) {
  const rules = [
    [/meu nome (?:é|e) ([^,.]+)/i, m => `Nome: ${m[1].trim()}`],
    [/(?:eu )?prefiro ([^,.]+)/i, m => `Prefere ${m[1].trim()}`],
    [/(?:eu )?n[aã]o gosto de ([^,.]+)/i, m => `Não gosta de ${m[1].trim()}`],
    [/(?:eu )?gosto de ([^,.]+)/i, m => `Gosta de ${m[1].trim()}`],
    [/trabalho (?:das|de|entre) ([^,.]+)/i, m => `Trabalha ${m[1].trim()}`],
    [/(?:eu )?moro em ([^,.]+)/i, m => `Mora em ${m[1].trim()}`],
    [/minha esposa (?:é|e|se chama) ([^,.]+)/i, m => `Esposa: ${m[1].trim()}`],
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

function reply(text, learned) {
  const nome = (memories.find(m => /^Nome:/.test(m)) || 'Nome: Lucas').replace('Nome:', '').trim();
  const r = SextaBrain.think(text, brainState, { nome });
  if (r.action === 'calc') return tryCalc(text) || 'Não consegui fazer essa conta.';
  if (r.action === 'add_task' && r.entities.tarefa) {
    tasks.push({ text: r.entities.tarefa, done: false });
    return `Anotado nas tarefas: ${r.entities.tarefa}.`;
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
    if (r.arg === 'ontem') d.setDate(d.getDate() - 1);
    const label = r.arg === 'amanha' ? 'Amanhã é ' : r.arg === 'ontem' ? 'Ontem foi ' : 'Hoje é ';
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
};
document.onchange = e => {
  if (e.target.dataset.task !== undefined) { tasks[+e.target.dataset.task].done = e.target.checked; save(); }
};
$('#voiceToggle').onclick = () => {
  voice = !voice;
  $('#voiceToggle').textContent = 'Voz: ' + (voice ? 'ligada' : 'desligada');
  if (!voice) speechSynthesis?.cancel();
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
