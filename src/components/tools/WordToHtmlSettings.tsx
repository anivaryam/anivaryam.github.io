import type { Dispatch, MouseEventHandler, SetStateAction } from "react";
import { AlertTriangle, ChevronDown, FileText, Image, Layers2, Link, RotateCcw } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import type { FeatureFlags, OutputMode } from "@/lib/word-to-html/converter";
import { resolveFeatures } from "@/lib/word-to-html/mode-processor";
import { WordToHtmlAction } from "./WordToHtmlAction";

type ToggleFeature = Exclude<keyof FeatureFlags, "customSpacer" | "imageLibrary" | "draftImageFingerprints">;

interface WordToHtmlSettingsProps {
  mode: OutputMode;
  features: FeatureFlags;
  onChange: Dispatch<SetStateAction<FeatureFlags>>;
  onReset: () => void;
  sanitizeSpacer: boolean;
  onSanitizeSpacer: (value: boolean) => void;
  spacerWarnings: string[];
  spacerStatus: { sanitizerChanged: boolean; usesDefault: boolean };
  imageLibraryEnabled: boolean;
  onImageLibraryEnabled: (value: boolean) => void;
  imageCount: number;
  onOpenLibrary: MouseEventHandler<HTMLButtonElement>;
}

export function WordToHtmlSettings({
  mode, features, onChange, onReset, sanitizeSpacer, onSanitizeSpacer,
  spacerWarnings, spacerStatus, imageLibraryEnabled, onImageLibraryEnabled,
  imageCount, onOpenLibrary,
}: WordToHtmlSettingsProps) {
  const resolved = resolveFeatures(mode, features);
  const field = (flag: ToggleFeature, label: string, nested = false) => (
    <label className={`w2h-setting-row${nested ? " w2h-setting-nested" : ""}`} key={flag}>
      <span>{label}</span>
      <Checkbox
        className="w2h-toggle"
        aria-label={label}
        data-feature={flag}
        checked={resolved[flag]}
        onCheckedChange={checked => onChange(previous => ({ ...previous, [flag]: checked === true }))}
      />
    </label>
  );

  return (
    <div className="w2h-settings">
      <div className="w2h-settings-mode">
        <span>{mode === "regular" ? "Regular" : mode === "blogs" ? "Blogs" : "Shoppables"}</span>
        <WordToHtmlAction title="Reset mode defaults" onClick={onReset}><RotateCcw /></WordToHtmlAction>
      </div>
      <div className="w2h-settings-body" data-lenisignore>
        <Collapsible defaultOpen className="w2h-setting-group">
          <CollapsibleTrigger className="w2h-setting-heading">
            <span><FileText />Structure &amp; headings</span><ChevronDown />
          </CollapsibleTrigger>
          <CollapsibleContent className="w2h-setting-fields">
            {field("headingStrong", "Heading Strong Tags")}
            {mode === "blogs" && <>
              {field("keyTakeaways", "Key Takeaways Formatting")}
              {field("h1Removal", "Remove article title after Key Takeaways")}
            </>}
            {field("olHeaderConversion", "OL Header Conversion")}
            {mode === "shoppables" && field("tablesToLists", "Convert Tables to Lists")}
          </CollapsibleContent>
        </Collapsible>
        <Collapsible className="w2h-setting-group">
          <CollapsibleTrigger className="w2h-setting-heading">
            <span><Layers2 />Spacing &amp; layout</span><ChevronDown />
          </CollapsibleTrigger>
          <CollapsibleContent className="w2h-setting-fields">
            {field("spacing", "Spacing Rules")}
            {mode !== "regular" && field("paragraphSpacing", "Paragraph Spacing")}
            {mode === "shoppables" && <>
              {field("brBeforeReadMore", "Add BR Before Read More")}
              {field("brBeforeSources", "Add BR Before Sources")}
            </>}
            {(resolved.spacing || resolved.paragraphSpacing) && (
              <div className="w2h-spacer">
                <div className="w2h-label-row">
                  <label htmlFor="w2h-custom-spacer">Custom Spacer</label>
                  <WordToHtmlAction
                    title="Reset to the default spacer"
                    disabled={!features.customSpacer?.trim()}
                    onClick={() => onChange(previous => ({ ...previous, customSpacer: "" }))}
                  ><RotateCcw /></WordToHtmlAction>
                </div>
                <input
                  id="w2h-custom-spacer"
                  className="w2h-field font-mono"
                  aria-label="Custom Spacer"
                  value={features.customSpacer ?? ""}
                  onChange={event => onChange(previous => ({ ...previous, customSpacer: event.target.value }))}
                  placeholder={'<div style="height:10px;"></div>'}
                  spellCheck={false}
                  data-lenisignore
                />
                <p className="w2h-note">Leave empty for <code>&lt;p&gt;&amp;nbsp;&lt;/p&gt;</code>. Use one HTML element.</p>
                <label className="w2h-setting-row">
                  <span>Sanitize the spacer markup</span>
                  <Checkbox className="w2h-toggle" checked={sanitizeSpacer} onCheckedChange={checked => onSanitizeSpacer(checked === true)} />
                </label>
                <p className="w2h-note">
                  {sanitizeSpacer
                    ? "The markup is sanitised before it is used."
                    : "The markup is inserted verbatim and is not sanitised. It is copied into the published HTML."}
                </p>
                <p className="w2h-note">Previews always remove executable markup; copied HTML follows this setting.</p>
                {spacerWarnings.length > 0 && (
                  <div role="alert" className="w2h-warning">
                    <AlertTriangle />
                    <div>
                      <p>Warning: this spacer markup can run code when the published HTML is rendered.{sanitizeSpacer ? "" : " It is inserted verbatim and is not sanitised."}</p>
                      <ul>{spacerWarnings.map(warning => <li key={warning}>{warning}</li>)}</ul>
                    </div>
                  </div>
                )}
                {spacerStatus.sanitizerChanged && <p className="w2h-note">The sanitizer changed the markup, so a different spacer is used than the one you entered.</p>}
                {spacerStatus.usesDefault && <p className="w2h-note">The markup is not a single element, so the default spacer is used.</p>}
              </div>
            )}
          </CollapsibleContent>
        </Collapsible>
        <Collapsible className="w2h-setting-group">
          <CollapsibleTrigger className="w2h-setting-heading">
            <span><Link />Links &amp; references</span><ChevronDown />
          </CollapsibleTrigger>
          <CollapsibleContent className="w2h-setting-fields">
            {field("linkAttributes", "Link Attributes")}
            {field("relativePaths", "Relative Paths")}
            {mode !== "regular" && <>
              {field("wrapLinksStrongUnderline", "Wrap Links Strong & Underline")}
              {field("sourcesNormalize", "Normalize Sources")}
              {resolved.sourcesNormalize && field("sourcesItalic", "Sources Italic", true)}
              {field("removeSourcesLinks", "Remove Links in Sources")}
              {field("disclaimerNormalize", "Normalize Disclaimer")}
            </>}
          </CollapsibleContent>
        </Collapsible>
        {mode === "blogs" && <div className="w2h-library-setting">
          <label className="w2h-setting-row">
            <span><Image />Image Library (Shopify)</span>
            <Checkbox className="w2h-toggle" checked={imageLibraryEnabled} onCheckedChange={checked => onImageLibraryEnabled(checked === true)} />
          </label>
          {imageLibraryEnabled && <div className="w2h-label-row">
            <span className="w2h-note">{imageCount} saved {imageCount === 1 ? "image" : "images"}</span>
            <WordToHtmlAction title="Manage image library" onClick={onOpenLibrary}><Image /></WordToHtmlAction>
          </div>}
        </div>}
      </div>
    </div>
  );
}
