export const guide = {
  kind: "Route animation",
  input: "GPX, KML, GeoJSON",
  output: "WebM / MP4, PNG",
  steps: [
    "Open a GPS track and check the route and distance.",
    "Pick a visual style, direction and playback duration.",
    "Preview the animation. Record a video or save a still frame.",
  ],
  question: "Can I use a track without altitude data?",
  answer:
    "Yes. The route follows your GPS coordinates. The elevation profile appears only if every point has elevation data.",
} as const;
