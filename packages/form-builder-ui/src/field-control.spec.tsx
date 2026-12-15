import { describe, it, expect, vi, beforeAll } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { FieldControl, dateToISO, isoToDate } from './field-control';
import type { FieldConfig, DataSource, DataSourceFetcher } from '@orelvo/form-builder';

// jsdom shims for Radix UI components
beforeAll(() => {
  if (typeof Element !== 'undefined') {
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
    window.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  }
});

const inputField: FieldConfig = { key: 'name', label: 'Name', component: 'Input', dataType: 'string' };

describe('FieldControl', () => {
  it('renders an Input and reports changes', () => {
    const onChange = vi.fn();
    render(<FieldControl field={inputField} value="" onChange={onChange} />);
    const input = screen.getByRole('textbox') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'Ada' } });
    expect(onChange).toHaveBeenCalledWith('Ada');
  });

  it('renders a Date input with type=date', () => {
    const field: FieldConfig = { key: 'dob', label: 'DOB', component: 'Date', dataType: 'date' };
    const { container } = render(<FieldControl field={field} value="" onChange={() => {}} />);
    expect(container.querySelector('input[type="date"]')).toBeTruthy();
  });

  it('renders a Checkbox and reports boolean changes', () => {
    const field: FieldConfig = { key: 'agree', label: 'Agree', component: 'Checkbox', dataType: 'boolean' };
    const onChange = vi.fn();
    render(<FieldControl field={field} value={false} onChange={onChange} />);
    fireEvent.click(screen.getByRole('checkbox'));
    expect(onChange).toHaveBeenCalledWith(true);
  });

  it('renders a numeric Input with type="number"', () => {
    const field: FieldConfig = { key: 'age', label: 'Age', component: 'Input', dataType: 'numeric' };
    const { container } = render(<FieldControl field={field} value="" onChange={() => {}} />);
    expect(container.querySelector('input[type="number"]')).toBeTruthy();
  });

  it('Number — renders a spinbutton and calls onChange on change', () => {
    const field: FieldConfig = { key: 'qty', label: 'Qty', component: 'Number', dataType: 'numeric' };
    const onChange = vi.fn();
    render(<FieldControl field={field} value="" onChange={onChange} />);
    const input = screen.getByRole('spinbutton') as HTMLInputElement;
    expect(input).toBeTruthy();
    fireEvent.change(input, { target: { value: '42' } });
    expect(onChange).toHaveBeenCalledWith('42');
  });

  it('Number — clearing the input stores null, not ""', () => {
    const field: FieldConfig = { key: 'qty', label: 'Qty', component: 'Number', dataType: 'numeric' };
    const onChange = vi.fn();
    render(<FieldControl field={field} value="42" onChange={onChange} />);
    fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '' } });
    expect(onChange).toHaveBeenCalledWith(null);
  });

  it('Input + numeric — clearing stores null; Input + string still stores ""', () => {
    const onChange = vi.fn();
    const { unmount } = render(
      <FieldControl field={{ key: 'n', label: 'N', component: 'Input', dataType: 'numeric' }} value="5" onChange={onChange} />,
    );
    fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '' } });
    expect(onChange).toHaveBeenLastCalledWith(null);
    unmount();
    render(<FieldControl field={{ key: 's', label: 'S', component: 'Input', dataType: 'string' }} value="x" onChange={onChange} />);
    fireEvent.change(screen.getByRole('textbox'), { target: { value: '' } });
    expect(onChange).toHaveBeenLastCalledWith('');
  });

  it('Number — renders null as an empty input', () => {
    const field: FieldConfig = { key: 'qty', label: 'Qty', component: 'Number', dataType: 'numeric' };
    render(<FieldControl field={field} value={null} onChange={() => {}} />);
    expect((screen.getByRole('spinbutton') as HTMLInputElement).value).toBe('');
  });

  it('Email — renders an input with type="email"', () => {
    const field: FieldConfig = { key: 'email', label: 'Email', component: 'Email', dataType: 'string' };
    const { container } = render(<FieldControl field={field} value="" onChange={() => {}} />);
    expect(container.querySelector('input[type="email"]')).toBeTruthy();
  });

  it('Switch — renders a switch role and calls onChange(true) then onChange(false)', () => {
    const field: FieldConfig = { key: 'active', label: 'Active', component: 'Switch', dataType: 'boolean' };
    const onChange = vi.fn();
    const { rerender } = render(<FieldControl field={field} value={false} onChange={onChange} />);
    fireEvent.click(screen.getByRole('switch'));
    expect(onChange).toHaveBeenCalledWith(true);

    onChange.mockClear();
    rerender(<FieldControl field={field} value={true} onChange={onChange} />);
    fireEvent.click(screen.getByRole('switch'));
    expect(onChange).toHaveBeenCalledWith(false);
  });

  it('Radio — renders one radio per option and calls onChange with selected value', () => {
    const field: FieldConfig = {
      key: 'color',
      label: 'Color',
      component: 'Radio',
      dataType: 'string',
      options: [
        { label: 'Red', value: 'red' },
        { label: 'Blue', value: 'blue' },
      ],
    };
    const onChange = vi.fn();
    render(<FieldControl field={field} value="" onChange={onChange} />);
    const radios = screen.getAllByRole('radio');
    expect(radios).toHaveLength(2);
    fireEvent.click(radios[0]!);
    expect(onChange).toHaveBeenCalledWith('red');
  });

  it('DatePicker — renders a trigger button with placeholder when no value', () => {
    const field: FieldConfig = {
      key: 'dob',
      label: 'DOB',
      component: 'DatePicker',
      dataType: 'date',
      placeholder: 'Pick a date',
    };
    render(<FieldControl field={field} value="" onChange={() => {}} />);
    const btn = screen.getByRole('button');
    expect(btn).toBeTruthy();
    expect(btn.textContent).toContain('Pick a date');
  });

  it('DatePicker — renders trigger button showing the ISO date value', () => {
    const field: FieldConfig = {
      key: 'dob',
      label: 'DOB',
      component: 'DatePicker',
      dataType: 'date',
    };
    render(<FieldControl field={field} value="2024-03-15" onChange={() => {}} />);
    const btn = screen.getByRole('button');
    expect(btn.textContent).toContain('2024-03-15');
  });
});

