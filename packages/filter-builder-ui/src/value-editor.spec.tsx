import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { FieldType, OperatorArity } from "@orelvo/filter-builder";

import { ValueEditor } from "./value-editor";

afterEach(cleanup);

function setup(initial: unknown, arity: OperatorArity = "one", dataType: FieldType = "numeric") {
  const onChange = vi.fn();
  let setValue: (v: unknown) => void = () => {};
  function Host() {
    const [value, set] = useState<unknown>(initial);
    setValue = set;
    return (
      <>
        <ValueEditor
          dataType={dataType}
          arity={arity}
          value={value}
          onChange={(v) => {
            onChange(v);
            set(v);
          }}
        />
        <button onClick={() => setValue(42)}>external</button>
        <button onClick={() => setValue([3, 4])}>external range</button>
      </>
    );
  }
  render(<Host />);
  const input = screen.getByLabelText("value") as HTMLInputElement;
  /** Types on top of what the field shows, one key at a time, like a user. */
  const type = (text: string) => {
    for (const ch of text) {
      const before = input.value;
      fireEvent.change(input, { target: { value: before + ch } });
      expect(input.value).toBe(before + ch);
    }
  };
  const clear = () => fireEvent.change(input, { target: { value: "" } });
  return { input, onChange, type, clear, last: () => onChange.mock.lastCall?.[0] as unknown };
}

describe("ValueEditor — numeric, single value", () => {
  it.each([
    ["1.5", 1.5],
    ["0.05", 0.05],
    ["-3.25", -3.25],
    ["-0.5", -0.5],
    [".5", 0.5],
    ["100", 100],
    ["1.50", 1.5],
  ])("typing %s key by key keeps the text and yields the number", (text, expected) => {
    const { input, type, last, onChange } = setup("");
    type(text);
    expect(input.value).toBe(text);
    expect(last()).toBe(expected);
    // Only numbers, or "" (no value) while the text is not a number yet.
    for (const [v] of onChange.mock.calls) expect(v === "" || Number.isFinite(v)).toBe(true);
  });

  it.each(["-", "abc", "1.2.3", "Infinity"])("%s is not a number: the tree has no value, not a stale one", (text) => {
    const { input, last } = setup(7);
    fireEvent.change(input, { target: { value: text } });
    expect(input.value).toBe(text);
    expect(last()).toBe("");
  });

  it("an emptied field is empty, not 0", () => {
    const { input, clear, last } = setup(12);
    clear();
    expect(input.value).toBe("");
    expect(last()).toBe("");
  });

  it("shows an external change, also while there is typed text", () => {
    const { input, type } = setup("");
    type("1.");
    fireEvent.click(screen.getByText("external"));
    expect(input.value).toBe("42");
  });

  it("shows the value of the tree once the field loses focus", () => {
    const { input, type } = setup("");
    type("1.");
    fireEvent.blur(input);
    expect(input.value).toBe("1");
    fireEvent.change(input, { target: { value: "abc" } });
    fireEvent.blur(input);
    expect(input.value).toBe("");
  });
});

describe("ValueEditor — range", () => {
  it("types both decimals key by key", () => {
    const { input, type, last } = setup("", "two");
    type("-0.05, 10.5");
    expect(input.value).toBe("-0.05, 10.5");
    expect(last()).toEqual([-0.05, 10.5]);
  });

  it("an emptied minimum does not turn the maximum into the minimum", () => {
    const { input, last } = setup([1, 5], "two");
    expect(input.value).toBe("1, 5");
    fireEvent.change(input, { target: { value: ", 5" } });
    expect(last()).toEqual(["", 5]);
  });

  it("only numbers reach the tree, and an external change shows", () => {
    const { input, type, last } = setup("", "two");
    type("1, x");
    expect(last()).toEqual([1, ""]);
    fireEvent.click(screen.getByText("external range"));
    expect(input.value).toBe("3, 4");
  });

  it("dates keep working", () => {
    const { type, last } = setup("", "two", "date");
    type("2026-01-01, 2026-02-01");
    expect(last()).toEqual(["2026-01-01", "2026-02-01"]);
  });
});

describe("ValueEditor — numeric list", () => {
  it("adds decimals and negative numbers", () => {
    const { input, type, last } = setup([], "list");
    type("0.05");
    fireEvent.keyDown(input, { key: "Enter" });
    type("-1.5");
    fireEvent.keyDown(input, { key: "," });
    expect(last()).toEqual([0.05, -1.5]);
  });

  it.each(["Enter", "blur"])("does not add text that is not a number, and keeps it to be corrected (%s)", (how) => {
    const { input, type, onChange } = setup([1], "list");
    type("1.2.3");
    if (how === "blur") fireEvent.blur(input);
    else fireEvent.keyDown(input, { key: "Enter" });
    expect(onChange).not.toHaveBeenCalled();
    expect(input.value).toBe("1.2.3");
  });

  it("a string list still takes any text", () => {
    const { input, type, last } = setup([], "list", "string");
    type("abc");
    fireEvent.keyDown(input, { key: "Enter" });
    expect(last()).toEqual(["abc"]);
  });
});
