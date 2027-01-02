import { createPortal } from "react-dom";
import {
  Download,
  File,
  MoveHorizontal,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import {
  useEffect,
  useState,
  useRef,
  useLayoutEffect,
  type ComponentProps,
} from "react";
import { BlobProvider } from "@react-pdf/renderer";
import workerUrl from "pdfjs-dist/legacy/build/pdf.worker.min.mjs?worker&url";
import type { PDFDocumentProxy, RenderTask } from "pdfjs-dist";
import { Button } from "@/components/ui/button";

type Props = {
  toolbar?: HTMLDivElement | null;
  fileName: string;
  title: string;
  bounded?: boolean;
};
export function DocumentPreview({
  children,
  ...props
}: Props & { children: ComponentProps<typeof BlobProvider>["document"] }) {
  return (
    <BlobProvider document={children}>
      {({ url, error, loading }) =>
        error ? (
          <p role="alert">Could not prepare the PDF.</p>
        ) : (
          <PagePreview {...props} url={loading ? null : url} />
        )
      }
    </BlobProvider>
  );
}

export function PagePreview({
  url,
  title,
  fileName,
  bounded = false,
  toolbar,
}: Props & { url: string | null }) {
  const [fitPage, setFitPage] = useState(false);
  const viewport = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    viewport.current?.scrollTo(0, 0);
  }, [fitPage, url]);
  // In a document page the canvas sets the height. Only dialogs need an inner scroll area.
  const naturalHeight = !bounded && !fitPage;
  const host = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [page, setPage] = useState(1);
  const [error, setError] = useState(false);
  const [ready, setReady] = useState(false);
  useLayoutEffect(() => {
    const el = host.current;
    if (!el || bounded || !fitPage) return;
    const fit = () => {
      const top = Math.max(0, el.getBoundingClientRect().top);
      el.style.height =
        Math.max(100, Math.floor(window.innerHeight - top - 12)) + "px";
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(el);
    observer.observe(document.body);
    window.addEventListener("resize", fit);
    return () => {
      el.style.removeProperty("height");
      observer.disconnect();
      window.removeEventListener("resize", fit);
    };
  }, [bounded, ready, fitPage]);
  useEffect(() => {
    let stopped = false;
    let destroy: (() => void) | undefined;
    setDoc(null);
    setPage(1);
    setError(false);
    setReady(false);
    if (!url) return;
    async function load(source: string) {
      const [pdf, data] = await Promise.all([
        import("pdfjs-dist/legacy/build/pdf.mjs"),
        fetch(source).then((r) => r.arrayBuffer()),
      ]);
      if (stopped) return;
      pdf.GlobalWorkerOptions.workerSrc = workerUrl;
      const task = pdf.getDocument({
        data,
        isEvalSupported: false,
        useSystemFonts: true,
      });
      destroy = () => {
        void task.destroy();
      };
      const loaded = await task.promise;
      if (!stopped) setDoc(loaded);
    }
    load(url).catch(() => {
      if (!stopped) setError(true);
    });
    return () => {
      stopped = true;
      destroy?.();
    };
  }, [url]);
  useEffect(() => {
    if (!doc) return;
    let stopped = false,
      task: RenderTask | undefined;
    setReady(false);
    doc
      .getPage(page)
      .then(async (p) => {
        const target = canvas.current;
        if (!target || stopped) return;
        const natural = p.getViewport({ scale: 1 });
        const viewport = p.getViewport({
          scale: Math.min(3, 2200 / Math.max(natural.width, natural.height)),
        });
        target.width = Math.round(viewport.width);
        target.height = Math.round(viewport.height);
        task = p.render({ canvas: target, viewport, background: "#ffffff" });
        await task.promise;
        if (!stopped) setReady(true);
      })
      .catch(() => {
        if (!stopped) setError(true);
      });
    return () => {
      stopped = true;
      task?.cancel();
    };
  }, [doc, page]);
  useLayoutEffect(() => {
    viewport.current?.scrollTo(0, 0);
  }, [page]);
  const controls = (
    <div className="flex shrink-0 items-center gap-0.5 text-slate-700">
      {doc && doc.numPages > 1 && (
        <>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-8 w-8"
            disabled={page === 1}
            onClick={() => setPage((p) => p - 1)}
            aria-label="Previous page"
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <span className="text-xs tabular-nums" aria-live="polite">
            {page}/{doc.numPages}
          </span>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-8 w-8"
            disabled={page === doc.numPages}
            onClick={() => setPage((p) => p + 1)}
            aria-label="Next page"
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
        </>
      )}
      <Button
        variant="ghost"
        size="icon"
        type="button"
        className="h-8 w-8"
        aria-label={fitPage ? "Fit width" : "Fit page"}
        title={fitPage ? "Fit width" : "Fit page"}
        onClick={() => setFitPage((v) => !v)}
      >
        {fitPage ? (
          <MoveHorizontal className="h-4 w-4" />
        ) : (
          <File className="h-4 w-4" />
        )}
      </Button>
      {url && (
        <Button asChild variant="ghost" size="icon" className="h-8 w-8">
          <a
            download={fileName}
            href={url}
            title="Download PDF"
            aria-label="Download PDF"
          >
            <Download className="h-4 w-4" />
          </a>
        </Button>
      )}
    </div>
  );
  return (
    <div
      ref={host}
      className={
        naturalHeight ? "w-full" : "flex h-full min-h-0 w-full flex-col"
      }
      aria-label={title}
    >
      {toolbar ? (
        createPortal(controls, toolbar)
      ) : (
        <div className="flex justify-end">{controls}</div>
      )}
      <div
        ref={viewport}
        tabIndex={0}
        role="region"
        aria-label="PDF page"
        className={
          naturalHeight ? "w-full" : "min-h-0 w-full flex-1 overflow-auto"
        }
      >
        {error ? (
          <p role="alert">
            Preview unavailable.{" "}
            {url && (
              <a
                className="underline"
                href={url}
                target="_blank"
                rel="noreferrer"
              >
                Open PDF
              </a>
            )}
          </p>
        ) : (
          <>
            {!ready && (
              <p
                role="status"
                className="p-4 text-center text-sm text-slate-500"
              >
                Preparing preview…
              </p>
            )}
            <canvas
              key={page}
              ref={canvas}
              role="img"
              aria-label={title + " page " + page}
              className={
                fitPage
                  ? "mx-auto block h-auto max-h-full w-auto max-w-full bg-white shadow-sm"
                  : "mx-auto block h-auto w-full bg-white shadow-sm"
              }
              style={{ display: ready ? "block" : "none" }}
            />
          </>
        )}
      </div>
    </div>
  );
}
