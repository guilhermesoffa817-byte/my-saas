import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { TEM_BANCO, banco, limpar, montarEstudio } from "./banco";
import {
  confirmarPeloCodigo,
  codigoDoHorario,
  horarioPeloCodigo,
  mandarLembretesDevidos,
  pedirRemarcarPeloCodigo,
} from "@/lib/lembrete-de-horario/operacoes";
import { remarcarHorarioNoBanco } from "@/lib/agenda-operacoes";

const sp = (texto: string) => new Date(`${texto}-03:00`);
const VALIDA = new Date("2026-12-31T00:00:00.000Z");

describe.skipIf(!TEM_BANCO)("lembrete do horário no WhatsApp", () => {
  let estudio: Awaited<ReturnType<typeof montarEstudio>>;
  const enviar = vi.fn(async () => ({ ok: true as const, id: "wamid.1" }));

  beforeEach(async () => {
    vi.stubEnv("WHATSAPP_TOKEN", "t");
    vi.stubEnv("WHATSAPP_NUMERO_ID", "1");
    enviar.mockClear();
    await limpar();
    estudio = await montarEstudio("lembrete");
    const db = await banco();
    await db.assinatura.create({
      data: { usuarioId: estudio.usuario.id, status: "ativa", plano: "pro_mensal", validaAte: VALIDA },
    });
    // Horário: 10/10 às 14h em São Paulo.
    await db.agendamento.update({ where: { id: estudio.agendamento.id }, data: { inicio: sp("2026-10-10T14:00:00") } });
  });

  afterAll(async () => {
    vi.unstubAllEnvs();
    await limpar();
    await (await banco()).$disconnect();
  });

  it("manda a véspera uma vez só, com o código do link, e depois o de 2 horas", async () => {
    const db = await banco();
    const r1 = await mandarLembretesDevidos(db, sp("2026-10-09T13:00:00"), enviar);
    const r2 = await mandarLembretesDevidos(db, sp("2026-10-09T13:15:00"), enviar);
    expect(r1.enviados).toBe(1);
    expect(r2.enviados).toBe(0);
    const pedido = (enviar.mock.calls[0] as unknown as [{ para: string; momento: string; codigo: string; parametros: string[] }])[0];
    expect(pedido.para).toBe("5566992513501");
    expect(pedido.momento).toBe("vespera");
    expect(pedido.parametros[0]).toBe("Cliente");
    const horario = await db.agendamento.findUniqueOrThrow({ where: { id: estudio.agendamento.id } });
    expect(horario.codigoConfirmacao).toBe(pedido.codigo);

    const r3 = await mandarLembretesDevidos(db, sp("2026-10-10T12:00:00"), enviar);
    expect(r3.enviados).toBe(1);
    expect(await db.lembreteDeAgendamento.count()).toBe(2);
  });

  it("rotina em dobro ao mesmo tempo não manda em dobro", async () => {
    const db = await banco();
    const agora = sp("2026-10-09T13:00:00");
    const [a, b] = await Promise.all([
      mandarLembretesDevidos(db, agora, enviar),
      mandarLembretesDevidos(db, agora, enviar),
    ]);
    expect(a.enviados + b.enviados).toBe(1);
  });

  it("não manda no Normal, nem para quem pediu sem lembrete, nem se a dona desligou", async () => {
    const db = await banco();
    await db.assinatura.update({ where: { usuarioId: estudio.usuario.id }, data: { plano: "mensal" } });
    expect((await mandarLembretesDevidos(db, sp("2026-10-09T13:00:00"), enviar)).enviados).toBe(0);
    await db.assinatura.update({ where: { usuarioId: estudio.usuario.id }, data: { plano: "vip_mensal" } });
    await db.cliente.update({ where: { id: estudio.cliente.id }, data: { semLembretes: true } });
    expect((await mandarLembretesDevidos(db, sp("2026-10-09T13:00:00"), enviar)).enviados).toBe(0);
    await db.cliente.update({ where: { id: estudio.cliente.id }, data: { semLembretes: false } });
    await db.usuario.update({ where: { id: estudio.usuario.id }, data: { lembreteDeHorario: false } });
    expect((await mandarLembretesDevidos(db, sp("2026-10-09T13:00:00"), enviar)).enviados).toBe(0);
    expect(enviar).not.toHaveBeenCalled();
  });

  it("sem as chaves da Meta, não faz nada", async () => {
    const db = await banco();
    vi.stubEnv("WHATSAPP_TOKEN", "");
    expect((await mandarLembretesDevidos(db, sp("2026-10-09T13:00:00"), enviar)).enviados).toBe(0);
  });

  it("falha do WhatsApp fica registrada e não repete", async () => {
    const db = await banco();
    const falha = vi.fn(async () => ({ ok: false as const, motivo: "131026 número sem WhatsApp" }));
    const r = await mandarLembretesDevidos(db, sp("2026-10-09T13:00:00"), falha);
    expect(r.falhas).toBe(1);
    const lembrete = await db.lembreteDeAgendamento.findFirstOrThrow();
    expect(lembrete.situacao).toBe("falhou");
  });

  it("a cliente confirma ou pede para remarcar pelo link; remarcar o horário zera tudo", async () => {
    const db = await banco();
    const codigo = (await codigoDoHorario(db, estudio.usuario.id, estudio.agendamento.id))!;
    expect(await codigoDoHorario(db, estudio.usuario.id, estudio.agendamento.id)).toBe(codigo);
    expect((await horarioPeloCodigo(db, codigo))?.usuario.nomeNegocio).toBe("Estúdio lembrete");
    expect(await horarioPeloCodigo(db, "nao-existe-esse")).toBeNull();

    expect(await confirmarPeloCodigo(db, codigo, sp("2026-10-09T13:00:00"))).toBe(true);
    // Confirmado: a véspera não sai.
    expect((await mandarLembretesDevidos(db, sp("2026-10-09T13:30:00"), enviar)).enviados).toBe(0);

    expect(await pedirRemarcarPeloCodigo(db, codigo, sp("2026-10-09T14:00:00"))).toBe(true);
    let horario = await db.agendamento.findUniqueOrThrow({ where: { id: estudio.agendamento.id } });
    expect(horario.confirmadoEm).toBeNull();
    expect(horario.remarcarPedidoEm).not.toBeNull();
    // Pediu para remarcar: nenhum lembrete.
    expect((await mandarLembretesDevidos(db, sp("2026-10-10T12:00:00"), enviar)).enviados).toBe(0);

    // Depois que o horário passou, o link não muda mais nada.
    expect(await confirmarPeloCodigo(db, codigo, sp("2026-10-11T10:00:00"))).toBe(false);

    await remarcarHorarioNoBanco(db, estudio.usuario.id, {
      id: estudio.agendamento.id,
      inicio: sp("2026-10-12T15:00:00"),
      servicoId: estudio.servico.id,
    });
    horario = await db.agendamento.findUniqueOrThrow({ where: { id: estudio.agendamento.id } });
    expect(horario.remarcarPedidoEm).toBeNull();
  });
});
