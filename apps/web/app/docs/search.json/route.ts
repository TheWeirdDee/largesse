import { allPages } from "@/content/docs";
import { entriesOf } from "@/lib/docs";

export const dynamic = "force-static";

/** Everything the search looks through. */
export const GET = () => Response.json(allPages.flatMap(({ page }) => entriesOf(page)));
