-- AlterTable
ALTER TABLE "Agendamento" ADD COLUMN     "codigoConfirmacao" TEXT,
ADD COLUMN     "confirmadoEm" TIMESTAMP(3),
ADD COLUMN     "remarcarPedidoEm" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Cobranca" ADD COLUMN     "mpPagamentoId" TEXT,
ADD COLUMN     "pixCopiaECola" TEXT,
ADD COLUMN     "pixExpiraEm" TIMESTAMP(3),
ADD COLUMN     "pixGeradoEm" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Pagamento" ADD COLUMN     "mpPagamentoId" TEXT,
ADD COLUMN     "pixCopiaECola" TEXT,
ADD COLUMN     "pixExpiraEm" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Usuario" ADD COLUMN     "lembreteDeHorario" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "mpConectadoEm" TIMESTAMP(3),
ADD COLUMN     "mpContaNome" TEXT,
ADD COLUMN     "mpRenovacaoCifrada" TEXT,
ADD COLUMN     "mpTokenCifrado" TEXT,
ADD COLUMN     "mpTokenExpiraEm" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "LembreteDeAgendamento" (
    "id" TEXT NOT NULL,
    "usuarioId" TEXT NOT NULL,
    "agendamentoId" TEXT NOT NULL,
    "momento" TEXT NOT NULL,
    "situacao" TEXT NOT NULL DEFAULT 'enviando',
    "detalhe" TEXT,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LembreteDeAgendamento_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "LembreteDeAgendamento_usuarioId_criadoEm_idx" ON "LembreteDeAgendamento"("usuarioId", "criadoEm");

-- CreateIndex
CREATE UNIQUE INDEX "LembreteDeAgendamento_agendamentoId_momento_key" ON "LembreteDeAgendamento"("agendamentoId", "momento");

-- CreateIndex
CREATE UNIQUE INDEX "Agendamento_codigoConfirmacao_key" ON "Agendamento"("codigoConfirmacao");

-- AddForeignKey
ALTER TABLE "LembreteDeAgendamento" ADD CONSTRAINT "LembreteDeAgendamento_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "Usuario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LembreteDeAgendamento" ADD CONSTRAINT "LembreteDeAgendamento_agendamentoId_fkey" FOREIGN KEY ("agendamentoId") REFERENCES "Agendamento"("id") ON DELETE CASCADE ON UPDATE CASCADE;

