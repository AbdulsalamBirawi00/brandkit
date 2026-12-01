"use client";

import type { ColorModePreference } from "@brandkit/core";
import { BrandNavigation, useBrand } from "@brandkit/react";
import { BrandButton } from "@brandkit/ui";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type FormEvent } from "react";

import { getCopy } from "@/lib/copy";

import { NAV_ICONS } from "./icons";

/** The active brand's strings, for client components. */
export function useCopy() {
  return getCopy(useBrand().brand.locale?.lang);
}

/** The tenant's navigation (already filtered by its features) with Next's `<Link>`. */
export function Navigation() {
  const pathname = usePathname();
  const copy = useCopy();
  return (
    <BrandNavigation
      className="main-nav"
      aria-label={copy.mainNav}
      currentPath={pathname}
      icons={NAV_ICONS}
      renderLink={({ href, ...props }) => <Link href={href} {...props} />}
    />
  );
}

const MODES: ColorModePreference[] = ["light", "dark", "system"];

/** Light / dark / system. Saved in the `bk-mode` cookie, so the server renders it next time. */
export function ModeSwitch() {
  const { mode, setMode, supportsDarkMode } = useBrand();
  const copy = useCopy();
  if (!supportsDarkMode) return null;
  return (
    <div
      role="group"
      aria-label={copy.colorMode}
      className="border-border inline-flex overflow-hidden rounded-md border text-sm"
    >
      {MODES.map((value) => (
        <button
          key={value}
          type="button"
          aria-pressed={value === mode}
          onClick={() => setMode(value)}
          className="aria-pressed:bg-primary aria-pressed:text-on-primary hover:bg-muted px-3 py-1.5"
        >
          {copy[value]}
        </button>
      ))}
    </div>
  );
}

const inputClass =
  "border-border bg-background text-foreground w-full rounded-md border px-3 py-2 focus-visible:outline-primary";

/** The tenant's sign-in form. The form and its logic belong to the host app, not BrandKit. */
export function LoginForm() {
  const { brand } = useBrand();
  const copy = useCopy();
  return (
    <form
      aria-label={`${copy.signIn}: ${brand.company.name}`}
      className="grid w-full gap-3 text-start"
      onSubmit={(event) => event.preventDefault()}
    >
      <label className="grid gap-1">
        {copy.email}
        <input className={inputClass} type="email" autoComplete="username" required />
      </label>
      <label className="grid gap-1">
        {copy.password}
        <input className={inputClass} type="password" autoComplete="current-password" required />
      </label>
      <BrandButton type="submit" fullWidth>
        {copy.signIn}
      </BrandButton>
    </form>
  );
}

/** Demo transfer form: it only shows a notice. A real app posts to its API. */
export function PaymentForm({ currency }: { currency: string }) {
  const copy = useCopy();
  const [submitted, setSubmitted] = useState(false);
  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    setSubmitted(true);
  };
  return (
    <form aria-label={copy.sendMoney} className="grid gap-4" onSubmit={onSubmit}>
      <label className="grid gap-1">
        {copy.recipient}
        <input className={inputClass} name="recipient" autoComplete="off" required />
      </label>
      <label className="grid gap-1">
        {`${copy.amount} (${currency})`}
        <input
          className={inputClass}
          name="amount"
          type="number"
          inputMode="decimal"
          min="0.01"
          step="0.01"
          required
        />
      </label>
      <label className="grid gap-1">
        {copy.note}
        <input className={inputClass} name="note" autoComplete="off" />
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <BrandButton type="submit">{copy.review}</BrandButton>
        <p role="status" className="text-muted-foreground m-0 text-sm">
          {submitted ? copy.demoNotice : ""}
        </p>
      </div>
    </form>
  );
}

/** A card's status and its freeze toggle (local state only in the demo). */
export function CardControls({
  initiallyFrozen,
  label,
}: {
  initiallyFrozen: boolean;
  label: string;
}) {
  const copy = useCopy();
  const [frozen, setFrozen] = useState(initiallyFrozen);
  return (
    <div className="flex items-center justify-between gap-3">
      <span
        className={`rounded-full px-2.5 py-0.5 text-sm font-medium ${frozen ? "bg-muted text-muted-foreground" : "bg-success text-on-success"}`}
      >
        {frozen ? copy.frozen : copy.active}
      </span>
      <BrandButton
        variant="outline"
        size="sm"
        aria-pressed={frozen}
        onClick={() => setFrozen(!frozen)}
      >
        {copy.freeze}
        <span className="sr-only"> {label}</span>
      </BrandButton>
    </div>
  );
}
