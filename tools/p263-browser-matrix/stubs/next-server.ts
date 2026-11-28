export const cookies = async () => ({ get: () => undefined, set: () => {}, delete: () => {} });
export const headers = async () => new Headers();
export class NextRequest extends Request {}
export const NextResponse = { json: (b: unknown) => new Response(JSON.stringify(b)), next: () => new Response(), redirect: () => new Response() };
export default {};
