const $=s=>document.querySelector(s);let voice=true;
const store={get(k,d){try{return JSON.parse(localStorage.getItem('sexta:'+k))??d}catch{return d}},set(k,v){localStorage.setItem('sexta:'+k,JSON.stringify(v))}};
let memories=store.get('memories',[]),tasks=store.get('tasks',[]),messages=store.get('messages',[]);
function save(){store.set('memories',memories);store.set('tasks',tasks);store.set('messages',messages)}
function render(){ $('#messages').innerHTML=messages.map(m=>`<div class="msg ${m.who}">${escapeHtml(m.text)}</div>`).join(''); $('#messages').scrollTop=1e9;
$('#memories').innerHTML=memories.map((m,i)=>`<li>${escapeHtml(m)}<button data-del-memory="${i}">apagar</button></li>`).join('')||'<li>Nenhuma memória ainda.</li>';
$('#tasksList').innerHTML=tasks.map((t,i)=>`<li><label><input type="checkbox" data-task="${i}" ${t.done?'checked':''}> ${escapeHtml(t.text)}</label><button data-del-task="${i}">apagar</button></li>`).join('')||'<li>Nenhuma tarefa.</li>';}
function escapeHtml(s){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function learn(text){const rules=[[/meu nome é ([^,.]+)/i,m=>`Nome: ${m[1].trim()}`],[/prefiro ([^,.]+)/i,m=>`Prefere ${m[1].trim()}`],[/trabalho (?:das|de) ([^,.]+)/i,m=>`Trabalha ${m[1].trim()}`],[/lembra que ([^.]+)/i,m=>m[1].trim()]];
for(const [re,fn] of rules){const m=text.match(re);if(m){const v=fn(m);if(!memories.includes(v))memories.push(v)}}}
function reply(text){const t=text.toLowerCase();const calc=text.match(/(-?\d+(?:[.,]\d+)?)\s*([+\-*/x])\s*(-?\d+(?:[.,]\d+)?)/);
if(calc){const a=+calc[1].replace(',','.'),b=+calc[3].replace(',','.');const r={'+':a+b,'-':a-b,'*':a*b,'x':a*b,'/':b?a/b:NaN}[calc[2]];return `Dá ${Number.isFinite(r)?r.toLocaleString('pt-BR'):'não dá pra dividir por zero'}.`}
const task=text.match(/(?:anota|lembra|tarefa)[: ]+(.+)/i);if(task&&!/lembra que/i.test(text)){tasks.push({text:task[1].trim(),done:false});return 'Anotado nas tarefas.'}
if(/o que você lembra|suas memórias/.test(t))return memories.length?memories.join('; '):'Ainda não aprendi nada.';
if(/oi|olá|bom dia|boa tarde|boa noite/.test(t))return 'Oi, Lucas! Tô aqui.';
return 'Anotado. Nesta fase eu converso, lembro, calculo e organizo tarefas; cérebro IA externo entra depois, com sua permissão.'}
function speak(text){if(!voice||!('speechSynthesis'in window))return;const u=new SpeechSynthesisUtterance(text);u.lang='pt-BR';speechSynthesis.cancel();speechSynthesis.speak(u)}
function send(text){if(!text.trim())return;messages.push({who:'me',text});learn(text);const r=reply(text);messages.push({who:'her',text:r});save();render();speak(r)}
$('#form').onsubmit=e=>{e.preventDefault();send($('#input').value);$('#input').value=''};
$('#taskForm').onsubmit=e=>{e.preventDefault();if($('#taskInput').value.trim())tasks.push({text:$('#taskInput').value.trim(),done:false});$('#taskInput').value='';save();render()};
document.onclick=e=>{const tab=e.target.dataset.tab;if(tab){['chat','memory','tasks'].forEach(id=>$('#'+id).hidden=id!==tab)}
if(e.target.dataset.delMemory!==undefined){memories.splice(+e.target.dataset.delMemory,1);save();render()}
if(e.target.dataset.delTask!==undefined){tasks.splice(+e.target.dataset.delTask,1);save();render()}};
document.onchange=e=>{if(e.target.dataset.task!==undefined){tasks[+e.target.dataset.task].done=e.target.checked;save()}};
$('#voiceToggle').onclick=()=>{voice=!voice;$('#voiceToggle').textContent='Voz: '+(voice?'ligada':'desligada');if(!voice)speechSynthesis?.cancel()};
$('#mic').onclick=()=>{const SR=window.SpeechRecognition||window.webkitSpeechRecognition;if(!SR){send('Meu navegador não ouviu o microfone.');return}const r=new SR();r.lang='pt-BR';r.onresult=e=>send(e.results[0][0].transcript);r.onerror=()=>alert('Não consegui ouvir. Tenta de novo ou digita.');r.start()};
if('serviceWorker'in navigator)navigator.serviceWorker.register('sw.js');
if(!messages.length)messages.push({who:'her',text:'Oi, Lucas! Sou a Sexta-feira. Fala ou digita comigo.'});
render();
