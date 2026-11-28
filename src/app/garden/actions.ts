"use server";

import { createHmac } from "node:crypto";
import { headers } from "next/headers";
import { prepareFlower, type GardenFlower } from "@/lib/garden";
import { plantCheckedFlower } from "@/lib/garden-plant";
import { getAdminSession } from "@/lib/supabase/admin";
import { createServiceSupabaseClient } from "@/lib/supabase/service";
import { UUID } from "@/lib/track-upload";

export async function plantFlower(input: unknown): Promise<{ flower?: GardenFlower; error?: string }> {
  const prepared = prepareFlower(input);
  if ("error" in prepared) return prepared;
  let client;
  try { client = createServiceSupabaseClient(); } catch { return { error: "The garden isn't open yet." }; }
  const request = await headers();
  const address = request.get("x-forwarded-for")?.split(",")[0]?.trim() || request.get("x-real-ip") || "unknown";
  // Keyed so stored hashes can't be reversed into addresses.
  const planter = createHmac("sha256", process.env.SUPABASE_SECRET_KEY!).update(`garden:${address}`).digest("hex");
  return plantCheckedFlower(client, planter, prepared.flower);
}

export async function removeFlower(id: string): Promise<{ error?: string }> {
  if (!await getAdminSession()) return { error: "Admin access required." };
  if (typeof id !== "string" || !UUID.test(id)) return { error: "That flower is gone." };
  const { error } = await createServiceSupabaseClient().from("garden_flowers").delete().eq("id", id);
  return error ? { error: "Couldn't remove that flower." } : {};
}
