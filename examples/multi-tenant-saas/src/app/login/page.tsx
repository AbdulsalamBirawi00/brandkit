import { BrandLoginShell } from "@brandkit/ui";
import Link from "next/link";

import { getBrand } from "@/brand/resolver";
import { LoginForm, ModeSwitch } from "@/components/shell";
import { getCopy } from "@/lib/copy";

export async function generateMetadata() {
  return { title: getCopy((await getBrand()).locale?.lang).signIn };
}

/** Each tenant's own login: centered, split with a photo, or minimal, from its config. */
export default async function LoginPage() {
  const copy = getCopy((await getBrand()).locale?.lang);
  return (
    <div className="login-page grid min-h-dvh grid-rows-[auto_1fr]">
      <div className="border-border flex items-center justify-between gap-4 border-b px-6 py-3">
        <Link href="/" className="text-primary text-sm font-medium underline">
          {copy.backToApp}
        </Link>
        <ModeSwitch />
      </div>
      <BrandLoginShell>
        <LoginForm />
      </BrandLoginShell>
    </div>
  );
}
