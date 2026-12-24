"use client";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Loader2, MessageCircle, Send, UserRound, X } from "lucide-react";
import { btn, Busy } from "@/components/kit";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { useAuth } from "@/lib/auth/auth-context";

type ChatMessage = { role: "user" | "assistant"; content: string };
type View = "chat" | "handoff" | "sent";

const GREETING =
  "Hi! I can help with buying, selling, payments and tickets on Darra. What do you need?";

const SUGGESTIONS = [
  "How do I download something I bought?",
  "How do I start selling?",
  "When do sellers get paid?",
];

export function SupportChat() {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<View>("chat");
  const [messages, setMessages] = useState<ChatMessage[]>([
    { role: "assistant", content: GREETING },
  ]);
  const [input, setInput] = useState("");
  const [thinking, setThinking] = useState(false);
  const [error, setError] = useState("");

  // Handoff form
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [details, setDetails] = useState("");
  const [sending, setSending] = useState(false);
  const [formError, setFormError] = useState("");

  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, thinking, view]);

  const send = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || thinking) return;

    const next: ChatMessage[] = [...messages, { role: "user", content: trimmed }];
    setMessages(next);
    setInput("");
    setThinking(true);
    setError("");

    try {
      const res = await fetch("/api/support/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // Only the recent turns are sent; the backend caps this anyway.
        body: JSON.stringify({ messages: next.slice(-12) }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "The assistant is unavailable.");
      setMessages([...next, { role: "assistant", content: data.reply }]);
    } catch (err: any) {
      setError(err.message || "Something went wrong.");
    } finally {
      setThinking(false);
    }
  };

  const openHandoff = () => {
    // Pre-fill everything we already know so they type as little as possible.
    const lastUser = [...messages].reverse().find((m) => m.role === "user");
    setDetails((d) => d || lastUser?.content || "");
    if (user?.full_name) setName((n) => n || user.full_name);
    if (user?.email) setEmail((e) => e || user.email);
    setFormError("");
    setView("handoff");
  };

  const submitHandoff = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError("");

    if (name.trim().length < 2) return setFormError("Please enter your name.");
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setFormError("Please enter a valid email.");
    if (details.trim().length < 10) return setFormError("Please describe the problem in a bit more detail.");

    setSending(true);
    try {
      // Include what they already asked, so support isn't starting cold.
      const transcript = messages
        .filter((m) => m.content !== GREETING)
        .map((m) => `${m.role === "user" ? "Them" : "Assistant"}: ${m.content}`)
        .join("\n\n");

      const res = await fetch("/api/support/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim(),
          message: details.trim(),
          source: "chat",
          conversation: transcript,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Could not send your message.");
      setView("sent");
    } catch (err: any) {
      setFormError(err.message || "Could not send your message.");
    } finally {
      setSending(false);
    }
  };

  const reset = () => {
    setMessages([{ role: "assistant", content: GREETING }]);
    setInput("");
    setError("");
    setName(""); setEmail(""); setDetails(""); setFormError("");
    setView("chat");
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-label={open ? "Close support chat" : "Open support chat"}
        aria-expanded={open}
        className="fixed bottom-5 right-5 z-1000 grid size-14 place-items-center rounded-full bg-ink-dark text-white shadow-[0_0_0_3px_rgb(255_255_255/.9),0_14px_30px_rgb(6_14_83/.35)] transition hover:bg-brand-600 active:scale-95"
      >
        {open ? <X className="size-6" /> : <MessageCircle className="size-6" />}
      </button>

      {/* z-1000 clears the floating nav, and the height stops the panel's top
          below it on short screens. */}
      {open && (
        <section aria-label="Darra support" className="fixed bottom-24 right-5 z-1000 flex h-[min(600px,calc(100dvh-11rem))] w-[min(400px,calc(100vw-2.5rem))] flex-col overflow-hidden rounded-[28px] bg-surface shadow-[0_30px_80px_rgb(6_14_83/.35)] dark:outline-2 dark:outline-line-strong">
          <div className="flex items-center gap-3 bg-brand-600 px-5 py-4 text-white">
            {view !== "chat" && (
              <button type="button" onClick={() => setView("chat")} aria-label="Back to chat" className="-ml-2 grid size-11 place-items-center rounded-full hover:bg-white/15">
                <ArrowLeft className="size-5" />
              </button>
            )}
            <div className="min-w-0 flex-1">
              <p className="text-2xl font-extrabold leading-tight tracking-[-0.035em]">
                {view === "chat" ? "Need a hand?" : view === "handoff" ? "Talk to a person" : "Message sent"}
              </p>
              <p className="text-[0.9375rem] text-brand-100">
                {view === "chat" ? "AI answers first. A person can take over." : "We reply by email."}
              </p>
            </div>
          </div>

          {view === "chat" && (
            <>
              <div ref={scrollRef} aria-live="polite" className="flex-1 space-y-3 overflow-y-auto bg-page px-4 py-5">
                {messages.map((m, i) => (
                  <div key={i} className={cn("flex", m.role === "user" ? "justify-end" : "justify-start")}>
                    <div className={cn("min-w-0 max-w-[88%] whitespace-pre-wrap wrap-break-word rounded-[20px] px-4 py-3 leading-snug", m.role === "user" ? "bg-brand-500 text-white" : "bg-surface text-strong")}>
                      {m.content}
                    </div>
                  </div>
                ))}

                {messages.length === 1 && !thinking && (
                  <div className="flex flex-col items-start gap-2 pt-1">
                    {SUGGESTIONS.map((s) => (
                      <button key={s} type="button" onClick={() => send(s)} className="min-h-11 rounded-[20px] bg-brand-softer px-4 py-2 text-left font-bold leading-snug text-accent-link transition-colors hover:bg-brand-500 hover:text-white">
                        {s}
                      </button>
                    ))}
                  </div>
                )}

                {thinking && (
                  <div className="flex justify-start">
                    <div className="flex items-center gap-2 rounded-[20px] bg-surface px-4 py-3 text-body">
                      <Loader2 className="size-4 animate-spin" /> Thinking
                    </div>
                  </div>
                )}

                {error && <p role="alert" className="rounded-[20px] bg-err-soft px-4 py-3 text-err">{error}</p>}
              </div>

              <form onSubmit={(e) => { e.preventDefault(); send(input); }} className="flex items-center gap-2 px-3 pt-3">
                <Input value={input} onChange={(e) => setInput(e.target.value)} aria-label="Your question" placeholder="Ask a question" maxLength={1000} className="rounded-full px-5" />
                <button type="submit" disabled={!input.trim() || thinking} aria-label="Send" className={cn(btn({ size: "icon" }), "size-12")}><Send /></button>
              </form>
              <button type="button" onClick={openHandoff} className={cn(btn({ tone: "quiet", size: "sm" }), "mx-3 my-1.5")}>
                <UserRound /> Talk to a person instead
              </button>
            </>
          )}

          {view === "handoff" && (
            <form onSubmit={submitHandoff} className="flex-1 space-y-4 overflow-y-auto bg-page px-5 py-5">
              <p className="text-body">Your chat so far comes with it, so you don&apos;t have to explain twice.</p>
              <div><Label htmlFor="support-name" className="mb-2">Name</Label><Input id="support-name" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} /></div>
              <div><Label htmlFor="support-email" className="mb-2">Email</Label><Input id="support-email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></div>
              <div><Label htmlFor="support-details" className="mb-2">What went wrong?</Label><Textarea id="support-details" value={details} onChange={(e) => setDetails(e.target.value)} rows={4} /></div>
              {formError && <p role="alert" className="rounded-[20px] bg-err-soft px-4 py-3 text-err">{formError}</p>}
              <button type="submit" disabled={sending} className={cn(btn(), "w-full")}><Busy on={sending} label="Sending">Send message</Busy></button>
            </form>
          )}

          {view === "sent" && (
            <div className="flex flex-1 flex-col items-start justify-center bg-page px-6">
              <p className="text-4xl font-extrabold leading-none tracking-[-0.045em] text-ink">We&apos;ve got it.</p>
              <p className="mb-7 mt-4 text-lg leading-snug text-body [overflow-wrap:anywhere]">
                We&apos;ll reply to <span className="font-bold text-ink">{email}</span> as soon as we can.
              </p>
              <button type="button" onClick={reset} className={btn({ tone: "soft" })}>Start a new chat</button>
            </div>
          )}
        </section>
      )}
    </>
  );
}
