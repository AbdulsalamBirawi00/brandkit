import { Feature } from "@brandkit/react";
import type { ReactNode } from "react";

import { Features, TenantFacts } from "@/components/client";

export const metadata = { title: "Home" };

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="card">
      <h2>{title}</h2>
      {children}
    </section>
  );
}

export default function HomePage() {
  return (
    <>
      <Card title="This tenant">
        <TenantFacts />
      </Card>
      <Card title="Feature flags">
        <p>Presentation only. The server still checks every permission.</p>
        <Features />
      </Card>
      <Feature name="cards">
        <Card title="Cards">
          <p>Shown only to brands with the cards feature.</p>
        </Card>
      </Feature>
      <Card title="Buttons from tokens">
        <div className="row">
          <button type="button" className="primary">
            Primary
          </button>
          <button type="button" className="secondary">
            Secondary
          </button>
        </div>
      </Card>
    </>
  );
}
