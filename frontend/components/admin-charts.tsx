"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Card, EmptyState } from "@/components/ui";
import type { AdminSummary } from "@/lib/types";
import { titleCase } from "@/lib/format";
const colours: Record<string, string> = {
  PENDING_PAYMENT: "#d97706",
  CONFIRMED: "#2563eb",
  IN_PROGRESS: "#0ea5e9",
  COMPLETED: "#059669",
  CANCELLED: "#94a3b8",
  EXPIRED: "#cbd5e1",
};
export default function AdminCharts({ summary }: { summary: AdminSummary }) {
  const reservations = Object.entries(summary.reservations_by_status).map(
    ([status, count]) => ({
      name: titleCase(status),
      count: count ?? 0,
      colour: colours[status] || "#2563eb",
    }),
  );
  const outcomes = [
    { name: "Succeeded", value: summary.payments.succeeded, colour: "#2563eb" },
    { name: "Failed", value: summary.payments.failed, colour: "#ef4444" },
    { name: "Refunded", value: summary.payments.refunded, colour: "#8b5cf6" },
  ];
  return (
    <div className="admin-charts">
      <Card className="card-pad">
        <div className="card-heading">
          <div>
            <h2>Reservations at a glance</h2>
            <p className="muted">
              Current status counts from the administrative summary.
            </p>
          </div>
        </div>
        {reservations.some((r) => r.count > 0) ? (
          <>
            <div
              className="chart-container"
              role="img"
              aria-label={reservations
                .map((r) => `${r.name}: ${r.count}`)
                .join(", ")}
            >
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={reservations}
                  margin={{ top: 8, right: 8, bottom: 28, left: -22 }}
                  accessibilityLayer
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    vertical={false}
                    stroke="#e2e8f0"
                  />
                  <XAxis
                    dataKey="name"
                    axisLine={false}
                    tickLine={false}
                    tick={{ fontSize: 11, fill: "#64748b" }}
                    angle={-18}
                    textAnchor="end"
                    interval={0}
                  />
                  <YAxis
                    allowDecimals={false}
                    axisLine={false}
                    tickLine={false}
                    tick={{ fontSize: 12, fill: "#64748b" }}
                  />
                  <Tooltip
                    cursor={{ fill: "#f1f5f9" }}
                    contentStyle={{
                      borderRadius: 10,
                      border: "1px solid #e2e8f0",
                      fontSize: 13,
                    }}
                  />
                  <Bar
                    dataKey="count"
                    name="Reservations"
                    maxBarSize={44}
                    radius={[5, 5, 0, 0]}
                    isAnimationActive={false}
                  >
                    {reservations.map((r) => (
                      <Cell key={r.name} fill={r.colour} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
            <details className="text-sm mt-3">
              <summary className="text-link cursor-pointer">
                View chart data
              </summary>
              <dl className="account-list">
                {reservations.map((r) => (
                  <div key={r.name}>
                    <dt>{r.name}</dt>
                    <dd>{r.count}</dd>
                  </div>
                ))}
              </dl>
            </details>
          </>
        ) : (
          <EmptyState
            title="No reservation activity yet"
            description="Status counts will appear here when reservations are created."
          />
        )}
      </Card>
      <Card className="card-pad">
        <div className="card-heading">
          <div>
            <h2>Payment outcomes</h2>
            <p className="muted">Recorded simulated payment results.</p>
          </div>
        </div>
        {outcomes.some((p) => p.value > 0) ? (
          <>
            <div
              className="chart-container"
              role="img"
              aria-label={outcomes
                .map((p) => `${p.name}: ${p.value}`)
                .join(", ")}
            >
              <ResponsiveContainer width="100%" height="100%">
                <PieChart accessibilityLayer>
                  <Pie
                    data={outcomes.filter((p) => p.value > 0)}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={65}
                    outerRadius={94}
                    paddingAngle={4}
                    stroke="none"
                    isAnimationActive={false}
                  >
                    {outcomes
                      .filter((p) => p.value > 0)
                      .map((p) => (
                        <Cell key={p.name} fill={p.colour} />
                      ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{
                      borderRadius: 10,
                      border: "1px solid #e2e8f0",
                      fontSize: 13,
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div className="chart-legend">
              {outcomes.map((p) => (
                <span key={p.name}>
                  <i style={{ background: p.colour }} aria-hidden="true" />
                  {p.name}: {p.value}
                </span>
              ))}
            </div>
          </>
        ) : (
          <EmptyState
            title="No payment results yet"
            description="Successful, failed, and refunded payments will appear here."
          />
        )}
      </Card>
    </div>
  );
}
