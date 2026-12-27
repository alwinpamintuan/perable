/** A measured keyframe. Angles use degrees and dimensions use CSS pixels. */
export type Keyframe = {
  id: string;
  at: number;
  hold?: number;
  x: number;
  y: number;
  width: number;
  angles: [pitch: number, yaw: number, roll: number];
};

export const clamp = (value: number) => Math.min(1, Math.max(0, value));
const mix = (from: number, to: number, t: number) => from + (to - from) * t;
export function smooth(value: number) {
  const t = clamp(value);
  return t * t * (3 - 2 * t);
}

const turnStart = 0.18;
const turnEnd = 0.82;
const modelWidth = 320;
const aspect = 688 / modelWidth;

/** Reserve the copy, a gap above the device and clearance for mobile browser chrome. */
export function mobileFrame(width: number, height: number, copyHeight: number) {
  const top = Math.max(height * 0.36, copyHeight + height * 0.105);
  const available = Math.max(0, height * 0.95 - top);
  const deviceHeight = Math.min(available, height * 0.43, width * 0.68 * aspect);
  return { width: deviceHeight / aspect, y: top + deviceHeight / 2 };
}

/** Base camera position for the close-ups. Leave enough screen
 * below the copy for both shared balances, even on shorter displays. */
export function dockedFrame(width: number, height: number, tallestCopy: number) {
  const maxWidth = Math.min(width * 0.9, 420);
  const top = Math.max(height / 2, height - maxWidth * 1.2, tallestCopy + 44);
  const visible = height - top;
  const deviceWidth = Math.min(maxWidth, visible / 1.06);
  return { top, width: deviceWidth, y: top + (deviceWidth * aspect) / 2 };
}

/** Widen the shot for the monthly chart, keeping the same bottom crop
 * and the net worth curve inside the remaining glass. */
export function overviewFrame(dock: ReturnType<typeof dockedFrame>, height: number) {
  const width = dock.width * 0.79;
  const top = dock.top + (height - dock.top) * 0.2;
  return { width, y: top + (width * aspect) / 2 };
}

/** Resolve any native scroll offset directly, including reverse scroll and anchor jumps. */
export function transitionAt<T extends Keyframe>(
  stops: readonly T[],
  scroll: number,
  mobile: boolean,
) {
  const next = stops.findIndex((stop) => stop.at > scroll);
  const index = next < 0 ? stops.length - 1 : Math.max(0, next - 1);
  const from = stops[index];
  const to = stops[index + 1] ?? from;
  const departure = from.at + (from.hold ?? 0);
  const progress = clamp((scroll - departure) / Math.max(1, to.at - departure));
  const toCenter = !mobile && to.id === 'overview';
  // The hero and exit keep moving outside the regular turn window.
  const canRest = index > 0 && from !== to && !(mobile && from.id === 'why');
  const restingAt =
    canRest && progress <= turnStart
      ? from
      : canRest && !toCenter && progress >= turnEnd
        ? to
        : undefined;
  return { from, to, index, progress, toCenter, restingAt };
}

export function poseAt(
  transition: ReturnType<typeof transitionAt>,
  scroll: number,
  start: number,
  height: number,
  mobile: boolean,
  docked = false,
) {
  const { from, to, index, progress, toCenter } = transition;
  // On phones the receipt scrolls away with the hero. The first product
  // screen follows its own copy into view, leaving the name reveal clear.
  if (mobile && (from.id === 'hero' || from.id === 'why')) {
    const entering = from.id === 'why';
    const anchor = entering ? to : from;
    const y = anchor.y + anchor.at - Math.max(start, scroll);
    const [pitch, yaw, roll] = anchor.angles;
    return {
      x: anchor.x,
      y,
      pitch,
      yaw,
      roll,
      scale: anchor.width / modelWidth,
      screenTop: y - (anchor.width * aspect) / 2,
      blend: entering ? 1 : 0,
      arc: 0,
      exit: 0,
      opacity: entering ? smooth(progress / 0.3) : 1 - smooth((progress - 0.32) / 0.6),
    };
  }
  const turn = smooth((progress - turnStart) / (turnEnd - turnStart));
  const travel = toCenter ? smooth((progress - 0.79) / 0.21) : smooth((progress - 0.33) / 0.34);
  const arc = Math.sin(turn * Math.PI);
  const exit = from === to && !docked ? smooth((scroll - from.at) / (height * 0.65)) : 0;
  const x = mix(from.x, to.x, travel);
  // Sweep under the Overview heading while it moves in from the left.
  const sweep = toCenter ? Math.sin(Math.PI * travel) : 0;
  const dip = sweep * height * 0.125;
  const y =
    mix(from.y, to.y, toCenter ? travel : turn) +
    Math.max(0, from.at - scroll) -
    Math.max(0, start - scroll) -
    arc * (docked ? 0 : mobile ? 6 : 14) +
    dip;
  // The chart crossing happens after the turn. Pull back during the dip
  // so the bottom edge of the phone stays inside the viewport.
  const crossover = toCenter ? sweep * 0.09 : from.x !== to.x && index > 0 ? arc * 0.17 : 0;
  const scale =
    (mix(from.width, to.width, turn) / modelWidth) * (1 - exit * 0.25) * (1 - crossover);
  // Pivot the handset inside the stationary dock. Present each screen
  // face-on at rest and switch captures at the peak of the turn.
  const swing = arc * (index % 2 ? -1 : 1);
  const pitch = mix(from.angles[0], to.angles[0], turn) - (docked ? 7 * arc : 0);
  const yaw = mix(from.angles[1], to.angles[1], turn) + swing * (docked ? 19 : mobile ? 9 : 18);
  const roll = mix(from.angles[2], to.angles[2], turn) + (docked ? 2.5 * swing : 0);
  const blend = smooth((progress - 0.43) / 0.14);
  return {
    x,
    y,
    scale,
    pitch,
    yaw,
    roll,
    blend,
    arc,
    exit,
    opacity: 1,
    screenTop: y - (scale * modelWidth * aspect) / 2,
  };
}
