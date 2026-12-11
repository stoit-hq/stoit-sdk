// Types for stoit-voice.js (STOIT Voice v1).

declare namespace StoitVoice {
  type PresetId = "hey-twin" | "yo-twin" | "ay-twin" | "hey-stoit";
  type WakeId = PresetId | "custom";

  interface WakeSpec {
    id: string;
    label: string;
    greet: string[];
    names: string[][];
    startOnly?: string[];
  }

  /** What the person picked. Stored per app (per origin) under STORAGE_KEY. */
  interface Choice {
    on: boolean;
    id: WakeId;
    custom: string;
  }

  /** A preset id, a Choice, a custom phrase ("Hey Jar"), or a spec. */
  type Phrase = string | Partial<Choice> | WakeSpec;

  interface WakeHit {
    id: string;
    label: string;
    heard: string;
    /** What they said after the wake word ("Yo twin, what's next?" → "what's next"). */
    rest: string;
  }

  type WakeState = "off" | "starting" | "listening" | "paused" | "blocked" | "unsupported";
  type CallState = "idle" | "speaking" | "listening" | "thinking" | "ended";
  type EndReason = "bye" | "silence" | "hangup" | "blocked" | "unsupported";

  interface HistoryItem {
    role: "user" | "assistant";
    content: string;
  }

  interface CallLine {
    who: "you" | "twin";
    text: string;
  }

  interface Wake {
    /** Turn it on. Call from a tap the first time so the browser can ask for the mic. */
    start(): void;
    stop(): void;
    /** Stop listening while a call (or dictation) uses the mic. */
    pause(): void;
    resume(): void;
    setPhrase(phrase: Phrase): void;
    destroy(): void;
    readonly state: WakeState;
    readonly phrase: string;
  }

  interface Call {
    start(): Promise<void>;
    /** Hang up. */
    end(): void;
    /** Feed text in (typed, or from another recognizer). */
    say(text: string): void;
    readonly state: CallState;
    readonly history: HistoryItem[];
  }

  interface Env {
    SpeechRecognition?: unknown;
    webkitSpeechRecognition?: unknown;
    speechSynthesis?: unknown;
    SpeechSynthesisUtterance?: unknown;
    document?: unknown;
  }
}

declare const StoitVoice: {
  readonly VERSION: number;
  readonly STORAGE_KEY: string;
  readonly WAKE_WORDS: ReadonlyArray<StoitVoice.WakeSpec & { id: StoitVoice.PresetId }>;
  matchWake(transcript: string, phrase?: StoitVoice.Phrase): StoitVoice.WakeHit | null;
  toSpec(phrase?: StoitVoice.Phrase): StoitVoice.WakeSpec;
  labelOf(phrase?: StoitVoice.Phrase): string;
  isEndOfCall(text: string): boolean;
  /** Chat text made to sound right out loud (no emoji; "→" reads as "then"). */
  speakable(text: string): string;
  /** "wake word yo twin" → { on: true, id: "yo-twin" }; "wake word off" → { on: false }; else null. */
  parseWakeCommand(text: string): Partial<StoitVoice.Choice> | null;
  loadChoice(storage: Pick<Storage, "getItem"> | null | undefined, appDefault: StoitVoice.PresetId): StoitVoice.Choice;
  saveChoice(storage: Pick<Storage, "setItem"> | null | undefined, choice: Partial<StoitVoice.Choice>): StoitVoice.Choice;
  supported(env?: StoitVoice.Env): { listen: boolean; speak: boolean };
  createWake(opts: {
    phrase?: StoitVoice.Phrase;
    onWake?: (hit: StoitVoice.WakeHit) => void;
    onState?: (state: StoitVoice.WakeState) => void;
    lang?: string;
    restWaitMs?: number;
    env?: StoitVoice.Env;
  }): StoitVoice.Wake;
  createCall(opts: {
    ask: (text: string, history: StoitVoice.HistoryItem[]) => string | Promise<string>;
    /** Start by answering this (the rest of the wake sentence) instead of greeting. */
    first?: string;
    /** Said when the call opens with nothing to answer. Default "Yeah?". Empty string = silent. */
    greeting?: string;
    /** Said on "bye" or long silence. Default "Later.". */
    farewell?: string;
    onState?: (state: StoitVoice.CallState) => void;
    onLine?: (line: StoitVoice.CallLine) => void;
    onEnd?: (reason: StoitVoice.EndReason, history: StoitVoice.HistoryItem[]) => void;
    lang?: string;
    voice?: string;
    rate?: number;
    /** Quiet listens in a row before the call ends. Default 2. */
    silenceLimit?: number;
    env?: StoitVoice.Env;
  }): StoitVoice.Call;
};

export = StoitVoice;
export as namespace StoitVoice;
