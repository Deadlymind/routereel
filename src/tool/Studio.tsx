import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { t } from "@/i18n";
import { useLocale } from "@/use-locale";
import {
  Camera,
  Clapperboard,
  Play,
  Pause,
  Square,
  Download,
} from "lucide-react";
import { clamp, download, message, playbackText, ToolError } from "./media";

export type Ctx = CanvasRenderingContext2D;
export type Draw = (
  c: Ctx,
  w: number,
  h: number,
  time: number,
  running: boolean,
) => void;
export type Format = "16:9" | "1:1" | "9:16" | "4:5";
export function Formats({
  value,
  set,
}: {
  value: Format;
  set: (v: Format) => void;
}) {
  return (
    <div className="cut-options">
      {(["16:9", "1:1", "9:16", "4:5"] as const).map((f) => (
        <button
          type="button"
          key={f}
          aria-pressed={value === f}
          onClick={() => set(f)}
        >
          {f}
        </button>
      ))}
    </div>
  );
}
export function Slider({
  label,
  value,
  min = 0,
  max = 100,
  step = 1,
  display,
  onChange,
}: {
  label: string;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  display: string;
  onChange: (value: number) => void;
}) {
  return (
    <label className="cut-slider">
      <span>
        {label}{" "}
        <output translate="no">{display}</output>
      </span>
      <input
        type="range"
        translate="no"
        aria-label={t(label)}
        aria-valuetext={display}
        value={value}
        min={min}
        max={max}
        step={step}
        onChange={(e) => onChange(+e.target.value)}
      />
    </label>
  );
}

type Props = {
  slug: string;
  title: ReactNode;
  subtitle: string;
  name: string;
  actions: ReactNode;
  controls: ReactNode;
  timeline?: ReactNode;
  badge: string;
  draw: Draw;
  duration: number;
  format: Format;
  audio?: AudioBuffer | null;
  audioStart?: number;
  audioLoop?: boolean;
  error?: string;
  dismissError: () => void;
  onFile: (file: File) => void;
  seek?: { time: number };
  waiting?: boolean;
  beforePreview?: ReactNode;
  overlay?: ReactNode;
  drag?: (x: number, y: number, dx: number, dy: number) => void;
};

function recordingFormat(hasSound: boolean) {
  const choices = hasSound
    ? [
        "video/webm;codecs=vp9,opus",
        "video/webm;codecs=vp8,opus",
        "video/webm",
        "video/mp4",
      ]
    : [
        "video/webm;codecs=vp9",
        "video/webm;codecs=vp8",
        "video/webm",
        "video/mp4",
      ];
  return typeof MediaRecorder === "undefined" || typeof MediaRecorder.isTypeSupported !== "function"
    ? ""
    : choices.find((v) => MediaRecorder.isTypeSupported(v));
}

