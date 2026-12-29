// jsdom shim: radix-ui Select uses pointer capture and scrollIntoView APIs not available in jsdom
if (typeof Element !== "undefined") {
  if (!Element.prototype.hasPointerCapture) {
    Element.prototype.hasPointerCapture = () => false;
  }
  if (!Element.prototype.setPointerCapture) {
    Element.prototype.setPointerCapture = () => {};
  }
  if (!Element.prototype.releasePointerCapture) {
    Element.prototype.releasePointerCapture = () => {};
  }
  if (!Element.prototype.scrollIntoView) {
    Element.prototype.scrollIntoView = () => {};
  }
}
if (typeof window !== "undefined" && !window.ResizeObserver) {
  window.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}

import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";

const mockRun = vi.fn();
const mockCancel = vi.fn();
let mockReady = true;
let mockLoading = false;
let mockError: { kind: string; message: string; detail?: string } | null = null;

vi.mock("@orelvo/ai-assist-ui", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@orelvo/ai-assist-ui")>()),
  useAiAssist: () => ({
    ready: mockReady,
    loading: mockLoading,
    error: mockError,
    cancel: mockCancel,
    run: mockRun,
    runStream: mockRun,
    streamText: "",
    streamReasoning: "",
  }),
}));

import { FormBuilderTool, createPreviewFetcher } from "./ui";
import { resolveCards, collides, type PlacedCard } from "./layout-grid";
import { assembleMessages } from "@/i18n/messages";

beforeEach(() => {
  localStorage.clear();
  mockRun.mockReset();
  mockCancel.mockReset();
  mockReady = true;
  mockLoading = false;
  mockError = null;
});

function renderTool() {
  return render(
    <NextIntlClientProvider locale="en" messages={assembleMessages("en")}>
      <FormBuilderTool />
    </NextIntlClientProvider>,
  );
}

describe("createPreviewFetcher", () => {
  it("echoes an api-action request (body shaped { data, meta }) instead of delegating to sampleFetcher", async () => {
    const body = { data: { name: "Ada" }, meta: { name: "save-draft" } };
    const result = await createPreviewFetcher({
      url: "/api/actions/save-draft",
      body,
    });
    expect(typeof (result as { echoedAt: string }).echoedAt).toBe("string");
    expect((result as { received: unknown }).received).toEqual(body);
    // Not sampleFetcher's canned dataSource shape (an array under `data`).
    expect(Array.isArray((result as { data?: unknown }).data)).toBe(false);
  });

  it("delegates a dataSource request (no data/meta body) to sampleFetcher's canned response", async () => {
    const result = await createPreviewFetcher({ url: "/api/countries" });
    expect(result).toEqual({
      data: [
        { code: "tw", name: "Taiwan" },
        { code: "jp", name: "Japan" },
        { code: "us", name: "United States" },
      ],
    });
  });
});

describe("FormBuilderTool intro", () => {
  it("renders the collapsible ToolIntro", () => {
    renderTool();
    expect(screen.getByRole("button", { name: /how does this tool work/i })).toBeTruthy();
  });
});

describe("FormBuilderTool preview", () => {
  it("Preview tab renders the real ConfigForm with a labelled control", () => {
    renderTool();
    fireEvent.click(screen.getByRole("button", { name: /^preview$/i }));
    // The seed has a "Name" field → real <Label> + a real input render.
    expect(screen.getByText("Name")).toBeTruthy();
    expect(screen.getByRole("button", { name: /submit/i })).toBeTruthy();
  });

  it("JSON tab shows a FormConfig (version + sections)", () => {
    renderTool();
    fireEvent.click(screen.getByRole("button", { name: /^json$/i }));
    const ta = screen.getByLabelText(/config json/i) as HTMLTextAreaElement;
    const parsed = JSON.parse(ta.value);
    expect(parsed.version).toBe(1);
    expect(Array.isArray(parsed.sections)).toBe(true);
    expect(parsed.sections[0].layout.columns).toBe(12);
  });
});

