import { Band, Title } from "@/components/kit";
import { Flat } from "@/components/objects/flat";
import o from "@/components/objects/objects.module.css";

/**
 * Sign in, sign up and password pages: the form on one side, and on wide
 * screens the three objects on the other. On a phone it is just the form.
 */
export function AuthShell({ title, lead, children }: { title: string; lead?: React.ReactNode; children: React.ReactNode }) {
  return (
    <Band className="grid grid-cols-1 min-h-svh items-center gap-x-[5vw] pb-14 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div className="hidden self-end pb-6 lg:block">
        <div className="relative h-[56svh]" aria-hidden="true">
          <div className={`${o.slot} absolute left-[52%] top-[40%] h-[46%] w-[48%] rotate-[9deg]`}><Flat art={{ title: "", cover: null }} shape="disc" /></div>
          <div className={`${o.slot} absolute left-[46%] top-0 h-[60%] w-[40%] rotate-[6deg]`}><Flat art={{ title: "", cover: null }} shape="book" /></div>
          <div className={`${o.slot} absolute left-[2%] top-[4%] h-[92%] w-[50%] -rotate-[7deg]`}><Flat art={{ title: "", cover: null }} shape="ticket" /></div>
        </div>
      </div>
      <div className="mx-auto w-full max-w-xl lg:mx-0 lg:justify-self-end">
        <Title className="!text-[clamp(2.75rem,6vw,5.25rem)] !leading-[0.92]">{title}</Title>
        {lead && <div className="mt-4 text-lg font-medium leading-snug sm:text-xl">{lead}</div>}
        <div className="mt-7 rounded-[28px] bg-surface p-5 text-ink sm:p-8">{children}</div>
      </div>
    </Band>
  );
}
