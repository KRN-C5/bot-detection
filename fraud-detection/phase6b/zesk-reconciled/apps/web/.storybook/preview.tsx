import type { Preview } from "@storybook/react";
import "../src/app/globals.css";
import "../src/app/product-theme.css";
import "../src/app/foundation.css";
import { MotionProvider } from "../src/components/preferences";

const preview: Preview = {
  decorators: [(Story) => <MotionProvider initialTheme="system" initialReduce={false}><Story /></MotionProvider>],
  parameters: {
    controls: {
      matchers: {
        color: /(background|color)$/i,
        date: /Date$/i,
      },
    },
    backgrounds: {
      default: "paper",
      values: [
        { name: "paper", value: "#F7F5F1" },
        { name: "white", value: "#FFFFFF" },
        { name: "ink", value: "#0B0B0B" },
      ],
    },
    a11y: {
      test: "todo",
    },
    layout: "centered",
  },
};

export default preview;
