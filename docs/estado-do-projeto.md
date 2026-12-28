# Estado do projeto Bossa

Atualizado em 11/11/2026. Quem retomar o trabalho deve começar por aqui.

## O produto
O Bossa é um SaaS brasileiro de agenda, cobrança e finanças para estúdios (salão, unhas, estética, barbearia, sobrancelha...).
- Stack: Next.js 16 (App Router), Prisma 6 e Postgres no Supabase.
- Login próprio por cookie (`sessao_estudio`, jose). Cada conta é um estúdio, separado por `usuarioId`.
- Tailwind v4 com tokens em `src/app/globals.css` (azul royal `#2350a8`, a cor da logo, no token `terracota`, sobre creme `#f7f3ec`; fontes Fraunces nos títulos e Instrument Sans no texto).

**Planos** (`src/lib/assinatura.ts`; desde 04/11/2026 são três, e os preços podem ser trocados pelas variáveis `PLANO_*_CENTAVOS` na Netlify; as variáveis antigas `ASSINATURA_*` não valem mais):

| Plano | Códigos | Preço | O que libera (`src/lib/recursos.ts`) |
|---|---|---|---|
| Normal | `mensal` / `anual` | R$ 79/mês ou R$ 790/ano | agenda, link, clientes, serviços, cobrança pelo WhatsApp, finanças |
| Pro | `pro_mensal` / `pro_anual` | R$ 129/mês ou R$ 1.290/ano | + leitura de contrato e recibo (IA), contas a pagar, custos, relatório/contador, cobrança no piloto até 30 clientes/mês |
| VIP | `vip_mensal` / `vip_anual` | R$ 189/mês ou R$ 1.890/ano | + cobrança no piloto sem limite, equipe, assistente |

- Os códigos antigos foram mantidos: quem tinha o Simples está no Normal e quem tinha o Completo está no VIP. Ninguém perdeu função.
- "Cobrança automática" de verdade (mandar sozinho e dar baixa sozinho) **não existe**: desde 29/11/2026 o Pro tem a "cobrança no piloto" com limite de 30 clientes diferentes por mês (`CLIENTES_NO_PILOTO_DO_PRO`, `src/lib/piloto-do-mes.ts`) e o VIP sem limite (recurso `pilotoSemLimite`). É (a lista diária de quem cobrar, com mensagem pronta). Fazer a automática exige Asaas ou Mercado Pago.
- A leitura de contrato e recibo some da vitrine enquanto a IA estiver desligada.
- Cada plano tem "Assinar o X" na página de vendas: `/criar-conta?plano=pro` → depois do cadastro, `/painel/assinatura?assinar=pro` com o Pix do plano marcado. Função bloqueada leva a `/painel/assinatura?plano=pro|vip`.

**Demonstração:** não existe teste grátis. Dá para ver o estúdio de exemplo (somente leitura) de dois jeitos:
- **Sem cadastro** (30/10/2026): os botões "Conhecer o sistema" da página de vendas levam a `/demonstracao`, que grava o cookie `visita_demonstracao` (`src/lib/demonstracao/visita.ts`) e abre o painel com o exemplo. Qualquer escrita leva a `/criar-conta?demonstracao=1`.
- **Com conta criada e sem plano:** qualquer escrita leva à tela de compra.

**Pagamento:** Pix manual. A cliente avisa que pagou e o admin confirma em Pagamentos (`/painel/admin`).

**IA** (assistente, leitura de documentos, classificação de custos): desligada em produção, porque falta `ANTHROPIC_API_KEY`. `recursoLigado()` esconde tudo que depende dela.

## Infraestrutura
- **Site no ar:** https://agendaonlinecontabilidade.netlify.app (Netlify, site id `b20e5c13-1a6f-446f-bd9f-0fdc31f2d791`).
  - O site NÃO está ligado ao GitHub. Os deploys foram feitos pelo Netlify MCP.
  - A versão no ar é de 03/10/2026, ainda com "Testar grátis" e os preços antigos.
