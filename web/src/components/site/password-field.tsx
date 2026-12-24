"use client";
import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/** A password box with a show/hide button, and a link beside its label if given. */
export function PasswordField({ id, label, aside, ...props }: { id: string; label: string; aside?: React.ReactNode } & React.ComponentProps<"input">) {
  const [show, setShow] = useState(false);
  return (
    <div>
      <div className="mb-2 flex items-center justify-between gap-3">
        <Label htmlFor={id}>{label}</Label>
        {aside}
      </div>
      <div className="relative">
        <Input id={id} type={show ? "text" : "password"} className="pr-14" {...props} />
        <button
          type="button" onClick={() => setShow(!show)} aria-label={show ? "Hide password" : "Show password"}
          className="absolute right-1.5 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-full text-body hover:text-accent-link"
        >
          {show ? <EyeOff className="size-5" /> : <Eye className="size-5" />}
        </button>
      </div>
    </div>
  );
}

/** What a password still needs, ticked off as it is typed. */
export function Checks({ items }: { items: { label: string; ok: boolean }[] }) {
  return (
    <ul className="mt-3 grid gap-x-4 gap-y-1.5 sm:grid-cols-2">
      {items.map((c) => (
        <li key={c.label} className={`flex items-center gap-2 text-[0.9375rem] ${c.ok ? "font-bold text-ok" : "text-body"}`}>
          <span aria-hidden="true" className={`size-2.5 shrink-0 rounded-full ${c.ok ? "bg-ok" : "bg-line-strong"}`} />
          {c.label}<span className="sr-only">{c.ok ? " (done)" : " (not yet)"}</span>
        </li>
      ))}
    </ul>
  );
}
