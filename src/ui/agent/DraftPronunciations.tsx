"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { normalizeEnglishAudioWord } from "@/shared/agent/english-pronunciation";
import { englishAudioPreviewHint, englishPronunciationSentences, lessonPronunciationContexts } from "@/shared/agent/pronunciation-context";
import type { LessonDraft } from "@/shared/agent/schema";
import { Button } from "@/ui/kit";
import { agentFetch, AgentHttpError } from "./client";
import { CopyValue } from "./ClaudeConnectionGuide";

type Clip = { word: string; clipId: string };
export type DraftPronunciationPreview = {
  listen: (word: string, clipId: string, origin: HTMLButtonElement) => Promise<void>;
  playerId: string;
  hintId: (word: string) => string | undefined;
};

export type DraftAudioLoader = (draftId: string, version: number, clipId: string, signal: AbortSignal) => Promise<Blob>;

const loadOwnerAudio: DraftAudioLoader = (draftId, version, clipId, signal) => {
  const query = new URLSearchParams({ draft_id: draftId, version: String(version), clip: clipId });
  return agentFetch<Blob>("draft-audio?" + query, undefined, "GET", signal, response => {
    if (response.headers.get("Content-Type") !== "audio/mpeg") throw new Error("Le son n’a pas pu être lu. Réessayez plus tard.");
    return response.blob();
  });
};

