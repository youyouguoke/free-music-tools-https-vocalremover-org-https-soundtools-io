import { uiStringsFor } from "@/lib/ui-strings";
import FfmpegTool, { type FfmpegExample, type FfmpegMode } from "./FfmpegTool";
import VocalRemoverTool from "./VocalRemoverTool";
import ToolPage from "./ToolPage";
import type { NativeRouteProps } from "./registry";

// Example audio: United States Marine Band / Air Force recordings in the
// public domain on Wikimedia Commons, credited in the visible example caption.
const EXAMPLE = {
  original: "/examples/original.wav",
  instrumental: "/examples/instrumental.wav",
  vocals: "/examples/vocals.wav",
  title: "Maple Leaf Rag",
  artist: "United States Air Force Band, Strolling Strings",
  license: "public domain",
  source: "https://commons.wikimedia.org/wiki/File:Maple_Leaf_Rag_-_United_States_Air_Force_Band.ogg",
};

// Joiner demo: the two public-domain stems of the same recording. One click
// loads both into the joiner and runs the join; /examples/joined.wav is the
// lossless end-to-end result shown in the page's example section.
const JOIN_EXAMPLE: FfmpegExample = {
  button: "Load the example and join in one click",
  files: [
    { url: EXAMPLE.instrumental, name: "maple-leaf-rag-instrumental.wav", label: "Track 1 — instrumental" },
    { url: EXAMPLE.vocals, name: "maple-leaf-rag-vocals.wav", label: "Track 2 — vocals" },
  ],
};

export function VocalRemoverPage(props: NativeRouteProps) {
  const t = uiStringsFor(props.config.language);
  return <ToolPage {...props} tool={<VocalRemoverTool t={t} example={EXAMPLE} />} />;
}

function ffmpegPage(mode: FfmpegMode, example?: FfmpegExample) {
  return function Page(props: NativeRouteProps) {
    const t = uiStringsFor(props.config.language);
    return <ToolPage {...props} tool={<FfmpegTool t={t} mode={mode} example={example} />} />;
  };
}

export const Mp3CutterPage = ffmpegPage("cut");
export const PitchChangerPage = ffmpegPage("pitch");
export const AudioConverterPage = ffmpegPage("convert");
export const ExtractAudioPage = ffmpegPage("extract");
export const AudioJoinerPage = ffmpegPage("join", JOIN_EXAMPLE);
export const SpeedChangerPage = ffmpegPage("speed");
export const NoiseRemoverPage = ffmpegPage("noise");

/** Guide page: the existing cutter sits in the "tool" section, not a second tool. */
export function HowToMakeARingtonePage(props: NativeRouteProps) {
  const t = uiStringsFor(props.config.language);
  return <ToolPage {...props} tool={<FfmpegTool t={t} mode="cut" />} />;
}
