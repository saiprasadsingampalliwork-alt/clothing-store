"use client";

import { useEffect, useRef, useState } from "react";
import { AssistantPanel } from "@/components/assistant-panel";
import { ChatBubble, ChatComposer, ChatMessages } from "@/components/chat-thread";
import { Icon } from "@/components/icons";
import { customerToken } from "@/lib/api";
import { assistantEnabled, hasGuestChat, loadShopperChat, readShopperChat, sendShopperChat, typeShopperChat, usePolling, useTypingSignal, type AssistantTurn, type ChatThread } from "@/lib/chat";
import { siteContent } from "@/lib/site";
import { useStore } from "@/lib/store";

const topics = ["Help with sizing", "Where is my order?", "Returns and exchanges", "Question about a product"];

export function ChatWidget() {
  const { user, ready, settings } = useStore();
  const studio = siteContent(settings);
  const identity = ready && user && customerToken() ? user.email : "";
  const [open, setOpen] = useState(false);
  const [assistant, setAssistant] = useState(false);
  const [tab, setTab] = useState<"assistant" | "studio">("studio");
  const [turns, setTurns] = useState<AssistantTurn[]>([]);
  const [thread, setThread] = useState<ChatThread | null>(null);
  const [guest, setGuest] = useState(false);
  const [draft, setDraft] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const version = useRef(0);
  const input = useRef<HTMLTextAreaElement>(null);
  const launcher = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    void assistantEnabled().then((on) => {
      setAssistant(on);
      if (on) setTab("assistant");
    });
  }, []);

  useEffect(() => {
    version.current += 1;
    setThread(null);
    setDraft("");
    setError(null);
    setGuest(hasGuestChat());
  }, [identity, ready]);

  const known = Boolean(identity) || guest;

  usePolling(
    async () => {
      const at = version.current;
      const next = await loadShopperChat();
      if (at !== version.current) return;
      setThread(next);
      setGuest(hasGuestChat());
    },
    ready && known && !sending ? (open ? 2000 : 20000) : null,
    `${identity}:${open}`,
  );

  useTypingSignal(draft, open && tab === "studio" && thread && !sending ? typeShopperChat : null, thread?.id);

  const unread = thread?.customerUnread ?? 0;
  const lastAt = thread?.messages[thread.messages.length - 1]?.createdAt;

  useEffect(() => {
    if (!open || tab !== "studio" || !unread || !lastAt) return;
    void readShopperChat(lastAt)
      .then(() => setThread((current) => (current ? { ...current, customerUnread: 0 } : current)))
      .catch(() => undefined);
  }, [open, tab, unread, lastAt]);

  useEffect(() => {
    if (!open) return;
    if (tab === "studio" && window.matchMedia("(pointer: fine)").matches) input.current?.focus();
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    document.addEventListener("keydown", escape);
    return () => document.removeEventListener("keydown", escape);
  }, [open]);

  function close() {
    setOpen(false);
    requestAnimationFrame(() => launcher.current?.focus());
  }

  const needsDetails = !identity && !thread && !guest;

  async function send() {
    if (sending) return;
    setSending(true);
    setError(null);
    version.current += 1;
    const at = version.current;
    try {
      const next = await sendShopperChat({ body: draft, ...(needsDetails ? { name, email } : {}) });
      if (at !== version.current) return;
      version.current += 1;
      setThread(next);
      setGuest(hasGuestChat());
      setDraft("");
    } catch (failure) {
      setError(failure instanceof Error && failure.message !== "Failed to fetch" ? failure.message : "Could not reach the studio. Try again in a moment.");
    } finally {
      setSending(false);
    }
  }

  const messages = thread?.messages ?? [];
  const waiting = messages.length > 0 && messages[messages.length - 1].sender === "customer" && thread?.status === "open";

  if (!ready) return null;

  return (
    <div className="print:hidden">
      {open && (
        <section
          role="dialog"
          aria-label="Chat with the studio"
          className="chat-panel fixed inset-x-3 bottom-3 z-40 flex h-[min(36rem,calc(100dvh-1.5rem))] flex-col border border-line bg-paper shadow-xl sm:left-auto sm:right-6 sm:bottom-24 sm:h-[min(36rem,calc(100dvh-7.5rem))] sm:w-[23rem]"
        >
          <header className="flex items-start justify-between gap-3 bg-footer px-4 py-3 text-cream">
            <div>
              <h2 className="text-base">Chat with the studio</h2>
              <p className="mt-0.5 text-xs text-cream/70">{studio.hours}</p>
            </div>
            <button type="button" onClick={close} aria-label="Close chat" className="-mr-2 grid h-9 w-9 shrink-0 place-items-center">
              <Icon name="close" />
            </button>
          </header>
          {assistant && (
            <div role="tablist" className="grid grid-cols-2 border-b border-line bg-paper text-sm">
              {(["assistant", "studio"] as const).map((id) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={tab === id}
                  onClick={() => setTab(id)}
                  className={`relative h-10 ${tab === id ? "border-b-2 border-terra text-ink" : "text-muted"}`}
                >
                  {id === "assistant" ? "Shopping assistant" : "Talk to the studio"}
                  {id === "studio" && unread > 0 && tab !== "studio" && <span className="absolute right-3 top-2 h-2 w-2 rounded-full bg-terra" />}
                </button>
              ))}
            </div>
          )}
          {assistant && tab === "assistant" ? (
            <AssistantPanel
              turns={turns}
              setTurns={setTurns}
              onStudio={() => setTab("studio")}
              onNavigate={() => {
                if (!window.matchMedia("(min-width: 640px)").matches) close();
              }}
            />
          ) : (
            <>
          <ChatMessages
            messages={messages}
            me="customer"
            typing={thread?.typing?.staff}
            before={
              <ChatBubble mine={false} author="Earthen">
                {identity && user ? `Hi ${user.name.split(" ")[0]}! ` : "Hi! "}
                Send us a message and someone from the studio will reply here.
              </ChatBubble>
            }
            after={
              <>
                {messages.length === 0 && (
                  <div className="flex flex-wrap gap-2 text-sm">
                    {topics.map((topic, index) => (
                      <button
                        key={topic}
                        style={{ animationDelay: `${120 + index * 60}ms` }}
                        type="button"
                        onClick={() => {
                          setDraft(topic);
                          input.current?.focus();
                        }}
                        className="chat-bubble border border-olive px-2.5 py-1 text-sm text-olive-deep transition-colors hover:bg-olive hover:text-cream"
                      >
                        {topic}
                      </button>
                    ))}
                  </div>
                )}
                {waiting && <p className="text-center text-xs text-muted">Message sent. We&apos;ll reply here as soon as we can.</p>}
                {thread?.status === "closed" && <p className="text-center text-xs text-muted">This chat was closed. Send a message to reopen it.</p>}
              </>
            }
          />
          <ChatComposer value={draft} onChange={setDraft} onSend={() => void send()} sending={sending} inputRef={input} error={error}>
            {needsDetails && (
              <div className="mb-2 grid grid-cols-2 gap-2">
                <input
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  required
                  maxLength={80}
                  placeholder="Your name"
                  aria-label="Your name"
                  autoComplete="name"
                  className="h-10 min-w-0 border border-line bg-white px-3 text-sm outline-none focus:border-olive"
                />
                <input
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  required
                  type="email"
                  maxLength={160}
                  placeholder="Email"
                  aria-label="Email"
                  autoComplete="email"
                  className="h-10 min-w-0 border border-line bg-white px-3 text-sm outline-none focus:border-olive"
                />
              </div>
            )}
          </ChatComposer>
            </>
          )}
        </section>
      )}
      <button
        ref={launcher}
        type="button"
        onClick={() => (open ? close() : setOpen(true))}
        aria-expanded={open}
        aria-label={open ? "Close chat" : unread ? `Chat with the studio, ${unread} new ${unread === 1 ? "reply" : "replies"}` : "Chat with the studio"}
        className={`fixed bottom-4 right-4 z-[35] h-14 w-14 place-items-center rounded-full bg-footer text-cream shadow-lg transition-transform hover:scale-105 sm:bottom-6 sm:right-6 ${open ? "hidden sm:grid" : "grid"}`}
      >
        <span key={open ? "open" : "closed"} className="chat-icon grid place-items-center">
          <Icon name={open ? "close" : "chat"} className="h-6 w-6" />
        </span>
        {!open && unread > 0 && (
          <span className="chat-badge absolute -right-0.5 -top-0.5 grid h-5 min-w-5 place-items-center rounded-full bg-terra px-1 text-[11px] text-cream">{unread}</span>
        )}
      </button>
    </div>
  );
}
