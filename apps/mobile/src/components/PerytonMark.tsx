import React from 'react';
import Svg, {
  Circle,
  Defs,
  G,
  Line,
  LinearGradient,
  Path,
  RadialGradient,
  Stop,
} from 'react-native-svg';

interface PerytonMarkProps {
  size?: number;
  showReticle?: boolean;
}

export function PerytonMark({ size = 64, showReticle = true }: PerytonMarkProps) {
  const tx = showReticle ? 12.1 : -191.15;
  const ty = showReticle ? 76.9 : -72.7;
  const sc = showReticle ? 0.36 : 0.66;

  return (
    <Svg width={size} height={size} viewBox="0 0 512 512" fill="none">
      <Defs>
        <LinearGradient id="pm-metal" x1="390" y1="155" x2="860" y2="820" gradientUnits="userSpaceOnUse">
          <Stop offset="0%" stopColor="#F2F7FF" />
          <Stop offset="34%" stopColor="#99CCFF" />
          <Stop offset="72%" stopColor="#0F52BA" />
          <Stop offset="100%" stopColor="#000871" />
        </LinearGradient>
        <LinearGradient id="pm-rim" x1="380" y1="810" x2="960" y2="170" gradientUnits="userSpaceOnUse">
          <Stop offset="0%" stopColor="#ADFFFF" />
          <Stop offset="48%" stopColor="#52E8FF" />
          <Stop offset="100%" stopColor="#007FFF" />
        </LinearGradient>
        <RadialGradient id="pm-eye" cx="50%" cy="50%" r="50%">
          <Stop offset="0%" stopColor="#FFFFFF" />
          <Stop offset="45%" stopColor="#0AFFFF" />
          <Stop offset="100%" stopColor="#007FFF" />
        </RadialGradient>
      </Defs>

      {showReticle ? (
        <G opacity={0.55}>
          <Circle cx={256} cy={256} r={192} stroke="#70B8FF" strokeWidth={1.5} strokeOpacity={0.5} />
          <Line x1={256} y1={36} x2={256} y2={112} stroke="#99CCFF" strokeWidth={1.5} strokeOpacity={0.5} />
          <Line x1={256} y1={400} x2={256} y2={476} stroke="#99CCFF" strokeWidth={1.5} strokeOpacity={0.5} />
          <Line x1={36} y1={256} x2={112} y2={256} stroke="#99CCFF" strokeWidth={1.5} strokeOpacity={0.5} />
          <Line x1={400} y1={256} x2={476} y2={256} stroke="#99CCFF" strokeWidth={1.5} strokeOpacity={0.5} />
          <Circle cx={256} cy={40} r={3} fill="#E8F1FF" />
          <Circle cx={256} cy={472} r={3} fill="#E8F1FF" />
          <Circle cx={40} cy={256} r={3} fill="#E8F1FF" />
          <Circle cx={472} cy={256} r={3} fill="#E8F1FF" />
        </G>
      ) : null}

      <G translateX={tx} translateY={ty} scale={sc}>
        <G fill="url(#pm-metal)" stroke="url(#pm-rim)" strokeWidth={2.4} strokeLinejoin="round">
          <Path d="M572 331 Q675 235 824 157 Q739 231 731 305 Z" />
          <Path d="M568 401 Q629 346 722 325 Q839 307 976 328 Q859 350 796 397 Q746 436 748 469 Q638 444 568 401 Z" />
          <Path d="M623 257 L544 350 L630 332 Q571 363 544 402 Q598 445 679 469 Q674 486 675 505 Q683 484 695 473 L851 514 Q745 537 722 600 L674 571 L687 594 L680 605 L698 602 Q728 624 760 638 L651 694 Q593 691 553 678 L586 638 L537 661 Q574 606 573 573 Q572 536 536 512 Q572 502 576 474 L588 456 L566 461 Q569 482 545 495 Q524 503 481 511 Q438 520 421 545 Q411 557 418 572 Q390 551 381 527 Q375 510 381 489 Q420 463 430 435 Q434 406 445 394 Q526 326 623 257 Z" />
          <Path d="M537 692 Q575 705 623 708 Q546 762 491 838 Q498 765 537 692 Z" />
        </G>
        <Path fill="#04060D" d="M445 450 L456 425 L512 398 L490 429 Q478 442 445 450 Z" />
        <Path fill="url(#pm-eye)" d="M464 437 Q475 425 494 420 Q489 438 464 437 Z" />
        <Path fill="#080D1A" d="M398 501 Q398 488 412 482 Q410 493 398 501 Z" />
      </G>
    </Svg>
  );
}
