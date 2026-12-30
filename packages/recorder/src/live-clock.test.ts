import { describe, expect, it } from 'vitest';
import { LiveClock, MAX_GAP_MS } from './live-clock';

/** Liga o relógio em 0 e devolve os quadros que saem em cada instante. */
function slots(times: number[]): number[] {
  const clock = new LiveClock(30);
  clock.tick(0);
  return times.map((t) => clock.tick(t)).filter((slot) => slot !== null);
}

describe('LiveClock', () => {
  it('numa tela de 60 Hz, dá um quadro a cada dois desenhos, mesmo com variação', () => {
    const times = Array.from({ length: 60 }, (_, i) => ((i + 1) * 1000) / 60 + (i % 3) - 1);
    expect(slots(times)).toEqual(Array.from({ length: 30 }, (_, i) => i + 1));
  });

  it('num aparelho lento, pula números em vez de atrasar o vídeo', () => {
    expect(slots([100, 200, 300])).toEqual([3, 6, 9]);
  });

  it('uma pausa longa conta só um pouco', () => {
    const [slot] = slots([60_000]);
    expect(slot).toBe(Math.floor((MAX_GAP_MS * 30) / 1000 + 0.25));
  });
});
