export const useRouter = () => ({ push(to: string) { ((window as any).H ??= { pushes: [] }).pushes ??= []; (window as any).H.pushes.push(to); }, replace() {}, back() {}, forward() {}, refresh() {}, prefetch() {} });
export const usePathname = () => (new URLSearchParams(location.search).get("path") ?? "/app/harness");
export const useSearchParams = () => new URLSearchParams();
export const useParams = () => ({});
export const redirect = () => {};
export const notFound = () => {};
