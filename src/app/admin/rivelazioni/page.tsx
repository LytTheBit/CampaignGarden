import type { Metadata } from "next";
import { notFound } from "next/navigation";
import NoteShell from "@/components/NoteShell";
import RevealBoard from "@/components/reveal/RevealBoard";
import { getViewer } from "@/lib/auth/viewer";
import { getVault } from "@/lib/content/vault";
import { iconMarkup } from "@/lib/icons";
import { canUseDatabase } from "@/lib/data/permissions";
import { buildRevealCampaigns, buildRevealItems, getRevealCategories } from "@/lib/reveal/catalog";
import { telegramConfigured } from "@/lib/reveal/telegram";
import "./rivelazioni.css";

export const metadata: Metadata = { title: "Rivelazioni" };
export const dynamic = "force-dynamic";

export default async function RevealPage() {
  const viewer = await getViewer();
  if (viewer.role !== "master") notFound();

  const vault = await getVault("master");
  const categories = getRevealCategories().map((c) => ({ id: c.id, label: c.label, iconHtml: iconMarkup(c.icon, "icon") ?? "" }));
  const items = buildRevealItems(vault);

  return (
    <NoteShell viewer={viewer} tree={vault.tree} wide>
      <h1 className="page-title">Rivelazioni</h1>
      {!telegramConfigured() && (
        <p className="reveal-alert">
          Il bot Telegram non è configurato: aggiungi <code>TELEGRAM_BOT_TOKEN</code> e <code>TELEGRAM_CHAT_ID</code> (in <code>.env.local</code> e su Vercel).
        </p>
      )}
      <RevealBoard
        categories={categories}
        campaigns={buildRevealCampaigns(vault)}
        items={items}
        canPublish={canUseDatabase(viewer)}
        iconHtml={{
          send: iconMarkup("send", "icon") ?? "",
          link: iconMarkup("link", "icon") ?? "",
          eyeOff: iconMarkup("eye-off", "icon") ?? "",
          world: iconMarkup("world-upload", "icon") ?? "",
          lock: iconMarkup("lock", "icon") ?? "",
          check: iconMarkup("check", "icon") ?? "",
          close: iconMarkup("x", "icon") ?? "",
          text: iconMarkup("file-text", "icon") ?? "",
        }}
      />
    </NoteShell>
  );
}
