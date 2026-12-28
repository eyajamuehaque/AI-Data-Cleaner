/**
 * SVG metadata scanning and cleaning. SVG is XML text, so it is processed
 * with DOMParser/XMLSerializer (main thread only — not available in workers).
 *
 * The SVG is never inserted into the page DOM; previews use <img>, which
 * does not execute scripts inside SVG files.
 */
import type { MetadataField } from "@/types/metadata";
import { aiToolMention, clip, flattenXmp, xmpCategory } from "../payload-parsers";
import { emptyScan, type ContainerScan } from "./types";

const EDITOR_NS = [
  "http://sodipodi.sourceforge.net/DTD/sodipodi-0.dtd",
  "http://www.inkscape.org/namespaces/inkscape",
  "http://ns.adobe.com/AdobeIllustrator/10.0/",
  "http://ns.adobe.com/AdobeSVGViewerExtensions/3.0/",
  "http://ns.adobe.com/Extensibility/1.0/",
  "http://ns.adobe.com/Flows/1.0/",
  "http://ns.adobe.com/ImageReplacement/1.0/",
  "http://ns.adobe.com/GenericCustomNamespace/1.0/",
  "http://ns.adobe.com/XPath/1.0/",
  "http://ns.adobe.com/SaveForWeb/1.0/",
  "http://www.bohemiancoding.com/sketch/ns",
  "http://www.serif.com/",
  "http://www.figma.com/figma/ns",
];
const METADATA_NS = [
  "http://www.w3.org/1999/02/22-rdf-syntax-ns#",
  "http://purl.org/dc/elements/1.1/",
  "http://creativecommons.org/ns#",
  "http://web.resource.org/cc/",
  "adobe:ns:meta/",
];

export interface SvgScan extends ContainerScan {
  fields: MetadataField[];
  embeddedRasters: number;
}

function parse(text: string): Document {
  const doc = new DOMParser().parseFromString(text, "image/svg+xml");
  if (doc.getElementsByTagName("parsererror").length || doc.documentElement.nodeName.toLowerCase() !== "svg") {
    throw new Error("The SVG file is not well-formed XML and cannot be processed safely.");
  }
  return doc;
}

function comments(doc: Document): Comment[] {
  const out: Comment[] = [];
  const walker = doc.createTreeWalker(doc, NodeFilter.SHOW_COMMENT);
  while (walker.nextNode()) out.push(walker.currentNode as Comment);
  return out;
}

function isEditorNode(el: Element): boolean {
  return !!el.namespaceURI && EDITOR_NS.includes(el.namespaceURI);
}

function editorAttributes(el: Element): Attr[] {
  return Array.from(el.attributes).filter(
    (a) =>
      (a.namespaceURI && (EDITOR_NS.includes(a.namespaceURI) || METADATA_NS.includes(a.namespaceURI))) ||
      (a.name.startsWith("xmlns:") && (EDITOR_NS.includes(a.value) || METADATA_NS.includes(a.value))),
  );
}

export function scanSvg(text: string): SvgScan {
  const base = emptyScan("svg", ["xmp", "comment", "other"]);
  const scan: SvgScan = { ...base, fields: [], embeddedRasters: 0, hasAlpha: true };
  const doc = parse(text);
  const root = doc.documentElement;
  const vb = root.getAttribute("viewBox")?.split(/[\s,]+/).map(Number);
  const w = parseFloat(root.getAttribute("width") ?? "");
  const h = parseFloat(root.getAttribute("height") ?? "");
  scan.width = Number.isFinite(w) ? w : vb?.[2];
  scan.height = Number.isFinite(h) ? h : vb?.[3];

  for (const m of Array.from(doc.getElementsByTagNameNS("*", "metadata"))) {
    const xml = new XMLSerializer().serializeToString(m);
    scan.xmp.push(xml);
    scan.elements.push({ id: `meta${scan.elements.length}`, label: "<metadata> block (RDF/XMP)", kind: "xmp", start: 0, end: xml.length });
    for (const { key, values } of flattenXmp(xml)) {
      const [prefix, local = prefix] = key.split(":");
      scan.fields.push({ key: `svg:${key}`, label: local, value: clip(values.join(", ")), category: xmpCategory(prefix, local), source: "SVG" });
    }
  }
  for (const c of comments(doc)) {
    const t = c.data.trim();
    scan.comments.push(t);
    scan.elements.push({ id: `com${scan.elements.length}`, label: "XML comment", kind: "comment", start: 0, end: t.length });
    const gen = t.match(/Generator:\s*([^\n]+)/i);
    if (gen) scan.fields.push({ key: "svg:generator", label: "Generator", value: clip(gen[1]), category: "software", source: "SVG" });
  }
  let editorNodes = 0;
  let editorAttrs = 0;
  for (const el of Array.from(doc.getElementsByTagName("*"))) {
    if (isEditorNode(el)) editorNodes++;
    for (const a of editorAttributes(el)) {
      if (a.name.startsWith("xmlns:")) continue;
      editorAttrs++;
      const local = a.localName.toLowerCase();
      if (local === "docname" || local === "export-filename" || local === "export-xdpi" || local === "version") {
        scan.fields.push({
          key: `svg:${a.name}`,
          label: a.name,
          value: clip(a.value),
          category: local === "version" ? "software" : local === "export-xdpi" ? "technical" : "personal",
          source: "SVG",
        });
      }
    }
    const href = el.getAttribute("href") ?? el.getAttributeNS("http://www.w3.org/1999/xlink", "href");
    if (href && /^data:image\/(jpeg|jpg|png|webp|gif|tiff|heic|avif)/i.test(href)) scan.embeddedRasters++;
  }
  if (editorNodes || editorAttrs) {
    scan.elements.push({
      id: "editor",
      label: `Editor-specific data (${editorNodes} elements, ${editorAttrs} attributes)`,
      kind: "other",
      start: 0,
      end: 0,
    });
  }
  if (scan.embeddedRasters) {
    scan.warnings.push(
      `${scan.embeddedRasters} embedded raster image(s) found inside the SVG. Metadata inside embedded rasters is not inspected or removed.`,
    );
  }
  for (const f of scan.fields) {
    const tool = aiToolMention(f.value);
    if (tool && f.category === "software") scan.warnings.push(`SVG ${f.label} names an AI tool: "${tool}".`);
  }
  scan.complete = true;
  return scan;
}

export function stripSvg(text: string, remove: { xmp: boolean; comment: boolean; other: boolean }): string {
  const doc = parse(text);
  if (remove.xmp) {
    for (const m of Array.from(doc.getElementsByTagNameNS("*", "metadata"))) m.remove();
  }
  if (remove.comment) for (const c of comments(doc)) c.remove();
  if (remove.other) {
    for (const el of Array.from(doc.getElementsByTagName("*"))) {
      if (isEditorNode(el)) {
        el.remove();
        continue;
      }
      for (const a of editorAttributes(el)) {
        const ns = a.name.startsWith("xmlns:") ? a.value : a.namespaceURI;
        // RDF/Dublin Core attributes belong to <metadata>; only drop them when metadata goes too.
        if (ns && METADATA_NS.includes(ns) && !remove.xmp) continue;
        el.removeAttributeNode(a);
      }
    }
    // Drop now-unused namespace declarations on the root.
    const root = doc.documentElement;
    for (const a of Array.from(root.attributes)) {
      if (a.name.startsWith("xmlns:") && (EDITOR_NS.includes(a.value) || (remove.xmp && METADATA_NS.includes(a.value)))) {
        root.removeAttribute(a.name);
      }
    }
  }
  return new XMLSerializer().serializeToString(doc);
}
