import { ShieldAlert, ShieldCheck } from "lucide-react";
import type { CleanedImage } from "@/types/image";
import type { VerificationReport as Report } from "@/types/metadata";
import { Notice } from "../ui/Card";
import { CATEGORY_META } from "./labels";
import { VerificationBadge } from "./labels";

export function VerificationReport({ report, cleaned }: { report: Report; cleaned?: CleanedImage }) {
  return (
    <div className="space-y-4">
      {report.passed ? (
        <Notice tone="success" icon={<ShieldCheck className="h-4 w-4" />} title="Verification passed">
          The cleaned file was parsed again from scratch. None of the metadata you chose to remove was found.
        </Notice>
      ) : (
        <Notice tone="danger" icon={<ShieldAlert className="h-4 w-4" />} title="Some metadata you chose to remove is still present">
          This usually happens when a category is removed from EXIF but a block that also contains it (such as XMP or IPTC) was kept. Adjust the cleaning
          options and clean again.
        </Notice>
      )}

      <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border">
        {report.items.map((i) => (
          <li key={i.id} className="flex items-start justify-between gap-3 bg-surface px-3.5 py-2.5">
            <div className="min-w-0">
              <p className="text-[13px] font-medium">{i.label}</p>
              {i.detail ? <p className="mt-0.5 text-[12px] text-muted">{i.detail}</p> : null}
            </div>
            <VerificationBadge status={i.status} />
          </li>
        ))}
      </ul>

      {report.remainingFields.length ? (
        <div>
          <p className="mb-1.5 text-[12px] font-semibold uppercase tracking-wider text-subtle">Still present</p>
          <ul className="space-y-1 text-[12.5px]">
            {report.remainingFields.slice(0, 30).map((f, idx) => (
              <li key={`${f.key}-${idx}`} className="flex gap-2">
                <span className="shrink-0 text-muted">{CATEGORY_META[f.category].label.split(" ")[0]} ·</span>
                <span className="font-medium">{f.label}:</span>
                <span className="truncate font-mono">{f.value}</span>
                <span className="shrink-0 text-subtle">({f.source})</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {cleaned?.notes.length ? (
        <div>
          <p className="mb-1.5 text-[12px] font-semibold uppercase tracking-wider text-subtle">What was done</p>
          <ul className="list-disc space-y-1 pl-4 text-[12.5px] text-muted">
            {cleaned.notes.map((n, i) => (
              <li key={i}>{n}</li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
