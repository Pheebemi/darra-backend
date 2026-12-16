import type { Metadata } from "next";
import { AttendingCard } from "./attending-card";

const TITLE = "I will be attending TASOMFEST '26 — make your card";
const DESCRIPTION =
  "Add your photo and name to make your own “I will be attending” card for the Taraba Social Media Festival, Friday 18 December. Free, no sign-up.";

export const metadata: Metadata = {
  title: `${TITLE} | Darra`,
  description: DESCRIPTION,
  // Unlisted: reachable only through the shared link. Nothing on the site links
  // here, it is not in the sitemap, and search engines are asked not to list it.
  // Link previews (WhatsApp, X) still work because they read the Open Graph tags.
  robots: { index: false, follow: true },
  alternates: { canonical: "/tasomfest" },
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: "/tasomfest",
    images: [{ url: "/tasomfest/attending-sample.jpg", width: 1080, height: 1350, alt: "TASOMFEST '26 attending card" }],
  },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION, images: ["/tasomfest/attending-sample.jpg"] },
};

export default function TasomfestCardPage() {
  return (
    <div className="bg-page">
      <div className="mx-auto max-w-6xl px-5 py-10 sm:px-16 sm:py-14">
        <div className="mb-8 max-w-2xl sm:mb-12">
          <p className="mb-2 text-sm font-semibold uppercase tracking-widest text-accent-link">
            TASOMFEST &apos;26 · Friday 18 December
          </p>
          <h1 className="text-3xl font-semibold text-ink sm:text-4xl">
            Make your &ldquo;I will be attending&rdquo; card
          </h1>
          <p className="mt-3 text-body">
            Add your photo and name, then post it on WhatsApp, Instagram or X to let everyone know you&apos;ll be at
            the Taraba Social Media Festival.
          </p>
        </div>
        <AttendingCard />
      </div>
    </div>
  );
}
