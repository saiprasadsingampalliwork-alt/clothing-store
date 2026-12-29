"use client";

import { useEffect, useRef, type FormEvent, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import { Icon } from "@/components/icons";
import { chatTime, type ChatMessage, type ChatSender } from "@/lib/chat";

export function ChatBubble({ mine, author, time, children }: { mine: boolean; author?: string; time?: string; children: ReactNode }) {
  return (
    <div className={`chat-bubble flex flex-col ${mine ? "chat-bubble-mine items-end" : "items-start"}`}>
      <div className={`max-w-[85%] whitespace-pre-wrap break-words px-3.5 py-2.5 text-sm leading-5 ${mine ? "bg-olive-deep text-cream" : "border border-line bg-white text-ink"}`}>
        {children}
      </div>
      {(author || time) && (
        <p className="mt-1 text-[11px] text-muted">
          {author}
          {author && time ? " · " : ""}
          {time ? chatTime(time) : ""}
        </p>
      )}
    </div>
  );
}

export function ChatMessages({
  messages,
  me,
  before,
  after,
  showAuthors = false,
  typing,
}: {
  messages: ChatMessage[];
  me: ChatSender;
  before?: ReactNode;
  after?: ReactNode;
  showAuthors?: boolean;
  typing?: string | null;
}) {
  const box = useRef<HTMLDivElement>(null);
  const last = messages[messages.length - 1]?.id;
  const settled = useRef(false);

  useEffect(() => {
    const element = box.current;
    if (!element) return;
    const smooth = settled.current && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    element.scrollTo({ top: element.scrollHeight, behavior: smooth ? "smooth" : "auto" });
    if (last) settled.current = true;
  }, [last, typing]);

  return (
    <div ref={box} className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain bg-cream px-4 py-4" role="log" aria-live="polite" aria-label="Messages">
      {before}
      {messages.map((message) => (
        <ChatBubble key={message.id} mine={message.sender === me} author={message.sender === me && !showAuthors ? "You" : message.author} time={message.createdAt}>
          {message.body}
        </ChatBubble>
      ))}
      {typing ? (
        <div className="chat-bubble flex flex-col items-start" role="status" aria-label={`${typing} is typing`}>
          <div className="chat-typing flex items-center gap-1 border border-line bg-white px-3.5 py-3.5" aria-hidden="true">
            <span />
            <span />
            <span />
          </div>
          <p className="mt-1 text-[11px] text-muted" aria-hidden="true">
            {typing} is typing…
          </p>
        </div>
      ) : (
        after
      )}
    </div>
  );
}

export function ChatComposer({
  value,
  onChange,
  onSend,
  sending,
  placeholder = "Write a message",
  inputRef,
  children,
  error,
}: {
  value: string;
  onChange: (value: string) => void;
  onSend: () => void;
  sending: boolean;
  placeholder?: string;
  inputRef?: RefObject<HTMLTextAreaElement | null>;
  children?: ReactNode;
  error?: string | null;
}) {
  function submit(event: FormEvent) {
    event.preventDefault();
    if (!sending && value.trim()) onSend();
  }

  function keys(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      event.currentTarget.form?.requestSubmit();
    }
  }

  return (
    <form onSubmit={submit} className="border-t border-line bg-paper p-3 text-sm">
      {children}
      {error && (
        <p role="alert" className="mb-2 text-sm text-terra">
          {error}
        </p>
      )}
      <div className="flex items-end gap-2">
        <textarea
          ref={inputRef}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={keys}
          rows={2}
          maxLength={2000}
          required
          placeholder={placeholder}
          aria-label={placeholder}
          className="min-h-11 flex-1 resize-none border border-line bg-white px-3 py-2 text-sm outline-none focus:border-olive"
        />
        <button type="submit" disabled={sending || !value.trim()} aria-label="Send message" className={`chat-send grid h-11 w-11 shrink-0 place-items-center bg-terra text-cream disabled:opacity-50 ${sending ? "is-sending" : ""}`}>
          <Icon name="send" />
        </button>
      </div>
    </form>
  );
}