export function Studio({
  slug,
  title,
  subtitle,
  name,
  actions,
  controls,
  timeline,
  badge,
  draw,
  duration,
  format,
  audio,
  audioStart = 0,
  audioLoop = false,
  error,
  dismissError,
  onFile,
  seek,
  waiting,
  beforePreview,
  overlay,
  drag,
}: Props) {
  const lang = useLocale();
  const { timecode, percent } = useMemo(() => playbackText(lang), [lang]);
  const ref = useRef<HTMLCanvasElement>(null);
  const recordingDraw = useRef<Draw | null>(null);
  const stop = useRef<((abort?: boolean) => void) | null>(null);
  const [mode, setMode] = useState<"ready" | "playing" | "exporting">("ready");
  const [time, setTime] = useState(0);
  const [fault, setFault] = useState("");
  const [dropping, setDropping] = useState(false);
  const [size, setSize] = useState(720);
  const exporting = mode === "exporting";
  const [x, y] = format.split(":").map(Number);
  const w = x > y ? (size * 16) / 9 : size;
  const h = x > y ? size : Math.round((size * y) / x / 2) * 2;
  const displayTime = clamp(time, 0, duration);
  const playAction = exporting
    ? t("Cancel export")
    : mode === "ready"
      ? t("Play")
      : t("Pause");

  useEffect(() => {
    const c = ref.current!.getContext("2d")!;
    const paint = () => {
      c.save();
      try {
        const frame = recordingDraw.current ?? draw;
        frame(c, w, h, displayTime, mode !== "ready");
      } finally {
        c.restore();
      }
    };
    paint();
    // A cold language load can finish after the first canvas paint.
    if (mode === "ready" && document.fonts.status === "loading") {
      let active = true;
      void document.fonts.ready.then(() => {
        if (active && !stop.current) paint();
      });
      return () => {
        active = false;
      };
    }
  }, [draw, w, h, displayTime, mode, lang]);
  useEffect(() => {
    const cancel = () => {
      if (document.hidden && stop.current) {
        stop.current(true);
        setFault("Playback stopped. Keep this tab visible while recording.");
      }
    };
    document.addEventListener("visibilitychange", cancel);
    return () => {
      document.removeEventListener("visibilitychange", cancel);
      stop.current?.(true);
    };
  }, [duration, seek, audio, audioStart, format]);
  useEffect(() => {
    if (!seek) return;
    const frame = requestAnimationFrame(() => setTime(seek.time));
    return () => cancelAnimationFrame(frame);
  }, [seek]);

  async function run(record: boolean) {
    if (stop.current) {
      stop.current(true);
      return;
    }
    setFault("");
    let stream: MediaStream | undefined, rec: MediaRecorder | undefined;
    let ctx: AudioContext | undefined;
    let frame = 0,
      finishTimer = 0,
      ended = false,
      discard = false;
    const chunks: Blob[] = [];
    const startAt = record || displayTime >= duration - 0.005 ? 0 : displayTime;
    function cleanup() {
      stream?.getTracks().forEach((t) => t.stop());
      if (ctx && ctx.state !== "closed") void ctx.close();
    }
    function done(abort = false) {
      if (ended) return;
      discard = abort;
      ended = true;
      stop.current = null;
      recordingDraw.current = null;
      cancelAnimationFrame(frame);
      window.clearTimeout(finishTimer);
      if (rec && rec.state !== "inactive") rec.stop();
      else cleanup();
      setMode("ready");
    }
    stop.current = done;
    try {
      const canvas = ref.current!;
      if (record) recordingDraw.current = draw;
      setMode(record ? "exporting" : "playing");
      setTime(startAt);
      if (record) {
        const mime = recordingFormat(Boolean(audio));
        if (!mime || !canvas.captureStream)
          throw new ToolError(
            "To export video, your browser must support canvas recording. Try a recent version of Chrome, Edge, Firefox or Safari.",
          );
        if (document.fonts.status === "loading") {
          await document.fonts.ready;
          if (ended) return;
        }
        stream = canvas.captureStream(30);
      }
      let src: AudioBufferSourceNode | undefined;
      if (audio) {
        ctx = new AudioContext();
        await ctx.resume();
        if (ended) return;
        src = ctx.createBufferSource();
        src.buffer = audio;
        src.loop = audioLoop;
        if (stream) {
          const destination = ctx.createMediaStreamDestination();
          src.connect(destination);
          destination.stream
            .getAudioTracks()
            .forEach((track) => stream!.addTrack(track));
        } else {
          src.connect(ctx.destination);
        }
      }
      if (stream) {
        rec = new MediaRecorder(stream, {
          mimeType: recordingFormat(Boolean(audio)),
          videoBitsPerSecond: size === 720 ? 6000000 : 11000000,
        });
        rec.ondataavailable = (e) => {
          if (e.data.size) chunks.push(e.data);
        };
        rec.onerror = () => {
          discard = true;
          done(true);
          setFault("Recording failed. Try 720p or another browser.");
        };
        rec.onstop = () => {
          cleanup();
          if (discard) return;
          try {
            const mime = rec!.mimeType || chunks[0]?.type || "video/webm";
            download(
              new Blob(chunks, { type: mime }),
              name + (mime.includes("mp4") ? ".mp4" : ".webm"),
            );
          } catch (e) {
            setFault(message(e, "Could not save the video. Try again."));
          }
        };
        rec.start();
      }
      const c = canvas.getContext("2d")!;
      function paint(at: number) {
        c.save();
        try {
          draw(c, w, h, at, true);
        } finally {
          c.restore();
        }
      }
      paint(startAt);
      src?.start(0, audioStart + startAt);
      const began = performance.now();
      function tick(now: number) {
        if (ended) return;
        const t = startAt + Math.max(0, (now - began) / 1000);
        setTime(Math.min(duration, t));
        if (t >= duration) {
          if (stream) {
            // React's draw effect may run after recorder.stop(). Commit the
            // exact final frame now and allow capture at 30 fps to see it.
            try {
              paint(duration);
              const track = stream.getVideoTracks()[0] as CanvasCaptureMediaStreamTrack;
              track?.requestFrame?.();
              finishTimer = window.setTimeout(() => done(), 75);
            } catch (e) {
              done(true);
              setFault(message(e, "Recording failed. Try 720p or another browser."));
            }
          } else done();
          return;
        }
        frame = requestAnimationFrame(tick);
      }
      frame = requestAnimationFrame(tick);
    } catch (e) {
      done(true);
      setFault(
        message(
          e,
          record
            ? "Recording failed. Try 720p or another browser."
            : "Could not play the preview. Try another browser.",
        ),
      );
    }
  }

  async function image() {
    setFault("");
    try {
      let canvas = ref.current;
      if (!canvas) return;
      if (document.fonts.status === "loading") {
        // Keep the selected language and playhead even if the user keeps editing.
        await document.fonts.ready;
        if (!ref.current) return;
        canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const c = canvas.getContext("2d");
        if (!c) throw new ToolError("Could not capture the image.");
        draw(c, w, h, displayTime, false);
      }
      canvas.toBlob((blob) => {
        try {
          if (!blob) throw new ToolError("Could not capture the image.");
          download(blob, name + ".png");
        } catch (e) {
          setFault(message(e, "Could not capture the image."));
        }
      }, "image/png");
    } catch (e) {
      setFault(message(e, "Could not capture the image."));
    }
  }

  return (
    <div
      className={slug + " cut-studio"}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = exporting || waiting ? "none" : "copy";
        setDropping(!exporting && !waiting);
      }}
      onDragLeave={(e) => {
        if (!(e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget)))
          setDropping(false);
      }}
      onDrop={(e) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        setDropping(false);
        if (exporting || waiting) return;
        const files = e.dataTransfer.files;
        if (files.length !== 1) {
          setFault("Drop one route file at a time.");
          return;
        }
        setFault("");
        onFile(files[0]);
      }}
      onChangeCapture={(e) => {
        if (e.target instanceof HTMLInputElement && e.target.type === "file")
          setFault("");
      }}
    >
      <div className="cut-head">
        <div>
          <h1>{title}</h1>
          <p>{subtitle}</p>
        </div>
        <fieldset disabled={exporting || waiting} className="cut-row">
          {actions}
        </fieldset>
      </div>
      {(fault || error) && (
        <div className="cut-error" role="alert">
          <span translate="no">{t(fault || error || "")}</span>
          <button type="button" onClick={() => {
            setFault("");
            dismissError();
          }}>
            Dismiss
          </button>
        </div>
      )}
      <div className="cut-grid">
        <section className="cut-main">
          <div className="cut-player" data-mode={mode} data-dropping={dropping}>
            <div className="cut-bar">
              <span translate="no" className="cut-badge">
                <i />
                {exporting ? t("Recording") : t(badge)}
              </span>
              <div className="cut-row">
                <span className="cut-dims">
                  {w} × {h}
                </span>
                <select
                  className="cut-resolution"
                  aria-label="Export resolution"
                  disabled={mode !== "ready"}
                  value={size}
                  onChange={(e) => setSize(+e.target.value)}
                >
                  <option value={720}>720p</option>
                  <option value={1080}>1080p</option>
                </select>
                <button
                  type="button"
                  className="cut-icon"
                  aria-label="Save current frame as PNG"
                  title="Save frame as PNG"
                  disabled={exporting || waiting}
                  onClick={() => void image()}
                >
                  <Camera size={16} />
                </button>
              </div>
            </div>
            {beforePreview}
            <div className="cut-shell">
              <div
                className="cut-screen"
                style={{ width: "min(100%, " + (w / h) * 59 + "vh)" }}
              >
                <canvas
                  ref={ref}
                  width={w}
                  height={h}
                  translate="no"
                  aria-label={t("RouteReel video preview")}
                  style={{
                    touchAction: drag ? "none" : "auto",
                    cursor: drag ? "move" : "default",
                  }}
                  onPointerDown={(e) => {
                    if (drag && !exporting)
                      e.currentTarget.setPointerCapture(e.pointerId);
                  }}
                  onPointerMove={(e) => {
                    if (
                      !drag ||
                      exporting ||
                      !e.currentTarget.hasPointerCapture(e.pointerId)
                    )
                      return;
                    const r = e.currentTarget.getBoundingClientRect();
                    drag(
                      (e.clientX - r.left) / r.width,
                      (e.clientY - r.top) / r.height,
                      e.movementX / r.width,
                      e.movementY / r.height,
                    );
                  }}
                />
                {overlay}
              </div>
            </div>
            <div className="cut-transport">
              <button
                type="button"
                className="cut-icon cut-play"
                disabled={waiting}
                translate="no"
                title={playAction}
                aria-label={playAction}
                onClick={() => void run(false)}
              >
                {exporting ? (
                  <Square size={16} />
                ) : mode === "ready" ? (
                  <Play size={16} fill="currentColor" />
                ) : (
                  <Pause size={16} fill="currentColor" />
                )}
              </button>
              <span>{timecode(displayTime)}</span>
              <input
                type="range"
                aria-label="Seek preview"
                aria-valuetext={timecode(displayTime)}
                min={0}
                max={duration}
                step={0.01}
                value={displayTime}
                disabled={exporting}
                onChange={(e) => {
                  stop.current?.(true);
                  setTime(+e.target.value);
                }}
              />
              <span>{timecode(duration)}</span>
              <button
                type="button"
                className="cut-action cut-save"
                disabled={waiting || mode === "playing"}
                onClick={() => void run(true)}
              >
                {exporting ? (
                  <>
                    <Square size={15} />
                    <span translate="no">
                      {t("Cancel {percent}", {
                        percent: percent(Math.floor((100 * displayTime) / duration) / 100),
                      })}
                    </span>
                  </>
                ) : (
                  <>
                    <Download size={16} />
                    Export video
                  </>
                )}
              </button>
            </div>
          </div>
          <p className="cut-hint" role="status" translate="no">
            <Clapperboard size={14} />{" "}
            {dropping
              ? t("Drop a GPX, KML or GeoJSON file here.")
              : waiting
                ? t("Reading your file…")
                : exporting
                  ? t("Keep this tab visible until your video downloads.")
                  : t("Your browser records video in real time as WebM or MP4. The camera button saves the current frame as a PNG.")}
          </p>
          {timeline && (
            <fieldset className="cut-timeline" disabled={exporting || waiting}>
              {timeline}
            </fieldset>
          )}
        </section>
        <fieldset className="cut-controls" disabled={exporting || waiting}>
          {controls}
        </fieldset>
      </div>
    </div>
  );
}
