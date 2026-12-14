import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { SignaturePad } from "../signature-pad";
import { FieldDispatchBar } from "../field-dispatch-bar";
import { checkBiometricSupport, computeScaledDimensions } from "@/lib/phone-bridge/biometric-guard";

beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(
    () =>
      ({
        lineWidth: 1,
        lineCap: "round",
        lineJoin: "round",
        strokeStyle: "#000",
        beginPath: vi.fn(),
        moveTo: vi.fn(),
        lineTo: vi.fn(),
        stroke: vi.fn(),
        clearRect: vi.fn(),
      }) as unknown as CanvasRenderingContext2D,
  );
  vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue("data:image/png;base64,iVBORw0KGgo=");
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("Field Pro Pack: SignaturePad, FieldDispatchBar & Biometric Guard", () => {
  it("SignaturePad requires a stroke before confirming, emits PNG data URL, and clears cleanly", () => {
    const onSave = vi.fn();
    render(<SignaturePad label="Client Job Sign-Off" onSave={onSave} />);

    const confirm = screen.getByTestId("signature-pad-confirm");
    const canvas = screen.getByTestId("signature-pad-canvas");
    expect(confirm).toBeDisabled();

    fireEvent.pointerDown(canvas, { clientX: 20, clientY: 20, pointerId: 1 });
    fireEvent.pointerMove(canvas, { clientX: 80, clientY: 40, pointerId: 1 });
    fireEvent.pointerUp(canvas, { pointerId: 1 });

    expect(confirm).not.toBeDisabled();
    fireEvent.click(confirm);
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave.mock.calls[0][0]).toMatch(/^data:image\/png/);

    fireEvent.click(screen.getByTestId("signature-pad-clear"));
    expect(confirm).toBeDisabled();
  });

  it("FieldDispatchBar builds Google Maps, Waze, and dynamic ETA WhatsApp links", () => {
    render(
      <FieldDispatchBar
        location="Chaguanas Main Road, Trinidad"
        customerName="Marcus"
        customerPhone="+1 868 555 0199"
        businessName="CoolAir TT"
        serviceName="AC Service"
      />,
    );

    expect(screen.getByTestId("dispatch-google-maps")).toHaveAttribute(
      "href",
      "https://www.google.com/maps/dir/?api=1&destination=Chaguanas%20Main%20Road%2C%20Trinidad",
    );
    expect(screen.getByTestId("dispatch-waze")).toHaveAttribute(
      "href",
      "https://waze.com/ul?q=Chaguanas%20Main%20Road%2C%20Trinidad&navigate=yes",
    );

    const wa = screen.getByTestId("dispatch-on-my-way");
    expect(wa.getAttribute("href")).toContain("wa.me/18685550199");
    expect(wa.getAttribute("href")).toContain("15%20minutes");

    fireEvent.click(screen.getByRole("button", { name: "30m" }));
    expect(screen.getByTestId("dispatch-on-my-way").getAttribute("href")).toContain("30%20minutes");
  });

  it("checks WebAuthn platform biometric support safely and scales camera images preserving aspect ratio", async () => {
    const status = await checkBiometricSupport();
    expect(typeof status.webAuthnSupported).toBe("boolean");
    expect(typeof status.platformAuthenticatorAvailable).toBe("boolean");

    expect(computeScaledDimensions(4000, 3000, 1280)).toEqual({ width: 1280, height: 960 });
    expect(computeScaledDimensions(800, 600, 1280)).toEqual({ width: 800, height: 600 });
  });
});
