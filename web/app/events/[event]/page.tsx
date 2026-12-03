import { notFound } from "next/navigation";
import { SEASONAL, isSeasonalKey } from "@/lib/seasonal";
import { SeasonalEvent } from "@/components/SeasonalEvent";

export function generateStaticParams() {
  return SEASONAL.map((s) => ({ event: s.key }));
}

export const dynamicParams = false;

export default async function Page({ params }: { params: Promise<{ event: string }> }) {
  const { event } = await params;
  if (!isSeasonalKey(event)) notFound();
  return <SeasonalEvent event={event} />;
}
