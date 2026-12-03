# Jesus Ama o Sertão — Reserva de Assentos no Ônibus LD

Site para escolha de poltronas da Viagem Missionária ao Nordeste (**Lourdes Tur — Ônibus LD, 44 lugares**).

## Recursos

- **Login simples**: Nome (usuário) + Telefone com DDD (senha).
- **Mapa interativo fiel ao ônibus LD Lourdes Tur**: 44 poltronas (`01` a `44`), com posição exata de Janela (`J`), Corredor (`C`), `ESCADA` e `BANHEIRO`.
- **Banco de dados Cloudflare D1** (`viagem-nordeste-db`): atualização em tempo real, proteção atômica contra reserva dupla.
- **Painel ADM** (Délia, Gustavo e Natan):
  - Visualização completa de quem escolheu cada poltrona (com telefone).
  - Cadastro individual e **importação em massa** de passageiros (`Nome - Telefone`).
  - Atribuição manual, liberação ou bloqueio de poltronas.
  - Abertura/fechamento da escolha de assentos.
  - Exportação para **CSV/Excel**, **Impressão** e **Cópia formatada para WhatsApp**.

## Desenvolvimento local

```bash
npm install
npm run db:migrate:local
npm run build
npx wrangler dev
```

## Deploy automático

Todo `git push` na branch `main` dispara automaticamente o build e deploy no **Cloudflare Workers**.
