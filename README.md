# tec MUSIC

Plataforma de ensino musical com IA. Node.js + Express, banco SQLite, front-end em HTML/JS (`index.html`).

## Rodar no seu computador
1. Instale o Node.js 20 ou mais novo.
2. `npm install`
3. (Opcional, para o Professor com IA) `export ANTHROPIC_API_KEY=sua_chave`
4. `npm start` e abra http://localhost:3000
5. `npm test` roda o teste de ponta a ponta da API.

O microfone do afinador só funciona em `localhost` ou em endereço `https`.

## Publicar na internet (Render, Railway, Fly.io ou qualquer serviço com Docker)
1. Envie esta pasta para um repositório no GitHub.
2. Crie um serviço web apontando para o repositório (ele usa o `Dockerfile`).
3. Configure as variáveis do `env.example` no painel: `JWT_SECRET`, `ANTHROPIC_API_KEY`, `DATABASE_PATH=/data/tecmusic.db`.
4. **Anexe um disco persistente em `/data`**. Sem ele, o banco some a cada nova publicação.
5. A hospedagem entrega o `https` automaticamente (necessário para o microfone).

## Estrutura
- `server.js`: API (cadastro, login, cursos, progresso, professor IA) e banco.
- `index.html`: aplicativo (afinador, metrônomo, acordes, cursos, professor).
- `smoke.js`: testes.

## Como expandir
- Novos cursos e aulas: inserir linhas em `courses` e `lessons` (ou editar `SEED` em `server.js` num banco novo).
- Para muitos usuários ou vários servidores, trocar SQLite por PostgreSQL mantendo as mesmas rotas.

## Ainda não implementado
Tablaturas, correção do que o aluno toca comparada com uma lição, aulas de outros instrumentos além do violão, perfil e comunidade.
