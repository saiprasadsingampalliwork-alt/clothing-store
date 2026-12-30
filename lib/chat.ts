"use client";

import { useEffect, useRef } from "react";
import { api, customerToken, quietApi } from "@/lib/api";

export type ChatSender = "customer" | "staff";

export type ChatMessage = {
  id: string;
  sender: ChatSender;
  author: string;
  body: string;
  createdAt: string;
};

export type ChatSummary = {
  id: string;
  name: string;
  email: string;
  guest: boolean;
  status: "open" | "closed";
  staffUnread: number;
  customerUnread: number;
  lastMessage: string;
  lastSender: ChatSender;
  lastMessageAt: string;
  createdAt: string;
};

export type ChatThread = ChatSummary & { messages: ChatMessage[]; typing?: Partial<Record<ChatSender, string | null>> };

type ShopperReply = { conversation: ChatThread | null; guestKey?: string; claimed?: boolean };

const GUEST_KEY = "earthen-chat-key";

export function hasGuestChat() {
  return typeof window !== "undefined" && Boolean(localStorage.getItem(GUEST_KEY));
}

function guestHeaders(): HeadersInit {
  const key = localStorage.getItem(GUEST_KEY);
  return key ? { "x-chat-key": key } : {};
}

function keep(reply: ShopperReply) {
  if (reply.guestKey) localStorage.setItem(GUEST_KEY, reply.guestKey);
  if (reply.claimed) localStorage.removeItem(GUEST_KEY);
  return reply.conversation;
}

export async function loadShopperChat() {
  const hadKey = hasGuestChat();
  const conversation = keep(await quietApi<ShopperReply>("/chat/me", { headers: guestHeaders() }));
  if (hadKey && !conversation && !customerToken()) localStorage.removeItem(GUEST_KEY);
  return conversation;
}

export async function sendShopperChat(input: { body: string; name?: string; email?: string }) {
  return keep(await api<ShopperReply>("/chat/me/messages", { method: "POST", headers: guestHeaders(), body: JSON.stringify(input) }));
}

export function readShopperChat(upTo: string) {
  return quietApi("/chat/me/read", { method: "POST", headers: guestHeaders(), body: JSON.stringify({ upTo }) });
}

export function typeShopperChat(typing: boolean) {
  return quietApi("/chat/me/typing", { method: "POST", headers: guestHeaders(), body: JSON.stringify({ typing }) });
}

export function typeStaffChat(id: string, typing: boolean) {
  return quietApi(`/chat/conversations/${id}/typing`, { method: "POST", body: JSON.stringify({ typing }) });
}

/**
 * Tells the other side that this person is typing. Signals at most every two seconds while the draft changes,
 * and stops when the draft is cleared, left idle, or the conversation changes.
 */
export function useTypingSignal(draft: string, signal: ((typing: boolean) => Promise<unknown>) | null, key: unknown = null) {
  const latest = useRef(signal);
  latest.current = signal;
  const lastSent = useRef(0);
  const idle = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const enabled = Boolean(signal);

  const stop = () => {
    clearTimeout(idle.current);
    if (!lastSent.current) return;
    lastSent.current = 0;
    void latest.current?.(false).catch(() => undefined);
  };

  useEffect(() => {
    const current = latest.current;
    return () => {
      clearTimeout(idle.current);
      if (lastSent.current) void current?.(false).catch(() => undefined);
      lastSent.current = 0;
    };
  }, [key, enabled]);

  useEffect(() => {
    if (!enabled) return;
    if (!draft.trim()) {
      stop();
      return;
    }
    const now = Date.now();
    if (now - lastSent.current > 2000) {
      lastSent.current = now;
      void latest.current?.(true).catch(() => undefined);
    }
    clearTimeout(idle.current);
    idle.current = setTimeout(stop, 4000);
  }, [draft, enabled, key]);
}

export const CHAT_READ_EVENT = "earthen-chat-read";

export function chatTime(iso: string) {
  const date = new Date(iso);
  const time = date.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", hour12: true }).toLowerCase();
  if (date.toDateString() === new Date().toDateString()) return time;
  return `${date.toLocaleDateString("en-GB", { day: "numeric", month: "short" })}, ${time}`;
}

/** Runs `tick` now and then every `ms` while the tab is visible. Pass null to stop. */
export function usePolling(tick: () => Promise<unknown>, ms: number | null, key: unknown = null) {
  const latest = useRef(tick);
  latest.current = tick;

  useEffect(() => {
    if (ms === null) return;
    let stopped = false;
    let running = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const run = async () => {
      if (stopped || running) return;
      clearTimeout(timer);
      running = true;
      if (document.visibilityState === "visible") await latest.current().catch(() => undefined);
      running = false;
      if (!stopped) timer = setTimeout(run, ms);
    };
    const wake = () => {
      if (document.visibilityState === "visible") void run();
    };
    void run();
    document.addEventListener("visibilitychange", wake);
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", wake);
    };
  }, [ms, key]);
}

export type AssistantProduct = { slug: string; name: string; price: number; category: string; image: string; sizes: string[] };
export type AssistantAction = { type: "add_to_bag"; slug: string; color: string; size: string; label: string } | { type: "go"; href: string; label: string };
export type AssistantTurn = { role: "user" | "assistant"; content: string; products?: AssistantProduct[]; actions?: AssistantAction[] };

export async function assistantEnabled() {
  try {
    return (await quietApi<{ enabled: boolean }>("/assistant/status")).enabled;
  } catch {
    return false;
  }
}

/** Sends the recent turns; the server keeps nothing. */
export function askAssistant(turns: AssistantTurn[]) {
  const messages = turns.slice(-10).map(({ role, content }) => ({ role, content }));
  return quietApi<{ reply: string; products: AssistantProduct[]; actions: AssistantAction[] }>("/assistant", { method: "POST", body: JSON.stringify({ messages }) });
}
