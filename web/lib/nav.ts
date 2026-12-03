// 左メニューの構成。legacy: true の項目はまだ移植前で、旧画面を新しいタブで開く。
import { LEGACY_BASE } from "./api.ts";

export type NavLink = { label: string; href: string; legacy?: boolean };
export type NavGroup = { title?: string; links: NavLink[] };

const legacyPortal = (hash: string) => `${LEGACY_BASE}portal/#${hash}`;

export const NAV: NavGroup[] = [
  {
    links: [
      { label: "ホーム", href: "/" },
      { label: "運営カレンダー", href: "/calendar" },
    ],
  },
  {
    title: "季節イベント",
    links: [
      { label: "母の日", href: legacyPortal("mother"), legacy: true },
      { label: "父の日", href: legacyPortal("father"), legacy: true },
      { label: "敬老の日", href: legacyPortal("aged"), legacy: true },
      { label: "バレンタイン", href: legacyPortal("valentine"), legacy: true },
      { label: "ホワイトデー", href: legacyPortal("white"), legacy: true },
      { label: "梨・柿", href: legacyPortal("pear"), legacy: true },
      { label: "カニ", href: legacyPortal("crab"), legacy: true },
    ],
  },
  {
    title: "長期休暇の出荷予定",
    links: [
      { label: "山陰", href: legacyPortal("holiday-sanin"), legacy: true },
      { label: "沖縄", href: legacyPortal("holiday-okinawa"), legacy: true },
    ],
  },
  {
    title: "個口数",
    links: [
      { label: "山陰", href: legacyPortal("koguchisu-sanin"), legacy: true },
      { label: "沖縄", href: legacyPortal("koguchisu-okinawa"), legacy: true },
    ],
  },
  {
    title: "取引先",
    links: [{ label: "業務情報", href: legacyPortal("business"), legacy: true }],
  },
];
