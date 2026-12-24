"use client";

// Catches React render errors that escape all other boundaries and reports
// them to Sentry, then shows a minimal fallback page.
import * as Sentry from "@sentry/nextjs";
import { useEffect } from "react";

export default function GlobalError({
  error,
}: {
  error: Error & { digest?: string };
}) {
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);

  return (
    <html lang="en">
      <body>
        {/* The app's own styles may be what broke, so everything is inline. */}
        <div style={{ position: "fixed", inset: 0, display: "grid", alignContent: "center", justifyItems: "start", padding: "6vw", background: "#363AF5", color: "#fff", fontFamily: "system-ui, sans-serif" }}>
          <h1 style={{ margin: 0, fontSize: "clamp(48px, 11vw, 132px)", lineHeight: 0.9, fontWeight: 800, letterSpacing: "-0.05em" }}>That broke.</h1>
          <p style={{ margin: "24px 0 32px", fontSize: 20, lineHeight: 1.35 }}>It&apos;s our fault, not yours. Trying again usually fixes it.</p>
          <button type="button" onClick={() => window.location.reload()} style={{ minHeight: 56, padding: "0 28px", border: 0, borderRadius: 999, background: "#fff", color: "#060E53", font: "inherit", fontSize: 17, fontWeight: 700, cursor: "pointer" }}>Try again</button>
        </div>
      </body>
    </html>
  );
}
