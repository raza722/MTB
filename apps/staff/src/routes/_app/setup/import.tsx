import { createFileRoute } from "@tanstack/react-router";
import { RequirePermission } from "../../../app/shell/page";
import { ImportPage } from "../../../features/setup";

interface ImportSearch {
  batch?: string;
}

/** /setup/import — Setup › Data import (Requirements Revision #01, R3): Excel templates, check every row, import, history. */
export const Route = createFileRoute("/_app/setup/import")({
  validateSearch: (s: Record<string, unknown>): ImportSearch =>
    (typeof s.batch === "number" && Number.isInteger(s.batch) && s.batch > 0) || (typeof s.batch === "string" && /^\d{1,9}$/.test(s.batch)) ? { batch: String(s.batch) } : {},
  component: ImportRoute,
});

function ImportRoute() {
  const { batch } = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <RequirePermission permission="data.import" page="Data import">
      <ImportPage batchId={batch} onBatch={(id) => void navigate({ resetScroll: false, search: (prev) => ({ ...prev, batch: id }) })} />
    </RequirePermission>
  );
}
