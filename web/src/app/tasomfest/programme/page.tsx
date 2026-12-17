import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { Download, Ticket } from "lucide-react";

const TITLE = "TASOMFEST 2026 Official Event Programme";
const DESCRIPTION =
  "The full programme for the Taraba Social Media Festival (TASOMFEST '26), Friday 18 December: sessions, speakers, mentors and timings.";

export const metadata: Metadata = {
  title: `${TITLE} | Darra`,
  description: DESCRIPTION,
  // Unlisted, like the card maker: reached through the shared link only. Link
  // previews (WhatsApp, X) still work because they read the Open Graph tags.
  robots: { index: false, follow: true },
  alternates: { canonical: "/tasomfest/programme" },
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: "/tasomfest/programme",
    images: [{ url: "/tasomfest/programme-preview.jpg", width: 1200, height: 630, alt: TITLE }],
  },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION, images: ["/tasomfest/programme-preview.jpg"] },
};

/*
 * Copied word for word from the organisers' programme PDF. Times are kept in
 * two lines exactly as the PDF breaks them.
 */
const ROWS: { time: [string, string?]; activity: string }[] = [
  { time: ["8:00 –", "9:00 AM"], activity: "Registration, Guest Arrival and Networking" },
  { time: ["9:00 –", "9:10 AM"], activity: "Opening Prayer and National Anthem" },
  { time: ["9:10 –", "9:20 AM"], activity: "Welcome Address and Introduction of Guests" },
  { time: ["9:20 –", "9:35 AM"], activity: "Opening Remarks by the Convener – Jeremiah Genesis Ezra" },
  {
    time: ["9:35 –", "10:05 AM"],
    activity:
      "KEYNOTE SESSION 1: Human Potential in the Opportunity Age: Turning Purpose, Knowledge and Influence into Lasting Impact – Danjuma Adda",
  },
  {
    time: ["10:05 –", "10:35 AM"],
    activity: "KEYNOTE SESSION 2: Women, Leadership and the Future of Work: Turning Potential into Opportunity – Yaman Bukuni",
  },
  { time: ["10:35 –", "10:50 AM"], activity: "Audience Questions and Interaction" },
  {
    time: ["10:50 –", "11:20 AM"],
    activity: "PRACTICAL SESSION: AI for Students, Young Professionals and Businesses - Emmanuel Lemuel",
  },
  { time: ["11:20 –", "11:35 AM"], activity: "Goodwill messages from special guests" },
  { time: ["11:35 –", "11:50 AM"], activity: "Networking and Audience Interaction" },
  {
    time: ["11:50 AM –", "12:20 PM"],
    activity: "SPECIAL LEARNING SESSION: How Young People Can Access and Apply for Opportunities – Jeremiah Genesis Ezra",
  },
  { time: ["12:20 –", "12:30 PM"], activity: "Questions, Answers and Practical Guidance" },
  {
    time: ["12:30 –", "1:00 PM"],
    activity:
      "MENTORS' CONVERSATION: Navigating Opportunities, Building Careers and Creating Impact – Engr. Deyirye Yusuf, Mrs. Elisha Dorcas Barde, Barr. Daniel P. Saredau - Panel Host: Geofrey Godwin",
  },
  {
    time: ["1:00 –", "1:30 PM"],
    activity:
      "PANEL SESSION: The Opportunity Age – Are Young People Ready for the Future?- Elizabeth Agada, Biyerga Paninga Buma, John Geraji, Anita Samuel Achagwa - Miss Mercy Dimas",
  },
  { time: ["1:30 –", "1:50 PM"], activity: "BREAKING WALLS: Doing Hard Things- Geofrey Godwin" },
  { time: ["1:50 –", "2:05 PM"], activity: "Digital Opportunities and Partnership Engagement" },
  { time: ["2:05 –", "2:15 PM"], activity: "Closing Remarks, Appreciation and Vote of Thanks" },
  { time: ["2:15 PM"], activity: "Group Photograph, Media Interviews and Networking" },
];

// The site sets a global border colour that outranks Tailwind's border-black, so the printed black
// grid lines are set inline.
const BLACK = { borderColor: "#000" } as const;

export default function TasomfestProgrammePage() {
  return (
    <div className="bg-page px-3 py-8 sm:px-6 sm:py-12">
      {/* The programme is a paper sheet: white in both themes, as printed. */}
      <article
        aria-label={TITLE}
        className="mx-auto w-full max-w-[820px] overflow-hidden rounded-sm bg-white text-black shadow-xl ring-1 ring-black/10"
        style={{ fontFamily: "Arial, Helvetica, sans-serif" }}
      >
        <Image
          src="/tasomfest/programme-letterhead.jpg"
          alt="TASOMFEST · Taraba Social Media Festival (TASOMFEST), Blueray Plaza, Opposite Marete Plaza, Off Mile Six Bypass (after Mile Six Roundabout), Jalingo, Taraba State, Nigeria."
          width={998}
          height={180}
          priority
          sizes="(min-width: 860px) 820px, 100vw"
          className="block h-auto w-full"
        />

        <div className="px-[4%] pb-8 sm:px-[7.9%] sm:pb-10">
          <h1 className="mb-5 mt-1 text-center text-lg font-bold uppercase tracking-normal text-black sm:mb-7 sm:text-xl">
            Official Event Programme
          </h1>

          <table style={BLACK} className="w-full border-collapse border border-black text-sm leading-[1.2] sm:text-base">
            <thead>
              <tr className="bg-[#1f4e79] text-left text-white">
                <th scope="col" style={BLACK} className="w-[5.6rem] border border-black px-2 py-1 font-bold sm:w-[13.8%] sm:px-2.5">
                  TIME
                </th>
                <th scope="col" style={BLACK} className="border border-black px-2 py-1 font-bold sm:px-2.5">
                  ACTIVITY
                </th>
              </tr>
            </thead>
            <tbody>
              {ROWS.map((r) => (
                <tr key={r.time.join(" ")}>
                  <th scope="row" style={BLACK} className="border border-black px-2 py-[3px] text-left align-middle font-bold sm:px-2.5">
                    {r.time.map((line, i) => (
                      <span key={i} className="block whitespace-nowrap">
                        {line}
                      </span>
                    ))}
                  </th>
                  <td style={BLACK} className="border border-black px-2 py-[3px] align-middle sm:px-2.5">{r.activity}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <p className="mt-8 text-center text-[11px] font-medium sm:text-xs">
            ☎{" "}
            <a href="tel:08104360361" className="text-inherit no-underline">
              08104360361
            </a>
            ,{" "}
            <a href="tel:07080032902" className="text-inherit no-underline">
              07080032902
            </a>
          </p>
        </div>
      </article>

      <div className="mx-auto mt-6 flex w-full max-w-[820px] flex-col gap-3 sm:flex-row">
        <a
          href="/tasomfest/TASOMFEST-2026-Official-Programme.pdf"
          download
          className="inline-flex flex-1 items-center justify-center gap-2 rounded-full bg-brand-500 px-6 py-3.5 font-semibold text-white transition-colors hover:bg-brand-600"
        >
          <Download className="h-4 w-4" /> Download PDF
        </a>
        <Link
          href="/products/taraba-social-media-festival"
          className="inline-flex flex-1 items-center justify-center gap-2 rounded-full border border-brand-500 px-6 py-3.5 font-semibold text-accent-link transition-colors hover:bg-brand-soft"
        >
          <Ticket className="h-4 w-4" /> Get your ticket
        </Link>
      </div>
    </div>
  );
}
