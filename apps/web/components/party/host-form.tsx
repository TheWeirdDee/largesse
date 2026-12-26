"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { copy } from "@/content/copy";
import { checkCanReceive, isAccountAddress } from "@/lib/address";
import { DOLLAR } from "@/lib/network";
import { isPreview, loadClient } from "@/lib/party/client";
import { Button } from "../button";
import { Field } from "../field";

type AddressState = "unknown" | "checking" | "invalid" | "ready" | "cannot-receive" | "unreachable";

/** A testnet account from the project's own checks. It already accepts the party dollar. */
const TEST_CELEBRANT = "GCSSDRJTPSLYXWY4PYMNKMPBO3JOZPB6PGYMUJXOQ7CA42X3E66MUW4K";

const words = copy.createParty;

export function HostForm() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [celebrantName, setCelebrantName] = useState("");
  const [address, setAddress] = useState("");
  const [hostName, setHostName] = useState("");
  const [date, setDate] = useState("");
  const [addressState, setAddressState] = useState<AddressState>("unknown");
  const [tried, setTried] = useState(false);
  const [creating, setCreating] = useState(false);
  const [failed, setFailed] = useState(false);
  const [copied, setCopied] = useState(false);

  const missing = (value: string) => (tried && value.trim() === "" ? words.required : null);

  const check = async (value: string): Promise<AddressState> => {
    const trimmed = value.trim();
    if (!isAccountAddress(trimmed)) {
      setAddressState("invalid");
      return "invalid";
    }
    setAddressState("checking");
    const result = await checkCanReceive(trimmed);
    setAddressState(result);
    return result;
  };

  const submit = async () => {
    setTried(true);
    setFailed(false);
    if ([name, celebrantName, hostName, address].some((value) => value.trim() === "")) return;
    if (addressState !== "ready" && (await check(address)) !== "ready") return;
    setCreating(true);
    try {
      const client = await loadClient();
      if (!client) throw new Error("No party server");
      const code = await client.createParty({
        name: name.trim(),
        celebrantName: celebrantName.trim(),
        celebrantAddress: address.trim(),
        hostName: hostName.trim(),
        date: date || null,
      });
      router.push(`/host/${code}`);
    } catch (error) {
      console.error("The party wasn't created", error);
      setFailed(true);
      setCreating(false);
    }
  };

  const addressError =
    addressState === "invalid"
      ? words.addressInvalid
      : addressState === "cannot-receive"
        ? words.cannotReceive
        : addressState === "unreachable"
          ? words.checkFailed
          : missing(address);

  return (
    <form
      noValidate
      className="space-y-7"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <Field
        label={words.partyName}
        value={name}
        maxLength={48}
        placeholder={words.partyNamePlaceholder}
        onChange={(event) => setName(event.target.value)}
        error={missing(name)}
      />
      <Field
        label={words.celebrantName}
        hint={words.celebrantNameHint}
        value={celebrantName}
        maxLength={32}
        onChange={(event) => setCelebrantName(event.target.value)}
        error={missing(celebrantName)}
      />
      <Field
        label={words.celebrantAddress}
        hint={words.celebrantAddressHint}
        value={address}
        spellCheck={false}
        autoComplete="off"
        autoCapitalize="characters"
        onChange={(event) => {
          setAddress(event.target.value);
          setAddressState("unknown");
          setCopied(false);
        }}
        onBlur={() => {
          if (address.trim() !== "" && addressState === "unknown") check(address);
        }}
        error={addressError}
        className="text-base"
        after={
          <>
            {addressState === "checking" || addressState === "ready" ? (
              <p role="status" className="mt-1.5 font-semibold text-fern">
                {addressState === "checking" ? words.checking : words.canReceive}
              </p>
            ) : null}
            {addressState === "cannot-receive" ? (
              <Button
                tone="outline"
                className="mt-3"
                onClick={async () => {
                  await navigator.clipboard.writeText(words.steps(DOLLAR.code, DOLLAR.issuer));
                  setCopied(true);
                }}
              >
                {copied ? words.stepsCopied : words.copySteps}
              </Button>
            ) : null}
          </>
        }
      />
      <div className="grid gap-7 sm:grid-cols-[minmax(0,1fr)_13rem]">
        <Field
          label={words.hostName}
          value={hostName}
          maxLength={32}
          autoComplete="name"
          onChange={(event) => setHostName(event.target.value)}
          error={missing(hostName)}
        />
        <Field
          label={words.date}
          type="date"
          value={date}
          onChange={(event) => setDate(event.target.value)}
        />
      </div>
      {failed ? (
        <p role="alert" className="font-semibold text-coral-deep">
          {words.failed}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-4">
        <Button type="submit" disabled={creating || addressState === "checking"}>
          {failed ? words.retry : words.submit}
        </Button>
        {creating ? (
          <p role="status" className="font-semibold">
            {words.deploying}
          </p>
        ) : null}
        {isPreview && !creating ? (
          <button
            type="button"
            className="min-h-11 font-medium text-indigo underline underline-offset-4"
            onClick={() => {
              setName("Test party");
              setCelebrantName("Test celebrant");
              setHostName("Test host");
              setAddress(TEST_CELEBRANT);
              check(TEST_CELEBRANT);
            }}
          >
            {words.previewFill}
          </button>
        ) : null}
      </div>
    </form>
  );
}
