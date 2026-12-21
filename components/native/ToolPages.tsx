import { uiStringsFor } from "@/lib/ui-strings";
import FfmpegTool, { type FfmpegMode } from "./FfmpegTool";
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

export function VocalRemoverPage(props: NativeRouteProps) {
  const t = uiStringsFor(props.config.language);
  return <ToolPage {...props} tool={<VocalRemoverTool t={t} example={EXAMPLE} />} />;
}

function ffmpegPage(mode: FfmpegMode) {
  return function Page(props: NativeRouteProps) {
    const t = uiStringsFor(props.config.language);
    return <ToolPage {...props} tool={<FfmpegTool t={t} mode={mode} />} />;
  };
}

export const Mp3CutterPage = ffmpegPage("cut");
export const PitchChangerPage = ffmpegPage("pitch");
export const AudioConverterPage = ffmpegPage("convert");
export const ExtractAudioPage = ffmpegPage("extract");
export const AudioJoinerPage = ffmpegPage("join");
export const SpeedChangerPage = ffmpegPage("speed");
export const NoiseRemoverPage = ffmpegPage("noise");

/** Guide page: the existing cutter sits in the "tool" section, not a second tool. */
export function HowToMakeARingtonePage(props: NativeRouteProps) {
  const t = uiStringsFor(props.config.language);
  return <ToolPage {...props} tool={<FfmpegTool t={t} mode="cut" />} />;
}
