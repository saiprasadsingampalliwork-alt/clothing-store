"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { ChatBubble, ChatComposer } from "@/components/chat-thread";
import { getProduct } from "@/lib/catalog";
import { askAssistant, type AssistantAction, type AssistantProduct, type AssistantTurn } from "@/lib/chat";
import { formatINR } from "@/lib/money";
import { useStore } from "@/lib/store";

const starters = ["Show me linen shirts", "Something warm under ₹3,000", "Help me pick a size", "Gift ideas"];

export function AssistantPanel({
  turns,
  setTurns,
  onStudio,
  onNavigate,
}: {
  turns: AssistantTurn[];
  setTurns: Dispatch<SetStateAction<AssistantTurn[]>>;
  onStudio: () => void;
  onNavigate: () => void;
}) {
  const router = useRouter();
  const { addToCart } = useStore();
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<Record<string, string>>({});
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    box.current?.scrollTo({ top: box.current.scrollHeight, behavior: "smooth" });
  }, [turns.length, busy]);

  async function send(text = draft) {
    const content = text.trim();
    if (!content || busy) return;
    const next: AssistantTurn[] = [...turns, { role: "user", content }];
    setTurns(next);
    setDraft("");
    setBusy(true);
    setError(null);
    try {
      const answer = await askAssistant(next);
      setTurns([...next, { role: "assistant", content: answer.reply, products: answer.products, actions: answer.actions }]);
    } catch (failure) {
      setError(failure instanceof Error && failure.message !== "Failed to fetch" ? failure.message : "Could not reach the assistant. Try again, or talk to the studio.");
    } finally {
      setBusy(false);
    }
  }

  function act(action: AssistantAction, key: string) {
    if (action.type === "go") {
      router.push(action.href);
      onNavigate();
      return;
    }
    const product = getProduct(action.slug);
    if (!product) {
      router.push(`/product/${action.slug}`);
      onNavigate();
      return;
    }
    const problem = addToCart(product, action.color, action.size, 1);
    setDone((current) => ({ ...current, [key]: problem ?? "Added to your bag" }));
  }

  return (
    <>
      <div ref={box} className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain bg-cream px-4 py-4" role="log" aria-live="polite" aria-label="Assistant messages">
        <ChatBubble mine={false} author="Earthen assistant">
          Hi! I can help you find something, pick a size and get to checkout. What are you looking for?
        </ChatBubble>
        {turns.length === 0 && (
          <div className="flex flex-wrap gap-2 text-sm">
            {starters.map((text) => (
              <button key={text} type="button" onClick={() => void send(text)} className="chat-bubble border border-olive px-2.5 py-1 text-sm text-olive-deep transition-colors hover:bg-olive hover:text-cream">
                {text}
              </button>
            ))}
          </div>
        )}
        {turns.map((turn, index) => (
          <div key={index} className="space-y-2">
            <ChatBubble mine={turn.role === "user"} author={turn.role === "user" ? "You" : "Earthen assistant"}>
              {turn.content}
            </ChatBubble>
            {turn.products && turn.products.length > 0 && (
              <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
                {turn.products.map((product) => (
                  <ProductTile key={product.slug} product={product} onOpen={onNavigate} />
                ))}
              </div>
            )}
            {turn.actions && turn.actions.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {turn.actions.map((action, at) => {
                  const key = `${index}:${at}`;
                  return (
                    <button
                      key={key}
                      type="button"
                      disabled={Boolean(done[key]) && done[key] === "Added to your bag"}
                      onClick={() => act(action, key)}
                      className={`h-9 px-3 text-xs tracking-[0.08em] ${action.type === "go" && action.href === "/checkout" ? "bg-terra text-cream" : "border border-ink text-ink"} disabled:opacity-60`}
                    >
                      {done[key] ?? action.label}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        ))}
        {busy && <p className="text-xs text-muted">Looking…</p>}
        <p className="pt-1 text-center text-xs text-muted">
          Need a person?{" "}
          <button type="button" onClick={onStudio} className="underline">
            Talk to the studio
          </button>
        </p>
      </div>
      <ChatComposer value={draft} onChange={setDraft} onSend={() => void send()} sending={busy} placeholder="Ask about a piece, size or style" error={error} />
    </>
  );
}

function ProductTile({ product, onOpen }: { product: AssistantProduct; onOpen: () => void }) {
  return (
    <Link href={`/product/${product.slug}`} onClick={onOpen} className="block w-32 shrink-0 border border-line bg-white">
      {product.image ? <img src={product.image} alt={product.name} className="h-36 w-full object-cover" /> : <div className="h-36 w-full bg-[#e4d7c4]" />}
      <div className="p-2">
        <p className="truncate text-xs text-ink">{product.name}</p>
        <p className="text-xs text-muted">{formatINR(product.price)}</p>
      </div>
    </Link>
  );
}
