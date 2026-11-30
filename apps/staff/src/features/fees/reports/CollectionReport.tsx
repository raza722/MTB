// The cashier's "Close today's cash" panel and the daily collection page's link search (27-Nov-2026: the collection
// figures moved to Reports; the page is CashPage).
import { feeSetupApi, feeSetupQueries, type CampusCode, type CampusScope } from "@mtb/api";
import { formatCount, formatDate, formatRs, type IsoDate } from "@mtb/domain";
import { AmountInput, Banner, Button, KeyValue, SidePanel, Skeleton, Textarea, useToast } from "@mtb/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { campusLabel } from "../../../app/shell/campus";
import { useCtx, useSessionUser } from "../../../app/session";
import { useIdempotencyKey } from "../../../app/idempotency";
import { errorText, feeToday } from "../shared";

export function CloseCashPanel({ campus, onClose }: { campus: CampusCode; onClose: () => void }) {
  const ctx = useCtx();
  const user = useSessionUser();
  const toast = useToast();
  const queryClient = useQueryClient();
  const mine = useQuery(feeSetupQueries.collection(ctx, { from: feeToday(), to: feeToday(), cashier: user?.name ?? "", method: "CASH", pageSize: 10 }));
  const expected = mine.data?.rowsAmount ?? 0;
  const [counted, setCounted] = useState<number | null>(null);
  const [note, setNote] = useState("");
  const [tried, setTried] = useState(false);
  const diff = counted === null ? 0 : counted - expected;
  const key = useIdempotencyKey(counted, note);
  const errors: Record<string, string> = {};
  if (counted === null) errors.counted = "Enter the cash you counted.";
  if (counted !== null && diff !== 0 && !note.trim()) errors.note = `The cash is ${diff < 0 ? "short" : "over"} by ${formatRs(Math.abs(diff))}. Say why before closing.`;
  const save = useMutation({
    mutationFn: () => feeSetupApi.closeCash({ campus, date: feeToday(), counted: counted!, ...(note.trim() ? { note: note.trim() } : {}) }, key),
    onSuccess: (c) => {
      toast({ title: "Today's cash closed", message: c.difference === 0 ? `${formatRs(c.counted)} handed over; it matches the receipts.` : `${formatRs(c.counted)} handed over, ${formatRs(Math.abs(c.difference))} ${c.difference < 0 ? "short" : "over"}. The accountant sees the note.` });
      void queryClient.invalidateQueries({ queryKey: ["fees", "setup"] });
      onClose();
    },
  });
  return (
    <SidePanel
      open
      onClose={onClose}
      title="Close today's cash"
      description={`${user?.name ?? ""} · ${campusLabel(campus)} · ${formatDate(feeToday())}`}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button
            variant="primary"
            icon="lock"
            loading={save.isPending}
            loadingLabel="Closing…"
            onClick={() => {
              setTried(true);
              if (Object.keys(errors).length === 0) save.mutate();
            }}
          >
            Close and hand over
          </Button>
        </>
      }
    >
      <div className="grid gap-5">
        <p className="m-0 text-ink-muted">Count the cash in the drawer. The system already knows what your cash receipts add up to; any difference needs a note for the accountant.</p>
        {mine.isLoading ? (
          <Skeleton height={60} />
        ) : (
          <KeyValue
            items={[
              ["Your cash receipts today", formatCount(mine.data?.rowsTotal ?? 0)],
              ["Cash you should have", <span className="font-semibold tabular-nums">{formatRs(expected)}</span>],
            ]}
          />
        )}
        <AmountInput label="Cash counted" required value={counted} onValueChange={setCounted} error={tried ? errors.counted : undefined} />
        {counted !== null && (
          <Banner tone={diff === 0 ? "success" : "warning"} title={diff === 0 ? "Matches the receipts." : `${formatRs(Math.abs(diff))} ${diff < 0 ? "short" : "over"}.`}>
            {diff === 0 ? "Hand the cash to the accountant with the day's report." : "Count again. If it is still different, say why below."}
          </Banner>
        )}
        <Textarea label="Note" rows={3} value={note} onChange={(e) => setNote(e.target.value)} required={diff !== 0} error={tried ? errors.note : undefined} placeholder="For example: gave change twice to one parent; recovered next morning." />
        {save.error && <Banner tone="danger">{errorText(save.error)}</Banner>}
      </div>
    </SidePanel>
  );
}

/** Starting dates from the link (`campus` is read by the campus switcher, like every page). */
export interface CollectionSearch {
  from?: IsoDate;
  to?: IsoDate;
  campus?: CampusScope;
}
