// Configuração do adaptador OpenNext para Cloudflare Workers.
// O CRM é todo dinâmico (dados por usuário), então não usamos cache incremental (R2).
import { defineCloudflareConfig } from "@opennextjs/cloudflare";

export default defineCloudflareConfig({});
