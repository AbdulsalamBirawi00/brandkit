import { Feature } from "@brandkit/react";
import { BrandButton, BrandCard } from "@brandkit/ui";

import { Features, TenantFacts } from "@/components/client";

export const metadata = { title: "Home" };

// A Server Component: BrandCard and BrandButton render on the server, no client JavaScript.
export default function HomePage() {
  return (
    <>
      <BrandCard as="section" heading="This tenant">
        <TenantFacts />
      </BrandCard>
      <BrandCard as="section" heading="Feature flags">
        <p>Presentation only. The server still checks every permission.</p>
        <Features />
      </BrandCard>
      <Feature name="cards">
        <BrandCard as="section" heading="Cards">
          <p>Shown only to brands with the cards feature.</p>
        </BrandCard>
      </Feature>
      <BrandCard as="section" heading="@brandkit/ui">
        <p>BrandButton and BrandCard, styled only with the brand&apos;s tokens.</p>
        <div className="row">
          <BrandButton>Primary</BrandButton>
          <BrandButton variant="secondary">Secondary</BrandButton>
          <BrandButton variant="outline">Outline</BrandButton>
          <BrandButton variant="danger">Danger</BrandButton>
        </div>
      </BrandCard>
    </>
  );
}
