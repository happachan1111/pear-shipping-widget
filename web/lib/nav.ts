// 左メニューの構成（旧ポータルと同じ並び）。legacy: true の項目はまだ移植前で、旧画面を新しいタブで開く。
import { LEGACY_BASE } from "./api.ts";

export type NavLink = { label: string; href: string; legacy?: boolean };
export type NavGroup = { key: string; title: string; homeLabel: string; pickerHelp: string; links: NavLink[] };

export const legacyPortal = (hash: string) => `${LEGACY_BASE}portal/#${hash}`;

export const NAV_GROUPS: NavGroup[] = [
  {
    key: "event",
    title: "季節イベント",
    homeLabel: "予測・発注・伝票発行",
    pickerHelp: "イベントを選んでください。",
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
    key: "holiday",
    title: "長期休暇の出荷予定",
    homeLabel: "GW・お盆・年末年始",
    pickerHelp: "地域を選んでください。開いた画面で予定表・年を切り替えられます。",
    links: [
      { label: "山陰", href: legacyPortal("holiday-sanin"), legacy: true },
      { label: "沖縄", href: legacyPortal("holiday-okinawa"), legacy: true },
    ],
  },
  {
    key: "parcel",
    title: "個口数",
    homeLabel: "1個口の上限を確認・編集",
    pickerHelp: "地域を選んでください。",
    links: [
      { label: "山陰", href: legacyPortal("koguchisu-sanin"), legacy: true },
      { label: "沖縄", href: legacyPortal("koguchisu-okinawa"), legacy: true },
    ],
  },
];

/** 上部バーに出す「今いる画面」の名前 */
export function pageLabel(pathname: string): string {
  if (pathname === "/") return "ホーム";
  if (pathname.startsWith("/calendar")) return "運営カレンダー";
  for (const g of NAV_GROUPS) for (const l of g.links) if (l.href === pathname) return l.label;
  return "";
}

export const SUPPORT_URL = `${LEGACY_BASE}support/index.html`;