- **Bloqueio de rede:** a rede da sessão de nuvem bloqueia `api.netlify.com`, `netlify-mcp.netlify.app` e `*.netlify.app`. Para publicar, é preciso uma destas saídas:
  - (a) o dono ligar o Netlify ao GitHub (Site configuration → Build & deploy → Link repository → my-saas, ramo main). É o recomendado: cada merge na main publica sozinho;
  - (b) o dono liberar esses domínios no ambiente da sessão.
  - Não contornar o bloqueio pelo GitHub Actions: isso já foi recusado pela checagem de segurança.
- **Banco:** Supabase, projeto `rhxyytovecdirveisqjr` (sa-east-1).
  - O plano grátis pausa depois de 7 dias sem uso. `.github/workflows/manter-acordado.yml` chama `/api/saude` todo dia.
  - Produção tinha 4 contas, 1 admin e 3 assinaturas ativas (preço antigo, R$ 169).
- **Variáveis novas para configurar na Netlify** (o dono precisa informar os valores): `CONTATO_EMAIL`, `CONTATO_WHATSAPP`, `RESPONSAVEL_NOME`, `RESPONSAVEL_DOCUMENTO` (CPF/CNPJ, exigido pelo Decreto 7.962/2013) e `ENCARREGADO_DE_DADOS`.
  - Sem elas, as frases de contato somem da tela.
  - Home, termos e privacidade são montados no build: mudar essas variáveis exige publicar de novo.

## O que foi feito em outubro
- PRs #4 a #7, já na main:
  - equipe, custos, assistente, agendamento online, relatório e contador;
  - demonstração e planos novos;
  - página de vendas enxuta;
  - modo custo zero (IA escondida);
  - keep-alive do banco;
  - `/llms.txt` (resumo para as IAs recomendarem o Bossa).
- `docs/divulgacao/`: 4 artes de anúncio (feed 1080x1350 e stories 1080x1920), as fontes HTML e o kit de 30 dias de posts orgânicos. O kit já foi revisado: não promete IA nem teste grátis.
- **Teste pré-lançamento:** 5 testadores com Playwright e um verificador para cada um confirmaram 68 problemas, contando os repetidos.
  - A lista com a correção proposta está em `docs/achados-pre-lancamento.json`, agrupada por área.
  - Os ids são os mesmos usados nos ramos abaixo.

## Correções pré-lançamento (concluídas em 24/10/2026)
- Os 6 ramos `claude/fix-*` foram terminados, revisados (só o diff) e juntados em `claude/pronto-pra-vender`, com as sobras entre grupos resolvidas. PR para a main aberto a partir dele.
- Da revisão saíram mais duas correções: o admin só confirma o Pix com o plano e o valor que viu na tela, e o freio de senhas erradas reserva a tentativa numa transação com trava (pedidos em paralelo não furam o limite).
- Verificado: migrações num banco vazio, lint, tipos, 636 testes, build e conferência no navegador a 390px.
- **Riscos conhecidos, deixados como estão (decisão do dono se quiser mudar):**
  - Receber a cobrança com valor menor (um sinal, por exemplo) troca o preço do atendimento pelo valor recebido.
  - Chave Pix antiga com 11 dígitos que vale como CPF e como celular deixa de gerar código até a dona salvar de novo o tipo em Ajustes.
  - Quem sabe o e-mail de uma dona pode segurar a entrada dela com senhas erradas (o freio por e-mail vale até para a senha certa).
  - Remarcar sem o campo de quem atende não confere férias ou saída da profissional no dia novo.
  - O link público `/agendar/demonstracao-bossa` só existe depois que alguém abre a demonstração pela primeira vez.

## Novembro
- PR #13 juntou os três planos (PR #11) com a medição dos anúncios (PR #12: Google Analytics `G-R5PHHWZ27B`, Clarity, Meta Pixel ainda sem id). Cadastro com plano vai para `/painel/assinatura?assinar=X&bem-vindo=conta`.
- O site agora publica sozinho pela Netlify a cada merge na main (o build roda `prisma migrate deploy`, então falha se o banco estiver pausado).
- O banco pausou em 21/10, 30/10, 04/11, 06/11 e 09/11 mesmo com o keep-alive diário: consulta direta ao banco não conta como uso para o Supabase. Saída segura: plano Pro do Supabase (US$ 25/mês), decisão do dono.

