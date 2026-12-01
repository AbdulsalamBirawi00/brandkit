import { BrandLoginShell } from "@brandkit/ui";

import { Controls, LoginForm } from "@/components/client";

export const metadata = { title: "Sign in" };

export default function LoginPage() {
  return (
    <div className="login-page">
      <div className="controls">
        <Controls backLink />
      </div>
      <BrandLoginShell>
        {/* The sign-in form and its logic belong to the host app. */}
        <LoginForm />
      </BrandLoginShell>
    </div>
  );
}
