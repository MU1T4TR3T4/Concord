# Concord

Aplicativo de voz, salas e transmissão de tela para um grupo de amigos.

- `app/` — aplicativo de computador (Electron + React + TypeScript).
- `server/` — servidor (Cloudflare Workers + Durable Object com SQLite). Voz e tela passam pelo Cloudflare Realtime SFU.

## Desenvolvimento

Servidor local (sem voz, que depende dos segredos da Cloudflare):

```bash
cd server && npm install && npm run dev
```

Aplicativo apontando para o servidor local:

```bash
cd app && npm install && npm run dev
```

## Jogos

A seção **Jogos** roda páginas de jogo dentro do Concord, cada uma isolada em um quadro (`iframe` com `sandbox`), sem acesso à conta de quem joga.

- `games/` guarda os jogos que vêm com o Concord (hoje, o Bala City, na pasta `linha-de-fogo`, nome antigo dele, e a Sinuca do Boteco, na pasta `sinuca`). No deploy, `server/scripts/copy-games.mjs` copia a pasta para `server/public/games` e grava os cabeçalhos de isolamento.
- Qualquer pessoa pode enviar um jogo (`.zip` com `index.html`, ou só uma página `.html`; até 60 MB). Os arquivos ficam no banco do servidor e saem em `/api/game/<id>/...`.
- Quem está na mesma sala de voz e abre o mesmo jogo cai na mesma partida. O servidor só repassa as mensagens entre os jogadores (`game.msg`, até 45 por segundo e 2000 caracteres cada); o jogo decide o que fazer com elas.
- A página conversa com o aplicativo por `postMessage`; o contrato está no começo de `app/src/renderer/src/Games.tsx` e no painel "Como fazer um jogo funcionar em grupo" da própria seção.

## Publicar

Servidor:

```bash
cd server && npm run deploy
```

Segredos do servidor (definidos com `npx wrangler secret put NOME`):

- `REGISTRATION_CODE` — código de convite. O cadastro é aberto; o admin só passa a pedir o código se ligar a opção no painel.
- `SFU_APP_ID` e `SFU_APP_SECRET` — app do Cloudflare Realtime SFU.

Instalador para Windows (sai em `app/release/`, usando a URL de `app/.env.production`):

```bash
cd app && npm run dist
```

## App Android

Fica em `android/`. É uma janela (WebView) com a versão web, mais captura de tela nativa e
serviço em segundo plano. Precisa do Java 17 e do Android SDK (plataforma 35).

```bash
cd android && ./build-apk.sh
```

O APK sai em `android/app/build/outputs/apk/release/` e é publicado junto com o servidor
(`cd server && npm run deploy`), em `https://<servidor>/concord.apk`.
