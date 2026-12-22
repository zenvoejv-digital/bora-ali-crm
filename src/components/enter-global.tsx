"use client";

import { useEffect } from "react";
import { enterProximoCampoGlobal } from "@/lib/enter-proximo-campo";

/** Em todo o CRM: Enter passa para o próximo campo de qualquer formulário de cadastro ou edição. */
export function EnterGlobal() {
  useEffect(() => {
    document.addEventListener("keydown", enterProximoCampoGlobal);
    return () => document.removeEventListener("keydown", enterProximoCampoGlobal);
  }, []);
  return null;
}
