/** 合併、人像、仿色的預覽只用於畫面。原尺寸重算失敗時，不能把未套效果的輸入當成成品。 */
export interface SourceStep {
  input: string;
  run?: Promise<string>;
}

export function resolveSource<T extends SourceStep>(
  source: string, steps: Record<string, T>,
  render: (step: T, input: string) => Promise<string | null>,
): Promise<string> {
  const step = steps[source];
  if (!step) return Promise.resolve(source);
  if (!step.run) {
    step.run = resolveSource(step.input, steps, render).then(async input => {
      const result = await render(step, input);
      if (!result) throw new Error('原尺寸影像處理失敗');
      return result;
    }).catch(error => {
      step.run = undefined; // 空間暫時不足或解碼失敗，下次儲存可以重試
      throw error;
    });
  }
  return step.run;
}
