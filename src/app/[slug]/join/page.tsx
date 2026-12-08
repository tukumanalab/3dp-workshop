import { Footer, Topbar } from "@/components/Topbar";
import { JoinForm } from "@/components/JoinForm";
import { prisma } from "@/lib/db";
import { loadWorkshopPage } from "@/lib/pages";
import { S } from "@/lib/strings";
import { ui } from "@/lib/ui";

export const dynamic = "force-dynamic";

export default async function JoinPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ code?: string; name?: string; id?: string }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const { workshop } = await loadWorkshopPage(slug, { requireView: false });
  // ?name= は名前入りのカード（QR）から。?id= は以前の ID カードとの互換で、その人の表示名に置き換える。
  let initialName = typeof sp.name === "string" ? sp.name : "";
  if (!initialName && typeof sp.id === "string" && sp.id) {
    const p = await prisma.participant.findUnique({
      where: { workshopId_loginId: { workshopId: workshop.id, loginId: sp.id.trim().toLowerCase() } },
      select: { displayName: true, deletedAt: true },
    });
    if (p && !p.deletedAt) initialName = p.displayName;
  }
  return (
    <main className={ui.shell}>
      <Topbar center={workshop.title} />
      <div>
        <div className={ui.narrow}>
          <h1 className={ui.h1}>{S.join.title}</h1>
          <p className={ui.muted}>{workshop.title}</p>
          <JoinForm slug={slug} requireCode={!!workshop.joinCode} initialCode={sp.code ?? ""} initialName={initialName} />
          <Footer />
        </div>
      </div>
    </main>
  );
}
