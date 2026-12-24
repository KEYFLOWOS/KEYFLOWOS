import { describe, it, expect, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { DependencyDagValidator } from "../dependency-dag-validator";

describe("DependencyDagValidator (deterministic Kahn DAG solver)", () => {
  afterEach(() => {
    cleanup();
  });

  it("stays collapsed by default, computes topological order for acyclic plans, and fails closed on cycles and missing dependencies", () => {
    render(<DependencyDagValidator />);
    expect(screen.queryByTestId("project-dag-body")).toBeNull();

    fireEvent.click(screen.getByTestId("project-dag-toggle"));
    const valid = screen.getByTestId("project-dag-valid");
    expect(valid.textContent).toContain("Valid Acyclic DAG (6 steps)");
    expect(valid.textContent).toContain("1.intake");
    expect(valid.textContent).toContain("6.follow_up");

    // Negative control 1: circular dependency deadlock -> fail closed
    fireEvent.change(screen.getByLabelText("Task dependency graph specification"), {
      target: { value: "step_a: step_b\nstep_b: step_a" },
    });
    expect(screen.getByTestId("project-dag-errors").textContent).toMatch(/cycle/i);
    expect(screen.queryByTestId("project-dag-valid")).toBeNull();

    // Negative control 2: unknown upstream dependency -> fail closed
    fireEvent.change(screen.getByLabelText("Task dependency graph specification"), {
      target: { value: "build: nonexistent_spec" },
    });
    expect(screen.getByTestId("project-dag-errors").textContent).toMatch(/unknown dependency/i);
  });
});
