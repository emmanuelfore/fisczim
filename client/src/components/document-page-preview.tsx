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

type Props = { fileName: string; title: string; bounded?: boolean };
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
}: Props & { url: string | null }) {
  const [expanded, setExpanded] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [page, setPage] = useState(1);
  const [error, setError] = useState(false);
  const [ready, setReady] = useState(false);
  useLayoutEffect(() => {
    const el = host.current;
    if (!el || bounded) return;
    const fit = () => {
      const top = Math.max(0, el.getBoundingClientRect().top);
      el.style.height =
        Math.max(100, Math.floor(window.innerHeight - top - 24)) + "px";
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(el);
    observer.observe(document.body);
    window.addEventListener("resize", fit);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", fit);
    };
  }, [bounded, ready]);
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
  }, [doc, page, expanded]);
  const sheet = (
    <div className="flex h-full min-h-0 w-full flex-col items-center gap-2">
      <div className="flex shrink-0 items-center gap-2">
        {url && (
          <Button asChild size="sm">
            <a href={url} download={fileName}>
              Download PDF
            </a>
          </Button>
        )}
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => {
            if (expanded) dialog.current?.close();
            else {
              dialog.current?.showModal();
              setExpanded(true);
            }
          }}
        >
          {expanded ? "Exit full screen" : "Expand"}
        </Button>
      </div>
      <div className="flex min-h-0 w-full flex-1 items-center justify-center">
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
              <p role="status" className="text-sm text-slate-500">
                Preparing preview…
              </p>
            )}
            <canvas
              key={page}
              ref={canvas}
              role="img"
              aria-label={title + " page " + page}
              className="block h-auto max-h-full w-auto max-w-full bg-white shadow-md ring-1 ring-slate-200"
              style={{ display: ready ? "block" : "none" }}
            />
          </>
        )}
      </div>
      {doc && doc.numPages > 1 && (
        <div className="flex shrink-0 items-center gap-2 text-sm">
          <Button
            size="sm"
            type="button"
            variant="outline"
            disabled={page === 1}
            onClick={() => setPage(page - 1)}
          >
            Previous
          </Button>
          <span aria-live="polite">
            {page} / {doc.numPages}
          </span>
          <Button
            size="sm"
            type="button"
            variant="outline"
            disabled={page === doc.numPages}
            onClick={() => setPage(page + 1)}
          >
            Next
          </Button>
        </div>
      )}
    </div>
  );

  return (
    <>
      <div ref={host} className="h-full min-h-0 w-full" aria-label={title}>
        {!expanded && sheet}
      </div>
      <dialog
        ref={dialog}
        aria-label={title}
        onClose={() => setExpanded(false)}
        className="fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none overflow-hidden bg-slate-100 p-3 text-slate-900"
      >
        {expanded && sheet}
      </dialog>
    </>
  );
}
