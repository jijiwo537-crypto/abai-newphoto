import { execFileSync } from 'node:child_process';
import test from 'node:test';

test('從翻譯來源表重建的所有語言和四份對照表都與提交檔案逐位元相符', () => {
  execFileSync(process.execPath, ['scripts/build-translations.mjs', '--check'], { encoding: 'utf8' });
});
