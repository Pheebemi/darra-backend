"use client";

import { useState } from "react";
import { Plus } from "lucide-react";

export type FaqItem = {
  q: string;
  a: string;
};

export type FaqSection = {
  title: string;
  items: FaqItem[];
};

export function FaqAccordion({ sections }: { sections: FaqSection[] }) {
  const [openId, setOpenId] = useState<string | null>(null);

  return (
    <div className="space-y-14 sm:space-y-20">
      {sections.map((section) => (
        <section key={section.title} className="grid grid-cols-1 gap-x-[5vw] gap-y-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
          <h2 className="text-3xl font-extrabold leading-none tracking-[-0.04em] text-ink sm:text-4xl">{section.title}</h2>
          <div className="border-t-2 border-line-strong">
            {section.items.map((item) => {
              const id = `${section.title}-${item.q}`;
              const isOpen = openId === id;
              return (
                <div key={id} className="border-b-2 border-line-strong">
                  <h3>
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      onClick={() => setOpenId(isOpen ? null : id)}
                      className="flex w-full items-center justify-between gap-5 py-5 text-left text-xl font-bold leading-snug tracking-tight text-ink transition-colors hover:text-accent-link sm:text-2xl"
                    >
                      {item.q}
                      <Plus className={`size-7 shrink-0 text-accent-link transition-transform duration-300 ${isOpen ? "rotate-45" : ""}`} />
                    </button>
                  </h3>
                  {isOpen && <p className="max-w-[62ch] pb-7 text-lg leading-relaxed text-body">{item.a}</p>}
                </div>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}
