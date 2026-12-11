import { Sidebar } from "@/components/sidebar";
import { EstiloMarca } from "@/components/estilo-marca";
import { exigirPerfil, getMarca } from "@/lib/sessao";
import { modulosDoPapel } from "@/lib/permissoes";

export default async function CrmLayout({ children }: LayoutProps<"/">) {
  const [perfil, marca] = await Promise.all([exigirPerfil(), getMarca()]);

  return (
    <div className="min-h-screen">
      <EstiloMarca marca={marca} />
      <Sidebar
        modulos={modulosDoPapel(perfil.papel)}
        marca={marca}
        usuario={{ nome: perfil.nome, email: perfil.email, papel: perfil.papel }}
      />
      <div className="lg:pl-72">
        <main className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:px-10 lg:py-10">{children}</main>
      </div>
    </div>
  );
}
