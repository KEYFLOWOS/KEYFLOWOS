/**
 * P305d (zod 3 -> 4): the contact form's validation still reaches the screen.
 *
 * The form validates through @hookform/resolvers' zodResolver. A resolver that
 * reads zod 3's `error.errors` would get nothing from a zod 4 error (the list
 * is `error.issues`), so the form would either throw on submit or send a
 * contact with no first name and a malformed email. This renders the real
 * form, submits it with no first name and a bad email, and checks each field's
 * own message is shown and nothing is sent.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, waitFor } from "@testing-library/react";
import { ContactForm } from "../contact-form";
import { setStoredBusinessId } from "@/lib/workspace";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), forward: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/app/crm/pipeline",
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({}),
}));
vi.mock("sonner", () => ({
  toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), message: vi.fn(), warning: vi.fn(), info: vi.fn(), loading: vi.fn(), dismiss: vi.fn() }),
  Toaster: () => null,
}));

beforeEach(() => {
  setStoredBusinessId("biz_selected");
  // The form reads the business's custom field definitions; there are none here.
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify([]), { status: 200, headers: { "Content-Type": "application/json" } })));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("P305d: contact form validation under zod 4", () => {
  it("no first name and a bad email show their own messages and nothing is sent", async () => {
    const onSubmit = vi.fn();
    render(<ContactForm onSubmit={onSubmit} onCancel={vi.fn()} businessId="biz_selected" />);
    fireEvent.change(document.getElementById("contact-form-email") as HTMLInputElement, { target: { value: "not-an-email" } });
    fireEvent.submit(document.getElementById("contact-form-firstName")!.closest("form")!);
    expect(await screen.findByText("First name is required")).toBeTruthy();
    expect(screen.getByText("Invalid email")).toBeTruthy();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("a first name and a good email submit", async () => {
    const onSubmit = vi.fn(async (_data: unknown) => true);
    render(<ContactForm onSubmit={onSubmit} onCancel={vi.fn()} businessId="biz_selected" />);
    fireEvent.change(document.getElementById("contact-form-firstName") as HTMLInputElement, { target: { value: "Grace" } });
    fireEvent.change(document.getElementById("contact-form-email") as HTMLInputElement, { target: { value: "grace@example.com" } });
    fireEvent.submit(document.getElementById("contact-form-firstName")!.closest("form")!);
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit.mock.calls[0][0]).toMatchObject({ firstName: "Grace", email: "grace@example.com" });
  });
});
