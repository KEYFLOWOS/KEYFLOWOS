/**
 * FU-CONTACT-BIRTHDAY-FIELD (owner ruling D-409, #273 7436361548):
 * A customer's birthday is a proper field of the customer form (create and edit),
 * persisted at Contact.custom.birthday (read by client-momentum.service.ts checkBirthday).
 */
import { describe, expect, it, vi, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import { ContactForm, type ContactFormData } from "../contact-form";
import { contactWriteBody, openContactEdit, contactUpdateOf } from "../contact-edit";

vi.mock("@/hooks/use-unsaved-changes", () => ({
  useUnsavedChanges: () => {},
}));

vi.mock("../contact-custom-fields", () => ({
  ContactCustomFields: () => null,
}));

afterEach(() => cleanup());

describe("FU-CONTACT-BIRTHDAY-FIELD (D-409): Birthday is a dedicated field on create and edit", () => {
  it("[CBF-01] create form renders Birthday date input and submits custom.birthday for momentum reminders", async () => {
    const onSubmit = vi.fn<(data: ContactFormData) => Promise<void>>(async () => {});
    render(<ContactForm defaultQuickMode={false} onSubmit={onSubmit} onCancel={() => {}} />);

    const firstName = screen.getByLabelText(/first name/i);
    fireEvent.change(firstName, { target: { value: "Tessa" } });

    const birthdayInput = screen.getByLabelText(/birthday/i) as HTMLInputElement;
    expect(birthdayInput.type).toBe("date");
    fireEvent.change(birthdayInput, { target: { value: "1992-07-19" } });

    fireEvent.click(screen.getByRole("button", { name: /add contact|save|create/i }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    const submitted = onSubmit.mock.calls[0]![0];
    expect(submitted.birthday).toBe("1992-07-19");

    const createPayload = contactWriteBody(submitted);
    expect(createPayload.custom).toMatchObject({ birthday: "1992-07-19" });
  });

  it("[CBF-02] edit form loads stored custom.birthday into the Birthday field and sends updated custom.birthday", async () => {
    const edit = openContactEdit(
      {
        id: "c_bday_1",
        firstName: "Tessa",
        lastName: "Reyes",
        email: "tessa@example.test",
        status: "CLIENT",
        custom: { birthday: "1990-04-12", isFavorite: true },
      } as Parameters<typeof openContactEdit>[0],
      null,
    );
    expect(edit.initialValues.birthday).toBe("1990-04-12");

    const onSubmit = vi.fn<(data: ContactFormData) => Promise<void>>(async () => {});
    render(
      <ContactForm
        initialValues={edit.initialValues}
        reservedCustomKeys={edit.reservedCustomKeys}
        onSubmit={onSubmit}
        onCancel={() => {}}
      />,
    );

    const birthdayInput = screen.getByLabelText(/birthday/i) as HTMLInputElement;
    expect(birthdayInput.type).toBe("date");
    expect(birthdayInput.value).toBe("1990-04-12");

    fireEvent.change(birthdayInput, { target: { value: "1990-04-21" } });
    fireEvent.click(screen.getByRole("button", { name: /save changes|update|save/i }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    const update = contactUpdateOf(edit, onSubmit.mock.calls[0]![0]);
    expect(update).toEqual({ custom: { birthday: "1990-04-21", isFavorite: true } });
  });

  it("[CBF-03] edit form keeps a legacy non-ISO stored birthday in a text input so unrelated edits never wipe it", () => {
    const edit = openContactEdit(
      {
        id: "c_bday_legacy",
        firstName: "Tessa",
        status: "CLIENT",
        custom: { birthday: 19900412 },
      } as Parameters<typeof openContactEdit>[0],
      null,
    );

    render(
      <ContactForm
        initialValues={edit.initialValues}
        reservedCustomKeys={edit.reservedCustomKeys}
        onSubmit={vi.fn<(data: ContactFormData) => Promise<void>>(async () => {})}
        onCancel={() => {}}
      />,
    );

    const birthdayInput = screen.getByLabelText(/birthday/i) as HTMLInputElement;
    expect(birthdayInput.type).toBe("text");
    expect(birthdayInput.value).toBe("19900412");
  });
});
