import type { StorybookConfig } from "@storybook/react-vite";

const config: StorybookConfig = {
  stories: ["../app/frontend/**/*.stories.@(ts|tsx)"],

  addons: ["@storybook/addon-themes"],

  // 見本の画像。本番に配る public/ には置かない。
  staticDirs: ["./static"],

  framework: "@storybook/react-vite",

  core: {
    builder: {
      name: "@storybook/builder-vite",
      options: {
        viteConfigPath: ".storybook/vite.config.ts",
      },
    },
  },
};

export default config;
