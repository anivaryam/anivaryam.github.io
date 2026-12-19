import { Layout } from "@/components/layout/Layout";
import { SEO } from "@/components/SEO";
import { ImageResizerTool } from "@/components/tools/ImageResizerTool";
import { ImageDown, Home } from "lucide-react";
import { Link } from "react-router-dom";
import guides from "@/data/imageResizerGuides.json";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";

export default function ImageResizerPage() {
  return (
    <Layout>
      <SEO
        title="Free Image Resizer Online - No Uploads"
        description="Resize images by pixels, percentage or preset. Batch export, crop previews and target KB sizes. Free, private, no uploads or signup."
        canonical="https://anivaryam.github.io/tools/image-resizer"
        breadcrumbs={[
          { name: "Home", url: "https://anivaryam.github.io/" },
          { name: "Tools", url: "https://anivaryam.github.io/tools" },
          { name: "Image Resizer", url: "https://anivaryam.github.io/tools/image-resizer" },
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
      <div className="container mx-auto px-4 py-12">
        <Breadcrumb className="mb-8">
          <BreadcrumbList>
            <BreadcrumbItem>
              <BreadcrumbLink asChild>
                <Link to="/" className="flex items-center gap-1">
                  <Home className="h-4 w-4" />
                  Home
                </Link>
              </BreadcrumbLink>
            </BreadcrumbItem>
            <BreadcrumbSeparator />
            <BreadcrumbItem>
              <BreadcrumbLink asChild>
                <Link to="/tools">Tools</Link>
              </BreadcrumbLink>
            </BreadcrumbItem>
            <BreadcrumbSeparator />
            <BreadcrumbItem>
              <BreadcrumbPage>Image Resizer</BreadcrumbPage>
            </BreadcrumbItem>
          </BreadcrumbList>
        </Breadcrumb>

        <div className="text-center mb-8">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-accent/10 text-accent-foreground text-sm font-mono mb-4">
            <ImageDown className="h-4 w-4" />
            Online Tools
          </div>
          <h1 className="text-3xl lg:text-4xl font-bold mb-4">
             Free Online Image Resizer
          </h1>
          <p className="text-muted-foreground max-w-xl mx-auto text-sm">
             Resize a photo in seconds, prepare social posts, or export every size for a client. Your images stay on your device. Free, with no signup or watermarks.
          </p>
        </div>

        <div className="max-w-4xl mx-auto">
          <ImageResizerTool />
          <section aria-label="Image resizing guides" className="mt-12 space-y-6">
            <h2 className="text-2xl font-semibold">Get the right image, faster</h2>
            <p className="text-muted-foreground text-sm">Choose an image or try the built-in sample, pick your size, check the crop preview, and resize. Download the result with its original filename.</p>
            {guides.map(guide => (
              <article key={guide.id} id={guide.id} className="scroll-mt-20 space-y-2">
                <h3 className="text-lg font-semibold">{guide.title}</h3>
                <p className="text-sm text-muted-foreground">{guide.body}</p>
              </article>
            ))}
          </section>
          <nav aria-label="Related image tools" className="mt-10 space-y-3 rounded-lg border p-5">
            <h2 className="text-lg font-semibold">Keep your image workflow moving</h2>
            <p className="text-sm text-muted-foreground">Extract pictures from a document, resize them here, or combine them into a single layout. Each tool processes images locally; choose the downloaded file in the next tool.</p>
            <div className="flex flex-wrap gap-4 text-sm">
              <Link className="text-primary underline underline-offset-4" to="/tools/image-extractor">Extract images from Word or Google Docs</Link>
              <Link className="text-primary underline underline-offset-4" to="/tools/image-tool">Compress images or create favicons</Link>
              <Link className="text-primary underline underline-offset-4" to="/tools/image-combiner">Combine images into a collage</Link>
            </div>
          </nav>
        </div>
      </div>
    </Layout>
  );
}