const ds: DataSource = {
  request: { url: 'http://example.com/api' },
  extract: { dialect: 'path', expr: 'items' },
  optionLabel: 'name',
  optionValue: 'id',
};

describe('FieldControl with dataSource', () => {
  it('Radio + dataSource + resolving fetcher → renders fetched options as radios after load', async () => {
    const fetcher: DataSourceFetcher = vi.fn().mockResolvedValue({
      items: [{ id: 'a', name: 'Alpha' }, { id: 'b', name: 'Beta' }],
    });
    const field: FieldConfig = {
      key: 'choice',
      label: 'Choice',
      component: 'Radio',
      dataType: 'string',
      dataSource: ds,
    };
    render(<FieldControl field={field} value="" onChange={() => {}} fetcher={fetcher} />);
    await waitFor(() => expect(screen.getAllByRole('radio')).toHaveLength(2));
    expect(screen.getByLabelText('Alpha')).toBeTruthy();
    expect(screen.getByLabelText('Beta')).toBeTruthy();
  });

  it('Radio + dataSource + rejecting fetcher → shows fallback text', async () => {
    const fetcher: DataSourceFetcher = vi.fn().mockRejectedValue(new Error('Network error'));
    const field: FieldConfig = {
      key: 'choice',
      label: 'Choice',
      component: 'Radio',
      dataType: 'string',
      dataSource: { ...ds, fallback: '無可選項' },
    };
    render(<FieldControl field={field} value="" onChange={() => {}} fetcher={fetcher} />);
    await waitFor(() => expect(screen.getByText('無可選項')).toBeTruthy());
  });

  it('Radio + dataSource, ready but empty options → shows fallback', async () => {
    const fetcher: DataSourceFetcher = vi.fn().mockResolvedValue({ items: [] });
    const field: FieldConfig = {
      key: 'choice',
      label: 'Choice',
      component: 'Radio',
      dataType: 'string',
      dataSource: { ...ds, fallback: 'N/A' },
    };
    render(<FieldControl field={field} value="" onChange={() => {}} fetcher={fetcher} />);
    await waitFor(() => expect(screen.getByText('N/A')).toBeTruthy());
  });

  it('Radio without dataSource → static options unchanged', () => {
    const field: FieldConfig = {
      key: 'color',
      label: 'Color',
      component: 'Radio',
      dataType: 'string',
      options: [{ label: 'Red', value: 'red' }, { label: 'Blue', value: 'blue' }],
    };
    render(<FieldControl field={field} value="" onChange={() => {}} />);
    expect(screen.getAllByRole('radio')).toHaveLength(2);
    expect(screen.getByLabelText('Red')).toBeTruthy();
    expect(screen.getByLabelText('Blue')).toBeTruthy();
  });
});

