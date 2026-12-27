"use client";

import { Download } from "lucide-react";
import { useState } from "react";
import { copy } from "@/content/copy";
import { download } from "@/lib/download";
import { proofOf } from "@/lib/party/proof";
import { type Slip, slips } from "@/lib/party/slips";
import type { Party } from "@/lib/party/types";
import { Button } from "../button";

const words = copy.guest.spray;

/** Lets a guest keep their own signed total, so nobody's register has to be believed. */
export function ProofButton({
  party,
  slip,
  tone,
}: {
  party: Party;
  slip: Slip;
  tone: "line" | "bare";
}) {
  const [failed, setFailed] = useState(false);
  const save = async () => {
    setFailed(false);
    try {
      // The slip on the screen may be older than the last note.
      const latest = slips.find(slip.code, slip.seat) ?? slip;
      const proof = await proofOf(latest, party.contract, window.location.origin);
      const name = `largesse-${party.code}-my-signed-total.json`;
      download(name, "application/json", JSON.stringify(proof, null, 2));
    } catch (error) {
      console.error("The signed total couldn't be saved", error);
      setFailed(true);
    }
  };
  return (
    <div>
      <Button tone={tone} className="w-full" onClick={save}>
        <Download aria-hidden="true" className="size-5" />
        {words.proof}
      </Button>
      <p className="mt-2">{words.proofHint}</p>
      {failed ? (
        <p role="alert" className="mt-2 font-[620] text-bad">
          {words.proofFailed}
        </p>
      ) : null}
    </div>
  );
}
