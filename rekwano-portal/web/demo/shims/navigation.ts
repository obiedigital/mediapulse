import { navigate, usePath } from "../router";

const router = { push: navigate, replace: navigate, back: () => history.back(), refresh: () => {}, prefetch: () => {} };
export const useRouter = () => router;
export const usePathname = () => usePath();
export function useParams<T = Record<string, string>>(): T {
  const p = usePath();
  const m = p.match(/^\/agents\/([^/]+)$/);
  return (m ? { id: m[1] } : {}) as T;
}
export const useSearchParams = () => new URLSearchParams();
