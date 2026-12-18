import { describe, it, expect, vi, afterEach } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { settle } from "@/test/settle";
import type { ContactFormData } from "../contact-form";

const envState = vi.hoisted(() => ({ mobile: true }));

vi.mock("@/hooks/use-is-mobile", () => ({
  useIsMobile: () => envState.mobile,
}));

import { ContactForm } from "../contact-form";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function stubCustomFieldDefinitions() {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({
      ok: true,
      status: 200,
      statusText: "OK",
      json: async () => [],
      text: async () => "[]",
    })),
  );
}

describe("ContactForm Phone-First Quick-Add mode", () => {
  it("opens in 3-field quick mode on phones, auto-fills WhatsApp from phone, and submits cleanly", async () => {
    envState.mobile = true;
    stubCustomFieldDefinitions();
    const submitted: ContactFormData[] = [];

    render(
      <ContactForm
        businessId="biz_1"
        onCancel={() => {}}
        onSubmit={async (data) => {
          submitted.push(data);
          return true;
        }}
      />,
    );

    expect(screen.getByTestId("contact-form-quick-mode")).toBeInTheDocument();
    expect(screen.queryByText("Address")).toBeNull();

    fireEvent.change(screen.getByLabelText(/Name \*/i), { target: { value: "Devon" } });
    fireEvent.change(screen.getByLabelText(/Phone \/ WhatsApp/i), { target: { value: "+1 868 555 0199" } });
    fireEvent.change(screen.getByLabelText(/Email/i), { target: { value: "devon@example.com" } });
    fireEvent.change(screen.getByLabelText(/Quick Note/i), { target: { value: "Walk-in Saturday" } });

    fireEvent.click(screen.getByRole("button", { name: "Add Contact" }));

    await waitFor(() => {
      expect(submitted).toHaveLength(1);
    });
    expect(submitted[0]).toMatchObject({
      firstName: "Devon",
      phone: "+1 868 555 0199",
      whatsappNumber: "+1 868 555 0199",
      email: "devon@example.com",
      initialNote: "Walk-in Saturday",
    });
  });

  it("expands to full form via 'More details' without losing already typed fields", async () => {
    envState.mobile = true;
    stubCustomFieldDefinitions();

    render(<ContactForm businessId="biz_1" onCancel={() => {}} onSubmit={async () => true} />);
    await settle();

    fireEvent.change(screen.getByLabelText(/Name \*/i), { target: { value: "Keisha" } });
    fireEvent.click(screen.getByTestId("contact-form-more-details"));

    expect(screen.queryByTestId("contact-form-quick-mode")).toBeNull();
    expect(screen.getByText("Address")).toBeInTheDocument();
    expect((screen.getByLabelText(/First Name \*/i) as HTMLInputElement).value).toBe("Keisha");

    // Can switch back to Quick mode via header pill
    fireEvent.click(screen.getByTestId("contact-form-mode-quick"));
    expect(screen.getByTestId("contact-form-quick-mode")).toBeInTheDocument();
  });

  it("never collapses an Edit Contact form into quick mode even on phones", async () => {
    envState.mobile = true;
    stubCustomFieldDefinitions();

    render(
      <ContactForm
        businessId="biz_1"
        initialValues={{ firstName: "Maya", lastName: "Singh" }}
        onCancel={() => {}}
        onSubmit={async () => true}
      />,
    );
    await settle();

    expect(screen.getByText("Edit Contact")).toBeInTheDocument();
    expect(screen.queryByTestId("contact-form-quick-mode")).toBeNull();
    expect(screen.queryByTestId("contact-form-mode-quick")).toBeNull();
  });
});
