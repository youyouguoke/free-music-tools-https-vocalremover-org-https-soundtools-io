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
  faqTitle: "Frequently asked questions",
  startTitle: "Ready when your file is",
  startBody:
    "Everything runs in your browser — the file never leaves your device. Pick a song above and the result is yours in seconds.",
  endAction: "Split a song now",
  endActionJoiner: "Merge the files now",
  openTool: "Open the {tool}",
  keyHint: "Next-door keys on the Camelot wheel — and the same number across letters — usually sit well together.",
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
  // Karaoke maker (shares the splitter engine with the vocal remover)
  karaokeTool: "Karaoke maker",
  actionKaraoke: "Make the karaoke track",
  actionKaraokeNotReady: "Open a song first",
  karaokeWorking: "Pulling the lead vocal out…",
  karaokeTrack: "Karaoke",
  playKaraoke: "Play karaoke",
  pauseKaraoke: "Pause karaoke",
  volumeKaraoke: "Karaoke volume",
  exportKaraokeWav: "Download karaoke WAV",
  startOverKaraoke: "Make another karaoke track",
  karaokeHint: "The lead vocal steps back, the band stays — press play and sing along.",
  // Splitter exports (the download labels the tools show)
  exportInstrumentalWav: "Download instrumental WAV",
  exportVocalsWav: "Download vocals WAV",
  // Single-track result (pitch and speed tools)
  resultTrack: "Result",
  playResult: "Play result",
  pauseResult: "Pause result",
  volumeResult: "Result volume",
  exportWav: "Download WAV",
  downloadMerged: "Download merged.mp3",
  exportTrackMp3: "Download MP3",
  mp3Preparing: "Preparing MP3…",
  errorMp3: "Could not make the MP3 in this browser — the WAV download still works.",
  // Pitch changer
  pitchTool: "Pitch changer",
  stageShifting: "Shifting the pitch…",
  pitchReadout: "{signed} semitones",
  pitchDone: "Tempo untouched — only the key moved.",
  startOverPitch: "Shift another song",
  // Audio speed changer
  speedTool: "Audio speed changer",
  stageStretching: "Time-stretching…",
  speedReadout: "{tempo}%",
  speedDone: "Pitch untouched — only the tempo moved.",
  startOverSpeed: "Change another song's speed",
  // BPM finder
  bpmTool: "BPM finder",
  actionDetectBpm: "Count the BPM",
  actionDetectBpmNotReady: "Open a song first",
  stageListening: "Listening for the beat…",
  bpmReadout: "{bpm} BPM",
  bpmConfidence: "Beat confidence",
  bpmGrid: "Beat grid",
  bpmGridCaption: "One bar drawn from the track's own beat grid, laid over its opening bars.",
  startOverBpm: "Count another song",
  // Song key finder
  keyTool: "Song key finder",
  actionDetectKey: "Find the key",
  actionDetectKeyNotReady: "Open a song first",
  stageReadingKey: "Reading the harmony…",
  keyReadout: "{key} · {camelot}",
  keyConfidence: "Key confidence",
  keyChroma: "Note balance",
  keyChromaCaption: "How much of the song's energy each of the twelve notes carries.",
  keyMixTip: "To mix in: {soft} and {energy} sit closest, {mood} is the same energy in the other mode.",
  startOverKey: "Read another song",
  // Shared result bits
  errorAnalyse: "Could not analyse that file. Try a WAV or MP3 export of the song.",
  durationLabel: "Length",
  sampleRateLabel: "Sample rate",
  // Audio invert (phase inversion)
  invertTool: "Audio invert",
  actionInvert: "Invert the audio",
  actionInvertNotReady: "Open a song first",
  stageInverting: "Inverting the phase…",
  invertedTrack: "Inverted",
  playInverted: "Play inverted",
  pauseInverted: "Pause inverted",
  volumeInverted: "Inverted volume",
  exportInvertedWav: "Export inverted WAV",
  startOverInvert: "Invert another song",
  invertDone: "Every sample is flipped — play the original and the inverted take to hear the polarity change.",
  exampleHeadingInvert: "Hear an inverted track",
  exampleBodyInvert: "The same freely licensed recording, flipped in phase by this page's own tool.",
  exampleUseInvert: "Invert this example yourself",
  errorExampleLoad: "The example could not be loaded — check your connection and try again.",
  // Audio joiner
  joinerTitle: "Audio joiner",
  joinerCount: "{n} files · {total}",
  fileTooBig: "{name} is over 160 MB and was skipped.",
  joinerDropEmpty: "No files yet — drop audio here or pick files to build the merged track.",
  joinerOrderLabel: "Files in merged order",
  moveUp: "Move {name} up in the order",
  moveDown: "Move {name} down in the order",
  removeClip: "Remove {name} from the list",
  joinerRun: "Merge the files",
  joinerNotReady: "Add at least two files",
  joinerDecoding: "Decoding {name}…",
  joinerStitching: "Joining the tracks in order…",
  joinerEncoding: "Writing the merged file…",
  engineUnavailable: "The audio engine could not load — check your connection and try again.",
  decodeFailed: "This browser could not read {name}. Try a WAV or MP3 export of it.",
  pcmFallback: "Engine skipped — finishing on this device instead",
  working: "Working…",
  joinerResultLabel: "Merged track",
  engineLoading: "Loading the audio engine…",
  exportAs: "Download {fmt}",
  // Audio cutter
  cutterTitle: "Audio cutter",
  cutterDecoding: "Reading the file…",
  cutterCutting: "Cutting the clip…",
  cutterStart: "Start (seconds)",
  cutterEnd: "End (seconds)",
  cutterFadeIn: "Fade in (s)",
  cutterFadeOut: "Fade out (s)",
  cutterFormat: "Export format",
  cutterSourceFmt: "Same as source",
  cutterRun: "Cut the clip",
  cutterWave: "Drag across the waveform to choose the range",
  cutterNotReadyFile: "Open a song first",
  cutterNotReadyRange: "Set an end time after the start",
  cutterResultLabel: "Cut clip",
  // MP3 converter
  converterTitle: "Audio converter",
  converterDecoding: "Reading the file…",
  converterConverting: "Converting…",
  converterFormat: "Convert to",
  converterBitrate: "Bitrate",
  converterSampleRate: "Sample rate",
  converterRun: "Convert the file",
  converterNotReadyFile: "Open an audio file first",
  converterResultLabel: "Converted file",
  // Noise reducer
  noiseTitle: "Noise reducer",
  noiseStrength: "Noise reduction strength",
  noiseRun: "Remove the noise",
  noiseNotReadyFile: "Open a recording first",
  noiseDecoding: "Reading the recording…",
  noiseCleaning: "Cleaning up the noise…",
  noiseResultLabel: "Cleaned recording",
  // Pitch & speed changer (home)
  pitchSpeedTitle: "Pitch & speed changer",
  pitchSpeedHint: "Shift the key in semitones, or change the tempo without touching the pitch.",
  pitchSpeedSemitones: "Semitones",
  pitchSpeedFactor: "Speed factor",
  pitchSpeedRun: "Change pitch & speed",
  pitchSpeedNotReady: "Open a track first",
  pitchSpeedReadout: "{signed} semitones · {tempo}% tempo · {duration}",
  pitchSpeedRangeError: "Speed factor must be between 0.25 and 4.",
  pitchSpeedDone: "Done — play it back or download the WAV.",
  // Shared sample loader
  moreOptions: "More options",
  // Guide pages hand the reader to the tool's own page instead of embedding it
  guideCtaBody:
    "The joiner itself lives on the audio joiner page: drop two or more files there, put them in order and merge them right in your browser — nothing is uploaded.",
  guideCtaAction: "Merge the files on the audio joiner page",
  exampleLoad: "Try a sample clip",
  exampleCredit: "Sample: \"Demo tone\", generated on your device by Music Tools — the site's own material, CC0 1.0 public domain. Free for any use, including commercial and adapted use; no attribution required. Nothing is downloaded.",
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
