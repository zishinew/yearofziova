import { uploadStorageFile } from "@/lib/storage-upload";
import { wavTo24Bit } from "@/lib/wav-24bit";
import { audioTypes, coverTypes, parseTrackText, safeUploadName, splitDetune, withDetune, type AdminTrack } from "@/lib/track-upload";
import { createBrowserSupabaseClient } from "@/lib/supabase/browser";
import { saveTrack } from "@/app/admin/actions";

export type BulkTrack = { id: string; file: File; preview: File | null; cover: File | null; title: string; bpm: string; musicalKey?: string };
export function bulkTrackError(track: BulkTrack, kind: "beats" | "loops") {
  if (!track.title.trim() || track.title.length > 120) return "Enter a title up to 120 characters.";
  const bpm = Number(track.bpm);
  if (!Number.isInteger(bpm) || bpm < 1 || bpm > 400) return "Enter a BPM from 1 to 400.";
  if (kind === "beats" && !/\.wav$/i.test(track.file.name)) return "Beats need a WAV file.";
  if (kind === "beats" && (track.musicalKey?.trim().length ?? 0) > 40) return "Enter a key up to 40 characters.";
  if (kind === "loops" && !track.preview) return "Choose preview audio for this ZIP.";
  for (const file of [track.file, track.preview]) if (file && !file.size) return "Choose non-empty audio and ZIP files.";
  if (track.cover && !track.cover.size) return "Choose a non-empty cover image.";
  return null;
}

async function duration(file: File) {
  const context = new OfflineAudioContext(2, 1, 44100);
  const audio = await context.decodeAudioData(await file.arrayBuffer());
  return Math.max(1, Math.round(audio.duration));
}

export async function uploadBulkTrack(track: BulkTrack, kind: "beats" | "loops", published: boolean, tags: string[], notes: string[], onProgress: (message: string) => void) {
  const invalid = bulkTrackError(track, kind);
  if (invalid) throw new Error(invalid);
  const client = createBrowserSupabaseClient();
  const uploaded: { bucket: string; path: string }[] = [];
  async function upload(chosen: File, bucket: string, types: Record<string, string>) {
    const extension = chosen.name.split(".").pop()?.toLowerCase() || "";
    if (!types[extension]) throw new Error(`Unsupported file: ${chosen.name}`);
    const file = await wavTo24Bit(chosen, onProgress);
    onProgress(`Uploading ${file.name}…`);
    const path = `${track.id}/${crypto.randomUUID()}.${extension}`;
    await uploadStorageFile(client, bucket, path, file, types[extension], onProgress);
    uploaded.push({ bucket, path });
    return path;
  }
  const parsed = parseTrackText(track.title);
  const fromTitle = splitDetune(parsed.notes);
  const detuneCents = splitDetune(notes).detune ?? fromTitle.detune;
  const trackNotes = withDetune([...new Set([...notes, ...fromTitle.notes])], detuneCents);
  try {
    let preview = track.preview;
    let mp3: File | null = null;
    let seconds: number;
    let musicalKey = kind === "beats" ? track.musicalKey?.trim() || "" : "";
    if (kind === "beats") {
      const { wavToMp3 } = await import("@/lib/wav-to-mp3");
      const generated = await wavToMp3(track.file, onProgress, !musicalKey, detuneCents);
      musicalKey ||= generated.key ?? "";
      preview = generated.preview; mp3 = generated.mp3; seconds = generated.duration;
    } else {
      onProgress("Reading preview…");
      seconds = await duration(preview!);
    }
    const previewPath = await upload(preview!, "track-previews", audioTypes);
    const coverPath = kind === "beats" && track.cover ? await upload(track.cover, "track-covers", coverTypes) : null;
    const downloadPath = await upload(track.file, "purchased-beats", { ...audioTypes, zip: "application/zip" });
    const name = (file: File) => safeUploadName(file.name);
    const leases: { lease: "mp3" | "wav"; path: string; name: string }[] = [];
    if (mp3) {
      const path = await upload(mp3, "purchased-beats", audioTypes);
      leases.push({ lease: "mp3", path, name: name(mp3) }, { lease: "wav", path: downloadPath, name: name(track.file) });
    }
    const payload: AdminTrack = { id: track.id, kind, title: parsed.title || "Untitled", bpm: Number(track.bpm), duration_seconds: seconds, preview_start_seconds: 0, genre: "", musical_key: musicalKey, description: "", moods: [], tags, notes: trackNotes, preview_path: previewPath, cover_path: coverPath, published };
    onProgress("Saving track…");
    const result = await saveTrack(payload, kind === "loops" ? downloadPath : undefined, kind === "loops" ? name(track.file) : undefined, leases);
    if (result.error) throw new Error(result.error);
  } catch (error) {
    // Existing RLS prevents deleting files that were successfully saved.
    await Promise.allSettled(uploaded.map(file => client.storage.from(file.bucket).remove([file.path])));
    throw error;
  }
}
