import Link from "next/link";
import { Weight, WashingMachine, Wind } from "lucide-react";
import { MachineVisual, StatusBadge } from "@/components/ui";
import { formatMoney, titleCase } from "@/lib/format";
import type { Machine } from "@/lib/types";
export default function MachineCard({
  machine,
  href,
}: {
  machine: Machine;
  href?: string;
}) {
  const Icon = machine.type === "DRYER" ? Wind : WashingMachine;
  return (
    <article className="card machine-card">
      <div className="machine-card-image">
        <MachineVisual type={machine.type} />
        <StatusBadge status={machine.status} />
      </div>
      <div className="machine-card-body">
        <p className="eyebrow">
          <Icon size={14} />
          {titleCase(machine.type)}
        </p>
        <h3>
          {titleCase(machine.type)} {String(machine.id).padStart(2, "0")}
        </h3>
        <div className="machine-specs">
          <span>
            <Weight size={16} />
            {machine.capacity} kg capacity
          </span>
          <strong>
            {formatMoney(machine.price)}
            <small> / reservation</small>
          </strong>
        </div>
        <Link
          className="btn btn-secondary w-full"
          href={href || `/machines/${machine.id}`}
        >
          View availability
        </Link>
      </div>
    </article>
  );
}
