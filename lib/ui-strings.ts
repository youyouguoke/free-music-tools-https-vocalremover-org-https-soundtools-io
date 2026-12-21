// The words the site's own code writes, in every language the site serves.
//
// Page copy lives in content/*.json. Everything else a visitor reads comes
// from here: a tool's labels, buttons, placeholders, progress and result
// states, error messages and their fixes, aria-labels, the header's and the
// footer's own words. A component never writes a sentence inline.
//
// How a page uses it: the page (a server component) knows its language
// (the resolved locale's code, or siteConfig.language) and passes
// `uiStringsFor(language)` to its "use client" tool as a prop; the tool
// renders `t.someKey`. This module imports nothing, so a client component
// that does import it ships only these strings, never lib/site-config.json.

/** Every string the site's code uses, in the primary language. */
const primary = {
  // Vocal Remover tool
  openAudioFile: "Open audio file",
  dropHint: "Drop an MP3, WAV, FLAC or M4A here, or pick one — the file never leaves your device.",
  changeFile: "Choose a different file",
  removeFile: "Remove file",
  separate: "Separate vocals",
  separateNotReady: "Open a song first",
  separateWorking: "Separating…",
  stageReading: "Reading the file…",
  stageCancelling: "Cancelling the centre channel…",
  stageWriting: "Writing WAV files…",
  stageDone: "Done",
  secondsLeft: "{seconds}s left",
  errorDecode: "This browser could not read that file. Try a WAV or MP3 export of the song.",
  errorTooLarge: "That file is over {limit}. Trim it or export a smaller version first.",
  monoWarning: "This mix is mono — centre cancellation works best on stereo.",
  instrumental: "Instrumental",
  vocals: "Vocals",
  original: "Original",
  play: "Play",
  pause: "Pause",
  playInstrumental: "Play instrumental",
  pauseInstrumental: "Pause instrumental",
  playVocals: "Play vocals",
  pauseVocals: "Pause vocals",
  volume: "Volume",
  volumeInstrumental: "Instrumental volume",
  volumeVocals: "Vocals volume",
  download: "Download",
  downloadInstrumental: "Download instrumental (WAV)",
  downloadVocals: "Download vocals (WAV)",
  startOver: "Separate another song",
  vocalRemover: "Vocal remover",
  // Tool example (licensed sample pair shown beside the tool)
  exampleHeading: "Hear a finished separation",
  exampleBody: "A finished job from a freely licensed track, separated by this page's own tool.",
  exampleSource: "Sample: “{title}” by {artist} ({license}).",
  exampleSourceLink: "Source recording on Wikimedia Commons",
  playOriginal: "Play original",
  pauseOriginal: "Pause original",
  playExampleInstrumental: "Play example instrumental",
  pauseExampleInstrumental: "Pause example instrumental",
  playExampleVocals: "Play example vocals",
  pauseExampleVocals: "Pause example vocals",
  downloadExample: "Download this example (WAV)",
  tryExample: "Use this example in the tool",
  exampleLoadFailed: "Could not load the example file.",
  downloadExampleInstrumental: "Download example instrumental (WAV)",
  downloadExampleVocals: "Download example vocals (WAV)",
  payPending: "Checkout coming soon",
  // Chrome
  menu: "Menu",
  backToTop: "Back to the vocal remover",
  // Contact form
  yourName: "Your name",
  yourEmail: "Your email",
  yourMessage: "Your message",
  send: "Send message",
  sending: "Sending…",
  enterValidEmail: "Enter a valid email address",
  fillEverything: "Fill in your name, email and message first.",
  contactSent: "Thanks — your message is in. We reply by email.",
  contactFailed: "That did not go through. Try again in a moment, or write to the address on this page.",
  // Pricing
  monthly: "Monthly",
  yearly: "Yearly",
  perMonth: "/month",
  perYear: "/year",
  billedYearly: "billed yearly",
  choosePro: "Get Pro — $7.50 first month",
  chooseStudio: "Get Studio — $15 first month",
  choose: "Choose",
  currentPlan: "Current plan",
  free: "Free",
  // Ffmpeg tool (cutter, pitch, converter, extractor, joiner, speed, noise)
  addFiles: "Add files",
  chooseFile: "Choose a file",
  chooseSecond: "Choose a second file",
  sameAsSource: "Same as source",
  addAnother: "Add another file",
  removeItem: "Remove",
  startCut: "Start",
  endCut: "End",
  fadeIn: "Fade in",
  fadeOut: "Fade out",
  ringtoneNote: "iPhone ringtones (.m4r) play at most 40 seconds.",
  semitones: "Semitones",
  tempo: "Speed",
  outputFormat: "Output format",
  mp3Quality: "MP3 quality",
  strength: "Reduction strength",
  strengthLight: "Light",
  strengthMedium: "Medium",
  strengthStrong: "Strong",
  modeLabel: "Mode",
  modePitch: "Pitch",
  modeSpeed: "Speed",
  actionCut: "Cut the audio",
  actionCutNotReady: "Choose a file first",
  actionPitch: "Change the pitch",
  actionPitchNotReady: "Choose a song first",
  actionConvert: "Convert now",
  actionConvertNotReady: "Choose a file first",
  actionExtract: "Extract the audio",
  actionExtractNotReady: "Choose a video first",
  actionJoin: "Merge the files",
  actionJoinNotReady: "Add at least two files",
  actionSpeed: "Change the speed",
  actionSpeedNotReady: "Choose a song first",
  actionNoise: "Remove the noise",
  actionNoiseNotReady: "Choose a file first",
  stageLoading: "Loading the audio engine…",
  stageProcessing: "Processing your audio…",
  fgStageWriting: "Writing the result…",
  workingNote: "Everything runs on your device. Large files take a little while.",
  resultReady: "Your result is ready",
  fgDownload: "Download",
  fgStartOver: "Start over",
  errorTitle: "Something went wrong with that file.",
  retry: "Try again",
  unsupportedFile: "That file type is not supported here.",
} satisfies Record<string, string>;

export type UiStringKey = keyof typeof primary;
export type UiStrings = Record<UiStringKey, string>;

/** Each secondary language, keyed by its locale code. */
const translations: Record<string, Partial<UiStrings>> = {
};

/** The strings of one language, the primary text filling any key it lacks. */
export function uiStringsFor(language: string): UiStrings {
  const code = (language || "").trim().toLowerCase();
  const own = translations[code] ?? translations[code.split("-")[0]] ?? {};
  return { ...primary, ...own } as UiStrings;
}

/** Fill "{name}" slots. */
export function formatMessage(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (slot, name: string) => (name in values ? String(values[name]) : slot));
}

/** A number as this language writes it. */
export function formatNumber(value: number, language: string, options?: Intl.NumberFormatOptions): string {
  return new Intl.NumberFormat(language || "en", options).format(value);
}
