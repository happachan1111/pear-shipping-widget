"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { NAV } from "@/lib/nav";

export function Shell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  useEffect(() => setOpen(false), [pathname]);

  return (
    <div className="shell">
      <header className="topbar">
        <button
          type="button"
          className="menuButton"
          aria-expanded={open}
          aria-controls="sidebar"
          onClick={() => setOpen((v) => !v)}
        >
          <span aria-hidden="true">☰</span> メニュー
        </button>
        <Link href="/" className="brand">ティアラムポータル</Link>
      </header>

      <div className="body">
        <nav id="sidebar" className={"sidebar" + (open ? " open" : "")} aria-label="メインメニュー">
          <Link href="/" className="sidebarBrand">ティアラムポータル</Link>
          {NAV.map((group, i) => (
            <div className="navGroup" key={i}>
              {group.title && <p className="navTitle">{group.title}</p>}
              {group.links.map((link) =>
                link.legacy ? (
                  <a key={link.href} href={link.href} target="_blank" rel="noopener" className="navLink">
                    <span>{link.label}</span>
                    <span className="legacyBadge" title="移植前のため旧画面を新しいタブで開きます">旧画面 ↗</span>
                  </a>
                ) : (
                  <Link
                    key={link.href}
                    href={link.href}
                    className={"navLink" + (pathname === link.href ? " active" : "")}
                    aria-current={pathname === link.href ? "page" : undefined}
                  >
                    {link.label}
                  </Link>
                ),
              )}
            </div>
          ))}
        </nav>
        {open && <button type="button" className="scrim" aria-label="メニューを閉じる" onClick={() => setOpen(false)} />}
        <main className="main">{children}</main>
      </div>
    </div>
  );
}
