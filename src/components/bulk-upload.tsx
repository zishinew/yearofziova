"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { planBulkUpload } from "@/lib/bulk-upload-plan";
import { bulkTrackError, uploadBulkTrack, type BulkTrack } from "@/lib/bulk-track-upload";
import { AdminPreview } from "@/components/admin-preview";
import { detuneInputValue, notesWithDetune, parseTrackText, splitDetune } from "@/lib/track-upload";

type Entry = BulkTrack & { tags: string; notes: string; detune: string; status: "queued" | "uploading" | "done" | "error"; message: string };
function entryDetails(entry: Entry) {
  return {
    tags: entry.tags.split(",").map(tag => tag.trim()).filter(Boolean),
    notes: notesWithDetune(entry.notes.split("\n").map(note => note.trim()).filter(Boolean), entry.detune),
  };
}
function entryError(entry: Entry, kind: "beats" | "loops") {
  const invalid = bulkTrackError(entry, kind);
  if (invalid) return invalid;
  const { tags, notes } = entryDetails(entry);
  if (!notes) return "Enter the detune in cents, e.g. 50 or +50.";
  if (tags.length > 30 || tags.some(tag => tag.length > 80)) return "Use up to 30 tags, 80 characters each.";
  if (notes.length > 30 || notes.some(note => note.length > 500)) return "Use up to 30 notes, 500 characters each.";
  return null;
}
export function BulkUpload({ kind, onBusy, onCompleted }: { kind: "beats" | "loops"; onBusy: (busy: boolean) => void; onCompleted: (count: number, published: boolean) => void }) {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [busy, setBusy] = useState(false);
  const [summary, setSummary] = useState("");
  const running = useRef(false);
  const stop = useRef(false);
  useEffect(() => () => { stop.current = true; }, []);
  useEffect(() => {
    if (!busy) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [busy]);
  function choose(files: FileList | null) {
    if (!files || running.current) return;
    const planned = planBulkUpload(Array.from(files), kind);
    setEntries(planned.map(entry => {
      const { detune, notes } = splitDetune(entry.notes);
      return { ...entry, id: crypto.randomUUID(), bpm: entry.bpm === null ? "" : String(entry.bpm), tags: "", notes: notes.join("\n"), detune: detuneInputValue(detune), status: "queued", message: "" };
    }));
    setSummary(planned.length ? `${planned.length} ${kind} found. ${kind === "beats" ? "Matching covers" : "Matching ZIP previews"} are included; other files are skipped.` : `No ${kind === "beats" ? "WAV files" : "audio or ZIP files"} found.`);
  }
  function update(id: string, patch: Partial<Entry>) {
    setEntries(previous => previous.map(entry => entry.id === id ? { ...entry, ...patch } : entry));
  }
  const remaining = entries.filter(entry => entry.status !== "done");
  const invalid = remaining.some(entry => entryError(entry, kind));
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (running.current || !remaining.length || invalid) return;
    const published = true;
    running.current = true; stop.current = false; setBusy(true); onBusy(true); setSummary("");
    let succeeded = 0;
    let failed = 0;
    try {
      for (const entry of remaining) {
        if (stop.current) break;
        update(entry.id, { status: "uploading", message: "Preparing…" });
        try {
          const { tags, notes } = entryDetails(entry);
          await uploadBulkTrack(entry, kind, published, tags, notes ?? [], message => update(entry.id, { message }));
          update(entry.id, { status: "done", message: published ? "Uploaded · Published" : "Uploaded · Draft" });
          succeeded++;
        } catch (error) {
          update(entry.id, { status: "error", message: error instanceof Error ? error.message : "Upload failed. Try again." });
          failed++;
        }
      }
    } finally {
      running.current = false; setBusy(false); onBusy(false);
      setSummary(`${succeeded} uploaded${failed ? ` · ${failed} failed — fix or retry them below` : ""}${stop.current ? " · Stopped. Remaining files are still queued." : ""}.`);
      if (succeeded) onCompleted(succeeded, published);
    }
  }
  return <section className="admin-bulk">
    <h2>Bulk upload {kind}</h2>
    <p className="admin-hint">{kind === "beats" ? "Choose a folder of WAVs. Each becomes a beat with an automatic MP3 and a full length preview. Covers match the filename or cover.jpg in the same folder." : "Each audio file becomes a loop. ZIP kits use matching preview audio, e.g. kit.zip + kit-preview.mp3."} Titles, BPM and detune are inferred from filenames. Detune 50 means down, +50 means up.</p>
    <form onSubmit={submit} onKeyDown={event => { if (event.key === "Enter" && event.target instanceof HTMLInputElement && event.target.type !== "file") event.preventDefault(); }}>
      <fieldset disabled={busy} className="admin-fields">
        <div className="admin-field-pair">
          <label>Choose a folder<input type="file" multiple {...{ webkitdirectory: "" }} onChange={event => { choose(event.target.files); event.target.value = ""; }} /></label>
          <label>Or select multiple files<input type="file" multiple accept={kind === "beats" ? ".wav,.jpg,.jpeg,.png,.webp" : ".mp3,.wav,.ogg,.m4a,.flac,.zip,.jpg,.jpeg,.png,.webp"} onChange={event => { choose(event.target.files); event.target.value = ""; }} /></label>
        </div>
        {entries.length > 0 && <p className="admin-hint">Uploading publishes these tracks in your catalog.</p>}
      </fieldset>
      {entries.length > 0 && <ul className="bulk-queue" aria-label="Upload queue">
        {entries.map(entry => <li key={entry.id} className={`bulk-entry bulk-entry-${entry.status}`}>
          <div className="bulk-file-name">{entry.file.webkitRelativePath || entry.file.name}</div>
          <AdminPreview id={`admin-upload-${entry.id}`} title={entry.title} bpm={Number(entry.bpm)} file={kind === "beats" ? entry.file : entry.preview} />
          <fieldset disabled={busy || entry.status === "done"} className="admin-fields">
            <div className="bulk-entry-fields"><label>Title<input value={entry.title} maxLength={120} onChange={event => update(entry.id, { title: event.target.value, status: "queued", message: "" })} onBlur={() => { const parsed = parseTrackText(entry.title); const { detune, notes } = splitDetune(parsed.notes); update(entry.id, { title: parsed.title, notes: [...new Set([...entry.notes.split("\n").filter(Boolean), ...notes])].join("\n"), ...(detune === undefined ? {} : { detune: detuneInputValue(detune) }) }); }} /></label><label>BPM<input type="number" min={1} max={400} step={1} value={entry.bpm} onChange={event => update(entry.id, { bpm: event.target.value, status: "queued", message: "" })} /></label></div>
            <div className="bulk-entry-fields">
              {kind === "beats" && <label>Musical key<span className="admin-hint">Blank detects on upload</span><input value={entry.musicalKey ?? ""} maxLength={40} onChange={event => update(entry.id, { musicalKey: event.target.value, status: "queued", message: "" })} /></label>}
              <label>Detune<span className="admin-hint">Cents</span><input value={entry.detune} maxLength={16} placeholder="50 / +50" onChange={event => update(entry.id, { detune: event.target.value, status: "queued", message: "" })} /></label>
            </div>
            <label>Tags<span className="admin-hint">Separate with commas</span><input value={entry.tags} maxLength={2400} onChange={event => update(entry.id, { tags: event.target.value, status: "queued", message: "" })} /></label>
            <label>Additional notes<span className="admin-hint">One per line · @handles are credited as producers</span><textarea value={entry.notes} maxLength={15000} rows={2} onChange={event => update(entry.id, { notes: event.target.value, status: "queued", message: "" })} /></label>
            <div className="admin-field-pair">{kind === "beats" && <label>Cover art<span className="admin-hint">{entry.cover?.name || "Optional"}</span><input type="file" accept=".jpg,.jpeg,.png,.webp" onChange={event => update(entry.id, { cover: event.target.files?.[0] || null, status: "queued", message: "" })} /></label>}
              {kind === "loops" && /\.zip$/i.test(entry.file.name) && <label>Preview audio<span className="admin-hint">{entry.preview?.name || "Required for ZIP kits"}</span><input type="file" accept=".mp3,.wav,.ogg,.m4a,.flac" onChange={event => update(entry.id, { preview: event.target.files?.[0] || null, status: "queued", message: "" })} /></label>}
            </div>
          </fieldset>
          <div className="bulk-entry-footer"><p className={entry.status === "error" || (entry.status === "queued" && entryError(entry, kind)) ? "auth-error" : "auth-message"} role="status">{entry.message || entryError(entry, kind) || "Ready to upload"}</p>{!busy && entry.status !== "done" && <button type="button" className="auth-text-link" onClick={() => setEntries(previous => previous.filter(item => item.id !== entry.id))}>Remove</button>}</div>
        </li>)}
      </ul>}
      <div className="bulk-upload-actions">
        {remaining.length > 0 && <button className="auth-submit" type="submit" disabled={busy || invalid}>{busy ? "Uploading…" : `Upload & publish ${remaining.length} ${kind}`}</button>}
        {busy && <button className="auth-text-link" type="button" onClick={() => { stop.current = true; setSummary("Stopping after the current file finishes…"); }}>Stop after current file</button>}
        {!busy && entries.length > 0 && <button className="auth-text-link" type="button" onClick={() => { setEntries([]); setSummary(""); }}>Clear queue</button>}
      </div>
      {summary && <p className="auth-message bulk-summary" role="status">{summary}</p>}
      {busy && <p className="admin-hint">Keep this page open until the uploads finish.</p>}
    </form>
  </section>;
}
