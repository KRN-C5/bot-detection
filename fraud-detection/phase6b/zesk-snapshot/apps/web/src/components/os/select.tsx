"use client";

import * as React from "react";
import * as SelectPrimitive from "@radix-ui/react-select";
import * as PopoverPrimitive from "@radix-ui/react-popover";
import { Check, ChevronDown, Search } from "lucide-react";
import { cn } from "@/lib/utils";

export interface Option<V extends string = string> {
  value: V;
  label: string;
  /** A one-line caption under the label. */
  hint?: string | undefined;
  icon?: React.ReactNode;
  disabled?: boolean | undefined;
}

interface ListboxProps<V extends string> {
  value: V | undefined;
  onValueChange: (value: V) => void;
  options: ReadonlyArray<Option<V>>;
  placeholder?: string | undefined;
  id?: string | undefined;
  name?: string | undefined;
  disabled?: boolean | undefined;
  size?: "sm" | "md" | undefined;
  className?: string | undefined;
  "aria-label"?: string | undefined;
  "aria-labelledby"?: string | undefined;
  "aria-invalid"?: boolean | undefined;
  "aria-describedby"?: string | undefined;
  /** Lists longer than this get a search field. */
  searchThreshold?: number | undefined;
}

/**
 * The single-choice list used everywhere in Zesk. Radix Select supplies keyboard
 * navigation, typeahead and focus return; the surface is ours. Long lists become a
 * searchable popover instead.
 */
export function Listbox<V extends string>({
  value,
  onValueChange,
  options,
  placeholder = "Choose",
  size = "md",
  className,
  searchThreshold = 9,
  ...rest
}: ListboxProps<V>) {
  if (options.length > searchThreshold) {
    return (
      <SearchListbox
        value={value}
        onValueChange={onValueChange}
        options={options}
        placeholder={placeholder}
        size={size}
        className={className}
        {...rest}
      />
    );
  }
  const selected = options.find((option) => option.value === value);
  return (
    <SelectPrimitive.Root value={value} onValueChange={(next) => onValueChange(next as V)} disabled={rest.disabled} name={rest.name}>
      <SelectPrimitive.Trigger
        id={rest.id}
        aria-label={rest["aria-label"]}
        aria-labelledby={rest["aria-labelledby"]}
        aria-invalid={rest["aria-invalid"]}
        aria-describedby={rest["aria-describedby"]}
        className={cn("os-select", size === "sm" && "os-select-sm", className)}
      >
        <span className="os-select-value">
          {selected?.icon ? <span className="os-select-icon">{selected.icon}</span> : null}
          <SelectPrimitive.Value placeholder={<span className="os-select-placeholder">{placeholder}</span>}>
            {selected?.label}
          </SelectPrimitive.Value>
        </span>
        <SelectPrimitive.Icon className="os-select-chevron">
          <ChevronDown size={14} aria-hidden />
        </SelectPrimitive.Icon>
      </SelectPrimitive.Trigger>
      <SelectPrimitive.Portal>
        <SelectPrimitive.Content position="popper" sideOffset={6} collisionPadding={10} className="os-pop os-menu">
          <SelectPrimitive.Viewport className="os-menu-viewport">
            {options.map((option) => (
              <SelectPrimitive.Item key={option.value} value={option.value} disabled={option.disabled} className="os-menu-item">
                {option.icon ? <span className="os-menu-icon">{option.icon}</span> : null}
                <span className="os-menu-text">
                  <SelectPrimitive.ItemText>{option.label}</SelectPrimitive.ItemText>
                  {option.hint ? <span className="os-menu-hint">{option.hint}</span> : null}
                </span>
                <SelectPrimitive.ItemIndicator className="os-menu-check">
                  <Check size={14} aria-hidden strokeWidth={2.5} />
                </SelectPrimitive.ItemIndicator>
              </SelectPrimitive.Item>
            ))}
          </SelectPrimitive.Viewport>
        </SelectPrimitive.Content>
      </SelectPrimitive.Portal>
    </SelectPrimitive.Root>
  );
}