describe("FormBuilderTool edits of a loaded form", () => {
  const configJson = () => screen.getByLabelText(/config json/i) as HTMLTextAreaElement;
  const openTab = (name: RegExp) => fireEvent.click(screen.getByRole("button", { name }));

  function loadForm(config: unknown) {
    renderTool();
    openTab(/^json$/i);
    fireEvent.change(configJson(), { target: { value: JSON.stringify(config) } });
    openTab(/^canvas$/i);
  }

  it("gives new items and groups ids and keys that the form does not use yet", () => {
    // Every id a counter that restarts on page load would hand out first.
    const n = Array.from({ length: 20 }, (_, i) => i + 1);
    const taken = n.flatMap((i) => [`field_${i}`, `c${100 + i}`, `field_${100 + i}`]);
    const sections = n.flatMap((i) => [`section_${i}`, `g${10 + i}`]);
    loadForm({
      version: 1,
      sections: sections.map((id, s) => ({
        id,
        rows: s > 0 ? [] : [{ id: "r1", items: taken.map((t) => ({ id: t, kind: "field", key: t, label: t, component: "Input", dataType: "string" })) }],
      })),
    });
    openTab(/^field$/i);
    openTab(/^field$/i);
    openTab(/^group$/i);
    openTab(/^group$/i);
    openTab(/^json$/i);

    const out = JSON.parse(configJson().value) as { sections: { id: string; rows: { items: { id: string; key: string }[] }[] }[] };
    const items = out.sections.flatMap((s) => s.rows).flatMap((r) => r.items);
    expect(items).toHaveLength(taken.length + 2);
    expect(new Set(items.map((i) => i.id)).size).toBe(items.length);
    expect(new Set(items.map((i) => i.key)).size).toBe(items.length);
    expect(out.sections).toHaveLength(sections.length + 2);
    expect(new Set(out.sections.map((s) => s.id)).size).toBe(out.sections.length);
  });

  it("keeps the top-level fields of the form", () => {
    const top = { version: 2, id: "signup", meta: { team: "growth" }, responsive: { stackBelow: 480 } };
    loadForm({ ...top, columns: 2, fields: [{ key: "name", label: "Name", component: "Input", dataType: "string" }] });
    openTab(/^field$/i);
    openTab(/^json$/i);

    const { sections, ...rest } = JSON.parse(configJson().value);
    expect(rest).toEqual(top);
    expect(sections[0].rows[0].items).toHaveLength(2);
  });
});

describe("canvas no-overlap invariant", () => {
  it("resolveCards leaves no two cards in a group sharing a cell after a colliding move", () => {
    const cards: PlacedCard[] = [
      { id: "a", groupId: "g1", col: 1, span: 6, row: 1 },
      { id: "b", groupId: "g1", col: 1, span: 6, row: 1 }, // a and b dropped on the same cell
      { id: "c", groupId: "g1", col: 7, span: 6, row: 1 },
    ];
    const out = resolveCards(cards, "a", 12);
    for (let i = 0; i < out.length; i++)
      for (let j = i + 1; j < out.length; j++)
        if (out[i]!.groupId === out[j]!.groupId)
          expect(collides(out[i]!, out[j]!)).toBe(false);
  });
});

describe("FormBuilderTool drag threshold", () => {
  it("a sub-threshold pointer move (a click) does not move the card", () => {
    renderTool();
    const card = screen
      .getByText("Name")
      .closest(".cursor-grab") as HTMLElement;
    const before = card.style.gridColumn;
    fireEvent.pointerDown(card, { clientX: 100, clientY: 100 });
    fireEvent.pointerMove(window, { clientX: 102, clientY: 101 }); // ~2px, below the 4px threshold
    fireEvent.pointerUp(window, { clientX: 102, clientY: 101 });
    expect(card.style.gridColumn).toBe(before);
  });
});

describe("FormBuilderTool group reorder", () => {
  it("each group has a reorder handle", () => {
    renderTool();
    expect(
      screen.getAllByRole("button", { name: /reorder group/i }).length,
    ).toBeGreaterThanOrEqual(2);
  });
});

describe("FormBuilderTool canvas collapsible sections", () => {
  it("Canvas tab has two independent collapsible sections: Editor and Live Preview", () => {
    renderTool();
    // Canvas is the default tab — both section headers should be present
    expect(screen.getByRole("button", { name: /editor/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: /live preview/i })).toBeTruthy();
    // Live Preview is collapsed by default: Mobile preset button is inside its content → not in DOM
    expect(screen.queryByRole("button", { name: /^mobile$/i })).toBeNull();
  });
});

