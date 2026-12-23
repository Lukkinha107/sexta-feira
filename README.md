# Sexta-feira

Assistente pessoal do Lucas — PWA celular, gratuita, sem Netlify.

## Fase 1 (atual)
- Chat por texto e voz do navegador (pt-BR, ligar/desligar)
- Memória automática local, visível e apagável
- Tarefas/lembretes locais
- Cérebro de regras pt-BR: saudações, perguntas básicas, “o que sabe sobre mim?” com memórias seed (Lucas/Serafins/Violima/Lima Fest), tarefas e cálculo (expressões, %, metade/dobro)
- Instalável como PWA, funciona offline após primeiro acesso

Dados ficam no aparelho (`localStorage`). Nada sai sem permissão.

## Stack gratuita planejada
- Código: GitHub (repo privado `Lukkinha107/sexta-feira`)
- App: GitHub Pages (se o plano permitir Pages em repo privado; senão, repo público só com código, sem dados pessoais)
- Banco/login futuros: Supabase free tier
- Cérebro IA futuro: modelo barato/free tier com limite, só com permissão do Lucas
- Voz: APIs do navegador, custo zero

## Rodar local
Sirva a pasta com qualquer servidor estático, ex.: `python3 -m http.server 8000`, e abra no celular/navegador.

## Próximas fases
Rotinas, calendário/e-mail com permissão, web solicitada, integrações Serafins/Violima/Lima Fest, segurança/backup.

## Cérebro próprio v1 (sem API externa)
- `brain-data.js`: conhecimento editável (intenções, exemplos, sinônimos, respostas, ações).
- `brain.js`: motor local — classificação por pontuação/similaridade, tolerante a acento, gíria e erro de digitação; contexto curto; entidades (nome, tarefa, conta, data/hora).
- Aprendizado no aparelho: "quando eu disser X, responda Y", "aprende: X -> Y" ou correção "não, o certo é Y". Frases não entendidas vão pra fila "Frases pra revisar" na aba Memória.
- Teste: `node test-brain.js`

## Jarvis v0.01 (3 etapas de melhoria)
- Linguagem: mais intenções (emoções, elogio, piada, pessoas, resumo do dia), gírias, saudação+pedido, contexto (pending, próxima tarefa, depois de amanhã).
- Anti-falso-positivo: comandos explícitos prioritários (apagar/concluir/esquecer/rotina/memória), negação, guardas por intenção (hora/data/conta/resumo/voz).
- Assistente: tarefa com data/hora e lembrete no horário (app aberto), concluir/apagar por nome, rotinas, resumo do dia, esquecer memória/aprendido, listar aprendido, corrigir nome, voz por comando.
- Testes: `node test-brain.js` (66 casos).
