import { toast } from "sonner";

export type SendOutcomeKind = "reminder" | "receipt";

export type SendOutcomeAnswer = {
  data?: {
    delivered?: boolean;
    success?: boolean;
  } | null;
  error?: string | null;
};

export type SendOutcomeResult = {
  level: "error" | "success" | "warning";
  message: string;
  ok: boolean;
  delivered: boolean;
};

/**
 * FU-L-071 / SEND-OUTCOME-WORDS (RND-B Packet 2): derive honest UI wording from
 * a server delivery response (`error` and `delivered`) so a logged-only or
 * refused reminder/receipt is never reported as "sent".
 */
export function sendOutcome(
  answer: SendOutcomeAnswer,
  kind: SendOutcomeKind,
): SendOutcomeResult {
  if (answer.error || !answer.data) {
    return {
      level: "error",
      message:
        answer.error ??
        (kind === "reminder" ? "Failed to send reminder" : "Failed to resend receipt"),
      ok: false,
      delivered: false,
    };
  }

  if (kind === "reminder") {
    if (answer.data.delivered === true) {
      return {
        level: "success",
        message: "Reminder sent",
        ok: true,
        delivered: true,
      };
    }
    return {
      level: "warning",
      message: "Reminder logged but not emailed: this customer has no email address",
      ok: true,
      delivered: false,
    };
  }

  // kind === "receipt"
  if (answer.data.delivered === false) {
    return {
      level: "warning",
      message: "Receipt logged but not emailed: this customer has no email address",
      ok: true,
      delivered: false,
    };
  }
  if (answer.data.success === false) {
    return {
      level: "error",
      message: "Failed to resend receipt",
      ok: false,
      delivered: false,
    };
  }
  return {
    level: "success",
    message: "Receipt resent",
    ok: true,
    delivered: true,
  };
}

export function toastSendOutcome(
  answer: SendOutcomeAnswer,
  kind: SendOutcomeKind,
): SendOutcomeResult {
  const result = sendOutcome(answer, kind);
  if (result.level === "error") toast.error(result.message);
  else if (result.level === "warning") toast.warning(result.message);
  else toast.success(result.message);
  return result;
}
