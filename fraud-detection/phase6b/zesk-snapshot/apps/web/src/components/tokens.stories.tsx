import type { Meta, StoryObj } from "@storybook/react";
import { AppearanceSettings } from "./preferences";

export default { title: "Foundations/Design tokens", parameters: { layout: "padded" } } satisfies Meta;
type Story = StoryObj;

const roles = ["bg", "bg-raised", "bg-sunken", "text", "text-muted", "border", "accent", "focus-ring", "success-text", "warning-text", "danger-text", "info-text"];

export const Palette: Story = {
  render: () => <section>
    <h2 className="text-2xl font-semibold">Theme colors</h2>
    <AppearanceSettings />
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">{roles.map(role =>
      <li key={role} className="app-card overflow-hidden">
        <div aria-hidden className="h-16" style={{ background: `var(--${role})` }} />
        <code className="block p-3 text-xs">--{role}</code>
      </li>
    )}</ul>
  </section>,
};

export const TypeScale: Story = {
  render: () => <section className="space-y-4">
    <h2 className="font-display text-4xl font-semibold">Campaign terms</h2>
    <p>Earn rewards for verified views.</p>
    <p className="text-xl tabular-nums">₹1,25,000</p>
    <p className="text-xs text-muted">Campaign budget</p>
  </section>,
};