describe('CheckboxGroup', () => {
  const checkboxGroupField: FieldConfig = {
    key: 'tags',
    label: 'Tags',
    component: 'CheckboxGroup',
    dataType: 'string',
    options: [
      { label: 'Alpha', value: 'a' },
      { label: 'Beta', value: 'b' },
    ],
  };

  it('renders one checkbox per option', () => {
    render(<FieldControl field={checkboxGroupField} value={[]} onChange={() => {}} />);
    expect(screen.getAllByRole('checkbox')).toHaveLength(2);
    expect(screen.getByLabelText('Alpha')).toBeTruthy();
    expect(screen.getByLabelText('Beta')).toBeTruthy();
  });

  it('checking unchecked option calls onChange with value added to array', () => {
    const onChange = vi.fn();
    render(<FieldControl field={checkboxGroupField} value={[]} onChange={onChange} />);
    fireEvent.click(screen.getByLabelText('Alpha'));
    expect(onChange).toHaveBeenCalledWith(['a']);
  });

  it('unchecking checked option calls onChange with value removed from array', () => {
    const onChange = vi.fn();
    render(<FieldControl field={checkboxGroupField} value={['a', 'b']} onChange={onChange} />);
    fireEvent.click(screen.getByLabelText('Alpha'));
    expect(onChange).toHaveBeenCalledWith(['b']);
  });

  it('checking second option appends to existing array', () => {
    const onChange = vi.fn();
    render(<FieldControl field={checkboxGroupField} value={['a']} onChange={onChange} />);
    fireEvent.click(screen.getByLabelText('Beta'));
    expect(onChange).toHaveBeenCalledWith(['a', 'b']);
  });
});

describe('TagList', () => {
  const tagListField: FieldConfig = {
    key: 'items',
    label: 'Items',
    component: 'TagList',
    dataType: 'string',
    options: [{ label: 'Foo', value: 'foo' }, { label: 'Bar', value: 'bar' }],
  };

  it('renders a TagInput element', () => {
    const { container } = render(<FieldControl field={tagListField} value={[]} onChange={() => {}} />);
    expect(container.querySelector('[data-slot="tag-input"]')).toBeTruthy();
  });

  it('passes existing value tags to TagInput', () => {
    render(<FieldControl field={tagListField} value={['foo']} onChange={() => {}} />);
    expect(screen.getByText('Foo')).toBeTruthy();
  });

  it('readOnly TagList has aria-readonly on the container and is effectively disabled', () => {
    const field: FieldConfig = { ...tagListField, readOnly: true };
    const { container } = render(<FieldControl field={field} value={[]} onChange={() => {}} />);
    const tagInput = container.querySelector('[data-slot="tag-input"]');
    expect(tagInput).toBeTruthy();
    expect(tagInput!.getAttribute('aria-readonly')).toBe('true');
    // effectiveDisabled=true means the trigger button is disabled
    const trigger = container.querySelector('button');
    expect((trigger as HTMLButtonElement).disabled).toBe(true);
  });
});

