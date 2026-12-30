import Link from "next/link";
import { requireInstaller } from "@/lib/auth";
import { logout } from "@/features/admin/actions";
export default async function InstallerLayout({ children }: { children: React.ReactNode }) {
  const { profile } = await requireInstaller();
  return <div className="min-h-dvh bg-surface">
    <header className="bg-navy-700 text-white"><div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3">
      <Link href="/admin/mi-agenda" className="font-bold tracking-wide">IRON MALLAS<span className="block text-xs font-normal text-white/80">{profile.full_name}</span></Link>
      <form action={logout}><button className="min-h-11 rounded-lg border border-white/40 px-4 text-sm">Cerrar sesión</button></form>
    </div></header>
    <main className="mx-auto max-w-5xl p-4 pb-10">{children}</main>
  </div>;
}
