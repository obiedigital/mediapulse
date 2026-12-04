import { lazy, Suspense } from "react";

export default function dynamic<P extends object>(loader: () => Promise<any>, opts: { loading?: () => React.ReactNode; ssr?: boolean } = {}) {
  const L = lazy(async () => {
    const m = await loader();
    return { default: m.default ?? m };
  });
  return function Dynamic(props: P) {
    return <Suspense fallback={opts.loading ? opts.loading() : null}><L {...(props as any)} /></Suspense>;
  };
}
