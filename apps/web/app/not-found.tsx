import { AppShell } from "@/components/app-shell";
import { ButtonLink } from "@/components/button";
import { Message } from "@/components/page-shell";
import { copy } from "@/content/copy";

export default function NotFound() {
  return (
    <AppShell>
      <Message title={copy.site.notFound}>
        <ButtonLink href="/">{copy.site.goHome}</ButtonLink>
      </Message>
    </AppShell>
  );
}