/** Searchable single or multiple choice, as a combobox over a listbox. */
function SearchListbox<V extends string>({
  value,
  onValueChange,
  options,
  placeholder,
  size,
  className,
  ...rest
}: ListboxProps<V>) {
  const selected = options.find((option) => option.value === value);
  return (
    <ChoicePopover
      options={options}
      selected={value ? [value] : []}
      onToggle={(next, close) => {
        onValueChange(next);
        close();
      }}
      trigger={
        <button
          type="button"
          id={rest.id}
          disabled={rest.disabled}
          aria-label={rest["aria-label"]}
          aria-labelledby={rest["aria-labelledby"]}
          aria-invalid={rest["aria-invalid"]}
          aria-describedby={rest["aria-describedby"]}
          className={cn("os-select", size === "sm" && "os-select-sm", className)}
        >
          <span className="os-select-value">
            {selected?.icon ? <span className="os-select-icon">{selected.icon}</span> : null}
            {selected ? selected.label : <span className="os-select-placeholder">{placeholder}</span>}
          </span>
          <ChevronDown size={14} aria-hidden className="os-select-chevron" />
        </button>
      }
    />
  );
}

/** Multiple choice with search, for platforms, categories and permissions filters. */
export function MultiSelect<V extends string>({
  values,
  onChange,
  options,
  placeholder = "Any",
  label,
  className,
  size = "md",
}: {
  values: V[];
  onChange: (values: V[]) => void;
  options: ReadonlyArray<Option<V>>;
  placeholder?: string;
  label: string;
  className?: string;
  size?: "sm" | "md";
}) {
  const summary =
    values.length === 0
      ? placeholder
      : values.length === 1
        ? options.find((option) => option.value === values[0])?.label ?? placeholder
        : `${values.length} selected`;
  return (
    <ChoicePopover
      multiple
      options={options}
      selected={values}
      onToggle={(value) => onChange(values.includes(value) ? values.filter((item) => item !== value) : [...values, value])}
      onClear={values.length ? () => onChange([]) : undefined}
      trigger={
        <button type="button" aria-label={`${label}: ${summary}`} className={cn("os-select", size === "sm" && "os-select-sm", className)}>
          <span className={cn("os-select-value", values.length === 0 && "os-select-placeholder")}>{summary}</span>
          <ChevronDown size={14} aria-hidden className="os-select-chevron" />
        </button>
      }
    />
  );
}

function ChoicePopover<V extends string>({
  options,
  selected,
  onToggle,
  onClear,
  trigger,
  multiple = false,
}: {
  options: ReadonlyArray<Option<V>>;
  selected: V[];
  onToggle: (value: V, close: () => void) => void;
  onClear?: (() => void) | undefined;
  trigger: React.ReactElement;
  multiple?: boolean;
}) {
  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const [active, setActive] = React.useState(0);
  const listId = React.useId();
  const showSearch = options.length > 7;
  const filtered = React.useMemo(() => {
    const needle = query.trim().toLowerCase();
    return needle ? options.filter((option) => option.label.toLowerCase().includes(needle)) : options;
  }, [options, query]);
  const close = React.useCallback(() => setOpen(false), []);

  React.useEffect(() => {
    if (!open) {
      setQuery("");
      setActive(Math.max(0, options.findIndex((option) => option.value === selected[0])));
    }
  }, [open, options, selected]);

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActive((index) => Math.min(filtered.length - 1, index + 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((index) => Math.max(0, index - 1));
    } else if (event.key === "Enter" || (event.key === " " && !showSearch)) {
      event.preventDefault();
      const option = filtered[active];
      if (option && !option.disabled) onToggle(option.value, close);
    }
  };

  React.useEffect(() => {
    if (!open) return;
    document.getElementById(`${listId}-${active}`)?.scrollIntoView({ block: "nearest" });
  }, [active, open, listId]);

  return (
    <PopoverPrimitive.Root open={open} onOpenChange={setOpen}>
      <PopoverPrimitive.Trigger asChild>{trigger}</PopoverPrimitive.Trigger>
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          align="start"
          sideOffset={6}
          collisionPadding={10}
          className="os-pop os-menu os-menu-search"
          onKeyDown={onKeyDown}
          onOpenAutoFocus={(event) => {
            if (!showSearch) {
              event.preventDefault();
              (event.currentTarget as HTMLElement | null)?.querySelector<HTMLElement>("[role=listbox]")?.focus();
            }
          }}
        >
          {showSearch ? (
            <label className="os-menu-searchfield">
              <Search size={14} aria-hidden />
              <input
                autoFocus
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setActive(0);
                }}
                placeholder="Search"
                role="combobox"
                aria-expanded
                aria-controls={listId}
                aria-activedescendant={filtered[active] ? `${listId}-${active}` : undefined}
                aria-autocomplete="list"
              />
            </label>
          ) : null}
          <div id={listId} role="listbox" tabIndex={-1} aria-multiselectable={multiple || undefined} className="os-menu-viewport">
            {filtered.length === 0 ? <p className="os-menu-empty">No matches</p> : null}
            {filtered.map((option, index) => {
              const isSelected = selected.includes(option.value);
              return (
                <div
                  key={option.value}
                  id={`${listId}-${index}`}
                  role="option"
                  aria-selected={isSelected}
                  aria-disabled={option.disabled || undefined}
                  data-highlighted={index === active ? "" : undefined}
                  className="os-menu-item"
                  onPointerMove={() => setActive(index)}
                  onClick={() => !option.disabled && onToggle(option.value, close)}
                >
                  {multiple ? (
                    <span className="os-check" data-checked={isSelected || undefined} aria-hidden>
                      <Check size={11} strokeWidth={3} />
                    </span>
                  ) : null}
                  {option.icon ? <span className="os-menu-icon">{option.icon}</span> : null}
                  <span className="os-menu-text">
                    <span>{option.label}</span>
                    {option.hint ? <span className="os-menu-hint">{option.hint}</span> : null}
                  </span>
                  {!multiple && isSelected ? <Check size={14} aria-hidden strokeWidth={2.5} className="os-menu-check" /> : null}
                </div>
              );
            })}
          </div>
          {multiple && onClear ? (
            <div className="os-menu-foot">
              <button type="button" onClick={onClear}>
                Clear
              </button>
              <button type="button" onClick={close}>
                Done
              </button>
            </div>
          ) : null}
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
}

