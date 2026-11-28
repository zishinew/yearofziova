"use client";

import Image from "next/image";
import { usePlayback } from "@/components/audio-player";
import { type Beat } from "@/data/beats";
import { useCart } from "@/components/shopping-cart";
import { AdminTrackDownload } from "@/components/admin-track-download";
import { CatalogEdit } from "@/components/catalog-edit";
import { useAdminMode } from "@/components/admin-mode";
import { LoopDownload } from "@/components/loop-download";
import { detuningFromText } from "@/lib/track-upload";

function duration(seconds?: number) {
  if (seconds === undefined || !Number.isFinite(seconds) || seconds < 0) return "—";
  return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
}
// "Detuned 50 cents" reads as "−50¢ detune" in the compact info line.
function noteLabel(note: string) {
  if (!/^detuned\b/i.test(note.trim())) return note;
  // A plain "detuned 50 cents" means down; only an explicit "+50" means up.
  const cents = detuningFromText(note);
  return cents === undefined ? note : `${cents > 0 ? "+" : "−"}${Math.abs(cents)}¢ detune`;
}

function TrackRow({ track, kind }: { track: Beat; kind: "beats" | "loops" }) {
  const isAdmin = useAdminMode();
  const playback = usePlayback();
  const playing = playback.track?.id === track.id && playback.playing;
  const cart = useCart();
  const owned = cart.owns(track.id);
  const added = cart.items.some(item => item.id === track.id);
  const label = owned ? "Upgrade lease" : added ? "Change lease" : "Add to cart";
  const details = [track.bpm ? `${track.bpm} BPM` : "", kind === "beats" ? track.key ?? "" : "", ...(track.notes ?? []).map(noteLabel)].filter(Boolean).join(" · ");
  return <article className={`playlist-track ${playing ? "playlist-track-playing" : ""}`}>
    <button type="button" className="playlist-summary" onClick={() => playback.play(track)} disabled={!track.audioUrl} aria-label={`${playing ? "Pause" : "Play"} ${track.title}`} aria-pressed={playing}>
      {kind === "beats" && (track.coverArt
        ? <Image src={track.coverArt} alt="" width={88} height={88} className="playlist-cover" />
        : <span className="playlist-cover playlist-cover-empty" aria-hidden="true"><Image src="/eye-thumb.png" alt="" width={96} height={57} /></span>)}
      <span className="playlist-name">
        <span className="playlist-title">{track.title}</span>
        {details && <span className="playlist-details">{details}</span>}
      </span>
      <span className="playlist-time"><span className="sr-only">Time: </span>{duration(track.durationSeconds)}</span>
      <span className="playlist-play" aria-hidden="true">{playing ? "pause" : "play"}</span>
    </button>
    {isAdmin ? <div className="playlist-admin-actions"><CatalogEdit id={track.id} title={track.title} /><AdminTrackDownload id={track.id} title={track.title} /></div> : kind === "beats" ? <button type="button" className="track-add" aria-label={`${label} for ${track.title}`} onClick={() => cart.add(track)}>{label}</button> : <LoopDownload id={track.id} title={track.title} />}
  </article>;
}
export function SoundPlaylist({ kind, tracks, loadError = false }: { kind: "beats" | "loops"; tracks: Beat[]; loadError?: boolean }) {
  const title = kind === "beats" ? "Beat Vault" : "Loop Kit";
  return <section className={kind === "beats" ? "sound-playlist beat-playlist" : "sound-playlist"} aria-label={title} data-sky-clear="">
    <div className="playlist-heading"><h1>{title}</h1>
      <p className="playlist-note">{kind === "beats"
        ? "got music? dm me on instagram or discord! if i mess with it, i might hook you up with a free beat."
        : "made something with these? send it my way, i love hearing what you make!"}</p>
    </div>
    <div className="playlist-tracks">{tracks.map(track => <TrackRow key={track.id} track={track} kind={kind} />)}
      {loadError && <p className="playlist-empty" role="status">Couldn’t load the catalog. Please refresh and try again.</p>}
      {!loadError && tracks.length === 0 && <p className="playlist-empty">{kind === "beats" ? "Beats" : "Loops"} coming soon.</p>}
    </div></section>;
}