describe('description / disabled / readOnly cross-cutting', () => {
  it('renders description text below the control', () => {
    const field: FieldConfig = { ...inputField, description: 'help me' };
    render(<FieldControl field={field} value="" onChange={() => {}} />);
    expect(screen.getByText('help me')).toBeTruthy();
  });

  it('disabled Input is disabled', () => {
    const field: FieldConfig = { ...inputField, disabled: true };
    render(<FieldControl field={field} value="" onChange={() => {}} />);
    expect((screen.getByRole('textbox') as HTMLInputElement).disabled).toBe(true);
  });

  it('readOnly Input has readonly attribute and is not disabled', () => {
    const field: FieldConfig = { ...inputField, readOnly: true };
    render(<FieldControl field={field} value="" onChange={() => {}} />);
    const input = screen.getByRole('textbox') as HTMLInputElement;
    expect(input.readOnly).toBe(true);
    expect(input.disabled).toBe(false);
  });

  it('readOnly Textarea has readonly attribute', () => {
    const field: FieldConfig = { key: 'bio', label: 'Bio', component: 'Textarea', dataType: 'string', readOnly: true };
    const { container } = render(<FieldControl field={field} value="" onChange={() => {}} />);
    expect((container.querySelector('textarea') as HTMLTextAreaElement).readOnly).toBe(true);
  });

  it('readOnly Select trigger has aria-readonly="true" and is disabled', () => {
    const field: FieldConfig = {
      key: 'x',
      label: 'X',
      component: 'Select',
      dataType: 'string',
      options: [{ label: 'One', value: '1' }],
      readOnly: true,
    };
    render(<FieldControl field={field} value="" onChange={() => {}} />);
    const trigger = screen.getByRole('combobox');
    expect(trigger.getAttribute('aria-readonly')).toBe('true');
    expect((trigger as HTMLButtonElement).disabled).toBe(true);
  });

  it('readOnly CheckboxGroup items have aria-readonly and are disabled', () => {
    const field: FieldConfig = {
      key: 'cg',
      label: 'CG',
      component: 'CheckboxGroup',
      dataType: 'string',
      options: [{ label: 'A', value: 'a' }],
      readOnly: true,
    };
    render(<FieldControl field={field} value={[]} onChange={() => {}} />);
    const cb = screen.getByRole('checkbox') as HTMLButtonElement;
    expect(cb.getAttribute('aria-readonly')).toBe('true');
    expect(cb.disabled).toBe(true);
  });

  it('readOnly Switch has aria-readonly and is disabled', () => {
    const field: FieldConfig = { key: 'sw', label: 'SW', component: 'Switch', dataType: 'boolean', readOnly: true };
    render(<FieldControl field={field} value={false} onChange={() => {}} />);
    const sw = screen.getByRole('switch') as HTMLButtonElement;
    expect(sw.getAttribute('aria-readonly')).toBe('true');
    expect(sw.disabled).toBe(true);
  });

  it('readOnly DatePicker trigger button has aria-readonly and is disabled', () => {
    const field: FieldConfig = { key: 'dp', label: 'DP', component: 'DatePicker', dataType: 'date', readOnly: true };
    render(<FieldControl field={field} value="" onChange={() => {}} />);
    const btn = screen.getByRole('button') as HTMLButtonElement;
    expect(btn.getAttribute('aria-readonly')).toBe('true');
    expect(btn.disabled).toBe(true);
  });
});

describe('dateToISO / isoToDate (local-date, no UTC shift)', () => {
  it('dateToISO formats a local Date as yyyy-mm-dd', () => {
    expect(dateToISO(new Date(2026, 5, 28))).toBe('2026-06-28');
  });

  it('round-trips an ISO string through isoToDate → dateToISO unchanged', () => {
    expect(dateToISO(isoToDate('2026-06-28')!)).toBe('2026-06-28');
  });

  it('isoToDate returns undefined for empty/invalid input', () => {
    expect(isoToDate(undefined)).toBeUndefined();
    expect(isoToDate('')).toBeUndefined();
  });
});
