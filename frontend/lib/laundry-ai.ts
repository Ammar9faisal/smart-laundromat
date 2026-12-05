import type { Machine } from "@/lib/types";
export type AIRecommendation = {
  kind: "machine"; machine: Machine; start_time: string; end_time: string; cost: string; load: number;
};
export type AICare = {
  washing: string; drying: string; bleaching: string; ironing: string;
  professional: string; uncertainty: string; confidence: "high" | "low";
  machine_wash_allowed: boolean; tumble_dry_allowed: boolean; requires_special_program: boolean;
};
export type AIComponent = { kind: "text"; text: string } | AIRecommendation |
  { kind: "plan"; preference: string; total_cost: string; steps: AIRecommendation[]; parallel: boolean; optimal: boolean } |
  { kind: "details"; machine: Machine } |
  { kind: "reservations"; reservations: { id: number; machine_id: number; start_time: string; end_time: string; status: string; price: string }[] } |
  { kind: "care"; analysis: AICare; confirmed: boolean };
export type AIResponse = { conversation_id: string; components: AIComponent[]; request_id?: string };
export function reservationLink(card: AIRecommendation) {
  const start = new Date(card.start_time);
  const pad = (n: number) => String(n).padStart(2, "0");
  const date = `${start.getFullYear()}-${pad(start.getMonth() + 1)}-${pad(start.getDate())}`;
  const query = new URLSearchParams({ date, slot: start.toISOString(), start: `${pad(start.getHours())}:${pad(start.getMinutes())}`,
    duration: String(Math.round((new Date(card.end_time).getTime() - start.getTime()) / 60000)) });
  return `/machines/${card.machine.id}?${query}`;
}

/** Preserve an exact recommended instant during the repeated DST hour. */
export function recommendedStart(date: string, time: string, slot: string | null): Date {
  const original = slot ? new Date(slot) : null;
  if (original && Number.isFinite(original.getTime())) {
    const pad = (n: number) => String(n).padStart(2, "0");
    const originalDate = `${original.getFullYear()}-${pad(original.getMonth() + 1)}-${pad(original.getDate())}`;
    const originalTime = `${pad(original.getHours())}:${pad(original.getMinutes())}`;
    if (originalDate === date && originalTime === time) return original;
  }
  return new Date(`${date}T${time}`);
}
