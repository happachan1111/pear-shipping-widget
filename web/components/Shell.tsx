"use client";
// 旧ポータルと同じ外枠：白い上部バー（メニュー・ポータル名・画面名・日付と時計）＋薄いグレーの開閉式サイドバー
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { HeaderClock } from "@/components/HomeClock";
import { NAV_GROUPS, SUPPORT_URL, pageLabel } from "@/lib/nav";

function NavItem({ href, label, legacy, pathname }: { href: string; label: string; legacy?: boolean; pathname: string }) {
  if (legacy)
    return (
      <a href={href} target="_blank" rel="noopener" title="移植前のため旧画面を新しいタブで開きます">
        <span>{label}</span>
        <span className="legacyMark" aria-label="旧画面">↗</span>
      </a>
    );
  return (
    <Link href={href} aria-current={pathname === href ? "page" : undefined}>
      {label}
    </Link>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false); // スマホ：引き出し / PC：折りたたみ
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});
  const topRef = useRef<HTMLElement>(null);

  // 上部バーの高さ（時計やリマインダーで変わる）に合わせてサイドバーの位置を決める
  useEffect(() => {
    const el = topRef.current;
    if (!el) return;
    const set = () => document.documentElement.style.setProperty("--header-h", el.offsetHeight + "px");
    set();
    const ro = new ResizeObserver(set);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => setOpen(false), [pathname]);
  // 今いる画面のグループは開いておく
  useEffect(() => {
    const g = NAV_GROUPS.find((g) => g.links.some((l) => l.href === pathname));
    if (g) setOpenGroups((s) => ({ ...s, [g.key]: true }));
  }, [pathname]);

  return (
    <div className={"shell" + (open ? " navOpen" : "")}>
      <header className="topbar" ref={topRef}>
        <div className="topRow">
          <button type="button" className="menuButton" aria-expanded={open} aria-controls="sidebar" onClick={() => setOpen((v) => !v)}>
            <span className="burger" aria-hidden="true"><i /><i /><i /></span>
            メニュー
          </button>
          <Link href="/" className="brand">ティアラムポータル</Link>
          <span className="crumb">{pageLabel(pathname)}</span>
        </div>
        <HeaderClock />
      </header>

      <nav id="sidebar" className="sidebar" aria-label="業務ツール">
        <p className="navIntro">業務ツール</p>
        <div className="navItems">
          <Link href="/" aria-current={pathname === "/" ? "page" : undefined}><span aria-hidden="true">⌂</span> ホーム</Link>
          <Link href="/calendar" aria-current={pathname.startsWith("/calendar") ? "page" : undefined}>運営カレンダー</Link>
        </div>
        {NAV_GROUPS.map((g) => (
          <details
            key={g.key}
            className="navGroup"
            open={!!openGroups[g.key]}
            onToggle={(e) => {
              const isOpen = (e.currentTarget as HTMLDetailsElement).open;
              setOpenGroups((s) => (s[g.key] === isOpen ? s : { ...s, [g.key]: isOpen }));
            }}
          >
            <summary>{g.title}</summary>
            <div className="navItems sub">
              {g.links.map((l) => <NavItem key={l.href} {...l} pathname={pathname} />)}
            </div>
          </details>
        ))}
        <p className="navNote">必要なツールを、ひとつの入口から。</p>
      </nav>
      <button type="button" className="scrim" aria-label="メニューを閉じる" onClick={() => setOpen(false)} tabIndex={open ? 0 : -1} />

      <main className="main">{children}</main>

      <a className="supportLauncher" href={SUPPORT_URL} target="_blank" rel="noopener">
        <span aria-hidden="true" className="supportIcon">i</span>サポートメニュー
      </a>
    </div>
  );
}
