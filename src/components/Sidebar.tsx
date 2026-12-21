import Link from "next/link";
import SearchBox from "./SearchBox";
import AccountBadge from "./AccountBadge";
import ThemeToggle from "./ThemeToggle";
import Icon from "./Icon";
import { folderIcon, getIconsConfig, pageIcon } from "@/lib/icons";
import type { Viewer } from "@/lib/auth/roles";
import type { TreeNode } from "@/lib/content/types";

function TreeView({ node, current, place }: { node: TreeNode; current: string; place: string }) {
  const { show } = getIconsConfig();
  if (node.note) {
    const active = node.note.path === current;
    return (
      <li>
        <Link
          href={node.note.url}
          className={active ? "tree-leaf is-current" : "tree-leaf"}
          aria-current={active ? "page" : undefined}
        >
          {show.sidebarPages && <Icon name={pageIcon(node.note)} className="icon tree-icon" />}
          {node.name}
        </Link>
      </li>
    );
  }
  // Folders open by default only along the path to the current note.
  const open = place.startsWith(node.path + "/");
  const index = node.indexNote;
  return (
    <li>
      <details open={open}>
        <summary>
          {show.sidebarFolders && <Icon name={folderIcon(node.path)} className="icon tree-icon" />}
          {index ? (
            <Link href={index.url} className={index.path === current ? "tree-folder-link is-current" : "tree-folder-link"}>
              {node.name}
            </Link>
          ) : (
            node.name
          )}
        </summary>
        <ul>
          {node.children.map((c) => (
            <TreeView key={c.path + (c.note ? "#n" : "")} node={c} current={current} place={place} />
          ))}
        </ul>
      </details>
    </li>
  );
}

export default function Sidebar({ viewer, tree, current, currentPlace }: { viewer: Viewer; tree: TreeNode; current: string; currentPlace: string }) {
  const siteName = process.env.NEXT_PUBLIC_SITE_NAME ?? "Campaign Wiki";
  return (
    <>
      <input type="checkbox" id="nav-toggle" className="nav-toggle" aria-hidden="true" />
      <header className="topbar">
        <label htmlFor="nav-toggle" className="icon-btn" aria-label="Apri menu">
          ☰
        </label>
        <Link href="/" className="topbar-title">
          {siteName}
        </Link>
        <ThemeToggle />
      </header>

      <nav className="sidebar" aria-label="Indice della wiki">
        <div className="sidebar-head">
          <Link href="/" aria-label={`${siteName} – home`}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo.png" alt={siteName} className="logo" />
          </Link>
          <ThemeToggle />
        </div>
        <SearchBox />
        <p className="quick-links">
          <Link href="/cosmo">✦ Cosmo interattivo</Link>
          <br />
          <Link href="/calendario" className="quick-link-icon">
            {/* Tabler Icons (MIT): calendar */}
            <svg width="1.05em" height="1.05em" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M4 7a2 2 0 0 1 2 -2h12a2 2 0 0 1 2 2v12a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2v-12" />
              <path d="M16 3v4" />
              <path d="M8 3v4" />
              <path d="M4 11h16" />
              <path d="M11 15h1" />
              <path d="M12 15v3" />
            </svg>{" "}
            Calendario di Harret
          </Link>
          <br />
          <Link href="/grafo" className="quick-link-icon">
            <Icon name="topology-star-3" className="icon" /> Grafo delle pagine
          </Link>
        </p>
        <ul className="tree">
          {tree.children.map((c) => (
            <TreeView key={c.path + (c.note ? "#n" : "")} node={c} current={current} place={currentPlace} />
          ))}
        </ul>
        <AccountBadge viewer={viewer} />
      </nav>
    </>
  );
}