export function DraftPronunciations({ draftId, version, published, words, clips, lesson, before, onStale, loadAudio = loadOwnerAudio }: {
  draftId: string; version: number; published: boolean; words: string[]; clips: Clip[]; lesson?: LessonDraft; before?: (preview: DraftPronunciationPreview) => ReactNode;
  onStale: () => void; loadAudio?: DraftAudioLoader;
}) {
  const contextId = useId();
  const player = useRef<HTMLAudioElement>(null);
  const playerId = `${contextId}-lecteur`;
  const focusFrom = useRef<HTMLButtonElement | null>(null);
  const request = useRef<AbortController | null>(null);
  const source = useRef<string | null>(null);
  const [word, setWord] = useState("");
  const [message, setMessage] = useState("");
  const [loaded, setLoaded] = useState(false);

  function release(audio = player.current) {
    focusFrom.current = null;
    request.current?.abort();
    request.current = null;
    const previousSource = source.current;
    if (previousSource) {
      source.current = null;
      if (audio) {
        audio.pause();
        audio.removeAttribute("src");
        audio.load();
      }
      URL.revokeObjectURL(previousSource);
    }
  }

  useEffect(() => {
    const element = player.current;
    function close() {
      release();
      setWord("");
      setLoaded(false);
      setMessage("");
    }
    const hide = () => { if (document.hidden) close(); };
    window.addEventListener("pagehide", close);
    document.addEventListener("visibilitychange", hide);
    return () => {
      release(element);
      window.removeEventListener("pagehide", close);
      document.removeEventListener("visibilitychange", hide);
    };
  }, []);

  useLayoutEffect(() => {
    const origin = focusFrom.current;
    if (!origin || !loaded) return;
    focusFrom.current = null;
    if (document.activeElement === origin) player.current?.focus();
  }, [loaded, message]);

  function showPlaybackError(error?: unknown) {
    release();
    setLoaded(false);
    setMessage(error instanceof AgentHttpError ? error.message : "Lecture impossible. Vous pouvez réessayer.");
  }

  async function listen(selected: string, clipId: string, origin: HTMLButtonElement) {
    release();
    const controller = new AbortController();
    request.current = controller;
    setWord(selected);
    setLoaded(false);
    setMessage("Chargement du son…");
    try {
      const blob = await loadAudio(draftId, version, clipId, controller.signal);
      if (controller.signal.aborted || !player.current) return;
      const audio = player.current;
      source.current = URL.createObjectURL(blob);
      audio.src = source.current;
      setLoaded(true);
      setMessage("");
      try {
        await audio.play();
      } catch (error) {
        if (controller.signal.aborted) return;
        if (error instanceof DOMException && error.name === "NotAllowedError") {
          focusFrom.current = origin;
          setMessage("Appuyez sur Lecture dans le lecteur.");
          return;
        }
        throw error;
      }
    } catch (error) {
      if (controller.signal.aborted) return;
      showPlaybackError(error);
      if (error instanceof AgentHttpError && (error.status === 404 || error.status === 409)) onStale();
    }
  }

  const clipFor = (value: string) => clips.find(clip => clip.word === normalizeEnglishAudioWord(value));
  const ambiguousWords = words.map(normalizeEnglishAudioWord).filter((value): value is string => value !== null && Boolean(englishAudioPreviewHint(value)));
  const contexts = !published && lesson && ambiguousWords.length ? lessonPronunciationContexts(lesson, ambiguousWords) : [];
  const hintId = (value: string) => {
    if (!englishAudioPreviewHint(value) || !clipFor(value)) return;
    const word = normalizeEnglishAudioWord(value);
    const index = words.findIndex(candidate => normalizeEnglishAudioWord(candidate) === word);
    if (index >= 0) return `${contextId}-${index}`;
  };
  return <>
    {before?.({ listen, playerId, hintId })}
    <section className="space-y-2">
      <h3 className="font-display text-xl">Prononciations anglaises</h3>
      <ul className="space-y-2">{words.map(value => {
        const clip = clipFor(value);
        const hint = englishAudioPreviewHint(value);
        const context = contexts.find(item => item.word === normalizeEnglishAudioWord(value));
        const descriptionId = hintId(value);
        return <li key={value}>{clip ?
          <>
            <Button size="sm" variant="secondary" aria-describedby={descriptionId} aria-controls={playerId}
              onClick={event => void listen(value, clip.clipId, event.currentTarget)}>
              Écouter <span lang="en">{value}</span>
            </Button>
            {hint && <div id={descriptionId} className="mt-1 space-y-1 text-sm text-ink-soft">
              <p>{hint}</p>
              {context?.stopovers.map(stop => <div key={stop.number}>
                <p>Escale {stop.number} · {stop.title}</p>
                {lesson && englishPronunciationSentences(lesson.stopovers[stop.number - 1].summary, context.word).map((sentence, index) => (
                  <p key={index} className="whitespace-pre-wrap break-words">{sentence}</p>
                ))}
              </div>)}
              {context?.puzzles.map(puzzle => <p key={puzzle.number}>Mot à reconstruire {puzzle.number} · {puzzle.meaning_fr}</p>)}
            </div>}
          </> :
          <><span lang="en">{value}</span> · {published ? "Son manquant" : "Son à créer"}</>}
        </li>;
      })}</ul>
      <audio id={playerId} ref={player} controls hidden={!loaded} tabIndex={loaded ? 0 : undefined} aria-label={`Prononciation de ${word}`} aria-describedby={hintId(word)} className="max-w-full"
        onError={event => {
          if (source.current && event.currentTarget.error) showPlaybackError();
        }}
      />
      <p role="status" className={message ? "text-sm text-ink-soft" : "sr-only"}>{message}</p>
      {words.some(value => !clipFor(value)) && (published ?
        <div className="space-y-2">
          <CopyValue label="Demande à coller dans Claude pour retrouver les sons"
            value={`Dans Précepteur, restaure les prononciations anglaises manquantes du cours ${draftId}, version ${version}.`} />
          <p className="text-sm">Après la réponse de Claude, actualisez le cours pour réécouter les mots.</p>
        </div> :
        <div className="space-y-2">
          <CopyValue label="Demande à coller dans Claude"
            value={`Dans Précepteur, génère les prononciations anglaises manquantes du brouillon ${draftId}, version ${version}. Si la version a changé, montre-moi les mots de la nouvelle version avant de générer. Donne-moi le lien de relecture.`} />
          <p className="text-sm">Créer un son peut être payant pour la personne qui a installé Précepteur. Après la réponse de Claude, actualisez ce brouillon pour écouter les sons.</p>
        </div>)}
    </section>
  </>;
}