/**
 * Drop-in replacement for a native <select>: reads its <option> children and keeps a
 * hidden native select in step, so react-hook-form `register`, `name` and form posts keep
 * working while the visible control is the Zesk list.
 */
export const NativeSelect = React.forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(
  function NativeSelect({ children, className, value, defaultValue, onChange, id, disabled, name, ...rest }, forwardedRef) {
    const innerRef = React.useRef<HTMLSelectElement | null>(null);
    const options = React.useMemo(() => {
      const list: Option[] = [];
      React.Children.forEach(children, (child) => {
        if (!React.isValidElement<{ value?: string; children?: React.ReactNode; disabled?: boolean }>(child)) return;
        const optionValue = String(child.props.value ?? "");
        const label = typeof child.props.children === "string" ? child.props.children : React.Children.toArray(child.props.children).join("");
        list.push({ value: optionValue, label, disabled: child.props.disabled });
      });
      return list;
    }, [children]);
    const [internal, setInternal] = React.useState<string>(String(value ?? defaultValue ?? options[0]?.value ?? ""));
    const current = value !== undefined ? String(value) : internal;

    React.useEffect(() => {
      const element = innerRef.current;
      if (value === undefined && element && element.value !== internal) setInternal(element.value);
    });

    const setRefs = (element: HTMLSelectElement | null) => {
      innerRef.current = element;
      if (typeof forwardedRef === "function") forwardedRef(element);
      else if (forwardedRef) forwardedRef.current = element;
    };

    const choose = (next: string) => {
      const element = innerRef.current;
      setInternal(next);
      if (!element) return;
      const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")?.set;
      setter?.call(element, next);
      element.dispatchEvent(new Event("change", { bubbles: true }));
    };

    return (
      <>
        <select
          ref={setRefs}
          name={name}
          value={value}
          defaultValue={value === undefined ? defaultValue : undefined}
          onChange={onChange}
          tabIndex={-1}
          aria-hidden
          className="os-hidden-select"
          disabled={disabled}
        >
          {children}
        </select>
        <Listbox
          id={id}
          value={current}
          onValueChange={choose}
          options={options}
          disabled={disabled}
          className={className?.replace(/\bapp-input\b/g, "")}
          aria-label={rest["aria-label"]}
          aria-labelledby={rest["aria-labelledby"]}
          aria-invalid={rest["aria-invalid"] === true || rest["aria-invalid"] === "true"}
          aria-describedby={rest["aria-describedby"]}
        />
      </>
    );
  },
);
