-- AlterTable
ALTER TABLE "AgendaOnline" ADD COLUMN     "sinalParaQuem" TEXT NOT NULL DEFAULT 'todos',
ADD COLUMN     "sinalPercentual" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "sinalPrazoHoras" INTEGER NOT NULL DEFAULT 3;

-- AlterTable
ALTER TABLE "Agendamento" ADD COLUMN     "pacoteDoClienteId" TEXT,
ADD COLUMN     "sinalRetidoLancamentoId" TEXT;

-- AlterTable
ALTER TABLE "Cobranca" ADD COLUMN     "descricao" TEXT,
ADD COLUMN     "tipo" TEXT NOT NULL DEFAULT 'atendimento';

-- AlterTable
ALTER TABLE "Usuario" ADD COLUMN     "linkAvaliacaoGoogle" TEXT;

-- CreateTable
CREATE TABLE "PacoteDeServico" (
    "id" TEXT NOT NULL,
    "usuarioId" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "servicoId" TEXT NOT NULL,
    "sessoes" INTEGER NOT NULL,
    "precoCentavos" INTEGER NOT NULL,
    "validadeDias" INTEGER,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PacoteDeServico_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PacoteDoCliente" (
    "id" TEXT NOT NULL,
    "usuarioId" TEXT NOT NULL,
    "clienteId" TEXT NOT NULL,
    "pacoteDeServicoId" TEXT,
    "servicoId" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "sessoes" INTEGER NOT NULL,
    "precoCentavos" INTEGER NOT NULL,
    "compradoEm" DATE NOT NULL,
    "validoAte" DATE,
    "cobrancaId" TEXT,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PacoteDoCliente_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ItemDaComanda" (
    "id" TEXT NOT NULL,
    "usuarioId" TEXT NOT NULL,
    "agendamentoId" TEXT NOT NULL,
    "descricao" TEXT NOT NULL,
    "quantidade" INTEGER NOT NULL DEFAULT 1,
    "valorUnitarioCentavos" INTEGER NOT NULL,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ItemDaComanda_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PacoteDeServico_usuarioId_idx" ON "PacoteDeServico"("usuarioId");

-- CreateIndex
CREATE UNIQUE INDEX "PacoteDoCliente_cobrancaId_key" ON "PacoteDoCliente"("cobrancaId");

-- CreateIndex
CREATE INDEX "PacoteDoCliente_usuarioId_clienteId_idx" ON "PacoteDoCliente"("usuarioId", "clienteId");

-- CreateIndex
CREATE INDEX "ItemDaComanda_agendamentoId_idx" ON "ItemDaComanda"("agendamentoId");

-- CreateIndex
CREATE INDEX "ItemDaComanda_usuarioId_idx" ON "ItemDaComanda"("usuarioId");

-- CreateIndex
CREATE INDEX "Agendamento_pacoteDoClienteId_idx" ON "Agendamento"("pacoteDoClienteId");

-- AddForeignKey
ALTER TABLE "Agendamento" ADD CONSTRAINT "Agendamento_pacoteDoClienteId_fkey" FOREIGN KEY ("pacoteDoClienteId") REFERENCES "PacoteDoCliente"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PacoteDeServico" ADD CONSTRAINT "PacoteDeServico_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "Usuario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PacoteDeServico" ADD CONSTRAINT "PacoteDeServico_servicoId_fkey" FOREIGN KEY ("servicoId") REFERENCES "Servico"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PacoteDoCliente" ADD CONSTRAINT "PacoteDoCliente_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "Usuario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PacoteDoCliente" ADD CONSTRAINT "PacoteDoCliente_clienteId_fkey" FOREIGN KEY ("clienteId") REFERENCES "Cliente"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PacoteDoCliente" ADD CONSTRAINT "PacoteDoCliente_pacoteDeServicoId_fkey" FOREIGN KEY ("pacoteDeServicoId") REFERENCES "PacoteDeServico"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PacoteDoCliente" ADD CONSTRAINT "PacoteDoCliente_servicoId_fkey" FOREIGN KEY ("servicoId") REFERENCES "Servico"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PacoteDoCliente" ADD CONSTRAINT "PacoteDoCliente_cobrancaId_fkey" FOREIGN KEY ("cobrancaId") REFERENCES "Cobranca"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ItemDaComanda" ADD CONSTRAINT "ItemDaComanda_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "Usuario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ItemDaComanda" ADD CONSTRAINT "ItemDaComanda_agendamentoId_fkey" FOREIGN KEY ("agendamentoId") REFERENCES "Agendamento"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- O sinal é uma cobrança à parte do mesmo horário: o horário pode ter, ao mesmo
-- tempo, um sinal vivo e a cobrança do resto. Continua um de cada tipo, o que
-- segura o toque duplo em "Cobrar" como antes.
DROP INDEX "Cobranca_agendamento_viva";
CREATE UNIQUE INDEX "Cobranca_agendamento_viva"
  ON "Cobranca" ("agendamentoId", "tipo")
  WHERE "agendamentoId" IS NOT NULL AND "situacao" <> 'cancelada';

-- Segurança por linha, como nas outras tabelas (a API pública do Supabase não lê nada daqui).
ALTER TABLE "PacoteDeServico" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "PacoteDoCliente" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ItemDaComanda" ENABLE ROW LEVEL SECURITY;
