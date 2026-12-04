"use client";

import * as React from "react";
import * as Menu from "@radix-ui/react-dropdown-menu";
import { cn } from "@/lib/utils";

export interface MenuAction {
  label: string;
  icon?: React.ReactNode;
  onSelect: () => void;
  destructive?: boolean;
  disabled?: boolean;
}

/** Contextual action menu: row actions in tables, overflow menus on cards. */
export function ActionMenu({
  trigger,
  actions,
  align = "end",
  label,
}: {
  trigger: React.ReactElement;
  actions: ReadonlyArray<MenuAction | "separator">;
  align?: "start" | "end";
  label?: string;
}) {
  return (
    <Menu.Root>
      <Menu.Trigger asChild>{trigger}</Menu.Trigger>
      <Menu.Portal>
        <Menu.Content align={align} sideOffset={6} collisionPadding={10} className="os-pop os-menu" aria-label={label}>
          <div className="os-menu-viewport">
            {actions.map((action, index) =>
              action === "separator" ? (
                <Menu.Separator key={`sep-${index}`} className="os-menu-sep" />
              ) : (
                <Menu.Item
                  key={action.label}
                  disabled={action.disabled}
                  onSelect={action.onSelect}
                  className={cn("os-menu-item", action.destructive && "os-menu-item-danger")}
                >
                  {action.icon ? <span className="os-menu-icon">{action.icon}</span> : null}
                  <span className="os-menu-text">{action.label}</span>
                </Menu.Item>
              ),
            )}
          </div>
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}
