// jsdom shim: radix-ui Select uses pointer capture and scrollIntoView APIs not available in jsdom
if (typeof Element !== 'undefined') {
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
if (typeof window !== 'undefined' && !window.ResizeObserver) {
  window.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}

import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { ConfigFormBuilder } from './config-form-builder';
import type { FormConfig, DataSourceFetcher } from '@orelvo/form-builder';

const empty: FormConfig = { version: 1, fields: [] };
const initial: FormConfig = { version: 1, fields: [{ key: 'name', label: 'Name', component: 'Input', dataType: 'string' }] };

describe('ConfigFormBuilder empty state', () => {
  it('shows the empty-state hint when there are no fields', () => {
    render(<ConfigFormBuilder initialConfig={empty} />);
    expect(screen.getByTestId('empty-state-hint')).toBeTruthy();
    expect(screen.getByText(/no items yet/i)).toBeTruthy();
  });

  it('does not show the empty-state hint when fields are present', () => {
    render(<ConfigFormBuilder initialConfig={initial} />);
    expect(screen.queryByTestId('empty-state-hint')).toBeNull();
  });

  it('preview panel has a placeholder and no Submit when fields are empty', () => {
    render(<ConfigFormBuilder initialConfig={empty} />);
    const preview = screen.getByTestId('config-form-preview');
    expect(preview.textContent).toMatch(/preview will appear/i);
    expect(within(preview).queryByRole('button', { name: /submit/i })).toBeNull();
  });
});

describe('ConfigFormBuilder', () => {
  it('adds a field from the palette', () => {
    render(<ConfigFormBuilder initialConfig={initial} />);
    fireEvent.click(screen.getByRole('button', { name: /\+ field/i }));
    // Items render as collapsed cards; two cards now exist (Name + the new Field).
    // Each card exposes a remove button, so count those.
    expect(screen.getAllByRole('button', { name: /remove item/i }).length).toBe(2);
  });

  it('adds a Content item from the palette and onChange receives a sections config', () => {
    const onChange = vi.fn();
    render(<ConfigFormBuilder initialConfig={empty} onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: /\+ content/i }));
    expect(onChange).toHaveBeenCalled();
    const called = onChange.mock.calls[onChange.mock.calls.length - 1]![0] as FormConfig;
    // Should be a sections config
    expect(called.sections).toBeDefined();
  });

  it('adds a Divider item from the palette and onChange receives a sections config', () => {
    const onChange = vi.fn();
    render(<ConfigFormBuilder initialConfig={empty} onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: /\+ divider/i }));
    expect(onChange).toHaveBeenCalled();
    const called = onChange.mock.calls[onChange.mock.calls.length - 1]![0] as FormConfig;
    expect(called.sections).toBeDefined();
  });

  it('adds a Spacer item from the palette', () => {
    const onChange = vi.fn();
    render(<ConfigFormBuilder initialConfig={empty} onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: /\+ spacer/i }));
    expect(onChange).toHaveBeenCalled();
    const called = onChange.mock.calls[onChange.mock.calls.length - 1]![0] as FormConfig;
    expect(called.sections).toBeDefined();
  });

  it('adds a Field item from the palette (kind-based)', () => {
    const onChange = vi.fn();
    render(<ConfigFormBuilder initialConfig={empty} onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: /\+ field/i }));
    expect(onChange).toHaveBeenCalled();
    const called = onChange.mock.calls[onChange.mock.calls.length - 1]![0] as FormConfig;
    expect(called.sections).toBeDefined();
  });

  it('cold-start adds twice produce distinct row ids (no id collision)', () => {
    // First cold-start add → builds a fresh row.
    const onChange = vi.fn();
    render(<ConfigFormBuilder initialConfig={empty} onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: /\+ divider/i }));
    const first = onChange.mock.calls[onChange.mock.calls.length - 1]![0] as FormConfig;
    const firstRowId = first.sections![0]!.rows[0]!.id;

    // Remove the only item — removeItem drops the now-empty row, returning to a no-rows state.
    fireEvent.click(screen.getByRole('button', { name: /remove item/i }));

    // Second cold-start add → must build a row with a DIFFERENT id.
    fireEvent.click(screen.getByRole('button', { name: /\+ divider/i }));
    const second = onChange.mock.calls[onChange.mock.calls.length - 1]![0] as FormConfig;
    const secondRowId = second.sections![0]!.rows[0]!.id;

    expect(secondRowId).not.toBe(firstRowId);
  });

  it.each([
    ['v1', { fields: [] }],
    ['v2 without sections', { sections: [] }],
    ['v2 with an empty section', { sections: [{ id: 's1', rows: [] }] }],
  ])('adding the first item keeps the form id, meta and responsive (%s)', (_name, body) => {
    const onChange = vi.fn();
    const rest = { id: 'leave', meta: { tenant: 't1' }, responsive: { stackBelow: 480 } };
    render(<ConfigFormBuilder initialConfig={{ version: 1, ...rest, ...body }} onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: /\+ divider/i }));
    const next = onChange.mock.calls.at(-1)![0] as FormConfig;
    expect(next).toMatchObject(rest);
    expect(next.sections).toHaveLength(1);
    expect(next.sections![0]!.rows.map((r) => r.items.map((i) => i.kind))).toEqual([['divider']]);
  });

  it('adding to a saved form never reuses an id: removing the new item removes only it', () => {
    const onChange = vi.fn();
    // Ids from an earlier session, covering whatever the id counter is at now.
    const items = Array.from({ length: 50 }, (_, i) => ({ id: `divider_${i + 1}`, kind: 'divider' as const }));
    const saved: FormConfig = { version: 1, sections: [{ id: 's1', rows: [{ id: 'r1', items }] }] };
    render(<ConfigFormBuilder initialConfig={saved} onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: /\+ divider/i }));
    fireEvent.click(screen.getAllByRole('button', { name: /remove item/i }).at(-1)!);
    const next = onChange.mock.calls.at(-1)![0] as FormConfig;
    expect(next.sections![0]!.rows[0]!.items).toEqual(items);
  });

  it('renders a live preview of the current config', () => {
    render(<ConfigFormBuilder initialConfig={initial} />);
    const preview = screen.getByTestId('config-form-preview');
    // the preview renders the field's label text
    expect(within(preview).getByText('Name')).toBeTruthy();
  });

  it('removes a field', () => {
    render(<ConfigFormBuilder initialConfig={initial} />);
    expect(screen.getAllByRole('button', { name: /remove item/i }).length).toBe(1);
    fireEvent.click(screen.getByRole('button', { name: /remove item/i }));
    // The only item is gone — no item cards (hence no remove buttons) remain.
    // (Collapse-independent: the card body isn't mounted while collapsed.)
    expect(screen.queryByRole('button', { name: /remove item/i })).toBeNull();
  });

  it('columns trigger renders the current columns value', () => {
    // Radix Select cannot be driven by fireEvent.change; assert the trigger shows current value.
    // The popover open+click interaction is unreliable in jsdom, so we assert trigger text only.
    render(<ConfigFormBuilder initialConfig={initial} />);
    const trigger = screen.getByLabelText(/columns/i);
    expect(trigger.textContent).toContain('1');
  });

  it('switches to the Preview tab and renders the live form there', () => {
    render(<ConfigFormBuilder initialConfig={initial} />);
    fireEvent.click(screen.getByRole('tab', { name: /^preview$/i }));
    const preview = screen.getByTestId('config-form-preview');
    expect(within(preview).getByText('Name')).toBeTruthy();
  });

  it('JSON tab exposes a copy button', () => {
    render(<ConfigFormBuilder initialConfig={initial} />);
    fireEvent.click(screen.getByRole('tab', { name: /^json$/i }));
    expect(screen.getByRole('button', { name: /copy json/i })).toBeTruthy();
  });

  it('shows the config as JSON and applies edits back (round-trip)', () => {
    const onChange = vi.fn();
    render(<ConfigFormBuilder initialConfig={initial} onChange={onChange} />);
    fireEvent.click(screen.getByRole('tab', { name: /json/i }));
    const ta = screen.getByLabelText(/config json/i) as HTMLTextAreaElement;
    const next = { version: 1, fields: [{ key: 'email', label: 'Email', component: 'Input', dataType: 'string' }] };
    fireEvent.change(ta, { target: { value: JSON.stringify(next) } });
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ fields: [expect.objectContaining({ key: 'email' })] }));
  });

  it('shows an error for invalid JSON and does not apply it', () => {
    const onChange = vi.fn();
    render(<ConfigFormBuilder initialConfig={initial} onChange={onChange} />);
    fireEvent.click(screen.getByRole('tab', { name: /json/i }));
    fireEvent.change(screen.getByLabelText(/config json/i), { target: { value: '{ not json' } });
    expect(screen.getByText(/invalid/i)).toBeTruthy();
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe('ConfigFormBuilder fetcher threading', () => {
  // A config with a dataSource Select field — the fetcher returns canned country options.
  const withDataSource: FormConfig = {
    version: 1,
    sections: [
      {
        id: 'sec_1',
        rows: [
          {
            id: 'row_1',
            items: [
              {
                id: 'i_country',
                kind: 'field',
                key: 'country',
                label: { en: 'Country' },
                component: 'Select',
                dataType: 'string',
                dataSource: {
                  request: { url: '/api/countries' },
                  extract: { dialect: 'path', expr: 'data' },
                  optionLabel: 'name',
                  optionValue: 'code',
                  fallback: '無',
                },
              },
            ],
          },
        ],
      },
    ],
  };

  it('renders without error when fetcher + dataSource Select field are provided', async () => {
    const fetcher: DataSourceFetcher = vi.fn().mockResolvedValue({
      data: [
        { code: 'tw', name: 'Taiwan' },
        { code: 'jp', name: 'Japan' },
      ],
    });

    render(<ConfigFormBuilder initialConfig={withDataSource} fetcher={fetcher} />);

    // The preview panel is rendered (not the empty-state placeholder).
    const preview = screen.getByTestId('config-form-preview');
    expect(preview.textContent).not.toMatch(/preview will appear/i);

    // The Country label is visible in the preview (field was threaded through).
    await waitFor(() => {
      expect(within(preview).getByText('Country')).toBeTruthy();
    });

    // The fetcher was called with the dataSource request (Select options were loaded).
    expect(fetcher).toHaveBeenCalledWith(expect.objectContaining({ url: '/api/countries' }));
  });

  it('renders without error when no fetcher is provided (inert, shows fallback)', () => {
    // No fetcher → idle state → fallback text rendered in the trigger area or control.
    render(<ConfigFormBuilder initialConfig={withDataSource} />);
    const preview = screen.getByTestId('config-form-preview');
    expect(preview.textContent).not.toMatch(/preview will appear/i);
    // Country label is still visible — the field renders in idle/fallback state.
    expect(within(preview).getByText('Country')).toBeTruthy();
  });
});
