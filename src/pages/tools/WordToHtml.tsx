import { SEO } from "@/components/SEO";
import { Layout } from "@/components/layout/Layout";
import { WordToHtmlConverter } from "@/components/tools/WordToHtmlConverter";

export default function WordToHtml() {
  return (
    <Layout>
      <div className="w2h-page w2h-surface">
        <SEO
          title="Word to HTML Converter - Clean HTML Online"
          description="Convert Word documents to clean, semantic HTML code. Free online Word to HTML converter with blog and shoppable modes. No signup required."
          canonical="https://anivaryam.github.io/tools/word-to-html"
          breadcrumbs={[
            { name: "Home", url: "https://anivaryam.github.io/" },
            { name: "Tools", url: "https://anivaryam.github.io/tools" },
            { name: "Word to HTML", url: "https://anivaryam.github.io/tools/word-to-html" },
          ]}
          structuredData={{
            type: "SoftwareApplication",
            applicationCategory: "DeveloperApplication",
            operatingSystem: "Web Browser",
            offers: {
              price: "0",
              priceCurrency: "USD",
            },
          }}
        />
        <WordToHtmlConverter />
      </div>
    </Layout>
  );
}
