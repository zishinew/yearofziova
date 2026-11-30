export const audioTypes: Record<string, string> = {
  mp3: "audio/mpeg", wav: "audio/wav", ogg: "audio/ogg", m4a: "audio/mp4", flac: "audio/flac",
};
export const coverTypes: Record<string, string> = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp" };
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type AdminTrack = {
  id: string; kind: "beats" | "loops"; title: string; bpm: number; duration_seconds: number | null;
  genre: string; musical_key: string; description: string; moods: string[]; tags: string[]; notes: string[];
  preview_start_seconds?: number; preview_path: string; cover_path: string | null; published: boolean;
};

export function bpmFromFilename(filename: string): number | null {
  const matches = [...filename.matchAll(/(?:^|[^\d.])(\d{1,3})[\s_-]*bpm(?=$|[^a-z0-9])/gi)];
  const values = new Set(matches.map(match => Number(match[1])).filter(bpm => bpm >= 1 && bpm <= 400));
  return values.size === 1 ? [...values][0] : null;
}

// Detune is stored as a "Detuned -50 cents" note, so it needs no extra column.
// An unsigned "detuned 50 cents" means down. A bare amount needs an explicit
// sign ("+50 cents", "-50c") so other numbers in notes aren't read as detune.
const detuningPattern = /(?<![a-z0-9])detuned[\s_]*([+−-]?\d+(?:\.\d+)?)[\s_]*(?:cents?|c|¢)(?![a-z0-9])|(?<![a-z0-9.+−-])([+−-]\d+(?:\.\d+)?)[\s_]*(?:cents?|c|¢)(?![a-z0-9])/gi;

function signedCents(amount: string) {
  const value = Number(amount.replace("−", "-"));
  if (!Number.isFinite(value)) return undefined;
  return amount.startsWith("+") ? value : -Math.abs(value);
}

export function detuningFromText(text: string): number | undefined {
  const match = [...text.matchAll(detuningPattern)].at(-1);
  return match ? signedCents(match[1] ?? match[2]) : undefined;
}

export function parseTrackText(text: string) {
  const notes: string[] = [];
  const title = text.replace(/_+/g, " ").replace(/@yearofziova\b/gi, "").replace(detuningPattern, (_match, detuned?: string, signed?: string) => {
    const note = `Detuned ${detuned ?? signed} cents`;
    if (!notes.includes(note)) notes.push(note);
    return "";
  }).replace(/_+/g, " ").replace(/\s+/g, " ").replace(/^[\s\-–|]+|[\s\-–|]+$/g, "").trim();
  return { title, notes };
}

export const detuneLabel = (cents: number) => `${cents > 0 ? "+" : "−"}${Math.abs(cents)}¢`;
export const detuneInputValue = (cents?: number) => cents === undefined ? "" : `${cents > 0 ? "+" : "-"}${Math.abs(cents)}`;
const detuneNote = (cents: number) => `Detuned ${detuneInputValue(cents)} cents`;

// Pulls the detune out of notes so it can sit beside the key on its own.
export function splitDetune(notes: readonly string[] = []) {
  return {
    detune: detuningFromText(notes.join("\n")),
    notes: notes.map(note => note.replace(detuningPattern, " ").replace(/\s+/g, " ").replace(/^[\s,;·|–-]+|[\s,;·|–-]+$/g, "")).filter(Boolean),
  };
}

export function withDetune(notes: readonly string[], cents?: number) {
  const rest = splitDetune(notes).notes;
  return cents === undefined ? rest : [...rest, detuneNote(cents)];
}

// The detune field uses the same convention: "50" means down, "+50" means up.
// Returns null when the text isn't an amount of cents.
export function parseDetuneInput(value: string): number | undefined | null {
  const match = value.trim().match(/^(?:detuned\s*)?([+−-]?)\s*(\d+(?:\.\d+)?)\s*(?:cents?|c|¢)?$/i);
  if (!value.trim()) return undefined;
  if (!match || Number(match[2]) > 1200) return null;
  return Number(match[2]) === 0 ? undefined : signedCents(match[1] + match[2]);
}

// The typed detune wins; otherwise keep one already written in the notes.
export function notesWithDetune(notes: readonly string[], input: string) {
  const typed = parseDetuneInput(input);
  if (typed === null) return null;
  return withDetune(notes, typed ?? splitDetune(notes).detune);
}

// Every track is produced by @yearofziova; any other @handle in the notes
// (e.g. "collab w @name") is credited after it.
export function producersFromNotes(notes: readonly string[] = []) {
  const producers = ["@yearofziova"];
  for (const handle of notes.join(" ").match(/(?<![a-z0-9._@])@[a-z0-9._]*[a-z0-9_]/gi) ?? []) {
    if (!producers.some(producer => producer.toLowerCase() === handle.toLowerCase())) producers.push(handle);
  }
  return producers.join(" + ");
}

type NamedTrack = { title: string; bpm?: number | null; musical_key?: string | null; notes?: readonly string[] | null };

// "title 140bpm F♯ minor detuned -50 cents @yearofziova + @name". Only the
// characters filesystems reject are removed, so @ and + survive.
export function trackFileBase(track: NamedTrack, detune = splitDetune(track.notes ?? []).detune) {
  const name = [
    parseTrackText(track.title).title || "Untitled",
    track.bpm ? `${track.bpm}bpm` : "",
    track.musical_key?.trim(),
    detune === undefined ? "" : `detuned ${detuneInputValue(detune)} cents`,
    producersFromNotes(track.notes ?? []),
  ].filter(Boolean).join(" ");
  return name.replace(/[/\\:*?"<>|\p{Cc}]/gu, " ").replace(/\s+/g, " ").trim().replace(/^\.+/, "").slice(0, 200);
}

export const trackDownloadName = (track: NamedTrack, extension: string, detune?: number) =>
  `${trackFileBase(track, detune ?? splitDetune(track.notes ?? []).detune)}.${extension}`;

export const safeUploadName = (name: string) => name.replace(/[/\\:*?"<>|\p{Cc}]/gu, "_").slice(0, 200);

// Supabase's SDK runs encodeURI over the already-encoded download name, so
// "@" would reach the browser as a literal "%40". Add it after signing.
export function withDownloadName(signedUrl: string, name: string) {
  const url = new URL(signedUrl);
  url.searchParams.set("download", name);
  return url.toString();
}

export function metadataFromFilename(filename: string) {
  const text = filename.replace(/\.[^.]+$/, "").replace(/(?:^|[\s_-])\d{1,3}[\s_-]*bpm(?=$|[\s_-])/gi, " ");
  return { ...parseTrackText(text), bpm: bpmFromFilename(filename) };
}
