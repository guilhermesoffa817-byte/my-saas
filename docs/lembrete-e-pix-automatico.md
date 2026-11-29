# Lembrete do horário no WhatsApp e Pix que se confirma sozinho

Feito em 29/11/2026. Tudo fica **desligado e invisível** até as chaves abaixo
entrarem na Netlify (`recursoLigado()` em `src/lib/recursos.ts`). Nada é vendido
desligado.

## Quem tem o quê

| Recurso | Plano | Liga quando existir |
|---|---|---|
| Lembrete do horário no WhatsApp (véspera e 2h antes, com link de confirmar) | Pro e VIP | `WHATSAPP_TOKEN` e `WHATSAPP_NUMERO_ID` |
| Pix que se confirma sozinho (Mercado Pago da dona) | Pro até 30 clientes/mês, VIP sem limite | `MP_CLIENT_ID` e `MP_CLIENT_SECRET` |
| Pix da assinatura que libera o plano sozinho | Todos que assinam | `MERCADOPAGO_ACCESS_TOKEN` |
| "Lembrar no WhatsApp" manual na agenda, com link de confirmar | Todos | Sempre ligado (custo zero) |

## Como funciona

- **Lembrete:** `netlify/functions/rotina-de-lembretes.mts` roda a cada 15 min e
  chama `POST /api/rotinas/lembretes` assinado com a chave do servidor
  (`src/lib/cofre.ts`). Regras em `src/lib/lembrete-de-horario/regras.ts`:
  véspera até 26h antes (se não confirmou), outro de 2h15 a 30 min antes, só
  das 8h às 21h de São Paulo. Cada envio é reservado na tabela
  `LembreteDeAgendamento` (único por horário e momento): nunca sai em dobro.
- **Link da cliente:** `/confirmar/[codigo]` mostra o horário e os botões
  "Confirmo" e "Preciso remarcar". A agenda mostra "Cliente confirmou" ou
  "Pediu para remarcar". Remarcar o horário zera a confirmação e os lembretes.
- **Pix automático:** a dona toca em "Conectar Mercado Pago" (Cobranças >
  Ajustes), autoriza no Mercado Pago (OAuth) e o token fica cifrado no banco.
  Em cada cobrança, "Gerar Pix que se confirma sozinho" cria o Pix na conta
  dela (vale 72h). O Mercado Pago avisa `/api/pix/mercado-pago`; a rota
  pergunta de volta ao Mercado Pago e só dá baixa (pela mesma
  `receberCobranca()`) se o pagamento for aprovado, da cobrança certa e do
  valor certo. Abrir a cobrança e a rotina de 15 min também conferem, caso o
  aviso se perca.
- **Assinatura:** em `/painel/assinatura`, "Gerar Pix que libera na hora" usa a
  conta Mercado Pago do Bossa; pago, `confirmarPix()` libera o plano sozinho.
  O Pix manual com aviso continua funcionando ao lado.

## Custos (conferir antes de anunciar, mudam com o tempo)

- **Mercado Pago:** sem mensalidade; ~0,99% por Pix recebido, pago pela dona
  (numa escova de R$ 80, R$ 0,79). O Bossa não fica com nada.
- **WhatsApp (Meta):** cada lembrete é uma mensagem de "utilidade", paga pelo
  Bossa: algo entre R$ 0,04 e R$ 0,08 cada. Dois por horário. Uma dona com 150
  horários no mês custa uns R$ 12 a R$ 24 por mês.

## O que o dono precisa fazer (uma vez)

### Mercado Pago (Pix automático)
1. Entrar em https://www.mercadopago.com.br/developers/panel/app com a conta
   Mercado Pago do Bossa e criar uma aplicação ("Bossa", pagamentos online,
   Checkout Transparente/API).
2. Em "Credenciais de produção", copiar o **Access Token** →
   variável `MERCADOPAGO_ACCESS_TOKEN` na Netlify (Pix da assinatura).
3. Na mesma aplicação, copiar **Client ID** e **Client Secret** →
   `MP_CLIENT_ID` e `MP_CLIENT_SECRET`.
4. Em "URLs de redirecionamento" da aplicação, colocar:
   `https://agendaonlinecontabilidade.netlify.app/api/mercado-pago/retorno`

### WhatsApp (lembrete do horário)
1. Em https://business.facebook.com, com o portfólio de negócios, abrir o
   WhatsApp Manager e adicionar um número só para o Bossa (não pode estar em
   uso no app do WhatsApp).
2. Criar os dois modelos, categoria **Utilidade**, idioma **Português (BR)**:
   - `bossa_lembrete_vespera`  
     Texto: `Oi, {{1}}! Aqui é do {{2}}. Passando para lembrar do seu horário de {{3}}: {{4}}. Toque abaixo para confirmar ou pedir para remarcar.`  
     Botão "Visitar site", texto `Confirmar horário`, URL dinâmica:
     `https://agendaonlinecontabilidade.netlify.app/confirmar/{{1}}`
   - `bossa_lembrete_duas_horas`  
     Texto: `Oi, {{1}}! Aqui é do {{2}}. Seu horário de {{3}} é {{4}}. Até já!`
3. Criar um usuário do sistema com token permanente (permissão
   `whatsapp_business_messaging`) → `WHATSAPP_TOKEN`.
4. Copiar o "ID do número de telefone" → `WHATSAPP_NUMERO_ID`.
5. Cadastrar um cartão na conta do WhatsApp Business (a Meta cobra por mensagem).

Depois de salvar as variáveis, publicar de novo o site na Netlify.
