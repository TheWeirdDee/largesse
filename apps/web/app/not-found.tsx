import { ButtonLink } from "@/components/button";
import { Message, PageShell } from "@/components/page-shell";
import { copy } from "@/content/copy";

export default function NotFound() {
  return (
    <PageShell>
      <Message title={copy.site.notFound}>
        <ButtonLink href="/">{copy.site.goHome}</ButtonLink>
      </Message>
    </PageShell>
  );
}
