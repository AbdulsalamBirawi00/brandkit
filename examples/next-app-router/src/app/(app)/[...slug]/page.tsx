/** Placeholder for the brands' navigation targets (/payments/send, /cards, …). */
export async function generateMetadata({ params }: { params: Promise<{ slug: string[] }> }) {
  const { slug } = await params;
  return { title: slug.join(" / ") };
}

export default async function PlaceholderPage({ params }: { params: Promise<{ slug: string[] }> }) {
  const { slug } = await params;
  return (
    <section className="card">
      <h2>/{slug.join("/")}</h2>
      <p>A page from this brand&apos;s navigation. The active link is marked with aria-current.</p>
    </section>
  );
}
