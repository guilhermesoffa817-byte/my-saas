import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

/**
 * Guarda segredos de terceiros (o token do Mercado Pago de cada dona) cifrados
 * no banco. Quem ler o banco sem a chave vê só lixo.
 *
 * A chave vem de COFRE_SEGREDO; sem ela, deriva do SESSAO_SEGREDO, que já
 * existe na Netlify. Trocar qualquer um dos dois invalida os tokens guardados:
 * a dona só precisa conectar o Mercado Pago de novo.
 */
function chave() {
  const base = process.env.COFRE_SEGREDO || process.env.SESSAO_SEGREDO;
  if (!base || base.length < 16) {
    throw new Error("Defina COFRE_SEGREDO ou SESSAO_SEGREDO com pelo menos 16 caracteres.");
  }
  return createHash("sha256").update(`bossa-cofre:${base}`).digest();
}

/** Texto -> "v1.<iv>.<tag>.<cifrado>", tudo em base64url. */
export function cifrar(texto: string) {
  const iv = randomBytes(12);
  const cifra = createCipheriv("aes-256-gcm", chave(), iv);
  const cifrado = Buffer.concat([cifra.update(texto, "utf8"), cifra.final()]);
  const tag = cifra.getAuthTag();
  return ["v1", iv, tag, cifrado].map((parte) => (typeof parte === "string" ? parte : parte.toString("base64url"))).join(".");
}

/** O contrário de {@link cifrar}. Estragado ou de outra chave: null. */
export function decifrar(guardado: string | null | undefined): string | null {
  if (!guardado) return null;
  const partes = guardado.split(".");
  if (partes.length !== 4 || partes[0] !== "v1") return null;
  try {
    const [iv, tag, cifrado] = partes.slice(1).map((parte) => Buffer.from(parte, "base64url"));
    const decifra = createDecipheriv("aes-256-gcm", chave(), iv);
    decifra.setAuthTag(tag);
    return Buffer.concat([decifra.update(cifrado), decifra.final()]).toString("utf8");
  } catch {
    return null;
  }
}

/**
 * Assinatura curta de um texto com o segredo do servidor. Serve para a rotina
 * agendada da Netlify provar que é ela chamando, e para o "state" do login no
 * Mercado Pago, sem precisar de nenhuma variável nova.
 */
export function assinarTexto(texto: string) {
  return createHmac("sha256", chave()).update(texto).digest("base64url");
}

export function conferirAssinatura(texto: string, assinatura: string | null | undefined) {
  if (!assinatura) return false;
  const certa = Buffer.from(assinarTexto(texto));
  const recebida = Buffer.from(assinatura);
  return certa.length === recebida.length && timingSafeEqual(certa, recebida);
}
