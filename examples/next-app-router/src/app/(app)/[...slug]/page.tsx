import { BrandCard } from "@brandkit/ui";

/** Placeholder for the brands' navigation targets (/payments/send, /cards, …). */
export async function generateMetadata({ params }: { params: Promise<{ slug: string[] }> }) {
  const { slug } = await params;
  return { title: slug.join(" / ") };
}

export default async function PlaceholderPage({ params }: { params: Promise<{ slug: string[] }> }) {
  const { slug } = await params;
  return (
    <BrandCard as="section" heading={`/${slug.join("/")}`}>
      <p>A page from this brand&apos;s navigation. The active link is marked with aria-current.</p>
    </BrandCard>
  );
}
