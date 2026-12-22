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
        <button onClick={() => setValue("")}>external empty</button>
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
    ["0", 0],
    ["007", 7],
    ["1e5", 100000],
    ["9007199254740991", 9007199254740991],
    ["0.1234567890123456", 0.1234567890123456],
  ])("typing %s key by key keeps the text and yields the number", (text, expected) => {
    const { input, type, last, onChange } = setup("");
    type(text);
    expect(input.value).toBe(text);
    expect(last()).toBe(expected);
    // Only numbers, or "" (no value) while the text is not a number yet.
    for (const [v] of onChange.mock.calls) expect(v === "" || Number.isFinite(v)).toBe(true);
  });

  it.each([
    "-", "abc", "1.2.3", "Infinity", "0x10",
    // Not representable: the tree would hold another number than the one shown.
    "9007199254740993", "-9007199254740993", "9007199254740991.4", "0.12345678901234567", "1e-400",
  ])("%s is not a number: the tree has no value, not a stale one", (text) => {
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

  it("does not bring old text back when the value returns to what it stood for", () => {
    const { input, type } = setup("");
    type("-");
    fireEvent.click(screen.getByText("external"));
    fireEvent.click(screen.getByText("external empty"));
    expect(input.value).toBe("");
  });

  it("keeps the text when the parent applies the change later", () => {
    const onChange = vi.fn();
    const at = (value: unknown) => <ValueEditor dataType="numeric" arity="one" value={value} onChange={onChange} />;
    const { rerender } = render(at(""));
    const input = screen.getByLabelText("value") as HTMLInputElement;
    fireEvent.change(input, { target: { value: "1." } });
    rerender(at(1));
    expect(input.value).toBe("1.");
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

  it("a cleared range is empty after blur and can be typed again", () => {
    const { input, type, clear, last } = setup([1, 5], "two");
    clear();
    fireEvent.blur(input);
    expect(input.value).toBe("");
    type("5, 10");
    expect(last()).toEqual([5, 10]);
  });

  it.each([
    ["1, 5,", [1, 5]],
    ["1, 5, ", [1, 5]],
    ["1, 5, ,", ["", ""]],
    ["1,", [1, ""]],
  ])("a trailing comma does not empty the range: %j", (text, expected) => {
    const { input, last } = setup("", "two");
    fireEvent.change(input, { target: { value: text } });
    expect(input.value).toBe(text);
    expect(last()).toEqual(expected);
  });

  it("more than two parts is no value, not the first two", () => {
    const { input, last } = setup("", "two");
    fireEvent.change(input, { target: { value: "1,000, 5,000" } });
    expect(input.value).toBe("1,000, 5,000");
    expect(last()).toEqual(["", ""]);
    fireEvent.blur(input);
    expect(input.value).toBe("");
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

  it("does not add a number that would be rounded", () => {
    const { input, type, onChange } = setup([], "list");
    type("9007199254740993");
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onChange).not.toHaveBeenCalled();
    expect(input.value).toBe("9007199254740993");
  });

  it.each(["Enter", ","])("%s that belongs to an IME composition does not add a chip", (key) => {
    const { input, type, onChange } = setup([], "list", "string");
    type("ni");
    fireEvent.keyDown(input, { key, isComposing: true });
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.keyDown(input, { key });
    expect(onChange).toHaveBeenCalledWith(["ni"]);
  });

  it.each(["Enter", ","])("%s reported with keyCode 229 (Safari) does not add a chip", (key) => {
    const { input, type, onChange } = setup([], "list", "string");
    type("ni");
    fireEvent.keyDown(input, { key, keyCode: 229 });
    expect(onChange).not.toHaveBeenCalled();
    expect(input.value).toBe("ni");
  });

  it("a string list still takes any text", () => {
    const { input, type, last } = setup([], "list", "string");
    type("abc");
    fireEvent.keyDown(input, { key: "Enter" });
    expect(last()).toEqual(["abc"]);
  });
});

describe("ValueEditor on its own — rejected text", () => {
  it.each<[string, OperatorArity, FieldType, OperatorArity, FieldType]>([
    ["list, other type", "list", "numeric", "list", "string"],
    ["single, other type", "one", "numeric", "one", "string"],
    ["range, other type", "two", "numeric", "two", "string"],
    ["single to range", "one", "numeric", "two", "numeric"],
    ["list to single", "list", "numeric", "one", "numeric"],
  ])("is dropped when dataType or arity changes: %s", (_name, arity, dataType, nextArity, nextType) => {
    const onChange = vi.fn();
    const at = (a: OperatorArity, d: FieldType) => <ValueEditor dataType={d} arity={a} value="" onChange={onChange} />;
    const { rerender } = render(at(arity, dataType));
    const input = () => screen.getByLabelText("value") as HTMLInputElement;
    fireEvent.change(input(), { target: { value: "1.2.3" } });
    expect(input().value).toBe("1.2.3");
    onChange.mockClear();

    rerender(at(nextArity, nextType));
    expect(input().value).toBe("");
    fireEvent.blur(input());
    expect(onChange).not.toHaveBeenCalled();
  });
});
