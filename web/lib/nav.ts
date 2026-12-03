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
      { label: "母の日", href: "/events/mother" },
      { label: "父の日", href: "/events/father" },
      { label: "敬老の日", href: "/events/aged" },
      { label: "バレンタイン", href: "/events/valentine" },
      { label: "ホワイトデー", href: "/events/white" },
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
