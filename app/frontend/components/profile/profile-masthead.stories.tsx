import { sampleProfile } from "./profile-fixture";
import { ProfileMasthead } from "./profile-masthead";
import type { Meta, StoryObj } from "@storybook/react-vite";

const meta: Meta<typeof ProfileMasthead> = {
  title: "Profile/ProfileMasthead",
  component: ProfileMasthead,
  args: {
    profile: {
      ...sampleProfile,
      name: "吉田 周平",
      displayName: "吉田 周平 (Shuhei YOSHIDA)",
      identity: { ...sampleProfile.identity, nameEn: "Shuhei YOSHIDA" },
    },
    sourceLine: "出典: 本人",
  },
  decorators: [
    (Story) => (
      // デザインシステムの面の上に載る部品なので、面のトークンを与える。
      <div className="sheet w-full bg-base-100">
        <div className="sheet-page">
          <Story />
        </div>
      </div>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof meta>;

/** 脇の欄が無いとき。名前と絵の 2 列になる。 */
export const Default: Story = {};

/** 脇の欄に基本データを渡したとき。 */
export const WithAside: Story = {
  args: {
    children: <p>吉田 周平 (よしだ しゅうへい) は、日本の Web 開発者。</p>,
  },
};

/** 欧文の名前を書いていないとき。和文の名前だけを大きく出す。 */
export const WithoutEnglishName: Story = {
  args: { profile: sampleProfile },
};

export const Narrow: Story = {
  globals: { viewport: { value: "mobile1", isRotated: false } },
};
