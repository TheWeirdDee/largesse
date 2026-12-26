import { copy } from "@/content/copy";
import { isPreview } from "@/lib/party/client";

/** Shown on every screen while the app runs without a relay. */
export function PreviewBar() {
  if (!isPreview) return null;
  return (
    <p className="no-print h-7 truncate bg-indigo px-3 text-center text-sm leading-7 font-medium text-ivory">
      {copy.site.previewBar}
    </p>
  );
}
