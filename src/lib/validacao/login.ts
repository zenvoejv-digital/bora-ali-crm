import { z } from "zod";

export const loginSchema = z.object({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .min(1, "Informe o e-mail.")
    .max(254, "E-mail muito longo.")
    .pipe(z.email("E-mail inválido.")),
  senha: z.string().min(6, "A senha tem pelo menos 6 caracteres.").max(200, "Senha muito longa."),
  next: z.string().max(500).optional(),
});

export type LoginInput = z.infer<typeof loginSchema>;

export type EstadoLogin = {
  erro?: string;
  campos?: Partial<Record<"email" | "senha", string>>;
  email?: string;
};
