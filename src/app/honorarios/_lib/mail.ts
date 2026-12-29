import nodemailer from "nodemailer";

/** La casilla que manda los mails: un Gmail con su clave de aplicación (no la contraseña de la cuenta). */
export const mailListo = () => !!(process.env.MAIL_USUARIO && process.env.MAIL_CLAVE);

export async function enviarMail({ para, asunto, texto, adjuntos }: {
  para: string[]; asunto: string; texto: string; adjuntos: { filename: string; content: Buffer; contentType: string }[];
}) {
  if (!mailListo()) throw new Error("Falta cargar MAIL_USUARIO y MAIL_CLAVE en Vercel para poder mandar mails.");
  const port = Number(process.env.MAIL_PUERTO || 465);
  const transporte = nodemailer.createTransport({
    host: process.env.MAIL_SERVIDOR || "smtp.gmail.com", port, secure: port === 465,
    // Google muestra la clave en grupos de cuatro letras: los espacios no cuentan
    auth: { user: process.env.MAIL_USUARIO, pass: process.env.MAIL_CLAVE!.replace(/\s/g, "") },
    connectionTimeout: 15_000, greetingTimeout: 15_000, socketTimeout: 45_000,
  });
  try {
    const r = await transporte.sendMail({ from: process.env.MAIL_USUARIO, to: para, subject: asunto, text: texto, attachments: adjuntos });
    if (r.rejected.length) throw new Error(`El servidor de mail rechazó a: ${r.rejected.map(String).join(", ")}. A los demás les llegó.`);
  } catch (e) {
    if ((e as { code?: string }).code === "EAUTH") throw new Error("Gmail rechazó la clave. Revisá MAIL_USUARIO y MAIL_CLAVE en Vercel: tiene que ser una clave de aplicación.");
    throw e;
  }
}
