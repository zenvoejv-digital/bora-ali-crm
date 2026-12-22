"use client";

import { useEffect } from "react";
import { abrirNoWhatsAppWeb } from "@/lib/whatsapp-web";

/** Em todo o CRM: no computador, botões de WhatsApp abrem direto a conversa no WhatsApp Web. */
export function WhatsAppGlobal() {
  useEffect(() => {
    document.addEventListener("click", abrirNoWhatsAppWeb);
    return () => document.removeEventListener("click", abrirNoWhatsAppWeb);
  }, []);
  return null;
}
