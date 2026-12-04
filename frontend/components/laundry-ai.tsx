"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Bot, Expand, ImagePlus, Minus, Send, Trash2 } from "lucide-react";
import { Button } from "@/components/ui";
import { ApiError, api, errorText } from "@/lib/api";
import { reservationLink, type AIComponent, type AIRecommendation, type AIResponse } from "@/lib/laundry-ai";

const starters = ["Find me a washer tomorrow afternoon", "Plan my washing and drying within a budget", "Help me read a garment care label"];
type Turn = { role: "user"; text: string } | { role: "assistant"; components: AIComponent[] };
function Recommendation({ card, navigate }: { card: AIRecommendation; navigate: () => void }) {
  return <article className="ai-card">
    <strong>{card.machine.type === "WASHER" ? "Washer" : "Dryer"} #{card.machine.id} · {card.machine.capacity} kg</strong>
    <span>${card.cost} CAD · Load {card.load}</span>
    <span>{new Date(card.start_time).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}–{new Date(card.end_time).toLocaleTimeString([], { timeStyle: "short" })}</span>
    <Link className="text-link" href={reservationLink(card)} onClick={navigate}>Review reservation →</Link>
  </article>;
}
export default function LaundryAI() {
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [conversationId, setConversationId] = useState<string>();
  const [draft, setDraft] = useState("");
  const [image, setImage] = useState<File>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const panel = useRef<HTMLElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const bubble = useRef<HTMLButtonElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const active = useRef(true);
  const sending = useRef(false);
  const controller = useRef<AbortController | null>(null);
  useEffect(() => { active.current = true; return () => { active.current = false; controller.current?.abort(); }; }, []);
  useEffect(() => {
    if (!open) return;
    input.current?.focus();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const siblings = [...document.body.children].filter((node): node is HTMLElement => node instanceof HTMLElement && node !== panel.current && node !== bubble.current && !node.contains(panel.current));
    const previousInert = siblings.map((node) => node.inert);
    siblings.forEach((node) => { node.inert = true; });
    return () => {
      document.body.style.overflow = previousOverflow;
      siblings.forEach((node, index) => { node.inert = previousInert[index]; });
    };
  }, [open]);
  useEffect(() => { end.current?.scrollIntoView({ block: "nearest" }); }, [turns, busy, open]);
  function minimize() { setOpen(false); requestAnimationFrame(() => bubble.current?.focus()); }
  async function send(text = draft, confirmCare = false) {
    if (sending.current || (!text.trim() && !image)) return;
    if (confirmCare && image) { setError("Send the attached care label before verifying its instructions."); return; }
    sending.current = true;
    controller.current = new AbortController();
    setBusy(true); setError("");
    const message = text.trim() || "Please read this garment care label.";
    try {
      let encoded: string | undefined;
      if (image) {
        if (!["image/jpeg", "image/png", "image/webp"].includes(image.type) || image.size > 2 * 1024 * 1024) throw new Error("Choose a JPEG, PNG or WebP image up to 2 MiB.");
        encoded = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result).split(",")[1]);
          reader.onerror = () => reject(new Error("Unable to read image."));
          reader.readAsDataURL(image);
        });
      }
      const result = await api<AIResponse>("/api/ai/chat", { method: "POST", signal: AbortSignal.any([AbortSignal.timeout(90000), controller.current.signal]), body: {
        message, conversation_id: conversationId, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        image: encoded, image_type: encoded ? image?.type : undefined, confirm_care: confirmCare,
      } });
      if (!active.current) return;
      setConversationId(result.conversation_id);
      setTurns((previous) => [...previous, { role: "user", text: `${message}${image ? " (care label attached)" : ""}` }, { role: "assistant", components: result.components }].slice(-40) as Turn[]);
      setDraft(""); setImage(undefined);
    } catch (err) {
      if (active.current) {
        setError(errorText(err, "Unable to send. Please try again."));
        if (err instanceof ApiError && err.status === 404) {
          setConversationId(undefined);
          setError("The conversation expired. Your draft is saved; send again to start a new conversation.");
        }
      }
    }
    finally { sending.current = false; if (active.current) { setBusy(false); requestAnimationFrame(() => input.current?.focus()); } }
  }
  async function clear() {
    if (sending.current) return;
    sending.current = true; setBusy(true);
    try {
      if (conversationId) await api(`/api/ai/conversations/${conversationId}`, { method: "DELETE" });
      setConversationId(undefined); setTurns([]); setDraft(""); setImage(undefined); setError(""); input.current?.focus();
    } catch (err) { setError(errorText(err, "Unable to clear conversation.")); }
    finally { sending.current = false; setBusy(false); }
  }
  function render(component: AIComponent, key: number, latest: boolean) {
    switch (component.kind) {
      case "text": return <p key={key}>{component.text}</p>;
      case "machine": return <Recommendation key={key} card={component} navigate={minimize} />;
      case "plan": return <section className="ai-card" key={key} aria-label="Laundry plan">
        <strong>Laundry plan · ${component.total_cost} CAD</strong>
        <p>{component.preference.replaceAll("_", " ")} · {component.parallel ? "Parallel loads where possible" : "Sequential loads"}, no transfer time included</p>
        {component.steps.map((step, i) => <Recommendation key={i} card={step} navigate={minimize} />)}
        {!component.optimal && <small>Best feasible plan found within the search limit; a global optimum is not guaranteed.</small>}
        <small>Each step needs a separate reservation and simulated payment. Times are estimates, not holds. If a step fails, review My reservations and ask for an updated plan for the remaining work.</small>
      </section>;
      case "details": return <article className="ai-card" key={key}>
        <strong>{component.machine.type} #{component.machine.id} · {component.machine.capacity} kg</strong>
        <span>${component.machine.price.toFixed(2)} CAD · Current status: {component.machine.status.replaceAll("_", " ")}</span>
        <Link className="text-link" href={`/machines/${component.machine.id}`} onClick={minimize}>View machine and check a time →</Link>
      </article>;
      case "reservations": return <section className="ai-card" key={key}>
        <strong>Your reservations</strong>
        {!component.reservations.length && <p>No reservations found.</p>}
        {component.reservations.map((reservation) => <div key={reservation.id}>
          <strong>#{reservation.id} · Machine #{reservation.machine_id}</strong>
          <p>{new Date(reservation.start_time).toLocaleString()} · {reservation.status.replaceAll("_", " ")} · ${reservation.price} CAD</p>
        </div>)}
        <Link href="/reservations" className="text-link" onClick={minimize}>Manage reservations and payments →</Link>
      </section>;
      case "care": return <section className="ai-card" key={key} aria-label="Care label analysis">
        <strong>Care label · {component.analysis.confidence} confidence</strong>
        <dl>{(["washing", "drying", "bleaching", "ironing", "professional", "uncertainty"] as const).map((field) => <div key={field}><dt>{field}</dt><dd>{component.analysis[field] || "Unknown"}</dd></div>)}</dl>
        <p>Check these instructions against your garment. AI can misread symbols.</p>
        {component.confirmed ? <strong>Verified by you</strong> : latest && component.analysis.confidence === "high" && <Button variant="secondary" disabled={busy} onClick={() => send("I verified the care instructions against my garment label.", true)}>I verified these instructions</Button>}
      </section>;
    }
  }
  return <>
    <button ref={bubble} tabIndex={open ? -1 : 0} aria-hidden={open || undefined} className="ai-bubble" aria-expanded={open} aria-controls="laundry-ai" onClick={() => open ? minimize() : setOpen(true)}><Bot size={23} /> LaundryAI</button>
    {open && <section ref={panel} id="laundry-ai" className={`ai-window ${expanded ? "ai-expanded" : ""}`} role="dialog" aria-modal="true" aria-labelledby="ai-title"
      onKeyDown={(event) => {
        if (event.key === "Escape") { event.preventDefault(); minimize(); }
        if (event.key === "Tab") {
          const elements = panel.current?.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], textarea:not(:disabled), input:not(:disabled)');
          if (!elements?.length) return;
          const first = elements[0], last = elements[elements.length - 1];
          if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
          else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
        }
      }}>
      <header className="ai-header"><div><strong id="ai-title">LaundryAI</strong><small>Your laundry, planned together</small></div>
        <button aria-label="Clear conversation" title="Clear conversation" disabled={busy} onClick={clear}><Trash2 size={18} /></button>
        <button className="ai-expand-button" aria-label={expanded ? "Reduce window" : "Expand window"} onClick={() => setExpanded(!expanded)}><Expand size={18} /></button>
        <button aria-label="Minimize LaundryAI" onClick={minimize}><Minus size={20} /></button>
      </header>
      <div className="ai-messages" role="log" aria-label="LaundryAI conversation" aria-live="polite" aria-relevant="additions">
        {!turns.length && <div className="ai-welcome"><Bot size={32} /><h2>A little help with laundry.</h2><p>Find a machine, plan your loads, or scan a care label.</p>{starters.map((starter) => <button key={starter} disabled={busy} onClick={() => { setDraft(starter); input.current?.focus(); }}>{starter} →</button>)}</div>}
        {turns.map((turn, index) => <div key={index} className={`ai-turn ai-${turn.role}`}><small>{turn.role === "user" ? "You" : "LaundryAI"}</small>{turn.role === "user" ? <p>{turn.text}</p> : turn.components.map((component, key) => render(component, key, index === turns.length - 1))}</div>)}
        {busy && <p role="status" className="ai-typing">LaundryAI is checking your request and live data…</p>}<div ref={end} />
      </div>
      <form className="ai-composer" onSubmit={(event) => { event.preventDefault(); void send(); }} aria-busy={busy}>
        {error && <p role="alert" className="ai-error">{error}</p>}
        {image && <p>{image.name} <button type="button" disabled={busy} onClick={() => setImage(undefined)}>Remove</button></p>}
        <label htmlFor="ai-message" className="sr-only">Message LaundryAI</label>
        <textarea id="ai-message" ref={input} value={draft} maxLength={4000} rows={3} placeholder="Ask about machines or your next laundry day…" disabled={busy} onChange={(event) => setDraft(event.target.value)} />
        <div className="ai-actions"><label className="ai-upload"><ImagePlus size={18} /> Care label<input aria-label="Upload garment care label" type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={(event) => { setImage(event.target.files?.[0]); event.target.value = ""; }} /></label>
          <Button disabled={busy || (!draft.trim() && !image)} type="submit"><Send size={16} /> Send</Button></div>
        <small>Messages and labels are sent to Google Gemini. Avoid personal information. Times use the facility zone; cards display your local time. Context expires after 30 minutes.</small>
      </form>
    </section>}
  </>;
}
