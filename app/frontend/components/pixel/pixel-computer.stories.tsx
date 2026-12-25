import type { Meta, StoryObj } from "@storybook/react-vite";
import { PixelComputer } from "./pixel-computer";

const meta = {
  title: "Pixel/PixelComputer",
  component: PixelComputer,
  args: { className: "h-24 w-auto text-base-content" },
} satisfies Meta<typeof PixelComputer>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};
