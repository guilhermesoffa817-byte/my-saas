-- CreateTable
CREATE TABLE "AtendimentoGravado" (
    "id" TEXT NOT NULL,
    "usuarioId" TEXT NOT NULL,
    "clienteId" TEXT NOT NULL,
    "agendamentoId" TEXT,
    "consentimentoEm" TIMESTAMP(3) NOT NULL,
    "transcricao" TEXT NOT NULL,
    "resumo" TEXT NOT NULL,
    "procedimento" TEXT,
    "produtos" TEXT,
    "preferencias" TEXT,
    "cuidados" TEXT,
    "proximosPassos" TEXT,
    "retornoEmDias" INTEGER,
    "feitoPelaIa" BOOLEAN NOT NULL DEFAULT false,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AtendimentoGravado_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AtendimentoGravado_usuarioId_criadoEm_idx" ON "AtendimentoGravado"("usuarioId", "criadoEm");

-- CreateIndex
CREATE INDEX "AtendimentoGravado_clienteId_criadoEm_idx" ON "AtendimentoGravado"("clienteId", "criadoEm");

-- AddForeignKey
ALTER TABLE "AtendimentoGravado" ADD CONSTRAINT "AtendimentoGravado_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "Usuario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AtendimentoGravado" ADD CONSTRAINT "AtendimentoGravado_clienteId_fkey" FOREIGN KEY ("clienteId") REFERENCES "Cliente"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AtendimentoGravado" ADD CONSTRAINT "AtendimentoGravado_agendamentoId_fkey" FOREIGN KEY ("agendamentoId") REFERENCES "Agendamento"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Só o servidor (Prisma, dono das tabelas) lê e grava: nada pela API pública do Supabase.
ALTER TABLE "AtendimentoGravado" ENABLE ROW LEVEL SECURITY;

-- O resumo do atendimento gravado gasta a franquia de IA com o nome "atendimento".
ALTER TABLE "UsoDeIa" DROP CONSTRAINT "UsoDeIa_recurso_check";
ALTER TABLE "UsoDeIa" ADD CONSTRAINT "UsoDeIa_recurso_check"
  CHECK ("recurso" IN ('classificacao', 'assistente', 'leitura', 'atendimento'));
