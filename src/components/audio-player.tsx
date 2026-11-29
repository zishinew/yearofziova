"use client";

import Image from "next/image";
import { PlaybackIcon } from "@/components/playback-icon";
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject, type CSSProperties } from "react";
import { watchAudioProgress } from "@/lib/audio-progress";
import type { Beat } from "@/data/beats";
import { useCart } from "@/components/shopping-cart";
import { guestOwnershipChanged, readGuestOwnedTracks } from "@/components/guest-purchase-sync";

type Playback = { track: Beat | null; playing: boolean; play: (track: Beat) => void; playFile: (track: Beat, file: File) => void; musicPlaying: boolean; startMusic: () => void; toggleMusic: () => void };
const PlaybackContext = createContext<Playback>({ track: null, playing: false, play: () => {}, playFile: () => {}, musicPlaying: false, startMusic: () => {}, toggleMusic: () => {} });
function time(seconds: number) {
  return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
}
function PlaybackProgress({ audio, length, shownLength, onSeek }: { audio: RefObject<HTMLAudioElement | null>; length: number; shownLength: number; onSeek: (seconds: number) => void }) {
  const seek = useRef<HTMLInputElement>(null);
  const elapsed = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const player = audio.current;
    if (!player) return;
    let previousText = "";
    return watchAudioProgress(player, seconds => {
      const position = Number.isFinite(seconds) ? Math.max(0, Math.min(seconds, length || 0)) : 0;
      if (seek.current) {
        seek.current.value = String(position);
        seek.current.style.setProperty("--progress", `${length ? position / length * 100 : 0}%`);
      }
      const text = time(position);
      if (text !== previousText) {
        if (elapsed.current) elapsed.current.textContent = text;
        seek.current?.setAttribute("aria-valuetext", `${text} of ${time(shownLength)}`);
        previousText = text;
      }
    });
  }, [audio, length, shownLength]);
  return <>
    <span ref={elapsed} className="playbar-time">0:00</span>
    <input ref={seek} type="range" aria-label="Seek audio" aria-valuetext={`0:00 of ${time(shownLength)}`} min={0} max={length || 1} step="any" defaultValue={0} disabled={!length} onChange={event => {
      const next = Number(event.target.value);
      onSeek(next);
      event.currentTarget.style.setProperty("--progress", `${length ? next / length * 100 : 0}%`);
      if (elapsed.current) elapsed.current.textContent = time(next);
      event.currentTarget.setAttribute("aria-valuetext", `${time(next)} of ${time(shownLength)}`);
    }} />
    <span className="playbar-time">{time(shownLength)}</span>
  </>;
}
export function AudioPlayer({ children }: { children: ReactNode }) {
  const audio = useRef<HTMLAudioElement>(null);
  const interruption = useRef<HTMLAudioElement>(null);
  const request = useRef(0);
  const localSource = useRef<{ file: File; url: string } | null>(null);
  const interruptionActive = useRef(false);
  const nextInterruptionAt = useRef(30);
  const volumeRef = useRef(0.8);
  const cart = useCart();
  const [guestOwnedTracks, setGuestOwnedTracks] = useState<string[]>(() => typeof window === "undefined" ? [] : readGuestOwnedTracks());
  useEffect(() => {
    const refresh = () => setGuestOwnedTracks(readGuestOwnedTracks());
    window.addEventListener(guestOwnershipChanged, refresh);
    window.addEventListener("storage", refresh);
    return () => {
      window.removeEventListener(guestOwnershipChanged, refresh);
      window.removeEventListener("storage", refresh);
    };
  }, []);
  useEffect(() => () => { if (localSource.current) URL.revokeObjectURL(localSource.current.url); }, []);
  const [track, setTrack] = useState<Beat | null>(null);
  /** A closed track whose playbar is still sliding away. */
  const [leaving, setLeaving] = useState<Beat | null>(null);
  const shown = track ?? leaving;
  const [playing, setPlaying] = useState(false);
  const [length, setLength] = useState(0);
  const [volume, setVolume] = useState(0.8);
  const previousVolume = useRef(0.8);
  const [error, setError] = useState("");

  const stopInterruption = useCallback(() => {
    if (!interruptionActive.current) return;
    interruptionActive.current = false;
    if (interruption.current) {
      interruption.current.pause();
      interruption.current.currentTime = 0;
    }
    if (audio.current) audio.current.volume = volumeRef.current;
  }, []);

  const playInterruption = useCallback(() => {
    const sound = interruption.current;
    const player = audio.current;
    if (!sound || !player || interruptionActive.current || player.paused) return;
    interruptionActive.current = true;
    player.volume = volumeRef.current * 0.3;
    sound.volume = volumeRef.current;
    sound.currentTime = 0;
    void sound.play().catch(() => stopInterruption());
  }, [stopInterruption]);

  const ownsTrack = !!track && (cart.owns(track.id) || guestOwnedTracks.includes(track.id));
  useEffect(() => {
    if (!track || track.kind !== "beats" || !playing || !cart.ownershipReady || ownsTrack) {
      stopInterruption();
      return;
    }
    const timer = window.setInterval(() => {
      const player = audio.current;
      if (player && player.currentTime >= nextInterruptionAt.current) {
        nextInterruptionAt.current = player.currentTime + 30;
        playInterruption();
      }
    }, 250);
    return () => window.clearInterval(timer);
  }, [track, playing, cart.ownershipReady, ownsTrack, playInterruption, stopInterruption]);
  useEffect(() => () => stopInterruption(), [stopInterruption]);

  // How far the playbar's controls reach up the screen (its top padding is see-through),
  // so the home page can sit its links right on top of them.
  const bar = useRef<HTMLElement>(null);
  const showingBar = shown !== null;
  // Measured before the first paint, so the page glides straight to its new place.
  useLayoutEffect(() => {
    const element = bar.current;
    if (!showingBar || !element) return;
    const measure = () => document.body.style.setProperty("--playbar-reach", `${element.offsetHeight - parseFloat(getComputedStyle(element).paddingTop)}px`);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => { observer.disconnect(); document.body.style.removeProperty("--playbar-reach"); };
  }, [showingBar]);

  // A closed playbar slides down out of view (and the page eases back down) before it goes.
  useEffect(() => {
    if (!leaving) return;
    const timer = window.setTimeout(() => setLeaving(null), 500);
    return () => window.clearTimeout(timer);
  }, [leaving]);

  // Site music: glacier loops in the background until a preview takes over.
  const music = useRef<HTMLAudioElement>(null);
  const [musicPlaying, setMusicPlaying] = useState(false);
  function startMusic() {
    const sound = music.current;
    if (!sound) return;
    if (audio.current && !audio.current.paused) { request.current++; stopInterruption(); audio.current.pause(); }
    sound.volume = 0.55;
    void sound.play().catch(() => setMusicPlaying(false));
  }
  function toggleMusic() {
    if (music.current?.paused) startMusic();
    else music.current?.pause();
  }
  async function resume() {
    const player = audio.current;
    if (!player) return;
    music.current?.pause();
    const ticket = ++request.current;
    setError("");
    try { await player.play(); }
    catch (problem) {
      if (ticket === request.current && !(problem instanceof DOMException && problem.name === "AbortError")) {
        setPlaying(false);
        setError("Couldn't play this track. Please try again.");
      }
    }
  }
  function toggle() {
    if (!audio.current) return;
    if (!audio.current.paused) { request.current++; stopInterruption(); audio.current.pause(); }
    else void resume();
  }
  function play(next: Beat) {
    const player = audio.current;
    if (!player || !next.audioUrl) return;
    if (track?.id === next.id && track.audioUrl === next.audioUrl) { toggle(); return; }
    request.current++;
    stopInterruption();
    nextInterruptionAt.current = 30;
    player.pause();
    player.src = next.audioUrl;
    releaseLocalSource();
    player.volume = volume;
    setTrack(next);
    setLeaving(null);
    setPlaying(false);
    setLength(0);
    void resume();
  }
  function releaseLocalSource() {
    if (localSource.current) URL.revokeObjectURL(localSource.current.url);
    localSource.current = null;
  }
  function playFile(next: Beat, file: File) {
    if (!audio.current) return;
    if (track?.id === next.id && localSource.current?.file === file) { toggle(); return; }
    const url = URL.createObjectURL(file);
    play({ ...next, audioUrl: url });
    localSource.current = { file, url };
  }
  function changeVolume(next: number) {
    volumeRef.current = next;
    setVolume(next);
    if (audio.current) audio.current.volume = interruptionActive.current ? next * 0.3 : next;
    if (interruption.current && interruptionActive.current) interruption.current.volume = next;
    if (next > 0) previousVolume.current = next;
  }
  function close() {
    request.current++;
    stopInterruption();
    const player = audio.current;
    player?.pause();
    player?.removeAttribute("src");
    player?.load();
    releaseLocalSource();
    setLeaving(track);
    setTrack(null);
    setPlaying(false);
    setLength(0);
    setError("");
  }
  const shownLength = length || track?.durationSeconds || 0;
  return <PlaybackContext.Provider value={{ track, playing, play, playFile, musicPlaying, startMusic, toggleMusic }}>
    {children}
    <audio ref={audio} preload="metadata" onPlay={() => setPlaying(true)} onPause={() => { setPlaying(false); stopInterruption(); }} onEnded={() => setPlaying(false)}
      onLoadedMetadata={event => { const duration = event.currentTarget.duration; setLength(Number.isFinite(duration) ? duration : 0); }}
      onDurationChange={event => { const duration = event.currentTarget.duration; setLength(Number.isFinite(duration) ? duration : 0); }}
      onError={() => { setPlaying(false); setError("This track is unavailable. Please try again later."); }} />
    <audio ref={interruption} src="/buy-the-beat.wav" preload="auto" onEnded={stopInterruption} onError={stopInterruption} />
    <audio ref={music} src="/media/glacier.mp3" loop preload="none" onPlay={() => setMusicPlaying(true)} onPause={() => setMusicPlaying(false)} onError={() => setMusicPlaying(false)} />
    {shown && <section ref={bar} className="playbar" aria-label="Audio player" data-leaving={track ? undefined : ""} inert={!track}>
      <div className="playbar-track">
        {shown.coverArt ? <Image src={shown.coverArt} alt="" width={44} height={44} className="playbar-cover" /> : <span className="playbar-cover playbar-cover-empty" aria-hidden="true"><Image src="/eye-thumb.png" alt="" width={96} height={57} /></span>}
        <div><p className="playbar-title">{shown.title}</p><span>ziova</span></div>
      </div>
      <div className="playbar-transport">
        <button type="button" className="playbar-toggle" aria-label={`${playing ? "Pause" : "Play"} audio`} onClick={toggle}><PlaybackIcon playing={playing} size={18} /></button>
        <PlaybackProgress key={`${shown.id}:${shown.audioUrl}`} audio={audio} length={length} shownLength={shownLength} onSeek={seconds => { if (audio.current) audio.current.currentTime = seconds; }} />
      </div>
      <div className="playbar-volume">
        <button type="button" aria-label={volume ? "Mute audio" : "Unmute audio"} onClick={() => changeVolume(volume ? 0 : previousVolume.current)}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4Z" />{volume ? <><path d="M15 8a6 6 0 0 1 0 8" /><path d="M18 5a10 10 0 0 1 0 14" /></> : <path d="m16 9 5 6m0-6-5 6" />}</svg></button>
        <input type="range" aria-label="Volume" style={{ "--progress": `${volume * 100}%` } as CSSProperties} aria-valuetext={`${Math.round(volume * 100)} percent`} min={0} max={1} step={0.01} value={volume} onChange={event => changeVolume(Number(event.target.value))} />
      </div>
      <button type="button" className="playbar-close" aria-label="Close player" onClick={close}>×</button>
      {error && <p className="playbar-error" role="alert">{error}</p>}
    </section>}
  </PlaybackContext.Provider>;
}
export function usePlayback() { return useContext(PlaybackContext); }

export function MusicToggle() {
  const { musicPlaying, toggleMusic } = usePlayback();
  return <button type="button" className="music-toggle" aria-label="Site music" aria-pressed={musicPlaying} title={musicPlaying ? "Pause site music" : "Play site music"} onClick={toggleMusic}>
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M11 5 6 9H3v6h3l5 4Z" />
      {musicPlaying ? <path d="M15.5 9a4 4 0 0 1 0 6M18.5 6a8 8 0 0 1 0 12" /> : <path d="m16 10 5 5m0-5-5 5" />}
    </svg>
  </button>;
}
