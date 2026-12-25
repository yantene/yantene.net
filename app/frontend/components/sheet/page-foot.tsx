import CityscapeSvg from "~/frontend/assets/cityscape.svg?react";

/**
 * ページの終わりの帯。街の線画。面 (デザインシステム) の上のページは、どれもフッターの
 * 手前にこれを置く。
 *
 * 飾りなので読み上げからは隠す。
 */
export function PageFoot(): React.JSX.Element {
  return (
    <div className="sheet-skyline" aria-hidden="true">
      <CityscapeSvg className="sheet-skyline-svg" preserveAspectRatio="xMidYMax slice" />
    </div>
  );
}
