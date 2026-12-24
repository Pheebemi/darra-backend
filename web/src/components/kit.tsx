import { cva, type VariantProps } from "class-variance-authority";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

// The pieces every page is built from: buttons, coloured bands, headings,
// panels and empty states. Colours come from the tokens in globals.css.

/** Page side margins, so every page lines up with the nav and footer. */
export const gutter = "px-5 sm:px-[5vw]";

export const btn = cva(
  "inline-flex shrink-0 cursor-pointer items-center justify-center gap-2.5 whitespace-nowrap rounded-full font-bold transition duration-200 active:scale-[0.97] focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-brand-300 disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-5 [&_svg]:shrink-0",
  {
    variants: {
      tone: {
        blue: "bg-brand-500 text-white hover:bg-brand-600",
        white: "bg-white text-ink-dark hover:bg-brand-100",
        /** Outline in whatever colour the text around it is. */
        line: "shadow-[inset_0_0_0_2px_currentColor] hover:bg-current/10",
        soft: "bg-brand-softer text-accent-link hover:bg-brand-500 hover:text-white",
        quiet: "text-body hover:bg-brand-soft hover:text-accent-link",
        danger: "bg-err-soft text-err hover:bg-err hover:text-white dark:hover:text-ink-dark",
      },
      size: {
        lg: "min-h-14 px-7 text-[1.0625rem]",
        md: "min-h-12 px-6 text-base",
        sm: "min-h-10 px-4 text-[0.9375rem] [&_svg]:size-4",
        icon: "size-11",
      },
    },
    defaultVariants: { tone: "blue", size: "md" },
  },
);
export type BtnProps = VariantProps<typeof btn>;

const BAND = {
  blue: "bg-[radial-gradient(90%_80%_at_72%_42%,var(--color-brand-500),var(--color-brand-600))] text-white",
  navy: "bg-brand-950 text-white",
  sky: "bg-brand-500 text-white",
};
export type BandTone = keyof typeof BAND;

/**
 * The coloured band a public page opens with. It runs up behind the floating
 * nav, which is why it pulls itself up over the page's top padding.
 */
export function Band({ tone = "blue", className, ...props }: { tone?: BandTone } & React.ComponentProps<"section">) {
  return <section className={cn("-mt-24 pt-28 sm:pt-36", gutter, BAND[tone], className)} {...props} />;
}

/** Sizes a title to its length: short names go huge, long ones stay readable. */
export function titleSize(text: string) {
  if (text.length <= 12) return "text-[clamp(3.25rem,10.5vw,9rem)] leading-[0.88]";
  if (text.length <= 26) return "text-[clamp(2.75rem,7vw,6.5rem)] leading-[0.92]";
  if (text.length <= 55) return "text-[clamp(2.25rem,4.6vw,4.25rem)] leading-[0.98]";
  return "text-[clamp(1.875rem,3.4vw,3.125rem)] leading-[1.04]";
}

export function Title({ children, className }: { children: string; className?: string }) {
  return (
    <h1 className={cn("-ml-[0.03em] font-extrabold tracking-[-0.05em] [overflow-wrap:anywhere]", titleSize(children), className)}>
      {children}
    </h1>
  );
}

/** A page's opening band with its title and, underneath, whatever it needs. */
export function PageHead({ title, lead, tone, children }: {
  title: string; lead?: React.ReactNode; tone?: BandTone; children?: React.ReactNode;
}) {
  return (
    <Band tone={tone} className="pb-10 sm:pb-14">
      <Title>{title}</Title>
      {lead && <p className="mt-5 max-w-xl text-lg font-medium leading-snug sm:text-xl">{lead}</p>}
      {children && <div className="mt-8">{children}</div>}
    </Band>
  );
}

export function H2({ className, ...props }: React.ComponentProps<"h2">) {
  return <h2 className={cn("text-3xl font-extrabold leading-[1.02] tracking-[-0.04em] text-ink sm:text-5xl", className)} {...props} />;
}

export function Panel({ className, ...props }: React.ComponentProps<"div">) {
  return <div className={cn("rounded-[28px] bg-surface p-5 sm:p-8", className)} {...props} />;
}

/** Shown where a list would be, with the one thing to do next. */
export function Empty({ title, children, action, className }: {
  title: string; children?: React.ReactNode; action?: React.ReactNode; className?: string;
}) {
  return (
    <div className={cn("rounded-[28px] bg-brand-soft px-6 py-14 sm:px-12 sm:py-20", className)}>
      <p className="max-w-xl text-3xl font-extrabold leading-[1.05] tracking-[-0.04em] text-ink sm:text-4xl">{title}</p>
      {children && <p className="mt-3 max-w-md text-lg text-body">{children}</p>}
      {action && <div className="mt-7 flex flex-wrap gap-3">{action}</div>}
    </div>
  );
}

/** A button's label while its action runs. */
export function Busy({ on, children, label }: { on: boolean; children: React.ReactNode; label: string }) {
  return on ? <><Loader2 className="animate-spin" /> {label}</> : <>{children}</>;
}

/** Text written in the rich text editor by a seller. */
export const richText =
  "text-[1.0625rem] leading-relaxed text-body [&_a]:font-semibold [&_a]:text-accent-link [&_a]:underline [&_em]:italic [&_h2]:mb-2 [&_h2]:mt-6 [&_h2]:text-xl [&_h2]:font-bold [&_h2]:text-ink [&_li]:mb-1 [&_ol]:mb-4 [&_ol]:list-decimal [&_ol]:pl-5 [&_p]:mb-4 [&_strong]:font-bold [&_strong]:text-ink [&_ul]:mb-4 [&_ul]:list-disc [&_ul]:pl-5 [overflow-wrap:anywhere]";

/** Terms and privacy: long text, set to be read. */
export const legalText =
  "px-5 py-12 sm:px-[5vw] sm:py-20 [&>*]:max-w-[68ch] [&_h2]:mb-3 [&_h2]:mt-12 [&_h2]:text-2xl [&_h2]:font-extrabold [&_h2]:leading-tight [&_h2]:tracking-[-0.03em] [&_h2]:text-ink sm:[&_h2]:text-3xl [&_p]:mb-4 [&_p]:text-lg [&_p]:leading-relaxed [&_p]:text-body [&_ul]:mb-5 [&_ul]:list-disc [&_ul]:space-y-2 [&_ul]:pl-6 [&_li]:text-lg [&_li]:leading-relaxed [&_li]:text-body [&_strong]:font-bold [&_strong]:text-ink [&_a]:font-bold [&_a]:text-accent-link [&_a]:underline [&_a]:underline-offset-4";
