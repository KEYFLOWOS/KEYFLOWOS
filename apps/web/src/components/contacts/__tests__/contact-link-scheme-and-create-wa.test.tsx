import React from "react";
import { describe, it, expect, vi, afterEach } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ContactDetail } from "@/lib/client";
import { safeHttpHref } from "@/lib/safe-url";

vi.mock("@/components/email/compose-context", () => ({
  useCompose: () => ({ open: vi.fn(), close: vi.fn(), isOpen: false }),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

import { ContactForm, type ContactFormData } from "../contact-form";
import { ContactDetailInfo } from "../contact-detail-info";
import { openContactEdit } from "../contact-edit";

type ContactRecord = NonNullable<ContactDetail["contact"]>;

const LINK_REFUSAL = "Enter the full link, starting with https://";

function jsonResponse(body: unknown): Response {
  const text = JSON.stringify(body);
  return {
    ok: true,
    status: 200,
    statusText: "OK",
    json: async () => JSON.parse(text) as unknown,
    text: async () => text,
  } as unknown as Response;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("FU-CED-LINK-SCHEME: only http:// and https:// web addresses are accepted and rendered", () => {
  it("safeHttpHref accepts http and https and refuses javascript:, data:, mailto:, tel:, ftp:, and bare handles", () => {
    expect(safeHttpHref("https://linkedin.com/in/tessa")).toBe("https://linkedin.com/in/tessa");
    expect(safeHttpHref("http://example.test/profile")).toBe("http://example.test/profile");
    expect(safeHttpHref("javascript:alert(1)")).toBeNull();
    expect(safeHttpHref("data:text/html,<script>alert(1)</script>")).toBeNull();
    expect(safeHttpHref("mailto:tessa@example.test")).toBeNull();
    expect(safeHttpHref("tel:+18685550101")).toBeNull();
    expect(safeHttpHref("ftp://example.test/file")).toBeNull();
    expect(safeHttpHref("@tessa.handle")).toBeNull();
  });

  it("refuses non-http/https schemes (javascript:, mailto:, tel:, ftp:) when a link is changed in edit mode", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse([])));
    const stored = {
      id: "c_1",
      businessId: "biz_1",
      firstName: "Tessa",
      lastName: "Quill",
      email: "tessa@example.test",
      phone: "+18685550101",
      status: "LEAD",
      tags: [],
      custom: {},
      createdAt: "2026-11-01T00:00:00.000Z",
      updatedAt: "2026-11-01T00:00:00.000Z",
    } as unknown as ContactRecord;
    const edit = openContactEdit(stored, null);
    const onSubmit = vi.fn(async () => true);

    render(
      <ContactForm
        onSubmit={onSubmit}
        onCancel={() => {}}
        initialValues={edit.initialValues}
        businessId="biz_1"
      />,
    );
    await screen.findByText("Edit Contact");

    const linkedin = document.getElementById("contact-form-linkedinUrl") as HTMLInputElement;
    for (const bad of ["javascript:alert(1)", "mailto:tessa@example.test", "tel:+18685550101", "ftp://example.test/x"]) {
      fireEvent.change(linkedin, { target: { value: bad } });
      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: "Save Changes" }));
      });
      expect(await screen.findByText(LINK_REFUSAL)).toBeInTheDocument();
      expect(onSubmit).not.toHaveBeenCalled();
    }

    fireEvent.change(linkedin, { target: { value: "https://linkedin.com/in/tessa" } });
    await waitFor(() => expect(screen.queryByText(LINK_REFUSAL)).toBeNull());
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save Changes" }));
    });
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
  });

  it("refuses non-http/https schemes in create mode even though browser type=url permits other schemes", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse([])));
    const onSubmit = vi.fn(async () => true);

    render(
      <ContactForm
        onSubmit={onSubmit}
        onCancel={() => {}}
        businessId="biz_1"
        defaultQuickMode={false}
      />,
    );
    await screen.findByText("Add New Contact");
    fireEvent.change(document.getElementById("contact-form-firstName") as HTMLInputElement, {
      target: { value: "Tessa" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Social Links/i }));
    fireEvent.change(document.getElementById("contact-form-instagramUrl") as HTMLInputElement, {
      target: { value: "mailto:tessa@example.test" },
    });

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Add Contact" }));
    });
    expect(await screen.findByText(LINK_REFUSAL)).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("ContactDetailInfo renders stored http/https links and drops stored mailto:, tel:, and javascript: links", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse([])));
    const contact = {
      id: "c_1",
      businessId: "biz_1",
      firstName: "Tessa",
      lastName: "Quill",
      email: "tessa@example.test",
      phone: "+18685550101",
      status: "LEAD",
      tags: [],
      custom: {
        linkedinUrl: "https://linkedin.com/in/tessa",
        instagramUrl: "mailto:tessa@example.test",
        twitterUrl: "javascript:alert(1)",
      },
      createdAt: "2026-11-01T00:00:00.000Z",
      updatedAt: "2026-11-01T00:00:00.000Z",
    } as unknown as ContactRecord;

    render(<ContactDetailInfo contact={contact} />);
    await act(async () => {
      await Promise.resolve();
    });
    const linkedinAnchor = screen.getByTitle("LinkedIn") as HTMLAnchorElement;
    expect(linkedinAnchor.getAttribute("href")).toBe("https://linkedin.com/in/tessa");
    expect(screen.queryByTitle("Instagram")).toBeNull();
    expect(screen.queryByTitle("Twitter / X")).toBeNull();
  });
});

describe("FU-CED-CREATE-WHATSAPP-AUTOFILL: create door follows phone with the same rule and words as edit", () => {
  it("keeps WhatsApp in step with phone edits, shows 'WhatsApp number will change too', and stops following once edited directly", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse([])));
    const submitted: ContactFormData[] = [];

    render(
      <ContactForm
        onSubmit={async (data) => {
          submitted.push(data);
          return true;
        }}
        onCancel={() => {}}
        businessId="biz_1"
        defaultQuickMode={false}
      />,
    );
    await screen.findByText("Add New Contact");
    fireEvent.click(screen.getByRole("button", { name: /Alternate Contact/i }));

    const firstName = document.getElementById("contact-form-firstName") as HTMLInputElement;
    const phone = document.getElementById("contact-form-phone") as HTMLInputElement;
    const whatsapp = document.getElementById("contact-form-whatsappNumber") as HTMLInputElement;

    expect(screen.queryByText("WhatsApp number will change too")).toBeNull();

    fireEvent.change(firstName, { target: { value: "Tessa" } });
    fireEvent.change(phone, { target: { value: "+18685550101" } });

    expect(await screen.findByText("WhatsApp number will change too")).toBeInTheDocument();
    await waitFor(() => expect(whatsapp.value).toBe("+18685550101"));

    // Updating the phone again keeps WhatsApp in step (old create autofill got stuck after the first value)
    fireEvent.change(phone, { target: { value: "+18685550199" } });
    await waitFor(() => expect(whatsapp.value).toBe("+18685550199"));

    // Once the member edits WhatsApp themselves, it stops following phone and the note disappears
    fireEvent.change(whatsapp, { target: { value: "+18685550300" } });
    await waitFor(() => expect(screen.queryByText("WhatsApp number will change too")).toBeNull());

    fireEvent.change(phone, { target: { value: "+18685550222" } });
    expect(whatsapp.value).toBe("+18685550300");

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Add Contact" }));
    });
    await waitFor(() => expect(submitted).toHaveLength(1));
    expect(submitted[0]).toMatchObject({
      phone: "+18685550222",
      whatsappNumber: "+18685550300",
    });
  });
});
