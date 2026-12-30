import { describe, expect, it } from 'vitest';
import { LiveControl } from './live-control';

const LYING = { x: 1, y: 0 };
const RANGE = { min: 0.5, max: 4 };
const FRAME = 1 / 30;

function run(control: LiveControl, seconds: number): { angle: number; zoom: number } {
  let state = control.step(0);
  for (let i = 0; i < Math.round(seconds / FRAME); i++) state = control.step(FRAME);
  return state;
}

describe('LiveControl', () => {
  it('começa como na tela', () => {
    expect(new LiveControl(LYING, RANGE).step(0)).toEqual({ angle: 0, zoom: 1 });
  });

  it('membro deitado: gira ao arrastar na vertical, não ao longo dele', () => {
    const control = new LiveControl(LYING, RANGE);
    control.drag(0.5, 0);
    expect(run(control, 2).angle).toBeCloseTo(0);
    control.drag(0, 0.25);
    expect(run(control, 2).angle).toBeCloseTo(Math.PI / 2);
  });

  it('membro em pé, com o eixo para cima: gira ao arrastar para o lado', () => {
    const control = new LiveControl({ x: 0, y: -1 }, RANGE);
    control.drag(0, 0.5);
    expect(run(control, 2).angle).toBeCloseTo(0);
    control.drag(0.25, 0);
    expect(run(control, 2).angle).toBeCloseTo(Math.PI / 2);
  });

  it('suaviza: um puxão não aparece inteiro no quadro seguinte', () => {
    const control = new LiveControl(LYING, RANGE);
    control.drag(0, 0.25);
    const { angle } = control.step(FRAME);
    expect(angle).toBeGreaterThan(0);
    expect(angle).toBeLessThan(Math.PI / 4);
  });

  it('dá o mesmo resultado com poucos ou muitos quadros por segundo', () => {
    const slow = new LiveControl(LYING, RANGE);
    const fast = new LiveControl(LYING, RANGE);
    slow.drag(0, 0.25);
    fast.drag(0, 0.25);
    const { angle } = slow.step(0.1);
    for (let i = 0; i < 9; i++) fast.step(0.01);
    expect(fast.step(0.01).angle).toBeCloseTo(angle);
  });

  it('ao soltar em movimento, continua no embalo e para', () => {
    const control = new LiveControl(LYING, RANGE);
    control.press();
    let before = 0;
    for (let i = 0; i < 10; i++) {
      control.drag(0, 0.02);
      before = control.step(FRAME).angle;
    }
    control.release();
    const after = run(control, 4).angle;
    expect(after).toBeGreaterThan(before + 0.2);
    expect(run(control, 1).angle).toBeCloseTo(after, 3);
  });

  it('um puxão rápido não faz o membro rodopiar', () => {
    const control = new LiveControl(LYING, RANGE);
    control.press();
    control.drag(0, 0.125); // 45°, tudo entre dois quadros
    control.release();
    expect(run(control, 4).angle).toBeCloseTo(Math.PI / 2);
  });

  it('ao soltar parado, não sai do lugar; tocar de novo segura o embalo', () => {
    const control = new LiveControl(LYING, RANGE);
    control.drag(0, 0.25);
    const still = run(control, 2).angle;
    control.release();
    expect(run(control, 2).angle).toBeCloseTo(still);

    control.press();
    control.drag(0, 0.25);
    control.step(FRAME);
    control.release();
    const held = control.step(FRAME).angle;
    control.press();
    expect(run(control, 1).angle).toBeCloseTo(held);
  });

  it('o zoom respeita os limites', () => {
    const control = new LiveControl(LYING, RANGE);
    control.zoomBy(100);
    expect(run(control, 3).zoom).toBeCloseTo(4);
    // Passar do limite não acumula: ao voltar, responde na hora.
    control.zoomBy(0.5);
    expect(run(control, 3).zoom).toBeCloseTo(2);
    control.zoomBy(0.001);
    expect(run(control, 3).zoom).toBeCloseTo(0.5);
  });
});