describe("FormBuilderTool preview tab integration", () => {
  it("Preview tab renders ResponsivePreview with device controls + a submission panel", () => {
    renderTool();
    fireEvent.click(screen.getByRole("button", { name: /^preview$/i }));
    // Device preset buttons from ResponsivePreview
    expect(screen.getByRole("button", { name: /^mobile$/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: /^tablet$/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: /^desktop$/i })).toBeTruthy();
    // SubmissionPanel is mounted inside a collapsed "Submission" section —
    // the section toggle button is always present even when collapsed.
    expect(screen.getByRole("button", { name: /submission/i })).toBeTruthy();
  });

  it("Preview tab uses vertical stack layout (no lg:flex-row)", () => {
    renderTool();
    fireEvent.click(screen.getByRole("button", { name: /^preview$/i }));
    // The preview tab wrapper must NOT have lg:flex-row — find the rp-frame and walk up
    const frame = screen.getByTestId("rp-frame");
    // Walk up to the direct parent of ResponsivePreview root and check no lg:flex-row in the chain
    let el: HTMLElement | null = frame.parentElement;
    let foundFlexRow = false;
    while (el && !el.classList.contains("form-builder-root")) {
      if (el.className.includes("lg:flex-row")) {
        foundFlexRow = true;
        break;
      }
      el = el.parentElement;
    }
    expect(foundFlexRow).toBe(false);
  });

  it("Preview tab wraps SubmissionPanel in a collapsible Submission section (collapsed by default)", () => {
    renderTool();
    fireEvent.click(screen.getByRole("button", { name: /^preview$/i }));
    // "Submission" section header should be present
    expect(screen.getByRole("button", { name: /submission/i })).toBeTruthy();
    // Section is collapsed by default: the inner panel content (Metadata heading) is NOT in the DOM
    expect(screen.queryByText(/^metadata$/i)).toBeNull();
  });

  it("preview: clicking a custom button surfaces the action in the submission panel", async () => {
    renderTool();
    // Anchored (as the rest of this file does) — an unanchored /preview/i also matches
    // the Canvas tab's "Live Preview" section toggle button.
    fireEvent.click(screen.getByRole("button", { name: /^preview$/i }));
    fireEvent.click(await screen.findByRole("button", { name: /save draft/i }));
    await waitFor(() =>
      expect(screen.getAllByText(/save-draft/).length).toBeGreaterThan(0),
    );
  });

  it("preview: query api button renders its rows as a ConfigTable in the result", async () => {
    renderTool();
    fireEvent.click(screen.getByRole("button", { name: /^preview$/i }));
    fireEvent.click(await screen.findByRole("button", { name: /^query$/i }));
    // query fetcher returns SAMPLE_QUERY_ROWS under `data`; result mode:'table' → ConfigTable headers + rows
    const resultContainer = document.querySelector('[data-item="res_query"]') as HTMLElement;
    await waitFor(() => expect(resultContainer.textContent).toMatch(/email/i));
    expect(resultContainer.textContent).toMatch(/Ada Lovelace/);
  });
});

describe("FormBuilderTool mobile config overlay (does not block canvas drag)", () => {
  // The inspector container uses the full-screen overlay classes on mobile only
  // when the mobile config is open. A press-to-drag must NOT open it.
  const isOverlayOpen = () =>
    screen.getByTestId("card-inspector").className.includes("fixed");

  it("a tap (press-release without moving) opens the mobile config overlay", () => {
    renderTool();
    const card = screen
      .getByText("Name")
      .closest(".cursor-grab") as HTMLElement;
    expect(isOverlayOpen()).toBe(false);
    fireEvent.pointerDown(card, { clientX: 100, clientY: 100 });
    expect(isOverlayOpen()).toBe(false); // still closed mid-press → canvas not covered
    fireEvent.pointerUp(window, { clientX: 100, clientY: 100 }); // no movement → a tap
    expect(isOverlayOpen()).toBe(true);
  });

  it("a press-drag (past the threshold) does NOT open the overlay, so the canvas stays draggable", () => {
    renderTool();
    const card = screen
      .getByText("Name")
      .closest(".cursor-grab") as HTMLElement;
    fireEvent.pointerDown(card, { clientX: 100, clientY: 100 });
    fireEvent.pointerMove(window, { clientX: 140, clientY: 140 }); // ~57px, past the 4px threshold → a drag
    fireEvent.pointerUp(window, { clientX: 140, clientY: 140 });
    expect(isOverlayOpen()).toBe(false);
  });
});

// Central ToolUI keys (aiReapply, aiAsk, …) live in src/messages/*.json and are merged with
// each tool's local fragment at runtime via assembleMessages — renderTool() above only passes
// the tool-local slice, so a button whose label comes from a central-only key (e.g. "Re-apply")
// would render as the raw "ToolUI.<key>" fallback. Use the assembled messages here instead.
function renderToolWithCentralMessages() {
  return render(
    <NextIntlClientProvider locale="en" messages={assembleMessages("en")}>
      <FormBuilderTool />
    </NextIntlClientProvider>,
  );
}

describe("FormBuilderTool — AI panel", () => {
  it("shows the shared AI panel instead of the old ✨ generate row", () => {
    renderTool();
    expect(
      screen.getByPlaceholderText(/describe a form or ask a question/i),
    ).toBeTruthy();
    expect(
      screen.getByRole("button", { name: /^generate form$/i }),
    ).toBeTruthy();
  });

  it("re-apply: a preloaded entry's appliedJson rebuilds the canvas via applyJson", async () => {
    localStorage.setItem(
      "rfjs.ai.log.form-builder",
      JSON.stringify([
        {
          id: "e1",
          kind: "generate",
          prompt: "a form with a name field",
          appliedJson:
            '{"version":1,"fields":[{"key":"name","label":"Name","component":"Input","dataType":"string"}]}',
          at: "2026-07-08T00:00:00.000Z",
        },
      ]),
    );
    renderToolWithCentralMessages();
    const btn = await screen.findByRole("button", { name: /^re-apply$/i });
    fireEvent.click(btn);
    await waitFor(() => expect(screen.getByText("Name")).toBeTruthy());
  });
});
