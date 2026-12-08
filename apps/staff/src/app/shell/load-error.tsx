import { ApiError } from "@mtb/api";
import { Banner, Button } from "@mtb/ui";

/**
 * One wording for failed requests across every module (audit, 07-Dec-2026: ten modules each had their own copy, with
 * "couldn't" in some and "could not" in others, and a failed load said "nothing was changed").
 */

/** Plain text for a failed save or action: the server's message, or a connection hint. */
export function errorText(e: unknown): string {
  if (e instanceof ApiError) return e.isNetwork ? "No response from the server; nothing was changed. Try again." : e.message;
  return "Something went wrong. Try again.";
}

/** Plain text for a failed load: nothing was being changed, so the hint is only about the connection. */
export function loadErrorText(e: unknown): string {
  if (e instanceof ApiError) return e.isNetwork ? "No response from the server. Check the connection and try again." : e.message;
  return "Something went wrong. Try again.";
}

const sentence = (what: string) => what.charAt(0).toUpperCase() + what.slice(1);

/** A failed load with Try again, for the top of a page, a panel or in place of a table. */
export function LoadError({ what, error, onRetry }: { what: string; error: unknown; onRetry: () => void }) {
  return (
    <Banner
      tone="danger"
      title={`${sentence(what)} couldn't be loaded.`}
      actions={
        <Button size="sm" variant="secondary" icon="refresh" onClick={onRetry}>
          Try again
        </Button>
      }
    >
      {loadErrorText(error)}
    </Banner>
  );
}
