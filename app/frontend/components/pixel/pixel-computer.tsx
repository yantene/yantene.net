/**
 * ドットで描いた計算機。作ったもの (Works) の札の絵。
 *
 * 升目は 24 × 20。色は CSS から受ける (`currentColor` が輪郭、`--pixel-fill` が画面と
 * 筐体の塗り、`--pixel-accent` が画面の字)。飾りなので読み上げには出さない。
 */
export function PixelComputer({ className }: { readonly className?: string }): React.JSX.Element {
  return (
    <svg
      className={className}
      viewBox="0 0 24 20"
      shapeRendering="crispEdges"
      aria-hidden="true"
      focusable="false"
    >
      {/* 画面の筐体 */}
      <path fill="currentColor" d="M4 0h16v1h1v11h-1v1H4v-1H3V1h1z" />
      <path className="pixel-computer-body" d="M4 1h16v11H4z" />
      <path fill="currentColor" d="M5 2h14v8H5z" />
      {/* 画面の字 >_ */}
      <path
        className="pixel-computer-glyph"
        d="M7 4h1v1h1v1h1v1H9v1H8v1H7V8h1V7h1V6H8V5H7zM11 8h4v1h-4z"
      />
      <path fill="currentColor" d="M16 11h2v1h-2z" />
      {/* 首と台 */}
      <path fill="currentColor" d="M10 13h4v2h-4zM7 15h10v1H7z" />
      {/* 鍵盤 */}
      <path fill="currentColor" d="M2 17h20v1h1v2H1v-2h1z" />
      <path className="pixel-computer-body" d="M2 18h20v1H2z" />
      <path
        fill="currentColor"
        d="M4 18h1v1H4zM6 18h1v1H6zM8 18h8v1H8zM17 18h1v1h-1zM19 18h1v1h-1z"
      />
    </svg>
  );
}
