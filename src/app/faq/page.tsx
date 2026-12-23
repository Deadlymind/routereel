import { pageMetadata, product } from "../product";
import "../pages.css";

export const metadata = pageMetadata("/faq/", "FAQ", "Which files RouteReel opens, how safe the hidden start is, why the land is a guess, and which browsers can save a video.");

type Question = { readonly ask: string; readonly answer: readonly string[]; readonly link?: { readonly href: string; readonly text: string } };
const groups: readonly { readonly title: string; readonly questions: readonly Question[] }[] = [
  {
    title: "Your file",
    questions: [
      {
        ask: "Where are my files processed?",
        answer: ["In this tab, on your device. RouteReel has no server that could receive them."],
        link: { href: "/privacy/", text: "What stays in this browser" },
      },
      {
        ask: "Which files can I open?",
        answer: ["GPX, TCX, FIT, KML, KMZ and GeoJSON, also inside a ZIP, up to 25 MB and 250,000 points for one track. If a file holds several tracks, you can switch between them under “Route details”."],
        link: { href: "/guide/#files", text: "How to get the file out of your app" },
      },
      {
        ask: "Can I use a track without altitude data?",
        answer: ["Yes. The route then lies on plain paper, and the elevation profile is left out. If only a few heights are missing, they are filled in from the points next to them."],
      },
      {
        ask: "My watch shows other numbers. Who is right?",
        answer: ["Usually both. RouteReel measures from point to point, leaves out the hidden start and finish, and ignores ups and downs of less than three metres, because satellites are bad at heights. Watches also count steps, wheel turns and air pressure.", "A rest counts as time, because the recording runs on. Where the recording itself has a break, neither the time nor the way across it counts."],
      },
    ],
  },
  {
    title: "Privacy on the map",
    questions: [
      {
        ask: "How safe is the hidden start?",
        answer: [
          "The hidden part is not in the video, the poster or the saved route at all: not the line, not its heights, not its time. The distance begins to count where the visible part begins, and the circles sit off centre, so their middle does not point to your door.",
          "Two things are up to you: what you write into the title, and what can be seen in your photos.",
        ],
      },
      {
        ask: "Why does the land not look like the real one?",
        answer: ["Because RouteReel has never seen it. It knows the heights in your file and makes up the rest. A real map would have to come from a server, and that server would learn where you were."],
      },
      {
        ask: "How do my photos find their place?",
        answer: ["The camera writes place and time into the file, and RouteReel reads them. Without either of them, the photo lands where the marker stands, and you drag it along the profile. Many messengers remove both, so take the original photo."],
      },
    ],
  },
  {
    title: "Saving",
    questions: [
      {
        ask: "Which browsers can save a video?",
        answer: ["Those with a built-in video encoder. Current versions of Chrome, Edge and Safari have one on computers and phones, Firefox has one on computers. Anywhere else, RouteReel plays the film once and records it, which takes as long as the film."],
      },
      {
        ask: "MP4 or WebM?",
        answer: ["MP4, unless you know better: it plays nearly everywhere. If your browser cannot write one of the two in the size you chose, only the other one can be selected."],
      },
      {
        ask: "Is there sound in the video?",
        answer: ["No. Add music in the app where you post it. That app also knows which songs you may use there."],
      },
      {
        ask: "How do I keep my work?",
        answer: ["The editor keeps the last route with its photos and settings in this browser, and opens with it next time. That is one piece of work, not a library. Save the video, the poster or the route as a file if you want to be sure."],
      },
      {
        ask: "Does it work without a connection?",
        answer: ["Yes, after the first visit. Many browsers can also install RouteReel like an app."],
      },
    ],
  },
];

const data = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  url: `${product.url}/faq/`,
  mainEntity: groups.flatMap(({ questions }) => questions.map(({ ask, answer }) => ({ "@type": "Question", name: ask, acceptedAnswer: { "@type": "Answer", text: answer.join(" ") } }))),
};

export default function Page() {
  return (
    <>
      <header className="page-head">
        <h1>Asked on the way</h1>
        <p>Short answers. If yours is missing, the source code has the long ones.</p>
      </header>
      <div className="page-body asked">
        {groups.map(({ title, questions }) => (
          <section key={title}>
            <h2>{title}</h2>
            <div>
              {questions.map(({ ask, answer, link }, index) => (
                <details key={ask} open={index === 0}>
                  <summary>{ask}</summary>
                  <div>
                    {answer.map((text) => (
                      <p key={text}>{text}</p>
                    ))}
                    {link && (
                      <a className="link" href={link.href}>
                        {link.text}
                      </a>
                    )}
                  </div>
                </details>
              ))}
            </div>
          </section>
        ))}
      </div>
      <script type="application/ld+json">{JSON.stringify(data)}</script>
    </>
  );
}
