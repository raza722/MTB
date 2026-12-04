import { ONLINE_STATUS_LABEL, SETTLEMENT_MATCH_LABEL, type OnlinePaymentStatus, type OnlineSettlementMatch } from "@mtb/api";
import { StatusBadge } from "@mtb/ui";

const STATUS_TONE: Record<OnlinePaymentStatus, "paid" | "success" | "warning" | "danger"> = {
  RECEIVED: "paid",
  MATCHED: "success",
  MISMATCH: "warning",
  REVERSED: "danger",
};

/** Received (receipt made) · Matched (the bank's file agrees) · Mismatch · Reversed. */
export function OnlineStatusBadge({ status }: { status: OnlinePaymentStatus }) {
  return (
    <StatusBadge status={STATUS_TONE[status]} {...(status === "MATCHED" ? { icon: "check" as const } : {})}>
      {ONLINE_STATUS_LABEL[status]}
    </StatusBadge>
  );
}

const MATCH_TONE: Record<OnlineSettlementMatch, "success" | "warning" | "danger" | "info" | "neutral"> = {
  MATCHED: "success",
  AMOUNT_DIFF: "warning",
  NO_NOTICE: "info",
  NOT_FOUND: "danger",
  OTHER_CAMPUS: "neutral",
  DUPLICATE: "neutral",
  BAD_ROW: "danger",
};

export function MatchBadge({ match }: { match: OnlineSettlementMatch }) {
  return <StatusBadge status={MATCH_TONE[match]}>{SETTLEMENT_MATCH_LABEL[match]}</StatusBadge>;
}
