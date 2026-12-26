"use client";

import { X } from "lucide-react";
import { type ReactNode, useRef } from "react";
import { copy } from "@/content/copy";
import { Button } from "./button";
import styles from "./drawer.module.css";

/** A sheet of paper that slides up over the screen, opened by a plain link. */
export function Drawer({ label, children }: { label: string; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <>
      <Button tone="bare" className="w-full" onClick={() => dialog.current?.showModal()}>
        {label}
      </Button>
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: Escape already closes a dialog */}
      <dialog
        ref={dialog}
        aria-label={label}
        className={`${styles.drawer} ground-paper`}
        onClick={(event) => {
          if (event.target === event.currentTarget) event.currentTarget.close();
        }}
      >
        <div className={styles.sheet}>
          <div className="mb-5 flex items-center justify-between">
            <h2 className="headline text-3xl">{label}</h2>
            <button
              type="button"
              onClick={() => dialog.current?.close()}
              className="-mr-2 grid size-12 place-items-center"
            >
              <X aria-hidden="true" />
              <span className="sr-only">{copy.site.nav.close}</span>
            </button>
          </div>
          {children}
        </div>
      </dialog>
    </>
  );
}
