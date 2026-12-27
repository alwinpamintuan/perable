export function turnLetters(
  layer: HTMLElement,
  name: string,
  phase: 'in' | 'out' | 'open' | 'turn' | 'idle' | 'still',
) {
  const turnEase = 'cubic-bezier(0.77, 0, 0.175, 1)';
  const idle = phase === 'idle';
  const reuse = idle && layer.childElementCount > 0;
  const letters = reuse
    ? Array.from(layer.children)
    : Array.from(name, (letter) => {
        const span = document.createElement('span');
        span.className = 'page-letter';
        span.textContent = letter;
        return span;
      });
  if (!reuse) layer.replaceChildren(...letters);
  if (phase === 'still') return [];
  const entering = phase !== 'out';
  const opening = phase === 'open';
  const flipInPlace = phase === 'turn' || idle;
  const stagger = Math.min(
    60,
    (opening || flipInPlace ? 360 : 210) / Math.max(1, letters.length - 1),
  );
  const ease = getComputedStyle(layer).getPropertyValue('--ease');
  const flat = {
    transform: idle
      ? 'perspective(4em) rotateX(0deg)'
      : 'perspective(4em) rotateZ(0deg) translateY(0) rotateX(0deg)',
    opacity: 1,
  };
  const folded = {
    transform: entering
      ? 'perspective(4em) rotateZ(8deg) translateY(0.2em) rotateX(-90deg)'
      : 'perspective(4em) rotateZ(-8deg) translateY(-0.2em) rotateX(90deg)',
    opacity: 0,
  };
  // Swap faces edge-on. The occasional headline turn stays on its baseline.
  const flip = [
    flat,
    {
      transform: idle
        ? 'perspective(4em) rotateX(90deg)'
        : 'perspective(4em) rotateZ(-6deg) translateY(-0.08em) rotateX(90deg)',
      offset: 0.5,
      opacity: idle ? 1 : 0,
    },
    {
      transform: idle
        ? 'perspective(4em) rotateX(-90deg)'
        : 'perspective(4em) rotateZ(6deg) translateY(0.08em) rotateX(-90deg)',
      offset: 0.5,
      opacity: idle ? 1 : 0,
    },
    flat,
  ];
  return letters.map((letter, i) =>
    letter.animate(
      flipInPlace
        ? flip
        : opening
          ? [
              { transform: 'perspective(4em) rotateX(-55deg) translateY(0.09em)', opacity: 0.8 },
              flat,
            ]
          : entering
            ? [folded, flat]
            : [flat, folded],
      {
        duration: opening || flipInPlace ? 600 : entering ? 360 : 250,
        delay: (opening || flipInPlace ? 120 : entering ? 210 : 0) + i * stagger,
        easing: phase === 'in' || opening ? ease : turnEase,
        fill: 'backwards',
      },
    ),
  );
}
