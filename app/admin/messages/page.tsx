"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AdminHeader, FilterChip, OutlineButton } from "@/components/admin-shell";
import { ChatComposer, ChatMessages } from "@/components/chat-thread";
import { api, quietApi } from "@/lib/api";
import { CHAT_READ_EVENT, chatTime, typeStaffChat, usePolling, useTypingSignal, type ChatSummary, type ChatThread } from "@/lib/chat";

type Filter = "open" | "unread" | "closed" | "all";

export default function MessagesPage() {
  const [rows, setRows] = useState<ChatSummary[] | null>(null);
  const [filter, setFilter] = useState<Filter>("open");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [thread, setThread] = useState<ChatThread | null>(null);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [listError, setListError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const version = useRef(0);

  async function loadList() {
    try {
      setRows(await quietApi<ChatSummary[]>("/chat/conversations"));
      setListError(null);
    } catch (failure) {
      setListError(message(failure));
    }
  }

  usePolling(loadList, 5000);

  usePolling(
    async () => {
      if (!selected) return;
      const at = version.current;
      try {
        const next = await quietApi<ChatThread>(`/chat/conversations/${selected}`);
        if (at === version.current) setThread(next);
      } catch (failure) {
        if (at === version.current) setError(message(failure));
      }
    },
    selected && !sending ? 2000 : null,
    selected,
  );

  const unread = thread?.staffUnread ?? 0;
  const threadId = thread?.id;
  useTypingSignal(draft, threadId && !sending ? (on) => typeStaffChat(threadId, on) : null, threadId);
  const lastAt = thread?.messages[thread.messages.length - 1]?.createdAt;

  useEffect(() => {
    if (!threadId || !unread || !lastAt) return;
    void quietApi(`/chat/conversations/${threadId}/read`, { method: "POST", body: JSON.stringify({ upTo: lastAt }) })
      .then(() => {
        setThread((current) => (current?.id === threadId ? { ...current, staffUnread: 0 } : current));
        setRows((current) => current?.map((row) => (row.id === threadId ? { ...row, staffUnread: 0 } : row)) ?? current);
        window.dispatchEvent(new Event(CHAT_READ_EVENT));
      })
      .catch(() => undefined);
  }, [threadId, unread, lastAt]);

  function choose(id: string | null) {
    if (id === selected) return;
    version.current += 1;
    setSelected(id);
    setThread(null);
    setDraft("");
    setError(null);
  }

  async function change(path: string, method: "POST" | "PATCH", body: unknown) {
    if (!selected) return false;
    version.current += 1;
    const at = version.current;
    setSending(true);
    setError(null);
    try {
      const next = await api<ChatThread>(`/chat/conversations/${selected}${path}`, { method, body: JSON.stringify(body) });
      if (at === version.current) {
        version.current += 1;
        setThread(next);
      }
      void loadList();
      window.dispatchEvent(new Event(CHAT_READ_EVENT));
      return at + 1 === version.current;
    } catch (failure) {
      if (at === version.current) setError(message(failure));
      return false;
    } finally {
      setSending(false);
    }
  }

  async function reply() {
    if (await change("/messages", "POST", { body: draft })) setDraft("");
  }

  const shown = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return (rows ?? []).filter((row) => {
      if (filter === "open" && row.status !== "open") return false;
      if (filter === "closed" && row.status !== "closed") return false;
      if (filter === "unread" && !row.staffUnread && row.id !== selected) return false;
      return `${row.name} ${row.email} ${row.lastMessage}`.toLowerCase().includes(needle);
    });
  }, [rows, filter, query, selected]);

  const unreadCount = (rows ?? []).filter((row) => row.staffUnread > 0).length;

  return (
    <div>
      <AdminHeader title="Messages" />
      <div className={`mt-6 flex-wrap items-center gap-2 lg:flex ${selected ? "hidden" : "flex"}`}>
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search name, email or message"
          aria-label="Search messages"
          className="h-9 w-64 border border-[#e6dfd4] bg-white px-3 text-sm outline-none"
        />
        <FilterChip active={filter === "open"} onClick={() => setFilter("open")}>
          Open
        </FilterChip>
        <FilterChip active={filter === "unread"} onClick={() => setFilter("unread")}>
          Unread{unreadCount ? ` (${unreadCount})` : ""}
        </FilterChip>
        <FilterChip active={filter === "closed"} onClick={() => setFilter("closed")}>
          Closed
        </FilterChip>
        <FilterChip active={filter === "all"} onClick={() => setFilter("all")}>
          All
        </FilterChip>
      </div>
      {listError && (
        <p role="alert" className="mt-3 text-sm text-terra">
          {listError}
        </p>
      )}
      <div className="mt-4 grid grid-rows-[minmax(0,1fr)] h-[calc(100dvh-15rem)] min-h-[28rem] border border-[#e6dfd4] bg-white lg:grid-cols-[20rem_1fr]">
        <ul className={`min-h-0 divide-y divide-[#efeae2] overflow-y-auto lg:block lg:border-r lg:border-[#e6dfd4] ${selected ? "hidden" : "block"}`}>
          {rows === null && !listError && <li className="px-4 py-6 text-sm text-[#6d6960]">Loading messages…</li>}
          {rows !== null && shown.length === 0 && (
            <li className="px-4 py-6 text-sm text-[#6d6960]">{rows.length ? "No conversations match." : "No messages yet. Chats from the storefront will appear here."}</li>
          )}
          {shown.map((row) => (
            <li key={row.id}>
              <button
                type="button"
                onClick={() => choose(row.id)}
                aria-current={selected === row.id ? "true" : undefined}
                className={`block w-full px-4 py-3 text-left ${selected === row.id ? "bg-[#f3efe8]" : "hover:bg-[#fbf8f4]"}`}
              >
                <span className="flex items-center justify-between gap-2">
                  <span className={`truncate text-[#2a2925] ${row.staffUnread ? "font-semibold" : ""}`}>{row.name}</span>
                  <span className="shrink-0 text-xs text-[#8a847c]">{chatTime(row.lastMessageAt)}</span>
                </span>
                <span className="mt-1 flex items-center justify-between gap-2">
                  <span className={`truncate text-sm ${row.staffUnread ? "text-[#2a2925]" : "text-[#6d6960]"}`}>
                    {row.lastSender === "staff" ? "Studio: " : ""}
                    {row.lastMessage}
                  </span>
                  {row.staffUnread > 0 && <span className="grid h-5 min-w-5 shrink-0 place-items-center rounded-full bg-terra px-1.5 text-[11px] text-cream">{row.staffUnread}</span>}
                </span>
              </button>
            </li>
          ))}
        </ul>
        <section className={`min-h-0 min-w-0 flex-col ${selected ? "flex" : "hidden lg:flex"}`}>
          {!selected && <p className="m-auto px-6 text-center text-sm text-[#6d6960]">Choose a conversation to read and reply.</p>}
          {selected && !thread && (
            <div className="p-4">
              <button type="button" onClick={() => choose(null)} className="mb-3 text-sm text-[#ab6446] lg:hidden">
                ← All messages
              </button>
              <p className="text-sm text-[#6d6960]">{error ?? "Loading conversation…"}</p>
            </div>
          )}
          {thread && (
            <>
              <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e6dfd4] px-4 py-3">
                <div className="min-w-0">
                  <button type="button" onClick={() => choose(null)} className="mb-1 block text-sm text-[#ab6446] lg:hidden">
                    ← All messages
                  </button>
                  <h2 className="truncate text-[#2a2925]">
                    {thread.name}
                    <span className="ml-2 text-xs text-[#8a847c]">{thread.guest ? "Guest" : "Customer"}</span>
                  </h2>
                  <a href={`mailto:${thread.email}`} className="block truncate text-sm text-[#6d6960]">
                    {thread.email}
                  </a>
                </div>
                <OutlineButton onClick={() => void change("", "PATCH", { status: thread.status === "open" ? "closed" : "open" })}>
                  {thread.status === "open" ? "CLOSE CHAT" : "REOPEN CHAT"}
                </OutlineButton>
              </header>
              <ChatMessages
                messages={thread.messages}
                me="staff"
                showAuthors
                typing={thread.typing?.customer}
                after={thread.status === "closed" ? <p className="text-center text-xs text-[#6d6960]">This chat is closed.</p> : null}
              />
              <ChatComposer value={draft} onChange={setDraft} onSend={() => void reply()} sending={sending} placeholder="Write a reply" error={error} />
            </>
          )}
        </section>
      </div>
    </div>
  );
}

function message(failure: unknown) {
  return failure instanceof Error && failure.message !== "Failed to fetch" ? failure.message : "Could not reach the studio API.";
}
