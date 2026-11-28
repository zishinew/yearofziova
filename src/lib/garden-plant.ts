import type { SupabaseClient } from "@supabase/supabase-js";
import { GARDEN_COLUMNS, GARDEN_SIZE, crowded, type FlowerInput, type GardenFlower } from "@/lib/garden";

export const PLANTING_PACE = { perHour: 3, perDay: 10, gardenPerMinute: 30 } as const;

/** Plants a checked flower unless this planter, or the garden as a whole, is going too fast. */
export async function plantCheckedFlower(client: SupabaseClient, planter: string, flower: FlowerInput, now = Date.now()): Promise<{ flower?: GardenFlower; error?: string }> {
  const since = (ms: number) => new Date(now - ms).toISOString();
  const [mine, everyone, growing] = await Promise.all([
    client.from("garden_flowers").select("created_at").eq("planter_hash", planter).gte("created_at", since(86_400_000)).order("created_at", { ascending: false }).limit(PLANTING_PACE.perDay),
    client.from("garden_flowers").select("id", { count: "exact", head: true }).gte("created_at", since(60_000)),
    client.from("garden_flowers").select("x,depth").order("created_at", { ascending: false }).limit(GARDEN_SIZE),
  ]);
  if (mine.error || everyone.error || growing.error) return { error: "The garden is resting. Please try again soon." };
  const lastHour = (mine.data ?? []).filter(row => Date.parse(row.created_at) > now - 3_600_000).length;
  if ((mine.data?.length ?? 0) >= PLANTING_PACE.perDay) return { error: "You've planted plenty today. Come back tomorrow!" };
  if (lastHour >= PLANTING_PACE.perHour) return { error: "Let those flowers grow a little. Try again in an hour." };
  if ((everyone.count ?? 0) >= PLANTING_PACE.gardenPerMinute) return { error: "The garden is busy. Try again in a minute." };
  // The page already steers clear of other flowers; this only catches two planted at once.
  if (crowded(flower, growing.data ?? [], 0.8)) return { error: "Someone just planted there. Try a spot a little to the side." };
  const { data, error } = await client.from("garden_flowers").insert({ ...flower, planter_hash: planter }).select(GARDEN_COLUMNS).single();
  return error || !data ? { error: "Couldn't plant your flower. Please try again." } : { flower: data as GardenFlower };
}