## Lembrete no WhatsApp e Pix automático (29/11/2026)
- Lembrete do horário (véspera e 2h antes, link `/confirmar/[codigo]`), Pix que se confirma sozinho pelo Mercado Pago da dona (Pro até 30 clientes/mês, VIP sem limite) e Pix da assinatura que libera o plano sozinho.
- Tudo desligado até as chaves entrarem na Netlify. Passo a passo e custos: `docs/lembrete-e-pix-automatico.md`.
- "Lembrar no WhatsApp" manual na agenda funciona já, em todos os planos.

## Gravar atendimento (29/11/2026)
- Aba `/painel/atendimentos` (recurso `gravarAtendimento`, Pro): a dona escolhe a cliente, marca a autorização (LGPD, dado de saúde) e grava. A fala vira texto pelo reconhecimento de voz do navegador (Chrome/Safari), de graça; o áudio não é guardado. A IA (Claude) organiza resumo, procedimento, produtos, preferências, cuidados, próximos passos e retorno; a dona confere e salva. Cuidados podem ir para as observações da ficha.
- Gravações agrupadas por cliente, com busca por nome ou palavra, e "Apagar" (vale mesmo com plano vencido). Saem junto com a cliente.
- Franquia: 30 resumos/mês no Pro, 150 no VIP (`ATENDIMENTOS_GRAVADOS_*`), ~US$ 0,02 cada. Sem `ANTHROPIC_API_KEY` a aba some.
- Firefox não transcreve: a tela avisa e deixa escrever à mão.

## Dezembro
- 28/12/2026: azul royal (PR #20) e frase nova da página inicial (PR #21), "Sua agenda e seu dinheiro organizados no mesmo lugar.". O texto fala com qualquer pessoa ou empresa que atende com hora marcada, não só com estúdios (decisão do dono).
- A publicação do PR #21 falhou porque a fonte do Google não carregou no build ("next/font/google queries have exactly one entry"). É passageiro: publicar de novo resolve.

## Próximos passos, em ordem
1. Banco sem pausar: decidir o plano Pro do Supabase.
2. Depois de publicar:
   - testar a compra no site no ar;
   - conferir em `/painel/admin` os avisos de Pix "repetidos" que a migração marcou.

## Decisões padrão já tomadas (o dono pode mudar)
- **Troca de plano:** na mesma família, soma os dias; mudando de família com plano ativo, o saldo vira crédito em dinheiro e depois dias no plano novo. Descer de plano vale na hora.
- **Sair:** encerra a conta em todos os aparelhos (sobe `sessaoVersao`).
- **Limite de login:** 5 senhas erradas por e-mail em 24 h, 20 por IP em 1 h; espera de 1 a 15 minutos.
- **Preço:** o atendimento guarda o preço do dia em que foi marcado.
- **Saudação na demonstração:** usa o nome da conta.
- **Termos e privacidade:** os pontos para o advogado ficaram como comentários `REVISAR COM ADVOGADO` no código.
- **Recuperar a senha do admin:** exige o terminal (`npm run senha:link -- email`).

## Pendências do dono
- Contato (e-mail e/ou WhatsApp), nome e CPF/CNPJ para o site e os Termos.
- Ligar o Netlify ao GitHub ou liberar a rede.
- Os 3 assinantes atuais pagam R$ 169: manter esse preço ou subir para R$ 189? (Recomendado: manter até renovarem.)
- Revisão dos Termos por advogado (recomendada).
- Melhoria futura: Pix automático (Mercado Pago ou Asaas, sem mensalidade) no lugar da confirmação manual.

## Ambiente de teste local
- **Postgres local:** `service postgresql start`. O banco de testes é `bossa_mysaas`.
- **`.env` e `.env.teste`:** ficam fora do git. Criar com `DATABASE_URL` e `DIRECT_URL` locais e um `SESSAO_SEGREDO` qualquer.
- **Playwright:** usar o Chromium já instalado, `chromium.launch({ executablePath: '/opt/pw-browsers/chromium' })`. Nunca rodar `playwright install`.
- **Parar servidor:** `kill $(lsof -t -i:PORTA)`. Nunca `pkill -f`, que mata o próprio shell.
