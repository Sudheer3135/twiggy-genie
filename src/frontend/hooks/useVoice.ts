"use client";
import { useEffect, useRef, useState } from "react";

// The browser's own speech tools. TypeScript does not know this one, because not every browser has it.
type Recognition = {
  lang: string; interimResults: boolean; start: () => void; abort: () => void;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
};
type Maker = new () => Recognition;
const maker = (): Maker | undefined => {
  const page = window as unknown as { SpeechRecognition?: Maker; webkitSpeechRecognition?: Maker };
  return page.SpeechRecognition ?? page.webkitSpeechRecognition;
};
const PROBLEMS: Record<string, string> = {
  "not-allowed": "The microphone is blocked. Allow it in your browser, or type instead.",
  "no-speech": "I did not hear anything. Try again, or type instead.",
};

// Speech only fills the text box. The person reads it and presses Send, so a misheard "yes" can never place an order.
export function useVoice(onHeard: (text: string) => void) {
  const [canListen, setCanListen] = useState(false);
  const [listening, setListening] = useState(false);
  const [problem, setProblem] = useState("");
  const current = useRef<Recognition | null>(null);
  useEffect(() => {
    setCanListen(maker() !== undefined);
    return () => { current.current?.abort(); window.speechSynthesis?.cancel(); };
  }, []);

  function toggle() {
    if (current.current) return current.current.abort();
    const Speech = maker();
    if (!Speech) return;
    window.speechSynthesis?.cancel(); // do not listen to our own voice
    const speech = new Speech();
    speech.lang = "en-IN"; // also writes Hinglish in Latin letters
    speech.interimResults = false;
    speech.onresult = ({ results }) => onHeard(results[0]?.[0]?.transcript ?? "");
    speech.onerror = ({ error }) => { if (error !== "aborted") setProblem(PROBLEMS[error] ?? "Voice typing did not work. Please type instead."); };
    speech.onend = () => { current.current = null; setListening(false); };
    current.current = speech;
    setProblem("");
    setListening(true);
    speech.start(); // the browser asks for permission here
  }
  return { canListen, listening, problem, toggle };
}

// Reads a finished reply aloud, only while the person has switched this on.
export function useReadAloud(reply: { id: number; text: string } | undefined) {
  const [on, setOn] = useState(false);
  const spoken = useRef<number | undefined>(undefined);
  const id = reply?.id;
  const text = reply?.text;
  useEffect(() => {
    if (!on || !text || spoken.current === id) return;
    spoken.current = id;
    const speech = new SpeechSynthesisUtterance(text.replaceAll("₹", "rupees "));
    speech.lang = "en-IN";
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(speech);
  }, [on, id, text]);
  const toggle = () => {
    if (on) window.speechSynthesis.cancel();
    else spoken.current = id; // start with the next reply, not an old one
    setOn(!on);
  };
  return { on, toggle };
}
